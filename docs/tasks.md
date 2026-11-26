# 校园帮 CampusHub 编码任务规划（tasks.md）

> 文档版本：v1.0  
> 生成日期：2026-11-26  
> 上游文档：`docs/requirements.md`（EARS，209 条）、`docs/design.md`（972 行，22 条路由、17 实体、12 service）  
> 技术栈：原生 JavaScript + IIFE 模块 + hash 路由 + localStorage 单库（`campushub_db_v1`），零依赖双击运行  
> 执行方式：按任务编号顺序执行，每个任务完成并满足验收标准后再勾选；被依赖任务未完成时不得开始后继任务

---

## 1. 任务总览

### 1.1 文档信息与使用说明

| 项目 | 内容 |
|---|---|
| 项目名称 | 校园帮 CampusHub |
| 工作目录 | `C:\Users\86130\校园帮` |
| 交付形态 | 前台 `index.html` + 后台 `admin.html` 双 SPA，共享同一 localStorage |
| 任务总数 | **109 个任务**（主线开发 94 个 + 验收联调 10 个 + 交付检查 5 个） |
| 需求覆盖 | FR 157 条 + NFR 23 条 + AC 28 条，逐条映射（见第 5 章覆盖矩阵） |
| 任务状态标记 | 全部任务使用 `- [ ]` 复选框，完成后改为 `- [x]` |
| 复杂度定义 | 简单＝单文件、逻辑线性、≤1 小时；中等＝跨 2~3 文件、含分支/联动、1~4 小时；复杂＝跨模块、状态机/算法/多角色联动、≥4 小时 |

### 1.2 阶段划分与里程碑

| 阶段 | 名称 | 任务范围 | 里程碑（可验收结果） | 前置阶段 |
|---|---|---|---|---|
| 阶段 0 | 工程骨架与规范 | T01~T05 | **M0**：双击两个 HTML 可打开空壳，脚本顺序正确、无 404、无全局污染 | — |
| 阶段 1 | 工具层与样式基座 | T06~T13 | **M1**：Toast/Loading/Modal/校验/脱敏/占位图可用，浅紫主题与响应式骨架成型 | M0 |
| 阶段 2 | 数据层 | T14~T19 | **M2**：字段口径统一、种子数据齐备（8 用户/15 帖/≥20 评论/12 委托/12 闲置/≥30 知识库），刷新不丢 | M1 |
| 阶段 3 | 服务层 | T20~T39 | **M3**：12 个 service 全部可调用，控制台 smoke 用例通过，统计/通知/钱包联动正确 | M2 |
| 阶段 4 | 路由与通用组件 | T40~T52 | **M4**：22 条路由全部可达，通用组件可被页面复用，守卫行为符合设计 | M3 |
| 阶段 5 | 页面层 | T53~T76 | **M5**：登录、论坛、委托、闲置、我的五大页面闭环，四 Tab 各有真实数据 | M4 |
| 阶段 6 | 主应用 | T77~T81 | **M6**：TopBar/TabBar 常驻、AI 悬浮入口、通知铃铛、全局搜索、启动巡检全部生效 | M4、M5 |
| 阶段 7 | AI 助手 | T82~T87 | **M7**：自然语言筛出 Top3~5 委托、5 个快捷指令可预填发布页、会话按账号隔离 | M6 |
| 阶段 8 | 后台管理 | T88~T94 | **M8**：鉴权、内容审计+匿名追溯、用户管理、订单管理、数据看板、审计日志可用 | M3、M5 |
| 阶段 9 | 联调与验收 | T95~T104 | **M9**：28 条 AC 全部通过，六大端到端流程走查通过，性能/兼容/安全抽查通过 | M5~M8 |
| 阶段 10 | 交付检查 | T105~T109 | **M10**：零占位符、零控制台错误、README 完整、目录树与启动命令核对无误 | M9 |

### 1.3 现状基线（已读代码，任务据此区分“补全/重构/新增”）

现有工程为“可打开、数据层较完整、页面/服务半成品”状态，任务拆解已考虑以下差距，执行时按对应任务处理，不重复造轮子：

| 差距编号 | 现状差距 | 影响 | 对应任务 |
|---|---|---|---|
| G-01 | 字段口径与 design.md 不一致：`anonymous`/`quality`/`origin`/`bargainable`/`acceptedBy`/`targetType`+`targetId`，设计为 `isAnonymous`/`condition`/`originPrice`/`allowBargain`/`bidderId`/`refType`+`refId` | 页面、服务、后台三处易取错字段 | T14、T15 |
| G-02 | 路由与设计 2.4.2 不一致：`/forum/:id` 与 `/forum/post/:id` 冲突；缺 `/commission/mine`、`/goods/mine`、`/mine/verify`、`/mine/:entry`；搜索为 `/search/:kw`、通知归在 mine | 22 条路由无法逐条验收 | T41、T42 |
| G-03 | `app.js` 对全部主页面使用 `guard()` 强制登录，与“可选登录”设计矛盾 | 访客无法浏览，AC-01 受限 | T43 |
| G-04 | 通用组件缺失：List/EmptyState/Loading/FilterBar/Pagination/Timeline/ChatBox/CommentTree/FormField/ImagePicker/StatusTag | 页面重复拼 HTML，样式与行为不统一 | T44~T52 |
| G-05 | AI 会话仅内存变量 `aiSessions`，刷新/切号丢失，面板无“清空会话”按钮，未写入 `campushub_ai_{userId}` | FR-A13/A14 不达标 | T87 |
| G-06 | 钱包无冻结/结算/退款；委托接单未冻结、完成时 `_settle` 直接扣款；卖家收入缺第二笔流水；无 `orderNo` | FR-C10/C11、AC-26 不达标 | T23、T33 |
| G-07 | 委托种子仅 4 种状态，缺待验收/已取消/已过期；`deadline` 用 `now+(3-i)*天` 可能立即过期；`checkExpire` 只扫待接单且不退款 | AC-28、AC-06 不达标 | T18、T33、T34 |
| G-08 | 种子规模不足：评论 9 条（设计 ≥20）、AI 知识库 12 条（设计 ≥30）、闲置无“已下架”、通知类型不全 | AC-22、NFR-D04 不达标 | T17、T18、T19 |
| G-09 | 发帖/发布/接单未校验 `verified`；`banned` 禁言未在写操作前拦截 | FR-F25/C20/I22/M05、FR-AD07 不达标 | T28、T31、T35、T53~T76 各发布页 |
| G-10 | 通知铃铛仅跳转 `/notifications`，无下拉列表、逐条跳转、标记已读交互 | FR-G08/G09 不达标 | T78 |
| G-11 | 全局搜索仅关键词查询，无类型/标签/分类筛选、结果未用 `U.hl` 高亮 | FR-G05/G06、AC-16 不达标 | T38、T79 |
| G-12 | `U.pullRefresh`/`U.paginate` 已存在但页面未接入，无“加载更多”与加载态 | FR-G13/G20 不达标 | T48、T81 |
| G-13 | 后台 132 行、6 个视图，缺按身份检索、匿名追溯详情、看板图表、审计日志分页、举报处理动作 | FR-AD04~AD10 不达标 | T88~T94 |
| G-14 | README 79 行，缺“与需求不一致说明”、完整静态服务命令、目录树核对 | FR-V03/V09 不达标 | T107 |
| G-15 | CSS 仅 234 行，缺固定 TopBar/TabBar 布局、空/加载态、时间线、聊天区、后台响应式 | FR-G19/G27、NFR-C 不达标 | T11~T13 |
| G-16 | 页面操作后整页 `Router.go` 重渲染，输入值与滚动位置丢失；关键操作二次确认覆盖不全 | 体验与 FR-G18 不达标 | T52、T62、T81 |
| G-17 | 根目录存在 `_doc.xml`/`_doc.txt`/`_srv.ps1` 等非交付文件 | 交付目录不干净 | T04、T105 |

### 1.4 任务字段说明

每个任务包含：**任务 ID**、**任务名称 / 目标文件**、**关键实现要点**、**关联需求**、**依赖前置任务**、**验收标准（可测试检查点）**、**复杂度**。验收标准必须能在浏览器中实际观察或通过控制台执行验证，不接受“已完成”“无异常”等模糊表述。

---

## 2. 任务清单（按执行顺序）

### 阶段 0：工程骨架与规范（T01~T05）

- [ ] **T01 前台入口骨架** — `index.html`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 保留 `#app` 根容器与 viewport（`width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no`）；严格按 `utils → store → service → ai → router → components → pages/auth → pages/forum → pages/commission → pages/goods → pages/mine → app` 顺序加载；禁止任何 CDN/外链；`<title>` 与 `lang="zh-CN"` 正确 |
  | 关联需求 | FR-V04、FR-V07、NFR-D01、NFR-M01、NFR-Z01、NFR-Z02 |
  | 依赖 | — |
  | 验收标准 | 双击 `index.html` 打开，DevTools Console 无报错；Network 无 404；控制台依次执行 `U`、`Store`、`S`、`AI`、`Router`、`Components` 均返回对象而非 `undefined`；页面源码无 `http://`/`https://` 外链 |
  | 复杂度 | 简单 |

- [ ] **T02 后台入口骨架** — `admin.html`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 独立 `#app` 容器与 `admin-body` 类；仅加载 `utils → store → service → admin`（不加载前台 router/components/pages/app，避免前台路由抢占）；标题为「校园帮 · 后台管理」 |
  | 关联需求 | FR-AD01、FR-V04、NFR-D01 |
  | 依赖 | T01 |
  | 验收标准 | 双击 `admin.html` 打开显示管理员登录视图；Network 只请求 4 个 JS 与 2 个 CSS；Console 无 `Router is not defined` 等错误 |
  | 复杂度 | 简单 |

- [ ] **T03 模块规范与全局命名空间约定** — 全部 `js/*.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 每个文件统一 `window.X = (function(){ ... return api; })()`；除 `U/Store/S/AI/Router/Components/AuthPage/ForumPage/CommPage/GoodsPage/MinePage/Admin` 外不得新增全局变量；文件头写职责注释；每个 service 方法上方保留 `// @api: METHOD /path` 预留注释；关键业务分支写中文注释 |
  | 关联需求 | NFR-M01、NFR-M02、NFR-M03、FR-V04 |
  | 依赖 | T01、T02 |
  | 验收标准 | 控制台执行 `Object.keys(window).filter(k=>/^[A-Z]/) `，仅出现约定命名空间；`grep -R "@api:" js/service.js` 至少覆盖 12 个 service 的公开方法；每个 JS 文件首行有中文职责注释 |
  | 复杂度 | 中等 |

- [ ] **T04 目录清理与结构对齐** — 项目根目录
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 最终目录严格为 `index.html`、`admin.html`、`README.md`、`css/{style.css,pages.css}`、`js/{utils,store,service,ai,router,components,app,admin}.js`、`js/pages/{auth,forum,commission,goods,mine}.js`、`docs/{requirements.md,design.md,tasks.md}`；清理 `_doc.xml`、`_doc.txt`、`_srv.ps1` 等临时文件（保留用户明确要求保留者）；不新增构建产物 |
  | 关联需求 | FR-V04、FR-V07、NFR-M01 |
  | 依赖 | T01 |
  | 验收标准 | 目录树与设计文档第四章逐项一致；根目录无 `_doc.*`、`node_modules`、`.zip`；`js/pages` 下恰好 5 个页面文件 |
  | 复杂度 | 简单 |

- [ ] **T05 README 骨架与演示账号登记** — `README.md`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 建立章节骨架：项目简介、启动方式（双击 + `python -m http.server 8000`）、演示账号表（admin/admin123、20210001~20210007/123456）、四界面清单、后台入口、目录树、隐私与模拟交易声明；账号信息与种子数据保持唯一来源 |
  | 关联需求 | FR-V03、NFR-D03、NFR-D02、FR-G24 |
  | 依赖 | T01 |
  | 验收标准 | README 含至少 3 个测试账号与管理员账号；启动命令可直接复制执行；账号表与 `store.js` 种子中的 `sid/password` 完全一致 |
  | 复杂度 | 简单 |

### 阶段 1：工具层与样式基座（T06~T13）

- [ ] **T06 基础工具函数核对与补齐** — `js/utils.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 核对 `uid/esc/hl/fmtTime/fmtDate/fromNow/money/hash/clone/debounce`；`esc` 覆盖 `& < > " '`；`hl` 先转义再高亮且正则元字符安全；`fromNow` 覆盖刚刚/分钟/小时/天/日期；新增 `fmtDeadline`（截止时间友好展示）与 `safeJson`（JSON 解析兜底） |
  | 关联需求 | FR-G05、NFR-P02、NFR-M02、NFR-S01 |
  | 依赖 | T03 |
  | 验收标准 | 控制台 `U.hl('<b>x</b> 高数','高数')` 输出含 `<span class="hl">高数</span>` 且原 `<b>` 被转义；`U.esc('<img onerror=x>')` 不含可执行标签；`U.fromNow(Date.now()-3600000)==='1小时前'` |
  | 复杂度 | 简单 |

- [ ] **T07 脱敏、占位图与存储体积控制** — `js/utils.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `maskPhone` 输出 `138****5678`；`maskSid` 输出 `20****01`；`placeholder(text,w,h)` 使用 SVG data URI，颜色取主色；新增 `fileToBase64(file,maxKB)` 压缩到 ≤200KB；新增 `estimateSize()` 返回 `localStorage` 占用字节数 |
  | 关联需求 | NFR-S03、FR-M03、FR-G22、NFR-P03 |
  | 依赖 | T06 |
  | 验收标准 | `U.maskPhone('13812345678')==='138****5678'`；`U.maskSid('20210001')==='20****01'`；占位图在无网络环境正常显示；`U.estimateSize()` 返回数值且种子数据下 < 1MB |
  | 复杂度 | 简单 |

- [ ] **T08 全局反馈组件（Toast/Loading/Modal/确认框）** — `js/utils.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | Toast 支持成功/失败/普通三态与 1.8s 自动消失；Loading 可返回关闭函数且不叠加多个；`modal` 支持自定义按钮与遮罩关闭；`confirm(msg,onOk)` 取消按钮不执行回调，确定才执行；所有关键操作统一走 `U.confirm` |
  | 关联需求 | FR-G10、FR-G11、FR-G12、FR-G18 |
  | 依赖 | T06 |
  | 验收标准 | 连续调用 `U.toast('a');U.toast('b')` 两条均可见且不报错；`U.confirm('测试',()=>console.log('ok'))` 点取消控制台无输出、点确定输出 `ok`；Loading 关闭后遮罩完全移除 |
  | 复杂度 | 简单 |

