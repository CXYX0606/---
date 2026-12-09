> 历史设计文档：项目已从 Supabase 迁移至 CloudBase PostgreSQL（30 张表 + auth_users），前端鉴权与数据访问统一走 txc-backend。文中 Supabase 相关内容仅作历史记录，不再代表当前实现。

# 校园帮 CampusHub · 后台管理入口白屏缺陷修复技术设计

| 项目 | 内容 |
|---|---|
| 文档编号 | DESIGN-CAMPUS-BACKEND-DEFECT-001 |
| 文档版本 | v1.0 |
| 生成日期 | 2026-11-27 |
| 缺陷编号 | DEF-ADMIN-001（P0） |
| 代码基线 | `main@f7685be`；文中行号为**修复前**行号 |
| 关联需求 | `spec/campus_backend/defect_admin_blank_screen.md`（REQ-ADMIN-D01~D21、AC-01~AC-12） |
| 关联设计 | `spec/campus_backend/design.md`（D-13 管理后台形态、2.1.3 权限扩展点） |
| 关联任务 | `spec/campus_backend/tasks.md`（T-P0-19 前端底座、T-P6-06 后台六视图） |
| 改动边界 | 必改 `js/admin.js`；可选最小改动 `admin.html`（启动看门狗）；**不改** `css/*.css`、`index.html`、`store.js`、`service.js`、`session.js`、`api.js`、`config.js` |

---

## 0. 结论摘要

1. **单点根因**：`js/admin.js:7` 的 `let _auditPage = 1;` 与 `js/admin.js:164` 的 `function _auditPage(d)` 在同一作用域内重名。JavaScript 在**解析期**判定该组合为语法错误（`Identifier '_auditPage' has already been declared`），整份脚本不进入执行阶段，`window.Admin` 未被赋值，末尾 `Admin.render()` 也不执行，`#app` 保持空字符串，形成白屏。
2. **修复主线**：把「页码状态」与「翻页动作」彻底拆分命名（`_auditPageNo` / `_auditPageGo`），同步更新 7 行内的 10 处引用；再把启动入口从裸调用 `Admin.render()` 改为带状态判定与 `try/catch` 的 `boot()`。
3. **兜底主线**：运行期异常由 `admin.js` 内的 `try/catch` 渲染可读错误卡片；**解析期错误无法由同一个文件捕获**，需在 `admin.html` 增加约 20~30 行内联看门狗（不改变 DOM 结构、不引入依赖），否则 REQ-ADMIN-D02 的「脚本解析失败也可见」只能部分满足。
4. **登录提示主线**：按「未配置/只读 → 网络 → 锁定/禁言 → 凭证错误 → 非管理员 → 未知」的优先级映射真实原因，不再把所有失败统一成「账号或密码错误」。
5. **回归主线**：无 Node 环境下用浏览器控制台判据 + DOM 长度 + 六视图切换 + 375px 视口 + `index.html` 前台回归完成验收；不改后端、不改视觉规范、不进入 P6 服务端接入。

---

# 一、根因与影响面分析

## 1.1 代码事实与缺陷定位

### 1.1.1 直接证据

| 证据项 | 修复前实测 | 判定 |
|---|---|---|
| `js/admin.js:7` | `let _auditPage=1;` | 词法声明（当前页码状态） |
| `js/admin.js:164` | `function _auditPage(d){ ... }` | 函数声明（翻页动作），与上一行同名 |
| 控制台首条错误 | `Uncaught SyntaxError: Identifier '_auditPage' has already been declared` | 解析期语法错误 |
| `typeof window.Admin` | `undefined` | 入口对象未定义 |
| `typeof window.U / API / Sess / Store / S` | 均为 `object` | 依赖脚本均已正常加载，排除「全部脚本未加载」 |
| `#app.innerHTML.length` | `0` | 无任何脚本向 `#app` 写入内容 |
| `index.html` | 降级横幅 + 导航栏 + TabBar 正常 | 前台不受影响 |

### 1.1.2 为什么这是「解析期」而不是「运行期」错误

JavaScript 脚本执行分两个阶段：

1. **编译/解析阶段**：做词法、语法与早期错误检查，建立作用域绑定。
2. **执行阶段**：逐条执行顶层语句。

同一作用域内「`let`/`const` 词法声明」与「`function` 函数声明」同名，属于**早期错误（early error）**。浏览器在解析阶段就终止该脚本，**不会执行任何一条顶层语句**，包括：

- `window.Admin = (function(){ ... })();` —— 整个 IIFE 未求值；
- IIFE 内部的 `function render()`、`loginView()`、`layout()` 等均未创建；
- 文件末尾的 `Admin.render();` 也未执行；
- `#app` 没有任何写入者，保持空。

因此这不是「`render()` 内部报错导致空白」，而是「`render()` 根本没有机会存在」。

> 行号提示：不同引擎报告冲突的位置可能落在第 7 行（词法声明）或第 164 行（函数声明），但错误文案与结论一致；排查时应以 `SyntaxError: Identifier ... has already been declared` 为准，不要只盯行号。

### 1.1.3 为什么错误没有在开发阶段被拦截

1. 项目无构建、无打包、无 ESLint，`js/*.js` 以原始文件直接加载，没有静态语法检查环节。
2. `admin.js` 只在 `admin.html:18` 加载，前台 `index.html` 不引用它，日常开发前台时不会触发。
3. P0 改造调整了 `admin.html` 的脚本顺序，但没有对 `admin.js` 做语法检查，冲突从改造前一直保留。

## 1.2 影响面

### 1.2.1 功能影响矩阵

| 对象 | 影响 | 说明 |
|---|---|---|
| 后台登录页 | 100% 不可用 | `loginView()` 未执行，`#app` 为空 |
| 后台六视图 | 100% 不可用 | 看板、内容审计、用户管理、订单管理、举报处理、操作留痕全部无法进入 |
| 管理员身份判定 | 不可用 | 判定逻辑位于未执行的 IIFE 内 |
| 内容审计/匿名追溯/禁言/信用/举报处理 | 不可用 | 全部依赖 `window.Admin` 的导出方法 |
| 前台五页 | **不受影响** | `index.html:13-37` 未加载 `js/admin.js`；`admin.js` 是独立 IIFE，只写 `window.Admin`，不修改 `U/API/Sess/Store/S` |
| 共享依赖脚本 | 不受影响 | `utils/config/api/session/store/service` 均能正常解析，控制台仅 `admin.js` 报错 |
| 本地数据 | 不受影响 | 缺陷发生在渲染前，未写 `localStorage`，未调用 `Store.reset()` |
| 样式与视觉 | 不受影响 | `css/style.css`、`css/pages.css` 均正常；白屏不是 CSS 隐藏导致（`innerHTML.length=0` 而非「有内容但不可见」） |
| 任务进度 | 阻塞 | T-P0-19 的「后台入口可用」、T-P6-06 的全部验收无法进行，P6 阶段无法启动 |
| 运维排查 | 有误导风险 | `file://` 下 `window.onerror` 可能只得到脱敏的 `Script error.`，见 1.4 |

### 1.2.2 为什么前台完全不受影响

1. **加载隔离**：`index.html` 的脚本清单没有 `admin.js`；`admin.html` 才加载它。
2. **全局隔离**：`admin.js` 的唯一全局副作用是 `window.Admin = ...`，前台不读取该对象。
3. **数据隔离**：后台视图只读 `Store` 内存表与 `S.*`，缺陷未触及这些模块。
4. **样式共享但无副作用**：两页共用 CSS，但 CSS 本身有效；后台 `body.admin-body #app{max-width:1180px}` 只影响后台。

### 1.2.3 为什么 `U/API/Sess/Store/S` 都在，只有 `Admin` 不在

`admin.html` 的脚本顺序为：

```text
utils.js → config.js → api.js → session.js → store.js → service.js → admin.js
```

浏览器对 `<script>` 的解析/执行是「逐个脚本」进行的：前 6 个脚本各自解析成功并执行，分别定义 `U/API/Sess/Store/S`；最后一个 `admin.js` 解析失败，只影响它自己。这也反向证明「脚本顺序正确、路径正确、文件已加载」，问题不在加载链，而在 `admin.js` 文件内容本身。

## 1.3 `file://` 下的排查陷阱：为什么只看到 `Script error.`

### 1.3.1 现象

用 `file://` 直接打开页面，并在页面里挂 `window.onerror` 时，回调可能只得到：

```text
Script error.
```

没有文件名、行号、列号，也没有可读错误摘要。这不是「没有错误」，而是**浏览器对跨源脚本错误做了脱敏**。

### 1.3.2 原因

1. `file://` 页面与同目录下的 `js/admin.js` 在浏览器安全模型中不被视为可靠同源；脚本被视为 opaque origin 资源。
2. 未携带 CORS 头时，`window.onerror` 只能拿到通用的 `"Script error."`，`filename/lineno/colno` 为空或 `0`。
3. DevTools Console 通常仍能显示完整错误（浏览器对开发者工具放宽），但「页面内自建的 onerror 探针」拿不到细节。

### 1.3.3 正确排查顺序

1. **先看 DevTools Console 第一条红色错误**，记录脚本 URL、行号、列号与错误文案。
2. **不要用 `window.onerror` 的 `"Script error."` 判定「无错误」**；应同时检查 `typeof window.Admin` 与 `#app.innerHTML.length`。
3. **改用本地 HTTP 复测**：在项目根目录执行 `python -m http.server 8080`（无 Node 也可），访问 `http://127.0.0.1:8080/admin.html`。同源后 `onerror` 可获得完整信息。
4. **无头浏览器复核**：Edge/Chrome 加 `--disable-web-security --allow-file-access-from-files` 可放宽 `file://` 跨源限制；`--dump-dom` 可直接检查 `#app` 是否非空。
5. **硬刷新**：`Ctrl+Shift+R` 或 DevTools Network 勾选 Disable cache，排除旧 `admin.js` 缓存。

