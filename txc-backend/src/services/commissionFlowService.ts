// services/commissionFlowService.ts —— 委托状态流程（选定接单/提交完成/核验/取消申请/仲裁）
// 规则：状态值沿用 commission_status 枚举（待接单/已接单/进行中/待验收/已完成/已取消/已过期），
// 「待核验」与「待验收」是同一状态，对外统一文案为「待核验」，落库仍用「待验收」。
// 取消申请、交付凭证与驳回原因、仲裁分别落在独立表，不改动线上已有枚举。

import { query, withTx, TxClient } from "../db/pool.js";
import { toCamelCase } from "../db/mask.js";
import { ApiError } from "../utils/response.js";
import { CurrentUser } from "../middlewares/jwt.js";
import { notifyUser } from "./notifyService.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEXT_MAX = 1000;
const REASON_MAX = 500;
const MAX_PROOF_IMAGES = 3;
const MAX_IMAGE_CHARS = 700000;
const IMAGE_RE = /^(data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+|https?:\/\/\S+)$/;

export const COMMISSION_FLOW_STATUS = ["待接单", "已接单", "进行中", "待验收"] as const;

interface CommissionRow {
  id: string;
  title: string;
  publisher_id: string;
  accepted_by: string | null;
  status: string;
  price: string;
  deadline: Date | null;
  dm_conversation_id: string | null;
}

interface SubmissionRow {
  id: string;
  commission_id: string;
  submitter_id: string;
  proof_text: string;
  proof_images: unknown;
  status: string;
  reject_reason: string;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  created_at: Date;
}

interface CancelRow {
  id: string;
  commission_id: string;
  requester_id: string;
  reason: string;
  status: string;
  responder_id: string | null;
  respond_note: string;
  responded_at: Date | null;
  created_at: Date;
}

interface ArbitrationRow {
  id: string;
  commission_id: string;
  applicant_id: string;
  reason: string;
  status: string;
  result: string;
  decision_note: string;
  admin_id: string | null;
  decided_at: Date | null;
  created_at: Date;
}

function pgCode(err: unknown): string | undefined {
  const code = (err as { code?: unknown })?.code;
  return typeof code === "string" ? code : undefined;
}

function textOf(value: unknown, max: number, label: string, required = false): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) {
    if (required) throw new ApiError("VALIDATION_ERROR", `请填写${label}`, 400);
    return "";
  }
  if (raw.length > max) throw new ApiError("VALIDATION_ERROR", `${label}不能超过 ${max} 字`, 400);
  return raw;
}

function proofImagesOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  if (value.length > MAX_PROOF_IMAGES) {
    throw new ApiError("VALIDATION_ERROR", `交付凭证最多 ${MAX_PROOF_IMAGES} 张图片`, 400);
  }
  const images = value.filter((item): item is string => typeof item === "string" && item.length > 0);
  for (const image of images) {
    if (!IMAGE_RE.test(image)) throw new ApiError("VALIDATION_ERROR", "凭证图片格式不支持，请重新选择", 400);
    if (image.length > MAX_IMAGE_CHARS) throw new ApiError("PAYLOAD_TOO_LARGE", "凭证图片过大，请压缩后再提交", 413);
  }
  return images;
}

function assertUuid(id: string, label: string): string {
  if (!id || !UUID_RE.test(id)) throw new ApiError("VALIDATION_ERROR", `${label}参数不合法`, 400);
  return id;
}

const COMMISSION_SELECT = `SELECT id, title, publisher_id, accepted_by, status, price, deadline, dm_conversation_id
  FROM commissions WHERE id = $1`;