- [ ] **T09 表单校验器（学号/手机号/必填/价格）** — `js/utils.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `V.sid` 校验 8~12 位纯数字；`V.phone` 校验 11 位且以 1 开头；`V.required` 去除空白后非空；`V.price` 为有限数值且 >0；`validate(fields)` 返回首个错误文案，支持 `required/sid/phone/price` 组合；错误文案含字段名 |
  | 关联需求 | FR-G14、FR-G15、FR-G16、FR-G17、FR-L02、FR-M02 |
  | 依赖 | T06 |
  | 验收标准 | `U.V.sid('1234567')===false`、`U.V.sid('20210001')===true`；`U.V.phone('1381234567')===false`；`U.validate([{label:'学号',value:'abc',rules:['sid']}])` 返回含「学号」的错误串；价格 `0`/`-1`/`'x'` 均校验失败 |
  | 复杂度 | 简单 |

- [ ] **T10 分页、下拉刷新与列表辅助** — `js/utils.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `paginate(arr,page,size)` 处理越界返回空数组；`pageCount(total,size)` 返回总页数；`pullRefresh(container,onRefresh)` 仅在 `scrollTop===0` 触发、阈值 60px、每次触摸只触发一次；新增 `sortBy(arr,key,order)` 支持时间/热度/价格 |
  | 关联需求 | FR-G13、FR-G20、FR-C03、FR-I06、NFR-P01 |
  | 依赖 | T06 |
  | 验收标准 | `U.paginate([1,2,3,4,5],2,2)` 返回 `[3,4]`；`U.pageCount(25,10)===3`；移动端模拟下拉一次只触发一次回调；`U.sortBy` 价格升/降序结果正确 |
  | 复杂度 | 简单 |

- [ ] **T11 全局样式与设计令牌** — `css/style.css`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 定义 CSS 变量：主色浅紫 `#7c5cff`、米白背景、圆角（卡片 12px/按钮 8px）、间距、字号（正文 14~16px）、状态色（待接单灰/已接单蓝/进行中橙/待验收黄/已完成绿/已取消红/已过期深灰）；实现 Toast、Modal、按钮、输入框、卡片、标签、状态标签、头像、TabBar、TopBar 基础样式 |
  | 关联需求 | FR-G19、FR-G25、FR-C08、FR-G12 |
  | 依赖 | T01 |
  | 验收标准 | 页面主色为浅紫/米白；任意卡片圆角一致；Toast/Modal 层级高于内容；状态标签 7 种颜色可在控制台通过 `U.statusTag('待验收')` 观察到不同色 |
  | 复杂度 | 中等 |

- [ ] **T12 页面级样式** — `css/pages.css`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 实现登录/注册、论坛卡片与通知区、委托卡片与详情、闲置网格与详情、我的头部与网格入口、钱包流水、时间线、聊天气泡、评论树、空状态、加载态、图片选择器、后台布局与看板柱状/饼图样式 |
  | 关联需求 | FR-G19、FR-G10、FR-G11、FR-C09、FR-C15、FR-F14、FR-AD09 |
  | 依赖 | T11 |
  | 验收标准 | 各页面无横向滚动条；空状态有图标+文案；时间线节点与连线可见；聊天左右气泡区分明显；后台侧栏与内容区不重叠 |
  | 复杂度 | 复杂 |

- [ ] **T13 响应式与常驻布局适配** — `css/style.css`、`css/pages.css`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 移动优先：内容区最大宽 480px 居中；`position:fixed` 的 TopBar（顶）与 TabBar（底）+ 内容区独立滚动；`@media(min-width:768px)` 切换闲置网格多列、后台双栏；触控目标 ≥44px；适配 iOS 安全区 `env(safe-area-inset-bottom)` |
  | 关联需求 | NFR-C01、NFR-C02、NFR-C03、FR-G27 |
  | 依赖 | T11、T12 |
  | 验收标准 | 375×812 与 1440×900 两档宽度下 TopBar/TabBar 均固定可见、内容不被遮挡；平板宽度闲置列表变多列；微信内置浏览器 UA 下无布局错位 |
  | 复杂度 | 中等 |

### 阶段 2：数据层（T14~T19）

- [ ] **T14 数据模型字段口径统一** — `js/store.js`、`js/service.js`、`js/pages/*.js`、`js/admin.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 以 design.md 2.3.2 为准统一字段：`post.isAnonymous`、`goods.condition/originPrice/allowBargain`、`commission.bidderId/allowBargain`、`likes.refType/refId`、`reports.refType/refId`、`bids.commId`、`goodsWants.goodsId`、`messages.commId`、`transactions.fromUserId/toUserId/refType/refId/orderNo`、`aiKnowledge.keywords/intent/answer/refs`；删除旧字段别名，更新种子、service、页面、后台全部引用；保留 `meta.ver=1` |
  | 关联需求 | FR-D01、FR-D02、FR-D04、FR-D07、NFR-M01 |
  | 依赖 | T06、T15 |
  | 验收标准 | `grep -R "acceptedBy\|targetType\|\.quality\|\.origin\b\|bargainable" js` 无命中；页面打开论坛/委托/闲置/后台无 `undefined` 字段；`Store.all('posts')[0]` 含 `isAnonymous` 且不含 `anonymous` |
  | 复杂度 | 复杂 |

- [ ] **T15 Store 读写、会话、重置与审计** — `js/store.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `load()` 首次无数据时 `defaultDB()+seed()+save()`；`save()` 整库序列化并捕获 `QuotaExceededError` 后提示；表 API `all/find/findIdx/insert/update/remove/where` 统一保存；会话键 `campushub_session`；`reset()` 恢复种子并清空 AI 会话键；`audit(action,detail,operator)` 写 `auditLogs` |
  | 关联需求 | FR-D02、FR-D03、NFR-D05、NFR-S04、FR-M14、NFR-P03 |
  | 依赖 | T14 |
  | 验收标准 | 首次打开自动生成数据；`Store.insert` 后刷新页面数据仍在；手动调用 `Store.reset()` 后帖子/委托/闲置回到种子数量且 `localStorage` 中 `campushub_ai_*` 被清除；`Store.audit('测试','x','u1')` 后审计日志 +1 |
  | 复杂度 | 中等 |

- [ ] **T16 种子用户、学院、钱包与关注关系** — `js/store.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 8 个用户（1 管理员 + 7 学生，5 已认证 2 未认证），覆盖 5 个学院；每用户一个钱包（学生 50.00，管理员 0）；预置互相关注（保证 u1/u2/u3 的关注与粉丝均非空）；姓名/学号/手机号全部虚构；管理员 `isAdmin=true`、`banned=false` |
  | 关联需求 | FR-D05、FR-D06、NFR-D04、NFR-S05、FR-G21、FR-AD01 |
  | 依赖 | T15 |
  | 验收标准 | `Store.all('users').length===8`；`Store.all('wallets').length===8`；每个用户 `follows/fans` 至少一方非空（除新注册）；所有手机号以 `13/14/15/18` 开头且为虚构号段；`admin/admin123` 可登录后台 |
  | 复杂度 | 中等 |

- [ ] **T17 种子论坛数据（15 帖 / ≥20 评论 / 楼中楼 / 点赞收藏 / 匿名与通知帖）** — `js/store.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 15 条帖子覆盖 5 学院、8 标签，其中 ≥2 条 `isAnonymous=true`（`authorId` 保留真实）、≥2 条 `isNotice=true` 活动通知；评论 ≥20 条且含 ≥3 条 `parentId` 楼中楼；每帖点赞/收藏数由 `likes`/`collections` 表回填；保证「我的点赞/我的讨论/我的收藏」对 u1、u2 均有数据 |
  | 关联需求 | FR-D05、FR-F03、FR-F04、FR-F12、FR-F19、FR-F22、FR-F23、NFR-S02 |
  | 依赖 | T15 |
  | 验收标准 | 帖子数 15；评论数 ≥20 且存在 `parentId` 非空记录；匿名帖前台显示「匿名用户」而 `authorId` 指向真实用户；u2 的「我的点赞」至少 1 条、「我的收藏」至少 1 条 |
  | 复杂度 | 中等 |

- [ ] **T18 种子委托数据（12 单 / 6 分类 / 7 状态 / 竞标 / 流水 / 评价）** — `js/store.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 12 条委托覆盖 6 个分类与 7 种状态（待接单、已接单、进行中、待验收、已完成、已取消、已过期）各至少 1 条；`deadline` 使用未来时间（至少 2 条 24 小时内到期用于演示）；部分订单 2~3 条 `bids`；已完成订单含双向 `reviews` 与冻结/结算流水；所有订单带 `timeline` 至少 2 个节点 |
  | 关联需求 | FR-D05、FR-C01~C09、FR-C13、FR-C16、FR-D04、AC-06、AC-28 |
  | 依赖 | T15 |
  | 验收标准 | `Store.all('commissions').length===12`；按 `status` 去重后得到 7 种状态；至少 1 单有 ≥2 条 bids；已完成订单的 `timeline` 末节点为「已完成」；无 `deadline < Date.now()` 的未完成老单导致开局即全部过期 |
  | 复杂度 | 复杂 |

- [ ] **T19 种子闲置、通知、举报、AI 知识库** — `js/store.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 12 件闲置覆盖 7 分类与 4 状态（在售、已预订、已售出、已下架）各至少 1 条；`goodsWants` 覆盖待处理/已接受/已拒绝；`transactions` 覆盖委托冻结/结算/退款与闲置支付/收入；`notifications` 覆盖点赞/评论/关注/接单/订单/闲置预订/闲置售出 7 类；`reports` 至少 2 条待处理；`aiKnowledge` ≥30 条覆盖选课、四六级、图书馆、宿舍报修、考研、社团、食堂、奖助学金、教务、校园卡、快递、二手 12 场景 |
  | 关联需求 | FR-D05、FR-D06、FR-I03、FR-I10~I12、FR-G07、FR-AD03、FR-A04、FR-A05、NFR-D04 |
  | 依赖 | T15 |
  | 验收标准 | 闲置 12 件且 4 种状态齐全；`goodsWants` 3 种状态齐全；`transactions` 类型覆盖 ≥5 种；AI 知识库 ≥30 条、12 个场景关键词均可命中；举报 2 条状态为待处理 |
  | 复杂度 | 复杂 |

### 阶段 3：服务层（T20~T39）

- [ ] **T20 认证服务 Auth** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `login(sid,password)` 校验存在与密码，成功写会话并返回 `{ok,user}`；`demoLogin()` 固定 20210001；`register(info)` 校验学号未注册、字段合法、创建用户+钱包（50 元）、写审计并直接登录；`logout()` 清会话；`current()` 读会话并取用户；被 `banned` 用户登录后写操作统一拦截提示 |
  | 关联需求 | FR-L01、FR-L02、FR-L03、FR-L04、FR-L05、FR-L06、FR-L07、FR-L08、FR-G26、FR-AD07 |
  | 依赖 | T15、T16 |
  | 验收标准 | 错误密码返回 `{ok:false,msg:'学号或密码错误'}` 且不建会话；重复学号注册返回「该学号已注册」；演示一键登录后 `S.Auth.current().sid==='20210001'`；刷新页面仍保持登录 |
  | 复杂度 | 中等 |

- [ ] **T21 用户资料、实名认证与公开主页聚合** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `get/update` 更新资料并写审计；`verify(id)` 置 `verified=true`；`wallet` 无则创建；`publicProfile(userId)` 聚合用户、帖子、委托、闲置、评价，并对他人手机号/学号调用 `U.maskPhone/maskSid`（本人与管理员返回原值）；`isSelf/admin` 判断在 service 内完成 |
  | 关联需求 | FR-M01、FR-M02、FR-M03、FR-M04、FR-M06、FR-M13、FR-G22、NFR-S03 |
  | 依赖 | T20 |
  | 验收标准 | `S.User.publicProfile('u2')` 中 `phone` 为 `139****4321`；本人调用返回完整手机号；`S.User.verify('u4')` 后 `verified===true` 且审计日志新增「实名认证」；公开主页含 4 类内容字段 |
  | 复杂度 | 中等 |

- [ ] **T22 关注/粉丝与信用分** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `follow` 禁止关注自己/重复关注，双向更新 `follows/fans` 与 `follows` 表并通知；`unfollow` 双向移除且更新计数；`followings/fans` 返回用户对象列表；`credit(userId)` 按评价重算（平均分映射 60~100，无评价保留初始值）；全部写操作一次 `save` |
  | 关联需求 | FR-G21、FR-M10、FR-C13、AC-12、AC-25 |
  | 依赖 | T20、T21 |
  | 验收标准 | u1 关注 u6 后双方计数各 +1，再取关各 -1；重复关注返回失败；`follows` 表与 `user.follows` 长度一致；评价后 `credit` 变化且不超过 100、不低于 60 |
  | 复杂度 | 中等 |

- [ ] **T23 钱包服务（冻结/结算/退款/扣款/入账/流水/订单号）** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `balance/get`；内部 `freeze(userId,amount,refType,refId)` 校验余额并记「冻结」流水；`settle(from,to,amount,ref)` 解冻并转入接单人，生成支出+收入两笔流水；`refund` 解冻退回；`debit/credit` 用于闲置；`flows(userId,{type,page,size})` 分页；`orderNo()` 生成 `ORD`+时间戳后 8 位+随机 2 位；所有流水字段按 T14 统一命名；余额不足返回 `{ok:false,msg}` |
  | 关联需求 | FR-C10、FR-C11、FR-I12、FR-I13、FR-M12、AC-26、FR-D03 |
  | 依赖 | T14、T15 |
  | 验收标准 | 余额 50 冻结 30 后可用余额校验失败再冻结 30；结算后付款方 -30、收款方 +30，且 `transactions` 新增两笔并共享同一 `orderNo`；退款后余额恢复；`S.Wallet.balance` 与钱包页展示一致 |
  | 复杂度 | 复杂 |

