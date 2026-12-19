/* regression-e2e.mjs —— 「校园帮」上线前全流程回归（真实接口）
 *
 * 覆盖：注册/登录 → 发帖 → 评论/回复/点赞/收藏 → 通知 → 委托（普通/急单）
 *      → 接单申请/撤回/重新申请 → 接受/取消 → 闲置发布 → 还价/接受
 *      → 面交双方确认 → 互评/信用分 → 课表 PDF 导入 → 上课中/下课前推荐
 *      → AI 一句话发单/帖子转委托 → 后台（内容/用户/举报/信用/审计）
 *
 * 所有测试数据使用 regression-20261219-* 标记和确定性 id，脚本结束会自行清理；
 * 演示账号本身的信用分变化会在结束后恢复。
 *
 * 用法：node tools/regression-e2e.mjs [--api=https://.../api]
 */
import { readFileSync } from "node:fs";
import { Api, PDF_PATH, PASSWORD, ACCOUNTS, demoUuid, field } from "./demo-data.mjs";

function argValue(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : "";
}

const api = new Api(argValue("api") || undefined);
const REG = "regression-20261219";
const rid = (key) => demoUuid(`reg:${key}`);
const TAG = "【回归】";
const results = [];
const state = {
  postId: rid("post"),
  commentId: rid("comment"),
  replyId: rid("reply"),
  likeId: rid("like"),
  collectionId: rid("collection"),
  followId: rid("follow"),
  commNormalId: rid("comm-normal"),
  commUrgentId: rid("comm-urgent"),
  commUnverifiedId: rid("comm-unverified"),
  goodsId: rid("goods"),
  reportId: rid("report"),
  bidId: "",
  tradeId: "",
  postDeletedByAdmin: false,
  extraRefs: [rid("post"), rid("comm-normal"), rid("comm-urgent"), rid("comm-unverified"), rid("goods"), rid("report")],
};

