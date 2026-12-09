> 历史设计文档：项目已从 Supabase 迁移至 CloudBase PostgreSQL（30 张表 + auth_users），前端鉴权与数据访问统一走 txc-backend。文中 Supabase 相关内容仅作历史记录，不再代表当前实现。

# 校园帮 CampusHub · 后台管理入口白屏缺陷修复编码任务规划

| 项目 | 内容 |
|---|---|
| 文档编号 | TASKS-CAMPUS-BACKEND-DEFECT-001 |
| 文档版本 | v1.0（待用户确认） |
| 生成日期 | 2026-11-27 |
| 缺陷编号 | DEF-ADMIN-001（P0） |
| 代码基线 | `main@f7685be`；文中行号为**修复前**行号，编辑后按「锚点文本」定位 |
| 需求来源 | `spec/campus_backend/defect_admin_blank_screen.md`（REQ-ADMIN-D01~D21、AC-01~AC-12） |
| 设计来源 | `spec/campus_backend/design_admin_blank_screen_fix.md`（FIX-01~FIX-20、4.2~4.8 验收方案、5.2 回滚） |
| 既有基线 | `spec/campus_backend/tasks.md`（T-P0-19、T-P6-06；本文件为独立补丁任务，不重排 P0~P9 编号） |
| 任务范围 | 只修「后台打不开 + 提示误导」，不接 P6 服务端六视图，不改视觉规范与前台 |

---

## 0. 缺陷事实与修复主线

### 0.1 单点根因（已证实）

`js/admin.js:7` 的 `let _auditPage = 1;` 与 `js/admin.js:164` 的 `function _auditPage(d){...}` 在同一 IIFE 作用域内重名。JavaScript 在**解析期**抛 `SyntaxError: Identifier '_auditPage' has already been declared`，整份脚本不执行，因此：

1. `window.Admin` 未赋值（`undefined`）；
2. 末尾 `Admin.render();` 未执行；
3. `#app` 保持空字符串 → 后台白屏。

`index.html` 不加载 `js/admin.js`，前台不受影响；`U/API/Sess/Store/S` 均正常。

### 0.2 修复主线

1. **白屏根因**：状态与动作彻底拆分命名（`_auditPageNo` / `_auditPageGo`），同步 10 个引用点与导出。
2. **启动兜底**：`render()` 改为四态状态机 + `try/catch`；异常时用纯 DOM 渲染「后台启动失败」卡片，保证 `#app` 非空。
3. **登录提示**：按「空值 → 未配置 → 网络 → 锁定 → 凭证 → 非管理员 → 其他」优先级映射真实原因，不再统一提示「账号或密码错误」，失败不强制登出。
4. **可选加固**：`admin.html` 解析期看门狗（覆盖本文件解析失败）；视图级 `try/catch`（单视图异常不拖垮布局）。
5. **回归**：无 Node 环境下用浏览器控制台判据 + DOM 长度 + 六视图 + 375px + `index.html` 前台回归验收。

### 0.3 与既有 `tasks.md` 的关系

| 既有任务 | 关系 | 处理 |
|---|---|---|
| `T-P0-19` 前端底座 | 后台入口可用性验收被本缺陷阻塞 | 本文件任务完成后，可在 T-P0-19 勾选项中补记「后台入口可用」证据 |
| `T-P6-06` 改造 `admin.js` 六视图 | 其中「登录成功但非管理员 → 清会话」与本缺陷设计 Q2 A（**保留会话**）冲突 | 本文件按 Q2 A 实施；待用户确认后同步修订 T-P6-06 表述，避免两条任务冲突 |
| `tasks.md` 8.4「后台白屏 → 回退 `admin.js`」 | 回滚预案 | 沿用，见本文件第 5 章 |

---

## 1. 规划约定

### 1.1 编号、优先级与工作量

| 标识 | 含义 |
|---|---|
| `T-FIX-01` ~ `T-FIX-06` | 本缺陷专用任务编号，独立于 `T-P<阶段>-<序号>` |
| **必修** | 不完成则缺陷未修复或无法验收（白屏、启动兜底、登录错误分类、回归验证） |
| **可选** | 不完成不影响主链路可用，但影响「解析期失败可见」「单视图失败隔离」的完整度 |
| 前置 | 未完成前置不得开始；前置为「无」表示可立即执行 |
| S | ≤ 0.5 人日，单文件少量改动 |
| M | 0.5 ~ 1.5 人日，单文件多处改造 + 多场景验证 |

### 1.2 完成定义（DoD）

1. **改动可审计**：`git status` 仅显示 `js/admin.js`，可选项实施时另含 `admin.html`；无新增文件、无新增依赖。
2. **验收可复现**：每个任务的验收项在浏览器控制台/DOM 上实际执行并记录证据（填入 4.8 表）。
3. **视觉零回归**：白卡 16px、胶囊标签、主色 `#7b61ff` 不变；不出现大面积紫色按钮；375px 页面级无横向滚动。
4. **前台零回归**：`index.html` 降级横幅、导航栏、TabBar、登录/注册、五页路由、游客只读、多标签同步正常。
5. **不越界**：不接 P6、不改后端、不改 CSS、不改 `admin.html` 的 DOM 结构与脚本顺序（仅允许追加内联看门狗脚本块）。

### 1.3 必修 / 可选总览

| 任务 | 内容 | 类型 | 优先级 | 工作量 | 前置 |
|---|---|---|---|---|---|
| T-FIX-01 | 消除 `_auditPage` 命名冲突（白屏根因） | **必修** | P0 | S | 无 |
| T-FIX-02 | 启动四态状态机 + 运行期兜底 + 空数据加固 | **必修** | P0 | M | T-FIX-01 |
| T-FIX-03 | 登录页提示位 + 错误分类 + 防重 + 失败不登出 | **必修** | P0 | M | T-FIX-02 |
| T-FIX-04 | `show()` 视图级容错（单视图异常隔离） | 可选（建议实施） | P1 | S | T-FIX-02 |
| T-FIX-05 | `admin.html` 解析期看门狗 | 可选（建议实施） | P1 | S | T-FIX-01 |
| T-FIX-06 | 回归验证与证据记录（含 375px、前台） | **必修（验收）** | P0 | M | T-FIX-01~05 |

> 合计 6 个主任务：4 个必修（含验证）、2 个可选；工作量合计约 4.5~5.5 人日（单人串行约 2 个工作日）。

---

## 2. 执行顺序图

```mermaid
graph TD
  B[基线确认：git status 干净、记录 main@f7685be] --> T01[T-FIX-01 命名冲突修复]
  T01 --> K1{K1 解析关卡<br/>无 SyntaxError<br/>Admin=object}
  K1 --> T02[T-FIX-02 启动状态机 + 兜底 + 空数据]
  K1 --> T05[T-FIX-05 解析期看门狗（可选）]
  T02 --> K2{K2 启动关卡<br/>R-01/R-04/R-05/R-08}
  K2 --> T03[T-FIX-03 登录提示与错误分类]
  K2 --> T04[T-FIX-04 视图级容错（可选）]
  T03 --> K3{K3 登录提示关卡}
  T04 --> K4{K4 视图与空数据关卡}
  T05 --> K5{K5 解析期兜底关卡}
  K3 --> T06[T-FIX-06 全量回归与证据]
  K4 --> T06
  K5 --> T06
  T06 --> K6{K6 375px + 前台回归<br/>Go / No-Go}
  K6 -->|通过| DONE[交付：填写 4.8 证据表]
  K6 -->|不通过| RB[回滚：git checkout -- js/admin.js admin.html]
```