- [ ] **T24 通知服务 Notif** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 内部 `push(userId,type,content,refType,refId)` 供各 service 调用；`list(userId)` 按时间倒序；`unreadCount`；`markRead(id)`/`markAllRead(userId)`；通知点击返回可跳转的 `refType/refId`；自己给自己触发的行为不产生通知 |
  | 关联需求 | FR-G07、FR-G08、FR-G09、AC-11 |
  | 依赖 | T15 |
  | 验收标准 | 点赞/评论/关注/接单/状态变化/预订/售出各触发 1 条对应类型通知；`markRead` 后未读数 -1；通知列表按时间倒序；通知对象含 `refType/refId` |
  | 复杂度 | 简单 |

- [ ] **T25 统一收藏服务 Collect** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `add({userId,refType,refId})` 防重复；`remove(userId,refType,refId)`；`list(userId,refType?)` 返回带目标对象的条目；收藏/取消时同步目标 `collectCount`（帖子/委托/闲置） |
  | 关联需求 | FR-F12、FR-C14、FR-I20、FR-M07 |
  | 依赖 | T15 |
  | 验收标准 | 同一目标重复收藏不新增记录；收藏后目标 `collectCount` +1、取消 -1；`list('u1','post')` 只返回帖子类型 |
  | 复杂度 | 简单 |

- [ ] **T26 举报服务 Report** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `create({reporterId,refType,refId,reason})` 写待处理举报并同步目标 `reportCount`；`list({status,refType})`；`handle(id,action,adminId)` 校验管理员、更新状态为「已处理/已驳回」、记录 `handler` 与处理时间并写审计；禁止举报自己内容 |
  | 关联需求 | FR-F18、FR-I21、FR-AD07、FR-AD10、NFR-S04、AC-13 |
  | 依赖 | T15、T23 |
  | 验收标准 | 举报后后台待处理列表新增 1 条；非管理员调用 `handle` 返回失败；处理后状态变为已处理且审计日志出现「处理举报」 |
  | 复杂度 | 简单 |

- [ ] **T27 帖子列表、排序、筛选、搜索与分页** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `list({tag,college,notice,sort,kw,page,size})` 支持标签/学院/通知/作者筛选；`sort` 支持 `new/hot`（hot 按点赞+评论+收藏加权）；`kw` 命中标题或正文；返回 `{list,total}`；分页在内存切片；匿名帖返回对象仍带真实 `authorId`，由页面决定展示 |
  | 关联需求 | FR-F04、FR-F05、FR-F06、FR-F07、FR-F20、FR-F21、FR-F22、FR-F24、FR-G20 |
  | 依赖 | T14、T17 |
  | 验收标准 | `S.Post.list({tag:'#高数'})` 结果每条含该标签；`sort:'hot'` 首条互动数不低于 `sort:'new'` 首条；`kw:'高数'` 命中标题或正文；`page:2,size:10` 返回第 11~15 条且 `total===15` |
  | 复杂度 | 中等 |

- [ ] **T28 帖子创建、编辑、删除（含匿名/认证/禁言）** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `create` 校验必填、`verified`、`banned`；匿名时 `isAnonymous=true` 但 `authorId` 存真实；支持标签数组、图片、学院、`isNotice`；`update` 仅作者可改并更新 `updatedAt`；`remove` 仅作者/管理员可删，级联删除评论/点赞/收藏/通知引用并返回 `{ok}`；写审计 |
  | 关联需求 | FR-F01、FR-F02、FR-F03、FR-F16、FR-F17、FR-F25、FR-G23、NFR-S02、FR-AD06 |
  | 依赖 | T21、T27 |
  | 验收标准 | 未认证用户发帖返回「请先完成实名认证」；被禁言用户发帖返回拦截提示；匿名发帖后 `post.isAnonymous===true` 且 `post.authorId===当前用户`；删帖后该帖评论与点赞记录为 0 |
  | 复杂度 | 中等 |

- [ ] **T29 帖子点赞、收藏、举报与我的讨论** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `like/unlike` 防重复、更新 `likeCount` 并通知作者；`collect/uncollect` 走 Collect 服务；`report` 走 Report 服务；`myDiscussions(userId)` 返回「我发的帖 ∪ 我评论/回复过的帖」按更新时间倒序；`myLikes(userId)` 返回点赞过的帖子；`myCollected(userId)` |
  | 关联需求 | FR-F09、FR-F10、FR-F11、FR-F12、FR-F18、FR-F19、FR-M07、AC-04 |
  | 依赖 | T25、T26、T28 |
  | 验收标准 | 同一用户重复点赞第二次执行变为取消点赞且计数不叠加；点赞后作者收到通知；`myDiscussions('u2')` 包含 u2 发帖与其评论过的帖且无重复；`myLikes` 与 `likes` 表一致 |
  | 复杂度 | 中等 |

- [ ] **T30 评论服务 Comment（楼中楼/点赞/删除）** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `list(postId)` 按 `createdAt` 升序并组装两级树（顶层 + `children`）；`create({postId,authorId,content,parentId,replyTo})` 校验登录/禁言/非空，更新 `post.commentCount`，通知帖子作者或被回复人；`like` 防重复切换并更新 `likeCount`；`remove` 仅作者/管理员，级联删除子回复并回写计数 |
  | 关联需求 | FR-F13、FR-F14、FR-F15、FR-G07、FR-AD06 |
  | 依赖 | T24、T28 |
  | 验收标准 | 对一条顶层评论回复后 `S.Comment.list(postId)[0].children` 含该回复；评论点赞两次回到原状；删除顶层评论后其子回复一并消失且 `commentCount` 正确；评论成功触发对应通知 |
  | 复杂度 | 中等 |

- [ ] **T31 委托列表、发布、详情与编辑** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `CATS` 固定 6 类（不含二手闲置）；`list({category,priceMin,priceMax,sort,kw,status,page,size})` 返回 `{list,total}`；`create` 校验认证/禁言/必填/价格>0/截止时间晚于当前，初始状态「待接单」并写 `timeline`；`get` 附加发布人/接单人；`update` 仅发布人在待接单时可改 |
  | 关联需求 | FR-C01、FR-C02、FR-C03、FR-C04、FR-C05、FR-C20、FR-I02、FR-G20 |
  | 依赖 | T14、T18、T21 |
  | 验收标准 | `S.Comm.CATS` 不含「二手闲置」；价格区间 10~20 的列表每条价格均在区间内；未认证发布返回认证提示；创建后 `status==='待接单'` 且 `timeline.length===1` |
  | 复杂度 | 中等 |

- [ ] **T32 委托接单申请与选定接单人** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `bid({commId,userId,note,quote})` 校验认证/禁言、禁止接自己的单、订单须为「待接单」、同一用户不得重复申请；`bids(commId)` 返回申请列表；`acceptBid({commId,bidId,publisherId})` 校验发布人身份、调用 `Wallet.freeze` 冻结成交价（余额不足拒绝）、订单→「已接单」、写入 `bidderId`、其他申请置「未选中」、通知接单人、追加时间线 |
  | 关联需求 | FR-C06、FR-C07、FR-C08、FR-C17、FR-C18、FR-C19、FR-G07 |
  | 依赖 | T23、T31 |
  | 验收标准 | 发布人点自己的「我要接单」返回「不能接自己发布的单」；已有接单人后再申请返回失败；选定后 `status==='已接单'`、`bidderId` 正确、发布人余额被冻结且 `bids` 仅 1 条「选中」；接单人收到通知 |
  | 复杂度 | 复杂 |

- [ ] **T33 委托状态机、时间线、过期与资金联动** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 显式状态迁移表：待接单→已接单/已取消/已过期；已接单→进行中/已取消；进行中→待验收/已取消；待验收→已完成/进行中（打回）；实现 `startWork/submitVerify/confirmDone/rejectVerify/cancel/expireCheck/timeline`；每次流转校验角色与当前状态、追加 `{status,ts,by}`、通知相关方；`confirmDone` 调 `Wallet.settle` 生成两笔流水；`cancel` 已冻结则 `refund`；`expireCheck` 扫描全部未完成状态并将冻结资金退回 |
  | 关联需求 | FR-C08、FR-C09、FR-C10、FR-C11、FR-C16、FR-C19、AC-28、AC-06 |
  | 依赖 | T23、T32 |
  | 验收标准 | 非法迁移（如「待接单」直接调 `confirmDone`）返回失败；完整走通 待接单→已接单→进行中→待验收→已完成，时间线节点依次为 5 个；`expireCheck` 将过期单置「已过期」并退回冻结金额；每次迁移相关方收到通知 |
  | 复杂度 | 复杂 |

- [ ] **T34 委托互评、我的委托三子页** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `review({commId,from,to,score,content})` 仅已完成订单、仅交易双方、每人一次、评分 1~5；写入后重算被评人信用分；`myPublished(userId,status?)`、`myBidded(userId,status?)`、`myCollectedCommissions(userId)` 返回订单并支持状态筛选；`messages/sendMsg` 留言按时间排序 |
  | 关联需求 | FR-C13、FR-C14、FR-C15、AC-25、AC-06 |
  | 依赖 | T22、T33 |
  | 验收标准 | 非交易双方评价失败；同一方重复评价失败；评价后个人主页信用分变化；`myPublished('u1')` 只返回 u1 发布；`myBidded('u2')` 含 u2 中标的单；留言发送后详情页可见 |
  | 复杂度 | 中等 |

- [ ] **T35 闲置列表、发布、详情、编辑与上下架** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `CATS` 7 类、`CONDITIONS` 5 档；`list({category,condition,sort,kw,status,page,size})`；`create` 校验认证/禁言/必填/售价>0，初始「在售」；`get` 附加卖家；`update` 禁止已售出改价（其他字段也不可改）、仅卖家；`offshelf` 仅在售→已下架；`reshelf` 已下架→在售；全部写审计 |
  | 关联需求 | FR-I01、FR-I02、FR-I03、FR-I04、FR-I05、FR-I06、FR-I07、FR-I08、FR-I17、FR-I19、FR-I22、FR-G20 |
  | 依赖 | T14、T19、T21 |
  | 验收标准 | 分类筛选/成色筛选结果正确；未认证发布返回提示；已售出物品 `update({price:1})` 返回失败；下架后状态「已下架」、重新上架回「在售」；`get` 返回卖家对象 |
  | 复杂度 | 中等 |

- [ ] **T36 闲置想要、接受与拒绝** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `want({goodsId,userId,note})` 禁止想要自己的物品、仅「在售」可申请、同一用户防重复；`wants(sellerId)` 返回收到的申请（含物品与买家）；`acceptWant(wantId)` 校验卖家身份与在售状态，物品→「已预订」、`buyerId` 写入、同物品其他待处理申请自动置「已拒绝」并通知；`rejectWant` 仅卖家可操作 |
  | 关联需求 | FR-I09、FR-I10、FR-I11、FR-I18、FR-G07、AC-07 |
  | 依赖 | T24、T35 |
  | 验收标准 | 对自己的物品「我想要」返回失败；接受一个申请后同物品其他 `goodsWants.status==='已拒绝'`；物品状态变「已预订」且 `buyerId` 正确；被拒买家收到通知 |
  | 复杂度 | 中等 |

- [ ] **T37 闲置购买、预订支付与我的闲置四子页** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `buy({goodsId,userId})` 禁止自购、仅「在售」可买、校验余额、扣买家/入卖家、生成两笔流水、状态→已售出、记录 `buyerId/soldAt`、通知卖家；`pay(wantId)` 仅预订买家、状态「已预订」、余额校验、同样资金联动；`myPublished/myWanted/myBought/myCollected(userId)` 四子页 |
  | 关联需求 | FR-I12、FR-I13、FR-I14、FR-I15、FR-I20、AC-07、AC-27 |
  | 依赖 | T23、T35、T36 |
  | 验收标准 | 购买自己的物品返回失败；已售出/已下架/被他人预订的物品支付返回失败；成功购买后双方余额正确、流水 2 笔、状态「已售出」；四个子页函数均能返回对应数据 |
  | 复杂度 | 复杂 |

- [ ] **T38 全局搜索服务 Search** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `all(kw,{type,tag,category,sort})` 同时检索帖子/委托/闲置/用户；用户命中姓名/学号/班级；支持按类型过滤、按标签/分类过滤；返回 `{posts,commissions,goods,users,total}`；结果条数上限 20/类；关键词为空返回空结构；不返回匿名帖真实作者姓名 |
  | 关联需求 | FR-G05、FR-G06、AC-16、FR-F07 |
  | 依赖 | T27、T31、T35 |
  | 验收标准 | 搜索「高数」同时命中帖子与委托（若有）；`type:'goods'` 时其余三类为空；`total` 等于四类之和；匿名帖结果不暴露真实姓名 |
  | 复杂度 | 中等 |

