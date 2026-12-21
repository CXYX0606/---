// services/dmService.ts —— 私信：会话、消息、已读（会话归属与「未关注 3 条文字」限制全部由服务端强制）
// 规则：收件人未关注发件人时，发件人对该收件人只允许 3 条文字消息；
// 第 4 条文字与任何非文字（图片）一律拒绝（DM_LIMIT_REACHED，不落库，不计入额度）；
// 收件人一旦关注发件人，限制实时解除（每次发送都重新查 follows，不缓存）。

import { query, withTx, TxClient } from "../db/pool.js";
import { ApiError } from "../utils/response.js";
import { CurrentUser } from "../middlewares/jwt.js";
import { notifyDm } from "./notifyService.js";

const FREE_TEXT_LIMIT = 3;
const MAX_TEXT_LEN = 2000;
const MAX_IMAGE_CHARS = 700000;
const PAGE_SIZE = 30;
const MAX_PAGE_SIZE = 50;
const CONVERSATION_LIST_LIMIT = 50;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 图片以 base64 data URI 存库（前端已压缩），与元素头像一致，跨设备直接可读
const IMAGE_RE = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

interface ConversationRow {
  id: string;
  user_a_id: string;
  user_b_id: string;
  last_message: string;
  last_message_type: string;
  last_message_at: Date | null;
  last_sender_id: string | null;
  created_at: Date;
}

interface ConversationJoinRow extends ConversationRow {
  peer_id: string;
  peer_name: string | null;
  peer_nickname: string | null;
  peer_avatar: string | null;
  unread: number;
  peer_follows_me: boolean;
  used_quota: number;
  commission_chat: boolean;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  receiver_id: string;
  msg_type: string;
  content: string;
  is_read: boolean;
  read_at: Date | null;
  created_at: Date;
}

// 会话 + 对方资料 + 未读数 + 限制状态（$1 恒为当前登录用户）
const CONVERSATION_SELECT = `
  SELECT c.*, p.id AS peer_id, p.name AS peer_name, p.nickname AS peer_nickname, p.avatar_url AS peer_avatar,
    (SELECT count(*)::int FROM dm_messages m
      WHERE m.conversation_id = c.id AND m.receiver_id = $1 AND m.is_read = false) AS unread,
    EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = p.id AND f.followee_id = $1) AS peer_follows_me,
    (SELECT count(*)::int FROM dm_messages m2
      WHERE m2.conversation_id = c.id AND m2.sender_id = $1 AND m2.counted_for_limit) AS used_quota
  FROM dm_conversations c
  JOIN profiles p ON p.id = CASE WHEN c.user_a_id = $1 THEN c.user_b_id ELSE c.user_a_id END
`;

function dmLimitError(): ApiError {
  return new ApiError("DM_LIMIT_REACHED", "由于对方未关注你，发送失败", 403, { textLimit: FREE_TEXT_LIMIT });
}

/* 委托会话：委托人选定接单人后由服务端自动建立，双方在委托期间可自由沟通。
 * 该能力依赖 024_commission_flow.sql 的 commissions.dm_conversation_id；
 * 迁移未执行时自动降级为普通私信（仍按未关注 3 条规则），不影响原有私信功能。 */