> 结论：`Script error.` 是**排查工具的限制**，不是缺陷的另一种形态。真正判据是「`window.Admin` 是否存在」与「`#app` 是否非空」。

## 1.4 需求与存量功能关系

### 1.4.1 可直接复用（100%）

| 需求能力 | 存量实现 | 代码位置 | 结论 |
|---|---|---|---|
| 后台登录页 DOM 与视觉 | `.admin-login`、白卡、输入框、返回前台 | `js/admin.js:16-27`、`css/pages.css:110` | 保留结构，仅增加提示位与状态文案 |
| 后台布局与六菜单 | `.admin-layout`、`.admin-side`、`.admin-main` | `js/admin.js:37-51`、`css/pages.css:111-118` | 原样保留 |
| 六视图渲染 | 看板/内容/用户/订单/举报/审计 | `js/admin.js:64-164` | 保留业务逻辑与表格结构 |
| 视觉规范 | `#f7f6f9` 底色、白卡 16px、`#7b61ff`、胶囊按钮 | `css/style.css:2-7,41-51` | 零改动 |
| 会话同步读取 | `Sess.user/accessToken/expiresAt` | `js/session.js:2-15,94-100` | 继续同步读取，不新增网络等待 |
| 角色字段归一 | `role/isAdmin` | `js/service.js:45-67` | 复用 `isAdmin` 判定 |
| 登录 API | `S.Auth.login(sid,pwd)` 返回 `{ok,code,msg,user}` | `js/service.js:90-106` | 保留签名，仅消费返回码 |
| 本地数据读取 | `Store.all/find` | `js/store.js:142-145` | 保留，后台首屏不请求网络 |

### 1.4.2 需要扩展（部分匹配）

| 需求能力 | 存量实现 | 差异 | 扩展方向 |
|---|---|---|---|
| 后台启动与视图选择 | `render()` 只判断 `!u || !u.isAdmin` | 未区分「无会话/过期/非管理员/无配置」，无异常兜底 | 新增 `adminState()` 与 `boot()` 状态机 |
| 登录失败提示 | 统一 `管理员账号或密码错误` 并强制登出 | 未映射 `DEGRADED/NETWORK_ERROR/ACCOUNT_LOCKED/ACCOUNT_BANNED`，且会误清前台会话 | 新增错误分类函数，失败不清会话 |
| 审计分页 | 变量与函数同名，整页不可用 | 命名冲突 + 页码未夹紧 | 重命名 + `Math.max(1, ...)` 夹紧 |
| 空数据渲染 | 看板用 `v/s.commissions`、`v/s.goods` 直接除 | 总数为 0 时产生 `NaN%`，极端空数据可能抛错 | 分母兜底、字段空值兜底 |
| 未配置提示 | `config.js` 仅 `console.warn` | 后台无任何可见提示 | 登录卡片/后台布局内增加只读提示 |

### 1.4.3 需要新增

| 新增能力 | 输入 | 输出 | 依赖 |
|---|---|---|---|
| 启动兜底视图 | 捕获到的 `Error` | 可读错误卡片（摘要、刷新、返回前台） | 仅 DOM API，不依赖 `U/S/Store`，避免二次失败 |
| 解析期看门狗（可选，`admin.html`） | `window.Admin` 是否缺失、`#app` 是否为空 | 3 秒内错误卡片 + 控制台定位信息 | 原生 `window.onerror` / `unhandledrejection` / `setTimeout` |
| 登录错误分类 | `S.Auth.login` 的 `{ok,code,msg}` 或异常 | 用户可读、不泄露账号存在性的文案 | `service.js` 错误码、`config.js` 配置状态 |
| 视图级容错 | 单个视图渲染异常 | 内容区错误卡片，布局与菜单保留 | `show()` 局部 `try/catch` |

### 1.4.4 存量约束（修复必须尊重）

1. **同步会话约束**：`S.Auth.current()` 必须保持同步返回 `Sess.user`，后台首屏不得引入 `await` 网络请求（REQ-ADMIN-D03/D10）。
2. **零构建约束**：继续使用普通 `<script>` 与全局命名空间，不引入打包器、框架或新依赖。
3. **`file://` 约束**：所有逻辑必须能在 `file://` 与 `http(s)://` 下一致运行，不得依赖模块加载或 `fetch` 本地文件。
4. **UI 不变约束**：不改 HTML 结构、表格类名、白卡 16px 圆角、主色 `#7b61ff`、胶囊标签；不新增全紫色按钮。
5. **P6 边界**：六视图仍走本地 `Store/S`，不接 `/api/admin/*`；本设计不改变数据来源。
6. **前台隔离**：不修改 `index.html`、`app.js`、`router.js`、页面文件与共享模块。

---

# 二、增量修复方案

## 2.1 设计原则与改动边界

| 原则 | 落地方式 |
|---|---|
| 先消除白屏，再改善提示 | 第一优先级是命名冲突；提示与兜底同批完成，但不扩大改动面 |
| 改动可审计 | 只改 `js/admin.js`；`admin.html` 仅允许追加内联看门狗；不新增文件 |
| 首屏零网络 | 启动只读 `Sess` 与 `Store` 内存，不发请求；登录、刷新才出网 |
| 失败可见 | 运行期异常 → 错误卡片；解析期异常 → 看门狗错误卡片；单视图异常 → 内容区错误卡片 |
| 不误伤前台 | 登录失败/非管理员不调用 `S.Auth.logout()`；不写 `campushub_session_v2` 以外的前台状态 |
| 视觉零回归 | 复用 `.card/.card-pad/.btn/.btn-line/.muted/.tag`，不新增全紫按钮 |

**明确不做**：

1. 不接 P6 服务端六视图、分页、403 处理（T-P6-01~05 另行实施）。
2. 不改 `admin.html` 的 DOM 结构、脚本顺序、样式引用。
3. 不改 `css/style.css`、`css/pages.css`（兜底视图复用现有类）。
4. 不新增后台菜单、权限、审计口径。
5. 不引入 Node、npm 包、构建步骤、TypeScript 编译。

## 2.2 关键决策

| 编号 | 决策点 | 选择 | 理由 | 备选/触发条件 |
|---|---|---|---|---|
| F-01 | 命名冲突修复方式 | **状态变量与函数都改名**：`_auditPage` → `_auditPageNo`，`_auditPage` 函数 → `_auditPageGo` | 只改一个仍保留「同名」心智负担，后续极易再次冲突；两者都改可让语义清晰（状态 vs 动作） | 若只想最小 diff，可只改函数名；但不推荐 |
| F-02 | 启动兜底层次 | **两层**：`admin.js` 运行期 `try/catch` + `admin.html` 解析期看门狗 | 解析期错误无法被同文件捕获；两层才能覆盖 D02 全部触发条件 | 若坚决不改 `admin.html`，只能覆盖运行期异常，D02 的「解析失败」不完整 |
| F-03 | 非管理员会话 | **保留会话，仅拦截后台**（Q2 A） | 避免把同浏览器前台登录态一并踢掉；后台只做展示控制，服务端鉴权仍是边界 | 若安全要求必须清除，改为 `Sess.clear()`，但需接受前台被登出 |
| F-04 | 过期管理员会话 | **按未登录处理，清空过期快照，显示登录页 + 过期提示**（Q3 A） | 符合「有效管理员会话」定义，避免展示管理入口 | 若希望无感续期，可先尝试 `Sess.refreshToken` 刷新；但会引入首屏网络等待，不选 |
| F-05 | 未配置提示位置 | **登录卡片内一行只读提示**；管理员布局内在内容区顶部追加一行（Q4 A） | 不挤压侧栏，不引入横幅布局改动 | 复用前台降级横幅会改变后台布局，不选 |
| F-06 | 登录失败是否登出 | **不登出**；仅非管理员登录成功时提示并停留登录页 | `S.Auth.logout()` 会清除 `Sess`，误伤前台；失败登录本就不应改变现有会话 | 若产品要求「尝试后台即退出前台」，需单独确认 |
| F-07 | 兜底视图样式 | **复用现有 `.card/.muted/.btn-line`**，错误消息用 `textContent` 写入 | 零 CSS 改动；避免把错误文本拼进 `innerHTML` 造成 XSS | 如视觉需要，可在 `css/style.css` 追加 4~6 行 `.admin-boot-error`，非必需 |
| F-08 | 登录错误分类 | **按错误码优先级映射**，不透传原始异常 | 满足 D16/D21；统一文案避免账号枚举 | 后端新增错误码时在映射表追加，不改变调用方 |
| F-09 | 审计页码夹紧 | `_auditPageNo = clamp(1, pages, _auditPageNo)`，`pages` 至少为 1 | 空日志时避免 `0 / 0` 与负页码 | 无 |
| F-10 | 视图异常处理 | `show()` 内逐视图 `try/catch`，内容区显示错误卡片 | 单视图空数据/异常不阻断侧栏与整体布局（D18） | 若不处理，任一视图异常会让 `boot()` 整体回落为启动错误卡片 |

## 2.3 修复点清单（文件:行号级）

> 行号为基线 `f7685be` 的修复前行号；编辑后行号会偏移，按「锚点文本」定位。

