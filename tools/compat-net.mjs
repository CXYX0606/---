/* compat-net.mjs —— 线上兼容性/弱网自检（Edge headless + CDP）
 *
 * 目的：验证「无法连接云端」横幅不会在弱网、旧内核、被拦截时误报，且恢复后自动消失。
 * 用法：node tools/compat-net.mjs [--site=deploy] [--only=baseline,no-abortcontroller]
 *
 * 覆盖场景：
 *   baseline            正常网络：不应出现横幅，论坛列表有内容
 *   no-abortcontroller  内核无 AbortController（旧 X5 / 定制内核）：不得白屏、不得误报
 *   no-fetch            内核无 fetch（只能 XHR）：不得白屏、不得误报
 *   offline             断网：8~30s 内出现横幅，文案为离线/连不上，恢复联网后自动消失
 *   blocked-api         CDP 拦截后端域名（模拟广告拦截/域名屏蔽）：横幅出现且原因可查
 *   slow-3g             3s 延迟 + 低带宽：不得误报
 *   wechat-ua-x5        微信 X5 旧 UA + 弱网 + 无 AbortController：不得误报
 *   quark-ua            夸克 UA + 1.5s 延迟：不得误报
 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EDGE = process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".json": "application/json; charset=utf-8" };

const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};
const SITE_DIR = path.join(ROOT, arg("site", "deploy"));
const ONLY = arg("only", "").split(",").filter(Boolean);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 静态站点（用 deploy/ 这份真实发布产物）+ 可控 mock 接口 ---------- */
let mockMode = "ok";
function startServer() {
  const server = http.createServer(async (req, res) => {
    const parsed = new URL(req.url || "/", "http://127.0.0.1");
    const urlPath = decodeURIComponent(parsed.pathname);
    if (urlPath === "/__mock") {
      mockMode = parsed.searchParams.get("mode") || "ok";
      res.writeHead(200, { "content-type": "text/plain" }).end(mockMode);
      return;
    }
    if (urlPath.startsWith("/mockapi/")) {
      const json = (code, body) => {
        res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        res.end(JSON.stringify(body));
      };
      if (mockMode === "hang") return;               /* 一直不响应：测超时分支 */
      if (mockMode === "503") return json(503, { code: "DB_UNAVAILABLE", message: "数据库不可用" });
      if (mockMode === "slow") { await new Promise((r) => setTimeout(r, 1500)); }
      if (urlPath === "/mockapi/health") return json(200, { data: { ok: true, service: "mock" } });
      return json(200, { data: [], page: 1, pageSize: 20, total: 0 });
    }
    const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
    const file = path.join(SITE_DIR, rel);
    if (!file.startsWith(SITE_DIR)) { res.writeHead(403).end(); return; }
    try {
      const data = await readFile(file);
      res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "cache-control": "no-store" });
      res.end(data);
    } catch {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("404");
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port })));
}

/* ---------- 极简 CDP 客户端（Node 内置 WebSocket） ---------- */
class Cdp {
  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error("CDP WebSocket 连接失败")); });
    return new Cdp(ws);
  }
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.pending = new Map(); this.handlers = new Map();
    ws.onmessage = (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id); this.pending.delete(msg.id);
        msg.error ? reject(new Error(`${msg.error.message || "CDP 错误"}`)) : resolve(msg.result);
      } else if (msg.method) {
        (this.handlers.get(msg.method) || []).forEach((fn) => { try { fn(msg.params, msg.sessionId); } catch { /* ignore */ } });
      }
    };
  }
  on(method, fn) { const list = this.handlers.get(method) || []; list.push(fn); this.handlers.set(method, list); }
  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`CDP 超时：${method}`)); } }, 30000);
    });
  }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

async function launchEdge(port, userDir) {
  const proc = spawn(EDGE, [
    "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`,
    "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync",
    "--disable-background-networking", "--disable-component-update", "--mute-audio", "about:blank",
  ], { stdio: "ignore" });
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) return { proc, version: await r.json() };
    } catch { /* 还没起来 */ }
    await sleep(200);
  }
  throw new Error("Edge headless 启动超时");
}

