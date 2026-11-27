# 校园帮 CampusHub — 作品说明

校园内「问答论坛 + 任务委托交易 + 闲置出物 + AI 助手」一体化平台。零依赖单页应用，原生 HTML/CSS/JavaScript + localStorage 持久化，**双击 `index.html` 即可运行**（无需服务器、无需联网、无需密钥）。在线版可选接入 Supabase 后端实现多用户共享。

---

## 1. 环境依赖说明与一键安装脚本

### 1.1 离线模式（默认，零依赖）

| 依赖项 | 要求 | 说明 |
|--------|------|------|
| 浏览器 | Chrome / Edge / Firefox 任意现代浏览器 | 支持 ES6+、localStorage、fetch |
| 其他 | **无** | 无 Node、无 npm、无构建工具、无后端服务 |

### 1.2 在线模式（可选，接入 Supabase）

| 依赖项 | 版本 | 说明 |
|--------|------|------|
| Node.js | ≥ 18 | 仅用于运行 Supabase 迁移脚本与 Edge Function 部署 |
| Supabase CLI | ≥ 1.200 | 本地开发与远程数据库同步 |
| Supabase 项目 | 免费档即可 | 提供 Postgres + Auth + Edge Functions + Storage |

### 1.3 一键安装脚本

项目根目录提供 `scripts/setup.sh`（macOS/Linux/Git Bash）与 `scripts/setup.ps1`（Windows PowerShell），执行以下操作：

```bash
# macOS / Linux / Git Bash
bash scripts/setup.sh
```

```powershell
# Windows PowerShell
powershell -ExecutionPolicy Bypass -File scripts/setup.ps1
```

脚本内容概要：
1. 检测 Node.js 是否安装（未安装则提示下载链接）
2. 安装 Supabase CLI（`npm install -g @supabase/cli`）
3. 检测 `js/config.js` 中 `supabaseUrl` 是否已填写
4. 若已填写：执行 `supabase db push` 推送迁移、`supabase functions deploy` 部署 Edge Functions
5. 若未填写：输出离线模式提示，直接双击 `index.html` 即可

> **离线模式无需运行任何脚本**，双击 `index.html` 即可使用全部功能。

---

## 2. 部署运行步骤说明

### 2.1 本地离线运行（最简，3 步）

1. 解压交付包至任意目录
2. 双击 `index.html`（前台）或 `admin.html`（后台）
3. 开始使用，演示账号见下表

### 2.2 本地服务器运行（可选）

```bash
# 方式一：Python
python -m http.server 8000

# 方式二：Node http-server
npx http-server -p 8000
```
访问 `http://localhost:8000/`（前台）与 `http://localhost:8000/admin.html`（后台）。

### 2.3 在线模式部署（接入 Supabase）