| ID | 文件:行 | 现状 | 修复动作 | 关联需求 |
|---|---|---|---|---|
| FIX-01 | `js/admin.js:7` | `let _auditPage=1;` | 改为 `let _auditPageNo=1;` | D08 |
| FIX-02 | `js/admin.js:53` | `bindNav` 内 `_auditPage=1;` | 改为 `_auditPageNo=1;` | D08 |
| FIX-03 | `js/admin.js:156` | `_auditPage=Math.min(_auditPage,pages);` | 改为 `_auditPageNo=Math.min(Math.max(1,_auditPageNo),Math.max(1,pages));` | D08/D18 |
| FIX-04 | `js/admin.js:157` | `U.paginate(all,_auditPage,size)` | 改为 `_auditPageNo` | D08 |
| FIX-05 | `js/admin.js:158` | 模板 `${_auditPage} / ${pages}` | 改为 `${_auditPageNo} / ${pages}` | D08 |
| FIX-06 | `js/admin.js:162` | 内联 `onclick="Admin._auditPage(-1)"`、`onclick="Admin._auditPage(1)"` | 改为 `Admin._auditPageGo(-1)`、`Admin._auditPageGo(1)` | D08 |
| FIX-07 | `js/admin.js:164` | `function _auditPage(d){ ... _auditPage=... }` | 改为 `function _auditPageGo(d){ ... _auditPageNo=... }` | D08/D18 |
| FIX-08 | `js/admin.js:168` | 导出 `_auditPage` | 改为导出 `_auditPageGo` | D08 |
| FIX-09 | `js/admin.js:170` | 裸调用 `Admin.render();` | 改为 `window.Admin.render();` 并确保 `render()` 内部 `try/catch`；或在 IIFE 内先 `boot()` 再导出 | D01/D02/D18 |
| FIX-10 | `js/admin.js:10-14` | `render()` 仅判断 `!u || !u.isAdmin` | 改为启动状态机：无会话/过期/非管理员/管理员四态；异常 → 兜底卡片 | D11~D15/D18 |
| FIX-11 | `js/admin.js:16-27` | `loginView()` 固定文案，无提示位、无只读提示 | 增加 `state` 参数、`#ad_msg` 提示位、只读提示；移除默认口令类文案；输入框保持空值 | D06/D15/D19 |
| FIX-12 | `js/admin.js:28-35` | `bindLogin` 统一错误文案 + 强制 `logout()` | 增加空值校验、加载态防重、错误分类、失败不登出、密码清空、账号保留 | D16/D17/D20/D21 |
| FIX-13 | `js/admin.js:33` | `U.toastError('管理员账号或密码错误'); await S.Auth.logout();` | 删除强制登出；改为 `setLoginMsg(loginErrorText(r))` | D16/D21 |
| FIX-14 | `js/admin.js:55-62` | `show()` 直接 `m.innerHTML = viewX()` | 每个视图调用包 `try/catch`，失败时内容区显示错误卡片并 `console.error` | D18 |
| FIX-15 | `js/admin.js:80-81` | `v/s.commissions*100`、`v/s.goods*100` | 分母用 `Math.max(1, s.commissions)` / `Math.max(1, s.goods)`；空数组兜底 | D18 |
| FIX-16 | `js/admin.js:90` | `u.name.includes(kw)` 等直接取字段 | 改为 `(u.name||'')`、`(u.sid||'')`、`(u.class||'')`，避免字段缺失抛错 | D18 |
| FIX-17 | `js/admin.js:47` | 退出链接 `onclick="Admin._logout()"` | 保留；`_logout` 内部 `try/catch`，清会话后必回登录页 | D11 |
| FIX-18 | `admin.html:12` 之前 | 无启动看门狗 | **可选**：插入内联初始化脚本，注册 `error/unhandledrejection` 记录器 | D02/D09 |
| FIX-19 | `admin.html:18` 之后 | 无启动检查 | **可选**：插入内联检查脚本，`window.Admin` 缺失且 `#app` 空时渲染错误卡片 | D02/D09 |
| FIX-20 | `css/*.css` | 无 | **不改**；兜底复用 `.card/.card-pad/.btn/.btn-line/.muted/.tag` | AC-10 |

## 2.4 命名方案与全部引用点清单

### 2.4.1 命名方案

| 语义 | 旧名 | 新名 | 说明 |
|---|---|---|---|
| 审计当前页码（状态） | `_auditPage`（`let`） | `_auditPageNo` | 名词化，表明是数值状态 |
| 审计翻页动作（函数） | `_auditPage`（`function`） | `_auditPageGo` | 动词化，表明是动作；参数为 `-1/1` |
| 对外导出 | `Admin._auditPage` | `Admin._auditPageGo` | 同步更新两处内联 `onclick` |

> 命名规则：后台内部状态统一用 `_xxxNo/_xxxIndex`，动作统一用 `_xxxGo/_xxxDo`，避免「同名不同类」再次出现。该规则只约束本次改动，不重构其他文件。

### 2.4.2 全仓引用点清单（已用 `grep -Rno "_auditPage"` 确认仅 `js/admin.js`）

| # | 位置 | 引用形式 | 类型 | 处理 |
|---|---|---|---|---|
| 1 | `js/admin.js:7` | `let _auditPage=1;` | 词法声明 | 改名 `_auditPageNo` |
| 2 | `js/admin.js:53` | `_auditPage=1;`（`bindNav` 的 `a.onclick`） | 事件绑定内赋值 | 改名 `_auditPageNo` |
| 3 | `js/admin.js:156` | `_auditPage=Math.min(_auditPage,pages)` | 赋值 + 读取（同一条语句 2 处） | 改为 `_auditPageNo` + 双向夹紧 |
| 4 | `js/admin.js:157` | `U.paginate(all,_auditPage,size)` | 读取 | 改名 `_auditPageNo` |
| 5 | `js/admin.js:158` | 模板字符串 `${_auditPage} / ${pages}` | 读取（渲染文本） | 改名 `_auditPageNo` |
| 6 | `js/admin.js:162` | `onclick="Admin._auditPage(-1)"` | **内联 onclick 字符串** | 改为 `Admin._auditPageGo(-1)` |
| 7 | `js/admin.js:162` | `onclick="Admin._auditPage(1)"` | **内联 onclick 字符串** | 改为 `Admin._auditPageGo(1)` |
| 8 | `js/admin.js:164` | `function _auditPage(d){ ... }` | 函数声明 | 改名 `_auditPageGo` |
| 9 | `js/admin.js:164` | `_auditPage=Math.max(1,Math.min(pages,_auditPage+d))` | 赋值 + 读取（同一条语句 2 处） | 改为 `_auditPageNo` |
| 10 | `js/admin.js:168` | 导出对象中的 `_auditPage` | 对外属性 | 改为 `_auditPageGo` |

**事件绑定补充**：

- `bindNav()`（`js/admin.js:52-54`）为六个 `.admin-side .a` 绑定 `onclick`，切换菜单时会把页码重置为 1；必须同步改名，否则切换菜单时会对未声明变量赋值（严格模式下抛 `ReferenceError`；非严格模式会创建全局变量，造成状态泄漏）。
- `Admin._auditPageGo` 由模板字符串生成的内联 `onclick` 调用，属于**字符串级引用**，静态搜索容易漏掉；本次必须同时检查 `onclick="Admin.` 全部出现点（`_logout`、`_searchContent`、`_clearContent`、`_trace`、`_delPost`、`_delComment`、`_offGoods`、`_ban`、`_credit`、`_handleReport`、`_auditPage`），确认导出名一致。
- 不存在其他文件引用 `Admin._auditPage`；`js/pages/mine.js:74` 仅跳转 `admin.html`，不调用分页方法。

### 2.4.3 防回归检查

1. 全仓搜索 `_auditPage`，只允许出现 `_auditPageNo` 与 `_auditPageGo`。
2. 全仓搜索 `onclick="Admin.`，逐一核对每个方法都在导出对象中。
3. 打开「操作留痕」视图，连续点击「上一页/下一页」3 次，确认页码在 `1..pages` 内、无控制台错误。
4. 切换任意菜单后再回到「操作留痕」，确认页码重置为 1。

## 2.5 后台启动流程设计

### 2.5.1 启动上下文

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
skinparam componentStyle rectangle

actor "访问者/管理员" as A
node "浏览器" as B
artifact "admin.html" as H
artifact "js/admin.js\n入口与六视图" as AD
artifact "js/session.js\nSess 同步快照" as SE
artifact "js/service.js\nS 业务门面" as SV
artifact "js/store.js\nStore 内存表" as ST
cloud "Supabase\n(可选，仅登录时)" as SB

A --> B : 打开 admin.html
B --> H : 加载 HTML/CSS
H --> AD : 按序加载脚本
AD --> SE : 同步读取 user/token/expiresAt
AD --> ST : 读缓存数据（看板/审计等）
AD --> SV : 调用 S.Auth.login / S.Admin.*
SV --> SB : 仅在配置后发起登录/请求
AD --> B : 登录页 或 后台布局
@enduml
```

**通信与频率**：

| 链路 | 协议 | 频率 | 说明 |
|---|---|---|---|
| 浏览器 → 静态资源 | HTTP(S)/`file://` | 首次加载 + 缓存 | 首屏唯一依赖 |
| `admin.js` → `Sess` | 同进程同步调用 | 启动 1 次 | 无网络 |
| `admin.js` → `Store` | 同进程同步调用 | 每次视图渲染 | 无网络 |
| `bindLogin` → `S.Auth.login` → `API` | HTTPS JSON | 用户点击登录时 1 次 | 未配置时不发请求 |
| `api.js` → Supabase Auth | HTTPS JSON | 登录/刷新 | 失败映射为可读错误 |

