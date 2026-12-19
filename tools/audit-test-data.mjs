/* audit-test-data.mjs —— 线上库历史测试脏数据排查 / 备份 / 清理
 *
 * 用法：
 *   node tools/audit-test-data.mjs                # 只排查，输出清单（不改数据）
 *   node tools/audit-test-data.mjs --json         # 排查并输出 JSON 到 tools/audit-output/
 *   node tools/audit-test-data.mjs --backup       # 排查 + 导出待删记录备份（JSON + SQL）
 *   node tools/audit-test-data.mjs --delete       # 备份后执行清理（软删优先）
 *
 * 识别规则只针对「明显占位/测试」内容，命中后仍需人工确认再 --delete。
 * 依赖：Node 20+（内置 fetch），通过线上后端公开接口操作，不直连数据库、不改表结构。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Api, PASSWORD, API_BASE, field } from "./demo-data.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(HERE, "audit-output");

const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);

/* ------------------------------ 识别规则 ------------------------------ */
/* 仅命中「一眼就是测试」的文案，避免误伤真实内容。 */
const TEXT_RULES = [
  { name: "纯数字/重复数字标题", test: (s) => /^[0-9]{1,20}$/.test(s.trim()) },
  { name: "取消验证/验证码调试", test: (s) => /取消验证|验证码|短信验证|发送验证/.test(s) && /[0-9]{6,}/.test(s) },
  { name: "test/测试占位", test: (s) => /^(test|testing|demo|样例|示例|占位)[\s0-9_-]*$/i.test(s.trim()) },
  { name: "随机串标题", test: (s) => /^[a-z0-9]{10,}$/i.test(s.trim()) || /^[0-9a-f]{8}-[0-9a-f-]{8,}$/i.test(s.trim()) },
  { name: "时间戳标题", test: (s) => /(?:^|\D)1\d{12}(?:\D|$)/.test(s) },
  { name: "asdf/aaa 等键盘乱敲", test: (s) => /^(asdf|asd|aaa|qqq|zzz|123|abc|xxx)[\s0-9_-]*$/i.test(s.trim()) },
  { name: "测试开头标题", test: (s) => /^测试/.test(s.trim()) },
];

function hitRules(text) {
  const s = String(text || "").trim();
  if (!s) return [];
  return TEXT_RULES.filter((r) => r.test(s)).map((r) => r.name);
}

/* 明显测试但不在上面规则里的关键词（标题或正文开头） */
const WEAK_KEYWORDS = /(?:这是(?:一个)?测试|测试一下|测试数据|test data|随便写|无意义|占位)/i;

function looksLikeTest(row) {
  const title = String(field(row, "title") || "");
  const content = String(field(row, "content") || field(row, "description") || field(row, "reason") || "");
  const reasons = hitRules(title);
  if (!reasons.length && hitRules(content).length) reasons.push(...hitRules(content).map((r) => `正文：${r}`));
  if (!reasons.length && WEAK_KEYWORDS.test(title + " " + content)) reasons.push("测试关键词");
  return reasons;
}

/* ------------------------------ 数据拉取 ------------------------------ */
async function listAll(api, table, query = {}, sid = "20210001") {
  const rows = [];
  for (let offset = 0; offset < 5000; offset += 50) {
    const page = await api.list(table, { ...query, limit: 50, offset }, sid);
    if (!Array.isArray(page) || !page.length) break;
    rows.push(...page);
    if (page.length < 50) break;
  }
  return rows;
}

async function loadAll(api) {
  const data = {};
  for (const table of ["posts", "comments", "commissions", "goods", "bids", "reports", "notifications"]) {
    try {
      data[table] = await listAll(api, table);
    } catch (err) {
      console.warn(`  ! ${table} 拉取失败：${err.message}`);
      data[table] = [];
    }
  }
  return data;
}