**顺序说明**：

1. `T-FIX-01` 必须先做：它决定脚本能否解析，是其余一切验证的前提；未通过 K1 不得继续。
2. `T-FIX-02` 与 `T-FIX-05` 可在 K1 后并行（前者改 `js/admin.js`，后者改 `admin.html`，文件不冲突）。
3. `T-FIX-03` 依赖 `T-FIX-02` 提供的 `render()` 状态机与未配置判定；`T-FIX-04` 依赖 `T-FIX-02` 的 `show()` 基础结构。
4. `T-FIX-06` 在任何可选任务跳过时仍可执行，但须在证据表标注「可选未实施」及对应 AC 的覆盖缺口。

---

## 3. 任务清单

### T-FIX-01 消除 `_auditPage` 命名冲突，恢复脚本可解析

- [ ] **T-FIX-01** 拆分为 `_auditPageNo`（页码状态）与 `_auditPageGo`（翻页动作），并同步全部引用点

| 项目 | 内容 |
|---|---|
| 类型 | 必修（白屏根因） |
| 优先级 | P0 |
| 工作量 | S（约 0.3 人日） |
| 前置 | 无 |
| 涉及文件 | `js/admin.js`（仅此文件） |
| 关联需求 | REQ-ADMIN-D01、D08、D18；AC-11 |

**精确改动点（基线 `f7685be` 行号）**

| ID | 文件:行 | 修复前锚点 | 改动动作 |
|---|---|---|---|
| FIX-01 | `js/admin.js:7` | `let _auditPage=1;` | 改为 `let _auditPageNo=1;` |
| FIX-02 | `js/admin.js:53` | `_auditPage=1;`（`bindNav` 的 `a.onclick` 内） | 改为 `_auditPageNo=1;` |
| FIX-03 | `js/admin.js:156` | `_auditPage=Math.min(_auditPage,pages);` | 改为 `_auditPageNo=Math.min(Math.max(1,_auditPageNo),Math.max(1,pages));` |
| FIX-04 | `js/admin.js:157` | `U.paginate(all,_auditPage,size)` | 实参改用 `_auditPageNo` |
| FIX-05 | `js/admin.js:158` | 模板 `${_auditPage} / ${pages}` | 改为 `${_auditPageNo} / ${pages}` |
| FIX-06 | `js/admin.js:162` | `onclick="Admin._auditPage(-1)"` | 改为 `onclick="Admin._auditPageGo(-1)"` |
| FIX-07 | `js/admin.js:162` | `onclick="Admin._auditPage(1)"` | 改为 `onclick="Admin._auditPageGo(1)"` |
| FIX-08 | `js/admin.js:164` | `function _auditPage(d){` | 改为 `function _auditPageGo(d){` |
| FIX-09 | `js/admin.js:164` | 函数体 `_auditPage=Math.max(1,Math.min(pages,_auditPage+d));` | 改为 `_auditPageNo=Math.max(1,Math.min(pages,_auditPageNo+d));`（赋值与读取各 1 处） |
| FIX-10 | `js/admin.js:168` | 导出对象中的 `_auditPage` | 改为导出 `_auditPageGo`（`Admin._auditPage` 不再存在） |

> 「10 处引用」= 上表 10 行；其中 :156 与 :164 各含「赋值 + 读取」两个词法引用，:162 含两段内联字符串，:168 是对外导出属性。

**实现要点**

1. **两个名字都改**（设计 F-01）：只改函数名会保留「同名不同类」心智负担，后续易复发。
2. 命名规则仅约束本次：状态 `_xxxNo`，动作 `_xxxGo`；不重构其他文件、不重命名其他导出。
3. 内联 `onclick="Admin.xxx(...)"` 是**字符串级引用**，静态搜索易漏；改完必须反向搜索 `onclick="Admin.` 并逐一核对导出对象。
4. 全仓仅 `js/admin.js` 有 `_auditPage` 引用；`js/pages/mine.js:74` 只跳转 `admin.html`，不调用分页方法，无需改动。
5. 页码夹紧同时修正 `pages=0` 的边界（`U.pageCount` 当前已返回 ≥1，仍保留 `Math.max(1, ...)` 双保险）。
6. 不改分页按钮的类名、文案与布局；不改每页 20 条的业务口径。

**验收标准（K1）**

- [ ] 硬刷新 `admin.html`（`Ctrl+Shift+R`），DevTools Console 无 `SyntaxError`，首条错误不再指向 `admin.js:7/164`。
- [ ] Console：`typeof window.Admin` 返回 `'object'`。
- [ ] Console：`document.getElementById('app').innerHTML.length` 返回 `> 0`。
- [ ] 全仓搜索 `_auditPage`：仅出现 `_auditPageNo` 与 `_auditPageGo`，不存在独立的 `_auditPage` 标识符（`Admin._auditPage` 已消失）。
- [ ] 搜索 `onclick="Admin.`：`_logout/_searchContent/_clearContent/_trace/_delPost/_delComment/_offGoods/_ban/_credit/_handleReport/_auditPageGo` 全部存在于导出对象。
- [ ] 管理员会话下进入「操作留痕」：连续点「下一页」3 次、再点「上一页」3 次，页码显示在 `1..pages` 内，Console 无异常；切换任意菜单再回来，页码重置为 `1`。
- [ ] 有 Node 时附加：`node --check js/admin.js` 退出码 0（无 Node 时以浏览器无 `SyntaxError` 为等效判据）。

---

### T-FIX-02 启动四态状态机 + 运行期兜底 + 空数据加固

- [ ] **T-FIX-02** 把 `render()` 改为 `none/expired/non_admin/admin` 四态启动流程，异常渲染可读错误卡片，并加固看板与内容审计的空数据路径

| 项目 | 内容 |
|---|---|
| 类型 | 必修（启动兜底） |
| 优先级 | P0 |
| 工作量 | M（约 1.0 人日） |
| 前置 | T-FIX-01（K1 通过） |
| 涉及文件 | `js/admin.js`（仅此文件） |
| 关联需求 | REQ-ADMIN-D01、D02、D03、D10、D11~D15、D18；AC-01、AC-02、AC-03、AC-04、AC-05、AC-11 |

**精确改动点（基线 `f7685be` 行号）**