- [ ] **T39 后台服务 Admin（鉴权/审计/用户/订单/看板/日志）** — `js/service.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `login(sid,password)` 校验 `isAdmin`；`auditContent({type,status,kw})` 帖子/评论/闲置列表，匿名项附真实作者姓名/学号/班级/手机号；`deletePost/deleteComment/offshelfGoods(id,adminId)` 校验管理员并留痕；`users({kw,verified})`、`ban/unban`；`orders({type,status})` 聚合委托/闲置/交易；`dashboard()` 返回用户数/帖子数/委托数/闲置数/成交额/热门标签 Top10/状态分布；`auditLogs({action,page,size})` 分页 |
  | 关联需求 | FR-AD01、FR-AD03、FR-AD04、FR-AD05、FR-AD06、FR-AD07、FR-AD08、FR-AD09、FR-AD10、FR-AD11 |
  | 依赖 | T20、T24、T26、T38 |
  | 验收标准 | 非管理员 `login` 返回失败；匿名帖审计项含真实手机号；删除/禁言/下架/举报处理各新增 1 条审计日志；`dashboard()` 的数值与 `Store.all` 计数一致；`auditLogs` 分页 `total` 正确 |
  | 复杂度 | 复杂 |

### 阶段 4：路由与通用组件（T40~T52）

- [ ] **T40 路由核心（注册/解析/跳转/404/滚动）** — `js/router.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `on(path,handler)` 注册；`start()` 监听 `hashchange` 并首次渲染；解析 `#/path?query` 为 `{path,params,query}`；支持 `:id` 动态段；未匹配走 `/404`；渲染后滚动归位并调用 `Components.afterRender`；`go(path)` 同路径直接重渲染；`back()`；避免 `#/forum/:id` 吞掉 `#/forum/new`（静态路由优先） |
  | 关联需求 | FR-G02、FR-G09、FR-L05、NFR-D01 |
  | 依赖 | T03 |
  | 验收标准 | 地址栏手输 `#/forum/post/p1?from=search` 能命中详情并拿到 `params.id==='p1'`、`query.from==='search'`；访问 `#/not-exist` 显示 404；`#/forum/new` 不会被 `:id` 路由截获；点击 Tab 切换不刷新整页（无白屏） |
  | 复杂度 | 中等 |

- [ ] **T41 路由表与设计 2.4.2 对齐（22 条）** — `js/app.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 按设计注册：`/login`、`/register`、`/forum`、`/forum/college/:id`、`/forum/post/:id`、`/forum/new`、`/commission`、`/commission/new`、`/commission/:id`、`/commission/mine`、`/goods`、`/goods/new`、`/goods/:id`、`/goods/mine`、`/mine`、`/mine/profile`、`/mine/verify`、`/mine/wallet`、`/mine/follows`、`/mine/:entry`、`/user/:id`、`/search`、`/notifications`；筛选通过 query 传递（`?tag=&category=&condition=&sort=&kw=&page=`）；删除旧 `/forum/:id` 等冲突路由 |
  | 关联需求 | FR-V04、FR-G02、FR-F20、FR-C14、FR-I20、AC-01 |
  | 依赖 | T40 |
  | 验收标准 | 逐一访问 22 条路由均返回对应页面且无 404；`#/forum/post/p1` 与 `#/forum/new` 均正确；`#/commission/mine`、`#/goods/mine`、`#/mine/verify` 可达；query 参数在页面内可读取 |
  | 复杂度 | 中等 |

- [ ] **T42 路由守卫（登录/认证/可选/回跳）** — `js/router.js`、`js/app.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 三档守卫：`requireLogin` 未登录跳 `/login?redirect=<hash>`，登录后回跳；`requireVerified` 未登录先登录、已登录未认证跳 `/mine/verify` 并 Toast；可选登录页允许访客浏览，写操作时再拦截；后台入口校验 `isAdmin`，非管理员跳前台并提示；守卫统一返回渲染结果，不产生空白页 |
  | 关联需求 | FR-L06、FR-F25、FR-C20、FR-I22、FR-M05、FR-AD11 |
  | 依赖 | T41 |
  | 验收标准 | 清空会话后访问 `#/mine` 跳登录，登录后回到 `#/mine`；未认证 u4 访问 `#/forum/new` 跳 `#/mine/verify`；访客访问 `#/forum` 可正常浏览；非管理员访问 `admin.html` 被拒绝 |
  | 复杂度 | 中等 |

- [ ] **T43 筛选参数与页面上下文透传** — `js/router.js`、`js/pages/*.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 统一解析 query 为类型化对象：`page:number`、`sort` 枚举、`tag/category/condition` 字符串、`kw` URL 解码；页面渲染时把当前筛选回填到筛选条；切换筛选用 `Router.go` 更新 query 而不丢其他条件；`ctx.params`/`ctx.query` 结构在页面间一致 |
  | 关联需求 | FR-F06、FR-C02、FR-C03、FR-C04、FR-I04、FR-I05、FR-I06、FR-G20 |
  | 依赖 | T41 |
  | 验收标准 | `#/goods?category=数码电子&condition=九成新&sort=price&page=2` 页面筛选条三项均高亮且列表为第 2 页；切换排序保留分类与成色；URL 可直接复制复现同一筛选结果 |
  | 复杂度 | 中等 |

- [ ] **T44 布局组件 TopBar/TabBar/Card** — `js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `topBar({title,back,right})` 固定顶部，返回按钮仅子页显示；`tabBar(active)` 四宫格顺序固定 论坛/委托/闲置/我的，图标与名称一一对应，按当前一级路由高亮；`card(content,footer)` 统一圆角容器；`afterRender` 负责 TabBar 高亮与全局挂载 |
  | 关联需求 | FR-G01、FR-G02、FR-G19、FR-G27、AC-01 |
  | 依赖 | T11、T40 |
  | 验收标准 | 四个一级页面底部 Tab 均显示且当前项高亮；进入帖子详情时高亮仍在「论坛」；内容区滚动时 TopBar/TabBar 不移动；Tab 点击切换无整页刷新 |
  | 复杂度 | 中等 |

- [ ] **T45 状态展示组件 EmptyState/Loading/StatusTag/Tag** — `js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `emptyState({icon,text,action})` 统一空状态；`loading(text)` 骨架/转圈二选一且不阻塞操作；`statusTag(status)` 映射 7 种委托状态与 4 种闲置状态颜色；`tag(text,color)` 标签胶囊；全部返回 HTML 字符串 |
  | 关联需求 | FR-G10、FR-G11、FR-C08、FR-M08、FR-F01 |
  | 依赖 | T11、T12 |
  | 验收标准 | 空列表显示统一空状态（含图标与文案）；加载时显示 Loading 且结束后移除；委托 7 状态、闲置 4 状态标签颜色各不相同 |
  | 复杂度 | 简单 |

- [ ] **T46 头像、匿名、认证标识与星级评分** — `js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `avatar(user,{size,anonymous,verified})` 匿名返回「匿」默认头像且不输出姓名/学号；已认证显示勾标识；`starRating(value,{readonly,onChange})` 1~5 星可交互/只读；`userName(user,anonymous)` 匿名返回「匿名用户」 |
  | 关联需求 | FR-F02、FR-M01、FR-C13、FR-G22、AC-03 |
  | 依赖 | T12 |
  | 验收标准 | 匿名帖列表/详情头像均为「匿」且无真实姓名；已认证用户头像带勾；评分组件点击第 4 星显示 4 星，只读模式不可点 |
  | 复杂度 | 简单 |

- [ ] **T47 列表容器 List（分页/下拉刷新/加载更多/空态）** — `js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `list({items,render,page,size,total,onPage,onRefresh,empty})`；首屏渲染当前页；上拉触底加载下一页并追加；下拉刷新回调并重置页码；`total` 为 0 显示空状态；加载中显示 Loading；一次性 `innerHTML` 渲染避免逐条 append |
  | 关联需求 | FR-G10、FR-G11、FR-G13、FR-G20、NFR-P01 |
  | 依赖 | T10、T45 |
  | 验收标准 | 15 条数据默认每页 10 条，上拉后追加至 15；下拉触发一次刷新且不重复请求；空数据只显示空状态；100 条渲染 < 200ms（控制台计时） |
  | 复杂度 | 中等 |

- [ ] **T48 SearchBar 与 FilterBar** — `js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `searchBar({value,placeholder,onSearch})` 回车/点击搜索、300ms 防抖提示；`filterBar({groups,value,onChange})` 支持单选分类/成色/排序、区间输入（价格）；`groups` 配置化以复用于论坛标签、委托分类、闲置成色；筛选变更回写 URL query |
  | 关联需求 | FR-G05、FR-G06、FR-F06、FR-C02、FR-C03、FR-C04、FR-I04、FR-I05、FR-I06 |
  | 依赖 | T13、T43 |
  | 验收标准 | 论坛标签条、委托分类+价格+排序条、闲置分类+成色+排序条均由同一组件渲染；点击筛选后列表与 URL 同步变化；输入关键词回车触发搜索 |
  | 复杂度 | 中等 |

- [ ] **T49 图片选择 ImagePicker** — `js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `imagePicker({max,value,onChange})` 支持选择本地图片转 base64（压缩 ≤200KB）、一键插入占位图、删除已选图、最多 3 张；无图片时详情页使用占位图；选择结果写隐藏字段供提交读取 |
  | 关联需求 | FR-F01、FR-C05、FR-I07、NFR-P03 |
  | 依赖 | T07 |
  | 验收标准 | 发帖/发布委托/发布闲置三处均可选图并预览；超过上限提示且不追加；选中本地大图后 `localStorage` 体积增长 < 200KB/张；删除后预览消失 |
  | 复杂度 | 中等 |

- [ ] **T50 表单字段 FormField 与二次确认 ConfirmDialog** — `js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `formField({label,id,type,value,placeholder,rules,error,options})` 渲染标签+控件+错误位；失焦即时校验、提交前汇总校验；`confirmDialog({title,content,onOk,danger})` 基于 `U.modal`，危险操作按钮标红；删除/取消/支付/退出/重置统一使用 |
  | 关联需求 | FR-G14、FR-G15、FR-G16、FR-G17、FR-G18、AC-19 |
  | 依赖 | T08、T09 |
  | 验收标准 | 学号框输入 7 位失焦显示「需为 8-12 位数字」；必填为空提交被阻止并聚焦首个错误项；删除帖子/取消订单/支付/清空数据均弹二次确认，取消后数据不变 |
  | 复杂度 | 中等 |

- [ ] **T51 时间线 Timeline 与聊天框 ChatBox** — `js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `timeline(steps)` 渲染 `{status,ts,by}` 节点、最新高亮、虚线连接；`chatBox({messages,meId,onSend})` 左右气泡、发送后追加并滚动到底、空输入不发送、禁用状态提示登录 |
  | 关联需求 | FR-C09、FR-C15 |
  | 依赖 | T12 |
  | 验收标准 | 委托详情显示完整状态时间线与时间；发送留言后立即出现在气泡区并滚动到底；刷新后留言仍在；空消息不发送 |
  | 复杂度 | 中等 |

- [ ] **T52 楼中楼评论树 CommentTree** — `js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `commentTree(comments,{meId,onLike,onReply,onDelete})` 递归渲染两层（顶层 + 子回复）；显示作者（匿名帖评论中的匿名处理）、时间、赞数；回复按钮带 `parentId`；仅作者/管理员显示删除；转义所有内容 |
  | 关联需求 | FR-F13、FR-F14、FR-F15、NFR-S02 |
  | 依赖 | T30、T46 |
  | 验收标准 | 含子回复的评论显示缩进层级；点赞后数字即时变化；作者评论显示删除按钮、他人评论不显示；恶意 HTML 内容被转义 |
  | 复杂度 | 中等 |

### 阶段 5：页面层（T53~T76）

- [ ] **T53 登录页** — `js/pages/auth.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 学号+密码表单，回车提交；「演示账号一键登录」主按钮；至少 3 个预置账号快捷切换（20210001/20210002/20210003）；错误提示「学号或密码错误」且不建会话；登录成功按 `redirect` 回跳，无 redirect 去 `#/forum`；页面展示隐私与虚拟数据说明 |
  | 关联需求 | FR-L01、FR-L03、FR-L04、FR-L07、FR-G24、NFR-D03、AC-02、AC-20 |
  | 依赖 | T20、T41、T50 |
  | 验收标准 | 输错密码停留登录页并 Toast 错误；一键登录直接进入论坛且右上角显示铃铛；3 个演示账号均可一键切换；从 `#/mine` 被拦截后登录能回到 `#/mine` |
  | 复杂度 | 中等 |

- [ ] **T54 注册页** — `js/pages/auth.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 姓名、学号、班级、手机号、密码、确认密码字段；学号 8~12 位、手机号 11 位、必填、两次密码一致；学号重复提示「该学号已注册」；注册成功自动登录并跳论坛；错误聚焦首个非法字段 |
  | 关联需求 | FR-L02、FR-L08、FR-G14、FR-G15、FR-G16、AC-02、AC-18 |
  | 依赖 | T20、T50 |
  | 验收标准 | 学号 7 位被阻止并提示；手机号 10 位被阻止；已存在的 20210001 注册被拒绝；合法信息注册后自动登录且「我的」可见新用户 |
  | 复杂度 | 中等 |

- [ ] **T55 论坛列表页** — `js/pages/forum.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 顶部活动通知区展示最新通知帖（含「活动通知」标识）；排序（最新/最热）+ 标签筛选 + 关键词搜索 + 学院入口；帖子卡片显示作者/匿名、时间、标签、摘要、图片、点赞/评论/收藏数；分页/下拉刷新/空状态；访客可浏览，写操作时要求登录 |
  | 关联需求 | FR-F04、FR-F05、FR-F06、FR-F07、FR-F20、FR-F22、FR-F23、FR-G10、FR-G20、AC-01、AC-17 |
  | 依赖 | T27、T44、T45、T47、T48 |
  | 验收标准 | 论坛首屏有 ≥15 条帖子与至少 1 条通知帖；切「最热」顺序变化；点标签只显示该标签；搜索「高数」只留匹配项；空筛选结果出现空状态 |
  | 复杂度 | 中等 |