/* 作者/发布人姓名映射：profiles 需管理员权限，公开展示接口按需补齐 */
async function loadNames(api, data) {
  const ids = new Set();
  const collect = (v) => v && ids.add(String(v));
  data.posts.forEach((r) => collect(field(r, "authorId")));
  data.comments.forEach((r) => collect(field(r, "authorId")));
  data.commissions.forEach((r) => collect(field(r, "publisherId")));
  data.goods.forEach((r) => collect(field(r, "sellerId")));
  data.bids.forEach((r) => collect(field(r, "userId")));
  data.reports.forEach((r) => collect(field(r, "reporterId")));
  const names = new Map();
  const arr = [...ids].filter(Boolean);
  for (let i = 0; i < arr.length; i += 50) {
    try {
      const rows = await api.get("/users/public", "20210001", { ids: arr.slice(i, i + 50).join(",") });
      (Array.isArray(rows) ? rows : []).forEach((p) => {
        names.set(String(p.id), `${p.name || p.nickname || "未知"}${p.sid ? `(${p.sid})` : ""}`);
      });
    } catch (err) {
      console.warn(`  ! 用户资料拉取失败：${err.message}`);
      break;
    }
  }
  return names;
}

/* ------------------------------ 候选项汇总 ------------------------------ */
function summarize(data, names) {
  const out = { posts: [], comments: [], commissions: [], goods: [], bids: [], reports: [], notifications: [] };
  const authorOf = (v) => names.get(String(v)) || String(v || "");
  const timeOf = (r) => String(field(r, "createdAt") || "");

  data.posts.forEach((r) => {
    if (field(r, "status") === "deleted") return;
    const reasons = looksLikeTest(r);
    if (reasons.length) out.posts.push({
      id: r.id, title: field(r, "title"), summary: String(field(r, "content") || "").slice(0, 80),
      createdAt: timeOf(r), author: authorOf(field(r, "authorId")), status: field(r, "status"), reasons,
    });
  });
  data.comments.forEach((r) => {
    if (field(r, "status") === "deleted") return;
    const reasons = looksLikeTest(r);
    const parentDirty = out.posts.some((p) => p.id === String(field(r, "postId")));
    if (parentDirty) reasons.push("评论挂在测试帖子下");
    if (reasons.length) out.comments.push({
      id: r.id, postId: field(r, "postId"), summary: String(field(r, "content") || "").slice(0, 80),
      createdAt: timeOf(r), author: authorOf(field(r, "authorId")), status: field(r, "status"), reasons,
    });
  });
  data.commissions.forEach((r) => {
    const pseudo = { title: field(r, "title"), content: field(r, "description") };
    const reasons = looksLikeTest(pseudo);
    if (reasons.length) out.commissions.push({
      id: r.id, title: field(r, "title"), summary: String(field(r, "description") || "").slice(0, 80),
      createdAt: timeOf(r), author: authorOf(field(r, "publisherId")), status: field(r, "status"), reasons,
    });
  });
  data.goods.forEach((r) => {
    const pseudo = { title: field(r, "title"), content: field(r, "description") };
    const reasons = looksLikeTest(pseudo);
    if (reasons.length) out.goods.push({
      id: r.id, title: field(r, "title"), summary: String(field(r, "description") || "").slice(0, 80),
      createdAt: timeOf(r), author: authorOf(field(r, "sellerId")), status: field(r, "status"), reasons,
    });
  });
  /* 出价：备注为占位文案，或挂在测试委托下 */
  const dirtyCommIds = new Set(out.commissions.map((c) => c.id));
  data.bids.forEach((r) => {
    const note = String(field(r, "note") || "");
    const reasons = hitRules(note);
    if (dirtyCommIds.has(String(field(r, "commissionId")))) reasons.push("挂在测试委托下");
    if (reasons.length) out.bids.push({
      id: r.id, commissionId: field(r, "commissionId"), summary: note.slice(0, 80),
      createdAt: timeOf(r), author: authorOf(field(r, "userId")), status: field(r, "status"), reasons,
    });
  });
  /* 举报：举报理由为占位文案，或指向测试内容 */
  const dirtyIds = new Set([...out.posts, ...out.comments, ...out.goods, ...out.commissions].map((x) => x.id));
  data.reports.forEach((r) => {
    const reason = String(field(r, "reason") || "");
    const reasons = hitRules(reason);
    if (dirtyIds.has(String(field(r, "targetId")))) reasons.push("指向测试内容");
    if (reasons.length) out.reports.push({
      id: r.id, targetType: field(r, "targetType"), targetId: field(r, "targetId"), summary: reason.slice(0, 80),
      createdAt: timeOf(r), author: authorOf(field(r, "reporterId")), status: field(r, "status"), reasons,
    });
  });
  /* 通知：只清理明确由测试脚本/测试内容产生的（正文含“回归测试/回归诊断/测试”，或引用测试对象） */
  const REGRESSION_NOTICE = /回归测试|回归诊断|【回归|测试委托|测试闲置|《1》|《111|《6》|《10》/;
  data.notifications.forEach((r) => {
    const content = String(field(r, "content") || "");
    const refId = String(field(r, "refId") || "");
    const reasons = [];
    if (REGRESSION_NOTICE.test(content)) reasons.push("测试/回归通知文案");
    if (dirtyIds.has(refId)) reasons.push("引用测试内容");
    if (!reasons.length) return;
    out.notifications.push({
      id: r.id, type: field(r, "type"), summary: content.slice(0, 80), refId,
      createdAt: timeOf(r), author: authorOf(field(r, "userId")), reasons,
    });
  });
  return out;
}