let current = 0;
async function step(name, fn) {
  current += 1;
  const label = `${String(current).padStart(2, "0")}. ${name}`;
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
    console.log(`  PASS  ${label}${detail ? ` —— ${detail}` : ""}`);
    return { ok: true, detail };
  } catch (err) {
    results.push({ name, ok: false, detail: err.message, body: err.body });
    console.log(`  FAIL  ${label} —— ${err.message}`);
    if (err.body) console.log(`         ${JSON.stringify(err.body)}`);
    return { ok: false, detail: err.message };
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function expectStatus(promise, status, message) {
  return promise.then(
    (value) => { throw new Error(`${message}（预期 ${status}，实际成功）`); },
    (err) => {
      if (err.status !== status) throw new Error(`${message}（预期 ${status}，实际 ${err.status}：${err.message}）`);
      return err;
    },
  );
}
const uid = (sid) => {
  const user = api.users.get(sid);
  if (!user) throw new Error(`账号未登录：${sid}`);
  return user.id;
};

async function loginAll() {
  for (const account of ACCOUNTS) {
    try {
      await api.login(account.sid, PASSWORD);
    } catch (err) {
      if (!account.register) throw err;
      try {
        await api.request("POST", "/auth/register", {
          body: {
            sid: account.sid, name: account.name, password: PASSWORD,
            class: account.className || "人工智能2102",
            phone: account.phone || "13700008808", college: account.college || "col1",
          },
          timeoutMs: 30000,
        });
      } catch (registerErr) {
        if (registerErr.status !== 409) throw registerErr;
      }
      await api.login(account.sid, PASSWORD);
    }
  }
}

async function cleanupAfter() {
  console.log("\n[清理] 删除回归测试数据…");
  // 报告 / 商品 / 委托 / 帖子按 id 删除；出价、面交、互评、接单申请随主体级联
  for (const [table, id] of [
    ["reports", state.reportId],
    ["goods", state.goodsId],
    ["commissions", state.commNormalId],
    ["commissions", state.commUrgentId],
    ["commissions", state.commUnverifiedId],
    ["posts", state.postId],
    ["comments", state.commentId],
    ["comments", state.replyId],
    ["likes", state.likeId],
    ["collections", state.collectionId],
    ["follows", state.followId],
  ]) {
    try { await api.removeQuiet(table, id, "20210001"); } catch (err) { console.log(`  · ${table} ${id} 删除失败：${err.message}`); }
  }
  // 清理引用测试对象的通知
  const refs = new Set(state.extraRefs);
  let deleted = 0;
  for (const account of ACCOUNTS) {
    if (!api.users.has(account.sid)) continue;
    let rows = [];
    for (let offset = 0; offset < 200; offset += 50) {
      const page = await api.list("notifications", { user_id: `eq.${uid(account.sid)}`, limit: 50, offset, order: "created_at.desc" }, account.sid).catch(() => []);
      rows = rows.concat(page);
      if (page.length < 50) break;
    }
    for (const row of rows) {
      const refId = field(row, "refId");
      const content = String(field(row, "content") || "");
      if (!refs.has(refId) && !content.includes(TAG)) continue;
      try {
        if (await api.removeQuiet("notifications", field(row, "id"), "20210001")) deleted += 1;
      } catch { /* ignore */ }
    }
  }
  console.log(`  已删除通知 ${deleted} 条`);
}

async function main() {
  console.log(`「校园帮」全流程回归 —— ${api.base}`);
  await loginAll();
  console.log(`  账号就绪：${[...api.users.keys()].join(" / ")}\n`);

  /* ---------- 注册 / 登录 ---------- */
  await step("注册 / 登录（20210008 演示学生）", async () => {
    const user = api.users.get("20210008");
    assert(user && user.sid === "20210008", "20210008 登录失败");
    return `${user.name}，credit=${user.credit}`;
  });

  /* ---------- 发帖 ---------- */
  await step("发帖（图文帖）", async () => {
    const data = await api.create("posts", {
      id: state.postId,
      authorId: uid("20210003"),
      title: `${TAG}期末资料互换：高数笔记换英语作文模板`,
      content: `${TAG}高数（上）笔记整理了两本，想换一份英语作文模板。可以约在 A3 教学楼一楼，今晚或明天下午都行。`,
      tags: ["学习", "互换"],
      collegeId: "col2",
      images: ["images/posts/study.jpg"],
      status: "active",
      legacyId: `${REG}-post`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }, "20210003");
    assert(data && data.id === state.postId, "帖子未返回预期 id");
    return "已发布并返回 id";
  });

  await step("评论 + 楼中楼回复", async () => {
    await api.create("comments", {
      id: state.commentId, postId: state.postId, authorId: uid("20210002"),
      content: "我有英语作文模板，晚上 A3 见？", status: "active",
      legacyId: `${REG}-comment`, createdAt: new Date().toISOString(),
    }, "20210002");
    await api.create("comments", {
      id: state.replyId, postId: state.postId, authorId: uid("20210003"),
      parentId: state.commentId, content: "可以，七点我在 A3 一楼等你。", status: "active",
      legacyId: `${REG}-reply`, createdAt: new Date().toISOString(),
    }, "20210003");
    return "1 条评论 + 1 条回复";
  });

  await step("点赞 + 收藏", async () => {
    await api.create("likes", {
      id: state.likeId, userId: uid("20210002"), targetType: "post", targetId: state.postId,
      createdAt: new Date().toISOString(),
    }, "20210002");
    await api.create("collections", {
      id: state.collectionId, userId: uid("20210004"), targetType: "post", targetId: state.postId,
      createdAt: new Date().toISOString(),
    }, "20210004");
    return "点赞 1、收藏 1";
  });

  await step("关注 / 粉丝关系", async () => {
    await api.create("follows", {
      id: state.followId, followerId: uid("20210008"), followeeId: uid("20210003"),
      createdAt: new Date().toISOString(),
    }, "20210008");
    const rows = await api.list("follows", { follower_id: `eq.${uid("20210008")}` }, "20210008");
    assert(rows.some((row) => field(row, "followeeId") === uid("20210003")), "关注记录未写入");
    return "20210008 → 20210003";
  });

  await step("互动通知送达", async () => {
    const rows = await api.list("notifications", { user_id: `eq.${uid("20210003")}`, limit: 50, order: "created_at.desc" }, "20210003");
    const related = rows.filter((row) => field(row, "refId") === state.postId);
    assert(related.length >= 2, `作者只收到 ${related.length} 条互动通知`);
    return `作者收到 ${related.length} 条（含评论/点赞）`;
  });

  /* ---------- 委托 ---------- */
  await step("发布普通委托", async () => {
    await api.create("commissions", {
      id: state.commNormalId, orderNo: `REG-N-${Date.now()}`,
      publisherId: uid("20210002"), title: `${TAG}帮取一个快递（C1 到 A3）`,
      description: `${TAG}快递在 C1 栋 3 号门快递架，送到 A3 一楼大厅。`,
      category: "代取快递", price: 12,
      deadline: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      location: "C1栋 3号门 → A3教学楼",
      pickupArea: "C1", pickupDetail: "C1栋 3号门快递架",
      dropoffArea: "A3", dropoffDetail: "A3教学楼一层大厅",
      urgent: false, status: "待接单", frozen: false, frozenAmount: 0,
      images: [], legacyId: `${REG}-comm-normal`,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    }, "20210002");
    return "待接单";
  });

  await step("接单申请 → 撤回 → 重新申请", async () => {
    const bid = await api.create("bids", {
      commissionId: state.commNormalId, userId: uid("20210005"),
      quote: 12, note: "我在 C1，十分钟能到。", status: "待选",
      legacyId: `${REG}-bid`, createdAt: new Date().toISOString(),
    }, "20210005");
    state.bidId = bid.id;
    assert(state.bidId, "接单申请未返回 id");
    const withdrawn = await api.post(`/bids/${state.bidId}/withdraw`, {}, "20210005");
    assert(field(withdrawn, "status") === "未选中", `撤回后状态为 ${field(withdrawn, "status")}`);
    const reapplied = await api.post(`/bids/${state.bidId}/reapply`, { quote: 10, note: "可以顺路带，10 元就行。" }, "20210005");
    assert(field(reapplied, "status") === "待选", `重新申请后状态为 ${field(reapplied, "status")}`);
    return "待选 → 已撤回 → 待选";
  });

  await step("接受申请 + 取消委托", async () => {
    await api.update("bids", state.bidId, { status: "选中" }, "20210002");
    await api.update("commissions", state.commNormalId, {
      status: "已接单", acceptedBy: uid("20210005"), updatedAt: new Date().toISOString(),
    }, "20210002");
    let rows = await api.list("commissions", { id: `eq.${state.commNormalId}` }, "20210002");
    assert(field(rows[0], "status") === "已接单" && field(rows[0], "acceptedBy") === uid("20210005"), "接受申请后状态/接单人不对");
    await api.update("commissions", state.commNormalId, {
      status: "已取消", cancelReason: "临时不需要了", cancelBy: uid("20210002"),
      cancelPenalized: false, updatedAt: new Date().toISOString(),
    }, "20210002");
    rows = await api.list("commissions", { id: `eq.${state.commNormalId}` }, "20210002");
    assert(field(rows[0], "status") === "已取消", `取消后状态为 ${field(rows[0], "status")}`);
    const notifications = await api.list("notifications", { user_id: `eq.${uid("20210005")}`, limit: 50 }, "20210005");
    assert(notifications.some((row) => field(row, "refId") === state.commNormalId), "接单者没有收到通知");
    return "已接单 → 已取消，接单者收到通知";
  });

  await step("急单一键接单（已实名）", async () => {
    await api.create("commissions", {
      id: state.commUrgentId, orderNo: `REG-U-${Date.now()}`,
      publisherId: uid("20210002"), title: `${TAG}急！东门取文件送到 C5`,
      description: `${TAG}文件在东门快递柜，半小时内送到 C5。`,
      category: "代取快递", price: 15,
      deadline: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
      location: "东门 → C5栋", pickupArea: "GATE-EAST", pickupDetail: "东门保安亭旁快递柜",
      dropoffArea: "C5", dropoffDetail: "C5栋 1楼门厅",
      urgent: true, status: "待接单", frozen: false, frozenAmount: 0,
      images: [], legacyId: `${REG}-comm-urgent`,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    }, "20210002");
    const grabbed = await api.post(`/commissions/${state.commUrgentId}/grab`, {}, "20210005");
    assert(field(grabbed, "status") === "已接单" && field(grabbed, "acceptedBy") === uid("20210005"), "急单接单状态不对");
    const again = await expectStatus(
      api.post(`/commissions/${state.commUrgentId}/grab`, {}, "20210006"), 409, "第二人抢已接走的急单应失败",
    );
    assert(again.code === "INVALID_STATE", `第二人抢单错误码为 ${again.code}`);
    return "一人成功，第二人收到 409";
  });

  await step("未实名用户抢急单被拦截", async () => {
    await api.create("commissions", {
      id: state.commUnverifiedId, orderNo: `REG-V-${Date.now()}`,
      publisherId: uid("20210002"), title: `${TAG}未实名拦截测试急单`,
      description: `${TAG}用于验证未实名用户不能抢单。`,
      category: "代取快递", price: 10,
      deadline: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
      location: "C2栋 → A3教学楼", pickupArea: "C2", pickupDetail: "C2栋快递柜",
      dropoffArea: "A3", dropoffDetail: "A3教学楼",
      urgent: true, status: "待接单", frozen: false, frozenAmount: 0,
      images: [], legacyId: `${REG}-comm-unverified`,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    }, "20210002");
    const err = await expectStatus(
      api.post(`/commissions/${state.commUnverifiedId}/grab`, {}, "20210004"), 403, "未实名用户抢急单应 403",
    );
    assert(err.code === "NOT_VERIFIED", `错误码为 ${err.code}`);
    return "403 NOT_VERIFIED";
  });

  /* ---------- 闲置交易 ---------- */
  let creditBefore = {};
  await step("闲置发布（区域 + 图片）", async () => {
    creditBefore = {
      seller: Number(field(await api.get("/users/me", "20210002"), "credit")),
      buyer: Number(field(await api.get("/users/me", "20210003"), "credit")),
    };
    await api.create("goods", {
      id: state.goodsId, orderNo: `REG-G-${Date.now()}`,
      sellerId: uid("20210002"), title: `${TAG}罗技无线鼠标`,
      description: `${TAG}自用罗技无线鼠标，功能正常，C2 栋可当面验货。`,
      category: "数码电子", quality: "九成新", price: 100, origin: 199,
      location: "C2 C2栋 302", locationArea: "C2", locationDetail: "C2栋 302",
      contact: "站内留言", bargainable: true, status: "在售",
      images: ["images/goods/g1.jpg"], legacyId: `${REG}-goods`,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    }, "20210002");
    const rows = await api.list("goods", { id: `eq.${state.goodsId}` }, "20210002");
    assert(field(rows[0], "locationArea") === "C2", "区域未保存");
    assert(Array.isArray(field(rows[0], "images")) && field(rows[0], "images").length === 1, "图片未保存");
    return "区域 C2、图片 1 张";
  });

  await step("出价 → 还价 → 接受", async () => {
    const offer = await api.post(`/goods/${state.goodsId}/offers`, { amount: 90, message: "90 可以吗？今晚 C2 面交。" }, "20210003");
    assert(offer.id, "出价未返回 id");
    const counter = await api.post(`/goods/offers/${offer.id}/counter`, { amount: 95, message: "95 吧，鼠标很新。" }, "20210002");
    assert(field(counter, "status") === "待回应", "还价后状态不对");
    // 还价后原出价变为「已反报价」，买家接受卖家最新一条「待回应」还价
    const negotiation = await api.get(`/goods/${state.goodsId}/negotiation`, "20210002");
    const latest = (negotiation.offers || []).find((item) => field(item, "status") === "待回应" && field(item, "fromRole") === "seller");
    assert(latest, "没有找到卖家待回应的还价");
    const deal = await api.post(`/goods/offers/${latest.id}/accept`, {}, "20210003");
    state.tradeId = field(deal.trade || deal, "id");
    assert(state.tradeId, "接受还价后未生成交易单");
    const goodsRows = await api.list("goods", { id: `eq.${state.goodsId}` }, "20210002");
    assert(field(goodsRows[0], "status") === "已预订", `接受后商品状态为 ${field(goodsRows[0], "status")}`);
    return `交易单 ${state.tradeId.slice(0, 8)}…，商品已预订`;
  });

  await step("面交双方确认", async () => {
    await api.post(`/goods/trades/${state.tradeId}/confirm`, {}, "20210002");
    const done = await api.post(`/goods/trades/${state.tradeId}/confirm`, {}, "20210003");
    assert(field(done, "completed") === true, "双方确认后未完成");
    const goodsRows = await api.list("goods", { id: `eq.${state.goodsId}` }, "20210002");
    assert(field(goodsRows[0], "status") === "已售出", `确认后商品状态为 ${field(goodsRows[0], "status")}`);
    return "交易已完成，商品已售出";
  });

  await step("互评 + 信用分变化", async () => {
    await api.post(`/goods/trades/${state.tradeId}/review`, { rating: "好评", content: `${TAG}鼠标和描述一致，交易顺利。` }, "20210003");
    await api.post(`/goods/trades/${state.tradeId}/review`, { rating: "好评", content: `${TAG}买家很爽快，按时面交。` }, "20210002");
    const negotiation = await api.get(`/goods/${state.goodsId}/negotiation`, "20210002");
    assert((negotiation.reviews || []).length === 2, "互评数量不对");
    const creditAfter = {
      seller: Number(field(await api.get("/users/me", "20210002"), "credit")),
      buyer: Number(field(await api.get("/users/me", "20210003"), "credit")),
    };
    assert(creditAfter.seller === creditBefore.seller + 1, `卖家信用分 ${creditBefore.seller} → ${creditAfter.seller}，预期 +1`);
    assert(creditAfter.buyer === creditBefore.buyer + 1, `买家信用分 ${creditBefore.buyer} → ${creditAfter.buyer}，预期 +1`);
    return `买卖双方各 +1（${creditBefore.seller}→${creditAfter.seller} / ${creditBefore.buyer}→${creditAfter.buyer}）`;
  });

  await step("恢复回归产生的信用分", async () => {
    const sellerNow = Number(field(await api.get("/users/me", "20210002"), "credit"));
    const buyerNow = Number(field(await api.get("/users/me", "20210003"), "credit"));
    await api.patch(`/admin/users/${uid("20210002")}/credit`, { delta: creditBefore.seller - sellerNow, reason: "回归测试：恢复信用分" }, "20210001");
    await api.patch(`/admin/users/${uid("20210003")}/credit`, { delta: creditBefore.buyer - buyerNow, reason: "回归测试：恢复信用分" }, "20210001");
    return "已恢复";
  });

  /* ---------- 课表 / 推荐 ---------- */
  await step("课表 PDF 导入", async () => {
    const base64 = readFileSync(PDF_PATH).toString("base64");
    const payload = await api.post("/campus/schedule/import", { format: "pdf", content: base64 }, "20210001");
    const courses = Array.isArray(payload.courses) ? payload.courses : [];
    assert(payload.imported > 0 || courses.length > 0, "PDF 未解析出课程");
    return `导入 ${payload.imported ?? courses.length} 门，当前周 ${payload.currentWeek}`;
  });

  await step("上课中 / 下课前 10 分钟 / 顺路推荐", async () => {
    const inClass = await api.request("GET", "/campus/recommendations", {
      token: api.tokenOf("20210001"), query: { now: "2026-12-18T08:45:00+08:00" },
    });
    const inClassData = inClass.data || inClass;
    assert(inClassData.nowClass && inClassData.nowClass.status === "in_class", `08:45 状态为 ${inClassData.nowClass && inClassData.nowClass.status}`);
    const beforeEnd = await api.request("GET", "/campus/recommendations", {
      token: api.tokenOf("20210001"), query: { now: "2026-12-18T11:31:00+08:00" },
    });
    const beforeData = beforeEnd.data || beforeEnd;
    assert(beforeData.decision && beforeData.decision.status === "before_end", `11:31 决策为 ${beforeData.decision && beforeData.decision.status}`);
    assert(Array.isArray(beforeData.recommendations), "推荐列表缺失");
    return `上课中=in_class；下课前=before_end；推荐 ${beforeData.recommendations.length} 条`;
  });

  /* ---------- AI ---------- */
  await step("AI 一句话发单", async () => {
    const status = await api.get("/ai/status", "20210001");
    assert(status && status.configured === true, "AI 未配置");
    const payload = await api.post("/ai/commission-draft", {
      text: "明天下午三点前帮我把东门快递柜的文件送到 C5，比较急，预算 15 元",
    }, "20210001");
    const draft = payload.draft || payload;
    assert(draft.title && draft.price === 15 && draft.urgent === true, "AI 草稿字段不完整");
    return `「${draft.title}」¥${draft.price} urgent=${draft.urgent}`;
  });

  await step("求助帖转委托（AI 草稿）", async () => {
    const payload = await api.post("/ai/commission-draft", {
      text: "求助：明天下午有没有同学顺路帮我把 A3 打印店的两份报告带到 C5 五楼，大概十分钟，愿意付 10 元。",
    }, "20210001");
    const draft = payload.draft || payload;
    assert(draft.title && draft.category, "帖子转委托草稿字段不完整");
    return `分类=${draft.category}，标题=${draft.title}`;
  });

  /* ---------- 后台 ---------- */
  await step("后台数据概览", async () => {
    const auth = { token: api.tokenOf("20210001") };
    const [statsEnvelope, contentEnvelope, usersEnvelope, credit, logsEnvelope, auditEnvelope, reportsEnvelope] = await Promise.all([
      api.request("GET", "/admin/stats", auth),
      api.request("GET", "/admin/content", { ...auth, query: { page: 1, pageSize: 5 } }),
      api.request("GET", "/admin/users", { ...auth, query: { page: 1, pageSize: 5 } }),
      api.get("/admin/credit/overview", "20210001"),
      api.request("GET", "/admin/credit/logs", { ...auth, query: { page: 1, pageSize: 5 } }),
      api.request("GET", "/admin/audit-logs", { ...auth, query: { page: 1, pageSize: 5 } }),
      api.request("GET", "/admin/reports", { ...auth, query: { page: 1, pageSize: 5 } }),
    ]);
    const stats = statsEnvelope.data || statsEnvelope;
    assert(stats && typeof stats === "object", "stats 为空");
    assert(Array.isArray(contentEnvelope.data), "content 列表异常");
    assert(Array.isArray(usersEnvelope.data), "users 列表异常");
    assert(credit && typeof credit === "object", "credit overview 为空");
    assert(Array.isArray(logsEnvelope.data), "credit logs 异常");
    assert(Array.isArray(auditEnvelope.data), "audit logs 异常");
    assert(Array.isArray(reportsEnvelope.data), "reports 异常");
    return `内容 ${contentEnvelope.total} / 用户 ${usersEnvelope.total} / 举报 ${reportsEnvelope.total} / 审计 ${auditEnvelope.total}`;
  });

  await step("后台删帖（软删除）", async () => {
    await api.request("DELETE", `/admin/posts/${state.postId}`, { token: api.tokenOf("20210001") });
    const rows = await api.list("posts", { id: `eq.${state.postId}` }, "20210001");
    assert(field(rows[0], "status") === "deleted", `删帖后状态为 ${field(rows[0], "status")}`);
    state.postDeletedByAdmin = true;
    return "status=deleted";
  });

  await step("后台举报处理 + 系统通知", async () => {
    await api.create("reports", {
      id: state.reportId, reporterId: uid("20210006"), targetType: "post",
      targetId: state.postId, reason: `${TAG}帖子内容疑似重复发布，请核实。`, status: "待处理",
      createdAt: new Date().toISOString(),
    }, "20210006");
    const handled = await api.patch(`/admin/reports/${state.reportId}`, {
      status: "已处理", result: `${TAG}已核实，提醒作者注意排版。`, penalize: false,
    }, "20210001");
    assert(handled && handled.ok === true, "举报未处理");
    const reportRows = await api.list("reports", { id: `eq.${state.reportId}` }, "20210001");
    assert(field(reportRows[0], "status") === "已处理", `举报状态为 ${field(reportRows[0], "status")}`);
    const notifications = await api.list("notifications", { user_id: `eq.${uid("20210006")}`, limit: 50 }, "20210006");
    assert(notifications.some((row) => String(field(row, "content") || "").includes("举报")), "举报人未收到处理通知");
    return "已处理，举报人收到系统通知";
  });

  /* ---------- 清理 ---------- */
  await cleanupAfter();

  const failed = results.filter((item) => !item.ok);
  console.log(`\n结果：${results.length - failed.length}/${results.length} 通过`);
  if (failed.length) {
    console.log("失败项：");
    failed.forEach((item) => console.log(`  - ${item.name}：${item.detail}`));
    process.exitCode = 2;
  }
}

main().catch((err) => {
  console.error("\n回归脚本异常：", err.message);
  if (err.body) console.error(JSON.stringify(err.body));
  process.exit(1);
});
