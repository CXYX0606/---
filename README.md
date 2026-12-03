# 校园帮 CampusHub · 项目说明

> 校园内「问答论坛 + 任务委托交易 + 闲置出物 + AI 助手」一体化平台。
> 一套前端代码，**双模式运行**：未配置后端时降级为纯本地离线版（localStorage），配置后自动切换为 Supabase 在线多用户版。

| 项 | 说明 |
|----|------|
| 技术栈 | 原生 HTML / CSS / JavaScript (ES6+) + Supabase（Postgres + Auth + Edge Functions + RLS） |
| 运行时依赖 | **零** npm 包、零构建工具，双击 `index.html` 即可运行 |
| 后端 | Supabase 项目 `khgzgdceshssmhjokdea`（已接入，含 RLS + RPC） |
| 当前版本 | `p0`（见 `js/config.js` 中 `version`） |
| 双发布 | Netlify 部署主站 + GitHub Pages 文档站，`sync-to-github.bat` 一键同步 |

---

## 1. 快速开始

### 1.1 离线模式（最简，3 步）

1. 解压交付包至任意目录
2. 双击 `index.html`（前台）或 `admin.html`（后台）
3. 用演示账号登录（见 §4）

> 采用 hash 路由（`#/forum` 等），`file://` 双击不会 404，无需联网。

### 1.2 在线模式（已预配置）

`js/config.js` 已填入 Supabase 项目地址与 anon key，前端会自动识别环境：

- `localhost / 127.0.0.1` → `dev`
- `*.github.io / *.pages.dev / *.netlify.app` 及其他域名 → `prod`

直接双击 `index.html` 或部署到任一静态托管即可走在线模式，数据走 Supabase，多设备共享。

### 1.3 本地服务器（可选）

```bash
python -m http.server 8080      # 方式一：Python
npx http-server -p 8080         # 方式二：Node
```

访问 `http://localhost:8080/`（前台）与 `http://localhost:8080/admin.html`（后台）。

---

## 2. 部署上线

纯静态站点，任选其一。上线后入口均为 `index.html`，后台为同域名下 `admin.html`。

### 方案 A：Netlify（当前主站）