| ID | 文件:行 | 修复前锚点 | 改动动作 |
|---|---|---|---|
| FIX-11 | `js/admin.js:10-14` | `function render(){ const app=...; const u=me(); if(!u \|\| !u.isAdmin){...} ... }` | 改为启动状态机：`render()` 内先取 `#app`（不存在直接 `return`），`try` 内调用新增 `adminState()`，按 `kind` 渲染布局或登录页，未配置时追加只读提示；`catch` 调 `renderBootError(err)` |
| FIX-12 | `js/admin.js:10-14` 之前（IIFE 内） | 无 | 新增 `adminState()`：按「无 user/token → none；过期 → clear + expired；非管理员 → non_admin；否则 admin」顺序返回 `{kind,user,reason}`；内部 `try/catch` 兜底为 `none` 并 `console.error('[AdminState]', err)` |
| FIX-13 | 同上（IIFE 内） | 无 | 新增 `isConfigured()`：`window.CAMPUSHUB_CONFIG` 存在且 `supabaseUrl`、`apiBase` 均非空 |
| FIX-14 | 同上（IIFE 内） | 无 | 新增 `renderBootError(err)`：只依赖原生 DOM API；卡片复用 `.admin-login + .card.card-pad`；标题「后台启动失败」；摘要 `err.name + ': ' + err.message` 与 `err.stack` 首行通过 `textContent` 写入；按钮「刷新页面」+ 链接「← 返回前台」；自身再包 `try/catch`，最坏 `app.textContent='后台启动失败，请刷新页面'`；同时 `console.error('[AdminBoot]', err)` |
| FIX-15 | `js/admin.js:37-51` | `layout(u)` 的 `<div class="admin-main" id="ad_main"></div>` | 保持结构不变；未配置时的只读提示由 `show()` 渲染后统一追加到 `#ad_main` 顶部（不写进视图模板，避免被 `innerHTML` 覆盖） |
| FIX-16 | `js/admin.js:166` | `function _logout(){ S.Auth.logout().then(()=>render()); }` | 改为 `try/catch/finally`：`logout()` 失败也视为本地登出，最终必回登录页；`render()` 异常交给 `renderBootError` |
| FIX-17 | `js/admin.js:170` | 裸调用 `Admin.render();` | 改为 `try { window.Admin.render(); } catch (err) { console.error('[AdminBoot]', err); }`，确保只在 `window.Admin` 赋值完成后启动，且顶层不抛未捕获异常 |
| FIX-18 | `js/admin.js:80-81` | `Math.round(v/s.commissions*100)`、`Math.round(v/s.goods*100)`；`Object.entries(s.commByStatus)`、`Object.entries(s.goodsByStatus)` | 分母改 `Math.max(1, s.commissions)` / `Math.max(1, s.goods)`；分布对象改 `Object.entries(x || {})`；`s.*` 数值缺省用 `Number(s.x)||0` |
| FIX-19 | `js/admin.js:83` | `s.hotTags.map(...)` | 改为 `(s.hotTags || []).map(...)`，空态仍显示「暂无」 |
| FIX-20 | `js/admin.js:90` | `u.name.includes(kw) \|\| u.sid.includes(kw) \|\| u.class.includes(kw)` | 改为 `String(u.name||'')`、`String(u.sid||'')`、`String(u.class||'')` 后再 `includes` |

**实现要点**

1. **判定顺序固定**（设计 2.5.2）：先「有 user + 有 token」，再「是否过期」，再「是否管理员」。过期优先于角色，避免展示管理入口。
2. **过期处理**：`Sess.isExpired()` 为真 → `Sess.clear()` → 登录页 +「登录已过期，请重新登录」。不自动刷新令牌（首屏零网络）。
3. **非管理员**：保留会话（不清 `Sess`），登录页 +「当前账号不是管理员，仅管理员可进入」；不调用 `S.Admin.*` / `Store.all('auditLogs')` 等管理数据读取。
4. **none**：无 user、无 token、快照损坏、仅旧版 `campushub_session` → 登录页；不清空存储（旧键不迁移）。
5. **首屏零网络**：`adminState()` 只读 `Sess` 同步快照；不得引入 `await API.me()` 或任何启动请求。
6. **`window.Admin` 必须先可用**：把可能抛错的逻辑放在 `render()` 内，而不是 `window.Admin = ...` 之前；导出对象至少保留 `render/_logout/_searchContent/_clearContent/_trace/_delPost/_delComment/_offGoods/_ban/_credit/_handleReport/_auditPageGo`。
7. **错误卡片安全**：错误摘要一律 `textContent`；禁止把 `err.message` 拼进模板字符串；不展示 token、密码、localStorage 原文。
8. **`#app` 缺失时直接 return**：避免在异常页面结构下抛二次错误。
9. **未配置提示**：登录页内的只读提示归 T-FIX-03；管理员布局内的只读提示由本任务在 `show()` 后追加一行 `.muted` 文本（「服务未配置，当前为只读模式；请在 js/config.js 填写 Supabase 项目地址」），不改侧栏、表格与卡片结构。
10. **`config.js` 告警不重复**：`admin.js` 不再额外 `console.warn` 未配置，避免破坏 D15「控制台仅一条告警」。

**验收标准（K2）**

- [ ] R-01 未登录 + 未配置：Console 执行 `localStorage.removeItem('campushub_session_v2'); localStorage.removeItem('campushub_session'); location.reload();` → 3 秒内出现登录卡片（`.admin-login` 数量 1，`.admin-layout` 数量 0），`#app.innerHTML.length > 0`，Network 无 `auth-login` 请求。
- [ ] R-04 管理员会话：Console 写入 `campushub_session_v2`（`role:'admin', isAdmin:true, expiresAt:Date.now()+3600000, accessToken:'fake-token'`）→ 刷新后 `.admin-layout` 存在、`.admin-side .a` 数量 6、`#ad_main.innerHTML.length > 0`、`.admin-login` 不存在。
- [ ] R-05 普通用户：同上但 `role:'user', isAdmin:false` → 登录页存在、`#ad_msg` 含「仅管理员」、无布局；`localStorage.getItem('campushub_session_v2')` 仍存在（会话被保留）。
- [ ] R-06 旧版会话键：仅 `campushub_session` → 登录页，旧键不迁移。
- [ ] R-07 损坏 JSON：`campushub_session_v2='{bad json'` → 登录页，Console 无未捕获异常。
- [ ] R-08 过期管理员：`expiresAt: Date.now()-1000` → 登录页 +「登录已过期」，`campushub_session_v2` 已被清除。
- [ ] boot_error 注入：Console 保存 `const _esc=U.esc; U.esc=null; Admin.render();` → 出现「后台启动失败」卡片，`#app` 非空，卡片含「刷新页面」与「返回前台」，Console 有 `[AdminBoot]` 与堆栈；`U.esc=_esc; Admin.render();` 可恢复。
- [ ] 空数据看板：`localStorage.removeItem('campushub_db_v1'); Store.reset(); Admin.render();`（管理员会话）→ 布局正常、KPI 全为 0、分布区为空、`width` 中无 `NaN%`、热门标签显示「暂无」，Console 无 `TypeError`。
- [ ] 退出：点击侧栏「退出」→ 回到登录页，`localStorage.campushub_session_v2` 不存在；模拟 `S.Auth.logout` 网络失败时仍回登录页（Console 可临时 `S.Auth.logout=async()=>{throw new Error('x')}` 验证后退回原函数）。
- [ ] 未配置布局提示：管理员会话 + 未配置 → `#ad_main` 顶部出现只读提示；切换六个菜单后提示仍在，且不遮挡表格。

---

### T-FIX-03 登录页提示位、错误分类、防重与失败不登出

- [ ] **T-FIX-03** 重写后台登录交互：空值校验、未配置短路、加载防重、错误码映射、失败保留账号并清空密码、非管理员停留登录页