### 2.5.2 启动状态机

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
[*] --> 读取会话快照
读取会话快照 --> 无会话 : 无 user / 无 token / 快照损坏 / 旧版键
读取会话快照 --> 会话过期 : Sess.isExpired() 为真
读取会话快照 --> 非管理员 : user 存在但 role!=admin 且 isAdmin!=true
读取会话快照 --> 管理员 : role=admin 或 isAdmin=true 且 token 有效
读取会话快照 --> 启动失败 : 读取/渲染抛出未捕获异常

无会话 --> 登录页 : 无提示或「请登录」
会话过期 --> 登录页 : 清空过期快照 +「登录已过期」
非管理员 --> 登录页 : 保留会话 +「仅管理员可进入」
管理员 --> 后台布局 : 六菜单 + 默认数据看板
登录页 --> 后台布局 : 登录成功且角色为管理员
登录页 --> 登录页 : 失败/非管理员/只读/网络异常
后台布局 --> 登录页 : 退出 / 会话失效
启动失败 --> 登录页 : 刷新或重试
@enduml
```

**状态定义**：

| 状态 | 判定条件 | 渲染结果 | 会话动作 | 网络 |
|---|---|---|---|---|
| `admin` | `Sess.user` 存在、`accessToken` 非空、未过期、`isAdmin || role==='admin'` | 后台布局 + 六菜单 + 看板 | 保留 | 无 |
| `non_admin` | `Sess.user` 存在、`accessToken` 非空、未过期、但非管理员 | 登录页 +「仅管理员可进入」 | **保留**（Q2 A） | 无 |
| `expired` | `Sess.user` 存在、`accessToken` 非空、`Sess.isExpired()` 为真 | 登录页 +「登录已过期，请重新登录」 | 清空过期快照（`Sess.clear()`） | 无 |
| `none` | 无 `user`、无 `accessToken`、快照损坏、或只有旧版 `campushub_session` | 登录页（无提示或「请登录」） | 不清空（旧版键不读取） | 无 |
| `boot_error` | 启动过程抛出异常 | 启动失败错误卡片 | 不主动清空（避免误伤） | 无 |

**判定顺序（必须固定）**：

1. 先判「是否有用户 + 是否有 token」→ 否则 `none`。
2. 再判「是否过期」→ 否则 `expired`（过期优先于角色，避免展示管理入口）。
3. 再判「是否管理员」→ `admin` / `non_admin`。
4. 任一步读取 `Sess` 抛异常（如 `Sess` 未定义）→ `boot_error`，由兜底视图接管。

### 2.5.3 启动活动图

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
start
:页面加载 admin.html;
:session.js 同步恢复 campushub_session_v2;
:admin.js 解析并执行;
if (解析成功?) then (是)
  :window.Admin = IIFE 结果;
  :render() / boot();
  :读取 Sess 快照;
  if (user 与 token 均存在?) then (否)
    :登录页（none）;
  else (是)
    if (未过期?) then (否)
      :Sess.clear();
      :登录页（expired）;
    else (是)
      if (管理员?) then (否)
        :登录页（non_admin，保留会话）;
      else (是)
        :布局 + 六菜单;
        :show('dashboard');
      end
    end
  end
else (否)
  :浏览器记录 SyntaxError;
  :window.Admin 保持 undefined;
  :admin.html 看门狗在 1.5s 后检测;
  :渲染启动失败卡片;
end
stop
@enduml
```

### 2.5.4 启动伪流程（设计级，不落地代码）

1. `boot()` 读取 `#app`；若不存在则直接返回（不抛错）。
2. `try`：
   1. 调用 `adminState()` 得到 `{kind, user}`。
   2. `kind==='admin'` → `app.innerHTML = layout(user); bindNav(); show(cur || 'dashboard')`。
   3. 其他情况 → `app.innerHTML = loginView(state); bindLogin()`。
   4. 若 `!isConfigured()`，在登录卡片或布局内容区追加只读提示。
3. `catch (err)`：`renderBootError(err)`。
4. `renderBootError` 自身再包一层 `try/catch`；最坏情况用 `app.textContent = '后台启动失败，请刷新页面'`，确保 `#app` 非空。

**为什么不在启动时发网络请求**：

- REQ-ADMIN-D03/D10 要求首屏不依赖网络；
- `Sess` 是同步快照，角色/过期信息已在本地；
- 若启动时调用 `/api/users/me` 校验角色，断网/未配置时会阻塞登录页渲染，违背 D03；
- 服务端鉴权仍在登录与后续 API，前端判定只用于展示控制（spec 6.2）。

### 2.5.5 登录成功后的流转

1. `bindLogin` 调用 `S.Auth.login(sid,pwd)`。
2. `r.ok === true` 且 `r.user.isAdmin || r.user.role==='admin'` → `U.toastSuccess('登录成功')` → `render()`。
3. `render()` 重新读取 `Sess.user`，走 `admin` 分支渲染布局。
4. `r.ok === true` 但非管理员 → 登录页 +「当前账号不是管理员，仅管理员可进入」；**不调用 `S.Auth.logout()`**（Q2 A）。
5. `r.ok === false` → 按 2.8 映射文案；保留账号输入，清空密码。

### 2.5.6 退出流程

1. 点击侧栏「退出」→ `Admin._logout()`。
2. `try { await S.Auth.logout(); } catch { /* 网络失败也继续本地登出 */ }`。
3. `S.Auth.logout()` 已包含 `Sess.clear()` 与 `API.invalidate()`。
4. `render()` → `none` → 登录页。
5. 退出失败不得停在布局态；即使网络异常也必须回到登录页。

## 2.6 启动兜底设计

### 2.6.1 两层兜底的必要性

| 层次 | 覆盖场景 | 实现位置 | 能否覆盖解析期错误 |
|---|---|---|---|
| 第一层：运行期 `try/catch` | `admin.js` 解析成功，但 `Sess/Store/S` 缺失、视图渲染抛错、依赖脚本加载失败 | `js/admin.js` 的 `boot()` / `show()` | **不能**（解析失败时本文件不执行） |
| 第二层：解析期看门狗 | `admin.js` 本身语法错误、404、被浏览器插件拦截、依赖脚本解析失败 | `admin.html` 内联脚本（可选） | **能**（独立于 `admin.js` 执行） |

> 因此：若只允许改 `js/admin.js`，D02 只能覆盖「运行期异常」；要完整满足「解析失败也可见」，必须接受 `admin.html` 约 20~30 行内联看门狗。该改动不改变 `admin.html` 的 DOM 结构与脚本顺序。

### 2.6.2 第一层：`admin.js` 运行期兜底

**触发点**：

1. `boot()` 整体 `try/catch`；
2. `show(p)` 单视图 `try/catch`；
3. `_logout()` 的 `try/catch`；
4. `bindLogin()` 的 `try/catch/finally`。

**错误卡片结构（复用现有类）**：

| 元素 | 内容 | 类/样式 |
|---|---|---|
| 容器 | 居中卡片 | `.admin-login` + `.card.card-pad`，`max-width:480px` |
| 标题 | 「后台启动失败」 | `h2` |
| 摘要 | `Error.name: Error.message` | `.muted` |
| 定位 | `err.stack` 首个文件:行（若有） | `.muted`，`font-size:12px` |
| 操作 | 「刷新页面」按钮 + 「返回前台」链接 | `.btn.btn-sm.btn-line` + `a[href="index.html"]` |

**安全要求**：

- 错误摘要必须通过 `textContent` 写入，不得拼进 `innerHTML`；避免错误消息中的 `<`、`>` 被解释为标签。
- 不展示 token、密码、完整本地存储内容。
- 同时 `console.error('[AdminBoot]', err)`，保留文件名/行号供 D09 排查。

**保证 `window.Admin` 可用（D18）**：

- `window.Admin` 的赋值在 IIFE 返回时完成；`boot()` 必须在 IIFE 内部调用并由内部 `try/catch` 兜住，不能把可能抛错的逻辑放在 `window.Admin = ...` 之前。
- 导出对象至少保留：`render`、`_logout`、`_searchContent`、`_clearContent`、`_trace`、`_delPost`、`_delComment`、`_offGoods`、`_ban`、`_credit`、`_handleReport`、`_auditPageGo`。
- 任何单个视图为空/抛错，只影响 `#ad_main`，不影响 `window.Admin` 与侧栏。

### 2.6.3 第二层：`admin.html` 解析期看门狗（可选，建议实施）

**位置**：

- **初始化段**：放在 `<div id="app"></div>` 之后、`js/utils.js` 之前；
- **检查段**：放在 `js/admin.js` 之后、`</body>` 之前。

**职责**：

| 阶段 | 行为 |
|---|---|
| 初始化 | 建立 `window.__ADMIN_BOOT__ = { errors: [] }`；注册 `window.addEventListener('error', handler, true)` 与 `unhandledrejection`；记录 `message/filename/lineno/colno` 或资源加载失败的 `src` |
| 检查 | `setTimeout(..., 1500)`：若 `typeof window.Admin !== 'object'` **且** `#app` 的 `innerHTML.trim()===''`，渲染错误卡片；否则什么都不做 |
| 渲染 | 用 DOM API 创建卡片（`textContent` 写错误摘要），按钮「刷新」绑定 `location.reload()`，链接「返回前台」指向 `index.html` |
| 记录 | `console.error('[AdminBoot] 启动脚本未完成', 记录的错误列表)` |

