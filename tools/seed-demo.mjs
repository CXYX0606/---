/* seed-demo.mjs —— 「校园帮」演示数据灌入脚本（可重复执行）
 *
 * 数据全部通过线上后端公开接口写入，不直连数据库、不改表结构：
 *   - 固定演示账号：20210001 ~ 20210007（密码 123456）
 *   - 所有主键为确定性 UUID，legacy_id 统一为 demo-20261219-*，便于清理与识别
 *   - 覆盖：论坛（八学院/长文/图片/求助/通知）、评论回复、点赞收藏、关注、
 *           委托（待接单/急单/已接单/进行中/待验收/已完成/已取消/已过期）、接单申请、
 *           闲置（多品类/在售/已预订/已售出/还价记录/面交互评）、信用分、消息通知、
 *           课表 PDF 导入、顺路推荐与个人主页关系
 *
 * 用法：
 *   node tools/seed-demo.mjs                 # 先清理旧演示数据，再灌入
 *   node tools/seed-demo.mjs --keep          # 保留旧演示数据直接追加（不推荐）
 *   node tools/seed-demo.mjs --api=https://.../api
 */
import { readFileSync } from "node:fs";
import {
  Api, ACCOUNTS, PASSWORD, POSTS, COMMENTS, LIKES, COLLECTIONS, FOLLOWS,
  COMMISSIONS, BIDS, COMMISSION_REVIEWS, GOODS, WANTS, OFFER_THREADS,
  SYSTEM_NOTIFICATIONS, CREDIT_ADJUSTMENTS, ids, ago, legacyId, PDF_PATH, API_BASE,
  readState, writeState, field,
} from "./demo-data.mjs";
import { cleanupDemo } from "./cleanup-demo.mjs";

