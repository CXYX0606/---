/* cleanup-demo.mjs —— 一键清理「校园帮」演示数据
 * 特点：
 *   1. 只删除由 seed-demo.mjs 生成的数据（确定性 id + legacy_id 标记 + 运行期通知/credit 记录）；
 *   2. 预约/出价/面交/互评等派生记录通过删除商品/委托/帖子级联清理；
 *   3. 演示期间产生的信用分回滚为原值（信用流水本身为审计记录，数据库无删除接口，保留可追溯）；
 *   4. 恢复灌数据前的课表设置，并删除本次导入的 PDF 课程。
 *
 * 用法：node tools/cleanup-demo.mjs [--api=https://...]
 */
import {
  Api, ALL_DEMO_IDS, ACCOUNTS, PASSWORD, ids, readState, writeState,
  field,
} from "./demo-data.mjs";

function argValue(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : "";
}

const log = (...args) => console.log(...args);

function flatten(group) {
  return Object.values(group).filter((v) => typeof v === "string");
}

export async function cleanupDemo({ api = new Api(), verbose = true } = {}) {
  const state = readState();
  const startedAt = state && state.startedAt ? Date.parse(state.startedAt) : 0;

  // 登录全部演示账号（管理员用于删除与信用调整，其余用于课表/通知）
  const users = new Map();
  for (const account of ACCOUNTS) {
    try {
      const session = await api.login(account.sid, PASSWORD);
      users.set(account.sid, session.user);
    } catch (err) {
      if (account.register) continue; /* 首次运行时演示学生可能尚未注册 */
      throw new Error(`清理需要演示账号可登录：${account.sid} / ${PASSWORD}（${err.message}）`);
    }
  }
  const demoUserIds = new Set([...users.values()].map((u) => u.id));
  const adminSid = "20210001";

  /* 状态文件缺少 tradeIds 时，从商品协商记录里补齐交易单号，
   * 供「已售出互评」产生的信用分回滚使用。 */
  const derivedTradeIds = new Set((state && state.tradeIds) || []);
  for (const goodsId of Object.values(ids.goods)) {
    try {
      const negotiation = await api.get(`/goods/${goodsId}/negotiation`, adminSid);
      if (negotiation && negotiation.trade && negotiation.trade.id) derivedTradeIds.add(negotiation.trade.id);
    } catch {
      // 商品不存在或已被清理：忽略
    }
  }

  const summary = {};
  const bump = (table, delta = 1) => { summary[table] = (summary[table] || 0) + delta; };

  // 1) 先扫描通知：互动/交易通知没有标记，只能按引用对象与创建时间识别
  const notificationIds = new Set(flatten(ids.notifications));
  let notificationDeleted = 0;
  for (const [sid, user] of users) {
    for (let offset = 0; offset < 1000; offset += 50) {
      let rows = [];
      try {
        rows = await api.list("notifications", { user_id: `eq.${user.id}`, limit: 50, offset, order: "created_at.desc" }, sid);
      } catch {
        break;
      }
      if (!rows.length) break;
      for (const row of rows) {
        const id = field(row, "id");
        const refId = field(row, "refId");
        const content = String(field(row, "content") || "");
        const dedupeKey = String(row.dedupeKey || "");
        const createdAt = Date.parse(String(field(row, "createdAt") || ""));
        const createdDuringSeed = startedAt > 0 && Number.isFinite(createdAt) && createdAt >= startedAt - 5000;
        const shouldDelete = notificationIds.has(id)
          || (refId && ALL_DEMO_IDS.includes(refId))
          || content.includes("【演示】")
          || dedupeKey.startsWith("demo")
          || (createdDuringSeed && refId && demoUserIds.has(refId));
        if (!shouldDelete) continue;
        const deleted = await api.removeQuiet("notifications", id, adminSid);
        if (deleted) notificationDeleted += 1;
      }
      if (rows.length < 50) break;
    }
  }
  if (notificationDeleted) bump("notifications", notificationDeleted);

  // 2) 按依赖顺序删除主体数据；派生表由数据库级联清理
  const deleteGroups = [
    ["goods", ids.goods],
    ["commissions", ids.commissions],
    ["posts", ids.posts],
    ["comments", ids.comments],
    ["bids", ids.bids],
    ["reviews", ids.reviews],
    ["wants", ids.wants],
    ["likes", ids.likes],
    ["collections", ids.collections],
    ["follows", ids.follows],
  ];
  for (const [table, group] of deleteGroups) {
    for (const id of flatten(group)) {
      const deleted = await api.removeQuiet(table, id, adminSid);
      if (deleted) bump(table, 1);
    }
  }
  for (const id of flatten(ids.notifications)) {
    const deleted = await api.removeQuiet("notifications", id, adminSid);
    if (deleted) bump("notifications", 1);
  }

  // 3) 删除本次导入的 PDF 课程并恢复旧课表设置
  if (state && Array.isArray(state.schedules)) {
    let coursesDeleted = 0;
    for (const item of state.schedules) {
      if (!users.has(item.sid)) continue;
      for (const courseId of item.courseIds || []) {
        try {
          await api.request("DELETE", `/campus/schedule/courses/${encodeURIComponent(courseId)}`, {
            token: api.tokenOf(item.sid),
          });
          coursesDeleted += 1;
        } catch (err) {
          if (!(err && err.status === 404)) {
            if (verbose) log(`  · 课程 ${courseId} 删除失败：${err.message}`);
          }
        }
      }
      if (item.previousSettings) {
        try {
          await api.patch("/campus/schedule", {
            semesterStart: item.previousSettings.semesterStart || "",
            acceptMode: item.previousSettings.acceptMode || "auto",
            homeArea: item.previousSettings.homeArea || "",
            timetableImageUrl: item.previousSettings.timetableImageUrl || "",
          }, item.sid);
        } catch (err) {
          if (verbose) log(`  · ${item.sid} 课表设置恢复失败：${err.message}`);
        }
      }
    }
    if (coursesDeleted) bump("schedule_courses", coursesDeleted);
  }

  // 4) 信用分恢复：优先按灌数据前记录的基线精确恢复；老状态文件没有基线时按流水回滚
  if (state) {
    let adjusted = 0;
    const baseline = state.baselineCredits || null;
    if (baseline) {
      for (const [sid, user] of users) {
        const target = Number(baseline[sid]);
        const current = Number(user.credit);
        if (!Number.isFinite(target) || !Number.isFinite(current)) continue;
        const delta = target - current;
        if (!delta) continue;
        try {
          await api.patch(`/admin/users/${user.id}/credit`, {
            delta,
            reason: "清理演示数据：恢复灌入前信用分",
          }, adminSid);
          adjusted += 1;
        } catch (err) {
          if (verbose) log(`  · 用户 ${sid} 信用分恢复失败：${err.message}`);
        }
      }
    } else {
      const deltas = new Map();
      try {
        for (let page = 1; page <= 20; page += 1) {
          const payload = await api.request("GET", "/admin/credit/logs", {
            token: api.tokenOf(adminSid),
            query: { page, pageSize: 50 },
          });
          const rows = Array.isArray(payload && payload.data) ? payload.data : [];
          for (const row of rows) {
            const userId = field(row, "userId");
            const refId = field(row, "refId");
            const reason = String(field(row, "reason") || "");
            const ts = Date.parse(String(field(row, "ts") || ""));
            if (!demoUserIds.has(userId)) continue;
            if (reason.startsWith("清理演示")) continue;
            const fromManual = reason.startsWith("【演示】");
            const fromTrade = startedAt > 0 && Number.isFinite(ts) && ts >= startedAt - 5000 && refId && derivedTradeIds.has(refId);
            if (!fromManual && !fromTrade) continue;
            deltas.set(userId, (deltas.get(userId) || 0) + Number(field(row, "delta") || 0));
          }
          if (rows.length < 50) break;
        }
      } catch (err) {
        if (verbose) log(`  · 信用流水读取失败，跳过信用回滚：${err.message}`);
      }
      for (const [userId, delta] of deltas) {
        if (!delta) continue;
        try {
          await api.patch(`/admin/users/${userId}/credit`, {
            delta: -delta,
            reason: "清理演示数据：回滚信用分",
          }, adminSid);
          adjusted += 1;
        } catch (err) {
          if (verbose) log(`  · 用户 ${userId} 信用回滚失败：${err.message}`);
        }
      }
    }
    if (adjusted) bump("credit_restored_users", adjusted);
    state.creditRolledBack = true;
    state.cleanedAt = new Date().toISOString();
    state.cleanSummary = summary;
    writeState(state);
  }

  return summary;
}

if (process.argv[1] && process.argv[1].endsWith("cleanup-demo.mjs")) {
  const api = new Api(argValue("api") || undefined);
  log("开始清理演示数据…");
  cleanupDemo({ api })
    .then((summary) => {
      log("清理完成：");
      const entries = Object.entries(summary);
      if (!entries.length) log("  （没有发现需要清理的演示数据）");
      entries.forEach(([table, count]) => log(`  ${table}: ${count} 条`));
    })
    .catch((err) => {
      console.error("清理失败：", err.message);
      if (err.body) console.error(JSON.stringify(err.body));
      process.exit(1);
    });
}