**约束**：

1. 看门狗自身必须包 `try/catch`，不得因看门狗报错再次造成白屏。
2. 不得依赖 `U/S/Store/Admin`，只用原生 DOM API。
3. 检测窗口 1500ms，早于 D01 的 3 秒要求；若页面在 1500ms 后才完成（极慢设备），看门狗先显示错误卡片，`admin.js` 完成后可调用 `Admin.render()` 覆盖；为避免误报，检查前再确认 `#app` 为空。
4. 若未来引入 CSP 禁止内联脚本，应把看门狗迁到独立 `js/admin-boot-guard.js` 并按顺序加载；本次不新增文件。
5. 看门狗不改变 `admin.html` 的可见结构；错误卡片仅在异常时出现。

**无看门狗时的降级说明**：

- 若用户只接受改 `js/admin.js`，则 D02 的「脚本解析失败/加载失败」场景无法自动展示错误卡片；验收时需明确记录该限制，并至少保证运行期异常、依赖缺失、视图异常可见。

### 2.6.4 错误卡片与白屏的判定关系

| 场景 | `#app` | 用户看到 | 控制台 |
|---|---|---|---|
| 正常 `none` | 非空（登录页） | 登录卡片 | 仅 `config.js` 的未配置告警（如有） |
| 正常 `admin` | 非空（布局） | 六菜单 + 看板 | 无异常 |
| 运行期异常 | 非空（错误卡片） | 「后台启动失败」+ 刷新/返回 | `[AdminBoot]` + 堆栈 |
| 解析期异常 + 看门狗 | 非空（错误卡片） | 同上 | 浏览器原生 `SyntaxError` + `[AdminBoot]` 记录 |
| 解析期异常 + 无看门狗 | 空 | 白屏 | `SyntaxError`（唯一线索） |

## 2.7 会话恢复、角色判定与降级路径

### 2.7.1 会话输入与判定表

| 输入组合 | 判定 | 渲染 | 会话动作 | 提示 |
|---|---|---|---|---|
| 无 `campushub_session_v2` | `none` | 登录页 | 不清空 | 无 |
| `campushub_session_v2` 为非法 JSON | `none` | 登录页 | 不清空（`Sess` 已按 null 处理） | 无 |
| 仅有旧版 `campushub_session` | `none` | 登录页 | 不迁移、不清空 | 无（R-06 预期） |
| `user` 缺失或 `null` | `none` | 登录页 | 不清空 | 无 |
| `accessToken` 为空 | `none` | 登录页 | 不清空 | 可提示「登录状态不完整」 |
| `expiresAt` 早于当前时间 | `expired` | 登录页 | `Sess.clear()` | 「登录已过期，请重新登录」 |
| `role='user'` 且 `isAdmin` 非真 | `non_admin` | 登录页 | **保留** | 「当前账号不是管理员，仅管理员可进入」 |
| `role='admin'` 或 `isAdmin=true`，未过期，有 token | `admin` | 后台布局 | 保留 | 无 |
| `role` 缺失但 `isAdmin=true` | `admin` | 后台布局 | 保留 | 无（按「任一为真」） |
| `role='admin'` 且 `isAdmin=false` | `admin` | 后台布局 | 保留 | 无（按「任一为真」） |
| 读取 `Sess` 抛异常 | `boot_error` | 错误卡片 | 不主动清空 | 「后台启动失败」 |

### 2.7.2 非管理员会话处理（Q2 A）

- **启动时**：识别为 `non_admin`，显示登录页与提示，**不加载**任何管理数据（`S.Admin.stats()`、`Store.all('auditLogs')` 等均不调用）。
- **登录时**：普通用户凭证登录成功但角色非管理员 → 提示并停留登录页；**不调用 `S.Auth.logout()`**，避免把同浏览器前台登录态清除。
- **安全边界**：前端判定只用于展示控制；真正的管理数据权限由服务端 P6 的 JWT + RLS 保证。本缺陷不改变该边界。
- **可选增强（不在本次范围）**：在提示旁提供「退出当前账号」链接，由用户主动清除会话；本次不新增该交互。

### 2.7.3 过期管理员会话处理（Q3 A）

- **启动时**：`Sess.isExpired()` 为真 → 视为未登录，`Sess.clear()` 清空过期快照，显示登录页 + 过期提示。
- **不自动刷新**：`api.js` 的 401 单飞刷新只在请求发生时触发；后台首屏不请求，故不做启动期刷新，避免引入网络等待。
- **后续**：登录成功后 `Sess.set()` 写入新过期时间；若后续 API 返回 401，`api.js` 刷新失败会清会话，后台需在操作失败时回到登录页（P6 接入时处理；本次只保证启动期不展示布局）。

### 2.7.4 未配置 Supabase（D15 / Q4 A）

- **判定**：`window.CAMPUSHUB_CONFIG` 不存在，或 `supabaseUrl` / `apiBase` 为空。
- **登录页**：在卡片内显示一行只读提示，例如「服务未配置，当前为只读模式；请在 js/config.js 填写 Supabase 项目地址」。
- **管理员布局**：在 `#ad_main` 顶部追加一行轻量提示（`.muted` 文本或 `.tag`），不改变侧栏与表格结构。
- **控制台**：`config.js` 已在加载时输出一条 `console.warn`；`admin.js` 不再重复告警，避免 D15 的「仅一条告警」被破坏。
- **点击登录**：不发起网络请求，直接提示只读原因（见 2.8）。

## 2.8 登录错误提示改进

### 2.8.1 错误分类优先级

| 优先级 | 判定条件 | 用户文案 | 是否发请求 | 是否清会话 |
|---|---|---|---|---|
| 1 | 账号或密码为空 | 「请输入管理员账号」/「请输入密码」并聚焦空字段 | 否 | 否 |
| 2 | 未配置（`supabaseUrl`/`apiBase` 为空） | 「服务未配置，当前为只读模式；请在 js/config.js 填写 Supabase 项目地址」 | **否** | 否 |
| 3 | `r.code === 'DEGRADED'` | 同上（只读模式） | 是（理论上不会走到） | 否 |
| 4 | `r.code === 'NETWORK_ERROR'` 或请求超时 | 「网络异常，请检查网络连接后重试」 | 是 | 否 |
| 5 | `r.code === 'ACCOUNT_LOCKED'` | 优先用 `r.msg`（含「剩余约 N 分钟」）；无则「账号已临时锁定，请稍后再试」 | 是 | 否 |
| 6 | `r.code === 'ACCOUNT_BANNED'` | 「账号已被禁言，无法登录」 | 是 | 否 |
| 7 | `r.code === 'INVALID_CREDENTIALS'` | 「账号或密码错误」（不区分账号是否存在） | 是 | 否 |
| 8 | `r.code === 'UNAUTHORIZED'` / `'TOKEN_EXPIRED'` | 「登录状态已失效，请重试」 | 是 | 否 |
| 9 | `r.code === 'HTTP_404'` / `HTTP_5xx` / `NOT_IMPLEMENTED` | 「后台服务暂不可用，请稍后重试或联系管理员」 | 是 | 否 |
| 10 | 其他 `r.code` 或异常 | `r.msg` 或「登录失败，请稍后重试」 | 是 | 否 |

### 2.8.2 与非管理员登录的组合

| 登录结果 | 处理 |
|---|---|
| `r.ok === true` 且管理员 | 写会话 → `render()` → 布局 |
| `r.ok === true` 且非管理员 | 提示「当前账号不是管理员，仅管理员可进入」；清空密码；保留账号；**不登出** |
| `r.ok === false` | 按 2.8.1 映射；清空密码；保留账号；**不登出** |
| `S.Auth.login` 抛出异常（非返回 `{ok:false}`） | 捕获后按「网络异常」或「登录失败」处理；`finally` 关闭 loading 并恢复按钮 |

### 2.8.3 交互与安全约束

- **不泄露账号存在性**：`INVALID_CREDENTIALS` 统一文案；不根据后端 message 区分「账号不存在/密码错误」。
- **不回显密码**：失败后清空密码框；日志、Toast、DOM 均不得包含密码。
- **账号保留**：失败后保留已输入账号，便于修正密码。
- **无默认口令**：登录页不预填任何值，不展示「默认 admin/admin123」类文案；保留「管理员账号由初始化脚本创建」的中性说明或直接移除（D06）。
- **加载态**：请求期间显示 `U.loading('登录中…')`，按钮加 `btn-disable`；`finally` 必须关闭 loading、移除禁用态，禁止连续点击产生重复请求（D20）。
- **Enter 提交**：保留密码框 `keydown` 触发登录按钮；空值校验同样生效。

## 2.9 视图级容错与空数据加固（D18）

### 2.9.1 `show()` 容错

| 现状 | 风险 | 修复 |
|---|---|---|
| `m.innerHTML = viewX()` 无保护 | 任一视图因数据缺失/字段异常抛错 → 向上冒泡 → `boot()` 回落为整页错误卡片，侧栏消失 | 每个视图调用包 `try/catch`；失败时 `m.innerHTML = viewError(p, err)`，侧栏与菜单保留；`console.error('[AdminView:'+p+']', err)` |

**`viewError` 结构**：白卡 + 「当前视图加载失败」+ 错误摘要（`textContent`）+「重试」按钮（`onclick="Admin.render()"`）。`cur` 不变，重试时仍渲染当前菜单。

### 2.9.2 空数据加固点