| 项目 | 内容 |
|---|---|
| 类型 | 必修（登录错误分类） |
| 优先级 | P0 |
| 工作量 | M（约 1.0 人日） |
| 前置 | T-FIX-02（K2 通过） |
| 涉及文件 | `js/admin.js`（仅此文件） |
| 关联需求 | REQ-ADMIN-D06、D15、D16、D17、D19、D20、D21；AC-03、AC-05、AC-07、AC-08 |

**精确改动点（基线 `f7685be` 行号）**

| ID | 文件:行 | 修复前锚点 | 改动动作 |
|---|---|---|---|
| FIX-21 | `js/admin.js:16-27` | `loginView(){ return \`<div class="admin-login">...\` }` | 改为 `loginView(state)`：新增 `<p id="ad_msg" class="muted" style="text-align:center;min-height:18px"></p>` 提示位；`state.kind==='expired'` 时预置「登录已过期，请重新登录」；`non_admin` 时预置「当前账号不是管理员，仅管理员可进入」；未配置时在卡片内追加一行只读提示；输入框保持无 `value`、无默认口令 |
| FIX-22 | `js/admin.js:24` | 「管理员账号由 scripts/create-admin.mjs 初始化」 | 改为不含脚本路径、不含任何口令的中性说明（或移除该行）；确保 D06「无默认口令」 |
| FIX-23 | `js/admin.js:28-35` | `bindLogin(){ document.getElementById('ad_login').onclick=async()=>{ ... } }` | 改为带 `try/catch/finally` 的提交函数：空值校验 → 未配置短路 → loading + 防重 → `S.Auth.login` → 结果分支；`finally` 必关 loading、移除 `btn-disable` |
| FIX-24 | `js/admin.js:33` | `if(!r.ok\|\|!r.user.isAdmin){ U.toastError('管理员账号或密码错误'); await S.Auth.logout(); return; }` | 删除强制 `S.Auth.logout()`；拆成「`!r.ok` → `setLoginMsg(loginErrorText(r))`」与「`r.ok` 但非管理员 → 提示并停留登录页」两条分支；失败清空 `#ad_pwd`、保留 `#ad_sid` |
| FIX-25 | IIFE 内（`bindLogin` 附近） | 无 | 新增 `loginErrorText(r)`：按 2.8.1 优先级返回文案（见下表），`INVALID_CREDENTIALS` 统一「账号或密码错误」，不使用后端原始 message 区分账号存在性 |
| FIX-26 | IIFE 内（`bindLogin` 附近） | 无 | 新增 `setLoginMsg(text, kind)`：写入 `#ad_msg.textContent`；错误用现有 `.tag-red` 语义色或 `.muted`，不得新增 CSS、不得拼 `innerHTML` |
| FIX-27 | `js/admin.js:22` | 密码框 `onkeydown` 触发 `#ad_login` 点击 | 保留 Enter 提交；空值校验与防重逻辑同样生效（不在内联属性中新增逻辑） |

**错误分类映射（实现与验收共用）**

| 优先级 | 条件 | 用户文案 | 发请求 | 清会话 |
|---|---|---|---|---|
| 1 | 账号为空 / 密码为空 | 「请输入管理员账号」/「请输入密码」，并聚焦空字段 | 否 | 否 |
| 2 | `isConfigured()` 为假 | 「服务未配置，当前为只读模式；请在 js/config.js 填写 Supabase 项目地址」 | **否** | 否 |
| 3 | `r.code === 'DEGRADED'` | 同上（只读模式） | 理论不达 | 否 |
| 4 | `r.code === 'NETWORK_ERROR'` | 「网络异常，请检查网络连接后重试」 | 是 | 否 |
| 5 | `r.code === 'ACCOUNT_LOCKED'` | 优先 `r.msg`（含「剩余约 N 分钟」）；无则「账号已临时锁定，请稍后再试」 | 是 | 否 |
| 6 | `r.code === 'ACCOUNT_BANNED'` | 「账号已被禁言，无法登录」 | 是 | 否 |
| 7 | `r.code === 'INVALID_CREDENTIALS'` | 「账号或密码错误」（不区分账号是否存在） | 是 | 否 |
| 8 | `r.code === 'UNAUTHORIZED' / 'TOKEN_EXPIRED'` | 「登录状态已失效，请重试」 | 是 | 否 |
| 9 | `r.code === 'HTTP_404' / 'HTTP_5xx' / 'NOT_IMPLEMENTED'` | 「后台服务暂不可用，请稍后重试或联系管理员」 | 是 | 否 |
| 10 | 其他 `r.code` / 抛出异常 | `r.msg` 或「登录失败，请稍后重试」 | 是 | 否 |
| 11 | `r.ok === true` 但非管理员 | 「当前账号不是管理员，仅管理员可进入」；停留登录页 | 已成功 | **否**（Q2 A） |

**实现要点**

1. **未配置不发请求**：在调用 `S.Auth.login` 之前用 `isConfigured()` 短路，直接 `setLoginMsg`，避免 `api.js` 的 `DEGRADED` 分支产生误导性交互。
2. **防重**：`_loginBusy` 标志 + 按钮 `disabled` / `.btn-disable`；`finally` 恢复；连续点击只产生一次请求。
3. **失败不清会话**：移除 `S.Auth.logout()`；失败登录本不应改变现有前台/后台会话。
4. **非管理员成功也不清会话**：`S.Auth.login` 已写入普通用户快照（这是预期），提示后停留登录页；不调用 `logout`，不渲染布局、不读管理数据。
5. **密码安全**：失败后清空 `#ad_pwd.value`；日志、Toast、DOM 均不得出现密码明文；`INVALID_CREDENTIALS` 不使用后端 `msg`（service.js 为「学号或密码错误」），统一为「账号或密码错误」。
6. **成功路径**：`r.ok && (r.user.isAdmin || r.user.role==='admin')` → `U.toastSuccess('登录成功')` → `render()`；`render()` 重新读 `Sess` 进入 `admin` 分支。
7. **空值校验**：不发请求，`focus()` 第一个空字段，`setLoginMsg` 写入对应文案。
8. **登录页不预填**：输入框无 `value`，不展示「默认 admin/admin123」类文案；全仓不得出现 `admin123`。
9. **不改登录页 DOM 结构原则**：保留 `.admin-login`、白卡、账号/密码/登录按钮/返回前台；只增加提示位与只读提示。

**验收标准（K3）**

- [ ] 未配置点击登录：输入任意账号/密码 → 提示含「未配置」或「只读」，**不是**「账号或密码错误」；Network 无 `auth-login` 请求；`#ad_msg` 非空。
- [ ] 空字段：不填账号点登录 → 「请输入管理员账号」且焦点在 `#ad_sid`，无请求；只填账号点登录 → 「请输入密码」且焦点在 `#ad_pwd`，无请求。
- [ ] 防重：快速连点登录 5 次 → Network 仅 1 条 `auth-login`（或未配置时 0 条），按钮在请求期间不可点击，结束后恢复。
- [ ] 失败提示（可配置后端时）：错误密码 → 「账号或密码错误」；网络不可达 → 「网络异常，请检查网络连接后重试」；锁定账号 → 含「锁定」与剩余分钟；禁言账号 → 「账号已被禁言，无法登录」。
- [ ] 失败后表单状态：`#ad_sid.value` 保留原账号，`#ad_pwd.value === ''`；`localStorage.campushub_session_v2` 未被清除。
- [ ] 普通用户凭证登录成功（可配置后端时）→ 登录页 +「当前账号不是管理员，仅管理员可进入」；无 `.admin-layout`；未调用 `logout`（会话仍存在）。
- [ ] 管理员凭证登录成功 → `.admin-layout` 出现，六菜单齐全，`#ad_main` 非空。
- [ ] 无默认口令：`#ad_sid.value === ''`、`#ad_pwd.value === ''`；全仓检索 `admin123` 无结果；登录页无预填提示。
- [ ] R-05 启动态提示不被覆盖：普通用户会话打开后台 → `#ad_msg` 含「仅管理员」，与登录失败提示互不干扰。