- [ ] **T56 发帖页（匿名/图片/标签/认证约束）** — `js/pages/forum.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 标题、正文、标签（多选/自定义）、学院选择、图片选择、匿名开关、活动通知开关；匿名开关旁固定提示「匿名仅对其他用户隐藏，发布行为后台实名留痕可追溯」；提交前校验必填/认证/禁言；成功后跳详情并 Toast；AI 预填文案自动填入 |
  | 关联需求 | FR-F01、FR-F02、FR-F03、FR-F25、FR-G23、NFR-S02、AC-03、AC-24 |
  | 依赖 | T28、T47、T49、T50 |
  | 验收标准 | 未认证账号进入发帖被引导认证；匿名发布后列表显示「匿名用户」且后台可查真实作者；未填标题提交被阻止；发布成功跳转详情页 |
  | 复杂度 | 中等 |

- [ ] **T57 帖子详情页（点赞/收藏/评论/编辑/删除/举报）** — `js/pages/forum.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 展示完整正文、图片、作者/匿名、时间、标签、通知标识；点赞/取消、收藏/取消即时更新计数；评论区使用 CommentTree，发表评论与楼中楼回复、评论点赞；作者可编辑（更新 `updatedAt`）/删除（二次确认级联）；非作者可举报；匿名帖顶部展示追溯提示 |
  | 关联需求 | FR-F08、FR-F09、FR-F10、FR-F11、FR-F12、FR-F13、FR-F14、FR-F15、FR-F16、FR-F17、FR-F18、FR-G18、AC-03、AC-19 |
  | 依赖 | T29、T30、T51、T52 |
  | 验收标准 | 点赞后数字 +1 且刷新保持；再点变取消；评论与回复按层级展示；作者删除需二次确认且帖子从列表消失；他人举报后后台待处理 +1 |
  | 复杂度 | 复杂 |

- [ ] **T58 学院专区与活动通知联动** — `js/pages/forum.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 学院分类入口卡片（5 学院图标+名称）；`#/forum/college/:id` 只展示该学院帖子与活动通知；活动通知同时出现在论坛首页通知区、帖子列表与学院专区；通知帖有统一「活动通知」标识；学院筛选可切换 |
  | 关联需求 | FR-F20、FR-F21、FR-F22、FR-F23、FR-F24、AC-17 |
  | 依赖 | T55 |
  | 验收标准 | 进入计算机学院专区仅显示该学院帖子；学院通知在专区与首页通知区均可见；通知帖标识一致；切换学院列表随之变化 |
  | 复杂度 | 中等 |

- [ ] **T59 委托列表页** — `js/pages/commission.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 订单卡片显示标题、分类、价格、发布人、截止时间、状态、封面图；6 分类筛选（无二手闲置）、价格区间、排序（最新/价格/截止）、关键词搜索；分页与空状态；列表固定标注「演示模拟交易，不涉及真实支付」 |
  | 关联需求 | FR-C01、FR-C02、FR-C03、FR-C04、FR-C12、FR-I02、FR-G20、NFR-D06、AC-01、AC-20 |
  | 依赖 | T31、T47、T48 |
  | 验收标准 | 分类条恰好 6 项且无「二手闲置」；价格区间筛选结果全部落在区间；排序价格升序正确；列表可见模拟交易标注 |
  | 复杂度 | 中等 |

- [ ] **T60 发布委托页** — `js/pages/commission.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 标题、描述、分类、期望价格（>0）、截止时间（不能早于当前）、地点、联系方式、图片、是否允许议价；认证与禁言校验；提交后状态「待接单」；模拟交易标注；AI 预填描述 |
  | 关联需求 | FR-C05、FR-C12、FR-C20、FR-M05、NFR-D06、AC-24 |
  | 依赖 | T31、T49、T50 |
  | 验收标准 | 未认证用户被引导认证；价格 0 被阻止；截止时间选过去被阻止；发布成功跳详情且状态为待接单；列表立即可见 |
  | 复杂度 | 中等 |

- [ ] **T61 委托详情与接单申请** — `js/pages/commission.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 展示发布人/接单人信息、价格与交易信息、状态标签、时间线、留言区、举报入口；非发布人在「待接单」显示「我要接单」表单（说明+报价）；发布人显示收到的申请列表并可选定；禁止自接与已有接单人时隐藏/禁用按钮并提示 |
  | 关联需求 | FR-C06、FR-C07、FR-C15、FR-C17、FR-C18、FR-C19、AC-27、AC-28 |
  | 依赖 | T32、T51 |
  | 验收标准 | 发布人看不到「我要接单」；他人申请后发布人看到申请人+报价；选定后状态变「已接单」、申请按钮消失；自己的单强行调接口返回失败 |
  | 复杂度 | 复杂 |

- [ ] **T62 委托状态操作、催单、取消与举报** — `js/pages/commission.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 按角色+状态显示操作按钮（发布人：查看申请/取消/催单/确认验收/打回/互评；接单人：我要接单/开始执行/提交完成/互评）；取消/打回/确认均二次确认；催单发通知给接单人；举报走 Report；操作后刷新详情并 Toast |
  | 关联需求 | FR-C08、FR-C09、FR-C15、FR-C19、FR-G18、AC-19、AC-28 |
  | 依赖 | T33、T61 |
  | 验收标准 | 「已接单」状态接单人看到「开始执行」，执行后变「进行中」；「进行中」发布人看到「催单」且接单人收到通知；取消订单需确认且余额退回；非法角色看不到对应按钮 |
  | 复杂度 | 复杂 |

- [ ] **T63 委托互评界面** — `js/pages/commission.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 「已完成」订单显示互评入口，1~5 星 + 文字；已评价显示评价内容且不可重复；评价后刷新个人主页信用分与评价列表；双方评价均可在详情与主页查看 |
  | 关联需求 | FR-C13、AC-25、AC-06 |
  | 依赖 | T62、T34 |
  | 验收标准 | 未选星点提交提示；评价后详情显示星级与文字；同一方第二次评价入口消失；被评人信用分随之变化 |
  | 复杂度 | 中等 |

- [ ] **T64 我的委托三子页** — `js/pages/commission.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 三个 Tab：我发布的、我接的单、我收藏的；每 Tab 带状态筛选（全部/待接单/已接单/进行中/待验收/已完成/已取消/已过期）；空状态；条目点击回详情；操作入口（催单/确认完成/申请取消）按状态显示 |
  | 关联需求 | FR-C14、FR-C16、AC-06 |
  | 依赖 | T34、T45 |
  | 验收标准 | 三个 Tab 均有种子数据；状态筛选结果只含对应状态；空状态显示正确；点击条目进入对应委托详情 |
  | 复杂度 | 中等 |

- [ ] **T65 闲置列表页（网格）** — `js/pages/goods.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 商品卡片/网格显示封面、标题、售价、原价、成色、分类、交易地点、卖家、收藏数、状态；7 分类 + 5 成色 + 最新/最热/价格排序 + 搜索；分页/下拉刷新/空状态；固定标注模拟交易 |
  | 关联需求 | FR-I01、FR-I03、FR-I04、FR-I05、FR-I06、FR-I16、FR-G20、NFR-D06、AC-01 |
  | 依赖 | T35、T47、T48 |
  | 验收标准 | 桌面宽度为多列网格、手机宽度单列/双列；分类与成色筛选正确；价格排序正确；列表出现模拟交易标注 |
  | 复杂度 | 中等 |

- [ ] **T66 发布闲置页** — `js/pages/goods.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 标题、描述、分类、成色、售价（>0）、原价（可空）、交易地点、联系方式、图片、是否支持小刀；认证与禁言校验；提交后状态「在售」；AI 预填文案 |
  | 关联需求 | FR-I07、FR-I22、FR-M05、AC-24 |
  | 依赖 | T35、T49、T50 |
  | 验收标准 | 未认证被引导认证；售价 0/负数被阻止；发布成功跳详情且状态「在售」；列表首条可见 |
  | 复杂度 | 中等 |

- [ ] **T67 闲置详情、编辑、上下架与举报** — `js/pages/goods.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 展示图片、标题、售价/原价、成色、分类、地点、描述、卖家头像/昵称/认证/信用分、收藏数、状态；卖家看到编辑/下架/重新上架；已售出隐藏编辑并禁止改价；买家可收藏、举报；固定模拟交易标注 |
  | 关联需求 | FR-I08、FR-I17、FR-I19、FR-I21、FR-I16、FR-G22、AC-19 |
  | 依赖 | T35、T26、T46 |
  | 验收标准 | 卖家在售物品可编辑并保存；下架后按钮变「重新上架」；已售出物品无编辑入口；举报后后台出现待处理记录；他人手机号不展示完整值 |
  | 复杂度 | 中等 |

- [ ] **T68 卖家“收到的想要”管理** — `js/pages/goods.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 卖家在详情/我的闲置查看收到的想要列表（买家、留言、时间、状态）；可接受或拒绝；接受后物品变「已预订」，其他申请自动显示「已拒绝」；被接受买家收到通知并可去支付 |
  | 关联需求 | FR-I09、FR-I10、FR-I11、FR-I18、AC-07 |
  | 依赖 | T36、T67 |
  | 验收标准 | 多个想要申请时逐个显示；接受一个后其余自动变已拒绝；物品状态与买家绑定正确；拒绝后申请人收到通知 |
  | 复杂度 | 中等 |

- [ ] **T69 闲置购买与预订支付** — `js/pages/goods.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 在售物品显示「立即购买」与「我想要」；已预订且当前用户为买家显示「支付」；支付前二次确认、余额不足提示；禁止自购；不可支付状态（已售出/已下架/被他人预订）隐藏或禁用支付并提示；成功后状态「已售出」、双方流水更新 |
  | 关联需求 | FR-I12、FR-I13、FR-I14、FR-I15、FR-C10、AC-27、AC-19 |
  | 依赖 | T37、T50、T68 |
  | 验收标准 | 卖家打开自己的物品无购买按钮；他人已预订时当前用户支付被拒；余额不足提示且状态不变；成功后详情显示已售出、卖家钱包增加 |
  | 复杂度 | 复杂 |

- [ ] **T70 我的闲置四子页** — `js/pages/goods.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 四个 Tab：我发布的、我想要的、我买到的、我收藏的；每 Tab 空状态；条目点击回详情；我发布的带状态与上下架/编辑入口；我想要的显示申请状态；我买到的显示订单信息 |
  | 关联需求 | FR-I20、AC-05 |
  | 依赖 | T37、T45 |
  | 验收标准 | 四个 Tab 均可打开；种子账号 u1/u2 至少两个 Tab 有数据；空 Tab 显示空状态；点击条目回对应详情 |
  | 复杂度 | 中等 |

- [ ] **T71 “我的”主页** — `js/pages/mine.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 头部头像/昵称/学号/班级/认证标识/信用分/获赞/关注/粉丝/发布数；8 个数据入口（点赞/关注/粉丝/讨论/委托/收藏/闲置/钱包）；设置区（修改资料/切换账号/清空恢复种子/关于帮助/退出登录）；管理员入口 + 隐藏入口（连续点击版本号 5 次）；隐私与匿名追溯说明；空数据入口显示空状态 |
  | 关联需求 | FR-M01、FR-M07、FR-M08、FR-M09、FR-M11、FR-M12、FR-M14、FR-G24、FR-G23、FR-AD02、AC-04 |
  | 依赖 | T21、T44、T45、T41 |
  | 验收标准 | 头部统计与数据一致（获赞=自己帖子被赞数）；8 个入口全部可点且跳转正确；连续点版本号 5 次显示后台入口；清空数据需二次确认并恢复种子；退出后回登录页 |
  | 复杂度 | 复杂 |

- [ ] **T72 资料编辑与实名认证页** — `js/pages/mine.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `#/mine/profile` 修改姓名/班级/手机号（学号只读），格式校验；`#/mine/verify` 展示认证状态、实名信息表单、「一键用演示资料完成认证」按钮；认证成功后状态变「已认证」；他人主页手机号脱敏规则说明；演示账号密码不在资料修改范围 |
  | 关联需求 | FR-M02、FR-M03、FR-M04、FR-M05、FR-M06、FR-G14、FR-G15、AC-23、AC-24 |
  | 依赖 | T21、T50 |
  | 验收标准 | 手机号 10 位保存被阻止；一键认证后标识变已认证；未认证访问发布页被跳到 `#/mine/verify`；修改资料后刷新保持 |
  | 复杂度 | 中等 |

- [ ] **T73 我的钱包页** — `js/pages/mine.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 余额卡片；收支明细列表（类型、金额正负、关联订单、时间、订单号）；与委托/闲置共用 `transactions`，不另建数据；支持按类型筛选与分页；空状态；金额格式化两位小数 |
  | 关联需求 | FR-M12、FR-C11、AC-26、FR-D04 |
  | 依赖 | T23、T47 |
  | 验收标准 | 钱包余额与 `S.Wallet.balance` 一致；完成一笔委托后出现支出/收入流水；完成一笔闲置交易后出现对应流水；筛选「委托」只显示委托流水 |
  | 复杂度 | 中等 |

- [ ] **T74 我的关注 / 我的粉丝页** — `js/pages/mine.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 列表显示头像、昵称、班级、关注/回关按钮、互关标识；支持搜索昵称与取关；关注/取关后双方计数即时更新；点击头像进他人主页；空状态 |
  | 关联需求 | FR-M10、FR-G21、FR-G22、AC-12 |
  | 依赖 | T22、T46 |
  | 验收标准 | 关注某用户后其粉丝数在对方主页 +1；取关后 -1；互关显示「互关」标识；搜索昵称过滤正确；空列表显示空状态 |
  | 复杂度 | 中等 |

- [ ] **T75 六类数据入口子页** — `js/pages/mine.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `#/mine/:entry` 支持 likes/follows/fans/discuss/commission/collect/goods/wallet；点赞列出点赞过的帖子；讨论列出「我发的+我评论过的」并可跳原帖；委托跳我的委托；收藏按帖子/委托/闲置分组；每页空状态；条目点击跳详情 |
  | 关联需求 | FR-M07、FR-M08、FR-M09、FR-F19、FR-C14、FR-I20、AC-04 |
  | 依赖 | T29、T64、T70 |
  | 验收标准 | 6 个入口均有数据（演示账号）；「我的讨论」含评论过的帖子并可跳回；收藏页三类目标均能跳转；无数据入口显示空状态 |
  | 复杂度 | 中等 |

- [ ] **T76 他人个人主页** — `js/pages/mine.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `#/user/:id` 展示头像、昵称、班级、认证、信用分、关注/粉丝数；学号与手机号脱敏；Tab 展示其公开帖子/委托/闲置/交易评价；关注/取关按钮；不可见其私密数据（钱包、通知） |
  | 关联需求 | FR-M13、FR-G22、NFR-S03、AC-23 |
  | 依赖 | T21、T22、T74 |
  | 验收标准 | 查看他人主页手机号为 `138****5678`；本人查看自己为完整号码；四个内容 Tab 有数据；关注按钮可切换并更新计数 |
  | 复杂度 | 中等 |