| 位置 | 风险 | 加固 |
|---|---|---|
| `js/admin.js:80-81` | `s.commissions` / `s.goods` 为 0 时 `0/0=NaN`，宽度 `NaN%` | 分母 `Math.max(1, value)`；空分布对象用 `Object.entries(x||{})` |
| `js/admin.js:83` | `s.hotTags` 可能为空 | `(s.hotTags||[])`，空态显示「暂无」 |
| `js/admin.js:90` | `u.name.includes` 等字段缺失抛错 | 统一 `String(u.name||'')`、`String(u.sid||'')`、`String(u.class||'')` |
| `js/admin.js:117-120` | `Store.all('users')` 走别名到 `profiles`，空数组合法 | 保留；`filter(u=>!u.isAdmin)` 对空数组安全 |
| `js/admin.js:156-158` | `pages=0` 时页码变 0，显示 `0/0` | 页码夹紧到 `1..max(1,pages)` |
| `js/admin.js:65` | `S.Admin.stats()` 内部字段缺失 | 在视图侧对 `s.*` 做默认值兜底；P6 接入后再改为接口返回契约 |

> 这些加固不改变业务口径，只保证「空数据也能渲染」；P6 服务端接入时以接口返回为准。

## 2.10 内部接口契约（Admin 模块）

> 项目为无构建 JavaScript，类型以 JSDoc 注释表达，不引入 TypeScript；对外仅暴露 `window.Admin`。

### 2.10.1 启动与状态

| 接口 | 签名（JSDoc 语义） | 说明 |
|---|---|---|
| `adminState` | `() => AdminBootState` | 同步读取 `Sess`，返回 `{kind:'admin'\|'non_admin'\|'expired'\|'none', user?: User}`；不抛异常（内部兜底为 `none`） |
| `isConfigured` | `() => boolean` | `CAMPUSHUB_CONFIG` 存在且 `supabaseUrl`/`apiBase` 非空 |
| `render` / `boot` | `() => void` | 幂等；重读 `Sess`；渲染登录页或布局；异常 → `renderBootError` |
| `renderBootError` | `(err: Error) => void` | 只依赖 DOM API；保证 `#app` 非空；`textContent` 写摘要 |

### 2.10.2 登录

| 接口 | 签名 | 说明 |
|---|---|---|
| `loginView` | `(state: AdminBootState) => string` | 生成登录页 HTML；含 `#ad_sid`、`#ad_pwd`、`#ad_login`、`#ad_msg`、返回前台链接；无预填 |
| `bindLogin` | `() => void` | 绑定点击与 Enter；空值校验、防重、错误映射、成功后 `render()` |
| `loginErrorText` | `(r: LoginResult) => string` | 按 2.8.1 返回文案；不泄露账号存在性 |
| `setLoginMsg` | `(text: string, kind?: 'error'\|'info') => void` | 写入 `#ad_msg`；使用 `textContent` |

### 2.10.3 布局与视图

| 接口 | 签名 | 说明 |
|---|---|---|
| `layout` | `(u: User) => string` | 保留六菜单与 `.admin-main#ad_main`；未配置时追加只读提示 |
| `bindNav` | `() => void` | 六菜单点击；重置 `_auditPageNo=1`；更新 `active`；`show(cur)` |
| `show` | `(p: ViewKey) => void` | `ViewKey='dashboard'\|'content'\|'user'\|'order'\|'report'\|'audit'`；单视图 `try/catch` |
| `viewError` | `(p: ViewKey, err: Error) => string` | 内容区错误卡片；不破坏布局 |

### 2.10.4 导出对象

| 导出名 | 签名 | 变化 |
|---|---|---|
| `render` | `() => void` | 保留；内部改为状态机 |
| `_logout` | `() => Promise<void>` | 保留；增加异常兜底 |
| `_searchContent` | `(v: string) => void` | 保留 |
| `_clearContent` | `() => void` | 保留 |
| `_trace` | `(type: string, id: string) => void` | 保留 |
| `_delPost` / `_delComment` / `_offGoods` | `(id: string) => void` | 保留 |
| `_ban` | `(id: string, ban: boolean) => void` | 保留 |
| `_credit` | `(id: string, v: number) => void` | 保留 |
| `_handleReport` | `(id: string, type: string, targetId: string) => void` | 保留 |
| `_auditPage` | — | **删除**（改为 `_auditPageGo`） |
| `_auditPageGo` | `(delta: -1\|1) => void` | **新增**；夹紧页码后 `show('audit')` |

---

# 三、数据与状态模型

## 3.1 会话快照（沿用 `Sess`，不新增存储）

| 字段 | 类型 | 后台使用方式 |
|---|---|---|
| `user` | `object \| null` | 判定是否登录；`user.id/name/role/isAdmin` |
| `user.role` | `'admin' \| 'user'` | 与 `isAdmin` 任一为真即管理员 |
| `user.isAdmin` | `boolean?` | 同上 |
| `accessToken` | `string \| null` | 为空视为未登录 |
| `refreshToken` | `string \| null` | 本次启动不使用；登录后由 `Sess.set` 写入 |
| `expiresAt` | `number`（毫秒） | 早于 `Date.now()` 视为过期 |
| `mode` | `'online' \| 'degraded'` | 仅影响提示，不影响能否渲染 |

**存储键**：`campushub_session_v2`（`js/session.js:3`）；旧版 `campushub_session` 只读不迁移（`js/session.js:4`）。

## 3.2 启动状态对象

| 字段 | 类型 | 说明 |
|---|---|---|
| `kind` | `'admin' \| 'non_admin' \| 'expired' \| 'none'` | 四态；异常由 `boot_error` 视图体现，不进入该对象 |
| `user` | `User?` | `kind!=='none'` 时存在 |
| `reason` | `string?` | `expired` / `incomplete` 等提示原因 |

## 3.3 登录结果对象（来自 `S.Auth.login`）

| 字段 | 类型 | 说明 |
|---|---|---|
| `ok` | `boolean` | 是否成功 |
| `code` | `string?` | `INVALID_CREDENTIALS` / `ACCOUNT_LOCKED` / `DEGRADED` / `NETWORK_ERROR` 等 |
| `msg` | `string?` | `service.js` 已本地化的提示；锁定场景可能含剩余分钟 |
| `user` | `User?` | 成功时返回；含 `role/isAdmin` |

## 3.4 视图键与错误对象

| 类型 | 取值 | 说明 |
|---|---|---|
| `ViewKey` | `dashboard/content/user/order/report/audit` | 与侧栏 `data-p` 一致 |
| `ViewError` | `{view: ViewKey, message: string, stack?: string}` | 仅用于内容区错误卡片与 `console.error` |

## 3.5 状态流转（概念类图）

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
class AdminBoot {
  +render(): void
  -adminState(): AdminBootState
  -isConfigured(): boolean
  -renderBootError(err): void
}
class AdminBootState {
  +kind: admin|non_admin|expired|none
  +user: User?
  +reason: string?
}
class LoginResult {
  +ok: boolean
  +code: string?
  +msg: string?
  +user: User?
}
class AdminView {
  +key: ViewKey
  +render(): string
  +error(message): string
}
AdminBoot --> AdminBootState : 读取 Sess
AdminBoot --> LoginResult : 消费 S.Auth.login
AdminBoot --> AdminView : show(key)
@enduml
```

> 说明：这是设计级概念模型，不是 TypeScript 类；实现仍为普通函数与对象字面量。

---

# 四、回归范围与验证方案（无 Node 环境可执行）

## 4.1 验证原则

1. **先判「是否白屏」**：`#app.innerHTML.length > 0` 是所有用例的第一判据。
2. **再判「是否正确的视图」**：`.admin-login` 与 `.admin-layout` 二选一，不得同时出现。
3. **最后判「是否有异常」**：Console 过滤 `error`，除预期的 `config.js` 未配置告警外不得有红色错误。
4. **每个用例记录证据**：控制台输出、DOM 长度、截图或录屏，填入 4.6 表。

## 4.2 静态检查（无 Node）

| 编号 | 检查 | 操作 | 通过判据 |
|---|---|---|---|
| S-01 | 脚本可解析 | 打开 `admin.html`，F12 Console | 无 `SyntaxError`；`typeof window.Admin === 'object'` |
| S-02 | 命名冲突已消除 | VS Code 全仓搜索 `_auditPage` | 仅出现 `_auditPageNo` / `_auditPageGo`；无单独 `_auditPage` |
| S-03 | 内联调用与导出一致 | 搜索 `onclick="Admin.` | 每个方法名都在导出对象中；`_auditPageGo` 存在 |
| S-04 | 入口对象可用 | Console 执行 `typeof window.Admin` | `'object'` |
| S-05 | 可选：Node 语法检查 | 若环境有 Node：`node --check js/admin.js` | 退出码 0、无输出 |
| S-06 | 可选：无头复核 | Edge `--headless=new --dump-dom` 打开 `admin.html` | `<div id="app">` 内非空 |
| S-07 | 无默认口令 | 搜索 `admin123` | 全仓无结果（`scripts/` 说明文档除外需人工确认） |

**无头命令（可选）**：

```text
"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" ^
  --headless=new --disable-gpu --no-first-run ^
  --disable-web-security --allow-file-access-from-files ^
  --virtual-time-budget=5000 --dump-dom ^
  "file:///C:/Users/86130/%E6%A0%A1%E5%9B%AD%E5%B8%AE/admin.html"
```

> `file://` 下若只看 `window.onerror` 得到 `Script error.`，按 1.3 改用 `python -m http.server 8080` 复测；不要据此判定「无错误」。