/* ------------------------------ 备份与清理 ------------------------------ */
const HARD_TABLES = ["bids", "commissions", "goods", "reports", "notifications"];

function toSnake(key) {
  const alias = { desc: "description", isAdmin: "is_admin", likedByMe: "liked_by_me", collectedByMe: "collected_by_me" };
  if (alias[key]) return alias[key];
  return String(key).replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

function sqlLiteral(value, key) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (Array.isArray(value)) {
    if (key !== "timeline" && value.every((v) => typeof v === "string" || typeof v === "number")) {
      return `ARRAY[${value.map((v) => `'${String(v).replace(/'/g, "''")}'`).join(", ")}]::text[]`;
    }
    return `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
  }
  if (typeof value === "object") return `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

/* 通用读接口会给每行补 idCardNo/idCardType（null），仅 profiles 表有这两列，导出时剔除 */
function dataColumns(rows) {
  return Object.keys(rows[0]).filter((key) => {
    const snake = toSnake(key);
    return !((snake === "id_card_no" || snake === "id_card_type") && rows.every((r) => r[key] == null || r[key] === ""));
  });
}

function insertSql(table, rows) {
  if (!rows.length) return "";
  const columns = dataColumns(rows);
  const lines = rows.map((row) => `INSERT INTO ${table} (${columns.map(toSnake).join(", ")}) VALUES (${columns.map((c) => sqlLiteral(row[c], toSnake(c))).join(", ")}) ON CONFLICT (id) DO NOTHING;`);
  return lines.join("\n");
}