/* 页面状态快照：横幅、诊断、内容、启动错误条 */
const SNAPSHOT = `(() => {
  const bar = document.querySelector('[data-degraded-banner]');
  const detail = document.querySelector('[data-net-detail]');
  const net = window.__CAMPUSHUB_NET__ || null;
  const app = document.getElementById('app');
  return {
    hasApi: typeof window.API === 'object',
    banner: !!bar,
    bannerKind: bar ? (bar.getAttribute('data-net-kind') || '') : '',
    bannerText: bar ? (bar.querySelector('[data-net-summary]') || bar).textContent.replace(/\\s+/g, ' ').trim().slice(0, 140) : '',
    detailVisible: !!(detail && !detail.hidden && detail.textContent.trim()),
    netKind: net && net.last ? net.last.kind : '',
    netStatus: net && net.last ? net.last.status : null,
    netError: net && net.last ? net.last.errorName : '',
    capsAbort: net && net.caps ? !!net.caps.abortController : null,
    cards: app ? app.querySelectorAll('.card,.post,.post-card,.list-item,.item').length : 0,
    appText: app ? app.innerText.replace(/\\s+/g, ' ').slice(0, 120) : '',
    errBar: !!document.getElementById('_err_bar')
  };
})()`;

async function evaluate(cdp, sessionId, expression) {
  const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (r.exceptionDetails) return null;
  return r.result.value;
}

/* ---------- 场景定义 ---------- */
const UA = {
  wechatX5: "Mozilla/5.0 (Linux; Android 8.1.0; MI 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/57.0.2987.132 MQQBrowser/6.2 TBS/045230 MicroMessenger/8.0.16.2040(0x2800103C) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64",
  quark: "Mozilla/5.0 (Linux; U; Android 10; zh-cn; V1938CT Build/QP1A.190711.020) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/86.0.4240.198 Mobile Safari/537.36 Quark/5.2.1.191 Mobile",
};
const PATCH_NO_ABORT = "try{Object.defineProperty(window,'AbortController',{value:undefined,configurable:true});}catch(e){window.AbortController=undefined;}";
const PATCH_NO_FETCH = "try{Object.defineProperty(window,'fetch',{value:undefined,configurable:true});}catch(e){window.fetch=undefined;}";

const SCENARIOS = [
  { id: "baseline", title: "正常网络", wait: 9000,
    expect: (s) => !s.banner && s.cards > 0, hint: "无横幅且论坛有内容" },
  { id: "no-abortcontroller", title: "无 AbortController（旧内核）", wait: 14000, patch: PATCH_NO_ABORT,
    expect: (s) => !s.banner && s.cards > 0 && !s.errBar, hint: "无横幅、有内容、无启动错误" },
  { id: "no-fetch", title: "无 fetch（仅 XHR）", wait: 14000, patch: PATCH_NO_FETCH,
    expect: (s) => !s.banner && s.cards > 0 && !s.errBar, hint: "XHR 回退可用，无横幅" },
  { id: "offline", title: "断网→恢复", wait: 26000, netAfterLoad: true, noHttpCache: true,
    net: { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 },
    expect: (s) => s.banner && !!s.bannerKind, hint: "出现横幅并带原因分类",
    then: { after: 4000, net: { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: -1 }, wait: 26000,
      expect: (s) => !s.banner, hint: "恢复后横幅自动消失" } },
  { id: "blocked-api", title: "后端域名被拦截", wait: 26000, blocks: ["*sh.run.tcloudbase.com*"],
    expect: (s) => s.banner && ["blocked", "unreachable", "timeout"].includes(s.bannerKind), hint: "横幅出现且原因可查" },
  { id: "slow-3g", title: "弱网 3s/40KB", wait: 26000, netAfterLoad: true,
    net: { offline: false, latency: 3000, downloadThroughput: 40 * 1024, uploadThroughput: 20 * 1024 },
    expect: (s) => !s.banner && s.cards > 0, hint: "慢网不误报，且页面仍有内容" },
  { id: "wechat-ua-x5", title: "微信 X5 UA + 弱网 + 无 AbortController", wait: 24000, ua: UA.wechatX5, patch: PATCH_NO_ABORT, netAfterLoad: true,
    net: { offline: false, latency: 1200, downloadThroughput: 120 * 1024, uploadThroughput: 64 * 1024 },
    expect: (s) => !s.banner && !s.errBar && s.cards > 0, hint: "不误报、无启动错误、有内容" },
  { id: "quark-ua", title: "夸克 UA + 1.5s 延迟", wait: 24000, ua: UA.quark, netAfterLoad: true,
    net: { offline: false, latency: 1500, downloadThroughput: 200 * 1024, uploadThroughput: 100 * 1024 },
    expect: (s) => !s.banner && !s.errBar && s.cards > 0, hint: "不误报、无启动错误、有内容" },
  /* 用本地 mock 后端固定验证「服务端异常」与「超时」两条分支的文案与自愈 */
  { id: "mock-503", title: "服务端 503", mock: "503", noHttpCache: true, wait: 20000,
    patchFn: (base) => `window.__CAMPUSHUB_OVERRIDE__={txcApiBase:'${base}/mockapi',net:{healthTimeout:2000,bannerGraceMs:1200,bannerFailures:2,retryAttempts:1}};`,
    expect: (s) => s.banner && /HTTP 503/.test(s.bannerText), hint: "文案为 HTTP 503 服务端异常",
    then: { after: 1500, mock: "ok", wait: 20000, expect: (s) => !s.banner, hint: "服务恢复后横幅自动消失" } },
  { id: "mock-timeout", title: "请求超时", mock: "hang", noHttpCache: true, wait: 22000,
    patchFn: (base) => `window.__CAMPUSHUB_OVERRIDE__={txcApiBase:'${base}/mockapi',net:{healthTimeout:2000,bannerGraceMs:1200,bannerFailures:2,retryAttempts:1}};`,
    expect: (s) => s.banner && s.bannerKind === "timeout", hint: "文案为请求超时",
    then: { after: 1500, mock: "ok", wait: 20000, expect: (s) => !s.banner, hint: "服务恢复后横幅自动消失" } },
  /* http 打开时必须先跳到同地址 https，且跳转前不发出任何 API 请求 */
  { id: "http-redirect", title: "http 域名自动跳 https", host: "demo.localhost", expectHttpsRedirect: true, wait: 1,
    expect: () => true, hint: "观察 https 跳转且无 API 请求" },
];