## 4.3 会话场景矩阵（R-01~R-08）

> 以下命令在 `admin.html` 的 Console 执行；执行后 `location.reload()`。管理员/普通用户会话使用假 token 即可，因为后台首屏只读本地 `Store`，不发请求。

| 编号 | 场景 | 准备命令（Console） | 期望 |
|---|---|---|---|
| R-01 | 未登录、未配置 | `localStorage.removeItem('campushub_session_v2'); localStorage.removeItem('campushub_session'); location.reload();` | 登录页；只读提示；无网络请求 |
| R-02 | 未登录、HTTP 打开 | 用 `python -m http.server 8080` 访问 `http://127.0.0.1:8080/admin.html` | 同 R-01；与 `file://` 渲染一致 |
| R-03 | 未登录、已配置 | 临时在 `config.js` 填写 Supabase URL/anon key（或控制台设置 `CAMPUSHUB_CONFIG.supabaseUrl` 后刷新） | 登录页；无只读提示 |
| R-04 | 管理员会话 | `localStorage.setItem('campushub_session_v2', JSON.stringify({user:{id:'u1',name:'管理员',role:'admin',isAdmin:true},accessToken:'fake-token',refreshToken:'fake-refresh',expiresAt:Date.now()+3600000,mode:'online'})); location.reload();` | 后台布局；六菜单；看板非空；无登录卡片 |
| R-05 | 普通用户会话 | 同上，`role:'user', isAdmin:false` | 登录页 +「仅管理员可进入」；无布局；会话仍在 |
| R-06 | 仅旧版会话键 | `localStorage.removeItem('campushub_session_v2'); localStorage.setItem('campushub_session','u1'); location.reload();` | 登录页（旧键不迁移） |
| R-07 | 损坏 JSON | `localStorage.setItem('campushub_session_v2','{bad json'); location.reload();` | 登录页；无未捕获异常 |
| R-08 | 过期管理员 | 管理员会话但 `expiresAt: Date.now()-1000` | 登录页 +「登录已过期」；`campushub_session_v2` 被清除 |

## 4.4 核心判据命令

在每个场景下执行以下命令，结果填入 4.6：

| 判据 | Console 命令 | 期望 |
|---|---|---|
| 入口对象 | `typeof window.Admin` | `'object'` |
| 容器非空 | `document.getElementById('app').innerHTML.length` | `> 0` |
| 登录页 | `document.querySelectorAll('.admin-login').length` | `1`（登录态）或 `0`（布局态） |
| 后台布局 | `document.querySelectorAll('.admin-layout').length` | `1`（管理员）或 `0` |
| 六菜单 | `document.querySelectorAll('.admin-side .a').length` | `6` |
| 内容区非空 | `document.getElementById('ad_main') && document.getElementById('ad_main').innerHTML.length` | `> 0` |
| 无横向滚动 | `document.documentElement.scrollWidth <= document.documentElement.clientWidth` | `true` |
| 提示文案 | `document.getElementById('ad_msg') && document.getElementById('ad_msg').textContent` | 含对应原因关键词 |

## 4.5 功能与提示验证

### 4.5.1 六视图切换（管理员会话）

| 步骤 | 操作 | 期望 |
|---|---|---|
| 1 | 依次点击「数据看板/内容审计/用户管理/订单管理/举报处理/操作留痕」 | 每次 `#ad_main` 非空；`active` 跟随；Console 无红色错误 |
| 2 | 在「内容审计」输入关键字回车、点「检索」、点「清除」 | 视图刷新；无异常 |
| 3 | 在「用户管理」点「信用」「禁言/启用」 | 弹窗正常；操作后视图刷新 |
| 4 | 在「举报处理」点「处理」 | 弹窗正常；操作后状态更新 |
| 5 | 在「操作留痕」连续点「下一页」3 次、再点「上一页」3 次 | 页码不越界；显示 `N / pages`；无异常 |
| 6 | 切换到其他菜单再回到「操作留痕」 | 页码重置为 1 |

### 4.5.2 登录错误提示（D16/D21）

| 场景 | 操作 | 期望文案 | 网络 |
|---|---|---|---|
| 未配置点击登录 | 未填 `config.js`，输入任意账号/密码，点登录 | 含「未配置/只读」；**不得**是「账号或密码错误」 | Network 无 `auth-login` 请求 |
| 网络不可用 | 配置 `functionsBase` 指向不可达地址（如 `http://127.0.0.1:9`），点登录 | 「网络异常，请检查网络连接后重试」 | 有请求且失败 |
| 账号密码错误 | 后端可用，输入错误密码 | 「账号或密码错误」 | 有请求，返回 401 |
| 账号锁定 | 后端连续失败 5 次后登录 | 含「锁定」「剩余约 N 分钟」 | 返回 429 |
| 账号禁言 | 被禁言账号登录 | 「账号已被禁言，无法登录」 | 返回 403 |
| 普通用户凭证 | 普通用户账号登录 | 「当前账号不是管理员，仅管理员可进入」；停留登录页 | 返回 200 + 非管理员 |
| 空字段 | 不填账号/密码点登录 | 「请输入管理员账号/密码」；焦点落在空字段 | 无请求 |

### 4.5.3 启动兜底（D02）

| 场景 | 操作 | 期望 |
|---|---|---|
| 解析期失败 | DevTools → Network → 右键 `js/admin.js` → Block request URL → 刷新 | 3 秒内出现错误卡片；`#app` 非空；卡片含「刷新」「返回前台」；Console 有 `[AdminBoot]` 与阻塞记录 |
| 依赖脚本失败 | Block `js/service.js` → 刷新 | `Admin` 存在但 `boot()` 捕获异常 → 错误卡片（或 `S` 缺失时回落）；非白屏 |
| 运行期视图异常 | Console：`S.Admin.stats = function(){ throw new Error('boom') }; Admin.render();` | 布局保留；`#ad_main` 显示「当前视图加载失败」；Console 有 `[AdminView:dashboard]` |
| 正常恢复 | 取消 Block → 硬刷新 | 登录页/布局正常；错误卡片消失 |

### 4.5.4 375×667 视口（D04）

1. DevTools 设备工具栏选择 375×667（或 Responsive 375 宽）。
2. 分别检查：登录页、看板、内容审计、用户管理、订单管理、举报处理、操作留痕。
3. 判据：`document.documentElement.scrollWidth <= document.documentElement.clientWidth` 为 `true`。
4. 宽表格只允许在 `.admin-main` 或表格容器内部横向滚动，不得撑破页面。
5. 侧栏在窄屏折叠为横向菜单（`css/pages.css:144-151` 已实现），确认未被本次改动破坏。

## 4.6 回归范围

| 编号 | 回归项 | 操作 | 判据 |
|---|---|---|---|
| G-01 | 前台首页 | 打开 `index.html` | 降级横幅（未配置时）+ 导航栏 + 底部 TabBar；无白屏 |
| G-02 | 前台登录 | 错误密码 → 提示；正确密码 → 进入论坛；刷新仍登录 | 与修复前一致；无新增 Console 错误 |
| G-03 | 前台五页 | 论坛/委托/闲置/我的/详情路由切换 | 页面正常；hash 路由不变 |
| G-04 | 游客只读 | 未登录浏览列表；点击写操作 | 拦截并提示登录；不白屏 |
| G-05 | 多标签会话 | A 标签登出 → B 标签回登录页；A 登录 → B 刷新为登录态 | 与修复前一致 |
| G-06 | 只读降级 | 未配置 Supabase | 前台横幅提示；列表缓存/空态；不白屏 |
| G-07 | 后台六视图 | 管理员会话逐个切换 | 内容区非空；375px 不溢出；无异常 |
| G-08 | 回退预案 | 按 5.3 回退 | 后台回到修复前状态；前台不受影响 |

## 4.7 AC 对照矩阵

| AC | 场景 | 判据命令/证据 | 对应设计 |
|---|---|---|---|
| AC-01 | 未登录 | `#app` 非空；`.admin-login` 存在；无 `.admin-layout` | FIX-10/11 |
| AC-02 | 管理员会话 | `.admin-layout` 存在；`.admin-side .a` 数量 6；`#ad_main` 非空；`.admin-login` 不存在 | FIX-10 |
| AC-03 | 普通用户 | `.admin-login` 存在；`#ad_msg` 含「仅管理员」；无布局 | FIX-10/11 |
| AC-04 | 损坏/过期 | 登录页可见；Console 无未捕获异常；过期快照被清除 | FIX-10/2.7 |
| AC-05 | 无配置 | 登录页可见；提示含「只读/未配置」；无 `SyntaxError/TypeError` | FIX-11/2.7.4 |
| AC-06 | 启动异常兜底 | 3 秒内错误卡片；含刷新/返回；Console 含文件名/行号 | 2.6 |
| AC-07 | 登录失败提示 | 无配置 → 只读文案；配置可用+错误密码 → 账号或密码错误 | FIX-12/13/2.8 |
| AC-08 | 无默认密码 | 输入框 `value` 为空；无默认口令文案；`admin123` 无结果 | FIX-11 |
| AC-09 | 375px | 登录页/看板/用户/订单 → `scrollWidth <= clientWidth` | 4.5.4 |
| AC-10 | 视觉规范 | 白卡 16px、胶囊按钮、`#7b61ff` 不变；无大面积紫色按钮 | 零 CSS 改动 |
| AC-11 | 启动对象可用 | `typeof window.Admin === 'object'`；空数据看板不抛异常 | FIX-09/2.9 |
| AC-12 | 前台回归 | `index.html` 降级横幅/导航/TabBar；登录/五页/游客/多标签正常 | 4.6 |