let commissionChatReady: boolean | null = null;
async function supportsCommissionChat(): Promise<boolean> {
  if (commissionChatReady !== null) return commissionChatReady;
  try {
    const result = await query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'commissions' AND column_name = 'dm_conversation_id'`,
    );
    commissionChatReady = result.rows.length > 0;
  } catch {
    commissionChatReady = false;
  }
  return commissionChatReady;
}

async function commissionChatVia(client: TxClient, conversationId: string): Promise<boolean> {
  if (!(await supportsCommissionChat())) return false;
  const result = await client.query("SELECT 1 FROM commissions WHERE dm_conversation_id = $1 LIMIT 1", [conversationId]);
  return result.rows.length > 0;
}

async function isCommissionChat(conversationId: string): Promise<boolean> {
  if (!(await supportsCommissionChat())) return false;
  const result = await query("SELECT 1 FROM commissions WHERE dm_conversation_id = $1 LIMIT 1", [conversationId]);
  return result.rows.length > 0;
}

export interface DmSendDecision {
  allowed: boolean;
  countedForLimit: boolean;
}

/* 纯规则：收件人未关注发件人时只允许 3 条文字，超出与非文字（图片）一律拒绝；
 * 已关注则完全不限。被拒绝的消息不落库，因此也不会占用额度。 */
export function decideDmSend(
  type: "text" | "image",
  peerFollowsMe: boolean,
  usedTextCount: number,
): DmSendDecision {
  if (peerFollowsMe) return { allowed: true, countedForLimit: false };
  if (type !== "text") return { allowed: false, countedForLimit: false };
  if (usedTextCount >= FREE_TEXT_LIMIT) return { allowed: false, countedForLimit: false };
  return { allowed: true, countedForLimit: true };
}

function conversationDto(row: ConversationJoinRow, viewerId: string): Record<string, unknown> {
  const following = !!row.peer_follows_me;
  const used = Number(row.used_quota) || 0;
  const unlimited = following || !!row.commission_chat;
  return {
    id: row.id,
    viewerId,
    peerId: row.peer_id,
    peerName: row.peer_name || "",
    peerNickname: row.peer_nickname || "",
    peerAvatar: row.peer_avatar || "",
    lastMessage: row.last_message || "",
    lastMessageType: row.last_message_type || "text",
    lastMessageAt: row.last_message_at,
    lastSenderId: row.last_sender_id,
    unread: Number(row.unread) || 0,
    /* 未关注：enforced=true，剩余可发文字条数；已关注或委托会话：解除限制 */
    limit: {
      enforced: !unlimited,
      remaining: unlimited ? null : Math.max(0, FREE_TEXT_LIMIT - used),
      textLimit: FREE_TEXT_LIMIT,
    },
  };
}

function messageDto(row: MessageRow): Record<string, unknown> {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    receiverId: row.receiver_id,
    type: row.msg_type,
    content: row.content,
    read: !!row.is_read,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

// 读取会话并校验归属：非参与方一律 404（不暴露他人会话是否存在）
async function loadConversation(viewerId: string, conversationId: string): Promise<ConversationJoinRow> {
  if (!UUID_RE.test(conversationId)) throw new ApiError("VALIDATION_ERROR", "会话参数不合法", 400);
  const result = await query<ConversationJoinRow>(
    `${CONVERSATION_SELECT} WHERE c.id = $2 AND (c.user_a_id = $1 OR c.user_b_id = $1)`,
    [viewerId, conversationId],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError("NOT_FOUND", "会话不存在或无权访问", 404);
  row.commission_chat = await isCommissionChat(conversationId);
  return row;
}

// 发起或获取与某用户的会话（同一对用户只会有 1 条会话，按 uuid 大小规范化存储顺序）
export async function openConversation(user: CurrentUser, peerId: string): Promise<Record<string, unknown>> {
  if (!peerId || !UUID_RE.test(peerId)) throw new ApiError("VALIDATION_ERROR", "用户参数不合法", 400);
  if (peerId === user.id) throw new ApiError("VALIDATION_ERROR", "不能给自己发私信", 400);

  const peerResult = await query<{ id: string }>("SELECT id FROM profiles WHERE id = $1", [peerId]);
  if (peerResult.rows.length === 0) throw new ApiError("NOT_FOUND", "用户不存在", 404);

  const a = user.id < peerId ? user.id : peerId;
  const b = user.id < peerId ? peerId : user.id;
  await query(
    `INSERT INTO dm_conversations (user_a_id, user_b_id) VALUES ($1, $2)
     ON CONFLICT (user_a_id, user_b_id) DO NOTHING`,
    [a, b],
  );

  const result = await query<ConversationJoinRow>(
    `${CONVERSATION_SELECT} WHERE c.user_a_id = $2 AND c.user_b_id = $3`,
    [user.id, a, b],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError("DB_UNAVAILABLE", "会话创建失败，请稍后重试", 503);
  return { conversation: conversationDto(row, user.id) };
}

// 会话列表（含未读数、最后一条消息摘要），按最近活跃倒序
export async function listConversations(user: CurrentUser): Promise<Record<string, unknown>> {
  const result = await query<ConversationJoinRow>(
    `${CONVERSATION_SELECT}
     WHERE c.user_a_id = $1 OR c.user_b_id = $1
     ORDER BY COALESCE(c.last_message_at, c.created_at) DESC
     LIMIT ${CONVERSATION_LIST_LIMIT}`,
    [user.id],
  );
  for (const row of result.rows) {
    row.commission_chat = await isCommissionChat(row.id);
  }
  const conversations = result.rows.map((row) => conversationDto(row, user.id));
  const totalUnread = result.rows.reduce((sum, row) => sum + (Number(row.unread) || 0), 0);
  return { conversations, totalUnread };
}

// 相对时间游标：支持 ISO 字符串或毫秒时间戳
function cursorDate(value: unknown): Date | null {
  if (value === undefined || value === null || value === "") return null;
  const raw = String(value);
  const date = /^\d+$/.test(raw) ? new Date(Number(raw)) : new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

// 消息分页：after=增量拉新（升序）；before=向上翻页；都不传=最近一页
export async function listMessages(
  user: CurrentUser,
  conversationId: string,
  params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const conversation = await loadConversation(user.id, conversationId);

  const parsedLimit = parseInt(String(params.limit ?? PAGE_SIZE), 10);
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, Number.isFinite(parsedLimit) ? parsedLimit : PAGE_SIZE));
  const after = cursorDate(params.after);
  const before = cursorDate(params.before);

  let rows: MessageRow[];
  if (after) {
    const result = await query<MessageRow>(
      `SELECT * FROM dm_messages WHERE conversation_id = $1 AND created_at >= $2
       ORDER BY created_at ASC, id ASC LIMIT $3`,
      [conversationId, after, limit],
    );
    rows = result.rows;
  } else if (before) {
    const result = await query<MessageRow>(
      `SELECT * FROM dm_messages WHERE conversation_id = $1 AND created_at < $2
       ORDER BY created_at DESC, id DESC LIMIT $3`,
      [conversationId, before, limit],
    );
    rows = result.rows.slice().reverse();
  } else {
    const result = await query<MessageRow>(
      `SELECT * FROM dm_messages WHERE conversation_id = $1
       ORDER BY created_at DESC, id DESC LIMIT $2`,
      [conversationId, limit],
    );
    rows = result.rows.slice().reverse();
  }

  return {
    conversation: conversationDto(conversation, user.id),
    messages: rows.map(messageDto),
    hasMore: rows.length >= limit,
  };
}

// 发送消息：文字/图片；限制在事务内用行锁串行化，计数以数据库为准
export async function sendMessage(
  user: CurrentUser,
  conversationId: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (user.banned) throw new ApiError("ACCOUNT_BANNED", "账号已被禁言", 403);
  if (!UUID_RE.test(conversationId)) throw new ApiError("VALIDATION_ERROR", "会话参数不合法", 400);

  const type = body.type === "image" ? "image" : "text";
  const raw = typeof body.content === "string" ? body.content : "";
  const content = type === "text" ? raw.trim() : raw;

  if (!content) throw new ApiError("VALIDATION_ERROR", type === "image" ? "缺少图片数据" : "消息内容不能为空", 400);
  if (type === "text" && content.length > MAX_TEXT_LEN) {
    throw new ApiError("VALIDATION_ERROR", `消息不能超过 ${MAX_TEXT_LEN} 字`, 400);
  }
  if (type === "image" && !IMAGE_RE.test(content)) {
    throw new ApiError("VALIDATION_ERROR", "图片格式不支持，请重新选择", 400);
  }
  if (type === "image" && content.length > MAX_IMAGE_CHARS) {
    throw new ApiError("PAYLOAD_TOO_LARGE", "图片过大，请压缩后再发送", 413);
  }

  const saved = await withTx(async (client) => {
    const convResult = await client.query<ConversationRow>(
      "SELECT * FROM dm_conversations WHERE id = $1 FOR UPDATE",
      [conversationId],
    );
    const conv = convResult.rows[0];
    if (!conv) throw new ApiError("NOT_FOUND", "会话不存在或无权访问", 404);
    if (conv.user_a_id !== user.id && conv.user_b_id !== user.id) {
      throw new ApiError("FORBIDDEN", "无权访问该会话", 403);
    }
    const peerId = conv.user_a_id === user.id ? conv.user_b_id : conv.user_a_id;

    const followResult = await client.query(
      "SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = $2",
      [peerId, user.id],
    );
    const peerFollowsMe = followResult.rows.length > 0;

    let countedForLimit = false;
    /* 委托会话不限条数：委托人选定接单人后双方需要随时沟通，视同已关注 */
    const commissionChat = await commissionChatVia(client, conversationId);
    if (!peerFollowsMe && !commissionChat) {
      const usedResult = await client.query<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM dm_messages
         WHERE conversation_id = $1 AND sender_id = $2 AND counted_for_limit`,
        [conversationId, user.id],
      );
      const decision = decideDmSend(type, false, usedResult.rows[0]?.cnt ?? 0);
      if (!decision.allowed) throw dmLimitError();
      countedForLimit = decision.countedForLimit;
    }

    const inserted = await client.query<MessageRow>(
      `INSERT INTO dm_messages (conversation_id, sender_id, receiver_id, msg_type, content, is_read, counted_for_limit)
       VALUES ($1, $2, $3, $4, $5, false, $6) RETURNING *`,
      [conversationId, user.id, peerId, type, content, countedForLimit],
    );
    const message = inserted.rows[0];
    const preview = type === "image" ? "[图片]" : content.slice(0, 40);

    await client.query(
      `UPDATE dm_conversations
       SET last_message = $2, last_message_type = $3, last_message_at = $4, last_sender_id = $5, updated_at = now()
       WHERE id = $1`,
      [conversationId, preview, type, message.created_at, user.id],
    );

    return { message, peerId, preview };
  });

  const conversation = await loadConversation(user.id, conversationId);
  await notifyDm(
    saved.peerId,
    `${user.name || "有人"} 给你发来私信：${saved.preview}`,
    user.id,
    conversationId,
  );

  return {
    conversation: conversationDto(conversation, user.id),
    message: messageDto(saved.message),
  };
}

// 标记已读：只影响「我收到」的消息，并把该会话的私信通知一并置读
export async function markRead(user: CurrentUser, conversationId: string): Promise<Record<string, unknown>> {
  await loadConversation(user.id, conversationId);

  const updated = await query(
    `UPDATE dm_messages SET is_read = true, read_at = now()
     WHERE conversation_id = $1 AND receiver_id = $2 AND is_read = false`,
    [conversationId, user.id],
  );

  try {
    await query(
      `UPDATE notifications SET is_read = true
       WHERE user_id = $1 AND dm_conversation_id = $2 AND is_read = false`,
      [user.id, conversationId],
    );
  } catch (err) {
    console.warn("[dm] 私信通知置读失败", err instanceof Error ? err.message : String(err));
  }

  const conversation = await loadConversation(user.id, conversationId);
  return { conversation: conversationDto(conversation, user.id), updated: updated.rowCount ?? 0 };
}