1. 拖拽项目文件夹至 [app.netlify.com/drop](https://app.netlify.com/drop)
2. 无需构建命令，发布目录填 `.`（根目录）
3. 部署完成后自动生成访问链接

### 方案 B：GitHub Pages（当前文档站）

```bash
# 一键同步到 GitHub（含提交署名与短超时，避免认证卡死）
sync-to-github.bat
```

仓库 Settings → Pages → Source 选 `main` 分支 → 保存，访问 `https://<用户名>.github.io/<仓库名>/`。

### 方案 C：Vercel / 华为云 OBS

- Vercel：导入仓库，框架选 `Other`，发布目录 `.`
- OBS：建桶 → 开启静态网站托管 → 上传全部文件 → 设为公共读

### 方案 D：接入自己的 Supabase

1. 登录 [supabase.com](https://supabase.com) 创建新项目，记录 URL 与 anon key
2. 编辑 `js/config.js` 中 `dev` / `prod` 两个环境的 `supabaseUrl`、`supabaseAnonKey`
3. 推送数据库迁移：`supabase db push`（迁移文件位于 `supabase/migrations/`）
4. 部署 Edge Functions：`supabase functions deploy`
5. 初始化管理员：`node scripts/create-admin.mjs`（详见 `scripts/README.md`）

---

## 3. 环境与依赖

### 3.1 离线模式

| 依赖项 | 要求 | 说明 |
|--------|------|------|
| 浏览器 | Chrome / Edge / Firefox 任意现代浏览器 | 支持 ES6+、localStorage、fetch |
| 其他 | **无** | 无 Node、无 npm、无构建工具、无后端服务 |

### 3.2 在线模式（仅部署/运维侧需要）

| 依赖项 | 版本 | 说明 |
|--------|------|------|
| Node.js | ≥ 18 | 仅用于运行迁移脚本与 Edge Function 部署 |
| Supabase CLI | ≥ 1.200 | 本地开发与远程数据库同步 |
| Supabase 项目 | 免费档即可 | Postgres + Auth + Edge Functions + Storage |

### 3.3 一键安装脚本

```bash
bash scripts/setup.sh                                  # macOS / Linux / Git Bash
powershell -ExecutionPolicy Bypass -File scripts/setup.ps1   # Windows PowerShell
```

脚本会：检测 Node → 安装 Supabase CLI → 检测 `js/config.js` 是否已配置 → 推送迁移 + 部署 Edge Functions。离线模式无需运行任何脚本。

---

## 4. 演示账号

| 角色 | 学号 | 密码 | 说明 |
|------|------|------|------|
| 管理员 | admin | admin123 | 后台 `admin.html` |
| 张明 | 20210001 | 123456 | 人工智能学院，已认证 |
| 李婷 | 20210002 | 123456 | 数字商贸学院，已认证 |
| 王浩 | 20210003 | 123456 | 文旅与公共管理学院，已认证 |
| 陈静 | 20210004 | 123456 | 智能制造学院，未认证 |
| 刘洋 | 20210005 | 123456 | 智能网联学院 |
| 赵雪 | 20210006 | 123456 | 艺术与新媒体学院 |
| 孙强 | 20210007 | 123456 | 智慧城建学院，未认证 |

---

## 5. 开源组件说明

坚持**零运行时依赖**原则，前端不引入任何 npm 包或第三方框架。

| 组件 | 来源 | 用途 | 许可证 |
|------|------|------|--------|
| 原生 JavaScript (ES6+) | 浏览器内置 | 全部业务逻辑与 UI 渲染 | — |
| localStorage | 浏览器内置 | 离线模式数据持久化 / 在线模式会话快照 | — |
| SVG data-URI | 自研 | 占位图/头像/封面，完全离线 | — |
| hash 路由 | 自研 (`js/router.js`) | 单页路由，无需服务器配合 | — |
| Supabase JS Client | `@supabase/supabase-js`（仅在线模式） | PostgREST 查询、Auth、Edge Functions 调用 | MIT |
| Supabase 后端 | Supabase 平台 | Postgres + RLS + Edge Functions | Apache-2.0 |

> 离线模式下不加载任何外部资源（无 CDN、无外链、无字体请求），完全断网可用。
> 在线模式下仅与配置的 Supabase 项目通信，不向第三方发送数据。

---

## 6. 功能清单

- **论坛**：八学院宫格分类入口、学院专区页、活动通知轮播（与帖子分离）、发帖（标题/正文/图片/标签/匿名/学院归属/活动通知）、最新与最热排序、按标签筛选、点赞/收藏/评论（楼中楼）、举报
- **委托**：订单列表、分类与状态筛选、发布订单、接单申请、完整状态机、模拟钱包冻结/结算/退款、交易流水、双方互评并影响信用分
- **闲置**：商品网格、分类/成色/价格筛选与排序、发布闲置、我想要（预订）、卖家接受/拒绝、模拟支付、下架/重新上架/编辑价格
- **我的**：个人主页、实名认证、关注/粉丝/点赞/讨论/委托/收藏/闲置/钱包入口、钱包余额与收支明细、设置
- **AI 助手**（navbar 左上角"AI"）：校园知识库答疑、自然语言智能筛选委托、反向推荐、快捷指令、会话持久化
- **消息通知**（右上角铃铛）：点赞/评论/关注/接单/订单状态/闲置预订，带未读红点
- **多设备会话管理**：登录态云端同步，支持查看与吊销其他设备会话（`revoke_session` RPC，已修复权限）
- **实名认证多端同步**：提交/审核通过 `submit_real_name` / `audit_real_name` RPC 推云端，`me()` 可拉到 `real_name_status`
- **全局搜索**：同时检索帖子/委托/闲置/用户
- **后台**（`admin.html`）：数据看板、内容审计（含匿名追溯）、用户管理、订单管理、举报处理、操作留痕

---

## 7. 目录结构

```
校园帮/
├── index.html                前台入口（双击即运行）
├── admin.html                后台入口
├── intro.html                项目介绍页
├── README.md                 本文件
├── 交付说明.md               交付与部署简明说明
├── sync-to-github.bat        一键同步到 GitHub（含署名 + 短超时）
├── css/
│   ├── style.css             全局样式（浅紫主题、通用组件、响应式）
│   └── pages.css             页面样式（论坛/委托/闲置/我的/后台/学院宫格）
├── js/
│   ├── config.js             环境配置（Supabase URL/Key + dev/prod 自动识别）
│   ├── api.js                唯一出网口（Edge Function / PostgREST 调用）
│   ├── session.js            会话快照（localStorage，多标签/多设备同步）
│   ├── utils.js              工具/校验/Toast/Modal/脱敏
│   ├── store.js              localStorage 封装、数据模型、种子数据（八学院）
│   ├── service.js            全部业务 service（双模式：API 优先 + localStorage 降级）
│   ├── ai.js                 AI 助手（知识库 + 规则引擎 + 委托筛选）
│   ├── router.js             hash 路由
│   ├── components.js         公共组件（NavBar/TabBar/铃铛/AI面板/卡片/分页）
│   ├── app.js                前台主应用（路由注册 + bootstrap + 未读轮询）
│   ├── admin.js              后台主应用
│   └── pages/
│       ├── auth.js           登录/注册（async 双模式）
│       ├── forum.js          论坛（首页宫格/学院专区/通知轮播/发帖/详情）
│       ├── commission.js     委托
│       ├── goods.js          闲置
│       └── mine.js           我的/资料/认证/关注粉丝/钱包/通知/搜索/会话管理
├── supabase/
│   ├── config.jsonc          Supabase 项目配置
│   ├── migrations/           数据库迁移（13 个，含 RLS / 钱包 / 会话 / 实名同步 RPC）
│   └── functions/            Edge Functions（auth/users/health + _shared 工具）
├── scripts/
│   ├── setup.sh              一键安装脚本（macOS/Linux）
│   ├── setup.ps1             一键安装脚本（Windows）
│   ├── create-admin.mjs      管理员初始化
│   └── reset-admin-password.mjs  管理员密码重置
├── deploy/                   Netlify 部署副本
├── docs/                     GitHub Pages 文档站（含 requirements/design/tasks）
└── spec/campus_backend/      规格文档（spec/design/tasks/defect）
```

---

## 8. Supabase 后端要点

### 8.1 迁移文件（按时间序）

| 序号 | 文件 | 作用 |
|------|------|------|
| 001 | `extensions_enums.sql` | 扩展与枚举类型 |
| 002 | `core_tables.sql` | 核心表（profiles/sessions/audit_logs…） |
| 003 | `business_tables.sql` | 业务表（帖子/委托/闲置/订单/通知…） |
| 004 | `constraints_indexes.sql` | 约束与索引 |
| 005 | `rls_policies.sql` | 行级安全策略 |
| 006 | `views.sql` | 视图 |
| 007 | `wallet_functions.sql` | 钱包函数 |
| 008 | `register_function.sql` | 注册 RPC |
| 009 | `login_attempts.sql` | 登录尝试限流 |
| 010 | `session_functions.sql` | 会话管理 RPC |
| 011 | `real_name_credit.sql` | 实名与信用 |
| 012 | `credit_rules_extend.sql` | 信用规则扩展 |
| 013 | `colleges_sync.sql` | 八学院同步 |
| 014 | `grant_service_role.sql` | service_role 授权 |
| 015 | `rls_write_policies.sql` | 写策略 |
| 016 | `revoke_session_permission.sql` | **修复 `revoke_session` 权限**：authenticated 可调用 + 调用者校验 |
| 017 | `realname_sync.sql` | **修复实名认证多端不同步**：新增 `submit_real_name` / `audit_real_name` RPC + 补 grant select |

### 8.2 Edge Functions

`auth-login` / `auth-register` / `auth-logout` / `users-me` / `health`，共享工具位于 `_shared/`（cors / auth / logger / response / idempotency / validate）。

> 涉及 SQL 迁移 / RPC / RLS 的变更需在 Supabase SQL Editor 手动执行或 `supabase db push`。

---

## 9. 码道在项目开发中的应用

本项目由**华为云码道（CodeArts）代码智能体**全程辅助开发。

### 9.1 规格驱动开发

采用 **spec → design → tasks** 三阶段工作流：规格生成器产出 EARS 格式需求规格 → 设计智能体产出技术设计 → 任务智能体产出分阶段任务清单 → 按清单逐阶段编码。规格文档与代码实现双向可追溯。

### 9.2 智能体辅助环节

| 环节 | 码道应用 | 产出 |
|------|----------|------|
| 需求规格 | 规格生成智能体解析需求文档 | `spec.md` |
| 技术设计 | 设计智能体将规格转为架构方案 | `design.md` |
| 任务拆解 | 任务智能体生成分阶段编码清单 | `tasks.md` |
| 代码生成 | 逻辑编码智能体按任务清单逐文件实现 | 全部 `js/`、`css/`、`supabase/` |
| 缺陷修复 | 读取报错截图定位根因并修复 | 后台白屏、字段缺失、权限 denied、实名不同步等 |
| 自测验证 | 设备自测智能体在浏览器中验证功能 | 测试报告 |
| 文档生成 | 自动生成 README、交付包、部署说明 | 本文件 |

### 9.3 关键能力体现

- **多轮对话上下文保持**：单会话完成从需求理解到缺陷修复全流程
- **截图分析定位缺陷**：粘贴报错截图，视觉模型识别错误信息精确定位修复
- **规格与代码一致性校验**：新规格（如八学院分类）同步更新种子数据/路由/页面/样式
- **渐进式交付**：按用户确认逐阶段推进，每阶段产出可运行中间结果
- **双模式架构设计**：API 优先 + localStorage 降级，前端代码一套两用

---

## 10. 常见问题

- **双击打开是空白/报错？** 改用本地服务方式（`python -m http.server 8080`），个别浏览器对 `file://` 的 hash 路由有限制。
- **数据想重置？** 页面「我的 → 清空演示数据并恢复种子」，或浏览器开发者工具清除 localStorage（键 `campushub_db_v1`）。
- **前后台会话？** 前台与后台共用同一浏览器 localStorage，后台登录管理员会覆盖前台登录态，属正常设计。
- **多设备登录态不同步？** 已通过 `sessions` 表 + `revoke_session` RPC 修复，可在「我的 → 会话管理」查看与吊销其他设备。
- **实名认证在另一台设备看不到状态？** 已通过 `submit_real_name` / `audit_real_name` RPC + grant select 修复，`me()` 现可拉到 `real_name_status`。
- **git push 卡认证？** 使用 `sync-to-github.bat`（内置 `-c` 临时身份 + 短超时重试）。
- **隐私与合规**：演示数据虚构；在线模式下数据存于用户自己的 Supabase 项目，RLS 已开启，仅本人与管理员可读敏感字段。