---

### T-FIX-04（可选）`show()` 视图级容错，单视图异常不拖垮布局

- [ ] **T-FIX-04** 为六个视图渲染加局部 `try/catch`，失败时仅在 `#ad_main` 显示「当前视图加载失败」卡片并保留侧栏

| 项目 | 内容 |
|---|---|
| 类型 | 可选（建议实施；不实施时 D18「单视图异常隔离」只能部分满足） |
| 优先级 | P1 |
| 工作量 | S（约 0.3~0.5 人日） |
| 前置 | T-FIX-02（K2 通过） |
| 涉及文件 | `js/admin.js`（仅此文件） |
| 关联需求 | REQ-ADMIN-D18；AC-11 |

**精确改动点（基线 `f7685be` 行号）**

| ID | 文件:行 | 修复前锚点 | 改动动作 |
|---|---|---|---|
| FIX-28 | `js/admin.js:55-62` | `show(p){ const m=...; if(!m) return; m.scrollTop=0; if(p==='dashboard') m.innerHTML=viewDashboard(); ... }` | 把「视图选择 + 赋值」放进 `try/catch`；`catch(err)` → `console.error('[AdminView:'+p+']', err)` → `m.innerHTML = viewError(p, err)`；`cur` 不变 |
| FIX-29 | IIFE 内（`show` 附近） | 无 | 新增 `viewError(p, err)`：白卡 + 「当前视图加载失败」+ 摘要 + 「重试」按钮（`onclick="Admin.render()"`）；先写固定骨架 `innerHTML`，摘要用 `textContent` 填入，禁止拼接 `err.message` |

**实现要点**

1. `#ad_main` 不存在时保持 `return`，不抛错。
2. 视图异常只影响内容区；侧栏、菜单高亮、`window.Admin` 均保留。
3. 重试按钮调用 `Admin.render()`（重读会话并渲染 `cur` 对应视图），不新增独立路由。
4. 不修改视图函数内部的业务逻辑与表格结构；不改表格类名。
5. 与 T-FIX-02 的空数据加固配合：正常空数据应渲染「0/暂无」，只有真异常才落入错误卡片。
6. 若跳过本任务：`show()` 的异常会冒泡到 `boot()`，整页回落为启动错误卡片；须在证据表标注该降级行为。

**验收标准（K4）**

- [ ] Console：`const _stats=S.Admin.stats; S.Admin.stats=function(){throw new Error('boom')}; Admin.render();` → `.admin-layout` 仍存在、六菜单仍可点、`#ad_main` 含「当前视图加载失败」与「重试」，Console 有 `[AdminView:dashboard]`。
- [ ] `S.Admin.stats=_stats; Admin.render();` → 看板恢复正常，错误卡片消失。
- [ ] 依次点击六个菜单，每个视图 `#ad_main.innerHTML.length > 0`；`active` 跟随；Console 无红色错误。
- [ ] 空数据（`localStorage.removeItem('campushub_db_v1'); Store.reset();`）下六个视图均不抛异常，表格显示「无/暂无」。
- [ ] 375px 下错误卡片不撑破页面（`scrollWidth <= clientWidth`）。

---

### T-FIX-05（可选）`admin.html` 解析期看门狗

- [ ] **T-FIX-05** 在 `admin.html` 追加两段内联脚本：启动期记录错误，1.5s 后若 `window.Admin` 缺失且 `#app` 为空则渲染错误卡片

| 项目 | 内容 |
|---|---|
| 类型 | 可选（建议实施；不实施时 REQ-ADMIN-D02「解析/加载失败也可见」不完整） |
| 优先级 | P1 |
| 工作量 | S（约 0.3~0.5 人日） |
| 前置 | T-FIX-01（K1 通过即可；与 T-FIX-02 可并行） |
| 涉及文件 | `admin.html`（仅追加两段 `<script>`，不改现有 DOM 与脚本顺序） |
| 关联需求 | REQ-ADMIN-D02、D09；AC-06 |

**精确改动点（基线 `f7685be` 行号）**

| ID | 文件:行 | 位置 | 改动动作 |
|---|---|---|---|
| FIX-30 | `admin.html:11` 与 `:12` 之间 | `<div id="app"></div>` 之后、`js/utils.js` 之前 | 插入初始化段：建立 `window.__ADMIN_BOOT__={errors:[]}`；注册 `window.addEventListener('error', handler, true)`（捕获资源加载失败，记录 `src`/`href`）与 `unhandledrejection`（记录 `reason`）；记录 `message/filename/lineno/colno` |
| FIX-31 | `admin.html:18` 与 `:19` 之间 | `js/admin.js` 之后、`</body>` 之前 | 插入检查段：`setTimeout(..., 1500)`；仅当 `typeof window.Admin !== 'object'` **且** `#app.innerHTML.trim()===''` 时渲染错误卡片；否则不动作 |
| FIX-32 | 检查段内 | 错误卡片 | 用原生 DOM API（`createElement/textContent`）创建卡片，复用 `.admin-login/.card.card-pad/.muted/.btn.btn-sm.btn-line`；按钮「刷新页面」→ `location.reload()`；链接「← 返回前台」→ `index.html`；`console.error('[AdminBoot] 启动脚本未完成', errors)` |

**实现要点**

1. **不改结构**：只追加两段 `<script>`；`#app` 位置、脚本顺序、CSS 引用、`<title>` 全部保持不变。
2. **不依赖业务对象**：看门狗不得使用 `U/S/Store/Admin`，只用原生 DOM API 与 `window.addEventListener`。
3. **自身兜底**：整段包 `try/catch`；看门狗报错不得再次造成白屏。
4. **防误报**：检查前同时满足「`Admin` 非 object」与「`#app` 为空」才渲染；1500ms 后页面极慢完成时，`admin.js` 的 `render()` 可覆盖卡片。
5. **错误可见**：解析期 `file://` 下 `error` 事件可能只给 `Script error.`；卡片文案需中性（「启动脚本未完成」），控制台保留原始记录；验收时按设计 1.3 改用 `python -m http.server 8080` 复测。
6. **无新增文件**：不创建 `js/admin-boot-guard.js`；如未来引入 CSP，再迁移。
7. **可选跳过的影响**：若跳过，Block `js/admin.js` 后仍白屏；须在证据表记录「D02 解析期场景未覆盖」。

**验收标准（K5）**