async function loadCommission(client: TxClient, commissionId: string, forUpdate = false): Promise<CommissionRow> {
  const result = await client.query<CommissionRow>(
    `${COMMISSION_SELECT}${forUpdate ? " FOR UPDATE" : ""}`,
    [commissionId],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError("NOT_FOUND", "委托不存在", 404);
  return row;
}

async function loadCommissionPlain(commissionId: string): Promise<CommissionRow> {
  const result = await query<CommissionRow>(COMMISSION_SELECT, [commissionId]);
  const row = result.rows[0];
  if (!row) throw new ApiError("NOT_FOUND", "委托不存在", 404);
  return row;
}

function assertParticipant(row: CommissionRow, userId: string): void {
  if (row.publisher_id !== userId && row.accepted_by !== userId) {
    throw new ApiError("FORBIDDEN", "只有该委托的委托人或接单人可以操作", 403);
  }
}

// 状态更新：顺带追加状态时间线，历史数据（timeline 为空）也能补全
async function setCommissionStatus(
  client: TxClient,
  commissionId: string,
  status: string,
  extraSql = "",
  extraParams: unknown[] = [],
): Promise<CommissionRow> {
  const result = await client.query<CommissionRow>(
    `UPDATE commissions
     SET status = $2::commission_status,
         updated_at = now(),
         timeline = coalesce(timeline, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
           'status', $2::text,
           'ts', (extract(epoch from now()) * 1000)::bigint
         ))${extraSql ? ", " + extraSql : ""}
     WHERE id = $1
     RETURNING id, title, publisher_id, accepted_by, status, price, deadline, dm_conversation_id`,
    [commissionId, status, ...extraParams],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError("NOT_FOUND", "委托不存在", 404);
  return row;
}

// 会话复用：同一对用户只保留一条私信会话（dm_conversations 有 (user_a_id,user_b_id) 唯一约束）
async function ensureConversation(client: TxClient, userA: string, userB: string): Promise<string> {
  const a = userA < userB ? userA : userB;
  const b = userA < userB ? userB : userA;
  await client.query(
    `INSERT INTO dm_conversations (user_a_id, user_b_id) VALUES ($1, $2)
     ON CONFLICT (user_a_id, user_b_id) DO NOTHING`,
    [a, b],
  );
  const result = await client.query<{ id: string }>(
    "SELECT id FROM dm_conversations WHERE user_a_id = $1 AND user_b_id = $2",
    [a, b],
  );
  const id = result.rows[0]?.id;
  if (!id) throw new ApiError("DB_UNAVAILABLE", "聊天会话创建失败，请稍后重试", 503);
  return id;
}

function submissionDto(row: SubmissionRow): Record<string, unknown> {
  const dto = toCamelCase(row as unknown as Record<string, unknown>);
  dto.proofImages = Array.isArray(row.proof_images) ? row.proof_images : [];
  return dto;
}

// 委托人选定接单人：委托进入「进行中」，落选申请置「未选中」，自动建立聊天会话并通知双方
export async function selectBidder(
  commissionId: string,
  bidId: string,
  user: CurrentUser,
): Promise<Record<string, unknown>> {
  assertUuid(commissionId, "委托");
  assertUuid(bidId, "接单申请");

  const result = await withTx(async (client) => {
    const commission = await loadCommission(client, commissionId, true);
    if (commission.publisher_id !== user.id) {
      throw new ApiError("FORBIDDEN", "只有委托人可以选定接单人", 403);
    }
    if (commission.status !== "待接单") {
      throw new ApiError("INVALID_STATE", "该委托已进入下一阶段，无法再选定接单人", 409);
    }

    const bidResult = await client.query<{ id: string; user_id: string; status: string; quote: string; commission_id: string }>(
      "SELECT id, user_id, status, quote, commission_id FROM bids WHERE id = $1",
      [bidId],
    );
    const bid = bidResult.rows[0];
    if (!bid || bid.commission_id !== commissionId) {
      throw new ApiError("NOT_FOUND", "接单申请不存在或不属于该委托", 404);
    }
    if (bid.status !== "待选") throw new ApiError("INVALID_STATE", "该接单申请已被处理，请刷新后重试", 409);

    await client.query("UPDATE bids SET status = '选中' WHERE id = $1 AND status = '待选'", [bidId]);
    await client.query(
      "UPDATE bids SET status = '未选中' WHERE commission_id = $1 AND id <> $2 AND status = '待选'",
      [commissionId, bidId],
    );

    const conversationId = await ensureConversation(client, commission.publisher_id, bid.user_id);
    const updated = await setCommissionStatus(client, commissionId, "进行中",
      "accepted_by = $3, dm_conversation_id = $4", [bid.user_id, conversationId]);

    return { commission: updated, conversationId, bidderId: bid.user_id, quote: Number(bid.quote) || Number(commission.price) || 0 };
  });

  const title = result.commission.title;
  await notifyUser(
    result.bidderId,
    "接单",
    `你已被选定接单《${title}》，请在委托详情与委托人确认需求，完成后提交交付凭证`,
    "commission",
    commissionId,
  );
  await notifyUser(
    result.commission.publisher_id,
    "订单状态",
    `《${title}》已进入进行中，已为你们自动建好聊天会话，可随时沟通细节`,
    "commission",
    commissionId,
  );

  return {
    commission: toCamelCase(result.commission as unknown as Record<string, unknown>),
    conversationId: result.conversationId,
    acceptedBy: result.bidderId,
    amount: result.quote,
  };
}

// 接单人提交完成：写交付凭证，委托进入「待验收」（对外文案「待核验」）
export async function submitCompletion(
  commissionId: string,
  user: CurrentUser,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  assertUuid(commissionId, "委托");
  const proofText = textOf(body.proofText ?? body.content, TEXT_MAX, "交付说明", true);
  const images = proofImagesOf(body.proofImages ?? body.images);

  const result = await withTx(async (client) => {
    const commission = await loadCommission(client, commissionId, true);
    if (commission.accepted_by !== user.id) {
      throw new ApiError("FORBIDDEN", "只有接单人可以提交完成", 403);
    }
    if (commission.status !== "进行中" && commission.status !== "已接单") {
      throw new ApiError("INVALID_STATE", `当前状态（${commission.status}）不能提交完成`, 409);
    }

    const pending = await client.query(
      "SELECT id FROM commission_submissions WHERE commission_id = $1 AND status = '待核验'",
      [commissionId],
    );
    if (pending.rows.length > 0) {
      throw new ApiError("INVALID_STATE", "已提交过交付凭证，请等待委托人核验", 409);
    }

    const inserted = await client.query<SubmissionRow>(
      `INSERT INTO commission_submissions (commission_id, submitter_id, proof_text, proof_images, status)
       VALUES ($1, $2, $3, $4::jsonb, '待核验') RETURNING *`,
      [commissionId, user.id, proofText, JSON.stringify(images)],
    );
    const updated = await setCommissionStatus(client, commissionId, "待验收");
    return { commission: updated, submission: inserted.rows[0] };
  });

  await notifyUser(
    result.commission.publisher_id,
    "订单状态",
    `接单人已提交《${result.commission.title}》的交付凭证，请查看后确认完成或驳回`,
    "commission",
    commissionId,
  );

  return {
    commission: toCamelCase(result.commission as unknown as Record<string, unknown>),
    submission: submissionDto(result.submission),
  };
}

// 委托人核验：确认完成 → 已完成；驳回（必须写原因）→ 退回「进行中」
export async function reviewCompletion(
  commissionId: string,
  user: CurrentUser,
  action: string,
  reasonRaw: unknown,
): Promise<Record<string, unknown>> {
  assertUuid(commissionId, "委托");
  const isConfirm = action === "confirm" || action === "确认完成";
  const isReject = action === "reject" || action === "驳回";
  if (!isConfirm && !isReject) throw new ApiError("VALIDATION_ERROR", "请选择确认完成或驳回", 400);
  const reason = isReject ? textOf(reasonRaw, REASON_MAX, "不合格原因", true) : "";

  const result = await withTx(async (client) => {
    const commission = await loadCommission(client, commissionId, true);
    if (commission.publisher_id !== user.id) {
      throw new ApiError("FORBIDDEN", "只有委托人可以核验交付凭证", 403);
    }
    if (commission.status !== "待验收") {
      throw new ApiError("INVALID_STATE", `当前状态（${commission.status}）没有待核验的交付`, 409);
    }

    const latest = await client.query<SubmissionRow>(
      `SELECT * FROM commission_submissions WHERE commission_id = $1 AND status = '待核验'
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [commissionId],
    );
    const submission = latest.rows[0];
    if (!submission) throw new ApiError("INVALID_STATE", "没有待核验的交付凭证", 409);

    if (isConfirm) {
      await client.query(
        "UPDATE commission_submissions SET status = '已通过', reviewed_by = $2, reviewed_at = now(), updated_at = now() WHERE id = $1",
        [submission.id, user.id],
      );
      const updated = await setCommissionStatus(client, commissionId, "已完成");
      return { commission: updated, submissionId: submission.id, acceptedBy: commission.accepted_by };
    }

    await client.query(
      `UPDATE commission_submissions
       SET status = '已驳回', reject_reason = $2, reviewed_by = $3, reviewed_at = now(), updated_at = now()
       WHERE id = $1`,
      [submission.id, reason, user.id],
    );
    const updated = await setCommissionStatus(client, commissionId, "进行中");
    return { commission: updated, submissionId: submission.id, acceptedBy: commission.accepted_by };
  });

  const title = result.commission.title;
  if (result.acceptedBy) {
    await notifyUser(
      result.acceptedBy,
      "订单状态",
      isConfirm
        ? `委托人已确认《${title}》完成，请线下收取报酬`
        : `《${title}》的交付被驳回：${reason}。请按要求重做后再次提交`,
      "commission",
      commissionId,
    );
  }

  return {
    commission: toCamelCase(result.commission as unknown as Record<string, unknown>),
    submissionId: result.submissionId,
    action: isConfirm ? "confirm" : "reject",
    reason,
  };
}

// 任一方发起取消申请：需要对方同意才生效
export async function requestCancel(
  commissionId: string,
  user: CurrentUser,
  reasonRaw: unknown,
): Promise<Record<string, unknown>> {
  assertUuid(commissionId, "委托");
  const reason = textOf(reasonRaw, REASON_MAX, "取消原因", false);

  const result = await withTx(async (client) => {
    const commission = await loadCommission(client, commissionId, true);
    assertParticipant(commission, user.id);
    if (commission.status === "待接单") {
      throw new ApiError("INVALID_STATE", "待接单的委托请使用撤销委托", 409);
    }
    if (!(COMMISSION_FLOW_STATUS as readonly string[]).includes(commission.status)) {
      throw new ApiError("INVALID_STATE", `当前状态（${commission.status}）不可申请取消`, 409);
    }

    const existing = await client.query(
      "SELECT id FROM commission_cancel_requests WHERE commission_id = $1 AND status = '待处理'",
      [commissionId],
    );
    if (existing.rows.length > 0) {
      throw new ApiError("INVALID_STATE", "已有待处理的取消申请，请等待对方回应", 409);
    }

    const inserted = await client.query<CancelRow>(
      `INSERT INTO commission_cancel_requests (commission_id, requester_id, reason, status)
       VALUES ($1, $2, $3, '待处理') RETURNING *`,
      [commissionId, user.id, reason],
    );
    const peerId = commission.publisher_id === user.id ? commission.accepted_by : commission.publisher_id;
    return { request: inserted.rows[0], commission, peerId };
  }).catch((err: unknown) => {
    if (pgCode(err) === "23505") {
      throw new ApiError("INVALID_STATE", "已有待处理的取消申请，请等待对方回应", 409);
    }
    throw err;
  });

  if (result.peerId) {
    await notifyUser(
      result.peerId,
      "订单状态",
      `${user.name || "对方"} 申请取消《${result.commission.title}》${result.request.reason ? `：${result.request.reason}` : ""}，请处理`,
      "commission",
      commissionId,
    );
  }

  return { request: toCamelCase(result.request as unknown as Record<string, unknown>) };
}

// 对方同意/拒绝取消申请
export async function respondCancel(
  commissionId: string,
  user: CurrentUser,
  requestId: string,
  agree: boolean,
  noteRaw: unknown,
): Promise<Record<string, unknown>> {
  assertUuid(commissionId, "委托");
  assertUuid(requestId, "取消申请");
  const note = textOf(noteRaw, REASON_MAX, "说明", false);

  const result = await withTx(async (client) => {
    const commission = await loadCommission(client, commissionId, true);
    assertParticipant(commission, user.id);

    const found = await client.query<CancelRow>(
      "SELECT * FROM commission_cancel_requests WHERE id = $1 AND commission_id = $2 FOR UPDATE",
      [requestId, commissionId],
    );
    const request = found.rows[0];
    if (!request) throw new ApiError("NOT_FOUND", "取消申请不存在", 404);
    if (request.status !== "待处理") throw new ApiError("INVALID_STATE", "该取消申请已处理", 409);
    if (request.requester_id === user.id) {
      throw new ApiError("FORBIDDEN", "不能处理自己发起的取消申请，请等待对方回应", 403);
    }
    if (!(COMMISSION_FLOW_STATUS as readonly string[]).includes(commission.status)) {
      throw new ApiError("INVALID_STATE", `当前状态（${commission.status}）不可处理取消`, 409);
    }

    const updatedRequest = await client.query<CancelRow>(
      `UPDATE commission_cancel_requests
       SET status = $2, responder_id = $3, respond_note = $4, responded_at = now()
       WHERE id = $1 AND status = '待处理' RETURNING *`,
      [requestId, agree ? "已同意" : "已拒绝", user.id, note],
    );
    if (updatedRequest.rows.length === 0) {
      throw new ApiError("INVALID_STATE", "该取消申请已处理", 409);
    }

    let updatedCommission = commission;
    if (agree) {
      updatedCommission = await setCommissionStatus(client, commissionId, "已取消");
    }
    return { request: updatedRequest.rows[0], commission: updatedCommission };
  });

  const title = result.commission.title;
  await notifyUser(
    result.request.requester_id,
    "订单状态",
    agree
      ? `对方已同意取消《${title}》，订单已关闭`
      : `对方拒绝了取消《${title}》的申请${note ? `：${note}` : ""}，可继续沟通或申请后台仲裁`,
    "commission",
    commissionId,
  );

  return {
    request: toCamelCase(result.request as unknown as Record<string, unknown>),
    commission: toCamelCase(result.commission as unknown as Record<string, unknown>),
  };
}

// 任一方申请后台仲裁
export async function requestArbitration(
  commissionId: string,
  user: CurrentUser,
  reasonRaw: unknown,
): Promise<Record<string, unknown>> {
  assertUuid(commissionId, "委托");
  const reason = textOf(reasonRaw, TEXT_MAX, "仲裁说明", true);

  const result = await withTx(async (client) => {
    const commission = await loadCommission(client, commissionId, true);
    assertParticipant(commission, user.id);
    if (commission.status === "待接单") {
      throw new ApiError("INVALID_STATE", "待接单的委托不能申请仲裁，请使用撤销委托", 409);
    }
    if (!(COMMISSION_FLOW_STATUS as readonly string[]).includes(commission.status)) {
      throw new ApiError("INVALID_STATE", `当前状态（${commission.status}）不可申请仲裁`, 409);
    }

    const existing = await client.query(
      "SELECT id FROM commission_arbitrations WHERE commission_id = $1 AND status = '待处理'",
      [commissionId],
    );
    if (existing.rows.length > 0) {
      throw new ApiError("INVALID_STATE", "该委托已在仲裁中，请等待管理员判定", 409);
    }

    const inserted = await client.query<ArbitrationRow>(
      `INSERT INTO commission_arbitrations (commission_id, applicant_id, reason, status)
       VALUES ($1, $2, $3, '待处理') RETURNING *`,
      [commissionId, user.id, reason],
    );
    const peerId = commission.publisher_id === user.id ? commission.accepted_by : commission.publisher_id;
    return { arbitration: inserted.rows[0], commission, peerId };
  }).catch((err: unknown) => {
    if (pgCode(err) === "23505") {
      throw new ApiError("INVALID_STATE", "该委托已在仲裁中，请等待管理员判定", 409);
    }
    throw err;
  });

  if (result.peerId) {
    await notifyUser(
      result.peerId,
      "订单状态",
      `${user.name || "对方"} 已申请后台仲裁《${result.commission.title}》，管理员会查看聊天与凭证记录后判定`,
      "commission",
      commissionId,
    );
  }

  return { arbitration: toCamelCase(result.arbitration as unknown as Record<string, unknown>) };
}

// 超时提醒：约定截止时间已过且仍未处理时，给双方各留一次提醒（12 小时内不重复）
async function remindOverdue(commission: CommissionRow, viewerId: string): Promise<void> {
  if (!commission.deadline) return;
  if (!["已接单", "进行中", "待验收"].includes(commission.status)) return;
  if (commission.deadline.getTime() > Date.now()) return;
  try {
    const existed = await query(
      `SELECT 1 FROM notifications
       WHERE user_id = $1 AND ref_id = $2 AND type = '订单状态' AND content LIKE '提醒%'
         AND created_at > now() - interval '12 hours' LIMIT 1`,
      [viewerId, commission.id],
    );
    if (existed.rows.length > 0) return;
    await notifyUser(
      viewerId,
      "订单状态",
      `提醒：委托《${commission.title}》已到约定截止时间仍未处理，请尽快完成核验，或申请后台仲裁`,
      "commission",
      commission.id,
    );
  } catch (err) {
    console.warn("[comm] 超时提醒写入失败", err instanceof Error ? err.message : String(err));
  }
}

// 委托流程快照：详情页与后台共用（参与者或管理员可读）
export async function getCommissionFlow(
  commissionId: string,
  user: CurrentUser,
): Promise<Record<string, unknown>> {
  assertUuid(commissionId, "委托");

  const commission = await loadCommissionPlain(commissionId);
  const isAdmin = user.role === "admin";
  const isPublisher = commission.publisher_id === user.id;
  const isAccepter = !!commission.accepted_by && commission.accepted_by === user.id;
  if (!isAdmin && !isPublisher && !isAccepter) {
    throw new ApiError("FORBIDDEN", "只有委托双方或管理员可以查看该委托流程", 403);
  }

  const [submissions, cancels, arbitrations] = await Promise.all([
    query<SubmissionRow>(
      "SELECT * FROM commission_submissions WHERE commission_id = $1 ORDER BY created_at DESC LIMIT 20",
      [commissionId],
    ),
    query<CancelRow>(
      "SELECT * FROM commission_cancel_requests WHERE commission_id = $1 ORDER BY created_at DESC LIMIT 20",
      [commissionId],
    ),
    query<ArbitrationRow>(
      "SELECT * FROM commission_arbitrations WHERE commission_id = $1 ORDER BY created_at DESC LIMIT 20",
      [commissionId],
    ),
  ]);

  const pendingCancel = cancels.rows.find((row) => row.status === "待处理") ?? null;
  const pendingArbitration = arbitrations.rows.find((row) => row.status === "待处理") ?? null;
  const latestSubmission = submissions.rows[0] ?? null;
  const flowOpen = (COMMISSION_FLOW_STATUS as readonly string[]).includes(commission.status);

  if (!isAdmin) await remindOverdue(commission, user.id);

  return {
    commission: toCamelCase(commission as unknown as Record<string, unknown>),
    conversationId: commission.dm_conversation_id,
    submissions: submissions.rows.map(submissionDto),
    latestSubmission: latestSubmission ? submissionDto(latestSubmission) : null,
    cancelRequests: cancels.rows.map((row) => toCamelCase(row as unknown as Record<string, unknown>)),
    arbitrations: arbitrations.rows.map((row) => toCamelCase(row as unknown as Record<string, unknown>)),
    permissions: {
      canSelectBidder: isPublisher && commission.status === "待接单",
      canSubmitCompletion: isAccepter && (commission.status === "进行中" || commission.status === "已接单"),
      canReviewCompletion: isPublisher && commission.status === "待验收" && latestSubmission?.status === "待核验",
      canRequestCancel: (isPublisher || isAccepter) && flowOpen && !pendingCancel,
      canRespondCancel: (isPublisher || isAccepter) && !!pendingCancel && pendingCancel.requester_id !== user.id,
      canRequestArbitration: (isPublisher || isAccepter) && flowOpen && !pendingArbitration,
      isPublisher,
      isAccepter
    },
  };
}