## 4.8 证据记录表（实施时填写）

| 场景 | `Admin` 类型 | `#app` 长度 | 视图类 | Console 错误 | 结论 |
|---|---|---|---|---|---|
| R-01 未登录 |  |  |  |  |  |
| R-04 管理员 |  |  |  |  |  |
| R-05 普通用户 |  |  |  |  |  |
| R-07 损坏 JSON |  |  |  |  |  |
| R-08 过期 |  |  |  |  |  |
| 375px 登录页 |  |  |  |  |  |
| 375px 用户管理 |  |  |  |  |  |
| 375px 订单管理 |  |  |  |  |  |
| 解析期 Block 测试 |  |  |  |  |  |
| 前台 `index.html` |  |  |  |  |  |

---

# 五、风险与回滚

## 5.1 风险清单

| 编号 | 风险 | 触发信号 | 影响 | 缓解措施 |
|---|---|---|---|---|
| R-01 | 重命名漏改引用 | 切换到「操作留痕」或点分页报 `ReferenceError`；分页数字不更新 | 审计视图局部不可用 | 按 2.4.2 十处清单逐一核对；全仓搜索 `_auditPage`；实测分页 3 次 |
| R-02 | 看门狗误报 | 页面已正常渲染但仍出现错误卡片 | 用户困惑 | 仅当 `typeof window.Admin !== 'object'` **且** `#app` 为空时才渲染；1500ms 后再确认一次；正常渲染后不覆盖 |
| R-03 | 错误卡片 XSS | 错误消息含 `<script>` 等 | 安全风险 | 错误摘要用 `textContent`；禁止 `innerHTML` 拼接错误原文 |
| R-04 | 登录提示泄露账号存在性 | 不同账号错误提示不同 | 账号枚举风险 | `INVALID_CREDENTIALS` 统一「账号或密码错误」；不展示后端原始 message |
| R-05 | 非管理员会话保留（Q2 A） | 普通用户打开后台仍显示登录页，前台仍登录 | 预期行为；可能被误认为「未退出」 | 文案明确「当前账号不是管理员」；不在本次新增退出按钮 |
| R-06 | 过期会话清除影响前台 | 同浏览器前台标签下一次操作可能需重新登录 | 用户体验 | 仅清除已过期快照；提示「登录已过期」；符合 D14 |
| R-07 | `admin.html` 内联看门狗与未来 CSP 冲突 | 控制台报 CSP 阻止内联脚本 | 兜底失效 | 当前无 CSP；未来迁移到独立 `js/admin-boot-guard.js` |
| R-08 | 旧 `admin.js` 缓存 | 修复后仍白屏/旧行为 | 误判修复失败 | 硬刷新 `Ctrl+Shift+R`；DevTools 关闭缓存；必要时在 `admin.html` 给 `admin.js` 加版本查询串（本次不做） |
| R-09 | 视图空数据仍抛错 | 某视图出现「当前视图加载失败」 | 局部功能不可用 | 按 2.9.2 加固；P6 接入后以接口契约为准 |
| R-10 | 登录请求长时间挂起 | 一直显示「登录中…」 | 用户无法重试 | `api.js` 已有 15s 超时 + 2 次重试；`finally` 必关 loading、恢复按钮 |
| R-11 | 假管理员会话被用于验收 | 本地 `Store` 无数据，看板显示 0 | 误判「数据缺失」 | 验收只判「布局/菜单/内容区非空/无异常」，不要求真实数据 |
| R-12 | 修改 `admin.html` 被误认为改结构 | 评审质疑 | 返工 | 看门狗仅追加 `<script>` 块，不改 `#app`、不改现有脚本顺序与 DOM |

## 5.2 回滚策略

### 5.2.1 回滚粒度

| 改动层 | 回滚方式 | 影响 |
|---|---|---|
| 仅命名修复（FIX-01~08） | `git checkout -- js/admin.js` 或反向重命名 | 后台回到白屏；前台无影响 |
| 命名 + 启动/登录改造（FIX-01~17） | `git revert <本次提交>` 或 `git checkout -- js/admin.js` | 后台回到修复前；前台无影响 |
| 仅看门狗（FIX-18/19） | 删除 `admin.html` 中两段内联脚本 | 运行期兜底仍保留；解析期兜底失效 |
| 全部改动 | `git revert <本次提交>` + 重新发布 Pages | 前后台均回到修复前；无数据/后端变更 |

### 5.2.2 回滚步骤（无 Node 环境）

1. `git status` 确认仅 `js/admin.js`、`admin.html` 被修改。
2. `git diff -- js/admin.js admin.html` 复核改动范围。
3. 执行 `git checkout -- js/admin.js admin.html`（或 `git revert <commit>`）。
4. 浏览器硬刷新 `admin.html`，确认回到修复前状态（白屏 + 控制台 `SyntaxError`）。
5. 打开 `index.html`，确认前台仍正常（回滚不影响前台）。
6. 若已发布 GitHub Pages，推送回滚提交，等待 Pages 重新发布（约 1~3 分钟）。

### 5.2.3 回滚后验证

| 检查 | 期望 |
|---|---|
| `admin.html` | 回到修复前现象（白屏、`Admin=undefined`、`SyntaxError`） |
| `index.html` | 降级横幅 + 导航栏 + TabBar 正常 |
| `localStorage` | 未被回滚动作修改；会话/缓存保留 |
| 后端 | 无变更；无需数据库/接口回滚 |

## 5.3 风险结论

- **改动面极小**：1 个必改文件 + 1 个可选文件，不涉及数据、接口、样式、依赖。
- **回滚成本极低**：单文件 `git checkout`/`revert` 即可，5 分钟内完成；前台不受影响。
- **最大残余风险**：解析期错误在没有 `admin.html` 看门狗时仍会白屏；因此建议把 FIX-18/19 纳入本次实施，而不是留到后续。
- **不引入 P6**：六视图仍走本地数据，服务端接入的 403/分页/审计不可篡改等风险不在本次范围。

---

# 六、实施顺序与交付判据

## 6.1 建议实施顺序

| 步骤 | 动作 | 产出 | 验证 |
|---|---|---|---|
| 1 | 备份/建分支：`git status` 确认干净；必要时 `git switch -c fix/admin-blank-screen` | 可回滚基线 | `git log -1` 记录基线 |
| 2 | 执行 FIX-01~08（命名与十处引用） | `admin.js` 可解析 | Console 无 `SyntaxError`；`Admin=object` |
| 3 | 执行 FIX-09~14（启动状态机、登录、视图容错） | 登录页/布局/错误提示 | R-01/R-04/R-05/R-08 |
| 4 | 执行 FIX-15~17（空数据与退出兜底） | 空数据可渲染 | 看板 0 数据、审计空列表 |
| 5 | 可选执行 FIX-18/19（`admin.html` 看门狗） | 解析期兜底 | Block `admin.js` → 3s 错误卡片 |
| 6 | 执行 4.5.4 与 4.6 回归 | 视口与前台证据 | 375px 无滚动；前台正常 |
| 7 | 记录 4.8 证据表 | 验收证据 | 全部通过 |
| 8 | 提交（仅在用户明确要求时） | 修复提交 | `git show --stat` 仅 1~2 文件 |

## 6.2 交付判据（Definition of Done）

1. `js/admin.js` 无语法错误；`typeof window.Admin === 'object'`。
2. `admin.html` 在无会话、无配置、`file://` 下 3 秒内渲染登录页；`#app` 非空。
3. 管理员会话渲染六菜单与看板；非管理员显示登录页 + 提示；过期会话显示登录页。
4. 未配置点击登录提示「只读/未配置」，不再提示「账号或密码错误」。
5. 启动异常（运行期 + 解析期，若实施看门狗）显示错误卡片，非白屏。
6. 375px 下登录页与主要视图无页面级横向滚动。
7. 前台 `index.html` 与五页、登录、游客只读、多标签同步无回归。
8. 无新增依赖、无 CSS 主色/卡片/表格改动、无 P6 服务端接入。

## 6.3 明确不在本次范围

1. P6 六视图服务端接入（T-P6-01~05）。
2. 后台视觉改版、菜单增减、权限模型调整。
3. 真实 Supabase 项目联调与管理员账号初始化（U-08）。
4. CI/提交钩子语法检查（Q5 A，本机无 Node）。
5. 前台任何页面、路由、会话逻辑改动。

---

## 附录 A 根因证据与判定方法（设计引用）

| 检查项 | 修复前 | 修复后期望 |
|---|---|---|
| `#app.innerHTML.length` | `0` | `> 0` |
| `typeof window.Admin` | `undefined` | `'object'` |
| `typeof U/API/Sess/Store/S` | 均为 `'object'` | 均为 `'object'` |
| Console 首条错误 | `SyntaxError: Identifier '_auditPage' has already been declared` | 无 `SyntaxError` |
| 无配置点击登录 | 「管理员账号或密码错误」 | 「服务未配置，当前为只读模式…」 |
| 管理员会话 | 白屏 | 布局 + 六菜单 + 看板 |
| 普通用户会话 | 白屏 | 登录页 +「仅管理员可进入」 |
| 375px 登录页 | 不可测（白屏） | `scrollWidth <= clientWidth` |
| `index.html` | 正常 | 正常（零回归） |

> 根因与排查方法的完整证据见 `spec/campus_backend/defect_admin_blank_screen.md` 附录 A；本设计只引用结论，不重复排查过程。