- [ ] 正常路径无副作用：未登录/管理员两种状态下，1.5s 后不出现错误卡片，页面与未加看门狗时一致。
- [ ] 解析期兜底：DevTools → Network → 右键 `js/admin.js` → Block request URL → 硬刷新 → 3 秒内出现「后台启动失败」卡片；`#app.innerHTML.length > 0`；卡片含「刷新页面」与「返回前台」；Console 有 `[AdminBoot]` 与阻塞/加载失败记录。
- [ ] 依赖脚本失败：Block `js/service.js` → 刷新 → 页面非白屏（`Admin` 存在时由 `boot()` 兜底，`Admin` 缺失时由看门狗兜底）。
- [ ] 恢复：取消 Block → 硬刷新 → 登录页/布局正常，错误卡片不再出现。
- [ ] 结构核对：`admin.html` 的 `#app`、7 个原 `<script>` 顺序、两处 CSS 引用均未改变；新增仅两段内联脚本。
- [ ] 点击「刷新页面」→ 页面重新加载；点击「返回前台」→ 进入 `index.html`。

---

### T-FIX-06 回归验证与证据记录（含 375px 与前台）

- [ ] **T-FIX-06** 按 K1~K6 关卡执行全量回归，填写证据表，给出 Go/No-Go 结论

| 项目 | 内容 |
|---|---|
| 类型 | 必修（验收） |
| 优先级 | P0 |
| 工作量 | M（约 1.0 人日） |
| 前置 | T-FIX-01~05（跳过的可选任务需在证据表标注） |
| 涉及文件 | 只读验证，不改代码；证据写入 `spec/campus_backend/tasks_admin_blank_screen_fix.md` 第 4.8 节或 PR 描述 |
| 关联需求 | AC-01~AC-12；G-01~G-08 |

**实现要点**

1. 每个场景同时记录四项：`typeof window.Admin`、`#app.innerHTML.length`、视图类数量、Console 首条错误。
2. `file://` 与 `http://127.0.0.1:8080` 各测一次未登录场景，确认渲染一致（D05）。
3. 375×667 逐视图检查 `scrollWidth <= clientWidth`；宽表格允许在 `.admin-main` 内横向滚动。
4. 前台回归必须覆盖 `index.html` 首屏、登录/注册、五页路由、游客只读、多标签会话同步、只读降级横幅。
5. 所有证据按 4.8 表填写；未通过项不得勾选，按第 5 章回滚并记录失败点。

**验收标准**

- [ ] K1 解析关卡通过（无 `SyntaxError`、`Admin=object`、`#app` 非空）。
- [ ] K2 启动关卡通过（R-01/R-04/R-05/R-06/R-07/R-08 + boot_error + 空数据看板）。
- [ ] K3 登录提示关卡通过（空值/未配置/网络/凭证/非管理员/防重/无默认口令）。
- [ ] K4 视图关卡通过（六视图 + 空数据 + 单视图异常隔离；未实施 T-FIX-04 时记录降级行为）。
- [ ] K5 解析期兜底通过（Block `admin.js` → 错误卡片；未实施 T-FIX-05 时记录缺口）。
- [ ] 375px：登录页、看板、内容审计、用户管理、订单管理、举报处理、操作留痕均 `scrollWidth <= clientWidth`。
- [ ] 前台回归 G-01~G-06 全部通过，Console 除 `config.js` 未配置告警外无新增红色错误。
- [ ] AC-10 视觉核对：白卡 16px 圆角、胶囊标签、主色 `#7b61ff` 不变；无大面积紫色按钮；表格样式未改。
- [ ] 4.8 证据表填写完整，Go/No-Go 结论明确。

---

## 4. 验证关卡（无 Node 环境可执行）

### 4.1 通用判据命令（每个场景都执行）

| 判据 | Console 命令 | 期望 |
|---|---|---|
| 入口对象 | `typeof window.Admin` | `'object'` |
| 容器非空 | `document.getElementById('app').innerHTML.length` | `> 0` |
| 登录页 | `document.querySelectorAll('.admin-login').length` | `1`（未登录/非管理员/过期）或 `0`（管理员） |
| 后台布局 | `document.querySelectorAll('.admin-layout').length` | `1`（管理员）或 `0` |
| 六菜单 | `document.querySelectorAll('.admin-side .a').length` | `6` |
| 内容区非空 | `document.getElementById('ad_main') && document.getElementById('ad_main').innerHTML.length` | `> 0` |
| 提示文案 | `document.getElementById('ad_msg') && document.getElementById('ad_msg').textContent` | 含对应原因关键词 |
| 无横向滚动 | `document.documentElement.scrollWidth <= document.documentElement.clientWidth` | `true` |
| Console 清洁 | DevTools Console 过滤 `error` | 仅允许 `config.js` 未配置 `warn`；无 `SyntaxError/TypeError/ReferenceError` |

> `file://` 下页面内 `window.onerror` 可能只得到脱敏的 `Script error.`，不得据此判定「无错误」；以 DevTools Console 首条红色错误 + `typeof window.Admin` + `#app` 长度为准。必要时用 `python -m http.server 8080` 改走 HTTP 复测。

### 4.2 K1 解析与入口关卡（T-FIX-01 后）

| 编号 | 检查 | 通过判据 |
|---|---|---|
| K1-01 | 硬刷新 `admin.html` | 无 `SyntaxError`；`Admin=object` |
| K1-02 | 全仓搜索 `_auditPage` | 仅 `_auditPageNo` / `_auditPageGo` |
| K1-03 | 搜索 `onclick="Admin.` | 每个方法都在导出对象中 |
| K1-04 | 操作留痕分页 | 3 次下一页 + 3 次上一页不越界；切菜单后页码回 1 |
| K1-05 | 可选：`node --check js/admin.js` | 退出码 0（有 Node 时） |

**进入下一任务条件**：K1-01~K1-04 全部通过。K1-01 不通过不得继续任何后续任务。

### 4.3 K2 启动与会话关卡（T-FIX-02 后）

会话准备命令均在 `admin.html` Console 执行，执行后 `location.reload()`：

| 编号 | 场景 | 准备命令要点 | 期望 |
|---|---|---|---|
| R-01 | 未登录、未配置 | 删除 `campushub_session_v2` 与 `campushub_session` | 登录页；只读提示；无网络请求 |
| R-02 | 未登录、HTTP | `python -m http.server 8080` 访问 `/admin.html` | 与 R-01 一致 |
| R-03 | 未登录、已配置 | Console 设置 `CAMPUSHUB_CONFIG.supabaseUrl`/`apiBase` 后刷新（或临时填 `config.js`） | 登录页；无只读提示 |
| R-04 | 管理员会话 | `{user:{id:'u1',name:'管理员',role:'admin',isAdmin:true},accessToken:'fake-token',expiresAt:Date.now()+3600000,mode:'online'}` | 布局 + 六菜单 + 看板 |
| R-05 | 普通用户 | 同上，`role:'user',isAdmin:false` | 登录页 +「仅管理员」；会话仍在 |
| R-06 | 仅旧版键 | 仅写 `campushub_session` | 登录页；旧键不迁移 |
| R-07 | 损坏 JSON | `campushub_session_v2='{bad json'` | 登录页；无未捕获异常 |
| R-08 | 过期管理员 | 管理员会话 + `expiresAt:Date.now()-1000` | 登录页 +「登录已过期」；快照被清除 |

附加：