### 阶段 6：主应用（T77~T81）

- [ ] **T77 全局布局与 TabBar 常驻** — `js/app.js`、`js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 前台统一骨架：固定 TopBar（标题+返回+搜索入口+铃铛）+ 可滚动内容区（`#app`）+ 固定 TabBar；路由变化只替换内容区；登录/注册页隐藏 TabBar；AI 悬浮入口固定左上角、铃铛固定右上角，均不占 Tab；一级路由高亮对应 Tab |
  | 关联需求 | FR-G01、FR-G02、FR-G03、FR-G04、FR-G27、AC-01 |
  | 依赖 | T44、T53~T76 |
  | 验收标准 | 四个一级页面与各详情页 TopBar/TabBar 均固定；滚动到底部 TabBar 仍可见；详情页返回箭头可用；登录页不显示 TabBar；Tab 切换无整页刷新 |
  | 复杂度 | 复杂 |

- [ ] **T78 通知铃铛与通知中心** — `js/app.js`、`js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 铃铛显示未读数（>99 显示 99+）；点击展开最近 5 条通知下拉，含类型图标、内容、时间；点击条目标记已读并跳转 `refType/refId` 对应详情；「查看全部」进 `#/notifications`；通知中心支持全部已读、按类型筛选、空状态 |
  | 关联需求 | FR-G04、FR-G07、FR-G08、FR-G09、AC-11 |
  | 依赖 | T24、T77 |
  | 验收标准 | 初始未读数与 `S.Notif.unreadCount` 一致；点赞后红点数字 +1；点击通知跳对应帖子/委托/闲置且红点减少；全部已读后红点消失；无通知显示空状态 |
  | 复杂度 | 复杂 |

- [ ] **T79 全局搜索页** — `js/app.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | `#/search?kw=&type=` 四类结果分区（帖子/委托/闲置/用户），关键词用 `U.hl` 高亮；类型筛选、标签/分类筛选；结果条目可跳详情；无结果空状态；搜索框在 TopBar 常驻，输入防抖 300ms |
  | 关联需求 | FR-G05、FR-G06、AC-16 |
  | 依赖 | T38、T48、T77 |
  | 验收标准 | 搜「高数」四类中有数据的均展示且关键词高亮；切换「只看闲置」其余隐藏；点击结果进入对应详情；无结果时显示空状态 |
  | 复杂度 | 中等 |