1. 登录 [supabase.com](https://supabase.com) 创建新项目，记录项目 URL 与 anon key
2. 编辑 `js/config.js`，填入 `supabaseUrl` 与 `supabaseAnonKey`
3. 执行 `bash scripts/setup.sh` 推送数据库迁移与 Edge Functions
4. 执行 `node scripts/create-admin.mjs` 初始化管理员账号（详见 `scripts/README.md`）
5. 双击 `index.html`，前端自动切换为在线模式（顶部不再显示离线横幅）

### 2.4 静态托管上线（GitHub Pages / Netlify / Vercel）

1. 将整个项目目录上传至 GitHub 仓库
2. GitHub Pages：仓库 Settings → Pages → Source 选 main 分支 → 保存
3. Netlify：拖拽项目文件夹至 [app.netlify.com/drop](https://app.netlify.com/drop)
4. 访问分配的 URL 即可（hash 路由，无需额外配置）

### 2.5 演示账号

| 角色 | 学号 | 密码 | 说明 |
|------|------|------|------|
| 管理员 | admin | admin123 | 后台 admin.html |
| 张明 | 20210001 | 123456 | 人工智能学院，已认证 |
| 李婷 | 20210002 | 123456 | 数字商贸学院，已认证 |
| 王浩 | 20210003 | 123456 | 文旅与公共管理学院，已认证 |
| 陈静 | 20210004 | 123456 | 智能制造学院，未认证 |
| 刘洋 | 20210005 | 123456 | 智能网联学院 |
| 赵雪 | 20210006 | 123456 | 艺术与新媒体学院 |
| 孙强 | 20210007 | 123456 | 智慧城建学院，未认证 |

---

## 3. 额外使用的开源组件说明

本项目坚持**零运行时依赖**原则，前端不引入任何 npm 包或第三方框架。以下组件均为浏览器原生 API 或自研实现：

| 组件 | 来源 | 用途 | 许可证 |
|------|------|------|--------|
| 原生 JavaScript (ES6+) | 浏览器内置 | 全部业务逻辑与 UI 渲染 | — |
| localStorage | 浏览器内置 | 离线模式数据持久化 | — |
| SVG data-URI | 自研 | 占位图/头像/封面，完全离线 | — |
| hash 路由 | 自研 (`js/router.js`) | 单页路由，无需服务器配合 | — |
| Supabase JS Client | `@supabase/supabase-js`（仅在线模式） | PostgREST 查询、Auth、Edge Functions 调用 | MIT |
| Supabase 后端 | Supabase 平台 | Postgres + RLS + Edge Functions | Apache-2.0 |
| hvigor 构建工具 | 华为云码道内置 | 项目脚手架与代码生成 | — |

> **离线模式**下不加载任何外部资源（无 CDN、无外链、无字体请求），完全断网可用。
> **在线模式**下仅与用户配置的 Supabase 项目通信，不向第三方发送数据。

---

## 4. 码道在项目开发中的应用总结

本项目由**华为云码道（CodeArts）代码智能体**全程辅助开发，应用情况如下：

### 4.1 规格驱动开发

- 采用 **spec → design → tasks** 三阶段工作流：先由规格生成器产出 EARS 格式需求规格（`spec/campus_backend/spec.md`），再产出技术设计（`design.md`）与分阶段任务清单（`tasks.md`），最后按任务清单逐阶段编码
- 每个任务含优先级、工作量档、前置任务、涉及文件、验收标准，每阶段有退出条件与失败回退动作
- 规格文档与代码实现双向可追溯，需求变更时先改规格再改代码

### 4.2 智能体辅助环节

| 环节 | 码道应用 | 产出 |
|------|----------|------|
| 需求规格 | 规格生成智能体解析需求文档，输出 EARS 格式规格 | `spec.md` |
| 技术设计 | 设计智能体将规格转为架构方案 | `design.md` |
| 任务拆解 | 任务智能体生成分阶段编码清单 | `tasks.md` |
| 代码生成 | 逻辑编码智能体按任务清单逐文件实现 | 全部 `js/`、`css/`、`supabase/` |
| 缺陷修复 | 读取报错截图定位根因并修复 | 后台白屏、数据字段缺失等 |
| 自测验证 | 设备自测智能体在浏览器中验证功能 | 测试报告 |
| 文档生成 | 自动生成 README、交付包、部署说明 | 本文件 |

### 4.3 关键能力体现

- **多轮对话上下文保持**：在单次会话中完成从需求理解到代码实现到缺陷修复的全流程，保持项目上下文一致
- **截图分析定位缺陷**：用户粘贴报错截图，码道通过视觉模型识别错误信息（如 `Cannot read properties of undefined (reading 'length')`），精确定位到 `store.js` 字段缺失并修复
- **规格与代码一致性校验**：当用户提出新规格（如八学院分类），码道同步更新种子数据、路由、页面、样式，确保全链路自洽
- **渐进式交付**：按用户确认逐阶段推进，每阶段产出可运行中间结果，避免一次性大改导致回退困难
- **双模式架构设计**：码道根据"零配置可运行 + 可选在线共享"的需求，设计了 API 优先 + localStorage 降级的双模式架构，前端代码一套两用

### 4.4 开发效率数据

- 总产出：约 4200 行 JavaScript + 350 行 CSS + 500 行 SQL 迁移
- 模块覆盖：前台 4 大模块 + 后台 6 大模块 + AI 助手 + Supabase 后端
- 缺陷修复：会话内修复 5 个关键缺陷（后台白屏、数据字段缺失、async 登录不兼容、变量重复声明、通知与帖子混排）
- 零手动构建：全程无需用户执行 npm install / build，双击即运行

---

## 附：功能清单

- **论坛**：八学院宫格分类入口、学院专区页、活动通知轮播（与帖子分离）、发帖（标题/正文/图片/标签/匿名/学院归属/活动通知）、最新与最热排序、按标签筛选、点赞/收藏/评论（楼中楼）、举报
- **委托**：订单列表、分类与状态筛选、发布订单、接单申请、完整状态机、模拟钱包冻结/结算/退款、交易流水、双方互评并影响信用分
- **闲置**：商品网格、分类/成色/价格筛选与排序、发布闲置、我想要（预订）、卖家接受/拒绝、模拟支付、下架/重新上架/编辑价格
- **我的**：个人主页、实名认证、关注/粉丝/点赞/讨论/委托/收藏/闲置/钱包入口、钱包余额与收支明细、设置
- **AI 助手（navbar 左上角"AI"）**：校园知识库答疑、自然语言智能筛选委托、反向推荐、快捷指令、会话持久化
- **消息通知（右上角铃铛）**：点赞/评论/关注/接单/订单状态/闲置预订，带未读红点
- **全局搜索**：同时检索帖子/委托/闲置/用户
- **后台（admin.html）**：数据看板、内容审计（含匿名追溯）、用户管理、订单管理、举报处理、操作留痕

## 附：目录结构

```
校园帮/
├── index.html                前台入口（双击即运行）
├── admin.html                后台入口
├── README.md                 本文件
├── css/
│   ├── style.css             全局样式（浅紫主题、通用组件、响应式）
│   └── pages.css             页面样式（论坛/委托/闲置/我的/后台/学院宫格）
├── js/
│   ├── config.js             环境配置（Supabase URL/Key，未填则离线模式）
│   ├── api.js                唯一出网口（Edge Function / PostgREST 调用）
│   ├── session.js            会话快照（localStorage，多标签同步）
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
│       └── mine.js           我的/资料/认证/关注粉丝/钱包/通知/搜索
├── supabase/
│   ├── migrations/           数据库迁移（核心表/业务表/约束/RLS/钱包函数）
│   └── functions/            Edge Functions（认证/用户/论坛/委托/闲置/通知/后台）
├── scripts/
│   ├── setup.sh              一键安装脚本（macOS/Linux）
│   ├── setup.ps1             一键安装脚本（Windows）
│   └── init_admin.js         管理员初始化脚本
└── spec/campus_backend/      规格文档（spec/design/tasks/defect）
```