- [ ] boot_error：`U.esc=null; Admin.render();` → 「后台启动失败」卡片；恢复后正常。
- [ ] 空数据：`localStorage.removeItem('campushub_db_v1'); Store.reset(); Admin.render();` → 看板 0 值、无 `NaN%`、无异常。
- [ ] 退出兜底：`S.Auth.logout=async()=>{throw new Error('x')}; Admin._logout();` → 仍回登录页。

**进入下一任务条件**：R-01、R-04、R-05、R-07、R-08 通过；boot_error 卡片可见。

### 4.4 K3 登录提示关卡（T-FIX-03 后）

| 场景 | 操作 | 期望文案 | 网络 |
|---|---|---|---|
| 未配置点击登录 | 未填配置，输入任意账号/密码 | 含「未配置/只读」；不得是「账号或密码错误」 | 无 `auth-login` |
| 网络不可用 | 配置指向不可达地址（如 `http://127.0.0.1:9`） | 「网络异常，请检查网络连接后重试」 | 有请求且失败 |
| 账号密码错误 | 后端可用，错误密码 | 「账号或密码错误」 | 401 |
| 账号锁定 | 连续失败触发锁定 | 含「锁定」「剩余约 N 分钟」 | 429 |
| 账号禁言 | 被禁言账号 | 「账号已被禁言，无法登录」 | 403 |
| 普通用户凭证 | 普通用户账号 | 「当前账号不是管理员，仅管理员可进入」；停留登录页 | 200 + 非管理员 |
| 空字段 | 不填账号/密码 | 「请输入管理员账号/密码」；焦点落在空字段 | 无请求 |

附加：

- [ ] 连点 5 次只发 1 次请求；结束后按钮可再次点击。
- [ ] 失败后账号保留、密码清空；会话未被清除。
- [ ] `#ad_sid`/`#ad_pwd` 初始 `value` 为空；全仓无 `admin123`。

**进入下一任务条件**：未配置、网络异常、凭证错误、非管理员、空值五类提示与期望一致；防重生效。

### 4.5 K4 视图关卡（T-FIX-02 + 可选 T-FIX-04 后）

- [ ] 六个菜单逐个点击：`#ad_main` 非空、`active` 跟随、Console 无红色错误。
- [ ] 内容审计：输入关键字回车/点「检索」/「清除」，视图刷新无异常。
- [ ] 用户管理：点「信用」「禁言/启用」，弹窗正常，操作后视图刷新。
- [ ] 举报处理：点「处理」，弹窗正常，状态更新。
- [ ] 操作留痕：分页不越界、`N / pages` 显示正确、切菜单后回 1。
- [ ] 注入 `S.Admin.stats` 抛错：布局保留，`#ad_main` 显示「当前视图加载失败」+「重试」；恢复后正常（未实施 T-FIX-04 时记录「整页错误卡片」降级）。

### 4.6 K5 解析期兜底关卡（可选 T-FIX-05 后）

- [ ] Block `js/admin.js` → 硬刷新 → 3 秒内错误卡片；含「刷新页面」「返回前台」；Console 有 `[AdminBoot]`。
- [ ] Block `js/service.js` → 刷新 → 非白屏。
- [ ] 取消 Block → 硬刷新 → 正常；无残留错误卡片。
- [ ] `admin.html` 结构与脚本顺序未改变。

### 4.7 K6 兼容与前台回归关卡（T-FIX-06）

**375×667 视口**（DevTools 设备工具栏）：

- [ ] 登录页：`document.documentElement.scrollWidth <= document.documentElement.clientWidth` 为 `true`。
- [ ] 看板、内容审计、用户管理、订单管理、举报处理、操作留痕：同上为 `true`。
- [ ] 侧栏折叠为横向菜单（`css/pages.css:144-151` 既有规则），未被本次改动破坏。
- [ ] 宽表格只在 `.admin-main`/表格容器内部横向滚动，不撑破页面。

**前台 `index.html` 回归**：

| 编号 | 回归项 | 操作 | 判据 |
|---|---|---|---|
| G-01 | 前台首页 | 打开 `index.html` | 降级横幅（未配置时）+ 导航栏 + 底部 TabBar；无白屏 |
| G-02 | 前台登录 | 错误密码提示；正确密码进入论坛；刷新仍登录 | 与修复前一致；Console 无新增错误 |
| G-03 | 前台五页 | 论坛/委托/闲置/我的/详情路由切换 | 页面正常；hash 路由不变 |
| G-04 | 游客只读 | 未登录浏览列表；点写操作 | 拦截并提示登录；不白屏 |
| G-05 | 多标签会话 | A 标签登出 → B 标签回登录页；A 登录 → B 刷新为登录态 | 与修复前一致 |
| G-06 | 只读降级 | 未配置 Supabase | 前台横幅提示；列表缓存/空态；不白屏 |

**Go/No-Go 判据**：K1~K3 全通过、K6 全通过为 Go；K1 任一失败或 K6 出现白屏/横向滚动为 No-Go，按第 5 章回滚。

### 4.8 证据记录表（实施时填写）

| 场景 | `Admin` 类型 | `#app` 长度 | 视图类 | Console 首条错误 | 结论 |
|---|---|---|---|---|---|
| R-01 未登录 |  |  |  |  |  |
| R-02 HTTP 打开 |  |  |  |  |  |
| R-03 已配置未登录 |  |  |  |  |  |
| R-04 管理员 |  |  |  |  |  |
| R-05 普通用户 |  |  |  |  |  |
| R-06 旧版键 |  |  |  |  |  |
| R-07 损坏 JSON |  |  |  |  |  |
| R-08 过期 |  |  |  |  |  |
| boot_error 注入 |  |  |  |  |  |
| 空数据看板 |  |  |  |  |  |
| 未配置点击登录 |  |  |  |  |  |
| 普通用户凭证登录 |  |  |  |  |  |
| 视图异常注入 |  |  |  |  |  |
| 375px 登录页 |  |  |  |  |  |
| 375px 看板 |  |  |  |  |  |
| 375px 用户管理 |  |  |  |  |  |
| 375px 订单管理 |  |  |  |  |  |
| 解析期 Block 测试 |  |  |  |  |  |
| 前台 `index.html` |  |  |  |  |  |

---

## 5. 回滚方式

### 5.1 回滚粒度

| 改动层 | 回滚方式 | 影响 |
|---|---|---|
| 仅命名修复（T-FIX-01） | `git checkout -- js/admin.js` 或反向重命名 | 后台回到白屏；前台无影响 |
| 命名 + 启动/登录改造（T-FIX-01~03） | `git checkout -- js/admin.js` 或 `git revert <commit>` | 后台回到修复前；前台无影响 |
| 仅看门狗（T-FIX-05） | 删除 `admin.html` 中两段内联 `<script>` | 运行期兜底保留；解析期兜底失效 |
| 全部改动 | `git revert <commit>` / `git checkout -- js/admin.js admin.html` + 重新发布 Pages | 前后台回到修复前；无数据/后端变更 |

### 5.2 回滚步骤（无 Node 环境）