async function buildBackup(api, data, candidates) {
  const idOf = (rows) => new Set(rows.map((r) => r.id));
  const postIds = idOf(candidates.posts);
  const commentIds = idOf(candidates.comments);
  const commissionIds = idOf(candidates.commissions);
  const goodsIds = idOf(candidates.goods);
  const bidIds = idOf(candidates.bids);
  const reportIds = idOf(candidates.reports);
  const notificationIds = idOf(candidates.notifications);

  const pick = (rows, ids) => rows.filter((r) => ids.has(r.id));

  /* 关联派生记录：委托评价 / 闲置预订 / 闲置还价与面交单（尽量完整，便于回滚） */
  const related = { reviews: [], wants: [], goodsNegotiations: {} };
  try {
    const reviews = await listAll(api, "reviews");
    related.reviews = reviews.filter((r) => commissionIds.has(String(field(r, "commissionId"))));
  } catch (err) {
    console.warn(`  ! 委托评价备份失败：${err.message}`);
  }
  try {
    const wants = await listAll(api, "wants");
    related.wants = wants.filter((r) => goodsIds.has(String(field(r, "goodsId"))));
  } catch (err) {
    console.warn(`  ! 闲置预订备份失败：${err.message}`);
  }
  for (const id of goodsIds) {
    try {
      related.goodsNegotiations[id] = await api.get(`/goods/${id}/negotiation`, "20210001");
    } catch (err) {
      console.warn(`  ! 闲置 ${id} 协商记录备份失败：${err.message}`);
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    apiBase: API_BASE,
    note: "清理前完整行备份。JSON 用于恢复脚本；SQL 可直接在 CloudBase PostgreSQL 控制台执行。",
    candidates,
    records: {
      posts: pick(data.posts, postIds),
      comments: pick(data.comments, commentIds),
      bids: pick(data.bids, bidIds),
      commissions: pick(data.commissions, commissionIds),
      goods: pick(data.goods, goodsIds),
      reports: pick(data.reports, reportIds),
      notifications: pick(data.notifications, notificationIds),
    },
    related,
  };
}

function backupSql(backup) {
  const blocks = [];
  blocks.push(`-- 校园帮线上脏数据回滚备份（生成时间 ${backup.generatedAt}）`);
  blocks.push(`-- 软删除恢复：把 posts/comments 的 status 改回原值；硬删除恢复：按顺序重新插入。\n`);
  const { records } = backup;
  const soft = [];
  records.posts.forEach((r) => soft.push(`UPDATE posts SET status = ${sqlLiteral(field(r, "status"))} WHERE id = ${sqlLiteral(r.id)};`));
  records.comments.forEach((r) => soft.push(`UPDATE comments SET status = ${sqlLiteral(field(r, "status"))} WHERE id = ${sqlLiteral(r.id)};`));
  if (soft.length) blocks.push(`-- 1) 软删除回滚\n${soft.join("\n")}\n`);
  blocks.push(`-- 2) 硬删除恢复（先父后子：commissions → bids；goods → 由 goods_offers/goods_trades 级联重建需另用 JSON 中的协商记录）`);
  blocks.push(insertSql("commissions", records.commissions));
  blocks.push(insertSql("bids", records.bids));
  blocks.push(insertSql("goods", records.goods));
  blocks.push(insertSql("reports", records.reports));
  blocks.push(insertSql("notifications", records.notifications));
  if (backup.related.reviews.length) blocks.push(`-- 委托评价\n${insertSql("reviews", backup.related.reviews)}`);
  if (backup.related.wants.length) blocks.push(`-- 闲置预订\n${insertSql("wants", backup.related.wants)}`);
  return blocks.filter(Boolean).join("\n\n") + "\n";
}

async function applyCleanup(api, candidates) {
  const summary = { posts: 0, comments: 0, bids: 0, commissions: 0, goods: 0, reports: 0, notifications: 0, failed: [] };
  const attempt = async (table, id, fn) => {
    try {
      await fn();
      summary[table] += 1;
    } catch (err) {
      summary.failed.push(`${table}/${id}: ${err.message}`);
    }
  };

  /* 先删子表，避免父记录删除后子记录 404 */
  for (const row of candidates.bids) await attempt("bids", row.id, () => api.remove("bids", row.id));
  for (const row of candidates.commissions) {
    await attempt("commissions", row.id, () => api.remove("commissions", row.id));
  }
  for (const row of candidates.goods) await attempt("goods", row.id, () => api.remove("goods", row.id));
  for (const row of candidates.reports) await attempt("reports", row.id, () => api.remove("reports", row.id));
  for (const row of candidates.notifications) await attempt("notifications", row.id, () => api.remove("notifications", row.id));

  /* 帖子/评论软删除（表本身支持 status=deleted，且前台同步只拉 active） */
  for (const row of candidates.posts) {
    if (row.status === "deleted") continue;
    await attempt("posts", row.id, () => api.update("posts", row.id, { status: "deleted" }));
  }
  for (const row of candidates.comments) {
    if (row.status === "deleted") continue;
    await attempt("comments", row.id, () => api.update("comments", row.id, { status: "deleted" }));
  }
  return summary;
}

/* ------------------------------ 输出 ------------------------------ */
function printList(title, rows, describe) {
  console.log(`\n## ${title}：${rows.length} 条`);
  rows.slice(0, 200).forEach((r) => console.log(`- ${describe(r)}`));
  if (rows.length > 200) console.log(`  ……其余 ${rows.length - 200} 条见 JSON`);
}

function printAll(data, names) {
  const authorOf = (v) => names.get(String(v)) || String(v || "");
  const timeOf = (r) => String(field(r, "createdAt") || "");
  console.log("\n===== 全量帖子 =====");
  data.posts.forEach((r) => console.log(`${r.id} | ${timeOf(r)} | ${authorOf(field(r, "authorId"))} | ${field(r, "status")} | ${field(r, "title")}`));
  console.log("\n===== 全量评论 =====");
  data.comments.forEach((r) => console.log(`${r.id} | ${timeOf(r)} | ${authorOf(field(r, "authorId"))} | post ${field(r, "postId")} | ${field(r, "status")} | ${String(field(r, "content") || "").slice(0, 60)}`));
  console.log("\n===== 全量委托 =====");
  data.commissions.forEach((r) => console.log(`${r.id} | ${timeOf(r)} | ${authorOf(field(r, "publisherId"))} | ${field(r, "status")} | ${field(r, "title")} | ${String(field(r, "description") || "").slice(0, 50)}`));
  console.log("\n===== 全量闲置 =====");
  data.goods.forEach((r) => console.log(`${r.id} | ${timeOf(r)} | ${authorOf(field(r, "sellerId"))} | ${field(r, "status")} | ${field(r, "title")} | ${String(field(r, "description") || "").slice(0, 50)}`));
  console.log("\n===== 全量出价 =====");
  data.bids.forEach((r) => console.log(`${r.id} | ${timeOf(r)} | ${authorOf(field(r, "userId"))} | 委托 ${field(r, "commissionId")} | ${field(r, "status")} | ${String(field(r, "note") || "").slice(0, 50)}`));
  console.log("\n===== 全量举报 =====");
  data.reports.forEach((r) => console.log(`${r.id} | ${timeOf(r)} | ${authorOf(field(r, "reporterId"))} | ${field(r, "targetType")} ${field(r, "targetId")} | ${field(r, "status")} | ${String(field(r, "reason") || "").slice(0, 50)}`));
  console.log(`\n===== 全量通知（${data.notifications.length}）=====`);
  data.notifications.slice(0, 20).forEach((r) => console.log(`${r.id} | ${timeOf(r)} | 用户 ${authorOf(field(r, "userId"))} | ${field(r, "type")} | ${String(field(r, "content") || "").slice(0, 60)}`));
}

function main() {
  const api = new Api();
  return api.login("20210001", PASSWORD)
    .then(() => loadAll(api))
    .then(async (data) => {
      const names = await loadNames(api, data);
      const candidates = summarize(data, names);
      console.log("线上数据总量：", Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])));
      if (has("all")) printAll(data, names);
      printList("论坛帖子（候选）", candidates.posts, (r) => `${r.id} | ${r.title} | ${r.createdAt} | ${r.author} | ${r.status} | ${r.reasons.join("、")}`);
      printList("帖子评论（候选）", candidates.comments, (r) => `${r.id} | ${r.summary} | ${r.createdAt} | ${r.author} | ${r.reasons.join("、")}`);
      printList("委托（候选）", candidates.commissions, (r) => `${r.id} | ${r.title} | ${r.createdAt} | ${r.author} | ${r.status} | ${r.reasons.join("、")}`);
      printList("闲置（候选）", candidates.goods, (r) => `${r.id} | ${r.title} | ${r.createdAt} | ${r.author} | ${r.status} | ${r.reasons.join("、")}`);
      printList("出价（候选）", candidates.bids, (r) => `${r.id} | 委托 ${r.commissionId} | ${r.summary} | ${r.createdAt} | ${r.author} | ${r.reasons.join("、")}`);
      printList("举报（候选）", candidates.reports, (r) => `${r.id} | ${r.targetType} ${r.targetId} | ${r.summary} | ${r.createdAt} | ${r.status} | ${r.reasons.join("、")}`);
      printList("通知（候选）", candidates.notifications, (r) => `${r.id} | ${r.createdAt} | 用户 ${r.author} | ${r.type} | ${r.summary} | ${r.reasons.join("、")}`);

      if (has("json") || has("backup") || has("delete")) {
        mkdirSync(OUT_DIR, { recursive: true });
        const stamp = Date.now();
        const file = resolve(OUT_DIR, `dirty-candidates-${stamp}.json`);
        writeFileSync(file, JSON.stringify({ generatedAt: new Date().toISOString(), totals: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])), candidates }, null, 2));
        console.log(`\n候选清单已写入：${file}`);
      }

      if (has("backup") || has("delete")) {
        mkdirSync(OUT_DIR, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        const backup = await buildBackup(api, data, candidates);
        const jsonFile = resolve(OUT_DIR, `test-data-backup-${stamp}.json`);
        const sqlFile = resolve(OUT_DIR, `test-data-backup-${stamp}.sql`);
        writeFileSync(jsonFile, JSON.stringify(backup, null, 2));
        writeFileSync(sqlFile, backupSql(backup));
        console.log(`\n备份 JSON：${jsonFile}`);
        console.log(`备份 SQL ：${sqlFile}`);
      }

      if (has("delete")) {
        console.log("\n开始清理…");
        const result = await applyCleanup(api, candidates);
        console.log("清理结果：", Object.fromEntries(Object.entries(result).filter(([k]) => k !== "failed")));
        if (result.failed.length) console.log("失败项：\n" + result.failed.map((x) => `  - ${x}`).join("\n"));

        /* 清理后复核：剩余候选、前台列表计数、后台接口可用性 */
        const after = await loadAll(api);
        const afterNames = await loadNames(api, after);
        const remaining = summarize(after, afterNames);
        const activeCount = (rows) => rows.filter((r) => !field(r, "status") || field(r, "status") === "active").length;
        console.log("\n清理后数据量：", {
          posts: after.posts.length, postsActive: activeCount(after.posts),
          comments: after.comments.length, commentsActive: activeCount(after.comments),
          commissions: after.commissions.length, goods: after.goods.length,
          bids: after.bids.length, reports: after.reports.length, notifications: after.notifications.length,
        });
        console.log("清理后仍命中的候选：", Object.fromEntries(Object.entries(remaining).map(([k, v]) => [k, v.length])));
        for (const path of ["/admin/stats", "/admin/content?page=1&pageSize=10", "/admin/comments?page=1&pageSize=10", "/admin/orders?page=1&pageSize=10", "/admin/reports?page=1&pageSize=10"]) {
          try { await api.request("GET", path, { token: api.tokenOf("20210001") }); console.log(`  后台接口 OK：${path}`); }
          catch (err) { console.log(`  后台接口失败：${path} -> ${err.message}`); }
        }
      }
    })
    .catch((err) => {
      console.error("排查失败：", err.message, err.body ? JSON.stringify(err.body) : "");
      process.exitCode = 1;
    });
}

main();