async function runScenario(base, scenario) {
  mockMode = scenario.mock || "ok";
  const port = 9300 + Math.floor(Math.random() * 500);
  const userDir = await mkdtemp(path.join(os.tmpdir(), "ch-compat-"));
  const { proc, version } = await launchEdge(port, userDir);
  const cdp = await Cdp.connect(version.webSocketDebuggerUrl);
  const consoleErrors = [];
  const requested = [];
  let sessionId;
  try {
    let list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    let target = list.find((t) => t.type === "page");
    if (!target) {
      await cdp.send("Target.createTarget", { url: "about:blank" });
      await sleep(300);
      list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t.type === "page");
    }
    sessionId = (await cdp.send("Target.attachToTarget", { targetId: target.id, flatten: true })).sessionId;
    await cdp.send("Page.enable", {}, sessionId);
    await cdp.send("Runtime.enable", {}, sessionId);
    await cdp.send("Network.enable", {}, sessionId);
    cdp.on("Runtime.exceptionThrown", (p) => {
      const d = p && p.exceptionDetails;
      consoleErrors.push(String(d && (d.exception ? d.exception.description : d.text) || "").split("\n")[0].slice(0, 160));
    });
    cdp.on("Network.requestWillBeSent", (p) => {
      const u = p && p.request && p.request.url;
      if (u) requested.push(u);
    });
    if (scenario.ua) await cdp.send("Emulation.setUserAgentOverride", { userAgent: scenario.ua }, sessionId);
    if (scenario.patch) await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: scenario.patch }, sessionId);
    if (scenario.patchFn) await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: scenario.patchFn(base) }, sessionId);
    /* 关掉 HTTP 缓存，否则断网时 fetch 可能直接命中缓存，测不到“连不上”的分支 */
    if (scenario.noHttpCache) await cdp.send("Network.setCacheDisabled", { cacheDisabled: true }, sessionId);
    if (scenario.net && !scenario.netAfterLoad) await cdp.send("Network.emulateNetworkConditions", scenario.net, sessionId);
    if (scenario.blocks) await cdp.send("Network.setBlockedURLs", { urls: scenario.blocks }, sessionId);

    const pageBase = scenario.host ? base.replace("127.0.0.1", scenario.host) : base;
    await cdp.send("Page.navigate", { url: `${pageBase}/index.html#/forum` }, sessionId);
    /* http 域名站点：必须在任何 API 请求之前跳到同路径 https */
    if (scenario.expectHttpsRedirect) {
      let httpsNav = null;
      for (let i = 0; i < 40 && !httpsNav; i++) {
        await sleep(250);
        httpsNav = requested.find((u) => u.startsWith("https://")) || null;
      }
      const apiCalls = requested.filter((u) => u.includes("sh.run.tcloudbase.com"));
      const snap = { hasApi: false, banner: false, cards: 0, errBar: false, netKind: "", bannerText: "", appText: "" };
      const ok = !!httpsNav && apiCalls.length === 0;
      return { first: { ok, snap, stage: "http→https", httpsNav, apiCalls: apiCalls.slice(0, 3), requested: requested.slice(0, 8) }, second: null, expand: null, consoleErrors };
    }
    /* 部分场景要「先正常打开页面，再劣化网络」，否则连 HTML/JS 都下不来，测不到横幅逻辑 */
    let preloaded = null;
    if (scenario.netAfterLoad) {
      preloaded = await poll(cdp, sessionId, 12000, (s) => s.hasApi && s.cards > 0);
      if (scenario.net) await cdp.send("Network.emulateNetworkConditions", scenario.net, sessionId);
    }
    let snap = await poll(cdp, sessionId, scenario.wait, scenario.expect);
    const first = { ok: !!scenario.expect(snap || {}), snap, stage: "首屏", preloaded };

    /* 横幅可展开诊断：趁横幅还在时先验证，再做恢复动作 */
    let expand = null;
    if (snap && snap.banner) {
      const clicked = await evaluate(cdp, sessionId, `(() => { const t=document.querySelector('[data-net-toggle]'); if(!t) return false; t.click(); return true; })()`);
      await sleep(400);
      const after = await evaluate(cdp, sessionId, SNAPSHOT);
      const detailText = await evaluate(cdp, sessionId, `(() => { const d=document.querySelector('[data-net-detail]'); return d ? d.textContent.replace(/\\s+/g,' ').slice(0,300) : ''; })()`);
      expand = { clicked, visible: !!(after && after.detailVisible), detailText: detailText || "" };
    }

    let second;
    if (scenario.then) {
      await sleep(scenario.then.after || 0);
      if (scenario.then.mock) mockMode = scenario.then.mock;
      if (scenario.then.net) await cdp.send("Network.emulateNetworkConditions", scenario.then.net, sessionId);
      if (scenario.then.blocks) await cdp.send("Network.setBlockedURLs", { urls: scenario.then.blocks }, sessionId);
      snap = await poll(cdp, sessionId, scenario.then.wait, scenario.then.expect);
      second = { ok: !!scenario.then.expect(snap || {}), snap, stage: "恢复后" };
    }

    return { first, second, expand, consoleErrors };
  } finally {
    cdp.close();
    try { proc.kill(); } catch { /* ignore */ }
    await sleep(200);
    await rm(userDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function poll(cdp, sessionId, ms, predicate) {
  const deadline = Date.now() + ms;
  let snap = null;
  while (Date.now() < deadline) {
    snap = await evaluate(cdp, sessionId, SNAPSHOT);
    if (snap && predicate && predicate(snap)) return snap;
    await sleep(400);
  }
  return snap;
}

/* ---------- index.html 的 HTTPS 跳转条件（纯逻辑，不依赖浏览器） ---------- */
async function checkGuardLogic() {
  const html = await readFile(path.join(SITE_DIR, "index.html"), "utf8");
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const guard = blocks.find((s) => s.includes("location.protocol"));
  if (!guard) return { ok: false, detail: "index.html 未找到 HTTPS 跳转脚本" };
  const run = (loc) => {
    const calls = [];
    const ctx = { location: Object.assign({}, loc, { replace: (u) => calls.push(u) }), String, RegExp };
    vm.runInNewContext(guard, ctx);
    return calls[0] || null;
  };
  const a = run({ protocol: "http:", hostname: "hidden-emu-x.tcloudbaseapp.com", host: "hidden-emu-x.tcloudbaseapp.com", pathname: "/index.html", search: "?a=1", hash: "#/forum" });
  const b = run({ protocol: "http:", hostname: "localhost", host: "localhost:8080", pathname: "/", search: "", hash: "" });
  const c = run({ protocol: "https:", hostname: "hidden-emu-x.tcloudbaseapp.com", host: "hidden-emu-x.tcloudbaseapp.com", pathname: "/", search: "", hash: "" });
  const d = run({ protocol: "http:", hostname: "192.168.1.9", host: "192.168.1.9:8080", pathname: "/", search: "", hash: "" });
  const ok = a === "https://hidden-emu-x.tcloudbaseapp.com/index.html?a=1#/forum" && b === null && c === null && d === null;
  return { ok, detail: `http 域名→${a || "未跳转"}；localhost=${b ? "跳转(错)" : "保持 http"}；https=${c ? "跳转(错)" : "保持"}；局域网 IP=${d ? "跳转(错)" : "保持 http"}` };
}

/* ---------- 主流程 ---------- */
(async () => {
  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}`;
  const picked = ONLY.length ? SCENARIOS.filter((s) => ONLY.includes(s.id)) : SCENARIOS;
  const rows = [];
  console.log(`静态站点：${SITE_DIR}\n本地地址：${base}\n`);
  const guard = await checkGuardLogic();
  rows.push({ id: "guard-logic", title: "index.html 跳转条件", ok: guard.ok, detail: guard.detail });
  console.log(`${guard.ok ? "PASS" : "FAIL"}  ${"guard-logic".padEnd(20)} index.html 跳转条件`);
  console.log(`      ${guard.detail}`);
  for (const scenario of picked) {
    const startedAt = Date.now();
    let result;
    try {
      result = await runScenario(base, scenario);
    } catch (err) {
      result = { crash: err.message };
    }
    const firstOk = !result.crash && result.first && result.first.ok;
    const secondOk = !result.second || result.second.ok;
    const expandOk = !result.expand || (result.expand.visible && /HTTP|错误|域名|目标|耗时/.test(result.expand.detailText));
    const ok = firstOk && secondOk && expandOk;
    const snap = (result.first && result.first.snap) || {};
    rows.push({ id: scenario.id, title: scenario.title, ok, ms: Date.now() - startedAt,
      banner: snap.banner, kind: snap.bannerKind, netKind: snap.netKind, cards: snap.cards, errBar: snap.errBar,
      expand: result.expand, consoleErrors: (result.consoleErrors || []).slice(0, 3), crash: result.crash });
    console.log(`${ok ? "PASS" : "FAIL"}  ${scenario.id.padEnd(20)} ${scenario.title}`);
    console.log(`      横幅=${snap.banner ? "显示" : "无"} 原因=${snap.netKind || "-"} 内容卡片=${snap.cards} 启动错误条=${snap.errBar ? "有" : "无"} 耗时=${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
    if (result.first && result.first.httpsNav) {
      console.log(`      http 首跳：${result.first.httpsNav}`);
      console.log(`      跳转前 API 请求数：${(result.first.apiCalls || []).length}`);
    }
    if (result.first && result.first.preloaded) console.log(`      预载快照：api=${result.first.preloaded.hasApi} 卡片=${result.first.preloaded.cards} 文案=${(result.first.preloaded.appText || "").slice(0, 60)}`);
    if (snap.banner) console.log(`      横幅文案：${snap.bannerText}`);
    if (result.expand) console.log(`      诊断展开：${result.expand.visible ? "有" : "无"} ${result.expand.detailText ? "| " + result.expand.detailText.slice(0, 160) : ""}`);
    if (result.second) console.log(`      恢复后：横幅=${result.second.snap && result.second.snap.banner ? "显示" : "无"} 卡片=${result.second.snap && result.second.snap.cards} 符合预期=${result.second.ok ? "是" : "否"}`);
    if (result.consoleErrors && result.consoleErrors.length) console.log(`      控制台异常：${result.consoleErrors.slice(0, 2).join(" / ")}`);
    if (!ok) {
      if (result.crash) console.log(`      崩溃：${result.crash}`);
      if (!firstOk) console.log(`      首屏不符合预期（${scenario.hint}）`);
      if (!secondOk) console.log(`      恢复后不符合预期（${scenario.then && scenario.then.hint}）`);
      if (!expandOk) console.log(`      诊断不可展开或缺少关键信息`);
    }
  }
  server.close();
  const passed = rows.filter((r) => r.ok).length;
  console.log(`\n结果：${passed}/${rows.length} 通过`);
  console.log(JSON.stringify(rows, null, 2));
  process.exit(passed === rows.length ? 0 : 1);
})();