1. `git status` 确认仅 `js/admin.js`（及可选 `admin.html`）被修改。
2. `git diff -- js/admin.js admin.html` 复核改动范围，确认无 CSS/前台文件被带入。
3. 执行 `git checkout -- js/admin.js admin.html`（或 `git revert <commit>`）。
4. 硬刷新 `admin.html`，确认回到修复前现象（白屏、`Admin=undefined`、`SyntaxError`）。
5. 打开 `index.html`，确认前台仍正常（回滚不影响前台）。
6. 若已发布 GitHub Pages，推送回滚提交并等待重新发布（约 1~3 分钟）。

### 5.3 回滚后验证

| 检查 | 期望 |
|---|---|
| `admin.html` | 回到修复前（白屏、`Admin=undefined`、`SyntaxError`） |
| `index.html` | 降级横幅 + 导航栏 + TabBar 正常 |
| `localStorage` | 未被回滚动作修改；会话/缓存保留 |
| 后端 | 无变更；无需数据库/接口回滚 |

---

## 6. 禁止改动范围

1. **后台 HTML 结构**：不得改 `admin.html` 的 `#app` 位置、7 个原 `<script>` 顺序、CSS 引用、`<title>`；仅允许 T-FIX-05 追加两段内联 `<script>`。
2. **视觉规范**：不得改 `css/style.css`、`css/pages.css`；不改白卡 16px 圆角、胶囊标签、主色 `#7b61ff`、表格类名与布局；不新增全紫色按钮。
3. **前台零改动**：不得改 `index.html`、`js/app.js`、`js/router.js`、`js/components.js`、`js/pages/*`。
4. **共享模块零改动**：不得改 `js/utils.js`、`js/config.js`、`js/api.js`、`js/session.js`、`js/store.js`、`js/service.js`；不得改变 `U.*`、`Store`、`S` 的对外契约。
5. **不引入依赖**：不新增 npm 包、构建步骤、打包器、框架、TypeScript 编译；不新增 `js/admin-boot-guard.js` 等文件。
6. **不接 P6**：六视图仍走本地 `Store/S`；不接 `/api/admin/*`、不做服务端分页/403 处理/审计不可篡改改造（T-P6-01~05 另行实施）。
7. **不扩大功能面**：不新增后台菜单、权限、审计口径；不新增「退出当前账号」等未确认交互。
8. **不动数据与后端**：不改 Supabase 迁移、RLS、Edge Functions、`scripts/create-admin.mjs`。
9. **不提交未经确认的变更**：是否 `git commit` 由用户明确指示；本任务规划阶段不写代码、不提交。

---

## 7. 需求覆盖矩阵

| 需求 | 任务 | 验收关卡 |
|---|---|---|
| D01 3 秒内首屏非空 | T-FIX-01、T-FIX-02 | K1、K2 |
| D02 启动失败可见（非白屏） | T-FIX-02（运行期）、T-FIX-05（解析期） | K2、K5 |
| D03 首屏不依赖网络 | T-FIX-02 | K2（断网/未配置） |
| D04 375px 无页面级横向滚动 | T-FIX-06 | K6 |
| D05 `file://` 与 HTTP 一致 | T-FIX-06 | K2（R-01/R-02） |
| D06 无预填、无默认口令 | T-FIX-03 | K3 |
| D07 不因本地会话展示管理数据 | T-FIX-02 | K2（R-05/R-07） |
| D08 启动脚本可解析 | T-FIX-01 | K1 |
| D09 失败保留可定位信息 | T-FIX-02、T-FIX-05 | K2、K5 |
| D10 纯静态首屏 | T-FIX-02 | K2 |
| D11 无管理员会话 → 登录页 | T-FIX-02 | K2（R-01） |
| D12 有效管理员会话 → 布局 + 六菜单 | T-FIX-02 | K2（R-04） |
| D13 非管理员 → 登录页 + 提示 | T-FIX-02、T-FIX-03 | K2（R-05）、K3 |
| D14 过期会话 → 登录页 | T-FIX-02 | K2（R-08） |
| D15 未配置仍可渲染 + 只读提示 | T-FIX-02、T-FIX-03 | K2、K3 |
| D16 登录失败提示真实原因 | T-FIX-03 | K3 |
| D17 登录成功角色分流 | T-FIX-03 | K3 |
| D18 `window.Admin` 可用 + 单视图不阻断 | T-FIX-01、T-FIX-02、T-FIX-04 | K1、K2、K4 |
| D19 登录页四要素且为空 | T-FIX-03 | K3 |
| D20 加载态与防重 | T-FIX-03 | K3 |
| D21 失败可读且不泄露/不回显 | T-FIX-03 | K3 |
| AC-01~AC-12 | T-FIX-01~06 | K1~K6 |

---

## 8. 需要用户确认的点

| 编号 | 决策点 | 默认建议 | 影响 |
|---|---|---|---|
| C-01 | 修复范围是否一次性包含「白屏 + 启动兜底 + 登录提示」（需求 Q1 B） | 是，三处均为小改动 | 若只修白屏，D02/D16 仍不满足 |
| C-02 | 非管理员会话是否保留（需求 Q2 A） | 保留，仅拦截后台；不调用 `logout` | 与 `tasks.md` T-P6-06「清会话」冲突，需确认后回写 P6 表述 |
| C-03 | 过期管理员会话是否清除（需求 Q3 A） | 清除过期快照并提示「登录已过期」 | 同浏览器前台标签可能需重新登录 |
| C-04 | 只读提示位置（需求 Q4 A） | 登录卡片内一行 + 布局 `#ad_main` 顶部一行 | 不挤压侧栏、不改横幅布局 |
| C-05 | 是否实施可选 T-FIX-04（视图级容错） | 建议实施（约 0.5 人日） | 不实施时单视图异常会整页回落为启动错误卡片 |
| C-06 | 是否实施可选 T-FIX-05（解析期看门狗） | 建议实施（约 0.5 人日） | 不实施时 Block/语法错误仍白屏，AC-06 不完整 |
| C-07 | 语法检查方式（需求 Q5 A，本机无 Node） | 以浏览器 Console 无 `SyntaxError` 为等效判据 | 后续有 CI 再纳入提交钩子 |
| C-08 | 是否顺带接入 P6（需求 Q6 A） | 不纳入 | 本缺陷只解决「打不开」 |
| C-09 | 是否将本文件与 `tasks.md` 合并编号 | 不合并，保持独立补丁文档；在 `tasks.md` 增加一行指向 | 避免打乱 P0~P9 统计 |
| C-10 | 任务完成后是否由本代理执行 `git commit` | 默认不执行；等用户明确指示 | 当前阶段只产出任务规划，不写代码 |

---

## 9. 任务统计

| 项目 | 数值 |
|---|---|
| 主任务 | 6（T-FIX-01 ~ T-FIX-06） |
| 必修 | 4（T-FIX-01、02、03、06） |
| 可选 | 2（T-FIX-04、05） |
| 可勾选验收项 | 约 45 项（分布在 K1~K6 与各任务验收标准） |
| 预计工作量 | 约 4.5~5.5 人日（含可选），单人串行约 2 个工作日 |
| 首先执行 | **T-FIX-01**（命名冲突修复，K1 通过后方可继续） |
| 最终关口 | **K6**（375px + 前台 `index.html` 回归，Go/No-Go） |

---

**文档结束**。本文件仅用于任务规划与验收，不包含实现代码；编码由后续实施按本清单执行。