- [ ] **T80 启动巡检、会话缓存与账号切换** — `js/app.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 启动时调用 `S.Comm.expireCheck()` 并 Toast 提示本次过期数量（0 不提示）；当前用户对象启动缓存一次供 TopBar/TabBar 读取；切换账号/退出时清当前会话上下文、重置页面状态、重新加载通知未读数；切换账号后 AI 会话切到新账号 |
  | 关联需求 | FR-C16、FR-G26、NFR-P01、FR-L05 |
  | 依赖 | T33、T77 |
  | 验收标准 | 存在过期订单时启动后状态变「已过期」且冻结金额退回；切换账号后铃铛未读数、我的页面数据均变为新账号；刷新后仍为切换后的账号；重复启动不重复处理已过期单 |
  | 复杂度 | 中等 |

- [ ] **T81 全局交互一致性（加载/空态/下拉刷新/二次确认）** — `js/app.js`、`js/pages/*.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 所有列表页接入下拉刷新与上拉加载；所有异步/模拟操作显示 Loading 并在结束关闭；所有空列表使用统一空状态；删除/取消/支付/退出/重置统一二次确认；操作后局部刷新或保留滚动位置，避免无谓整页跳转 |
  | 关联需求 | FR-G10、FR-G11、FR-G12、FR-G13、FR-G18、FR-G20、NFR-P01、AC-19 |
  | 依赖 | T47、T50、T77 |
  | 验收标准 | 逐页检查 8 个列表页均有下拉刷新与加载更多；空数据页面统一空态；删除/取消/支付均出现确认框；操作完成有 Toast 反馈 |
  | 复杂度 | 中等 |

### 阶段 7：AI 助手（T82~T87）

- [ ] **T82 AI 悬浮窗与对话界面** — `js/ai.js`、`js/components.js`、`css/pages.css`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 左上角悬浮按钮常驻、不占 Tab；三态切换：收起（仅图标）→ 展开（对话面板）→ 最大化（近全屏）；面板含标题「AI 演示版，可接入华为云盘古大模型」、气泡消息区、快捷问题 chips、输入框、发送按钮、清空会话、关闭；发送后显示 typing 动画并自动滚动到底；移动端键盘弹出时输入区可见 |
  | 关联需求 | FR-A01、FR-A02、FR-A03、FR-G03、AC-08 |
  | 依赖 | T77 |
  | 验收标准 | 任意一级页面均可见 AI 悬浮按钮；展开/最大化/收起三态切换正常；发送消息显示 typing 后出现答案并自动滚到底；面板顶部可见「AI 演示版」标注；不遮挡底部 TabBar |
  | 复杂度 | 复杂 |

- [ ] **T83 校园知识库问答与相关卡片** — `js/ai.js`、`js/store.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 基于 `aiKnowledge` 做关键词命中 + 意图 + 模糊包含打分；覆盖 12 场景；答案可附带相关帖子/委托/闲置跳转卡片（最多 3 张）；未命中给出引导话术；知识库不足时补种子数据而非页面硬编码答案 |
  | 关联需求 | FR-A04、FR-A05、FR-A06、AC-08 |
  | 依赖 | T19、T24、T38 |
  | 验收标准 | 输入「图书馆」返回图书馆相关答案；输入「选课」返回选课答案；答案含可点击的相关内容卡片并能跳详情；连续问 12 场景关键词均有非兜底回答 |
  | 复杂度 | 中等 |

- [ ] **T84 自然语言委托智能筛选** — `js/ai.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 解析分类、时间（今天/明天/周五/上午/下午/晚上）、预算（`预算?\s*(\d+)\s*块?元?以内?`）、地点、关键词；对 `待接单` 委托按五维权重打分：分类 35、价格 25、时间 20、关键词 15、标签 5；总分 <30 不返回；按分降序取 Top3~5；每条附推荐理由；卡片一键跳详情/接单 |
  | 关联需求 | FR-A07、FR-A08、AC-08 |
  | 依赖 | T31、T82 |
  | 验收标准 | 输入「我周五下午没空，想找人帮忙取快递，预算10块以内」返回 3~5 条代取快递且价格 ≤10 的推荐；每条有理由文案；点击卡片进入委托详情；无关需求不返回低分单 |
  | 复杂度 | 复杂 |

- [ ] **T85 反向推荐（我能提供什么服务）** — `js/ai.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 识别「我能/我会/可以提供/想接」等意图；解析能力关键词匹配待接单委托，排除自己发布的单；同时对合适品类生成「委托发布模板」；输出「去接单」「去发布」按钮，分别跳详情与预填发布页 |
  | 关联需求 | FR-A09、AC-08 |
  | 依赖 | T84、T60 |
  | 验收标准 | 输入「我能辅导英语」返回口语/学习辅导类待接单；返回「去接单」「去发布」按钮；去发布跳 `#/commission/new` 且描述已预填；不推荐自己发布的单 |
  | 复杂度 | 中等 |

- [ ] **T86 快捷指令与一键预填** — `js/ai.js`、`js/pages/*.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 支持 `/找委托 <描述>`、`/答疑 <问题>`、`/写帖子文案 <主题>`、`/生成委托描述 <需求>`、`/写闲置文案 <物品>`；文案生成后展示预览与「去发帖/去发布委托/去发布闲置」按钮；通过 `sessionStorage` 预填到对应发布页并自动清空；未知指令返回支持列表 |
  | 关联需求 | FR-A12、AC-09 |
  | 依赖 | T82、T84、T56、T60、T66 |
  | 验收标准 | 5 个指令均能返回内容；点「去发帖」后发帖页标题/正文已填入；点「去发布委托」后描述已填入；点「去发布闲置」后描述已填入；二次进入发布页不重复预填 |
  | 复杂度 | 中等 |

- [ ] **T87 AI 会话隔离、持久化、清空与降级** — `js/ai.js`、`js/components.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 会话按 `campushub_ai_{userId}` 存 localStorage，最多保留 50 条；切换账号加载各自会话；「清空会话」二次确认后仅清当前账号；`CONFIG` 预留 `apiBase/apiKey`，未配置 Key 时强制走本地规则引擎并在 UI 标注；配置 Key 时保留调用入口但默认关闭；刷新后会话恢复 |
  | 关联需求 | FR-A10、FR-A11、FR-A13、FR-A14、FR-V05、NFR-Z01、NFR-Z03、FR-G26 |
  | 依赖 | T82、T83、T84 |
  | 验收标准 | u1 与 u2 会话互不可见；刷新后当前账号历史仍在；清空后仅当前账号为空、另一账号保留；未配置 Key 时所有问题均由本地引擎回答；`localStorage` 中存在 `campushub_ai_u1` 键 |
  | 复杂度 | 中等 |

### 阶段 8：后台管理（T88~T94）

- [ ] **T88 后台鉴权与布局** — `js/admin.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 未登录/非管理员显示登录视图；`S.Admin.login` 校验 `isAdmin`；登录后左侧栏（数据看板/内容审计/用户管理/订单管理/举报处理/审计日志）+ 右侧内容区；顶部显示管理员与退出；桌面双栏、窄屏可折叠；每次切换视图前再校验管理员 |
  | 关联需求 | FR-AD01、FR-AD02、FR-AD11、AC-20 |
  | 依赖 | T39、T02 |
  | 验收标准 | admin/admin123 登录成功；普通账号 20210001 登录被拒并清会话；六个菜单均可切换；退出后回到登录视图并清会话 |
  | 复杂度 | 中等 |

- [ ] **T89 内容审计与匿名追溯** — `js/admin.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 三 Tab：帖子/评论/闲置；匿名项展示真实作者姓名、学号、班级、手机号、发布时间；支持按真实姓名/学号关键词检索与状态筛选；操作删除帖子/删除评论/下架闲置，均二次确认并写审计日志；刷新后列表反映前台最新变化 |
  | 关联需求 | FR-AD03、FR-AD04、FR-AD05、FR-AD06、FR-AD10、NFR-S02、NFR-S04、AC-03、AC-14 |
  | 依赖 | T28、T35、T39 |
  | 验收标准 | 匿名帖审计行显示真实姓名+手机号；按学号搜索准确命中；删除帖子后前台消失、审计日志新增；下架闲置后前台状态「已下架」 |
  | 复杂度 | 复杂 |

- [ ] **T90 用户管理** — `js/admin.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 用户列表显示头像、姓名、学号、班级、认证状态、信用分、发布数、被举报数；按关键词/认证状态筛选；查看实名资料（完整手机号）；禁言/启用（二次确认+留痕）；处理该用户相关举报；被禁言用户前台写操作被拦截 |
  | 关联需求 | FR-AD07、FR-AD10、NFR-S04、AC-13 |
  | 依赖 | T26、T39 |
  | 验收标准 | 列表 8 个用户；禁言后该用户发帖/评论/接单被拒；启用后恢复；处理举报后状态变已处理并留痕；认证状态筛选正确 |
  | 复杂度 | 中等 |

- [ ] **T91 订单管理** — `js/admin.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 展示全部委托订单、闲置交易与资金流水；字段含订单号、标题、双方身份、状态、金额、时间；按类型/状态筛选；异常订单支持强制取消/退款（二次确认+写流水+审计留痕）；只读展示不硬编码 |
  | 关联需求 | FR-AD08、FR-AD10、FR-C10、FR-D04 |
  | 依赖 | T23、T33、T37、T39 |
  | 验收标准 | 委托与闲置订单均可查看；订单号/金额/双方与前台一致；强制取消后状态更新、冻结金额退回、审计日志新增；类型/状态筛选正确 |
  | 复杂度 | 复杂 |

- [ ] **T92 数据看板** — `js/admin.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 统计卡：用户数、帖子数、委托数、闲置数、累计成交金额；热门标签 Top10（CSS 柱状图）；委托状态分布与闲置状态分布（CSS 饼图/环形，纯 CSS 或 conic-gradient）；数据实时从 Store 聚合，刷新后变化；空数据不外显 NaN |
  | 关联需求 | FR-AD09、AC-15、FR-D04 |
  | 依赖 | T39 |
  | 验收标准 | 五项统计与 Store 计数一致；热门标签按次数降序显示至少 8 个；状态分布图各扇区之和等于总数；新增一条帖子后刷新看板数字 +1；无 NaN/Infinity |
  | 复杂度 | 复杂 |

- [ ] **T93 审计日志页** — `js/admin.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 列表展示时间、操作类型、操作对象、操作人、详情；支持按操作类型筛选与分页；敏感操作（匿名追溯/删除/禁言/举报处理/强制退款）必须落日志；日志只增不改 |
  | 关联需求 | FR-AD10、NFR-S04、AC-13、AC-14 |
  | 依赖 | T39、T89、T90 |
  | 验收标准 | 完成一次删除、一次禁言、一次举报处理后日志新增 3 条；类型筛选正确；分页正确；日志内容含操作人与时间 |
  | 复杂度 | 中等 |

- [ ] **T94 后台入口与权限拦截** — `js/pages/mine.js`、`js/admin.js`
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 「我的」设置区提供管理员入口（仅 `isAdmin` 可见）+ 隐藏入口（连续点击版本号 5 次）；`admin.html` 每次操作前校验当前会话 `isAdmin`；非管理员直接输入 `admin.html` 地址被拒绝；退出后台不影响前台会话策略需明确（共用会话则退出即退出前台），并在 README 说明 |
  | 关联需求 | FR-AD01、FR-AD02、FR-AD11、AC-13 |
  | 依赖 | T88、T71 |
  | 验收标准 | 管理员「我的」页显示后台入口；普通用户无入口且连点 5 次无反应；普通用户打开 `admin.html` 显示拒绝/登录页；在后台删除操作前若会话被切换则被拦截 |
  | 复杂度 | 中等 |

### 阶段 9：联调与验收（T95~T104）

- [ ] **T95 AC-01~AC-04 走查（四 Tab / 登录注册 / 匿名追溯 / 我的六入口）**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 逐条执行 AC-01~AC-04：四 Tab 进入并展示内容；注册/登录/一键登录/切换；匿名发帖前后台追溯；我的点赞/关注/粉丝/讨论/委托/收藏六入口均有数据；记录截图与结果 |
  | 关联需求 | AC-01、AC-02、AC-03、AC-04、FR-G01、FR-G02、FR-L01~L08、FR-F02、FR-F03、FR-M07 |
  | 依赖 | T77、T56、T71、T75、T89 |
  | 验收标准 | 四项 AC 全部通过并留档；任意一项失败则回退对应任务修复后重测 |
  | 复杂度 | 中等 |

- [ ] **T96 AC-05~AC-07 走查（我的闲置 / 委托全流程 / 闲置全流程）**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 我的闲置四子页可用；委托：发布→换账号接单→发布人选人→开始→提交→确认→互评；闲置：发布→换账号想要→卖家接受→买家支付→已售出；校验钱包流水与通知同步 |
  | 关联需求 | AC-05、AC-06、AC-07、FR-C01~C14、FR-I01~I20 |
  | 依赖 | T64、T70、T61、T62、T68、T69 |
  | 验收标准 | 两条全流程均走通且状态、余额、流水、通知一致；流程中断点能给出明确提示而非静默失败 |
  | 复杂度 | 复杂 |

- [ ] **T97 AC-08~AC-09 走查（AI 筛选 / 快捷指令）**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 自然语言描述返回 Top3~5 推荐及理由；5 个快捷指令均可用并预填发布页；AI 会话刷新保持、切号隔离；浏览器 DevTools Performance 记录响应时间 |
  | 关联需求 | AC-08、AC-09、FR-A01~A14、NFR-P02 |
  | 依赖 | T82、T84、T86、T87 |
  | 验收标准 | 推荐列表 3~5 条且与需求相关；5 个指令全部生效；单次回复 <2s；会话切换与刷新行为正确 |
  | 复杂度 | 中等 |

- [ ] **T98 AC-10~AC-12 走查（刷新持久化 / 消息红点 / 关注粉丝数）**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 发帖/委托/闲置/交易/会话后刷新逐项核对；触发点赞/评论/接单/状态变化/预订/售出并核对红点与未读数；关注/取关后双方计数；关闭浏览器重开验证 |
  | 关联需求 | AC-10、AC-11、AC-12、NFR-D05、FR-G07~G09、FR-G21 |
  | 依赖 | T78、T80、T74 |
  | 验收标准 | 刷新与重启浏览器后数据不变；7 类事件均生成通知且未读数正确；关注/取关双方计数瞬时正确 |
  | 复杂度 | 中等 |

- [ ] **T99 AC-13~AC-15 走查（后台举报 / 内容审计 / 数据看板）**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 前台举报→后台待处理→处理并留痕；后台查看匿名真实作者、删除帖子/评论、下架闲置；看板统计与 Store 一致；核对审计日志新增条目 |
  | 关联需求 | AC-13、AC-14、AC-15、FR-AD03~AD10 |
  | 依赖 | T89、T90、T91、T92、T93 |
  | 验收标准 | 三项 AC 通过；举报状态、删除结果、看板数字、审计日志四处互相印证 |
  | 复杂度 | 中等 |

- [ ] **T100 AC-16~AC-19 走查（全局搜索 / 学院专区 / 表单校验 / 二次确认）**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 搜索四类结果+高亮+筛选；学院专区与通知同步；学号/手机号/必填/价格校验；删除/取消/支付/退出/重置二次确认；逐项记录 |
  | 关联需求 | AC-16、AC-17、AC-18、AC-19、FR-G05/G06/G14~G18、FR-F20~F24 |
  | 依赖 | T58、T79、T50 |
  | 验收标准 | 四项 AC 通过；校验错误文案含字段名；取消二次确认后数据不变 |
  | 复杂度 | 中等 |

- [ ] **T101 AC-20~AC-22 走查（零依赖 / README / 种子数据）**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 断网环境双击两个 HTML 运行；按 README 启动静态服务并访问；核对账号、目录、演示脚本；核对种子数量与虚构性；检查是否存在外部请求 |
  | 关联需求 | AC-20、AC-21、AC-22、NFR-D01~D04、NFR-Z01/Z02 |
  | 依赖 | T106、T107 |
  | 验收标准 | 断网可完整演示；Network 无外部请求；README 步骤可复现；种子数量达标且无真实个人信息 |
  | 复杂度 | 简单 |

- [ ] **T102 AC-23~AC-25 走查（手机号脱敏 / 实名约束 / 信用分）**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 他人主页手机号脱敏、本人/管理员完整；未认证发布/接单被拦截并能一键认证；委托互评后信用分更新并展示；后台可看完整手机号 |
  | 关联需求 | AC-23、AC-24、AC-25、NFR-S03、FR-M03~M06 |
  | 依赖 | T72、T76、T63、T89 |
  | 验收标准 | 三项 AC 通过；脱敏格式统一 `138****5678`；信用分变化可在个人主页与评价区看到 |
  | 复杂度 | 中等 |

- [ ] **T103 AC-26~AC-28 走查（钱包共用 / 禁止自接自购 / 状态机）**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 钱包与委托/闲置共用 transactions；自己不能接自己的委托、不能买自己的闲置；委托 7 状态按合法路径全部走通，非法迁移被拒；检查冻结/退款/结算余额 |
  | 关联需求 | AC-26、AC-27、AC-28、FR-C08~C11、FR-I14/I15 |
  | 依赖 | T73、T33、T37 |
  | 验收标准 | 三项 AC 通过；7 状态至少各出现一次；非法操作返回明确提示；钱包流水与订单金额一致 |
  | 复杂度 | 复杂 |

- [ ] **T104 六大端到端流程走查与 NFR 抽查**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 按 3 分钟演示脚本完整走查：①委托全流程 ②闲置全流程 ③匿名发布→后台追溯 ④AI 自然语言筛选 ⑤刷新/重开持久化 ⑥后台举报处理；同步抽查性能（切换 <1s、搜索/AI <2s、存储 <5MB）、兼容（375/768/1440 宽度）、安全（XSS 输入转义、脱敏、审计）、可维护（@api 注释、中文注释） |
  | 关联需求 | AC-01~AC-28、NFR-P01~P03、NFR-C01~C03、NFR-S01~S05、NFR-Z01~Z03、NFR-M01~M03、NFR-D01~D06 |
  | 依赖 | T95~T103 |
  | 验收标准 | 六流程零阻塞完成；Performance 面板切换 <1s、AI/搜索 <2s；三档宽度无错位；在帖子里输入 `<script>alert(1)</script>` 不执行；`localStorage` 体积 <5MB；检查结果记入验收表 |
  | 复杂度 | 复杂 |

### 阶段 10：交付检查（T105~T109）

- [ ] **T105 占位符、TODO 与省略扫描**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 全仓库扫描「TODO」「FIXME」「此处省略」「自行实现」「待补充」「...」占位；扫描空函数体与 `alert` 调试代码；扫描注释掉的整段实现；清理临时文件与备份文件 |
  | 关联需求 | FR-V01、FR-V02、FR-V05、FR-V06、FR-V08、FR-V09 |
  | 依赖 | T95~T104 |
  | 验收标准 | `grep -RniE "TODO|FIXME|此处省略|自行实现|待补充" --include=*.js --include=*.html --include=*.css .` 仅命中 0 条（文档说明性文字除外）；无调试 `alert`；无 `_doc.*` 等临时文件 |
  | 复杂度 | 简单 |

- [ ] **T106 运行、资源与控制台错误检查**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 清空 localStorage 冷启动两个入口；遍历 22 条路由；逐个点击主要按钮；检查 Console error/warn、Network 404、未捕获 Promise；检查 file:// 与 `python -m http.server` 两种方式；核对 `localStorage` 键名 |
  | 关联需求 | FR-V02、NFR-D01、NFR-D02、NFR-Z01 |
  | 依赖 | T105 |
  | 验收标准 | 冷启动 Console 0 error；22 条路由 0 404；两种启动方式功能一致；`campushub_db_v1` 与 `campushub_session` 键存在且结构正确 |
  | 复杂度 | 中等 |

- [ ] **T107 README 完整化（含不一致说明）**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 补齐项目说明、两种启动方式、演示账号与管理员密码、四界面功能清单、后台入口、目录树、3 分钟演示脚本、隐私与模拟交易声明；新增「与需求文档不一致之处及原因」章节（逐条说明）；新增常见问题（清空数据、本地存储、静态服务） |
  | 关联需求 | FR-V03、FR-V07、FR-V09、NFR-D02、NFR-D03、FR-G24 |
  | 依赖 | T105、T106 |
  | 验收标准 | 新用户仅读 README 可完成启动与演示；账号表与种子一致；3 分钟脚本与实际界面逐句对应；不一致章节至少覆盖已知实现取舍 |
  | 复杂度 | 中等 |

- [ ] **T108 目录树、注释与 @api 预留核对**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 输出最终目录树并与 README 一致；每个 JS 文件有职责头注释；关键业务（状态机/钱包/匿名/AI 打分）有中文注释；12 个 service 的公开方法带 `// @api: METHOD /path`；无反向依赖（service 不依赖 pages） |
  | 关联需求 | FR-V04、FR-V07、NFR-M01、NFR-M02、NFR-M03 |
  | 依赖 | T107 |
  | 验收标准 | 目录树与 README 完全一致；`grep -c "@api:" js/service.js` ≥ 12；状态机/钱包/AI 打分三处有中文注释；`grep -n "Pages\." js/service.js` 无命中 |
  | 复杂度 | 简单 |

- [ ] **T109 最终演示彩排与交付签收**
  | 字段 | 内容 |
  |---|---|
  | 关键实现要点 | 使用全新浏览器配置（或清空存储）按比赛脚本完整彩排两遍；记录耗时与卡点；确认 8 用户/15 帖/12 委托/12 闲置/30 知识库/3 演示账号齐备；确认管理员入口与密码；形成签收记录 |
  | 关联需求 | FR-V01~V09、NFR-D03~D06、AC-01~AC-28 |
  | 依赖 | T106、T107、T108 |
  | 验收标准 | 两遍彩排均 ≤3 分钟且无阻塞；所有演示数据齐备；签收表逐项勾选；无遗留 TODO 与临时文件 |
  | 复杂度 | 简单 |

---

## 3. 任务依赖关系图

### 3.1 阶段级依赖

```mermaid
flowchart TD
  A[阶段0 工程骨架 T01-T05] --> B[阶段1 工具与样式 T06-T13]
  B --> C[阶段2 数据层 T14-T19]
  C --> D[阶段3 服务层 T20-T39]
  D --> E[阶段4 路由与组件 T40-T52]
  E --> G[阶段5 页面层 T53-T76]
  D --> H[阶段6 主应用 T77-T81]
  G --> H
  G --> I[阶段7 AI 助手 T82-T87]
  H --> I
  C --> J[阶段8 后台 T88-T94]
  D --> J
  G --> J
  I --> K[阶段9 联调验收 T95-T104]
  J --> K
  K --> L[阶段10 交付检查 T105-T109]
```

### 3.2 关键路径（不可并行）

```
T01 → T14 → T15 → T16 → T20 → T31 → T32 → T33 → T34 → T61 → T62 → T69 → T96 → T104 → T105 → T106 → T107 → T109
```

说明：字段统一（T14）是全部页面与服务的前置条件；委托状态机（T33）与钱包（T23）是委托/闲置两条交易流程的共同基础；页面详情与状态操作（T61/T62/T69）完成后才能进行 AC-06/AC-07 全流程验收；验收通过后才能进入交付检查。

### 3.3 可并行工作流

| 工作流 | 任务序列 | 可并行时点 |
|---|---|---|
| 论坛流 | T27→T28→T29→T30→T55→T56→T57→T58 | 服务层 T27 完成后 |
| 委托流 | T31→T32→T33→T34→T59→T60→T61→T62→T63→T64 | 钱包 T23 完成后 |
| 闲置流 | T35→T36→T37→T65→T66→T67→T68→T69→T70 | 钱包 T23 完成后 |
| 我的流 | T21→T22→T71→T72→T73→T74→T75→T76 | 认证与关注服务完成后 |
| AI 流 | T82→T83→T84→T85→T86→T87 | 页面框架 T77 与 T84 后 |
| 后台流 | T88→T89→T90→T91→T92→T93→T94 | 服务 T39 完成后 |

### 3.4 依赖约束要点

1. **T14 必须最先完成**：字段口径不统一会导致后续所有页面返工，禁止先写页面后改字段。
2. **T23 必须先于 T32/T33/T37**：钱包冻结/结算/退款未就绪时，委托与闲置交易只能做“假扣款”，验收必然失败。
3. **T33 必须先于 T61/T62**：状态机服务未完成时详情页按钮无法映射。
4. **T77 必须先于 T78/T79/T82**：全局布局未固定时，铃铛、搜索、AI 面板会遮挡内容。
5. **T40/T41 必须先于全部页面**：页面渲染函数依赖路由注册与 `ctx` 结构。
6. **T95~T104 必须串行执行**：验收失败需回退修复，不能带缺陷进入交付。

---

## 4. 验收与联调任务

### 4.1 28 条验收标准映射

| AC | 验收项 | 验证步骤（摘要） | 承担任务 |
|---|---|---|---|
| AC-01 | 四 Tab 可进入 | 逐个点击论坛/委托/闲置/我的，均有真实内容 | T77、T95 |
| AC-02 | 注册登录可用 | 新注册→退出→学号登录→一键登录→切换账号 | T53、T54、T95 |
| AC-03 | 匿名发帖可追溯 | 匿名发帖→前台显示匿名→后台查看真实作者 | T56、T89、T95 |
| AC-04 | 我的六入口有数据 | 点赞/关注/粉丝/讨论/委托/收藏逐一有数据 | T71、T75、T95 |
| AC-05 | 我的闲置可用 | 四子页均可打开并有数据/空态 | T70、T96 |
| AC-06 | 委托全流程走通 | 发布→接单→选人→开始→提交→确认→互评 | T61~T64、T96 |
| AC-07 | 闲置全流程走通 | 发布→想要→接受→支付→已售出 | T68、T69、T96 |
| AC-08 | AI 筛选委托可用 | 自然语言→Top3~5 卡片+理由 | T82、T84、T97 |
| AC-09 | AI 快捷指令可用 | 5 指令→内容→预填发布页 | T86、T97 |
| AC-10 | 刷新数据不丢失 | 操作后刷新、关浏览器重开逐项核对 | T80、T98 |
| AC-11 | 消息红点可用 | 7 类事件→通知→未读数→点击已读 | T78、T98 |
| AC-12 | 关注粉丝数可用 | 关注/取关双方计数变化 | T74、T98 |
| AC-13 | 后台举报处理可用 | 举报→待处理→处理→审计日志 | T26、T90、T93、T99 |
| AC-14 | 后台内容审计可用 | 匿名真实作者、删帖/删评/下架 | T89、T99 |
| AC-15 | 后台数据看板可用 | 五项统计+热门标签+状态分布 | T92、T99 |
| AC-16 | 全局搜索可用 | 四类结果+高亮+筛选 | T79、T100 |
| AC-17 | 学院专区可用 | 学院入口/专区/通知同步/标识 | T58、T100 |
| AC-18 | 表单校验可用 | 学号 8-12 位/手机 11 位/必填/价格>0 | T50、T100 |
| AC-19 | 二次确认可用 | 删除/取消/支付均弹确认 | T50、T62、T100 |
| AC-20 | 零依赖运行 | 断网双击两个 HTML + 静态服务 | T01、T101 |
| AC-21 | README 完整 | 说明/命令/账号/功能/后台/演示脚本 | T107、T101 |
| AC-22 | 种子数据完整 | 8 用户/15 帖/12 委托/12 闲置/知识库 | T16~T19、T101 |
| AC-23 | 手机号脱敏 | 他人主页脱敏、本人/管理员完整 | T21、T76、T102 |
| AC-24 | 实名认证约束 | 未认证发布/接单被拦→一键认证 | T72、T102 |
| AC-25 | 信用分影响 | 互评后信用分更新并展示 | T63、T102 |
| AC-26 | 钱包交易共用 | 钱包流水与委托/闲置同源 | T23、T73、T103 |
| AC-27 | 禁止自接自购 | 自接委托/自购闲置被拒 | T32、T37、T103 |
| AC-28 | 状态机完整 | 7 状态合法路径 + 非法迁移被拒 | T33、T103 |

### 4.2 端到端走查任务（T104 展开）

| 流程 | 操作脚本 | 通过标志 |
|---|---|---|
| ① 委托全流程 | u1 发布 10 元取快递 → u2 申请 → u1 选定 → u2 开始 → u2 提交 → u1 确认 → 双方互评 | 状态时间线 5 节点、u1 余额 -10、u2 +10、流水 2 笔、双方收到通知 |
| ② 闲置全流程 | u1 发布闲置 → u2 想要 → u1 接受（其他申请自动拒绝）→ u2 支付 | 状态「已售出」、u2 -售价、u1 +售价、流水 2 笔、u2 收到接受通知 |
| ③ 匿名追溯 | u1 匿名发帖 → u2 查看显示匿名 → admin 在后台查看真实姓名/学号/班级/手机号 | 前台零泄漏、后台四要素齐全、审计日志有记录 |
| ④ AI 筛选 | 输入「我周五下午想找人取快递，预算10块以内」 | 返回 3~5 条代取快递且价格 ≤10，含理由，可跳详情 |
| ⑤ 刷新持久化 | 发帖/下单/支付/聊天后刷新 + 关闭浏览器重开 | 数据、会话、未读数、AI 历史均保持 |
| ⑥ 后台举报处理 | u2 举报帖子 → admin 登录 → 举报列表 → 处理 → 审计日志 | 状态「已处理」、处理人与时间正确、日志新增 |

### 4.3 非功能抽查任务（T104 内执行）

| 类别 | 检查方法 | 通过标准 |
|---|---|---|
| 性能 | DevTools Performance / 手动计时 | Tab 切换 <1s、列表渲染 <1s、搜索/AI <2s、存储 <5MB |
| 兼容 | 375px / 768px / 1440px + 微信 UA 模拟 | 无横向滚动、无遮挡、触控目标 ≥44px |
| 安全 | 输入 `<script>alert(1)</script>`、查看他人手机号、检查外部请求 | 不执行脚本、手机号脱敏、无外部请求、敏感操作有日志 |
| 可维护 | 查看目录/注释/@api 标记 | 分层清晰、关键逻辑有中文注释、12 个 service 有 @api |
| 可演示 | 断网双击 + 3 分钟脚本 | 全流程无阻塞、数据完整、无控制台错误 |

---

## 5. 需求覆盖矩阵

### 5.1 按模块覆盖

| 需求模块 | 条数 | 覆盖任务 | 覆盖情况 |
|---|---|---|---|
| FR-G 全局通用（FR-G01~G27） | 27 | T06~T13、T24、T38、T40~T52、T77~T81、T84、T91 | 全覆盖 |
| FR-L 登录注册（FR-L01~L08） | 8 | T20、T53、T54、T80 | 全覆盖 |
| FR-F 论坛（FR-F01~F25） | 25 | T17、T27~T30、T52、T55~T58 | 全覆盖 |
| FR-C 委托（FR-C01~C20） | 20 | T18、T23、T31~T34、T59~T64 | 全覆盖 |
| FR-I 闲置（FR-I01~I22） | 22 | T19、T23、T35~T37、T65~T70 | 全覆盖 |
| FR-M 我的（FR-M01~M14） | 14 | T21、T22、T71~T76、T73 | 全覆盖 |
| FR-A AI 助手（FR-A01~A14） | 14 | T82~T87 | 全覆盖 |
| FR-AD 后台（FR-AD01~AD11） | 11 | T26、T39、T88~T94 | 全覆盖 |
| FR-D 数据模型（FR-D01~D07） | 7 | T14~T19、T39、T73 | 全覆盖 |
| FR-V 交付验收（FR-V01~V09） | 9 | T01~T05、T105~T109 | 全覆盖 |
| NFR-P 性能（3） | 3 | T10、T47、T81、T104 | 全覆盖 |
| NFR-C 兼容（3） | 3 | T13、T104 | 全覆盖 |
| NFR-S 安全（5） | 5 | T07、T17、T26、T28、T89、T90、T93、T102、T104 | 全覆盖 |
| NFR-D 可演示（6） | 6 | T05、T15、T16~T19、T53、T101、T109 | 全覆盖 |
| NFR-Z 零依赖（3） | 3 | T01、T87、T101 | 全覆盖 |
| NFR-M 可维护（3） | 3 | T03、T14、T108 | 全覆盖 |
| AC 验收标准（28） | 28 | T95~T104 | 全覆盖 |

> 口径说明：requirements.md 统计表自报 209 条（FR 157 + NFR 23 + AC 28 = 208），存在 1 条统计口径差；本规划按文档实际条目逐项映射，未遗漏任何 FR/NFR/AC 编号。

### 5.2 易遗漏需求专项核对

| 需求 | 落点任务 | 核对方式 |
|---|---|---|
| FR-G13 下拉刷新 | T10、T47、T81 | 移动端模拟下拉触发 |
| FR-G20 排序+分页 | T10、T27、T31、T35、T47 | URL 带 `sort/page` 复现 |
| FR-G26 切换账号清上下文 | T20、T80、T87 | 换号后通知/AI/我的数据变化 |
| FR-G27 顶/底栏常驻 | T13、T44、T77 | 滚动到底部观察 |
| FR-F03 匿名真实作者留存 | T14、T17、T28、T89 | 前台匿名 + 后台实名 |
| FR-F22 活动通知三处同步 | T17、T27、T58 | 首页通知区/列表/专区 |
| FR-C11 订单号与流水 | T23、T33、T73 | 钱包流水含同 `orderNo` 两笔 |
| FR-C16 过期自动标记 | T33、T80 | 启动巡检 + 退款 |
| FR-I11 接受预订自动拒绝其他 | T36、T68 | 多想要申请场景 |
| FR-I19 已售出禁改价 | T35、T67 | 接口 + UI 双重拦截 |
| FR-A10/A11 大模型预留与降级 | T87 | 无 Key 全走本地引擎 |
| FR-A13/A14 会话隔离与清空 | T87 | 两账号互不可见 |
| FR-AD04 后台实名追溯 | T39、T89 | 匿名帖显示四要素 |
| FR-AD10 敏感操作留痕 | T26、T39、T89~T93 | 日志逐条核对 |
| NFR-P03 存储容量 | T07、T49、T104 | `U.estimateSize()` <1MB |
| NFR-S02 匿名后台留痕 | T14、T28、T89 | 数据层 authorId + 后台 |
| NFR-M03 REST 预留 | T03、T108 | `@api` 注释 ≥12 处 |

---

## 6. 交付检查清单

> 以下检查在 T105~T109 中逐项执行，全部勾选后方可交付。

- [ ] 无占位符：`TODO`、`FIXME`、`此处省略`、`自行实现`、`待补充` 均为 0 条
- [ ] 无空实现：所有 service 方法有真实逻辑，无 `return null` 占位
- [ ] 无调试残留：无 `alert(`、`console.log` 调试输出（必要的错误日志除外）
- [ ] 无临时文件：`_doc.xml`、`_doc.txt`、`_srv.ps1`、备份文件已清理
- [ ] 无外部依赖：无 CDN、无外链图片、无 `fetch` 外部地址
- [ ] 可直接运行：断网双击 `index.html` 与 `admin.html` 均正常
- [ ] 静态服务可运行：`python -m http.server 8000` 后访问正常
- [ ] 无控制台错误：冷启动与 22 条路由遍历 Console 0 error
- [ ] 无资源 404：Network 面板无红色失败请求
- [ ] 种子数据完整：8 用户、15 帖子、≥20 评论、12 委托（6 分类 7 状态）、12 闲置（7 分类 4 状态）、≥30 AI 知识、8 钱包
- [ ] 数据虚构：所有姓名/学号/手机号均为虚构号段，无真实个人信息
- [ ] 演示账号可用：admin/admin123 + 20210001~20210007/123456
- [ ] 四界面功能齐备：论坛/委托/闲置/我的逐项对照需求清单
- [ ] 后台四模块齐备：内容审计/用户管理/订单管理/数据看板 + 审计日志
- [ ] README 完整：说明、启动、账号、功能、目录、演示脚本、不一致说明
- [ ] 目录结构一致：README 目录树与磁盘实际一致
- [ ] 字段口径统一：全仓库仅一套字段命名，无 `undefined` 展示
- [ ] 注释完整：每文件职责注释、状态机/钱包/AI 打分中文注释、12 个 service `@api`
- [ ] 样式统一：浅紫/米白、圆角卡片、四种状态色、统一图标
- [ ] 响应式通过：375/768/1440 三档无错位，TopBar/TabBar 常驻
- [ ] 性能达标：切换 <1s、搜索/AI <2s、localStorage <5MB
- [ ] 28 条 AC 全绿：T95~T103 验收表全部勾选
- [ ] 六流程走查通过：委托/闲置/匿名/AI/持久化/后台举报
- [ ] 演示彩排通过：两遍均 ≤3 分钟且无阻塞

### 6.1 交付签收记录

| 项目 | 负责人 | 日期 | 结果 | 备注 |
|---|---|---|---|---|
| 代码完成度（T01~T94） |  |  |  |  |
| 验收通过（T95~T104） |  |  |  |  |
| 交付检查（T105~T109） |  |  |  |  |
| 最终签收 |  |  |  |  |

---

## 7. 任务统计

| 阶段 | 任务区间 | 数量 | 占比 | 主要产出 |
|---|---|---|---|---|
| 阶段 0 工程骨架 | T01~T05 | 5 | 4.6% | 两个入口、目录与 README 骨架 |
| 阶段 1 工具与样式 | T06~T13 | 8 | 7.3% | utils 全套 + 两套 CSS |
| 阶段 2 数据层 | T14~T19 | 6 | 5.5% | 统一 schema + 完整种子 |
| 阶段 3 服务层 | T20~T39 | 20 | 18.3% | 12 个 service |
| 阶段 4 路由与组件 | T40~T52 | 13 | 11.9% | 22 路由 + 18 组件 |
| 阶段 5 页面层 | T53~T76 | 24 | 22.0% | 5 大页面群 |
| 阶段 6 主应用 | T77~T81 | 5 | 4.6% | 全局布局/通知/搜索/巡检 |
| 阶段 7 AI 助手 | T82~T87 | 6 | 5.5% | 对话/知识库/打分/指令 |
| 阶段 8 后台管理 | T88~T94 | 7 | 6.4% | 审计/用户/订单/看板/日志 |
| 阶段 9 联调验收 | T95~T104 | 10 | 9.2% | 28 条 AC + 六流程 |
| 阶段 10 交付检查 | T105~T109 | 5 | 4.6% | 零占位、可运行、README |
| **合计** | **T01~T109** | **109** | **100%** | 可演示的完整双端应用 |

复杂度分布：简单 21 个、中等 66 个、复杂 22 个。建议执行顺序严格按编号，复杂任务（T12、T14、T18、T19、T23、T32、T33、T37、T57、T61、T62、T71、T77、T78、T82、T84、T89、T91、T92、T96、T103、T104）预留充足时间并优先安排联调。

---

> 本文档为编码阶段的唯一执行清单。每完成一个任务，请将对应 `- [ ]` 改为 `- [x]` 并补齐验收记录；未通过验收标准不得勾选。任务范围之外的优化不得删减任何需求点（FR-V08）。