function arg(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}`));
  return hit || "";
}
function argValue(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : "";
}

const api = new Api(argValue("api") || API_BASE);
const log = (...args) => console.log(...args);
const users = new Map();
const userId = (sid) => {
  const user = users.get(sid);
  if (!user) throw new Error(`账号未登录：${sid}`);
  return user.id;
};
const userName = (sid) => users.get(sid)?.name || sid;

const state = {
  startedAt: new Date().toISOString(),
  apiBase: api.base,
  createdAt: new Date().toISOString(),
  tradeIds: [],
  schedules: [],
  creditRolledBack: false,
};

async function create(table, body, sid = "20210001", label = "") {
  try {
    return await api.create(table, body, sid);
  } catch (err) {
    console.error(`\n[写入失败] ${table} ${label} (${sid})`);
    if (err.body) console.error(JSON.stringify(err.body, null, 2));
    throw err;
  }
}

async function action(path, body, sid = "20210001", label = "") {
  try {
    return await api.post(path, body, sid);
  } catch (err) {
    console.error(`\n[接口失败] POST ${path} ${label} (${sid})`);
    if (err.body) console.error(JSON.stringify(err.body, null, 2));
    throw err;
  }
}

async function loginAll() {
  for (const account of ACCOUNTS) {
    let session;
    try {
      session = await api.login(account.sid, PASSWORD);
    } catch (err) {
      if (!account.register || (err.status !== 401 && err.status !== 404)) throw err;
      /* 演示学生 20210008：首次运行时通过真实注册接口创建，顺便回归注册流程 */
      try {
        await api.request("POST", "/auth/register", {
          body: {
            sid: account.sid,
            name: account.name,
            password: PASSWORD,
            class: account.className || "人工智能2102",
            phone: account.phone || "13700008808",
            college: account.college || "col1",
          },
          timeoutMs: 30000,
        });
      } catch (registerErr) {
        if (registerErr.status !== 409) throw registerErr;
      }
      session = await api.login(account.sid, PASSWORD);
    }
    users.set(account.sid, session.user);
    log(`  · 登录 ${account.sid} ${session.user.name}（credit=${session.user.credit}）`);
  }
}

function timelineFor(commission) {
  const steps = [];
  const base = commission.status;
  const seq = {
    待接单: ["待接单"],
    已接单: ["待接单", "已接单"],
    进行中: ["待接单", "已接单", "进行中"],
    待验收: ["待接单", "已接单", "进行中", "待验收"],
    已完成: ["待接单", "已接单", "进行中", "待验收", "已完成"],
    已取消: ["待接单", "已接单", "已取消"],
    已过期: ["待接单", "已过期"],
  }[base] || ["待接单"];
  for (const status of seq) {
    steps.push({ status, ts: Date.parse(ago(commission.daysAgo - steps.length * 0.25, commission.hour || 10, 0)) });
  }
  return steps;
}

/* ============================== 1. 论坛 ============================== */
async function seedForum() {
  log("\n[1/9] 论坛：帖子 / 评论 / 点赞 / 收藏 / 关注");
  for (const post of POSTS) {
    const createdAt = ago(post.daysAgo, post.hour, post.minute);
    await create("posts", {
      id: ids.posts[post.key],
      authorId: userId(post.author),
      title: post.title,
      content: post.content,
      tags: post.tags || [],
      collegeId: post.college || null,
      images: post.images || [],
      anonymous: !!post.anonymous,
      isNotice: !!post.isNotice,
      status: "active",
      legacyId: legacyId("post", post.key),
      createdAt,
      updatedAt: createdAt,
    }, post.author, post.title);
  }

  for (const comment of COMMENTS) {
    const createdAt = ago(comment.daysAgo, comment.hour, comment.minute);
    await create("comments", {
      id: ids.comments[comment.key],
      postId: ids.posts[comment.post],
      authorId: userId(comment.author),
      content: comment.content,
      parentId: comment.parent ? ids.comments[comment.parent] : null,
      status: "active",
      legacyId: legacyId("comment", comment.key),
      createdAt,
      updatedAt: createdAt,
    }, comment.author, comment.content.slice(0, 20));
  }

  for (const like of LIKES) {
    const createdAt = ago(2, 20, 0);
    await create("likes", {
      id: ids.likes[like.key],
      userId: userId(like.user),
      targetType: like.type,
      targetId: like.type === "post" ? ids.posts[like.target] : ids.comments[like.target],
      createdAt,
    }, like.user, `like ${like.target}`);
  }

  for (const collection of COLLECTIONS) {
    const targetId = collection.type === "post"
      ? ids.posts[collection.target]
      : collection.type === "commission"
        ? ids.commissions[collection.target]
        : ids.goods[collection.target];
    await create("collections", {
      id: ids.collections[collection.key],
      userId: userId(collection.user),
      targetType: collection.type,
      targetId,
      createdAt: ago(1, 21, 0),
    }, collection.user, `collect ${collection.target}`);
  }

  for (const follow of FOLLOWS) {
    await create("follows", {
      id: ids.follows[follow.key],
      followerId: userId(follow.follower),
      followeeId: userId(follow.followee),
      createdAt: ago(3, 19, 0),
    }, follow.follower, `follow ${follow.followee}`);
  }
}

/* ============================== 2. 委托 ============================== */
async function seedCommissions() {
  log("\n[2/9] 委托：各状态 / 区域 / 急单 / 截止时间");
  for (const commission of COMMISSIONS) {
    const createdAt = ago(commission.daysAgo, commission.hour || 10, 0);
    const body = {
      id: ids.commissions[commission.key],
      orderNo: `CM${["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"][COMMISSIONS.indexOf(commission)]}20261219`,
      publisherId: userId(commission.publisher),
      title: commission.title,
      description: commission.description,
      category: commission.category,
      price: commission.price,
      deadline: commission.deadline,
      location: commission.location,
      bargainable: !!commission.bargainable,
      pickupArea: commission.pickupArea,
      pickupDetail: commission.pickupDetail,
      dropoffArea: commission.dropoffArea,
      dropoffDetail: commission.dropoffDetail,
      urgent: !!commission.urgent,
      status: commission.status,
      acceptedBy: commission.acceptedBy ? userId(commission.acceptedBy) : null,
      frozen: false,
      frozenAmount: 0,
      images: commission.images || [],
      timeline: JSON.stringify(timelineFor(commission)),
      legacyId: legacyId("commission", commission.key),
      createdAt,
      updatedAt: commission.status === "已完成" ? ago(commission.daysAgo - 1, 18, 0) : createdAt,
    };
    if (commission.cancelReason) {
      body.cancelReason = commission.cancelReason;
      body.cancelBy = userId(commission.publisher);
      body.cancelPenalized = !!commission.cancelPenalized;
    }
    await create("commissions", body, commission.publisher, commission.title);
  }

  for (const bid of BIDS) {
    const createdAt = ago(bid.daysAgo, bid.hour || 12, 0);
    await create("bids", {
      id: ids.bids[bid.key],
      commissionId: ids.commissions[bid.commission],
      userId: userId(bid.user),
      quote: bid.quote,
      note: bid.note,
      status: bid.status,
      legacyId: legacyId("bid", bid.key),
      createdAt,
    }, bid.user, `bid ${bid.commission}`);
  }

  for (const review of COMMISSION_REVIEWS) {
    const createdAt = ago(review.daysAgo, review.hour, 0);
    await create("reviews", {
      id: ids.reviews[review.key],
      commissionId: ids.commissions[review.commission],
      fromUser: userId(review.from),
      toUser: userId(review.to),
      score: review.score,
      content: review.content,
      legacyId: legacyId("review", review.key),
      createdAt,
    }, review.from, review.content.slice(0, 20));
  }
}

/* ============================== 3. 闲置 + 交易 ============================== */
async function seedGoods() {
  log("\n[3/9] 闲置：多品类 / 在售 / 已预订 / 已售出 / 还价 / 面交 / 互评");
  for (const goods of GOODS) {
    const createdAt = ago(goods.daysAgo, goods.hour || 12, 0);
    await create("goods", {
      id: ids.goods[goods.key],
      orderNo: `GD${goods.key.toUpperCase()}20261219`,
      sellerId: userId(goods.seller),
      title: goods.title,
      description: goods.description,
      category: goods.category,
      quality: goods.quality,
      price: goods.price,
      origin: goods.origin,
      location: `${goods.locationArea} ${goods.locationDetail}`,
      locationArea: goods.locationArea,
      locationDetail: goods.locationDetail,
      contact: goods.contact,
      bargainable: true,
      status: "在售",
      images: goods.images || [],
      legacyId: legacyId("goods", goods.key),
      createdAt,
      updatedAt: createdAt,
    }, goods.seller, goods.title);
  }

  for (const want of WANTS) {
    const createdAt = ago(want.daysAgo, want.hour || 12, 0);
    await create("wants", {
      id: ids.wants[want.key],
      goodsId: ids.goods[want.goods],
      userId: userId(want.user),
      note: want.note,
      status: "待处理",
      legacyId: legacyId("want", want.key),
      createdAt,
    }, want.user, `want ${want.goods}`);
  }

  for (const thread of OFFER_THREADS) {
    const goods = GOODS.find((item) => item.key === thread.goods);
    const goodsId = ids.goods[thread.goods];
    const offer = await action(
      `/goods/${goodsId}/offers`,
      { amount: thread.amount, message: thread.message },
      thread.buyer,
      `offer ${goods.title}`,
    );
    if (thread.counter) {
      await action(
        `/goods/offers/${offer.id}/counter`,
        thread.counter,
        goods.seller,
        `counter ${goods.title}`,
      );
    }
    if (thread.reject) {
      await action(`/goods/offers/${offer.id}/reject`, {}, goods.seller, `reject ${goods.title}`);
    }
    if (thread.accept) {
      const accepted = await action(`/goods/offers/${offer.id}/accept`, {}, goods.seller, `accept ${goods.title}`);
      const tradeId = accepted.trade && accepted.trade.id;
      if (!tradeId) throw new Error(`接受出价后未返回交易单：${goods.title}`);
      state.tradeIds.push(tradeId);
      if (thread.complete) {
        await action(`/goods/trades/${tradeId}/confirm`, {}, goods.seller, `seller confirm ${goods.title}`);
        const completed = await action(`/goods/trades/${tradeId}/confirm`, {}, thread.buyer, `buyer confirm ${goods.title}`);
        if (!completed.completed) throw new Error(`双方确认后交易未完成：${goods.title}`);
        for (const review of thread.reviews || []) {
          const reviewer = review.from === "buyer" ? thread.buyer : goods.seller;
          await action(
            `/goods/trades/${tradeId}/review`,
            { rating: review.rating, content: review.content },
            reviewer,
            `review ${goods.title}`,
          );
        }
        log(`  · 已完成交易：${goods.title}（¥${thread.amount}）`);
      } else {
        log(`  · 已预订待面交：${goods.title}（¥${thread.amount}）`);
      }
    }
  }
}

/* ============================== 4. 消息通知 / 信用 ============================== */
async function seedNotificationsAndCredit() {
  log("\n[4/9] 消息通知：互动 / 交易 / 系统；信用分调整");
  for (const item of SYSTEM_NOTIFICATIONS) {
    const createdAt = ago(item.daysAgo, item.hour, 0);
    await create("notifications", {
      id: ids.notifications[item.key],
      userId: userId(item.user),
      type: "系统",
      content: item.content,
      refType: null,
      refId: null,
      isRead: !!item.isRead,
      dedupeKey: `demo:${item.key}`,
      createdAt,
    }, item.user, item.key);
  }
  for (const item of CREDIT_ADJUSTMENTS) {
    await api.patch(`/admin/users/${userId(item.user)}/credit`, {
      delta: item.delta,
      reason: item.reason,
    }, "20210001");
    log(`  · 信用分 ${item.user} ${item.delta > 0 ? "+" : ""}${item.delta}：${item.reason}`);
  }
}

/* ============================== 5. 课表 ============================== */
async function seedSchedules() {
  log("\n[5/9] 课表：PDF 导入 + 接单状态 / 常用区域");
  let base64 = "";
  try {
    base64 = readFileSync(PDF_PATH).toString("base64");
  } catch (err) {
    throw new Error(`读取课表 PDF 失败：${PDF_PATH}（${err.message}）`);
  }
  const targets = [
    { sid: "20210001", acceptMode: "auto", homeArea: "C1" },
    { sid: "20210002", acceptMode: "available", homeArea: "C2" },
  ];
  for (const target of targets) {
    const before = await api.get("/campus/schedule", target.sid);
    const previousSettings = before && before.settings ? before.settings : {};
    const result = await api.request("POST", "/campus/schedule/import", {
      token: api.tokenOf(target.sid),
      body: { format: "pdf", content: base64 },
      timeoutMs: 30000,
    });
    const payload = result && result.data ? result.data : result;
    const courses = Array.isArray(payload.courses) ? payload.courses : [];
    const pdfCourses = courses.filter((course) => field(course, "source") === "pdf");
    await api.patch("/campus/schedule", {
      semesterStart: "2026-08-31",
      acceptMode: target.acceptMode,
      homeArea: target.homeArea,
    }, target.sid);
    state.schedules.push({
      sid: target.sid,
      previousSettings,
      courseIds: pdfCourses.map((course) => field(course, "id")),
    });
    log(`  · ${target.sid} 导入 ${payload.imported ?? pdfCourses.length} 门课程（${target.acceptMode} / ${target.homeArea}）`);
  }

  // 顺路推荐自检：管理员可注入 now，验证「上课中/休息中」与自动模式推荐
  const probes = [
    { label: "周五 08:45（上课中）", now: "2026-12-18T08:45:00+08:00" },
    { label: "周五 11:31（下课前 10 分钟）", now: "2026-12-18T11:31:00+08:00" },
  ];
  for (const probe of probes) {
    const bundle = await api.request("GET", "/campus/recommendations", {
      token: api.tokenOf("20210001"),
      query: { now: probe.now },
    });
    const data = bundle && bundle.data ? bundle.data : bundle;
    log(`  · ${probe.label}：${data.nowClass?.status || "-"} / ${data.decision?.status || "-"} / 推荐 ${Array.isArray(data.recommendations) ? data.recommendations.length : 0} 条`);
  }
}

/* ============================== 6. 核对 ============================== */
async function verify() {
  log("\n[6/9] 逐板块核对");
  const fetchAll = async (table, query = {}, sid = "20210001") => {
    const rows = [];
    for (let offset = 0; offset < 1000; offset += 50) {
      const page = await api.list(table, { ...query, limit: 50, offset }, sid);
      rows.push(...page);
      if (page.length < 50) break;
    }
    return rows;
  };
  const countIn = async (table, group, sid = "20210001") => {
    const wanted = new Set(Object.values(group));
    const rows = await fetchAll(table, {}, sid);
    return rows.filter((row) => wanted.has(field(row, "id"))).length;
  };
  const countStatus = async (table, group, statuses) => {
    const wanted = new Set(Object.values(group));
    const rows = await fetchAll(table, {});
    const out = Object.fromEntries(statuses.map((status) => [status, 0]));
    for (const row of rows) {
      if (!wanted.has(field(row, "id"))) continue;
      const status = String(field(row, "status") || "");
      if (out[status] !== undefined) out[status] += 1;
    }
    return out;
  };

  const summary = {};
  summary.posts = await countIn("posts", ids.posts);
  summary.comments = await countIn("comments", ids.comments);
  summary.likes = await countIn("likes", ids.likes);
  summary.collections = await countIn("collections", ids.collections);
  summary.follows = await countIn("follows", ids.follows);
  summary.commissions = await countIn("commissions", ids.commissions);
  summary.bids = await countIn("bids", ids.bids);
  summary.goods = await countIn("goods", ids.goods);
  summary.wants = await countIn("wants", ids.wants);
  summary.commissionReviews = await countIn("reviews", ids.reviews);

  summary.commissionStatus = await countStatus("commissions", ids.commissions,
    ["待接单", "已接单", "进行中", "待验收", "已完成", "已取消", "已过期"]);
  summary.goodsStatus = await countStatus("goods", ids.goods, ["在售", "已预订", "已售出", "已下架"]);

  // 出价/交易/评价
  let offers = 0;
  let trades = [];
  let goodsReviews = 0;
  for (const goods of GOODS) {
    try {
      const negotiation = await api.get(`/goods/${ids.goods[goods.key]}/negotiation`, goods.seller);
      offers += Array.isArray(negotiation.offers) ? negotiation.offers.length : 0;
      if (negotiation.trade) {
        trades.push(negotiation.trade);
        goodsReviews += Array.isArray(negotiation.reviews) ? negotiation.reviews.length : 0;
      }
    } catch (err) {
      log(`  · 闲置协商读取失败 ${goods.key}：${err.message}`);
    }
  }
  summary.offers = offers;
  summary.goodsTrades = trades.length;
  summary.completedTrades = trades.filter((trade) => field(trade, "status") === "已完成").length;
  summary.goodsReviews = goodsReviews;

  // 通知按三类统计（每账号）
  const notificationTypes = new Map();
  for (const account of ACCOUNTS) {
    let rows = [];
    for (let offset = 0; offset < 200; offset += 50) {
      const page = await api.list("notifications", {
        user_id: `eq.${userId(account.sid)}`, limit: 50, offset, order: "created_at.desc",
      }, account.sid);
      rows = rows.concat(page);
      if (page.length < 50) break;
    }
    for (const row of rows) {
      const type = field(row, "type") || "未知";
      notificationTypes.set(type, (notificationTypes.get(type) || 0) + 1);
    }
  }
  summary.notificationTypes = Object.fromEntries(notificationTypes);

  // 课表与推荐
  summary.schedule = {};
  for (const sid of ["20210001", "20210002"]) {
    const bundle = await api.get("/campus/schedule", sid);
    summary.schedule[sid] = {
      courses: Array.isArray(bundle.courses) ? bundle.courses.length : 0,
      currentWeek: bundle.currentWeek,
      nowClass: bundle.nowClass?.status,
      acceptMode: bundle.settings?.acceptMode,
      homeArea: bundle.settings?.homeArea,
    };
  }
  const rec = await api.request("GET", "/campus/recommendations", {
    token: api.tokenOf("20210001"),
    query: { now: "2026-12-18T11:31:00+08:00" },
  });
  const recData = rec && rec.data ? rec.data : rec;
  summary.recommendations = Array.isArray(recData.recommendations) ? recData.recommendations.length : 0;

  log("\n  板块明细：");
  log(`    论坛帖子：${summary.posts} 条（8 个学院专区，含长文/图片/求助/通知）`);
  log(`    帖子评论：${summary.comments} 条（含楼中楼回复）`);
  log(`    点赞：${summary.likes} 条；收藏：${summary.collections} 条；关注关系：${summary.follows} 条`);
  log(`    委托：${summary.commissions} 条 ${JSON.stringify(summary.commissionStatus)}`);
  log(`    接单申请：${summary.bids} 条`);
  log(`    闲置：${summary.goods} 条 ${JSON.stringify(summary.goodsStatus)}`);
  log(`    出价/还价：${summary.offers} 条；面交交易：${summary.goodsTrades} 条（其中已完成 ${summary.completedTrades} 条，互评 ${summary.goodsReviews} 条）`);
  log(`    预订申请：${summary.wants} 条；委托互评：${summary.commissionReviews} 条`);
  log(`    通知类型：${JSON.stringify(summary.notificationTypes)}`);
  log(`    课表：${JSON.stringify(summary.schedule)}`);
  log(`    顺路推荐（周五 11:31）：${summary.recommendations} 条`);
  return summary;
}

async function main() {
  log(`「校园帮」演示数据灌入`);
  log(`  后端：${api.base}`);
  const health = await api.request("GET", "/health", { timeoutMs: 15000 });
  log(`  健康检查：${health?.data?.db === "ok" ? "数据库正常" : JSON.stringify(health)}`);
  log("\n[0/9] 登录演示账号");
  await loginAll();

  const previous = readState();
  let baselineCredits = previous && previous.baselineCredits ? previous.baselineCredits : null;
  if (previous) writeState({ ...previous, startedAt: state.startedAt });
  if (!arg("--keep")) {
    log("\n[清理] 先移除上一轮演示数据（不影响真实数据）");
    const cleaned = await cleanupDemo({ api, verbose: true });
    const total = Object.values(cleaned).reduce((a, b) => a + b, 0);
    log(`  清理完成，共 ${total} 条`);
  } else {
    log("\n[清理] 已指定 --keep，跳过清理");
  }

  /* 基线优先沿用上一轮状态里的原始值；新增演示账号或没有状态文件时补记当前信用分。
   * 这样清理脚本总能精确恢复演示账号的信用分，而不是依赖可追加的流水求和。 */
  baselineCredits = baselineCredits || {};
  let baselineFilled = false;
  for (const account of ACCOUNTS) {
    if (Number.isFinite(Number(baselineCredits[account.sid]))) continue;
    const me = await api.get("/users/me", account.sid);
    baselineCredits[account.sid] = Number(me && me.credit);
    baselineFilled = true;
  }
  if (baselineFilled) log(`  记录信用分基线：${JSON.stringify(baselineCredits)}`);
  state.baselineCredits = baselineCredits;

  writeState(state);
  await seedForum();
  await seedCommissions();
  await seedGoods();
  await seedNotificationsAndCredit();
  await seedSchedules();

  log("\n[7/9] 写入完成，回读核对…");
  state.verifiedAt = new Date().toISOString();
  const summary = await verify();
  state.summary = summary;
  writeState(state);

  log("\n[8/9] 可识别标记：legacy_id 以 demo-20261219- 开头；系统通知内容含「【演示】」");
  log("[9/9] 完成。需要清理时执行：node tools/cleanup-demo.mjs");
  log(`  状态文件：${new URL("./.demo-seed-state.json", import.meta.url)}`);
}

main().catch((err) => {
  console.error("\n演示数据灌入失败：", err.message);
  if (err.body) console.error(JSON.stringify(err.body, null, 2));
  process.exit(1);
});
