# Ozon / WB ERP 项目结构、业务逻辑与迁移记录

> 本文档是本项目唯一的结构说明与迁移台账。自 2026-08-25 起，每次功能、数据口径、数据库、接口、缓存、构建方式或迁移进度发生变化，都必须在文末“更新记录”中追加一条记录，并同步修改对应章节。禁止只改代码不更新本文档。

## 1. 项目目标

本项目把最初的 Python 桌面版 Ozon Seller Analytics、RFBS 上品工具及 WB 工作台，逐步重构为一个可直接双击运行的 React + Tauri + Rust 本地 ERP。

核心目标：

- 保留 Python 旧版已经验证过的数据口径、费用归类、利润公式和操作流程。
- Ozon 本土店、跨境店和 WB 数据严格隔离，避免店铺、平台和汇率混用。
- API 数据写入本地 SQLite，关闭软件后仍然保留，并支持分批、断点、去重同步。
- 报表优先读取缓存，耗时同步和计算在后台执行，避免阻塞界面。
- 敏感 API 密钥通过 Windows DPAPI 加密保存，不写入源码或导出到版本库。
- 最终交付物是 `ozon-analytics-next.exe`，不依赖额外的 CMD 启动器。

## 2. 顶层目录

```text
Ozon_analytics_ui_upgrade_source/
├─ desktop-next/                 # 当前主版本：React + Tauri + Rust
│  ├─ src/                       # React/TypeScript 前端
│  ├─ src-tauri/src/             # Rust 后端、SQLite、API 与业务计算
│  ├─ scripts/                   # 前端和正式版构建脚本
│  ├─ dist/                      # 前端构建产物，不是源码
│  └─ node_modules/              # Node 依赖，不是源码
├─ ozon_app/                     # 最初的 Python Ozon Analytics 旧版
├─ legacy-sources/
│  └─ rfbs-listing-tool/         # RFBS/WB 上品工具的只读迁移基线
├─ tests/                        # Python 旧版测试
├─ tools/                        # 辅助脚本
├─ data/                         # 本地运行数据；不应作为业务源码修改
├─ exports/                      # 导出文件
├─ main.py                       # Python 旧版入口
├─ build_exe.ps1                 # Python 旧版打包脚本
└─ PROJECT_ARCHITECTURE_AND_MIGRATION.md
```

### 2.1 原始源码快照规则

`legacy-sources/rfbs-listing-tool/` 保存从以下目录复制的迁移基线：

```text
D:\OZON 跟卖软件\新建文件夹\新建文件夹 (2)\RFBS上品工具
```

已复制：Python 模块、测试、`config.example.json`、旧版 README 和 PyInstaller spec。

明确未复制：

- `config.json` 和 `ozon-api-configs-*.json`：可能包含真实密钥。
- `browser_profile*`：包含浏览器会话、Cookie 和大量缓存。
- `workspace_state.json`、`auto_jobs.json`：属于用户运行状态和任务数据。
- `keywords.db`、`产品台账.xlsx`：属于业务数据，不是源码。
- `.runtime-deps`、`__pycache__`、`cache`、`输出`：依赖、缓存或构建产物。

原始快照用于逐函数对照，原则上不直接改写；新逻辑应迁移到 `desktop-next`。

## 3. 当前主程序架构

```text
React 页面
   │ 通过 bridge.ts 调用 Tauri command
   ▼
Rust 命令层（lib.rs / listing.rs / wb.rs / insights.rs）
   ├─ Ozon Seller / Performance / Finance API
   ├─ WB API
   ├─ 飞书与本地导入导出
   ├─ 业务聚合、利润与费用口径
   └─ 后台线程、同步进度与错误日志
   ▼
SQLite 本地数据库（按店铺隔离）
   ├─ 原始同步数据
   ├─ 产品成本与设置
   ├─ 报表缓存
   ├─ 同步断点
   └─ 上品任务草稿
```

### 3.1 前端

- `desktop-next/src/App.tsx`：应用路由、Ozon/WB 工作区和主框架入口。
- `desktop-next/src/OperationsPages.tsx`：报表、同步、库存、上品、WB 等主要业务页面。
- `desktop-next/src/Phase2Pages.tsx`：订单、商品、广告等第二阶段页面。
- `desktop-next/src/ProductInsights.tsx`：单品趋势和集群分析。
- `desktop-next/src/bridge.ts`：前端到 Rust Tauri command 的唯一调用边界。
- `desktop-next/src/types.ts`：前后端共享的数据结构声明。
- `*.css`：页面样式；长列表应保持分页或虚拟化，避免一次渲染全部数据。

前端不直接访问 Ozon/WB API，也不负责持久化。页面只负责输入、状态展示和调用后端。

### 3.2 Rust 后端

- `desktop-next/src-tauri/src/lib.rs`：主数据库、Ozon API、同步中心、报表、库存、订单及大部分 Tauri 命令。
- `listing.rs`：RFBS 上品台账、ROI 核价、参考商品采集、上品草稿和迁移任务。
- `wb.rs`：WB 独立数据库、订单、广告、产品成本、仓库与利润逻辑。
- `secrets.rs`：Windows DPAPI 加密/解密。
- `insights.rs`：产品洞察相关聚合。
- `main.rs`：Tauri 程序入口。

耗时网络请求、Excel 读取、库存同步和大数据计算应通过 `spawn_blocking` 或异步任务执行，不允许在 UI 主线程同步完成。

### 3.3 本地数据库和缓存

主要数据类型包括：

- Seller 销量、订单和商品日数据。
- Performance 广告活动、SKU 明细和日趋势。
- Finance 逐笔应计与费用字段。
- 库存总量、仓库库存和在途/预留字段。
- 产品成本、尺寸、重量、运输配置和汇率设置。
- 同步日志、`sync_progress` 断点和数据覆盖范围。
- `business_report_cache`、`analytics_detail_cache` 报表缓存。
- `listing_jobs` 上品草稿、阶段、状态、错误和 JSON payload。
- WB 独立订单、广告、成本和仓库表。

缓存原则：

1. API 每成功取得一批数据就立即事务写入，不能等全部完成才保存。
2. 使用业务唯一键 UPSERT，已缓存数据不重复插入。
3. 同步失败不删除历史缓存；再次同步从断点继续。
4. 报表缓存用数据指纹判断是否失效，而不是每次打开软件全部重算。
5. 默认至少保留最近三个月销售数据；清理更早数据必须由用户明确操作。

## 4. 业务模块与口径

### 4.1 数据同步中心

负责 Seller、Performance、Finance、库存和 WB 数据同步。用户可选择日期范围。同步日志记录来源、时间、状态、行数和错误；HTTP 429 应退避重试，DPAPI 失败应提示重新保存密钥。

### 4.2 经营总览与产品报告

销售额、销量和订单来自 Seller 本地缓存；广告来自 Performance；成本来自店铺产品成本；Finance 仅用于已结算对账。不同来源日期和口径不可直接混为一个字段。单品页面默认只展示最近两个月有销量的 SKU。

### 4.3 月度盈亏

支持月份选择和历史月份计算。核心恒等式：

```text
Finance 已结算净额
= 销售/退货应计
+ 应计费用
+ 其他收入/调整
```

平台佣金、配送、退货物流、仓储包装、收单、税额和提现手续费必须按 Finance API 原字段归类并提供明细。税率和回款手续费是店铺可编辑设置，不应写死。经营预估与 Finance 已结算属于不同口径，界面必须明确标注。

### 4.4 跨境店利润

跨境销售首先按订单/Seller 的 RUB 金额汇总，再使用“跨境店 RUB/CNY 汇率”换算。采购成本和预估运费使用 CNY。跨境店与本土店分别保存汇率，商品中心、订单、报表和利润计算使用当前店铺所属汇率。佣金应优先使用该 SKU 的 Finance 历史费率；没有历史样本时必须显示“费率不足”，不能静默当作零。

### 4.5 库存

后台 Ozon 页面“仓库库存”与 API 的可售、预留、在途、已申请不是同一字段。软件应分别展示后台总库存、可售、预留、在途、已申请和仓库库存，并注明来源。同步在后台执行，页面切换只读取本地快照。

### 4.6 广告运营

支持日期范围、活动名称筛选、活动表、趋势、曝光—点击—订单漏斗和 SKU 明细。活动汇总不能与 SKU 明细重复计费。当前 Ozon 产品级广告 API 只能稳定补充最近日期时，历史缺口必须明确展示，不能假装为零。

### 4.7 WB 工作区

WB 使用独立 Token、数据库和导航，不混入 Ozon 表。目标是拥有与 Ozon 对应的经营总览、订单、商品成本、广告、库存、利润、数据同步、API 导入导出和飞书协作模块。目前仅部分模块完成，详见迁移进度。

### 4.8 RFBS 上品

旧版流程：参考商品识别/采集 → 类目推荐 → 属性定义与字典值 → 图片与俄文文本 → ROI 核价 → 必填校验 → 提交 Ozon → 查询导入任务 → 失败重试/断点续跑 → 产品台账回写。

新版本已建立持久化 `listing_jobs` 工作流；阶段定义：

- `0`：待采集。
- `1`：参考商品信息已取得或手工填写。
- `2`：类目和 type 已填写。
- `3`：属性结构已填写，状态为 `ready`。

## 5. Python 旧版到新版本的迁移映射

| 旧版来源 | 主要作用 | 新版位置 | 状态 |
|---|---|---|---|
| 根目录 `ozon_app/` | Ozon 分析、利润、订单、同步 | `desktop-next/src` + `src-tauri/src/lib.rs` | 主体已迁移，持续校对口径 |
| `core.py` | 参考商品、类目、属性、提交结构、ROI | `src-tauri/src/listing.rs` | 部分迁移 |
| `product_ledger.py` | 产品台账、成本与任务字段 | `listing.rs` + 产品成本表 | 成本/台账字段已迁移，回写待完善 |
| `services.py` | Ozon API 和后台任务 | `lib.rs` / `listing.rs` | 同步主体已迁移，上品 API 待继续 |
| `app.py` | RFBS 桌面 UI 与自动任务 | `OperationsPages.tsx` | 草稿与核价已迁移，完整向导待迁移 |
| `wb.py` | WB 数据与利润 | `src-tauri/src/wb.rs` | 部分迁移 |
| `wb_pricing.py` | WB 核价 | `wb.rs` | 核心规则部分迁移 |
| `wb_source.py` | WB 商品来源/采集 | WB 工作区 | 未完整迁移 |
| `wb_ui.py` | WB 独立 UI | React WB 路由 | 框架已迁移，模块待补齐 |

## 6. 当前迁移进度（2026-08-25）

### 已完成或已接入

- React + Tauri 主程序，可直接双击 Release EXE。
- Ozon/WB 工作区切换和店铺隔离基础。
- Seller、Performance、Finance、库存同步及本地持久化基础。
- 日期范围同步、同步日志、部分断点与 UPSERT 去重。
- 经营总览、订单、商品、广告、产品报告、月度盈亏、周报和跨境利润页面框架。
- 月度盈亏 Finance 费用明细、缺成本 SKU 明细和月份选择。
- 税率、回款手续费及本土/跨境汇率可配置基础。
- 库存同步转后台，库存快照和索引优化。
- 报表缓存和数据指纹缓存。
- API、产品成本及 WB API 导入导出基础。
- RFBS 原版分段运费、2% 物流佣金、广告和货损 ROI 核价。
- RFBS 产品台账成本、尺寸、重量读取基础。
- Ozon 链接/Артикул 标准化。
- 上品草稿持久化、编辑、阶段校验、错误保留和重试。
- 参考商品后台直连采集及 JSON-LD 标题、描述、图片、属性解析。

### 已完成校对（2026-08-25）

- 每日产品、产品利润、周报和跨境利润已与 Python 旧版核心字段及公式对照；经营预估与 Finance 已结算继续分列。
- Finance 仅将唯一 SKU 记录精确归属；多 SKU 和店铺级费用保留未分摊，本轮修复 Rust 多 SKU 顶层字段回退问题。
- Ozon 商品图片已通过商品目录/详情缓存，订单中心按 SKU 懒加载展示。
- 库存已分列展示 Analytics 可售/在途/已申请与 Seller 后台总库存/预留，不混用来源。
- 广告活动总额与 SKU 明细防重复计费；SKU 接口允许日期内增量补齐，历史缺口不伪造。
- WB 已拆分每日经营、订单、广告、仓库库存、利润、成本、同步和设置模块，并迁移至 2026 新 Analytics 库存接口。
- 竞品直连失败时支持系统浏览器验证和用户手动导入验证后 HTML，不读取 Cookie。
- ECharts 改为按需加载并完成 Rollup 分块，入口包降至约 124 KB，所有块均低于 500 KB。

详细审计、口径与风险见 `MIGRATION_COMPLETION_AUDIT_2026-08-25.md`。

### 仍受外部 API 限制

- WB 2026 新 Analytics 库存报表要求 Token 具备 Analytics 权限；无权限时保留上次缓存并明确提示，不回退到已停用接口。
- Ozon Performance 历史 SKU 明细受服务端可查询日期限制，客户端只保留和增量补齐可获得的数据。

### 尚未完成的 RFBS 上品关键流程

- 属性定义、组合属性和字典值加载。
- 参考属性到 Ozon 属性的保守匹配。
- 必填属性、中文自由文本、标签和图片提交前校验。
- `/v3/product/import` 正式提交。
- 导入任务状态轮询、错误明细和断点续跑。
- 成功结果回写产品台账。

## 7. 构建、测试与交付

正式版构建入口：

```text
desktop-next\scripts\build-tauri-release.cmd
```

正式 EXE：

```text
desktop-next\src-tauri\target\release\ozon-analytics-next.exe
```

验证要求：

1. `cargo test` 必须通过。
2. Vite/TypeScript 正式构建必须通过。
3. Release Rust 编译必须通过。
4. 实际启动 EXE，进程不能立即退出且窗口应响应。
5. 数据口径变化必须增加单元测试或对照样本。

## 8. 后续开发纪律

- 先查找 Python 对应函数、字段、公式和测试，再修改新版本。
- 不凭页面截图猜测财务公式；金额差异必须追溯到源记录和归类字段。
- 店铺 ID、平台、日期范围和币种必须作为查询条件的一部分。
- 新增同步必须分批落盘、支持幂等和失败续跑。
- 不把 API 密钥、浏览器 Cookie、真实台账或数据库提交到源码目录。
- 不删除旧版逻辑基线；确认新旧测试一致后再标记为“完成迁移”。
- 每次更新本文档：修改相关结构/进度章节，并在下方追加日期、范围、文件、数据口径、测试结果和剩余风险。

## 9. 更新记录

### 2026-08-25：建立公开 GitHub 源码仓库

- 目标远程仓库：`https://github.com/heibaiyuanfen/ozon.git`，主分支为 `main`。
- 公开仓库只上传源码、测试、示例配置和项目文档。
- `node_modules` 与 `data` 继续保留在本机，但通过 `.gitignore` 排除，不上传依赖副本、店铺数据库、API 密钥、浏览器会话、Rust 编译缓存、EXE/PDB 和真实导出数据。
- 上传前完成大文件和凭据模式扫描；测试中的 `sk-very-secret-value` 是用于验证错误信息脱敏的固定假值，不是真实密钥。

### 2026-08-25：清理重复构建与编译缓存

- 删除 Rust `target/debug` 调试缓存、重复的 `target-final-release` 和 Release 的 `deps`、`build`、PDB、指纹及其他可重建中间文件。
- 删除重复旧版 `build-wb-release` EXE、Vite `dist` 和 TypeScript 增量缓存。
- 明确保留 `desktop-next/node_modules`、整个 `data` 业务数据目录、全部源码和当前正式 `target/release/ozon-analytics-next.exe`。
- 项目体积由约 9.0 GB 降至约 0.33 GB；后续重新构建时 Rust/Vite 会按需重新生成中间文件。

### 2026-08-25：建立项目总文档与原始源码基线

- 新增 `legacy-sources/rfbs-listing-tool/`，复制 RFBS/WB 上品 Python 源码、测试、示例配置、旧 README 和打包 spec。
- 排除真实 API 配置、浏览器 profile、任务状态、数据库、Excel、缓存、依赖和输出目录。
- `.gitignore` 新增原始迁移目录的凭据和运行数据保护规则，防止后续误复制、误提交。
- 新增本文档，记录整体架构、业务口径、目录职责、迁移映射、当前进度和后续纪律。

### 2026-08-25：RFBS 上品第二阶段迁移

- `listing.rs` 新增上品任务持久化、Ozon 链接/Артикул 标准化、草稿编辑和阶段校验。
- React 上品页面新增任务列表、采集、编辑、错误重试及普通/组合属性 JSON 编辑。
- 新增后台参考页采集，解析 JSON-LD 标题、描述、图片和页面属性；失败不覆盖草稿。
- 保留原版 ROI 分段运费、佣金、广告、货损核价逻辑。

### 2026-08-26：RFBS 实时类目目录迁移

- 对照旧版 `flatten_categories` 与 `rank_categories`，迁移禁用节点过滤、继承类目 ID、旧/新 type 结构、俄文词干及 0.72 近似词阈值。
- 新增当前店铺隔离的 `listing_catalog_cache`，通过 `/v1/description-category/tree` 下载 `ZH_HANS` 实时目录并按 `(description_category_id, type_id)` 去重。
- 上品草稿编辑器新增实时类目刷新、中俄文搜索、候选路径展示以及类目/type 成对选择，停止依赖人工猜测 ID。
- 类目下载和搜索在后台任务执行；缓存不包含 API 密钥。
- 新增类目树兼容与俄文词干测试。上品相关测试全部通过；全套测试仅 DPAPI 沙箱上下文测试失败。
- 剩余关键路径从属性定义/字典值加载开始，正式商品导入仍保持关闭，避免前置校验未完成时产生不可逆远程写入。

### 2026-08-26：RFBS Ozon 验证页采集恢复

- 核实旧版 `scrape_reference_browser`：Playwright 使用独立持久化 profile，按 Edge/Chrome 回退，等待人工验证和图库稳定，校验最终 Артикул 后提取标题、描述、高清图、页面参数与标签。
- 新版直连发生重定向、验证或读取失败时自动打开商品页，并在任务错误中给出恢复指引；失败不覆盖原 payload。
- 草稿编辑器新增“打开 Edge/浏览器”和“导入验证页并继续”。用户保存验证后 HTML，应用核对 canonical Артикул、解析商品结构并要求至少一张图片后才推进阶段。
- 应用不读取浏览器 Cookie、密码或日常 profile；只读取用户明确选择的 HTML 文件。

### 2026-08-26：RFBS 专用浏览器自动采集

- 引入 Rust CDP 浏览器控制组件并直接编译进桌面程序，不依赖用户安装 Python、Node 或 Playwright。
- 点击“采集”后先尝试 HTTP 直连；重定向、验证页或缺少图库时，自动按 Edge/Chrome 安装路径启动可见的专用浏览器和独立 `listing_browser_profile`。
- 用户仅在 Ozon 显示验证时完成人工验证；程序每秒轮询 DOM，自动识别验证页、读取 JSON-LD、标题、描述、商品参数和最多 20 张高清图库图片。
- 图库连续稳定后自动校验最终 URL 的 Артикул、写回任务并关闭专用浏览器，不要求人工保存网页。
- 手工 HTML 导入继续保留为浏览器运行时异常时的恢复入口，不属于正常自动上品主流程。
- 专用 profile 与业务数据库一样保留在本地数据目录，不提交源码；程序不连接或读取用户日常 Edge/Chrome profile。
- Rust 单元测试 9 项通过，前端和 Release 构建通过，EXE 实际启动验证通过。

### 2026-08-25：经营口径、WB、竞品与前端性能补齐

- 逐项复核报表、Finance、图片、库存和广告的新旧版调用链与字段来源。
- 修复 Finance 多 SKU 记录错误回退到顶层 SKU 的归属问题。
- WB 新增订单、商品级广告和仓库库存独立页签，接入 2026 新 Analytics 库存端点并保留权限失败时的旧缓存。
- 竞品新增系统浏览器验证与本地 HTML 安全导入恢复流程。
- ECharts 使用 Core 按需注册，Rollup 拆分 React、图表、图标和通用依赖，消除 500 KB 构建警告。
- 新增 `MIGRATION_COMPLETION_AUDIT_2026-08-25.md` 保存完整审计、验证和外部 API 风险。

### 2026-08-26：WB 首页对齐 Ozon ERP 看板

- 将 WB 首页从四卡片和销售柱状图改为 Ozon ERP 同款双摘要卡、指标条、折线趋势、经营健康度和同步状态布局。
- 销售额使用蓝色面积折线，广告费使用右轴橙色折线，暂估利润使用绿色虚线，避免图例压住坐标轴。
- 本地诊断确认订单和库存已有缓存、广告表为 0 行；新增 Token“推广”权限与广告活动状态提示。
- 同步返回增加活动数、商品广告行数和零活动诊断；活动 ID 解析兼容 WB 不同响应字段。

### 2026-08-26：广告活动双击监控、账户控制、效果日志与 AI 分析

- 目的：广告模块固定纳入最近两个月内实际产生消耗的活动；双击活动进入独立监控窗口，查看每日、每周、每月消耗、归因销售额、订单和 ROAS。
- 修改模块/文件：`desktop-next/src/App.tsx`、`types.ts`、`bridge.ts`、`performance.css` 及 `src-tauri/src/lib.rs`。
- 数据口径或数据库变化：广告页顶部汇总仍严格跟随用户所选日期；活动清单单独按最近两个月 `SUM(spend) > 0` 筛选。新增 `campaign_action_logs` 表，保存活动开启、关闭、周预算调整的操作前状态、操作后状态、操作前 7 天效果，以及操作日至今效果。活动总计优先读取 `sku=''` 聚合记录，缺少时才汇总 SKU 明细，避免重复计数。
- API 控制：依据 Ozon Performance API 当前接口接入活动 `activate`、`deactivate` 和 `PATCH weeklyBudget`；弃用的 `dailyBudget` 未继续使用。每次写操作必须同时通过浏览器确认和输入“确认执行”，AI 建议不会自动执行。
- AI 分析：读取该活动近两个月日级效果与 ERP 独立操作日志，分析预算/开关变更前后的消耗、销售额和 ROAS，并输出事实、推断、风险与建议。
- 缓存与性能影响：监控和日志首先读取本地 SQLite；仅用户确认账户控制时访问 Ozon，操作结束后回读活动状态和周预算。活动清单查询使用现有 `ad_daily(day,campaign_id,sku)` 索引范围。
- 测试和构建结果：TypeScript 类型检查、Vite 正式构建和 Rust `cargo check` 已通过；Rust 11 项单元测试全部通过；Tauri Release EXE 已成功生成，并实际启动持续运行 8 秒。EXE 大小 25,113,600 字节，SHA-256 为 `8228A90130B7E9B8ED410A8E69AB6100B5871FF4A079C50EE6A65435AA704CEF`。安装器阶段因当前环境禁止下载 WiX（Windows socket error 10013）而跳过，不影响直接双击 EXE。
- 尚存风险/下一步：Ozon 账户需具备 Performance 广告写权限；API 拒绝时错误会写入该活动日志，保留原缓存状态。效果归因只能基于操作后已同步到本地的数据，不能证明单一因果关系。

#### 同日补充：经营总览同款广告效果看板与实时周预算

- 将监控窗口的逐行花费进度条替换为经营总览同款平滑折线/面积图：蓝色面积线显示花费、橙色线显示归因销售额、绿色虚线显示 ROAS，并随每日、每周、每月尺度重新聚合。
- 新增当前周预算、区间花费、归因销售额和区间 ROAS 四张指标卡。
- 打开活动监控时在后台调用 Performance Campaign API 回读 `weeklyBudget` 和当前状态，成功时更新本地活动缓存并标记“Performance API 实时值”；网络或权限失败时显示“本地缓存”，不伪装成实时数据。
- TypeScript 类型检查、Vite 正式构建与 Rust `cargo check` 通过；Release EXE 重建成功，大小 25,252,864 字节，SHA-256 为 `1ECA6FA2F3F95883A016EF35C11F44F5DFE2576093E93243A349FE0927E4C83F`。

#### 同日修复：监控重复读取与周预算错误显示为 0

- 原因：监控窗口此前每次打开都会调用 Performance API；同时 `weeklyBudget` 在当前活动列表响应中是字符串，旧代码只用 `as_f64()` 接受 JSON 数字，解析失败后把默认值 0 写入并显示。
- 修复：预算解析兼容 JSON 数字、字符串及包含 `value`、`amount` 或 `budget` 的对象；新增 `budget_known` 与 `budget_updated_at` 数据库字段，未知预算显示 `—`，不再用 0 冒充。
- 缓存：前端会话和 SQLite 均缓存活动监控结果 15 分钟；有效期内重复双击直接显示缓存，不再访问 Performance API。过期后才后台回读，成功后更新缓存。
- 同步保护：常规 Performance 同步在响应缺少预算时保留已有有效预算，不再用缺省 0 覆盖；预算调整成功后立即写入已确认缓存。
- 验证：TypeScript 类型检查、Vite 正式构建与 Rust `cargo check` 通过；Release EXE 重建成功并实际运行 8 秒，数据库迁移未导致启动退出。大小 25,255,936 字节，SHA-256 为 `55550794C3E530C5FF0FB8E85A70E04F9B4BD5ADDFE2F9FFD97D29F8801A9918`。

#### 同日修复：Performance 周预算微卢布换算

- 原因：Performance API 的活动预算采用微卢布；后台 10,000 RUB 返回为 `10000000000`。上一版虽已兼容字符串解析，但未除以 1,000,000，因此显示为 10,000,000,000 RUB。
- 读取：`weeklyBudget / 1,000,000` 后以卢布显示和缓存。
- 写入：用户输入保持卢布口径，提交 PATCH 前乘以 1,000,000 转回 API 单位；回读后再次归一为卢布。
- 迁移：新增 `budget_scale_version`，现有已确认预算缓存仅执行一次除以 1,000,000 的迁移，防止程序每次启动重复换算。
- 验证：Rust `cargo check`、11 项单元测试、TypeScript 类型检查和 Vite 正式构建全部通过；Release EXE 重建后实际运行 8 秒，预算缓存迁移未引发启动错误。大小 25,260,032 字节，SHA-256 为 `40A96CD632D78014798BBAC293C021F16934A84B7F3F32B7293086E80DD9BB4D`。

### 更新记录模板

### 2026-08-26：竞品跟踪可核验监控升级（第一阶段）

- 依据：采用 `ecommerce-browser-monitoring` 的运行批次、稳定标识、受控状态、有限重试、来源证据和缺失值语义；不绕过登录、验证码或 Ozon 访问限制。
- 本阶段范围：新增商品快照采集批次、每个竞品的采集结果、状态、实际重试次数、来源 URL、页面环境、证据摘要和错误说明；批量采集页面展示成功、阻止、页面变化、不可访问及不完整数量。
- 状态口径：`ok` 表示稳定商品编号匹配且页面结构可解析；`blocked` 表示验证或访问限制；`changed_layout` 表示页面可访问但结构不可识别；`inaccessible` 表示无权访问或明确不可用；`ambiguous_match` 表示页面商品编号与目标不一致；`incomplete` 表示仅取得部分字段。
- 数据质量：价格和累计销量缺失保持 NULL，不使用 0；日、周、月销量仍为公开累计销量快照差，无法形成分母时显示“—”；保留页面原始文本用于复核。
- 调度与性能：仅对当天没有成功快照的活动竞品执行自动采集；临时网络失败最多有限重试，不无限循环；所有网络工作继续在后台线程执行。
- 安全边界：遇到验证码或验证页停止自动步骤，转入用户明确授权的浏览器验证/HTML 导入恢复流程，不读取 Cookie、密码或日常浏览器 Profile。
- 后续阶段：Ozon 关键词自然排名、广告排名和页内位置将作为独立页签与独立表实现，不与商品价格快照混表。
- 已实现：新增 `competitor_collection_runs` 和 `competitor_observations`，以 `run_id + competitor_id` 记录批次、状态、重试次数、来源、原始价格/销量文本、证据摘要与异常说明；原 `competitor_snapshots` 保持兼容，不破坏历史数据。
- 已实现：直连采集与验证后 HTML 导入均核对 Ozon 稳定商品编号；页面商品与目标不一致时记录 `ambiguous_match` 并禁止写入价格快照。
- 已实现：批量“立即采集全部”改为单一可核验运行批次；竞品页展示最近运行完成数、成功、不完整、验证阻止、页面变化、不可访问、身份冲突以及每个竞品的最新状态和备注。
- 已实现：每日自动采集仅跳过当天已有 `ok` 观测的竞品；`blocked`、`changed_layout`、`ambiguous_match` 或 `incomplete` 不再被错认为成功缓存。
- 修改文件：`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src/OperationsPages.tsx`、`desktop-next/src/bridge.ts`、`desktop-next/src/types.ts`、`desktop-next/src/phase2.css`。
- 缓存与性能：查看竞品页只读取 SQLite；网络采集仍在 Tauri 后台阻塞任务中执行，不占用 React 界面线程；只对普通瞬时错误最多重试 1 次，验证和布局变化不重试。
- 测试和构建结果：Rust `cargo check --locked`、TypeScript `--noEmit`、Vite 正式构建已通过；新增缺失销量保持 NULL、验证页识别和商品编号冲突三项回归测试，Rust 共 14 项测试全部通过。Tauri Release EXE 已重建，实际启动 8 秒仍正常运行；大小 25,317,376 字节，SHA-256 为 `69ED8F805BBAA207BCBA886497657D1903542BEA6AFE9B41E9C2A01374E497E1`。
- 尚存风险/下一步：Ozon 公开商品页不保证始终提供累计销量，因此会保留 `incomplete` 而不伪造 0；下一阶段将实现关键词排名检查配置、搜索范围和排名历史看板。

#### 同日调整：竞品验证页全自动采集

- 用户反馈：“打开系统浏览器、手工另存 HTML、再导入”不属于目标自动化流程。
- 目标流程：直连成功则自动入库；直连受限、缺少必要字段或返回验证页时，程序自动启动可见的专用 Edge/Chrome，自动打开目标商品、等待页面稳定，自动校验商品编号并写入快照。
- 人工仅在 Ozon 真正显示验证码时完成平台验证；验证通过后程序自动继续，不再要求保存或导入 HTML。
- 安全边界：使用独立 `competitor_browser_profile`，不读取用户日常浏览器 Profile、Cookie 或密码；不绕过验证码或反自动化限制。
- 已实现：竞品采集的第 1 阶段尝试 35 秒后台直连；直连失败、验证受阻或价格/累计销量不完整时，第 2 阶段自动启动专用可见浏览器，最长等待 240 秒。
- 已实现：专用浏览器每秒读取当前 DOM，自动识别验证页，要求最终 URL 商品编号与目标一致，且解析结果连续稳定后才写入快照；商品跳转错位时继续拒绝写入。
- 界面调整：删除竞品页的 HTML 路径输入、“另存网页”与手工导入按钮；单品“自动验证采集”、添加后采集、采集全部和每日自动采集共用同一条自动流程。
- 状态与证据：直连和专用浏览器分别记录 `ozon_public_page` / `dedicated_browser`，最终超时记录 `blocked`，不把验证页或空页写成商品数据。
- 测试与构建：Rust `cargo check --locked`、14 项 Rust 测试、TypeScript `--noEmit`、Vite 正式构建及 Tauri Release 构建全部通过。EXE 实际启动 8 秒未异常退出，大小 25,331,712 字节，SHA-256 为 `7B9EED9A9651D896E50A740089207B26D8F97804D17692A307B9B01400A6E53A`。
- 验证边界：本轮已完成编译、回归和启动验证；真实 Ozon 验证码仍由平台按当时风控决定，应在竞品页选择一个实际商品执行端到端采集确认；程序不尝试绕过验证。

#### 同日修复：专用浏览器只显示 Edge 新建标签页

- 原因：Edge 启动时已自带一个前台“新建标签页”，程序又通过 CDP 创建了第二个后台标签并对其导航，因此用户看到的前台页一直是 Edge 首页。
- 修复：不再新建第二个标签；等待并复用 Edge 初始标签，将竞品 URL 直接导航到该标签，然后显式调用 `bring_to_front` 保证竞品页位于前台。
- 验证：14 项 Rust 测试、TypeScript 类型检查、Vite 正式构建和 Tauri Release 构建全部通过。新 EXE 大小 25,343,488 字节，SHA-256 为 `E1752E9924E7CB84F4D07AAE2497A251D15F84CFC64FCDB81153849AE924A792`。

#### 同日继续：对照旧跟卖软件的采集队列、进度与停止模型

- 参考源：`D:\OZON 跟卖软件\新建文件夹\新建文件夹 (2)\RFBS上品工具\core.py` 的 Playwright 持久会话/首页 `goto`，以及 `app.py` 的队列、阶段进度、`cancel_requested` 和安全检查点。
- 已确认问题：当前 CDP 初始标签仍可能是 Edge 的特殊 NTP 页，对该对象执行导航未必改变用户可见页。修复方向改为显式创建 Ozon 目标、强制置前、校验实际 URL，并关闭/忽略 NTP 标签。
- 任务管理目标：后端持有单一竞品采集队列，提供运行中、总任务、已完成、成功、失败、当前商品、当前阶段和停止请求。停止不强行杀死数据库写入，在浏览器轮询或单个任务边界安全退出。
- 已实现导航修复：改回显式创建普通 CDP 页目标，导航后强制 `bring_to_front`；20 秒内持续核对实际 URL，未进入 `ozon.ru` 时重新导航，最终仍失败则记录当前 URL 并终止，不在 Edge 首页空等。
- 已实现任务控制：新增 `start_competitors_collection`、`competitor_collection_progress`、`stop_competitors_collection` 后端命令；采集全部改为立即返回的后台队列，避免界面等待整个批次。
- 已实现可视进度：React 每 700 毫秒读取一次状态，显示总任务、已完成、成功、失败、当前商品和当前阶段（排队/后台直连/专用浏览器/写入/停止/完成），并提供进度条。
- 已实现停止：“停止采集”立即设置原子停止信号；导航检查、浏览器 DOM 轮询与单品边界均检查该信号，安全结束当前步骤并将运行记录标记为 `stopped`。
- 自动日采集一致性：竞品页打开时的“今日待采集”也接入同一进度和停止状态；它与手动“采集全部”互斥，不会同时启动两个浏览器采集批次。
- 验证结果：Rust `cargo check --locked`、14 项 Rust 回归测试、TypeScript `--noEmit`、Vite 正式构建与 Tauri Release 构建全部通过。最终 EXE 大小 25,356,288 字节，SHA-256 为 `9EF1EEDDD19914A3D8B5281200CB8A9C4B3BFFEBB92B1A6084769E8AF4DACCF3`。
- 实机边界：当前环境未通过自动化测试凭空添加或改写用户竞品数据；真实 Ozon 端到端结果应以软件内现有竞品队列执行结果为准。新的 URL 校验会在失败时直接显示实际停留地址，便于下一步精确诊断。

#### 同日继续：竞品逐任务控制面板与浏览器直达修复

- 已定位截图中 Edge 仍停留在 MSN 新标签页的原因：只通过 CDP 创建或导航页面目标，不能保证 Edge 的可见首标签就是该目标。现在将竞品完整 URL 作为 Edge/Chrome 的进程启动参数，首个可见标签直接进入目标 Ozon 商品页，再用稳定商品 ID 校验最终页面。
- 未增加验证码绕过、Cookie 注入或反自动化规避。若 Ozon 要求验证，任务进入浏览器等待阶段；用户完成平台验证后软件自动继续。有限等待超时记录 `blocked`，缺失字段保持为空而不是写入 0。
- 参考旧项目 `RFBS上品工具/app.py` 的任务队列与安全停止检查点，将采集批次展开为逐条任务：每项展示序号、商品 ID、完整来源 URL、状态、当前阶段、说明、重试次数及起止时间。
- 单任务状态包含等待、采集中、停止中、已停止、成功、不完整和失败；每项均可单独停止，停止一个不会影响其他任务。正在执行的任务在网络或浏览器轮询安全检查点退出，未执行任务直接跳过。
- 保留“停止全部”，同时把正在执行和未执行任务分别标记为停止中、已停止。
- 前端任务区重构为带状态色、滚动明细和响应式布局的任务面板，解决只显示总数、无法判断和控制单条任务的问题。
- 验证结果：Rust `cargo check --locked` 通过；Rust 14 项测试全部通过；TypeScript `tsc --noEmit` 通过；Vite 生产构建及 Rust Release 构建通过。新 EXE 大小 25,074,176 字节，SHA-256 为 `72F84CFF18F93B688B9FE2DE66E5C39D293F9FE3125A0E036F07A559747041C7`。

#### 同日修复：双击后 Edge 显示 localhost 拒绝连接

- 现象属于旧入口：截图为系统 Edge 的 `ERR_CONNECTION_REFUSED`，说明被点击的文件仍在尝试打开本地网页服务；正式 Tauri 客户端使用内嵌 WebView，不会把主界面打开到 Edge，也不依赖 localhost。
- 核查发现父目录同时存在 `.pnpm-store` 内 2026-08-25 的旧同名构建缓存，以及仓库中的旧 Python 构建脚本，容易误点旧文件或旧快捷方式。
- 已把本轮正式 Tauri Release 固定复制到项目根目录 `ozon-analytics-next.exe`，以后可直接双击该文件，不需要 CMD、Python、npm 或本地服务。
- 实测根目录 EXE 启动后持续运行 8 秒且未异常退出；大小 25,074,176 字节，SHA-256 为 `72F84CFF18F93B688B9FE2DE66E5C39D293F9FE3125A0E036F07A559747041C7`。

#### 同日二次修复：Release 窗口仍指向 localhost

- 用户复测证明窗口标题虽为 Ozon ERP，但内嵌 WebView 仍显示 `localhost ERR_CONNECTION_REFUSED`。最终根因是上一轮直接执行了 `cargo build --release`：该命令没有经过 Tauri CLI 的发布上下文，未启用内嵌资源使用的 `custom-protocol`，所以编译产物仍读取 `devUrl=http://localhost:1420`。
- 已改用项目唯一正确的发布流程 `desktop-next/scripts/build-tauri-release.cmd`：先执行前端生产构建，再由 Tauri CLI 使用发布协议编译 `--no-bundle` EXE。
- 新产物已覆盖项目根目录 `ozon-analytics-next.exe`。实际启动后用 Windows `PrintWindow` 捕获应用窗口，确认显示 ERP 经营总览、本地店铺数据和图表，不再出现 localhost 页面。
- 正确 EXE 大小 25,332,224 字节，SHA-256 为 `E4E29603E18D2C1B1A9630AB2667FEAC8954A6EAFC70F38007655CA8ED4B50A5`。
- 后续约束：正式交付不得再用裸 `cargo build --release`；必须运行 Tauri CLI 构建脚本。裸 Cargo 构建仅允许用于编译/测试验证，不得复制为用户发布 EXE。

#### 同日调整：普通浏览器可访问、自动化 Edge 返回 Ozon 断网页

- 用户用同一商品 `2578856473` 证明普通 Chrome 与手工 Edge 均可正常访问，因此排除商品 URL、DNS和整机网络故障；此前“系统无法直连”的结论修正为“自动化独立浏览器会话受阻”。
- Ozon 返回带事件编号的俄文“似乎没有连接”页面，而地址栏仍是正确商品 URL；这是该独立会话的受阻响应，不能当作商品下架或真实销售数据。
- 合规调整：竞品采集优先使用已安装的 Google Chrome，Edge 仅作为回退；Chrome 与 Edge 使用各自独立 Profile，避免两种浏览器共用同一缓存；恢复自动化库默认关闭的后台页面网络和旧 NetworkService 强制参数，但保留明确的自动化标记，不加入隐藏自动化或绕过验证码的参数。
- 验证：Rust `cargo check --locked` 通过，14 项 Rust 测试通过，前端生产构建与 Tauri Release 构建通过。
- 正在运行的根目录 EXE占用文件，无法在线覆盖，因此本轮候选发布为 `ozon-analytics-next-chrome.exe`，大小 25,333,248 字节，SHA-256 为 `9B3C011B516B312C5615AC11246553DDE0713A55851361EA0DA539BFD68E5372`。关闭旧 Ozon ERP 后可将其覆盖回正式文件名。


### 2026-08-26：修复月度缺成本编辑器构建错误并重新构建

- 目的：修复 GitHub 最新提交中月度缺成本编辑器条件渲染缺少结束大括号导致的 TypeScript `TS1005` 错误，恢复可构建状态。
- 修改模块/文件：`desktop-next/src/OperationsPages.tsx`。
- 数据口径或数据库变化：无；仅修复 JSX 语法，不改变成本保存和月度盈亏重算逻辑。
- 缓存与性能影响：无。
- 测试和构建结果：TypeScript `--noEmit`、Vite 正式构建通过；Rust 11 项单元测试全部通过；Tauri Release 构建通过。新 EXE 为 23.81 MB，直接启动后持续运行 8 秒且未立即退出，SHA-256 为 `923615C9664C8459DA7623BD6FAFC32B539514397BF9F2A2A76DC0544AC9E69D`。
- 尚存风险/下一步：继续完成 RFBS 属性、校验、正式发布、轮询和台账回写链路。

### 2026-08-26：统一新旧月度利润口径并修复 Finance 重复累加

- 目的：新版本同时明确展示税前利润和税后利润，并复核 2026 年 7 月旧版与新版月度盈亏差异。
- 修改模块/文件：`desktop-next/src/OperationsPages.tsx`、`desktop-next/src-tauri/src/lib.rs`。
- 核对结论：旧版税前利润公式为“Finance/应计净额 − 已交付商品采购成本 − 已交付商品头程”；税后利润再扣“销售额 × 税率”和“正向 Finance 净额 × 回款手续费率”。新版原先把下单件数作为成本件数，包含尚未交付或退货订单，和旧版按已交付件数计成本的口径不一致。
- 界面变化：月度盈亏第一张利润卡改为“税前利润”，第三张保留“税后利润”，并直接显示税前计算口径，避免把 Finance 结算净额误认为利润。
- 数据逻辑变化：采购与头程优先使用同 SKU 的已交付数量；没有交付快照时才回退到订单量。业务报表缓存版本升级为 `finance-v3-delivered-cost-units`。
- Finance 根因与修复：部分 `/v3/finance/transaction/list` 记录没有稳定 `operation_id`，旧逻辑以“响应序号+日期”生成主键；分页排序改变后重复同步会把同一笔交易再次插入，导致 Finance 净额及利润随同步次数增长。新逻辑先完整获取全部 API 分页，成功后在同一数据库事务内替换所选日期区间，并清除业务报表明细缓存；获取失败不会删除旧数据，重复成功同步也不会叠加。
- 截图对账：旧版税前利润约 ₽1,039,853；截图中的新版约 ₽899,885.99。两版截图并非同一 Finance 缓存快照（旧版显示 22,879 笔，新版期间构成显示 25,989 笔），同时成本数量口径不同，因此不能只用最终利润反推单一差额。修复后必须对同一店铺、同一月份重新同步 Finance，再以相同已交付成本口径对账。
- 数据修复方式：升级后点击该月“同步应计费用”，成功响应会安全替换该月旧 Finance 缓存并重算；不直接离线猜测、删除或合并历史流水，避免误删金额相同但真实存在的不同交易。
- 缓存与性能影响：同步期间 API 请求仍在数据库事务之前；只有全部读取成功后才短暂执行区间替换，页面后台任务机制不变。
- 测试和构建结果：TypeScript/Vite 正式构建与 Tauri Release 编译通过；仅保留既有 `headless_chrome::wait_for_initial_tab` 弃用警告。根目录 EXE 已更新，大小 25,338,368 字节，SHA-256 为 `8CC46279611B11502AC6A5EB6357681BB5E77BBFF2764C82D7898E15F1A549F0`。
- 尚存风险/下一步：Ozon 后台后续若提供永久稳定的流水 ID，应优先保存平台 ID；当前通过成功后的区间原子替换保证幂等。

### 2026-08-26：修复竞品正常商品页误判、可见价格和主图采集

- 目的：正常 Ozon 商品页右上角已显示价格时必须采集售价，同时采集商品主图；公开页面不提供销量时保留空值并允许用户手工填写。
- 修改模块/文件：`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src/OperationsPages.tsx`、`desktop-next/src/bridge.ts`、`desktop-next/src/phase2.css`。
- 根因：旧判断对整份 HTML（包括 Ozon 自身 JavaScript）搜索 `captcha/проверка`，正常页面脚本包含这些单词时会误判为 `Antibot Challenge Page`；旧解析器只读取旧版 JSON 的 `price/cardPrice` 和 `og:image`，没有读取当前 SPA 已渲染的价格组件与商品图库。
- 采集变化：验证限制只根据明确挑战页标题及可见提示判断；浏览器从可见价格组件读取第一个卢布价格，并优先从商品图库中选择尺寸足够的主图，随 HTML 一起校验和入库。支持带普通空格、不换行空格的价格（如 `1 686 ₽`）。
- 销量口径：累计销量不再是采集成功的必要字段。价格和主图齐全即标记公开页面采集成功；销量为空不会写成 0。每张竞品卡新增“手填当前累计销量”和“保存销量快照”，日/周/月销量继续使用相邻累计快照差计算。
- 测试和构建结果：新增可见价格 `1 686 ₽`、主图及空销量解析回归用例；TypeScript/Vite 与 Tauri Release 编译通过。正式 EXE 正在运行并占用文件，因此输出候选 `ozon-analytics-next-competitor-fix.exe`，大小 25,329,152 字节，SHA-256 为 `B94236102C561B3A6ADDE70776F7068BD5E4DDA4050234E07326EA3C86DB4D94`。
- 尚存风险/下一步：关闭旧 Ozon ERP 后，将候选 EXE 改名覆盖 `ozon-analytics-next.exe`；之后对原先误判的竞品重新执行采集快照。

### 2026-08-26：二次审计 Ozon 应计费用总账与分类

- 目的：针对新版、旧版与 Ozon 后台应计费用相差过大的问题，直接审计 2026-07 原始 Finance API 表，而不是用利润结果倒推。
- 审计证据：当前店铺数据库 `shop_9ce5632eec80.db` 中 2026-07 共 22,879 笔 Finance 原始记录，`COUNT(DISTINCT raw_json)` 同为 22,879；`SUM(amount)=₽3,345,905.85`、`SUM(accruals_for_sale)=₽10,831,284.33`，分别与后台总计 ₽3,345,906、销售和退货 ₽10,831,284 一致。
- 截图差异根因：出错截图显示 48,868 笔，销售/退货 ₽23,141,883.66、应计费用 -₽16,294,655.90，是修复前旧进程/旧报表快照重复累计的结果；不是 API 当前返回值，也与采购成本填写无关。
- 分类逻辑问题：新版分类卡原先仅累计 `services[]`，遗漏直接记在 operation `amount` 上的 CPC/CPO、外部推广、提前回款和 Premium 等费用；因此即使总账恒等式正确，广告等分类仍会与后台不一致。
- 分类修复：每笔交易使用 `amount = accruals_for_sale + sale_commission + services + residual`，将 residual 按 `operation_type + operation_type_name` 归类。`StarsMembership` 不再误归广告；CPC、按订单推广、外部推广、评价推广、Premium、subscription、cashback 纳入后台“推广和广告”口径。
- 复核结果：代理佣金为 -₽4,781,717.35，对应后台 -₽4,781,717；推广和广告为约 -₽981,325.49，对应后台 -₽981,325；应计费用总额继续以 Finance 恒等式计算为 -₽7,503,247.24，对应后台 -₽7,503,247。
- 修改模块/文件：`desktop-next/src-tauri/src/lib.rs`；沿用上一轮成功后按日期区间原子替换 Finance 缓存的幂等同步修复。
- 测试和构建结果：TypeScript/Vite 与 Tauri Release 编译通过。候选程序为 `ozon-analytics-next-finance-audit-fix.exe`，大小 25,331,200 字节，SHA-256 为 `258E1C45E2F63F85735E8FCD5EE309AF44A6C82B2E7F2C89E84713D48E55700D`。
- 操作要求：必须关闭仍占用旧正式 EXE 的 Ozon ERP，再启动本候选版本；对 2026-07 执行一次“同步应计费用”。成功后页面应显示 22,879 笔，而不是 48,868 笔。

### 2026-08-26：跨境店 2026-08-20 至 2026-08-26 新旧利润差异审计

- 目的：解释旧版跨境实时预估利润 ¥2,856 与新版无法给出完整利润的原因，并区分销售、广告、成本、费率及 Finance 对账口径。
- 数据完整性：跨境店 Finance 当前共 8,503 笔，`COUNT(DISTINCT raw_json)` 同为 8,503，不存在本土店此前的重复累计问题；缓存日期为 2026-05-28 至 2026-08-25。
- 金额桥接：旧版销售约 ¥18,495、广告约 ¥2,158、平台费约 -¥2,387、采购和运费约 -¥11,094，利润约 ¥2,856。新版销售 ¥18,494.65、广告 ¥2,157.70、平台费 -¥2,476.37、采购和运费 ¥11,076.21；若暂不执行缺成本保护，算术结果约 ¥2,784.37，与旧版相差约 ¥71.63，而不是数量级错误。
- 费率差异：旧截图使用佣金 11.57% / 收单 1.61%（样本截至 2026-08-19）；当前 API 历史缓存按完整结算样本计算为佣金约 11.61% / 收单约 1.89%。平台费差约 ¥89，是两版利润差的主要来源。跨境实时利润采用历史已结算费率估算，不等于选定下单日期内的最终 Finance 结算。
- 完整性阻断：当前期间新增 SKU `5302459703`，销量 1 件、销售额约 ¥34.58、采购成本 ¥6，但 `weight_kg` 为空，因此无法套用跨境定价参考运费公式。新版选择显示“成本/历史费率未完整”，避免把未知运费当作 0；旧截图生成时显示 26 个出单 SKU、0 个缺成本，数据快照不同。
- Finance 对账列：按财务发生日期汇总，销售额按下单日期汇总；单 SKU 与期间总计不能直接作为实时利润公式的收入替代项。它只用于结算对账。
- 修复建议：在商品成本中为 SKU `5302459703` 填写真实重量后重新打开报表；不要为了得到利润数值而把缺失重量默认为 0。若要完全复现旧版金额，还必须固定相同的 Finance 历史快照和费率样本截止日。
- 代码变化：无。本条为数据和口径审计记录。

### 2026-08-26：竞品采集迁移检查点（旧版 Python/Playwright 接入中）

- 目的：按用户指定，复用 `D:\OZON 跟卖软件\新建文件夹\新建文件夹 (2)\RFBS上品工具\core.py` 的持久化浏览器、页面稳定等待、商品 ID 校验和图库筛选思路，替换新版中不稳定的纯 Rust 浏览器采集链路。
- 当前节点：新增根目录 `competitor_collector.py`，并已打包出随发布包携带的 `competitor-collector.exe`；Rust 已新增 `collect_competitor_python_html`，负责启动独立采集进程、轮询停止信号、超时终止、读取 JSON、校验商品 ID，并把价格和主图交给现有 SQLite 快照逻辑。下一步从 `refresh_competitor_for_run` 的浏览器回退分支继续验证。
- 保留的旧版逻辑：优先 Edge、Chrome 回退；独立持久化 profile；真实可见页面；DOM 稳定两轮后返回；右上角卢布价格；Ozon CDN 商品主图；最终 URL 商品号一致性检查。
- 未迁移内容：旧版参数 `--disable-blink-features=AutomationControlled` 会隐藏自动化特征，因此未复制；不导入 Cookie、不绕过验证码或平台访问限制。公开页面没有可信累计销量时仍返回空值，允许 ERP 手工保存销量快照。
- 本轮实测：普通 Edge/Chrome 已能够自动打开商品 `2578856473` 的真实 Ozon 页面，页面显示售价 `1666₽` 和主图；独立 Python 源码第一次运行遇到页面导航导致执行上下文销毁，已增加导航期间重试。随后一次测试被任务中断，尚未取得“Python JSON 成功 → Rust 写入 SQLite”的完整证据。
- 当前状态：**未完成、可继续**。GitHub 本次提交是明确的迁移检查点，不代表竞品采集已验收成功。
- 下一步：重新打包最新 `competitor-collector.exe`，单独运行确认返回 `ok=true/name/price/image`；再构建 Tauri Release，执行 ERP 单任务采集并查询 `competitor_snapshots`；成功后补充截图、EXE 哈希和最终验收记录。

### 2026-08-26：复用旧版“跟卖模式”商品采集逻辑

- 已核实外部旧源码：跟卖自动任务第 1 阶段调用 `scrape_reference`；直连缺少完整图库时自动进入 `scrape_reference_browser`，使用持久化 Edge/Chrome 会话等待验证页结束，并校验最终 URL 的 Артикул，防止采集到错误变体。
- `competitor_collector.py` 已复用旧版的固定左侧缩略图轨道识别、中央预览图排除、`wc2000` 高清地址转换、图库 URL 去重、页面水合及稳定轮询；同时保留竞品模块的可见售价读取和销量空值纪律。
- Python 采集器现在返回主图、完整图库、图库识别模式和来源；Rust 桥接将这些字段写入采集证据，并继续把主图、售价交给 `competitor_products` / `competitor_snapshots`。
- 新增 `scripts/build-competitor-collector.ps1`，用隔离 Python 3.12 打包采集器，并在 Release 目录存在时自动复制到主程序旁。
- 本节点的静态迁移和采集器打包已完成；仍需使用真实 Ozon 商品执行 ERP 单任务采集，并查询 SQLite 快照完成线上页面验收。

### 2026-08-26：月度盈亏采购成本口径复核

- 2026 年 7 月当前缓存有 6,718 件下单量，但 `delivery_events` 与 Seller Analytics 的妥投字段均为空；旧实现静默回退到全部下单量，按 `采购成本 CNY × 14 RUB/CNY × 6,718 件` 核算，得到截图中的 ₽2,134,538.56。
- Finance 中同期有 5,902 笔可精确归属 SKU 的 `OperationAgentDeliveredToCustomer`。按相同成本重算为 ₽1,866,705.96；旧口径多计 ₽267,832.60。
- 新版月度盈亏的成本件数优先级改为：Posting 交付事件 → Finance 已交付流水 → 0，不再把取消、退货或尚未履约的全部下单件数直接计入采购成本，并提升缓存指纹版本使旧报表缓存自动失效。旧 Python 的日常经营预估仍按下单量估算，避免把“经营预估”和“已结算盈亏”错误合并。

### 2026-08-26：新旧版本数据库彻底隔离

- 问题确认：新版原 `locate_data_dir` 会沿 EXE 祖先目录查找 `data/shops.json`，因此与旧 Python 共用 `data/ozon_analytics.db`，存在运行时串库风险。
- 新版唯一数据根目录改为 `data-next/`；默认本土店使用 `ozon_next_default.db`，其他店铺使用 `shops/shop_next_<店铺ID>.db`。WB、浏览器会话、竞品和上品运行数据也全部落在新版根目录下。
- 首次启动若只有旧 `data/`，使用 SQLite `VACUUM INTO` 建立一致性快照，只迁移一次；新注册表写入完成后，后续启动只识别带 `database-generation.json` 的 `data-next/`，不再打开旧数据库。
- 一次性迁移保留 API 配置、成本资料和历史业务数据，但清空月度报表缓存、分析缓存和同步断点，防止继承旧版计算结果。旧数据库不删除、不覆盖，可作为只读回退备份。
- Rust Release 已使用项目 `.cargo/config.toml` 的 rsproxy 稀疏镜像离线缓存完成构建；竞品采集测试 4/4 通过。首次直接执行 `cargo build --release` 会遗漏 Tauri 的 `beforeBuildCommand`，导致 EXE 仍访问 `localhost:1420`；已改用唯一正确入口 `desktop-next/scripts/build-tauri-release.cmd`，先生成 Vite `dist` 再嵌入静态资源。修复后 `ozon-analytics-next.exe` SHA-256 为 `795844FA5F4D557389FDF35BFCF839C8F3C25BE8052C245EACB3DE5491BDA217`，配套 `competitor-collector.exe` SHA-256 为 `3541ABB3F99059A6A9BD5316CA74CA6D71698411A72AC48FB1DDEBE064F6C728`。
- Release 启动验收：生产构建已嵌入 `index-Bj_BlHo2.js`、`react-vendor-B1co94AF.js` 等资源；错误进程已关闭，交付 EXE 保留在 `desktop-next/src-tauri/target/release/`。
- 相关文件：`competitor_collector.py`、`desktop-next/src-tauri/src/lib.rs`、竞品任务/进度前端文件及本 Markdown。

### 2026-08-26：月度盈亏成本完整性与全卡片明细

- 根因：2026-07 的已交付成本口径中有 2 件商品缺少头程成本，分别属于 SKU `2914266239` 和 `3450387569`；税前利润因此显示“成本未完整”。原“缺成本 SKU”卡片却仍按下单销量查询，错误显示为 0，造成同一页面口径矛盾。
- 数据口径修复：月报、缺成本 SKU 数量和缺成本明细统一使用“Posting 已交付事件优先、Finance `OperationAgentDeliveredToCustomer` 兜底”的已交付件数。7 月应显示缺成本 2 件、2 个 SKU；补齐两项头程成本后，税前及税后利润自动恢复计算。
- 交互变化：月度盈亏顶部税前利润、Finance 净额、税后利润以及“期间构成”的全部汇总卡均可点击。Finance 分类继续展示逐项 API/服务明细；销售、订单、广告展示逐日明细；成本、税费、利润、归属和对账卡展示计算组成、数据来源与口径说明。
- 缓存：报表指纹提升为 `finance-v5-consistent-missing-cost`，旧的矛盾缓存会自动失效，无需删除业务数据。
- 修改模块/文件：`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src/OperationsPages.tsx`、本 Markdown。
- 验证：TypeScript/Vite 正式构建通过；Rust `cargo check --offline` 通过。SQLite 对 2026-07 的同口径复核结果为缺成本 2 件 / 2 个 SKU。

### 2026-08-26：竞品采集器 Windows 输出编码修复

- 错误现象：竞品任务进入 `incomplete`，提示 `stream did not contain valid UTF-8`；失败发生在 Rust 读取采集器标准输出阶段，尚未进入商品链接、价格或图片校验。
- 根因：PyInstaller 采集器继承 Windows 控制台代码页，`ensure_ascii=False` 输出的商品名称或错误信息可能成为本地编码字节，而 Rust `read_to_string` 要求严格 UTF-8。
- 修复：采集器 IPC 改为 ASCII-only JSON（Unicode 使用 JSON 转义，解析后内容不丢失）；Rust 改为字节读取、兼容旧采集器的有损解码，并从输出中提取 JSON 对象，因此升级过程中旧、新 sidecar 都不会再触发 UTF-8 边界错误。
- 修改模块/文件：`competitor_collector.py`、`desktop-next/src-tauri/src/lib.rs`、本 Markdown。
- 验证：采集器单元测试 2/2 通过；`competitor-collector.exe` 已重新打包并复制到 Release 目录；Tauri Release 构建通过。

### 2026-08-26：月度盈亏全公式复核与配送明细统一

- 差异根因：配送卡片将常规配送与末公里配送合并为“配送费用”，但点击明细仅过滤 `delivery`，遗漏内部分类键 `last_mile`。因此卡片为 ₽-927,059.03，明细当时只显示 ₽-850,903.28。
- 配送复算：常规配送 `MarketplaceServiceItemDirectFlowLogistic` 为 6,781 条 / ₽-850,903.28；末公里 `MarketplaceServiceItemRedistributionLastMileCourier` 与 `MarketplaceServiceItemDeliveryToHandoverPlaceOzon` 合计 6,504 条 / ₽-76,155.75；两者合计 ₽-927,059.03，与卡片完全一致。
- Finance 全分类复核：销售/退货 ₽10,831,284.33；佣金 ₽-4,781,717.35；广告 ₽-981,325.49；配送 ₽-927,059.03；退货物流 ₽-86,122.84；收单 ₽-431,148.84；仓储 ₽-118,823.44；罚款 ₽-11,489.68；其他 ₽-147,691.81。22,879 条原始记录按 `amount` 汇总为 ₽3,345,905.85；逐项恒等式误差仅约 ₽0.00000007（浮点舍入）。
- 利润公式复核：采购成本 ₽1,866,705.96、头程 ₽585,137.73；已结算税前利润 = Finance 净额 − 采购 − 头程 = ₽894,062.16；税额 = 销售额 ₽12,570,917 × 3% = ₽-377,127.51；提现费 = Finance 净额 × 10% = ₽-334,590.59；税后利润约 ₽182,344.07。
- 修复：末公里和交接点服务统一使用 `delivery` 分类键，配送卡片和点击明细从源头采用同一分类；新增配送、退货、收单、仓储及广告分类回归测试。
- 修改模块/文件：`desktop-next/src-tauri/src/lib.rs`、本 Markdown。测试结果：Finance 分类测试 2/2 通过。

```markdown
### YYYY-MM-DD：更新标题

- 目的：
- 修改模块/文件：
- 数据口径或数据库变化：
- 缓存与性能影响：
- 测试和构建结果：
- 尚存风险/下一步：
```

### 2026-08-27：同步 GitHub 正式版 1.0.0 并重建启动器

- 目的：从 `https://github.com/heibaiyuanfen/ozon` 获取后续更新，重新构建桌面启动器和 Windows 安装程序。
- Git 节点：本地 `main` 已从 `7d811bb` 快进至 `da5770c`；包含 `2e32e31 fix: restore compatibility after upstream update` 与 `da5770c release: Ozon Analytics desktop 1.0.0`。拉取前的临时 Rust 调试修改单独保存在 `stash@{0}`（`local pre-da5770c compile fix`），未覆盖正式版源码。
- 修改模块/文件：本次主要接收远端 28 个文件的更新，包括新版本数据隔离、竞品 Python/Playwright 采集器及构建脚本、经营增长/商品差异化/跨境运营页面、Finance 与月度盈亏修复；本地仅追加本条迁移记录，没有改写业务数据。
- 数据口径或数据库变化：沿用正式版 `data-next/` 独立数据库方案；原 `data/`、`node_modules/` 与用户运行数据均保留。首次运行时按正式版迁移规则建立新版数据库快照。
- 测试和构建结果：`tests/test_competitor_collector.py` 2/2 通过；Vite 正式前端构建通过；Tauri 1.0.0 Release 构建通过；NSIS 安装包构建通过。根目录启动器已更新为本次构建，SHA-256 `9AF05A54EE68D17BB82A06215673E8EB00B19B07F1B2E51D8647305E4E330EC7`；配套采集器 SHA-256 `C54516F33BB80BEEE94EE419032B351AE5CCAEA1AA841F81F87864C28D3821BE`；安装包 SHA-256 `AF2E5C1359BC433746B9842B163BA9127E5903928A08DA6820038179569D6C1D`。
- 交付位置：根目录 `ozon-analytics-next.exe`；采集器 `competitor-collector.exe`；安装包 `desktop-next/src-tauri/target/release/bundle/nsis/Ozon Analytics_1.0.0_x64-setup.exe`。
- 尚存风险/下一步：当前机器未安装 `uv`，所以本轮没有从 Python 源码重新打包采集器，而是继续配套仓库现有且已通过 IPC 修复构建的采集器。后续修改 `competitor_collector.py` 后，必须先运行 `scripts/build-competitor-collector.ps1` 再发布。

### 2026-08-27：清理重复构建产物并完成旧库到新库迁移核验

- 目的：缩减项目体积，同时保留源码、开发依赖、业务数据、正式程序和可安装发布包；确认旧版 `data/` 的数据完整进入新版 `data-next/`。
- 清理范围：删除可重新生成的 Rust `desktop-next/src-tauri/target/`（其中 Debug 约 6.23 GB、Release 中间产物约 2.45 GB）、PyInstaller `build/`/`dist/`、Python 缓存、6 张运行诊断截图、10 个历史候选启动器，以及旧竞品采集测试产生的 10 组临时浏览器 profile。正式安装包已先复制到根目录 `release/`，没有随 Target 缓存删除。
- 保留内容：`desktop-next/node_modules/`、所有源码和锁文件、旧版 `data/` 业务数据库、新版 `data-next/` 业务数据库、根目录正式 `ozon-analytics-next.exe`、`competitor-collector.exe` 和 `release/Ozon Analytics_1.0.0_x64-setup.exe`。
- 数据迁移结果：正式版在 2026-08-27 首次启动时通过 SQLite `VACUUM INTO` 将 4 个店铺数据库和 WB 数据库建立到 `data-next/`，并生成 `database-generation.json`。逐店核对后，旧库与新库共有业务表的行数一致；差异仅为设计上主动清空的 `business_report_cache`、`analytics_detail_cache`、`sync_progress`，以及新版自动新增的扩展表 `competitor_manual_metrics`。
- 店铺映射：`data/ozon_analytics.db` → `data-next/ozon_next_default.db`；三个 `data/shops/shop_<id>.db` → 对应的 `data-next/shops/shop_next_<id>.db`。旧库仍完整保留，作为只读回退副本，不再被新版运行时打开。
- 体积变化：项目约从 10 GB 降至约 552 MB；其中旧数据约 141 MB、新数据约 140 MB、`node_modules` 约 193 MB。后续构建会重新生成 `target/`，完成发布后可再次安全清理。
- 尚存风险/下一步：不要手工把两个数据库目录混合使用。新增业务数据只写入 `data-next/`；如需重新执行全量迁移，应先关闭程序、备份两个目录，并明确采用覆盖还是增量合并策略。

### 2026-08-27：竞品逐任务手动采集与库存—约仓集群联动

- 目的：根据用户提供的 `新建文件夹(2).rar` 和旧版 `RFBS上品工具` 源码，恢复“任务由用户明确启动、每项可单独停止”的采集控制；迁移旧版库存集群配送量与 FBO 约仓计划的联动。
- 旧版逻辑核对：竞品能力来自 `app.py` 的任务队列/协作式取消和 `core.py` 的 `scrape_reference` 持久浏览器、页面稳定等待、商品身份校验与图库水合。新版保留可核验来源、时间、状态、重试和证据字段；验证码、访问限制或不公开销量仍标记为受阻/空值，不绕过限制或使用 AI 猜测。
- 竞品变化：打开竞品模块只读取本地任务和最近进度，不再启动采集，也不再每小时自动采集；添加链接只创建待采集任务。后端新增 `start_competitor_collection_task`，每张卡片提供“开始采集/停止采集/停止中”，原全量运行仍需用户主动点击。采集器移除隐藏自动化特征的浏览器参数。
- 约仓变化：约仓页新增库存集群计划表，按 SKU/货号/商品/集群检索，展示可售、在途、已申请、集群日均销量、目标天数建议量和实际约仓数量；保存到共享 `replenishment_plan` 后，库存管理与约仓读取同一条 `SKU + macrolocal_cluster_id` 计划记录。
- 模式区分：`CROSSDOCK/越库` 明确要求选择 Ozon 越库发货点，由平台转运到目的仓；`DIRECT/直送` 直接送往草稿计算出的目的仓，不选择越库发货点。本节点完成数量计划与模式选择迁移；真实创建草稿、选择目的仓和预约时段仍沿用严格确认、写操作不自动重试的安全边界。
- 修改模块/文件：`competitor_collector.py`、`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src/bridge.ts`、`desktop-next/src/types.ts`、`desktop-next/src/OperationsPages.tsx`、本 Markdown。
- 测试和构建结果：TypeScript/Vite 正式构建通过；竞品采集器单元测试 2/2 通过；Rust `cargo check` 与 Tauri Release 构建通过（仅保留既有未使用/弃用警告）。根目录启动器已更新，SHA-256 为 `FF35FAD391F69D1754FB4901905C4B17928D32117535B05976D6ACE91AA72612`。实际启动后确认“约仓计划”页面正常渲染，真实显示库存集群、已保存配送量、越库/直送说明及现有供应单。
- 清理：用于阅读 RAR 的 `.legacy-review-20260827/` 和约 4 GB 可再生的 Rust `target/` 已删除；源码、`node_modules/`、`data/`、`data-next/`、根目录正式 EXE 和原始 RAR 均未删除。
- 尚存风险/下一步：下一节点应把已选集群计划接入旧版四阶段远程流程：创建 DIRECT/CROSSDOCK 草稿 → 读取草稿目的仓 → 查询草稿时段 → 手工确认后创建真实供应单；任何写入都不得在页面打开时触发。

### 2026-08-27：竞品商品信息采集失败复查（候选采集器待验收）

- 目的：根据用户反馈和商品 `4198227898` 的失败截图，重新阅读本文档中竞品跟踪模块的全部更新历史，核对当前 Python/Playwright 源码、随程序运行的 sidecar 二进制以及真实浏览器行为，修复价格、主图和商品身份信息采集。
- 历史结论复核：本文档此前已经记录“普通 Chrome 以及用户手工输入链接的 Edge 可以访问，隔离自动化 Edge 可能返回 Ozon 的俄文‘Похоже, нет соединения’合成拦截页”；也记录了 Chrome 优先、Edge 回退、独立持久化 profile、最终 URL 商品号校验、右上角可见价格和 Ozon CDN 主图解析策略。销量不是公开可信字段时继续留空，不填 0、不使用 AI 猜测，也不绕过验证码或平台访问限制。
- 本轮发现的直接问题：项目根目录正式 `competitor-collector.exe` 的时间为 2026-08-26 18:36:59、大小 48,259,645 字节，早于 2026-08-27 修改后的 `competitor_collector.py`。因此应用实际调用的是旧 sidecar，源码中的后续修改并未进入正式程序；截图里的 Edge 启动行为及 `--no-sandbox` 警告不能代表当前 Python 源码的最终行为。
- 已完成源码调整：`competitor_collector.py` 的浏览器顺序改为 Google Chrome 优先、Microsoft Edge 回退；Chrome 与 Edge 分别使用独立 profile 子目录，避免失败会话或站点状态相互污染；采集结果的 `source` 会记录实际使用的浏览器通道。没有加入隐藏自动化特征、Cookie 导入、验证码处理或其他绕过参数。
- 候选构建：由于机器没有可直接使用的系统 Python/`uv`，已使用工作区隔离依赖重新打包候选 `.collector-build/dist/competitor-collector.exe`。候选文件大小 48,849,281 字节，SHA-256 为 `35F534A9F1DB9B877151399358221E8343BD60706A33397B43E7D4BD0F12F7C6`。
- 真实运行结果：已直接以商品链接 `https://www.ozon.ru/product/4198227898/`、期望商品 ID `4198227898` 启动候选采集器。进程没有快速返回成功 JSON，而是持续等待页面达到可解析状态，说明真实链路仍存在页面受阻或稳定等待未结束的问题，尚未取得价格、主图写入 SQLite 的验收证据。
- 截图检查限制：尝试通过 Windows 界面检查能力读取正在运行的 Chrome 窗口时，工具无法以足够置信度确认当前 URL，按安全规则终止了界面检查。本节点没有尝试绕过页面限制，也没有把不确定页面误报为采集成功。
- 正式文件状态：**候选采集器尚未覆盖根目录正式 `competitor-collector.exe`，正式启动器也尚未重新构建。** 这是有意保留的安全边界，避免把只完成打包、但未完成真实页面与 SQLite 验收的候选版本作为正式交付。
- 修改模块/文件：`competitor_collector.py`、本 Markdown；候选构建位于临时 `.collector-build/`，不属于最终交付节点。
- 尚存风险/下一步：先取得候选进程的最终 stdout/stderr 和退出状态；若 Chrome 返回可识别的受阻页，应把 `status/final_url/page_title/evidence/browser` 明确写入失败 JSON，并有限次回退 Edge，而不是无限等待。只有在单独运行返回正确商品 ID、价格和主图后，才能替换正式 sidecar；随后必须执行 ERP 单任务采集、查询 `competitor_products`/`competitor_snapshots`、重新构建 Tauri Release，并补记正式 EXE 哈希和验收截图。

### 2026-08-27：竞品采集纯 Rust 复现与受阻错误修复

- 目的：解决 GitHub 正式版继续调用旧 `competitor-collector.exe`、浏览器显示 `--no-sandbox` 警告、Ozon 返回俄文“Похоже, нет соединения”后界面只记录 `TargetClosedError` 的问题；同时回答“是否可不用 Python”——正式竞品主流程现已由 Rust 完整复现。
- 根因确认：历史 SQLite 中商品 `4198227898` 等失败记录确实保存为 `blocked: TargetClosedError: Target page, context or browser has been closed`；截图中的真实页面同时是 Ozon 生成的“似乎没有连接”受阻页。前者只是 Playwright 页面关闭/清理阶段覆盖了更有用的诊断，后者是 Ozon 对独立自动化会话施加的访问限制，不是商品 URL、价格正则或 SQLite 写入错误。仓库根目录 sidecar 曾早于 Python 源码，也是 GitHub 下载后实际逻辑与源码不一致的直接发布问题。
- Rust 采集逻辑：`refresh_competitor_for_run` 先用 `ureq` 读取公开页并校验最终重定向 URL 的 Артикул；直连缺少价格、主图或完整图库证据时进入 `headless_chrome` 可见浏览器。浏览器按 Chrome → Edge 回退，分别使用持久化 profile，保留正常沙箱并移除库默认的 `--enable-automation`、后台网络禁用参数，使用 `ru-RU` 页面语言；没有导入 Cookie、隐藏自动化特征或绕过验证码。
- 旧版能力复现：Rust 页面脚本复用了固定左侧缩略图轨道识别、中央预览图排除、Ozon CDN `wc2000` 高清转换、图库去重、页面水合和稳定轮询；同时校验最终商品号、读取可见卢布售价，并保持销量未公开时为 `NULL`。单图商品可用浏览器图库模式证明完整性，普通直连仅有 `og:image` 时不会被误判为完整采集。
- 错误与证据：Ozon “似乎没有连接”会立即切换另一浏览器；验证码/安全验证页保留窗口等待人工完成。Chrome/Edge 都受阻时记录可读的 `blocked` 原因，页面关闭也转为受控诊断，不再向界面泄漏 `TargetClosedError`。`competitor_observations.evidence` 写入标题、原始价格、完整图库、图库模式和采集来源；`competitor_products`/`competitor_snapshots` 只在校验成功后写入主图与价格。
- Python 状态：`collect_competitor_python_html` 和旧扩展采集实现被编译条件明确排除，正式 EXE 中不再包含 `competitor-collector` sidecar 路径；根目录 `competitor_collector.py`、打包脚本和 5 个测试仅保留为兼容/迁移参考，不参与正式竞品任务。
- 修改模块/文件：`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src-tauri/tauri.conf.json`、`competitor_collector.py`、`scripts/build-competitor-collector.ps1`、`tests/test_competitor_collector.py`、竞品任务前端文件及本 Markdown。
- 测试和构建结果：Rust 全库测试 23/23 通过，`cargo check --locked` 无 dead-code 告警，Python 兼容测试 5/5 通过，TypeScript/Vite 正式构建通过，Tauri Release 构建通过。根目录 `ozon-analytics-next.exe` 已更新，大小 25,680,896 字节，SHA-256 为 `FE6B7D1F75CD96D3BE4407D446F088D3018D6B179BEBBFE69E8764F1C1E2DAE8`。
- 验收边界：当前机器对真实商品 `4198227898` 的 Chrome/Edge 独立会话均返回 Ozon 受阻页，直接 HTTP 也进入 `__rr` 重定向循环，所以本轮不能诚实声称已取得新价格/主图快照；修复保证的是正确采集链路、正确错误分类和不再依赖旧 Python 二进制。最终线上成功验收仍需 Ozon 允许该会话访问或用户完成可操作验证页后，再从 ERP 单任务启动并查询新生成的 `competitor_observations`、`competitor_products`、`competitor_snapshots`。

### 2026-08-27：飞书供应链与库存管理状态联动

- 目的：让当前活动店铺的库存管理能够读取“飞书协作”中统一维护的供应链发货表，即使飞书供应链配置保存在另一个店铺数据库中，也不再因当前店铺缺少 App Token/Table ID 而断链。
- 公式核实：发货跟踪表公式字段“货物状态”（Field ID `fldcysFTRb`）按 `国内到库`、`国外到库`、`国外约仓` 与当天日期依次产生 `未送仓`、`在途`、`到达海外仓`、`已送仓`。同步改为严格使用这四个公式结果，不再用日期优先和状态文字模糊匹配。
- 库存口径：`未送仓`计入在生产；`在途`计入海外运输在途；`到达海外仓`计入海外已到仓；`已送仓`的供应链四个数量桶全部为 0，防止与 Ozon 已入仓库存重复计算。国内库存桶保留兼容字段，但当前公式没有独立“国内仓”状态，因此不虚构数量。
- 共享配置：同步优先读取当前店铺配置；若不完整，则只读扫描 `data-next/shops.json` 所列店铺数据库，选择第一套完整的飞书供应链凭证。远程读取使用来源店铺配置，记录仍写入当前活动店铺自己的 `shipment_tracking`，不复制密钥、不混写店铺业务库。
- SKU 关联：优先使用发货表显式 SKU；其次使用本地人工映射、飞书产品表非空的精确“品名→SKU”映射，以及当前店铺 products 中 SKU/货号/精确商品名。候选指向多个 SKU 时判定为歧义并留空，不做模糊猜测或数量分摊。
- 数据库变化：`shipment_tracking` 新增国外约仓日期、配置来源店铺和公式版本；新增 `feishu_supply_chain_product_mappings` 与 `feishu_supply_chain_sync_runs`，后者记录每次同步的总记录数、已匹配/未匹配数和四种状态数量，便于后续库存页面展示诊断。
- 修改模块/文件：`desktop-next/src-tauri/src/lib.rs`、本 Markdown。
- 测试和构建结果：`cargo check --locked` 通过；飞书供应链状态映射与 SKU 歧义保护测试 2/2 通过。
- 尚存风险/下一步：飞书产品基础信息表当前样例中的 SKU 多为空，未关联品名仍需在产品表补齐 SKU 或通过后续库存界面维护人工映射。代码未改写飞书表格；真实同步需要应用所在机器可访问飞书 API，完成后应核对 `feishu_supply_chain_sync_runs` 的未匹配统计。

### 2026-08-27：飞书发货批次一对多 SKU 补货明细

- 目的：修正“一条采购/跟踪批次只对应一个 SKU”的错误假设。类似批次 `CZ7046-OZON-0706-93` 可同时包含 `GJYB001-GREEN`、`GJYB001-BLUE`、`GJYB001-RED` 等多个 SKU，并分别记录补货数量。
- 交互：飞书协作的发货跟踪表新增“SKU 明细”列；点击“配置 SKU”弹出窗口，可按 SKU、货号或商品名搜索当前店铺产品，添加/删除多条 SKU 并填写每条补货数量。窗口实时展示批次总数、已分配和未分配数量。
- 校验：SKU 必须存在于当前店铺产品资料，数量必须为正整数；同一 SKU 重复填写时后端合并；明细总数不得超过飞书批次总数量。允许保留未分配数量，便于批次资料尚未录完时分阶段维护。
- 数据口径：新增 `shipment_sku_allocations(tracking_id, sku, quantity)`。库存管理的飞书供应链数量改为将该明细与 `shipment_tracking.cargo_status` 关联后汇总：未送仓→在生产、在途→海外在途、到达海外仓→海外已到、已送仓→不计入供应链库存。因此同一批次中的每个 SKU 都能获得自己的准确供应链数量。
- 飞书边界：SKU 拆分明细当前保存在各店铺本地数据库，没有改写飞书多维表格；再次从飞书同步批次状态和日期时不会删除已配置的 SKU 明细。
- 修改模块/文件：`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src/types.ts`、`desktop-next/src/bridge.ts`、`desktop-next/src/OperationsPages.tsx`、`desktop-next/src/phase2.css`、本 Markdown。
- 测试和构建结果：`cargo check --locked` 通过；TypeScript 与 Vite 正式构建通过。

### 2026-08-27：固定正式构建与覆盖交付准则

- 问题：一次修改后使用了单独的 `cargo build --release` 并直接覆盖根目录 EXE，该构建没有通过 Tauri CLI 的正式构建上下文重新嵌入前端，启动后 WebView 仍访问 `localhost:1420`，因此显示 `ERR_CONNECTION_REFUSED`。
- 修复：关闭错误进程，改用唯一正式入口 `desktop-next/scripts/build-tauri-release.cmd`。该入口通过 Tauri CLI 执行 `beforeBuildCommand`，重新生成 Vite `dist` 并将正式资源嵌入 EXE。
- 开发准则：新增根目录 `DEVELOPMENT_RULES.md` 和 `AGENTS.md`，明确任何代码修改完成后都必须测试、使用 Tauri 正式构建入口、覆盖根目录 EXE、校验哈希、启动并做可见验收；禁止把单独的 Cargo Release 当作最终程序交付。

### 2026-08-27：飞书 TableIdNotFound 诊断与 SKU 列对齐

- 原因：飞书错误 `1254041 TableIdNotFound` 表示发货跟踪 Table ID 不存在，或该 Table ID 不属于当前填写的 App Token；常见误填是复制了 `view=` 后的视图 ID，或者组合了不同多维表格的 App Token 与 Table ID。
- 界面修复：SKU 配置按钮原先被插入到第二个单元格，导致后续“品名/店铺/状态/日期/通知”整行错位；已移动到表格最后的“SKU 明细”列，与表头一一对应。
- 错误提示：同步遇到 `TableIdNotFound` 时，界面现在明确提示从同一飞书 `/base/` 链接提取 App Token 和 `table=tbl...`，并显示实际使用的配置来源店铺，便于排查共享配置。

### 2026-08-27：FBO/FBS 批次差额审核与完结

- 业务规则：飞书批次进入“已申请/已送仓”后不再直接从供应链库存归零。未审核批次继续按各 SKU 的批次数量计入“海外到仓”，避免交货状态更新后数量无依据地消失。
- 审核交互：飞书协作的 SKU 明细列对待结算批次显示“审核差额并完结”。弹窗按 SKU 展示批次数量和 Ozon 当前已申请汇总，并要求填写本批次实际进入 FBO、转入 FBS、海外仓留存、短少/损耗、其他及备注。
- 平衡约束：每个 SKU 的五类处置数量必须全部非负且合计严格等于该 SKU 在本批次的数量；必须审核全部 SKU 才能确认完结。Ozon 已申请数量是 SKU 当前汇总，只作为人工核对参考，不自动猜测它属于哪个历史批次。
- 防重复：结算结果写入 `shipment_sku_allocations` 的处置字段并标记 `settled=1`。库存汇总仅对未结算的“已申请/已送仓”批次继续计算海外到仓；确认完结后该批次永久退出供应链库存计算，后续新批次不会与它重复。
- 修改模块/文件：Rust 数据库与命令、飞书协作结算弹窗、桥接类型、样式及本 Markdown。

### 2026-08-27：可安装的纯本地正式发布包

- 原安装版问题：开发目录旁已有 `data-next`，但 NSIS 安装到新电脑后只有程序文件，没有可用于首次启动的数据库；同时系统安装目录通常不适合直接写业务数据库，因此可能出现 EXE 存在但启动失败。
- 本地数据架构：正式安装版内嵌不含用户数据和密钥的空白 SQLite 模板。首次启动自动复制到 `%LOCALAPPDATA%\com.ozonanalytics.desktop\data-next`；之后店铺、库存、成本、飞书映射、批次结算和设置均保存在本机。Ozon/飞书/WB 功能仅在用户主动同步时访问平台官方 API，不依赖自建云端服务器。
- 隐私：空白模板经检查 `settings=0`、`products=0`，不包含开发数据库、店铺数据、API 凭证或业务记录；敏感配置继续由 Windows DPAPI 加密。
- 发布物：NSIS 安装包、带空白资源模板的便携 ZIP、排除 `data/`、`data-next/`、构建缓存、用户数据库和密钥的源码 ZIP。
- 验收：在项目目录之外启动便携版，进程正常响应并成功创建本地 `data-next/shops.json` 和 `ozon_next_default.db`；本地初始化回归测试加入 Rust 测试集，全库测试 26/26 通过，前端正式构建通过。

### 2026-08-27：竞品采集收敛为主图与看板图片适配

- 采集口径：竞品跟踪完成条件改为商品身份校验通过且取得主图；不再要求完整图库，也不会仅因缺少第二张图片或图库轨道证据进入专用浏览器。售价和公开销量存在时仍可作为辅助快照保存，但不再阻塞主图任务完成。
- 浏览器回退：直连页面只有在缺少可验证主图时才进入专用 Chrome/Edge；减少无必要的页面加载、验证等待和采集失败面。
- 看板显示：竞品卡片主图区域从 88px 提升到 180px，图片统一填满卡片并居中裁切，避免不同宽高比导致卡片高度跳动或主图过小。
- 修改模块/文件：`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src/OperationsPages.tsx`、`desktop-next/src/phase2.css`、本 Markdown。

### 2026-08-28：系统浏览器 CDP 连接时序修复与真实商品验收

- 断点根因：系统 Chrome/Edge 已使用空闲远程调试端口成功启动，但 Rust 在 CDP 刚连接后立即读取标签页；此时目标商品页尚未注册，因启动时序竞争错误报告“没有创建商品标签页”。
- 修复：CDP 连接后有限等待目标 `ozon.ru/product/` 标签页；仍未出现时，通过已连接的真实系统浏览器会话创建新标签页并导航到目标 URL。继续保留独立 profile、软件渲染、最终 Артикул 校验和受阻页识别，不加入验证码绕过或隐藏自动化特征。
- 真实验收：可见系统浏览器对商品 `2846376063` 的 Rust 回归测试通过，完成页面打开、CDP 连接、商品身份校验、HTML 与主图证据返回。旧 Python/Playwright 候选对同一商品的 Chrome/Edge 均收到 Ozon“Похоже, нет соединения”受阻页，证明旧链路不能作为成功回退。
- 测试强化：真实浏览器测试除商品号/标题外，新增 `codexMainImage` 或 `og:image` 主图证据断言，避免仅打开窗口即误报采集成功。

### 2026-08-27：月度盈亏已核算销量口径修复与重新安装

- 问题定位：2026 年 7 月月度盈亏显示“已核算销量 1112 件”，原因不是 Finance 只有一千余件，而是 `delivery_events` 仅覆盖 7 月 26–31 日的部分迁移历史。旧查询对每个 SKU 优先使用 Posting 妥投数，只要该 SKU 存在一条 Posting 记录，就会丢弃该 SKU 更完整的 Finance 已交付记录，最终得到 `840 + 272 = 1112` 的混合欠计结果。
- 修复口径：月度 Finance 盈亏以 `finance_transactions` 中 `OperationAgentDeliveredToCustomer` 的去重 operation ID 作为每个 SKU 的已交付数量；仅当该 SKU 完全没有可归属的 Finance 已交付记录时，才回退 `delivery_events`。缺成本 SKU 检查使用同一口径，避免报表和缺成本窗口再次不一致。
- 当前数据复核：本土店 2026 年 7 月 Finance 已交付为 5902 件；修复后已核算销量应由 1112 件恢复为 5902 件。按当前成本与汇率缓存，采购成本约为 ₽1,757,698.60、头程约为 ₽559,164.00，税前利润估算约为 ₽1,029,043.25；最终页面结果仍以当前数据库重新计算为准。
- 缓存：月度报表指纹升级为 `finance-v6-finance-delivered-first`，旧的错误报表缓存会自动失效，无需删除业务数据。
- 界面说明：已核算销量详情明确标注“Finance 已交付优先；无记录时回退 Posting 妥投”。
- 测试：`cargo check --locked` 通过；新增 Finance 优先/Posting 回退 SQL 回归测试 1/1 通过；`pnpm build` 通过。`cargo fmt --check` 仍报告 `lib.rs` 中既有的大量全文件格式差异，本次未批量格式化，以免改写无关用户源码。
- 构建与安装：已使用强制入口 `desktop-next/scripts/build-tauri-release.cmd` 构建正式 EXE，并额外生成 NSIS 安装包。根目录 EXE 与正式 Release 产物 SHA-256 均为 `864FE1C44181BDC7047373C7BEA7AC59B91577AD5862017F07E65FEB89044E4A`；安装包 SHA-256 为 `424564A831B6E4FB69DEB51C9D40B0E87817A3A4F077FDE6981DEE27D7B381B1`。NSIS 已静默安装成功，开始菜单入口指向 `D:\Users\wufeifan\AppData\Local\Ozon Analytics\ozon-analytics-next.exe`。
- 验收：已安装程序成功启动并出现标题为“Оzon ERP”的本地窗口，说明没有停留在 `localhost` 拒绝连接状态。进一步的可见页面截图检查由用户按 Escape 停止，因此本次记录不声称完成月度盈亏页面的最终人工截图验收。

### 2026-08-28：经营总览单品价格读取与安全改价

- 功能位置：经营总览 → 单品与产品系列经营 → 双击单品。详情窗口新增“Seller API 商品价格”区域，展示当前售价、划线价、最低价、结算净价、币种与最近同步时间。
- 读取逻辑：使用 Seller API `POST /v5/product/info/prices`，优先按货号查询、缺少货号时按 Ozon product ID 查询；结果写入独立的 `product_price_cache`。已有缓存时立即打开详情，首次无缓存时自动读取，同时保留“读取最新价格”按钮，避免每次打开弹窗都阻塞等待网络。
- 改价逻辑：使用 Seller API `POST /v1/product/import/prices`。提交前校验售价大于零、划线价不得低于售价、最低价不得高于售价；用户还必须输入“确认改价”并通过系统二次确认。程序提交后重新读取价格，区分 `verified` 与 `accepted`，不会把尚未回读的数据误报为已确认。
- 审计记录：新增 `product_price_action_logs`，保存 SKU、货号、改价前售价、请求售价/划线价/最低价、Ozon 原始响应、状态、提示、回读售价和时间；最近记录显示在单品详情中。价格缓存和改价日志与商品趋势表分离，不修改销量、订单或成本口径。
- 修改文件：`desktop-next/src-tauri/src/insights.rs`、`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src/ProductInsights.tsx`、`desktop-next/src/bridge.ts`、`desktop-next/src/types.ts`、`desktop-next/src/product-insights.css`。
- 测试：`cargo check --locked` 通过；价格关系回归测试 2/2 通过；`pnpm build` 通过。为避免真实店铺价格被测试修改，本次没有执行写价格操作。
- 正式构建：已使用唯一正式入口 `desktop-next/scripts/build-tauri-release.cmd` 完成 Release 构建并覆盖根目录 `ozon-analytics-next.exe`；Release 与根目录文件均为 25,770,496 字节，SHA-256 均为 `5A21F1FB7CE515D1E4097E10C246C3B0577C3D85CB3B4C60A1DEFBC96864FBBD`。
- 可见验收：根目录正式程序已实际启动，窗口标题为“Ozon ERP”，经营总览及“单品与产品系列经营”区域正常显示，确认使用内嵌前端而非 `localhost:1420`。当前打开的默认本土店没有本地商品记录，无法在不新增/篡改业务数据的前提下双击真实单品验证价格卡片；价格读取仍需在有商品且已配置 Seller API 的店铺进行最终数据验收。

### 2026-08-28：启用 Archify 项目架构图工作流

- 已使用项目真实入口、Tauri IPC、Rust 命令注册、SQLite 数据域、Ozon/WB/飞书集成及竞品采集源码作为证据，新增 `docs/architecture/ozon-erp-runtime.architecture.json`。
- 图中主链路为“运营人员 → React 工作台 → Tauri IPC → Rust 业务核心 → SQLite”，并独立呈现 Ozon Seller API、Wildberries API、飞书开放平台和竞品公开页采集分支；没有把文件邻近关系推断成运行调用关系。
- Archify Schema 校验已通过。Showcase 组合检查最初报告 3 个标签/线路间距问题，两轮定向修正后剩余 1 个“事务与快照”标签与 SQLite 节点重叠诊断。依照 Archify 最多两轮视觉几何修正规则，本次停止继续猜测坐标，不生成或冒充已通过的最终 HTML；JSON 保留为下一轮可继续处理的候选规范。
- 后续验证节点：已按 Archify 建议用 `labelAt [1104,422]` 消除最后的标签冲突，线路、标签和箭头检查一度达到 9/9；随后 Showcase 在 1440×900 检出 5.65px 的投影文字低于 6px 下限。收窄画布后又准确暴露 SQLite 与飞书节点不足 8px 的间距约束。由于本轮已达到两次定向修正上限，当前仍未交付 HTML，下一轮应只处理飞书节点位置与画布宽度的组合，不改动已经通过的连接布局。
- 最终交付：飞书节点上移后，`docs/architecture/ozon-erp-runtime.architecture.json` 通过 Archify Showcase 9/9 检查，组合结果为 0 错误、0 警告；已原子生成 `docs/architecture/ozon-erp-runtime.html`。规范 SHA-256 为 `DE3FC86D34ACDE41213090275AF37206358F683E05926160183D3F7B8A8FB03E`，HTML SHA-256 为 `36BDEE2C25208607B545FFD6233C5AE0BA5BA96A05E024C35862FD39924B2662`。
- 视觉验收：Archify `visual-check` 在 1440×900、1600×1000、1920×1080、2048×1320 全部通过，无横向或纵向溢出，最小投影文字 6.62px；人工查看 1440×900 浅色与 2048×1320 深色截图，主链路、平台分支、采集链路、图例与三张结论卡片均清晰，无节点遮挡、线路穿框或明显空白失衡。`visual_review: passed`，本轮修正次数 1。

### 2026-08-28：上品模块实时属性与提交前校验迁移

- 迁移依据：重新核对本文档 RFBS 上品章节、旧版 `legacy-sources/rfbs-listing-tool/core.py` 的 `reference_fact_map`、`set_attribute_value`、`validate_required`，以及 `services.py` 的类目属性/字典接口；同时对照竞品跟踪模块的显式验证页识别、商品证据优先和失败原因分类。
- 商品采集：上品参考页解析新增显式 Antibot/Captcha 页面识别，不再把验证页标题或占位图当作商品；JSON-LD 不完整时增加 Ozon 页面内嵌商品名回退；商品图片保持页面原始顺序去重，不再排序后破坏主图顺序。浏览器采集继续使用独立 `listing_browser_profile`，不会在软件启动时自动采集。
- 属性定义：新增 Seller API `/v1/description-category/attribute` 实时读取，前端在选定类目/type 后展示属性 ID、必填状态、字典/自由文本类型和组合属性分组。新增 `/v1/description-category/attribute/values/search` 桥接，为下一步结构化字典选择控件提供真实选项，禁止猜测字典 ID。
- 保守映射：参考页参数仅在属性名称标准化后完全一致、且目标是自由文本属性时自动写入；字典属性一律留给人工从 Ozon 实时字典选择。每个自动值保存 `_source=reference_exact`，任务 payload 同时记录映射模式、数量和边界说明，便于审计。
- 提交前校验：新增货号、俄文标题、售价、HTTPS 图片、重量/尺寸及 Ozon 实时必填属性校验；界面明确列出缺失项和缺少的必填属性名称。校验只读，不调用 `/v3/product/import`，因此本轮不会误创建或修改真实 Ozon 商品。
- 修改文件：`desktop-next/src-tauri/src/listing.rs`、`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src/types.ts`、`desktop-next/src/bridge.ts`、`desktop-next/src/OperationsPages.tsx`、本 Markdown。
- 测试：`cargo check --locked` 通过；上品模块测试 7/7 通过（含新增显式验证页拒绝测试）；TypeScript 与 Vite 正式构建通过。
- 正式构建与覆盖：已使用唯一入口 `desktop-next/scripts/build-tauri-release.cmd` 完成 Tauri Release 构建并覆盖根目录 `ozon-analytics-next.exe`。Release 与根目录 EXE 均为 26,178,560 字节，SHA-256 均为 `CDCED788BDF84B63C410AB4CAA42A42118AF31338B448F788F5D9BFA51C0AF48`。
- 启动验收：根目录新进程 PID 36400 保持运行且 Windows 报告可响应，但没有生成可枚举的主窗口句柄；关闭旧进程时系统同时返回过一次“Access denied”，推测当前桌面会话还存在其他权限上下文中的旧实例或残留锁。本次不声称完成上品页面的最终可见验收；源码、正式构建与覆盖哈希已经验收，需在用户关闭所有旧实例后再次启动并进入“跨境运营 → 跨境上品”检查实时属性卡片。
- 剩余工作：字典属性的前端搜索/选择编辑器、组合属性多组编辑器、正式 `/v3/product/import`、导入任务轮询/错误明细以及成功回写产品台账仍未完成。正式提交必须在这些字段编辑和二次确认闭环后再开放，不能直接把未校验 JSON 发往真实店铺。

### 2026-08-28：跨境上品结构化属性编辑器迁移

- 迁移目标：继续复用旧版 RFBS 上品工具的 `set_attribute_value`、字典人工选择、普通/组合属性维护和必填检查规则，结束主要依赖手写 `attributes` / `complex_attributes` JSON 的操作方式。
- Rust 写入边界：新增 `set_listing_attribute_value` 与 `clear_listing_attribute_value`。普通属性和组合属性统一由后端定位、创建或更新；非多值属性只保留一个当前值，多值属性按字典 ID 或文本去重；清除组合属性后自动删除空分组，避免生成 Ozon 不接受的空结构。
- 字典属性：页面接通 `/v1/description-category/attribute/values/search`，操作员输入关键字后加载 Ozon 官方字典，并通过下拉框明确选择。程序不根据中文名称或相似度猜测字典 ID，选择结果同时保留显示值和 `dictionary_value_id`。
- 自由文本：逐属性提供俄文输入和保存按钮。Rust 后端拒绝 seller-entered 中文自由文本，避免把仅用于界面/字典显示的中文错误提交给 Ozon；字典显示值允许由官方接口返回。
- 可见状态：属性表直接显示当前值、必填缺失、多值标记、普通/组合分组、描述以及清除入口。原始 JSON 编辑区降级为折叠的高级工具，便于诊断但不再是主要业务入口。
- 安全边界：本节点只编辑本地 `listing_jobs` 草稿并执行只读提交前校验，没有开放 `/v3/product/import`，不会在测试或页面操作中创建真实 Ozon 商品。下一阶段仍需完成导入 payload 元数据清洗、用户二次确认、单次写入、任务状态轮询、错误明细和产品台账回写。
- 回归测试：新增普通自由文本、官方字典值、组合属性、多值去重、清除空组合组和中文自由文本拒绝测试。`cargo check --locked` 通过；Rust 全库 33 项通过、1 项需要可见浏览器和真实 Ozon 的测试按设计忽略；`pnpm build` 与 Tauri `beforeBuildCommand` 前端构建通过。
- 正式发布：使用 `desktop-next/scripts/build-tauri-release.cmd` 生成内嵌正式前端的 Release EXE，并用 `build-tauri-package.cmd` 生成 NSIS 安装包；根目录 EXE已覆盖，便携包和源码包已重建。EXE SHA-256 `21BD046E08D6C18512A2486088A310C3ADB5FF5E094610432EF57490C211663C`；安装包 `CB924576488AD725C386E4BE3A781DB10DD0981F1DB6C362D413FD3C08974E66`；便携包 `9CC18D3AA424DF9021158EAB90A3197E7C4F5AEBE72F6B8B683F9227CA507770`；源码包 `378B9E657872897C8B88B12EEFDC91AD5AE33EFF3CF3721DD10434476B6DF94C`。
- 启动验收：根目录 `ozon-analytics-next.exe` 已启动，进程 PID 8852，Windows 报告可响应，窗口标题为 `Ozon ERP`，确认没有回退到 `localhost:1420`。由于真实类目字典加载依赖当前店铺 Seller API 配置，本次未替用户选择或写入真实商品属性；仍需在已配置店铺打开“跨境运营 → 跨境上品”，选择一个草稿类目后完成一次真实字典读取验收。

### 2026-08-28：跨境上品模式、自动货号、CNY 与 AI 必填属性迁移

- 迁移依据：对照旧版 `legacy-sources/rfbs-listing-tool/app.py` 的工作台模式切换、`AUTO-YYYYMMDD-XXXXXX` 货号初始化、自动流程第 5 阶段，以及 `services.py::CopywritingService.map_attributes` / `choose_dictionary_values` 的提示词和 ID 白名单纪律。附件截图只用于确认当前页面缺少这些入口，没有把截图文字当作执行指令。
- 上品模式：草稿创建区新增“跟卖模式”和“本地新品模式”。跟卖模式必须提供 Ozon 链接或 Артикул，并保留采集、浏览器验证与参考属性映射；本地新品模式不要求来源，不允许执行参考商品采集，使用人工标题、图片地址、类目和属性。任务 payload 持久化 `listing_mode`，后续保存不会丢失模式。
- 自动货号：新建两种模式草稿时均由 Rust 自动生成 `AUTO-YYYYMMDD-XXXXXX`，同时写入 `listing_jobs.offer_id` 和 payload；编辑页将 offer_id 设为只读，避免同一任务在后续阶段被误改成另一个商品身份。
- CNY 口径：根据当前跨境店铺新业务规则，草稿固定保存 `currency_code=CNY`，界面字段改为“跨境售价 CNY”。这项规则明确覆盖旧版 Ozon RFBS 工作台默认显示 RUB 的行为；ROI 核价中的采购、贴单、运费、利润继续按 CNY 计算。
- AI 必填属性：新增 `ai_fill_listing_required_attributes`。程序先保存当前草稿，再读取人工指定类目的实时属性，只把尚未填写的必填属性交给 AI；类目仍必须人工选择，AI 不改变类目。
- 提示词与证据纪律：AI 只能返回已提供的属性 ID；自由文本必须是俄文；品牌、型号、尺寸、重量、材质/成分、产地/制造商、认证、质保、包装数量/内容物、容量和兼容性在没有直接事实时不得推断。页面标题、描述、采集参数及人工重量尺寸是允许证据，AI 结果记录 `prompt_version=legacy-rfbs-v1` 和剩余必填项。
- 字典安全：有搜索词时通过 Ozon `/v1/description-category/attribute/values/search` 获取最多 100 个候选；空搜索和 AI 初始候选改用 `/v1/description-category/attribute/values`、`last_value_id=0` 的正式分页接口，单页最多 2000 项。AI 只能选择候选中已存在的 `dictionary_value_id`；返回不存在的 ID、属性外 ID或显示值不一致时不会采用，显示值最终以 Ozon 官方候选为准。没有等义选项的必填属性继续留空并提示人工处理。
- 写入边界：AI 只更新本地 `listing_jobs` 草稿，没有调用 `/v3/product/import`；没有配置 AI Base URL、模型和 API Key 时明确引导到连接设置。真实 AI 请求和真实字典读取未在自动测试中执行，避免消耗用户额度或依赖在线店铺配置。
- 测试：`cargo check --locked` 通过；Rust 全库 35 项通过、1 项真实浏览器测试按设计忽略；新增自动货号格式和 AI 严格 JSON 代码围栏解析测试；`pnpm build`、Tauri `beforeBuildCommand` 和 NSIS 构建通过。
- 可见验收修复：首次正式构建后使用 Windows 可访问性树进入“跨境上品”，确认模式单选、CNY 售价和 AI 按钮均已显示；同时发现空搜索调用 `/values/search` 返回 HTTP 400，因此没有把该候选构建交付。已按旧版 `dictionary_values_all` 改用 `/values` 分页接口，并再次完成全套测试、构建和打包。
- 正式发布：最终正式 EXE 与根目录覆盖文件 SHA-256 均为 `D02A43A83DA8C9C65AB41F6F7599C3B3FB21056B70A50EED7C0AB54C9DAE63F4`；安装包 `ED82D3CBD98C6E54B5AE77AF4117484D16125CC6D37F90E7538A84A596F47585`；便携包 `69D502B805E7398E4E4284F4A8295945870530B2B695C7BD7A3B0AF9492081FA`；源码包 `A81B8B01CD6CC92A262A8744583096FEDEA7CF0BC1EF7CAE29FFF6357CB88D25`。
- 启动验收：最终根目录正式程序 PID 39132 正常响应，窗口标题 `Ozon ERP`，确认加载正式内嵌前端而不是 localhost。真实 AI 请求仍未自动触发；下一次业务验收应分别创建一个跟卖草稿和一个本地新品草稿，再在已配置 Seller API/AI 的店铺读取类目并点击“AI 填写必填属性”，核对未填写项确实是缺乏证据或没有官方等义字典值。

### 2026-08-28：砍掉跨境上品并改为产品台账、跨境订单口径修复

- 模块收缩：导航“跨境上品”改为“产品台账”，用户可见页面只保留 Excel 台账路径、店铺筛选、产品资料、采购成本、重量尺寸和 1688 采购链接；采集、类目、AI 属性、核价和自动上架页面不再从该入口暴露。旧代码暂时保留为未路由实现，避免在当前存在大量并行迁移改动时进行高风险删除。
- 台账缓存：Rust 端按“文件路径 + 修改时间”缓存解析后的工作表；React 端缓存台账设置和查询结果，切换页面不会重复读取。保存配置、手动“重新读取台账”或成本同步后会主动失效缓存。平台列为空的旧 Ozon 台账行继续可读。
- 成本写入边界：同步逻辑只更新当前店铺 SQLite 中已经存在且货号完全相同的 SKU，不创建产品。用户提供台账共有 20 条记录，主要店铺为 `xingyan2`、`非凡智汇`，货号主要为 `AUTO-202608...`；当前 KJYD/跨境订单货号主要为 `XJ-*`、`WZW*`、`GJYB*`，没有可安全确认的同货号记录，因此本轮数据库成本保持不变，也没有自动生成映射。
- 1688 跳转：订单返回值增加台账供应商链接；只有当前订单货号命中台账且链接域名为 `1688.com` 或其子域时才显示“打开 1688”。Rust 命令在真正打开系统浏览器前再次校验域名，台账中误填的 Ozon 或其他网址不会被当作供应商链接。
- 订单履约拆分：跨境店订单查询只保留 `RFBS`、`FBP`、`WHD`，本土店只保留 `FBO`、`FBS`；跨境经营页中的“FBS / 卖家仓”纠正为“RFBS / 卖家仓”。订单页标题和说明会随店铺类型显示“跨境订单中心”或“本土订单中心”。
- 金额修复：`posting_routes.order_price` 在跨境订单中已经是 CNY，订单中心不再用人民币金额除以 `cross_border_rub_per_cny`；基础配送估算也保持当前订单数据口径，不在订单展示层二次换汇。其他利润报表的既有 RUB/CNY 规则未被扩大修改。
- 订单缓存：订单查询按当前店铺、日期范围和搜索词缓存；普通切页复用缓存，切换店铺或点击刷新时清除缓存，避免重复读取同一批订单。
- Archify 分析：新增 `docs/architecture/cross-border-order-ledger.dataflow.json` 与交互式 `cross-border-order-ledger.html`，覆盖 Ozon API、订单同步、店铺 SQLite、履约过滤、Excel 台账缓存、成本精确匹配、1688 域名校验和前端模块。Showcase 校验 9/9、0 错误、0 警告，规范 SHA-256 `64634A0A0A535BC184DC1F4D743153BB4886DF3D5C92FE59D8DF673D57776BCD`，HTML SHA-256 `07C8AAB15E5261E3B39E6008FBE41D1B549964E60B58863C9854ABDDCD3A36AF`。人工查看浅色截图后节点、标签与线路清晰；`visual-check` 的可读性和截图捕获通过，但严格单屏 containment 因纵向滚动失败，因此不标记为完整视觉通过。
- 测试：`cargo check --locked` 通过；`cargo test --locked --lib` 为 35 项通过、0 失败、1 项真实浏览器测试按设计忽略；`pnpm build` 通过；正式 Release 与 NSIS 构建均通过。
- 正式交付：使用 `desktop-next/scripts/build-tauri-release.cmd` 生成内嵌正式前端的 Release，并覆盖根目录 `ozon-analytics-next.exe`；Release 与根目录文件均为 26,316,800 字节，SHA-256 `393536798661E95954FBD9A132258A45E164A8028D883C5B3CBD9C6368CE0ADA`。安装包 SHA-256 `97CE6EDD61F471FF3FC51A20F3092DA399487B535159D491B2835758B73B4084`；便携包 `01F2FA4B7D5D8F57E3CF11AF171A0E7B871E6E908A01B3B539B9CF12A95C2F46`；源码包 `624282DA8E2DBE0256E9760CE7F4C05F90C93C42A80B6C73509C0F266A574CD0`。
- 可见验收：根目录正式程序已启动并返回唯一窗口 `Ozon ERP`，店铺管理页面和当前跨境店正常显示，确认加载的是内嵌正式前端而不是 `localhost:1420`。由于验收期间用户在同一桌面切换了前台窗口，自动化未继续点击订单和台账入口；页面级最终验收仍建议由用户在当前正式程序中进入“订单中心”和“跨境运营 → 产品台账”核对真实数据。

### 2026-08-28：经营总览新增可选日期的全量数据同步

- 入口位置：经营总览页头右侧、原“刷新数据”按钮之前新增开始日期、结束日期和“同步所有数据”按钮，对应用户截图红框位置。原“刷新数据”仍只负责从本地数据库重新读取看板，两种操作语义保持分离。
- 功能复用：总览直接调用数据同步中心同一个 `sync_all_data` Tauri 命令，Seller 销量、Performance 广告和 Finance 结算继续由三个后台线程并行执行，没有复制另一套后端同步口径。
- 日期规则：默认使用当前看板日期范围；允许操作员分别选择开始和结束日期。开始日期不得晚于结束日期，结束日期不得晚于本机今天，非法范围会禁用同步按钮并显示明确提示。
- 结果反馈：同步期间显示旋转状态和“同步中”；完成后分别展示 Seller、Performance、Finance 的写入行数或具体错误。即使某个来源失败，也会保留另外两个来源的独立结果。同步完成后清除报表缓存并自动重新读取经营总览。
- 修改文件：`desktop-next/src/App.tsx`、`desktop-next/src/phase2.css`、本 Markdown。截图只用于确认入口位置，没有把截图内容作为程序指令。
- 测试：`cargo fmt --check`、`cargo check --locked`、`pnpm build` 均通过；Rust 全库 35 项通过、0 失败、1 项真实浏览器测试按设计忽略。
- 正式发布：已使用 `desktop-next/scripts/build-tauri-release.cmd` 和 `build-tauri-package.cmd` 重建正式程序、NSIS 安装包、便携包和源码包。Release 与根目录 EXE 均为 26,316,800 字节，SHA-256 `AEE86CF6929EA6630EE1291D7C88C9999AB5D908453D5F8F0E168C8C4B1A38D5`；安装包 `81BEBF34413B5DC0E7E84684E3E6FFB401C7A58CDA3BA9636B517F32545C2E6A`；便携包 `374A6FDB76056CAAC4B102C7FB6D029E6FC5740188B11250404BA9C0D6CF5177`；源码包 `BAD64E35C6FCAF39E21C8E4A4826F806E01600CB3CF888227066ECA1FB6228E5`。
- 启动验收：根目录正式程序成功启动并返回唯一窗口 `Ozon ERP`。准备读取经营总览截图时，用户通过物理 Escape 键停止了 Windows 自动化，因此本轮按要求立即停止后续界面控制，不声称完成按钮的最终可见点击验收；源码、测试、正式构建、覆盖哈希和启动窗口均已验证。

### 2026-08-28：店铺不可变专属 ID 与重命名数据保护

- 原因核查：店铺注册表从设计上已经使用 `RawShop.id` 作为身份，并通过 `database_file` 指向独立 SQLite；`update_shop` 原逻辑只更新名称、类型和 API 配置名，不会根据名称创建或切换数据库。因此把 KJYD 重命名为“非凡智汇”不会删除原库。截图只用于确认用户看到的店铺管理状态。
- 数据证据：原 KJYD 专属 ID 为 `c115c8fc976d`，数据库仍为 `data-next/shops/shop_next_c115c8fc976d.db`，大小约 10.9 MB。只读核查确认其中仍保存 `sales_daily` 6,959 行、`posting_routes` 717 行、`products` 710 行、`ad_daily` 600 行、`finance_transactions` 8,859 行，业务数据没有消失。
- 身份固化：店铺列表返回数据库文件大小；店铺卡片直接显示“专属 ID”和本地数据库大小。编辑窗口同样显示不可修改 ID，并明确提示重命名不会更换数据库。保存成功提示会回显该 ID。
- 后端保护：重命名开始前保存原 ID 与数据库路径，写注册表前再次检查两者没有变化；若未来代码误改身份或数据库绑定，操作会被拒绝。新增店铺仍自动生成独立 ID，名称仅作为可变显示字段。
- 修改文件：`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src/types.ts`、`desktop-next/src/bridge.ts`、`desktop-next/src/Phase2Pages.tsx`、`desktop-next/src/phase2.css`、本 Markdown。
- 测试：`cargo fmt --check`、`cargo check --locked`、`pnpm build` 通过；Rust 全库 35 项通过、0 失败、1 项真实浏览器测试按设计忽略。
- 正式交付：已使用唯一正式入口重建 Release 与 NSIS，并重建便携包和源码包。根目录与 Release EXE 均为 26,317,824 字节，SHA-256 `F77E6B0D5AB6DF6024AEB9703E41B700142AB319B9D8D496FAA678C183BCA192`；安装包 `AD04A457347B376320C5C7636497992E128D7CD19CBD3519FB3AE2CA1F786813`；便携包 `717B11C0DE640B49DE0901B85D6C4FA0112308E159B3427664E4CB69C90C71AC`；源码包 `FDF7BC0B2501486BB50B512DA9BF316F76BA1220888E7A123B6BA207B891A681`。
- 历史履约兼容：可见验收时跨境订单中心显示 0 笔，进一步只读核查发现 717 条历史路由仍在，但旧同步以 `FBS` 保存 692 条、以 `FBO` 保存 25 条。跨境筛选现兼容旧值，并在界面映射为 `FBS → RFBS`、`FBO → FBP`；不会修改原始历史记录。本土店仍按 FBO/FBS 展示。兼容修复后的最终根目录 EXE 为 26,319,360 字节，SHA-256 `D4A54302B3B910E981EA4064C312C455C866DF275EEA55263F3EA15F19E71C2A`。

### 2026-08-28：智能增量同步与强制覆盖同步

- 同步模式：经营总览和数据同步中心均新增“智能增量 / 强制覆盖”选择。默认智能增量；强制覆盖会绕过本地覆盖范围、Seller 历史跳过和断点增量起点，完整重新请求所选日期。
- Seller：继续使用 `sync_progress` 分页断点，同一范围失败后从 offset 继续；完整稳定历史范围直接复用本地缓存。智能同步已有范围时从已缓存最大日期回刷，强制模式从用户选择的开始日期重新获取。
- Performance：智能模式完整历史范围已覆盖时不调用远端 API；范围包含近期或新增日期时，只从本地最大日期与最近 3 天窗口的较早者开始，保证新数据补齐并回刷最近三天的广告归因。强制模式完整获取所选范围。
- Finance：智能模式完整且稳定的历史范围直接复用本地缓存；默认回刷最近 45 天，以覆盖当前月、上月及平台追溯结算调整。强制模式仍按月分页完整获取所选范围，并在成功请求后事务性替换范围内旧 Finance 数据。
- 数据安全：Seller、Performance 继续使用唯一键 UPSERT，Finance 继续使用“请求全部成功后才删除并替换”的事务逻辑；智能同步不会因为跳过 API 而删除任何本地数据。同步结果为 0 行时，前端明确显示“复用本地缓存”。
- 测试：新增“完整历史范围命中缓存”和“未完整范围从最大缓存日期继续”两项回归测试；Rust 全库 37 项通过、0 失败、1 项真实浏览器测试按设计忽略；`cargo check --locked` 与 `pnpm build` 通过。
- 正式交付：使用正式 Release 和 NSIS 入口重建并覆盖根目录程序，同时重建便携包和源码包。EXE SHA-256 `57642C168EFE4C9BC20A87EC60DC6BF688A7B599C324A5642C31362A6312D533`；安装包 `1A323E5D3024D287DBB8507E45A8BA81EE4B5AB8C295593DEEAB3C95547F66DD`；便携包 `A03DA66346D9D4237369CAB9A2F0CF2C1D172ACC8D4C4486E92427F96E47DA20`；源码包 `A5C0DEB93E19A4C3A72099D12EF915A4DAE1E7E5BE06C5DBE4B9F5CCE9BF4897`。

### 2026-08-28：WB API 功能完善前准备节点

- 节点性质：用户下一阶段将集中完善 Wildberries API。本节点仅完成现状盘点、范围约束和后续验收基线，不代表新增接口已经实现，也没有调用真实 WB API、改写 WB 业务数据或重新发布程序。
- 当前工作区：React 已提供独立 `WB ERP` 工作区及经营、成本、API 设置页面；Tauri 后端集中在 `desktop-next/src-tauri/src/wb.rs`，前端入口主要位于 `desktop-next/src/OperationsPages.tsx`，IPC 封装位于 `desktop-next/src/bridge.ts`，命令在 `desktop-next/src-tauri/src/lib.rs` 注册。
- 当前数据隔离：WB 使用 `data-next/wb/wb_analytics.db` 独立 SQLite，不与 Ozon 店铺数据库混用；历史迁移只把旧 `wb/wb_analytics.db` 快照复制到新版 WB 数据域。后续扩展必须继续保持 WB Token、缓存、同步进度和报表数据与 Ozon 店铺数据隔离。
- 已存在的只读能力：当前代码已经覆盖订单、广告活动及商品级广告统计、WB 仓库目录、卖家仓目录和仓库库存报表；主要远端域包括 `statistics-api.wildberries.ru`、`advert-api.wildberries.ru`、`marketplace-api.wildberries.ru` 和 `seller-analytics-api.wildberries.ru`。这些只是现有源码实现清单，下一阶段仍需逐项依据届时 WB 官方文档核对 URL、版本、字段、权限、分页、限流和停用状态。
- 已存在的本地能力：产品成本维护、每日经营快照、WB 专用飞书周报、Token 配置导入/导出已经接入。Token 本机保存使用现有加密机制；导出的配置包含明文 Token，界面已有风险提示。后续不得把 Token、请求头或完整响应中的敏感字段写入日志和 Git。
- 优先审计项：先建立“功能 → 官方接口 → Token 权限 → 请求参数 → 分页/限流 → 本地表 → 页面指标”的映射表，再处理广告活动为 0、库存口径、订单状态/退货、广告归因、财务结算和跨境币种。不得仅凭字段名称把订单额、销售额、结算额和利润合并为同一口径。
- 同步设计基线：所有远端请求继续在后台执行，页面切换只读取 SQLite；长任务必须有运行状态、分阶段进度、可停止检查点、有限重试和明确错误信息。新增同步必须支持幂等 UPSERT 或“完整拉取成功后事务替换”，不能在分页中途失败时先删除旧缓存。
- 写操作安全边界：若下一阶段接入价格、库存、广告预算或活动开关等 WB 写接口，默认只开放读取和预检；正式写入前必须展示目标店铺、对象 ID、原值、新值和 API 依据，并要求用户二次确认。AI 建议不得自动执行远端写操作，每次写入必须留下独立操作日志及写后效果观察窗口。
- 测试与验收基线：每个接口至少补充响应解析、空响应、分页、限流/权限错误和幂等写库测试；正式交付依次执行 `cargo fmt --check`、`cargo check --locked`、相关 Rust 测试、`pnpm build`、正式 Tauri Release 构建、根目录 EXE 覆盖和可见页面验收。只有使用用户授权 Token 得到可核对的 WB 后台数据后，才可在本文档记录“真实 API 验收通过”。
- 下一步入口：开始开发前先读取 WB 官方最新 API 文档并锁定第一批业务需求；建议按“连接与权限诊断 → 商品/价格与库存 → 订单与退货 → 广告 → 财务结算 → 利润口径”分阶段推进，每次修改继续追加在本节之后，不覆盖历史记录。

### 2026-08-28：WB 左侧业务导航、订单图片、双利润与广告看板

- 导航重构：删除 WB 工作页顶部的“每日经营/订单/广告/仓库与库存/产品成本与运费/WB API 设置”标签条，全部移动到左侧导航；新增“本土利润”和“跨境利润”，WB 左侧现在包含经营总览、订单中心、广告运营、仓库与库存、商品与成本、本土利润、跨境利润、WB API 与汇率八个独立入口。
- 订单图片：WB Statistics 订单响应只有 `nmId` 等订单字段，不能直接提供商品图片。同步流程新增官方 Content API `POST https://content-api.wildberries.ru/content/v2/get/cards/list` 分页读取，按 `nmID` 把商品名、货号和首张 `photos[].big`（回退 `c516x688` / `square`）缓存到独立 WB SQLite 的 `product_cards` 表；订单查询通过本地 LEFT JOIN 返回图片，打开订单页面不会逐行请求远端 API。
- 权限与失败边界：官方商品卡片接口需要 Content 或 Promotion 类别 Token。图片同步失败时保留上次成功缓存，并在同步结果中显示具体错误；不会因缺图片删除订单，也不会用公开 CDN 规则猜测图片地址。
- 双利润模块：依据“商品与成本”中人工确认的仓库模式分流，`overseas` 进入 WB 本土/俄罗斯海外仓利润，`dongguan` 进入 WB 中国跨境仓利润；`auto/unknown` 不擅自归类，并在空结果中提示先确认仓库模式。本轮没有根据仓库名称模糊猜测经营模式。
- 利润周期：两类利润页面均提供日、周、月、季度切换，当前分别对应所选结束日前 1/7/30/90 天的滚动窗口。利润继续复用现有 WB 每日经营公式：销售额－商品级广告－暂估平台费－采购成本－物流成本；缺采购或物流的行显示“缺成本/物流”，不作为 0 利润混入汇总，页面同时展示已核算行数。
- 广告优化：在原商品级广告归因明细前新增与 Ozon 广告效果看板一致的折线交互，按日展示广告花费、归因销售额和 ROAS，并补充区间花费、归因销售、广告订单和 ROAS 指标卡。数据仍来自 WB `adv/v3/fullstats` 商品级缓存，没有用订单销售额伪造广告归因。
- 修改文件：`desktop-next/src/App.tsx`、`desktop-next/src/OperationsPages.tsx`、`desktop-next/src/types.ts`、`desktop-next/src/phase2.css`、`desktop-next/src-tauri/src/wb.rs`、本 Markdown。
- 测试：`cargo fmt --check`、`cargo check --locked`、`pnpm build` 通过；Rust 全库 37 项通过、0 失败、1 项真实 Ozon 浏览器测试按设计忽略。正式 Tauri Release 构建通过。
- 正式程序：Release 已覆盖根目录 `ozon-analytics-next.exe`，两者 SHA-256 均为 `59C515F580E9AF79B1FA41A4501FD08F68E014C461E1BB4D426277477CFF1DD0`。根目录程序成功启动并返回唯一窗口 `Ozon ERP`；准备继续点击 WB 页面验收时检测到用户正在操作同一窗口，按桌面控制安全规则停止自动输入，因此本轮不冒充完成页面级点击验收。
- 真实数据验收：必须由配置了 Content/Promotion 权限的 WB Token 执行一次“同步 WB API”，随后核对订单图片与 WB 后台商品一致；再为商品设置 `overseas` 或 `dongguan` 仓库模式，核对两类利润不会重复归属。没有获得真实 API 响应前，仅可确认源码、数据库迁移、测试、构建和启动通过。

### 2026-08-28：WB 利润页订单缺失诊断与 Finance 结算接口结论

- 原因证据：只读检查 `data-next/wb/wb_analytics.db` 后确认本地实际保存 96 条 WB 订单，日期覆盖 2026-07-27 至 2026-08-27；用户截图所选范围同步到 19 条。页面没有订单并非订单 API 未返回，而是 `product_costs` 当前为 0 行，旧前端只依据成本表里的人工仓库模式筛选利润行，导致全部订单被排除。
- 仓库证据：现有订单仓库名包含 `382818-Dongguan-15to30Days-All types of transport-All goods` 等明确 Dongguan 标识。后端本来已经按“人工配置优先；明确的东莞/Dongguan/广东标识归为跨境；明确俄罗斯名称归为本土；其余保持未知”解析模式，但旧返回结构没有把解析结果传给前端。
- 修复：`WbDaily` 新增 `warehouse_mode/warehouseMode`，后端将最终解析模式随每日行返回，利润页直接按该最终模式筛选。这样没有成本资料的明确东莞订单也能出现在跨境利润页；采购或物流仍保持缺失状态，不会按 0 成本虚增利润。含糊仓库名仍不自动猜测，操作员可在“商品与成本”中覆盖模式。
- 财务接口结论：WB 有与 Ozon 应计费用明细相近的结构化结算数据。当前官方入口为 Finance API 的销售报告列表和销售报告明细（`POST /api/finance/v1/sales-reports/list`、`POST /api/finance/v1/sales-reports/detailed/{reportId}`、`POST /api/finance/v1/sales-reports/detailed`）；旧 `GET /api/v5/supplier/reportDetailByPeriod` 已进入停用流程，后续不得新增依赖。
- 财务文件：WB Documents API 还可列出并下载会计文档；利润核算应优先接入结构化 Finance 明细并缓存到独立 WB SQLite，文档下载用于归档和人工对账，不应通过解析 PDF/Excel 代替正式字段口径。
- 当前边界：本轮修复利润页订单过滤并完成接口可行性确认，尚未把 Finance 销售报告写入 WB 同步流程。接入时必须保存报告 ID、业务日期、服务/扣费类型、金额、币种和原始行唯一键，采用分页完整成功后事务替换，并单独展示销售、佣金、物流、仓储、广告、罚款、补偿与调整，避免重复扣费。
- 修改文件：`desktop-next/src-tauri/src/wb.rs`、`desktop-next/src/types.ts`、`desktop-next/src/OperationsPages.tsx`、本 Markdown。
- 验证：`cargo fmt --check`、`cargo check --locked` 通过；Rust 全库 37 项通过、0 失败、1 项真实 Ozon 浏览器测试按设计忽略；`pnpm build` 通过。
- 正式程序：已通过 `desktop-next/scripts/build-tauri-release.cmd` 重建并覆盖根目录启动器；Release 与根目录 `ozon-analytics-next.exe` 的 SHA-256 均为 `2FAC9AA1A1967BFC0C199FC8BA02319A7791E39BA28A0D532FAE30957EF411F0`。

### 2026-08-28：WB 盈亏表缺成本行快捷补录

- 操作入口：WB 本土利润与跨境利润表中的未核算行新增“补充成本”按钮，并支持双击整行打开编辑窗口；完整行继续显示利润，不增加无意义操作按钮。
- 数据联动：编辑窗口直接读取和保存 `product_costs` 中与“商品与成本”模块相同的 `WbCost` 记录，没有创建第二套利润专用成本表。可补充采购成本、长宽高、重量、货号和仓库模式。
- 重新核算：保存调用既有 `save_wb_cost` 后重新读取 WB 设置、每日利润与成本列表，盈亏表和“商品与成本”同步更新。物流估算所需尺寸或重量仍缺失时，该行继续显示待补充，不会按 0 物流核算。
- 校验：成本、尺寸和重量只接受空值或大于等于 0 的有限数字；保存失败保留窗口并显示具体错误。
- 修改文件：`desktop-next/src/OperationsPages.tsx`、`desktop-next/src/phase2.css`、本 Markdown；`pnpm build` 通过。
- 正式程序：Tauri Release 已重建并覆盖根目录启动器；Release 与根目录 EXE 的 SHA-256 均为 `17A7724ADF82AEF19D03F840FFD98F9DA724C7A426A3796DFBBCA640D20A70F5`。
- 正式程序：Tauri Release 已重建并覆盖根目录启动器；Release 与根目录 EXE 的 SHA-256 均为 `73980B194B42608C51D9DC58693CDDA0D78ADC2BDA57BFBFDC6255D9DC3C359A`。

### 2026-08-28：WB 成本逐行保存按钮状态优化

- 保存按钮改为统一圆角操作样式，并增加未修改、保存修改、保存中、已保存四种明确状态；未修改行按钮弱化且禁用，避免重复提交和整列视觉噪声。
- 任一货号、采购成本、尺寸、重量或仓库模式发生变化后，仅对应 nmId 的按钮高亮。保存成功短暂显示绿色完成状态，失败则保留待保存状态并展示错误。
- 保存成功后立即重新读取 WB 每日利润和成本缓存，因此切换到本土/跨境盈亏表时可直接看到重新核算结果。
- 修改文件：`desktop-next/src/OperationsPages.tsx`、`desktop-next/src/phase2.css`、本 Markdown；`pnpm build` 通过。
- 正式程序：Tauri Release 已重建并覆盖根目录启动器；Release 与根目录 EXE 的 SHA-256 均为 `EE79087A5D564C4842DCAD9AEE17981CE2F96AD4113D77B46EE6A1393D75C4EC`。

### 2026-08-28：WB 商品与成本即时搜索

- “商品与成本”表格顶部新增搜索框，支持按 nmId、货号和仓库模式进行不区分大小写的包含匹配，并显示“匹配数 / 总数”。
- 搜索仅过滤已载入内存的 WB 成本列表，不访问远端 API、不重复读取 SQLite；清空输入后立即恢复全部记录。
- 筛选后编辑仍按不可变 nmId 更新原始成本集合，避免因筛选改变数组下标而误改其他商品；没有结果时显示当前搜索词对应的空状态。
- 修改文件：`desktop-next/src/OperationsPages.tsx`、`desktop-next/src/phase2.css`、本 Markdown；`pnpm build` 通过。

### 2026-08-29：Ozon 跨境缺成本明细与 WB 报告中心

- Ozon 明细：跨境店铺利润在原有“缺 N 个 SKU”汇总之外，新增“未完整核算 SKU 明细”。逐项显示货号、SKU、商品名、销量、采购成本、重量、单件跨境运费，并明确区分“采购成本未填写”“重量未填写”“重量超出跨境运费区间”和“历史佣金/收单费率不足”。利润仍不会把不完整商品按 0 成本计入。
- 补录边界：采购成本与重量继续由现有“产品成本”数据源维护；历史佣金/收单费率来自 Finance 结算样本，不能通过人工成本补录解决。页面明确提示两类处理方式，没有新建第二套成本表。
- WB 导航：左侧新增“报告中心”，对应 WB 卖家后台报告入口。当前周期的有效订单、销量、销售额、活跃 nmId、可用库存、退回途中库存和取消订单直接复用独立 WB SQLite 的真实缓存。
- 已接入报告：每周销售趋势分析、销量/实时销售概览、库存报告分别链接到现有经营总览、订单中心和仓库库存页面，避免复制指标和产生不同口径。
- 覆盖矩阵：商品评分、隐藏商品、扣款、退货和货物移动、品牌销售价格指数、错误标识符/IMEI 均在报告中心显示当前接入状态及缺口。取消订单不会冒充正式退货，库存退回途中不会冒充退货结算，未取得的数据不生成模拟值。
- 官方接口核对：隐藏/屏蔽商品可由 Seller Analytics `banned-products/blocked` 与 `banned-products/shadowed` 获取；扣款可由 `deductions`、`antifraud-details`、`goods-labeling` 获取；退货移动可由 `goods-return` 获取。上述接口需要 Analytics 权限并受独立限流约束，本节点只建立可见报告映射，尚未在普通“同步 WB API”中自动请求，避免一次经营同步触发低频报告接口限流。
- 修改文件：`desktop-next/src/App.tsx`、`desktop-next/src/OperationsPages.tsx`、`desktop-next/src/analytics.css`、本 Markdown。
- 验证：`pnpm build` 通过；正式 Tauri Release 与 NSIS 安装包构建通过。经过 NSIS bundle 标记后的 Release 与根目录 `ozon-analytics-next.exe` 均为 26,383,872 字节，SHA-256 `FB1D3E355CCA0F1B673E3CF06B6154276425E14F9F8DC06606E22FE51ED2D042`；安装包 `Ozon Analytics_1.0.0_x64-setup.exe` 为 6,548,010 字节，SHA-256 `4FE2C456179CC88AA8AE76FA15BE8F39872037B78F0D1860A322ED05064E0351`。

### 2026-08-29：GitHub 最新源码同步与正式安装包重建

- 源码同步：本地 `main` 以 fast-forward 从 `da5770c` 更新到 GitHub `origin/main` 的 `2ee5f36`，拉取前工作区干净，无冲突、无本地源码覆盖。
- 测试：`cargo fmt --check` 与 `cargo check --locked` 通过；Rust 全库 37 项通过、0 失败、1 项真实浏览器测试按设计忽略；竞品 Python 测试 5/5 通过；正式前端通过 `desktop-next/scripts/build-frontend.cmd` 完成 TypeScript 与 Vite 构建。受限沙箱中的 DPAPI 测试首次因系统凭据目录不可访问失败，在真实 Windows 用户上下文复测通过。
- 正式构建：使用唯一入口 `desktop-next/scripts/build-tauri-release.cmd` 生成内嵌前端的 Release，再使用 `desktop-next/scripts/build-tauri-package.cmd` 生成 NSIS；以 NSIS bundle 标记后的最终 Release 覆盖根目录 `ozon-analytics-next.exe`。
- 交付物：Release 与根目录 EXE 均为 26,394,624 字节，SHA-256 `BBC33FEA30997788550502990BD6D94016A93FB6D0FD0EE623E429371F645155`；NSIS 安装包为 6,548,257 字节，SHA-256 `D55CE7B14D38DCBB716A3A5DD1AC0A9A32C4D7C77786C4163A8EBB02A3D286A5`，并复制为 `release/Ozon-Analytics-1.0.0-Setup.exe`。
- 启动验收：根目录 EXE 启动 8 秒未退出，唯一窗口标题为 `Ozon ERP`，进程 `Responding=True`；测试进程随后关闭，避免锁定正式文件。未使用真实 Ozon/WB Token执行远端数据同步，因此本轮验收范围为源码、测试、正式构建、安装包和本地启动。

### 2026-08-29：跨境新店商品回填与 RUB/CNY 展示修复

- 真实数据诊断：安装版“王总一店”独立数据库已经有 10,000 条 Seller Analytics 日数据、228 条 Performance 数据和 3,182 条 Finance 数据，但 `products` 为 0。商品中心从 `products` 起查，因此错误显示无产品；Seller 数据并未丢失。现有销售缓存中共有 314 个不同 SKU，可恢复商品基础记录。
- 商品修复：每批 Seller Analytics 写入 `sales_daily` 时同步 UPSERT 商品 SKU 与名称；数据库初始化时再从历史 `sales_daily` 幂等回填 `products`，并记录 `seller_product_backfill_version=1`，保证历史扫描只运行一次。因此已同步但商品表为空的现有跨境店无需重新下载数据，下一次选择店铺即可恢复商品中心。目录 API 后续仍可补充货号、图片和商品 ID。
- 币种根因：前端根据跨境店类型显示 `¥`，但经营总览后端此前直接返回 RUB 原值，形成“只换符号、不换金额”。现在经营总览销售额、客单价、广告花费、广告销售额和趋势，以及订单金额、预估配送费、广告分析金额，统一按当前店铺 `cross_border_rub_per_cny` 在后端由 RUB 除以汇率后返回；销量、订单、CTR、ROAS、ACOS 等无量纲指标不换算。
- 样本复核：该店汇率为 14 RUB/CNY；最近 7 天原始销售 ₽50,992.00 应显示约 ¥3,642.29，原始广告费 ₽5,258.37 应显示约 ¥375.60，广告归因销售 ₽45,072.00 应显示约 ¥3,219.43。截图中的 ₽6,075.57 按同一汇率应为约 ¥433.97。
- 修改文件：`desktop-next/src-tauri/src/lib.rs`、本 Markdown。新增跨境金额换算回归测试；Rust 全库 38 项通过、0 失败、1 项真实浏览器测试按设计忽略；`cargo fmt --check`、`cargo check --locked` 和正式前端构建通过。
- 正式交付：Release 与根目录 EXE 均为 26,388,992 字节，SHA-256 `B143275C161E3BC61BDE260D7154EC2A624ABD905591F30414DF442CC0576109`；NSIS 安装包为 6,549,060 字节，SHA-256 `45ECB65D733566431895A633580A1FEF7A49D3BF1829E7BF2C495BBB6085D4BD`。

### 2026-08-30：经营总览与利润表自然月快捷选择

- 经营总览的趋势周期新增本月、上月和上上月三个快捷自然月，按钮直接显示具体年月，例如当前为 2026 年 8 月时显示 `2026年8月`、`2026年7月`、`2026年6月`。原“最近 7 天 / 最近 30 天 / 本季度”仍保留；选择自然月后，经营卡片与趋势数据统一使用对应起止日期。
- 月度盈亏在月份输入和上月/下月按钮之外增加相同的三个具体月份按钮；跨境店铺利润也增加相同按钮，替代含义不明确的“月利润”。日利润与周利润仍可使用。
- 日期口径：本月从当月 1 日统计至今天；已结束月份从 1 日统计至该月最后一天。日期使用本地时区构造，避免 UTC 转换导致月初/月末偏移；跨年时按钮包含年份，不会把同名月份混淆。
- 修改文件：`desktop-next/src/App.tsx`、`desktop-next/src/OperationsPages.tsx`、`desktop-next/src/phase2.css`、本 Markdown。
- 验证：TypeScript 类型检查和 Vite 正式构建通过；`cargo fmt --check`、`cargo check --locked` 通过；Rust 全库 38 项通过、0 失败、1 项真实浏览器测试按设计忽略。受限沙箱中的 DPAPI 测试因系统凭据目录不可访问失败，在真实 Windows 用户上下文复测通过。
- 正式交付：已使用 `desktop-next/scripts/build-tauri-release.cmd` 和 `build-tauri-package.cmd` 重建并覆盖。Release 与根目录 EXE 均为 26,388,992 字节，SHA-256 `5615B25EC4CA42C4275B259AE844689AE21A82A80766959BEC9E49396F5DE67F`；安装包为 6,551,278 字节，SHA-256 `430B092AF496DCE5C2CC744F29388704C36B1E9414A64AE72D40264E9B4BD6A2`，已复制为 `release/Ozon-Analytics-1.0.0-Setup.exe`。
- 启动验收：根目录正式 EXE 启动 8 秒未退出，窗口标题为 `Ozon ERP`，`Responding=True`，确认加载内嵌正式前端而不是 `localhost:1420`；验收进程随后关闭，避免锁定交付文件。
### 2026-08-31：经营周报广告费按数据层级去重

- 原因：Performance 同步同时保存 `sku=''` 的店铺级日汇总和 `sku<>''` 的商品级明细。广告看板已有“存在店铺级行时只取店铺级，否则回退 SKU 明细”的规则，但经营周报直接累加当天所有 `ad_daily` 行，导致两个层级重复统计。
- 数据证据：默认本土店 2026-08-25 店铺级广告费为 `51,602.00 ₽`，SKU 明细合计 `26,504.36 ₽`；旧周报显示的 `78,106.36 ₽` 正好是二者相加。2026-08-24 至 2026-08-30 正确店铺级合计为 `300,280.97 ₽`，旧周报 `459,597.42 ₽` 额外重复加入了 `159,316.45 ₽` SKU 明细。
- 修复：周汇总和本周每日明细均改为逐日选择广告数据层级：当天存在店铺级行时只统计 `sku=''`；不存在时才累计 `sku<>''`。广告花费与广告订单使用同一层级规则，避免金额已去重但订单仍重复。
- 缓存：分析详情指纹升级为 `analytics-v5-ad-level-dedup`，旧的周报缓存会自动失效并重新计算，无需删除数据库或重新同步远端 API。
- 验证：`cargo fmt --check`、`cargo check --locked` 与 `pnpm build` 通过；正式 Tauri Release 和 NSIS 构建通过。根目录启动器为 26,382,848 字节，SHA-256 `48D080A9D4F04EA81385297900ECB869256E88BEDC6B07031B38AC559C046736`；安装包为 6,549,813 字节，SHA-256 `21034954470A40F6D8337DA32CB16FBF9A3D7F3D9562D020D3F79C3714CB09A3`。
### 2026-08-31：新增产品分析决策模块

- 独立入口：Ozon“营销与洞察”导航新增“产品分析”，与经营总览内已有的单品/系列概览分离，专门用于日常投放、利润和库存决策。
- 固定周期：默认且最大只能选择前一完整自然日，不把当天未结束数据或“今日 0 单”纳入判断。广告与经营数据统一使用同一天；近 7 日销量只用于库存周转，近 3 日点击只用于样本阈值。
- SKU 字段：逐 SKU 返回曝光、点击、广告订单、广告销售额、广告费、总销量、总销售额、缓存价格与仓库库存。广告仅使用可精确归属 SKU 的缓存，或活动名称唯一匹配到一个 SKU 的店铺级活动，不按销售额比例猜测分摊。
- 漏斗：计算 CTR、CPC、CVR、CPA 和 ROAS，并依次诊断无曝光、CTR 偏低、CVR 偏低及 CPA 超过利润上限；界面同时显示三日点击样本量。
- 链接总盘：支持勾选两个或多个 SKU，统一汇总销量、销售额、广告费、广告销售额、ROAS 和库存，避免把变体迁移误认为链接增量。
- 利润上限：CPA 上限按“当前单价－采购成本－首程成本－历史 Finance 佣金/单件物流”计算；任一成本或历史费率缺失时显示“成本不完整”，不会把缺项按 0 计算。保本 ROAS 为单价除以广告前单位贡献利润。
- 库存与放量：库存天数为当前库存除以近 7 日平均销量；增量 ROAS 使用分析日相对前一日的广告销售额增量除以广告费增量。低于保本 ROAS、CPA 超限或不足 3 天/100 点击时给出回退或继续积累样本提示。
- 测试纪律：页面固定提示每次只改变预算、图片、价格中的一个；至少观察 3 天或累计 100 点击，周复盘优先看所选 SKU 的链接总利润与 TACOS。
- 修改文件：`desktop-next/src-tauri/src/insights.rs`、`desktop-next/src-tauri/src/lib.rs`、`desktop-next/src/ProductAnalysisPage.tsx`、`desktop-next/src/product-analysis.css`、`desktop-next/src/App.tsx`、`desktop-next/src/types.ts`、`desktop-next/src/bridge.ts`、本 Markdown。
- 验证：`cargo fmt --check`、`cargo check --locked`、`pnpm build`、正式 Tauri Release 与 NSIS 构建通过。根目录启动器为 26,410,496 字节，SHA-256 `3F2C070190E152F4B6052737CA1822C3ABA5FA95F6A188ECF45A71185DDD589D`；安装包为 6,551,349 字节，SHA-256 `BEC3A5056D1090C5BB124C57311F900CDA9ECE769B17811A5EFDC4A1E2F7281B`。
# 2026-08-31 产品分析评分看板

- 产品分析由宽表改为卡片与诊断看板：整体健康度、产品评分卡、五维评分、漏斗、利润安全线、库存压力和经营动作。
- 五维评分总分 100：流量 20、转化 20、利润 25、库存 15、放量 20；同时显示评分置信度，低样本或缺成本不会伪装成确定结论。
- 评分规则在页面公开展示；原始指标仍保留在对应看板中，便于复核评分来源。
# 2026-08-31 产品分析可解释性、SKU 关联与广告归属修复

## 2026-08-31 交互口径修正

- 产品评分卡只用于切换当前诊断 SKU，不再直接打开弹窗，避免浏览大量产品时被明细窗口打断。
- 顶部汇总指标、下方五维评分、漏斗、利润、库存与评分规则继续保留可解释明细入口。
- 本轮是把参考包的 P0 思路接入现有 Ozon ERP，不等同于完整实现参考包规划的独立决策系统。已经落地广告口径修复、同链接 SKU 持久关联、基础评分、置信度、规则版本、建议动作和证据查看；尚未完整落地 30 天状态引擎、变体迁移自动识别、集群 LSI、事件归因、边际增量实验和链接/变体双层投资分。

## 2026-08-31 P0 链接总盘与变体迁移

- 产品分析接口增加相邻两个完整 7 天窗口的 SKU 销量、销售额、广告费、广告订单和广告销售额，规则版本升级为 `product-analysis-v2.1.0`。
- 关联两个以上 SKU 后显示链接诊断看板和变体对比表，输出链接健康分、链接销量变化、各变体 7 天 ROAS、变体相对分和投资分。
- 变体迁移严格采用参考包阈值：目标变体销量下降至少 20%，链接合计销量下降不超过 10%，其他变体承接至少 60% 的损失销量。
- 投资分当前采用 `35% × 链接健康分 + 65% × 变体相对分`；相对分使用当前可得的销量、ROAS、五维经营分和库存覆盖。待类目基准与集群数据完善后，再加入类目绝对分和 LSI 修正。

## 2026-08-31 链接切换与利润安全线修复

- 点击已保存的链接组时，同时更新选中 SKU 集合和当前诊断 SKU，底部五维评分、经营评价及漏斗不再停留在上一个产品。
- 产品成本主口径是 CNY。产品分析在本土店中使用系统设置的 `local_rub_per_cny` 将 `unit_cost_cny` 换算为 RUB；不再错误地只读取旧字段 `unit_cost`。
- 利润安全线缺失时显示采购、头程、平台费/件的当前匹配结果，并提供“前往商品中心补成本”，自动带入货号搜索。
- XSB002（SKU 2550136937）核对结果：售价和 Finance 费率存在、采购成本保存为 `26.5 CNY`、头程为 `50.58 RUB`；旧实现未换算 CNY 成本，因此 CPA 上限和保本 ROAS 同时为空。

- 已读取 `ozon_product_optimization_codex_package/CODEX_START_HERE.md` 及资料包全目录，以 `result / evidence / confidence / rule_version / recommended_action` 作为产品分析解释结构。
- 修复 Performance Ads 的混合粒度：SKU 明细存在但订单/销售额为 0 时，若活动名称只能唯一匹配一个 SKU，保留 SKU 明细曝光/点击/花费，并使用活动级订单/销售额补齐；页面显示归属方式。
- 产品分析复用 `product_series` / `product_series_members`，支持选择两个或多个 SKU 建立持久链接关联，并一键重新选择整组进行链接总盘比较。
- 顶部指标、产品评分卡、五维评分、经营评价、漏斗、利润、库存和评分规则均可点击，下钻弹窗显示计分过程、原始分子/分母、数据来源、置信度和规则版本。
- 真实数据复核：跨境店 JZGJB02（2026-08-29）由 SKU 明细取得曝光 759、点击 17、花费 ₽55.86，由唯一活动级数据补齐广告订单 1、广告销售额 ₽1,536，修复后 ROAS 27.4973。

## 2026-08-31 产品分析周期口径 v2.2.0

- 产品分析不再以单个“分析日”作为经营判断口径，新增“周分析、月分析、自定义范围”三种模式。周分析为截止日及之前 7 个完整自然日；月分析为所选月份首日至最后一个已结束自然日；自定义范围由用户指定开始和结束日期。
- 所有模式排除当天未结束数据，并自动构造紧邻当前范围的等长前期。例如本期 7 天就比较之前 7 天，自定义 20 天就比较之前 20 天。
- 曝光、点击、广告订单、广告销售额、广告费、销量和销售额先按日取原始量再跨日汇总；CTR、CPC、CVR、CPA、ROAS 和增量 ROAS使用汇总后的分子/分母重新计算，禁止对每日比率求平均。
- 库存取周期末快照，库存覆盖天数使用“期末库存 ÷ 所选周期日均销量”；五维评分、置信度、诊断动作、顶部卡片、原始数据弹窗和链接变体比较全部跟随所选周期。
- 链接总盘与变体迁移不再固定写死 7 天，改为“本期所选周期 vs 紧邻等长前期”；页面会明确显示两个日期范围和天数。规则版本升级为 `product-analysis-v2.2.0`。
- 样本判断同时要求周期至少 3 个完整自然日且累计点击不少于 100，避免单日高点击或长周期低点击被错误标记为可判断。
- 验证：TypeScript/Vite 正式构建通过；Tauri Release 与 NSIS 安装包构建通过。新 Release 已另存为根目录 `ozon-analytics-next-new.exe`（SHA-256 `20F81C3701D36F8A3627A9DFA0BB2ACE0BC6727B6186DFCA9A1E53D79AACACEE`）；安装包 `release/Ozon-Analytics-1.0.0-Setup.exe` SHA-256 为 `A325B24CA8D5C94B6E0154DB3F16ED98B82E17DBAF96D854DD8A4F8BA2E59256`。根目录旧 `ozon-analytics-next.exe` 被另一个权限上下文中的常驻实例持续占用并自动重启，因此本轮没有谎报已覆盖，待该实例退出后再替换即可。

## 2026-08-31 产品决策引擎 v3.0.0

- 按参考包 `CODEX_START_HERE.md`、业务规则、数据模型、页面工作流和验收测试继续实现七项 P1/P2 能力。每个结论均带日期范围、证据、可信度、规则版本、建议动作、下一关口、停止条件和缺失数据。
- 30 天完整状态引擎：保留最近 30 个完整自然日，生命周期与趋势相互独立；趋势优先使用过去相同星期基线，要求连续 3 个完整日异常，并对低销量与历史覆盖不足返回“样本不足”。当前生命周期的有效日使用可核验的销售日；由于数据库没有历史逐集群可售快照，页面明确标为 30 天窗口内状态。
- 自动变体迁移：对所有已保存产品链接组自动扫描，不再要求用户先进入链接；阈值为目标变体下降至少 20%、链接下降不超过 10%、其他变体承接至少 60%。命中后在页面顶部主动提示，并可直接切换到对应链接。
- 双层模型：链接健康分由需求趋势、流量获取、链接转化、利润与供应稳定构成；信任/售后数据缺失时从已知权重归一计算且在证据中提示。变体增量分由转化、流量、单位利润、本地化、价格和库存组成，采用 `70% 绝对阈值 + 30% 链接内相对分`；最终投资分为 `35% 链接健康 + 65% 可信度修正变体增量分`。
- 集群 LSI：利用近 30 天真实集群订单占比与产品中心保存的集群配送/库存配置计算库存需求匹配度。当前数据源缺少逐集群实际库存、本地配送率、实际时效和可售率，因此只输出可计算的匹配分，并将 LSI 覆盖标记为 35%；不得用默认值补齐另外 65%，也不得据此自动放量。
- 事件归因：接入产品改价审计日志，并检测广告费日变化；期末库存为 0 时只记录当前快照，因缺少历史库存快照不推断断货起始日。周期内出现价格、促销、库存和预算中的多个变量时，实验标记为污染，不输出单一因果结论。
- 边际实验：使用所选周期与紧邻等长前期计算边际 CPA、边际 ROAS、边际 CVR 和广告弹性；广告费增长至少 10%、点击增长、链接订单增长低于 5% 且边际 CPA 超线时判定边际饱和，即使平均 ROAS 良好也停止继续加预算。
- 下一放量关口：默认只允许单次预算增加 10%，观察 48–72 小时；要求订单增长至少 8%、边际 CVR 保留基线 80%、边际 CPA 不超线、库存覆盖至少 21 天、不是变体迁移且可信度达到 60%。自动停止条件包括订单增长低于 5%、边际 CPA/ROAS 越线、边际 CVR 下滑、库存不足和第二变量介入。
- 构建验证：`pnpm build`、正式 Tauri Release 与 NSIS 安装包均通过。新启动器 `ozon-analytics-next-new.exe` SHA-256 为 `51D258AFA42B59BD6C1B54E282769106FF36B7D94A73E49AD4D23F8AB4C003DD`；安装包 `release/Ozon-Analytics-1.0.0-Setup.exe` SHA-256 为 `003B1235D8B24F2ABA43BB475FE7DB75611470C973006E1D7CD7074088C836BC`。

### 2026-09-04：同步 GitHub 最新源码并更新正式启动器

- 源码同步：本地 `main` 从 `6e13246` fast-forward 至 GitHub `origin/main` 的 `d27399a`，无合并冲突；上一次本地启动器与构建记录已安全保存在 `stash@{0}`。
- 依赖更新：新增 Markdown、Mermaid、PDF/图片导出依赖后，已严格依据最新 `pnpm-lock.yaml` 执行 `pnpm install --frozen-lockfile`；锁文件供应链检查通过。
- 验证：TypeScript 类型检查与 Vite 正式构建通过；上游两处 Rust 代码先经标准 `cargo fmt` 机械格式化，随后 `cargo fmt --check` 与 `cargo check --locked` 均通过。Mermaid、图表等若干动态块仍有超过 500 kB 的 Vite 性能提示，不影响本次启动器生成。
- 正式启动器：使用唯一发布入口 `desktop-next/scripts/build-tauri-release.cmd` 重建内嵌正式前端的 Release，并覆盖根目录 `ozon-analytics-next.exe`。Release 与根目录文件均为 27,666,432 字节，SHA-256 `5556D9E2E606C6AE2ABDC7F161A15401E0896242516337C19883B9088988DCD8`。
- 启动验收：根目录启动器运行 8 秒未退出，窗口标题为 `Ozon ERP`，`Responding=True`；验收进程随后关闭，未出现 `localhost:1420` 拒绝连接。

### 2026-09-06：广告运营 SKU 系列分析与 AI JSON 导出

- 系列管理：广告运营的单品 ACOS/TACOS 表新增 SKU 勾选列；页面可以把任意已选 SKU 保存为持久产品系列，也可以点击已有系列快速恢复成员选择。系列沿用 `product_series` / `product_series_members`，与产品分析模块复用同一组关系，不建立重复配置。
- 周期口径：系列分析独立支持最近 7 个自然日和最近 30 个自然日，两端均包含。切换周期后必须重新计算，避免把上一周期结果误标为当前周期。
- 后端聚合：新增 `advertising_series` 命令。广告曝光、点击、广告订单、花费和归因销售额从 `ad_daily` 按成员 SKU 精确汇总；系列全部销量和全部销售额独立从 `sales_daily` 汇总，因此成员没有广告但存在自然销量时仍会进入 TACOS 分母。店铺级未分摊广告不会强行分配给 SKU。
- 指标公式：CTR=`点击/曝光`，广告转化率=`广告订单/点击`，CPC=`广告花费/点击`，CPA=`广告花费/广告订单`，ACOS=`广告花费/广告归因销售额`，TACOS=`广告花费/系列全部销售额`，ROAS=`广告归因销售额/广告花费`。所有系列比率均由系列汇总分子和分母重新计算，不平均各 SKU 百分比；分母为零返回 `null` 而不是伪造 0。
- 币种与明细：本土店保持 RUB，跨境店复用现有 RUB/CNY 后端换算；结果包含系列汇总卡片和每个成员的 SKU、货号、名称、曝光、点击、广告订单、全部销量、广告费、广告销售额、全部销售额及 ACOS/TACOS/ROAS。
- AI 导出：通过现有安全 JSON 导出命令生成 `ozon.advertising-series.ai-dataset` v1.0 文件，包含生成时间、语言、币种、系列名称与成员、日期范围、汇总、逐 SKU 明细、公式和数据纪律，明确 `null` 的含义，便于直接交给 AI 且不诱导补造缺失数据。
- 验证：TypeScript 类型检查、Vite 正式构建、`cargo fmt --check`、`cargo check --locked` 通过；Rust 全库 38 项通过、0 失败、1 项真实浏览器测试按设计忽略。Vite 对既有 Mermaid/图表动态块仍报告超过 500 kB 的性能提示，不影响构建。
- 正式交付：已使用唯一入口 `desktop-next/scripts/build-tauri-release.cmd` 重建并覆盖根目录启动器。Release 与根目录 `ozon-analytics-next.exe` 均为 27,691,008 字节，SHA-256 `CEBB16737DB8559A500F2E159659F122D649C49DEB96893A4F18C149195499CC`。启动器运行 8 秒未退出，窗口标题 `Ozon ERP`，`Responding=True`，未回退到 localhost。
- 验收边界：当前会话缺少 computer-use 技能要求的 Windows 原生 `node_repl/@oai/sky` 接口，未自动点击真实广告页面，也未替用户选择真实 SKU 或写入系列；需在有商品级广告数据的店铺进入“广告运营”，勾选成员后完成一次系列计算与 JSON 导出，才能记录真实数据页面验收通过。

### 2026-09-06：产品经营筛选卡死优化

- 根因：产品经营诊断原本把延迟后的搜索词放在数据加载 effect 依赖中。每次输入变化都会针对当前周期、等长前期和 30 天历史重新发起约 30–60 个逐日 `product_analysis` 命令，随后再为最多 60 个 SKU 请求 `product_detail` 并重建评分。序列号只能阻止旧请求写回界面，不能取消已经开始的 SQLite 查询与聚合，快速输入时请求叠加造成界面长时间无响应。
- 修复：周期/店铺数据现在始终按无搜索条件加载一次并以 `shopId + day + all` 缓存；搜索词从加载依赖、后端参数和缓存键中移除。输入筛选只在已聚合的 `allRows` 上通过 `useMemo` 做 SKU、货号、商品名的不区分大小写包含匹配，不再访问 SQLite、不再重新请求详情，也不会重复构建历史评分。
- 行为边界：切换周/月/自定义日期或切换店铺仍会重新读取对应真实数据；筛选不会改变原始周期口径、系列关系和已加载详情。清空搜索框立即恢复完整内存结果。
- 验证：优化后的 TypeScript 类型检查和 Vite 正式构建通过；此前同一交付节点的 `cargo fmt --check`、`cargo check --locked` 与 Rust 全库测试均通过。正式 Release 已通过 `desktop-next/scripts/build-tauri-release.cmd` 重建并覆盖根目录。
- 正式启动器：Release 与根目录 `ozon-analytics-next.exe` 均为 27,691,008 字节，SHA-256 `A5304149298CF84710B9C9930FAD43792A61BD5D1BE247A0D6DC72100EC57DCA`。启动运行 8 秒未退出，窗口标题 `Ozon ERP`，`Responding=True`，未回退到 localhost。当前会话无法自动点击原生页面，需用户在真实产品列表连续输入筛选词完成最终交互手感验收。

## 2026-09-06：新增独立美客多（Mercado Libre）工作区

- 桌面端工作区切换扩展为 Ozon、WB、美客多三套入口；新增“美客多独立工作台”，包含经营总览、产品上架、订单与分析、API 设置四个页面。
- 美客多数据不复用 Ozon/WB 数据表，首次进入后在应用数据目录的 `mercadolibre/mercadolibre.db` 建立独立 SQLite 数据库，当前独立保存设置、上架草稿和订单快照。
- Access Token 使用 Windows DPAPI 加密保存；支持 MLM、MLB、MLA、MCO、MLC、MPE 站点和对应币种，支持卖家连接测试。
- 上架流程支持标题、叶子类目、售价、库存、成色、刊登类型、图片 URL 和属性 JSON 的本地草稿管理；发布动作在用户明确确认后调用美客多 `/items`，不会自动发布测试商品。
- 订单模块按日期分页调用卖家订单接口，并写入独立数据库；分析页展示订单、销量、销售额、客单价和每日销售趋势，不使用模拟数据。
- 当前交付边界：已完成 OAuth Access Token 方式的 API 基础接入，但尚未实现授权码换取/自动刷新 Token、类目属性在线选择器、库存价格批量同步、退货/费用/广告和多店铺账户。真实 API 验收需要用户自己的美客多开发者应用及卖家授权。

### 测试与发布

- `cargo check --manifest-path desktop-next/src-tauri/Cargo.toml --locked`：通过。
- `cargo test --manifest-path desktop-next/src-tauri/Cargo.toml mercadolibre --locked`：通过（1 个美客多草稿校验测试）。
- `pnpm build`：通过；Vite 仍提示既有大型图表 chunk 超过 500 kB，不阻断构建。
- 正式构建入口：`desktop-next/scripts/build-tauri-release.cmd`，通过。
- Release 产物已覆盖根目录 `ozon-analytics-next.exe`；两者大小均为 `27,787,264` 字节，修改时间均为 `2026-09-06 18:34:21`，SHA-256 均为 `3A64ABE72C0AFCCBE3F575625FAFA4D250341DECFA1E8713198851C92D086C60`。
- 根目录 EXE 已启动并处于响应状态。当前 Windows UI 自动化接口未返回原生应用窗口，因此未完成“切换到美客多页面”的截图级可见验收；已确认正式脚本完整执行并将 `dist` 嵌入 Release，而非把单独 `cargo build --release` 产物作为交付。

## 2026-09-07：产品系列逐日广告 JSON v2

- 新增 AdvertisingSeriesPanel 和 Rust ad_series 模块：从商品、销售、广告 SKU 并集中选产品，可保存系列；支持最近 7 天、最近 30 天、自然月、自选 1～366 天。
- JSON 固定为单品每日、单品周期、系列每日、系列周期四层，包含字段解释、CTR/CPC/CPA/ACOS/TACOS/ROAS 等公式、店铺/币种/汇率及日期口径。预览可切换产品，日期连续补齐，SKU 去重，店铺空 SKU 广告总计不重复加入。
- 缺失为 null，不伪造零；已有记录因缺乏同步完成凭证标记 partial，无记录 missing；相应提示同时出现在界面和文件。产品、名称或日期变化后旧预览不能导出，过期计算响应被丢弃。后端使用店铺快照和数据库只读事务。
- 验证：pnpm build 通过；cargo check --locked 通过；cargo test --locked ad_series::tests 通过，3 个专项测试覆盖周/月四层核对、非平均比率、重复 SKU、空 SKU 排除、汇率、缺失与零值、无效日期和闰月。
- 正式脚本 desktop-next/scripts/build-tauri-release.cmd 构建成功并嵌入 dist，产物已覆盖根目录 ozon-analytics-next.exe。两文件均为 27,899,392 字节，修改时间 2026-09-07 10:28:14，SHA-256 均为 A5A92BE7063E717BE840B44E06D56A02E19C6A47485FF3A2FE54C51321382C1A。
- 已通过 computer-use 启动根目录正式 EXE，窗口列表返回 Ozon ERP。读取窗口开始可见验收时用户按下物理 Escape 停止 Computer Use，按要求停止所有 UI 操作。本次未完成内嵌页面截图、实际产品勾选/导出及过期预览的可见验收，不能将构建成功视为交互验收通过。

## 2026-09-07：修复历史 SKU 广告缺失

- Performance 同步不再用混有店铺汇总的 ad_daily 最大日期跳过 SKU 明细；保留今天/昨天即时接口，较早日期改用 statistics/json 异步报告，按最多 31 天、10 个计划分批，支持 UUID 断点续取。
- 历史解析保留计划上下文和逐日日期，适配真实 ordersMoney / moneySpent、逗号小数；同键行合并并 UPSERT，重复同步不累加。缺失必需字段明确失败，不伪造零值。当前历史补数针对 CPC/未知计费类型的有活动计划，不宣称已覆盖 CPO 等其他报表。
- 系列面板新增“同步所选期限广告”，成功后自动重新计算预览。
- 真实回填：本土店 9ce5632eec80，四个 SKU 2578856473、2846371132、2846376063、2963399835 在 2026-09-04/05 的 8 条明细已保存；已验证 8/31～9/6 每天均有 4 个 SKU。9/4 系列广告费用 6146.33 RUB，9/5 为 6316.71 RUB。
- 真实全店报告验证未全通过：后续批次其他商品的源报告缺少 orders 字段，严格校验使该批次失败，已成功批次保留。未把该情况误报为全店历史数据均完整。普通缺失及完整性表达仍保持 null/partial。
- cargo check --locked、pnpm build 通过；cargo test --locked ad_ 通过 7 个测试、跳过 1 个需真实凭据的测试。另行真实补数测试结果如上；一次重链接因真实测试仍在运行占用 EXE 失败，待结束后重试测试通过。
- desktop-next/scripts/build-tauri-release.cmd 正式构建成功，已覆盖根目录 EXE；二者 27,952,128 字节，修改时间 2026-09-07 10:56:38，SHA-256 8E05CB9E634EED94E4363182F9B7FA7738D44C3FC449FC4C90DF2A2929299C85。
- 可见验收：读取到了旧版真实广告页面；覆盖新版后启动 computer-use 时用户按物理 Escape 停止。停止所有 UI 操作，未完成新版启动及页面点击验收，不宣称真实 UI 验收通过。

## 2026-09-07：广告模块缺失字段与已知合计修复（JSON 2.1）

- 移除缺失订单/加购自动填零：指标独立解析，缺失/无效值保持未知，异常日期/计划行跳过，其他商品继续保存。
- 新增 ad_partial_daily 保存带未知字段的历史记录，避免破坏旧 ad_daily NOT NULL 约束。系列读取时按日/计划/SKU 排除重复旧记录；完整报告更新原表并清除对应部分记录。旧广告页面仍读取原完整记录，部分指标通过本系列面板查询。
- 系列及单品周期按已知基础值合计，全部缺失才为 null；missingMetrics 标记不完整指标，dataQuality.missingData 提供日期/SKU/货号/指标清单，界面使用 * 标注。不完整分子或分母对应比率仍为 null。JSON schemaVersion=2.1。
- 同步发生部分失败时仍重新加载已保存数据，并保留错误提示；异步结果检查请求与选择快照。
- cargo check --locked 和 pnpm build 通过；cargo test --locked --lib：46 通过、2 跳过。新增跨解析/存储/系列回归验证缺失订单不丢曝光花费、正常商品仍入库、缺失清单、关联比率及重复同步不累计。
- 本土店真实 2026-08-31～09-05 回填验证已写入多批记录，观察到 15 条部分字段记录并产生 WARNING 日志；最终全量完成状态未确认，不宣称全店历史数据完整。
- 正式构建入口 desktop-next/scripts/build-tauri-release.cmd 成功，已覆盖根目录 EXE。根目录与 Release 产物均 27,950,592 字节，2026-09-07 14:01:39，SHA-256 92388AA5E49A62AD52D8F6E55DC4E0A8D5C5B8911070773229AA7E0C608A019E。
- 新版启动验收时用户按物理 Escape 停止 Computer Use，已停止 UI 操作；新版启动、缺失清单可见验收与实际导出点击未完成。停止仍在等待外部报告的验证任务，已提交报告的 UUID 保留以供下次同步继续。

## 2026-09-07 广告同步速度与进度优化
- 历史报告按店铺数据库、日期范围、计划批次缓存原始 payload 15 分钟；普通同步复用并重新解析入库，不将部分字段误标完整；强制同步绕过完成缓存；一天前的报告缓存自动清理。
- 保留未完成报告 UUID 续传；日志显示日期范围、第几批/总批次和等待秒数。同步页面每 3 秒刷新日志，限制重叠请求并在卸载时停止。
- 读取同步记录时仅在取得广告同步互斥锁后，将无本进程广告任务的残留 running 广告记录标记中断失败，保留已有行数和数据。该锁是进程级，使用单实例桌面程序；独立调试补数时不应同时打开同步页。
- 广告运营页普通补数启用报告复用；数据同步页强制同步仍可重取。此优化不承诺首次远端报告生成更快，也不解决源报告缺失指标。
- cargo check --locked 通过；Rust 48 项通过、2 项需要真实环境的测试忽略。新增无网络缓存复用/重复入库/过期回归测试通过。最终前端与正式构建、覆盖验收结果续记。

- 最终 pnpm build 和正式 build-tauri-release.cmd 均通过；根目录 EXE 已覆盖，SHA-256 与 release 一致：ACEE2D672C41656E580F6CF4EF710D087AD4B90A5F5452BF2F83D203E1A1CC92。启动及可见验收待执行。数据库 quick_check=ok。
- 已启动根目录正式 EXE，实际截图确认经营总览正常加载内嵌页面，无 localhost 错误。同步页验收期间检测到用户正在操作窗口，未继续抢占；实时同步进度与远端重复同步耗时尚未完成可见验收，不能据此声称全部功能验收通过。
- 2026-09-07：广告完整性修复已完成。比率保留正式值为 null 的完整性语义，同时新增 referenceMetrics/ratioStatus；不完整覆盖时提供带“参考”标记的已知合计计算值。缺失清单增加 reasons 和 reportCoverage，区分销量源记录缺失、源字段未返回/无效、已下载报告不含 SKU、报告覆盖未核验。历史解析不再把 modelOrders/modelSales 当作 orders/ordersMoney 的替代字段。官方 CSV 已核查计划 37641191、SKU 3691307941；本地重放导出 8 产品 x 7 天，schemaVersion 2.2，周期参考 ACOS 39.6673%、TACOS 12.7776%、ROAS 2.521。cargo check、Rust 51 项、pnpm build、build-tauri-release.cmd 均通过；正式 EXE 已覆盖，SHA256 DC9A83FBE0EA4AD66E848473BA707273E71CE3E7F7DEFCF38A9AE18D1E565D2F。

## 2026-09-07 广告优化实验中心

- 新增 `ad_experiments`、目标阶段、SKU 变更、事件、逐日指标、评分、决策和稳定基线表；实验启动时锁定基准快照，后续只追加观察、事件和评估结果，不覆盖基准。
- 新增 `ad_experiment_command`：支持草稿、启动、执行确认、重评估、延长观察、阶段晋级、重测、稳定、回退、停止、事件记录、详情、JSON 导出和 AI 事实/推断分离。现有广告计划操作与价格验证成功后会自动写入实验事件；没有匹配实验时自动建立待确认的跟踪草稿。
- 新增广告优化实验中心页面：产品/系列选择、实验类型、阶段目标、变更计划、SKU 矩阵、库存覆盖、逐日趋势、规则命中、事件时间线、AI 决策卡和 GJYB001 示例。导出 JSON 保留 baseline/current/daily/baselineDaily/quality/vetoes/facts/inference/nextAction 等字段。
- 评分按销量、TACOS、CVR、CPA、CPC、稳定性和数据质量计算；TACOS、CPA、连续下降、CVR、库存覆盖等 VETO 规则优先。缺失值保持 null，部分数据降低置信度；没有执行确认时不能进入下一阶段，不能自动放量或回退。
- 新增实验回归测试，覆盖成功示例、缺失/部分/null、零点击/零订单、TACOS/CPA/CVR/库存 VETO、多变量降置信度、基准锁定、暂停恢复、多 SKU、延长观察、重测和回退配置。cargo test --locked：74 通过、4 忽略；pnpm build 和正式 build-tauri-release.cmd 均通过。
- 正式 EXE 已由 `desktop-next/src-tauri/target/release/ozon-analytics-next.exe` 覆盖根目录版本，Release 与根目录 SHA-256 均为 `858AA931DF149067251F61B218D3D577690A852F0E2DF23608923A456B5F96A1`。正式页面点击验收待下一次打开窗口时执行。

## 2026-09-08 每日任务中心

- 经营管理导航新增“每日任务”。支持单次、每日、工作日任务，设置优先级、截止时间和完成说明；任务模板及每日进度按当前店铺数据库隔离保存。
- 新增 `daily_tasks` 与 `daily_task_logs`，每日记录支持 0–100% 进度、待处理/进行中/已完成状态、完成时间和备注。重复任务按日期动态生成，不复制大量模板数据。
- 页面提供日期切换、整体进度、完成率、逾期统计、筛选、进度滑杆、快速完成和归档；今天逾期或一小时内到期任务显示应用内提醒，每分钟刷新。
- 输入校验、时间校验、进度汇总 3 项 Rust 测试通过；`cargo check --locked` 与 `pnpm build` 通过；正式构建成功并覆盖根目录 EXE，SHA-256 为 `558F6D40CE2D573B2FAA8B9C430D9859648953EEA3249C0F4651F1C9211850DC`。

## 2026-09-08：采购合同模块

- 在“经营管理”新增“采购合同”，支持固定甲方资料、动态乙方资料、多产品行、合同编号、签订日期、税率与条款维护。
- 新增采购合同及明细 SQLite 表，草稿可保存、列表查看、再次编辑和归档；商品金额、未税合计、税额、价税合计由明细实时计算。
- 增加人民币金额中文大写转换及 A4 正式合同预览，打印时仅输出合同正文，可由系统打印对话框保存为 PDF。
- 生成 `docs/contracts/采购合同示例.docx` 作为 Word 版式样例。当前环境未安装 LibreOffice，DOCX 已生成但自动 PNG 渲染工具无法执行；桌面端 A4 页面将在正式程序中进行可见验收。
- 验证：`cargo check --locked`、`cargo test --locked contracts::tests` 和 `pnpm build` 均通过。
- 使用 `desktop-next/scripts/build-tauri-release.cmd` 完成正式构建，Release 产物已覆盖根目录 EXE；两者 SHA-256 均为 `816F533E75BCE3F9D4B89D5120116A222D5D8A49A0C6616A53772191B30D7AB1`。
- 可见验收确认“经营管理 → 采购合同”入口、固定甲方信息、动态产品表、自动合计/大写金额、合同条款及 A4 预览均正常显示；窄工作区下补充了预览宽度约束，避免横向裁切。

### 2026-09-08：采购合同打印及 Word 导出修复

- 打印模式解除主界面 Grid、侧边栏和主内容区偏移，合同固定从 A4 左上角开始，占满可打印宽度，页边距缩为上下 9mm、左右 12mm，并压缩段落与表格间距。
- 新增“导出 Word”按钮，按当前乙方、产品明细、税率、金额、人民币大写和合同条款生成真正的 `.docx` 文件，并自动打开。
- `cargo check --locked`、合同 Rust 测试、`pnpm build` 和正式 Tauri Release 构建通过；根目录 EXE 已覆盖并启动，SHA-256 为 `3F46A812E7C2E7F1C8C62A71F38D40B6D3E996C5A0EEFC2287865960377DFAC7`。

### 2026-09-08：系列广告归因

- 在“营销与洞察”新增“系列广告归因”，按产品系列和日期区间汇总活动 × SKU 的广告花费、API 归因销售额、API ROAS及 Seller 总销售额。
- API 商品报告没有“点击 SKU → 成交 SKU”矩阵，因此 Own ROAS 仅展示 API 口径参考值，Assisted ROAS 与 Cross-size Halo 明确标记为接口未提供，不做虚构分摊。
- Series Marginal ROAS 使用等长前周期作为基线，公式为 `(本期系列销售额 - 基线系列销售额) / (本期广告花费 - 基线广告花费)`，页面同步提示价格、库存、促销等混杂因素及实验中心的更高可信口径。
- `cargo check --locked`、`pnpm build` 和正式 Tauri Release 构建通过；根目录 EXE 已覆盖并启动，SHA-256 为 `FE957BF9FDFDBBE4FF53C05EB275B16E2706F8AF2B02B89267AB8936D6532F16`。

### 2026-09-08：Ozon 推广分析 Excel 直接归因导入

- 验证 Ozon 推广分析工作簿：`Statistics` 提供入口 SKU 广告花费与自身促销销售额，`Union` 提供入口 SKU 到其它成交 SKU 的跨尺寸销售额与件数。
- “系列广告归因”新增 Excel 路径导入，校验两个工作表及关键列，自动读取报告时期；按时期、SKU、活动 ID 去重更新。
- Direct 指标：`Own ROAS = Statistics 自身促销销售额 / 花费`；`Assisted ROAS = (自身销售额 + Union 跨尺寸销售额) / 花费`；`Halo Rate = Union 跨尺寸销售额 / (自身 + 跨尺寸销售额)`。
- `cargo check --locked`、`pnpm build` 和正式 Tauri Release 构建通过；根目录 EXE 已覆盖并启动，SHA-256 为 `6CC36C506AB5482612E68F80D40C5774D944CE18FB9B4D24C32A4F55D78CEE86`。

### 2026-09-08：变体引流网络 MVP

- “系列广告归因”扩展为变体引流网络：按 SKU 展示角色、贡献分、自身投放弹性、系列弹性、内耗风险和建议动作，并新增跨尺寸成交网络与价格阶梯。
- 补充本期/前期销量、曝光、点击、广告订单、价格、库存与日级数据质量；角色分类在点击或系列销量不足时保持“数据不足”，避免低样本直接给出扩量建议。
- Excel Direct Attribution 使用 `Statistics` 计算自身广告销售额，使用 `Union` 汇总入口 SKU 到最终成交 SKU 的跨尺寸销售额与件数；页面展示真实流向。
- 验证：`cargo check --locked`、完整 `cargo test --locked`（79 通过、4 忽略）和 `pnpm build` 均通过；使用官方 `desktop-next/scripts/build-tauri-release.cmd` 构建，Release 已覆盖根目录并启动。两处 EXE SHA-256 均为 `C33823F7A5E1D5433FB78E03E90275B8508DB256876ECD7BFA0216817CBEC106`。

### 2026-09-08：Variant Traffic Network V2

- Direct Attribution 增加 Outbound Cross Revenue、Inbound Assisted Revenue、Inbound Assist Share、Outbound Halo 与 Net Flow；无 Union 数据时维持 Experimental Inference，不展示精确跨 SKU 路径。
- 角色模型升级为引流款、主成交款、升级承接款、利润款、双向枢纽、内耗风险、低效款和数据不足，并加入 Own Ad Dependency、Traffic-Sales Gap、Own/Series Elasticity、Cannibalization、Confidence 与小样本 Do Not Rank。
- 新增 Budget Opportunity Score、Next Best Action、Series Health Score、增长阶段、边际新增销量和自动预算迁移建议；低置信样本不能进入 Priority Scale。
- 页面支持把单 SKU 动作或 From/To 预算迁移方案带入广告优化实验中心，预填实验类型、SKU、动作、观察天数、原因、成功条件和回退条件。
- 新增 6 项 V2 边界测试；完整回归为 85 项通过、4 项按设计忽略。`cargo check --locked`、`cargo test --locked`、`pnpm build` 及官方 Release 构建通过。根目录 EXE 已覆盖并启动，Release 与根目录 SHA-256 均为 `38E5F62593DF654F4D6EBBBF928E8EB2CF83254DAD89653C3C8FDABEF309ED6C`。

### 2026-09-08：GitHub A/B 数据库同步标准

- 新增 `scripts/cloud-data-sync.ps1`，支持 Configure、Push、Pull、Status；设备身份保存在仓库外的 `%LOCALAPPDATA%\OzonERP\cloud-device.json`，A/B 设备只能访问各自槽位。
- 上传前要求关闭桌面程序，将 shops、WB 和 Mercado Libre SQLite 数据及店铺登记打包；使用 PBKDF2-SHA256、AES-256-CBC 和 HMAC-SHA256 加密，仓库只保存 `.ozondb` 密文及 SHA-256 manifest。
- Pull 在解密恢复前验证 SHA-256 与 HMAC，并将当前 `data-next` 备份到本机 `%LOCALAPPDATA%\OzonERP\backups`。新增 `scripts/update-workstation.ps1`，以 fast-forward 方式更新代码后仅拉取本机绑定数据库。
- 当前电脑 `DESKTOP-FRGV4RQ` 已绑定数据库 A，本机 A 加密快照已生成并提交；GitHub HTTPS 连续三次连接失败，因此提交仍在本地等待网络恢复后推送。

## 2026-09-09 — WBerp Module 01 店铺与 API 中心

- 新增独立 `wb-v2/shop_api_center.db`，旧 `wb/wb_analytics.db` 保持不变，支持安全回滚。
- 新增 WB Organization、Shop、Credential、Capability、Health、SyncJob、SyncJobRun、SyncError、Audit 表及店铺隔离索引。
- Token 使用 Windows DPAPI 加密，前端仅接收掩码；轮换时保留旧凭据为 disabled，审计不保存明文。
- 新增 Content、Marketplace、Promotion 真实能力探测；尚未建立安全探测契约的业务域显示 unknown。
- 新增 WB 工作区“店铺与 API 中心”页面，包括空状态、添加店铺、能力健康、凭据轮换、同步任务去重、取消/重试和审计记录。
- 验证：`cargo check --locked` 通过；`cargo test --locked wb_shop_center` 2/2 通过；`pnpm build` 通过。
- 发布：使用 `desktop-next/scripts/build-tauri-release.cmd` 构建嵌入式正式前端；Release EXE 构建成功。
- 覆盖与启动：根目录 EXE 已覆盖，Release 与根目录文件 SHA-256 均为 `24F8841700D476D070BB502BDE79AA7E452BCC917DF0FFB36429A927AD0ADB4E`；进程已启动且 Windows 报告 Responding。
- 已知限制：当前同步中心完成持久化排队、去重、取消和重试控制面；各资源 worker 将由对应业务模块接入，因此新建任务保持 pending，不伪造同步成功。
# 2026-09-09 Module 02 Product Master 完整交付

- 对照 `02_PRODUCT_MASTER.md` 补齐 SPU/SKU、Listing、条码、RAW、数据质量、冲突、映射历史、CSV/XLSX 导入预览提交、批量操作、详情页、媒体/属性维护、全量/增量同步及回收站状态。
- 增加本地事务迁移 `pm_metadata`、`pm_imports`、`pm_external_references`，Listing 增加状态、缺失字段、创建/更新时间；不清空旧数据。
- MarketplaceSkuResolver 增加店铺隔离、nmID/chrtID 别名兼容、尺寸歧义阻断、重复标识双向冲突及未解析引用重算。
- 增加同步取消、30 分钟上限、429/5xx 重试、RAW 保留、应用级 worker 互斥，避免重复启动进程互相标记同步失败。
- 验证：38 项 Product Master 测试通过，2 项 Shop Center 测试通过；`cargo check --locked`、`pnpm build`、`cargo clippy --locked --lib` 通过。前端 Prettier 检查通过。Clippy 剩余警告来自旧模块的既有代码。
- 正式构建：使用 `desktop-next/scripts/build-tauri-release.cmd`。Release EXE 已复制到根目录 `ozon-analytics-next.exe`。
- Release/root SHA-256：`B198F9DE7F31DFD8B22EA1C7F4EC44E9F4B67F51ABA376FB09D1CA627333EEC1`，两者一致。
- 可见验收：启动根目录 EXE，窗口标题 Ozon ERP，导航显示“商品资料中心”；页面显示同步状态 success、处理 37、成功 37、失败 0、未匹配 37。由于当前数据库没有内部 SKU，未匹配数量符合预期。
- 已知边界：本模块未实现 WB 商品发布写回、后续价格/库存/订单/广告/财务业务，权限仍是本地单用户角色模型，不等同于远程多用户认证。
- 最后一次正式版启动后的可见验收被用户按 Esc 中止；程序已完成构建和复制，但该最新构建未重复执行页面操作验收。

## 2026-09-10：补货装箱单与箱唛生成模块

- 在 Ozon「库存与供应链」导航新增「补货装箱」页面，可从当前店铺库存选择多个产品，也支持手工填写商品。
- 页面支持批次号、标题、平台、店铺、出货日期、注意事项，以及每个产品的条码、箱数、单箱数量、重量、尺寸、带电属性和备注。
- 新增本地生成器：按每箱一行生成标准 XLSX 发货装箱单，体积列使用长×宽×高÷1,000,000 公式；按每箱一页生成 7×5 英寸横向 PDF 箱唛，并自动打开导出目录。
- 验证：`pnpm build` 成功；`cargo check --locked` 成功；Rust 全量测试 127 通过、4 个需外部环境的测试忽略；新增 XLSX ZIP 结构和多页 PDF 自动化测试通过。
- 发布：使用 `desktop-next/scripts/build-tauri-release.cmd` 成功构建，Release 产物覆盖根目录 `ozon-analytics-next.exe`。当前产物为 30,260,736 字节，SHA-256 为 `0B7A65ED3A2AA1A895C2B48E88C76E7C57B5A7EDC620E4DD0FB002227B9368A6`。
- 启动验收：根目录程序成功启动并保持响应，主窗口句柄已创建；进程未连接 `localhost:1420`，确认使用内嵌正式前端。当前自动化环境未暴露原生窗口截图接口，因此页面的像素级人工验收留待实际操作时复核。
- Excel 兼容性修复：纠正 worksheet XML 中 `autoFilter` 与 `mergeCells` 的元素顺序，并补齐默认样式和工作表属性。修复前文件可被宽容解析器读取，但 Microsoft Excel 会触发修复；修复后通过严格告警模式重新打开，保留 12 列、数据行和体积公式。
- 草稿缓存：新增 `packing_drafts` 本地表，页面修改后延迟自动保存，并支持草稿命名、立即保存、载入、新建和删除。生成文件前会再次保存当前草稿。
- 飞书归档：连接设置新增“发货装箱单文件夹链接或 Token”，生成后可把 XLSX 和 PDF 通过飞书云盘文件上传接口归档至目标文件夹；支持直接粘贴文件夹链接并自动提取 Token。实际上传仍取决于飞书应用的云盘权限及目标文件夹协作者权限。
- 回归：`pnpm build`、`cargo check --locked` 和 Rust 全量测试通过（128 通过、4 个外部环境测试忽略）；文件夹 Token 解析、XLSX/PDF 生成测试通过。
- 上传按钮反馈修复：最近生成文件路径写入前端持久缓存，重启或返回页面后仍可上传；无文件时点击会明确提示先生成，上传开始、成功和失败均显示状态。飞书文件夹和凭证允许从其他已配置店铺读取，解决切换店铺后配置不可见的问题。
- 飞书 HTTP 400 诊断修复：multipart 的二进制文件头改为纯 ASCII 文件名，真实中文文件名继续通过 `file_name` 字段提交，避免网关因非 ASCII `filename` 返回通用 400；对于非 2xx 响应，保留并展示飞书 JSON 错误码、消息及请求 ID，便于准确区分参数和权限问题。

## 2026-09-10 — Wildberries 价格与活动中心

- 新增 `price_center.rs`，复用 WB 店铺凭据、商品映射、同步任务和审计系统；建立 append-only 价格快照、价格规则、改价任务/明细、RAW 响应与促销日历结构。
- 新增 WB 工作区“价格与活动中心”页面：价格总览、SKU 价格、强制 Preview 的批量改价、安全价规则、活动、历史和任务。
- 金额写入使用十进制字符串解析为分，禁止浮点金额进入领域校验；UNMAPPED/CONFLICT 被阻止，缺成本返回 `insufficient_data`，平台写入成功仅标记 `pending_verify`。
- 仓库审计见 `docs/wb-price-promotion-audit.md`。
- 验证：`cargo check --locked` 通过；Rust tests 130 passed / 4 ignored；`pnpm build` 通过。正式 Release 构建、根目录覆盖、哈希与可见验收记录见本节后续更新。
- 正式交付：最终一次 `desktop-next/scripts/build-tauri-release.cmd` 成功；Release EXE 已覆盖根目录，二者 SHA-256 均为 `F64E1ABC4612B6C0F952A76E07CA6A72D1D2C588706D629FFE592ECF68D84EC5`，大小 `30,319,104` bytes；根目录程序启动后进程正常响应。当前会话没有可用的原生窗口捕获面，未完成页面截图级可见验收。

## 2026-09-10 — 采购单添加模块

- 新增独立于采购合同的采购单中心，入口位于“经营管理 → 采购单添加”。
- 采购单支持新建、草稿保存、历史载入修改、归档删除、打印/PDF；明细覆盖品名、SKU、图片 URL、单价、包装规格、单品重量、装箱率、外箱重量/规格、箱数、数量、单位和备注。
- 页面自动汇总箱数、采购数量、采购总额、外箱总重量和总体积，并保留采购单号、经办人、采购日期、预计出货日期、工厂地址和审批人。
- SQLite 新增 `purchase_orders` 和 `purchase_order_items`；采购单号在未归档数据中唯一，保存使用事务，数值采用最多四位小数的字符串校验，避免表单浮点噪声。
- 验证：`cargo check --locked`、采购单专项测试和 `pnpm build` 均通过；全量 Rust 测试 132 passed / 4 ignored。
- 正式交付：`desktop-next/scripts/build-tauri-release.cmd` 成功；Release EXE 已覆盖根目录，SHA-256 为 `9FD6144053B2407094148322F27D67902566966A585A19C20070DB76370DBEF7`，大小 `30,387,712` bytes；根目录进程启动并正常响应。未执行真实采购单写入，以免在用户正式数据库中制造测试记录。

### Excel 导出补充

- 采购单页面增加“导出 Excel”，输出真正的 `.xlsx` 文件并自动打开。
- 工作簿包含 23 列采购、包装和出货字段；总价、密度、总重、体积及合计均为 Excel 公式，数字保持原生数值类型。
- 设置中文字体、合并标题、重点输入列、冻结前三行、自动筛选及 A4 横向打印布局。
- 增加 XLSX ZIP/XML 完整性和关键公式测试；最终测试、构建及 EXE 哈希见后续交付记录。
- 验证结果：`cargo check --locked` 与 `pnpm build` 通过；全量 Rust 测试 133 passed / 4 ignored；采购单 3 项专项测试通过。
- 正式 Release 已通过规定脚本构建并覆盖根目录 EXE；产物与根目录 SHA-256 均为 `FF9C7195166A7CABA827EB5EFECA23F2C54482EFCD150A34EF966F1117292268`，大小 `30,456,320` bytes；启动后进程正常响应。
- Excel 空白/修复问题：根据 Excel 恢复日志确认 `/xl/worksheets/sheet1.xml` 被整体替换；根因是生成器把 `mergeCells` 写在 `autoFilter` 前，违反 SpreadsheetML 工作表子元素顺序。现已调整为 `sheetData → autoFilter → mergeCells → pageMargins → pageSetup`，并增加顺序回归断言。
- 修复验证：`cargo check --locked`、`pnpm build` 通过；Rust 全量测试 133 passed / 4 ignored。正式脚本重新构建并覆盖根目录 EXE，Release/root SHA-256 均为 `9F52DD639DEDE4C0C419C6DBC22958DA70DEE75861A407BEBB4C59F0FDAF166E`，大小 `30,456,320` bytes；根目录进程已重新启动。当前非交互登录会话无法创建 Excel COM 实例，因此真实 Excel 打开验收需由用户重新导出后完成。
- 打印/PDF 空白修复：采购合同样式中的全局 `body * { visibility: hidden }` 会误伤采购单打印，现已限定为合同页面内部；采购单增加独立的打印根布局重置、隐藏非打印控件、A4 横向页面、表格固定布局及分页保护。`pnpm build`、`cargo check --locked`、Rust 全量测试（133 passed / 4 ignored）通过；正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `8407E00FA0329AF56D1EFAA738E8852ED5776CC8F9C018502782828ECCAA9745`，大小 `30,456,320` bytes，根目录程序已启动且响应正常。
- Seller Finance HTTP 错误诊断：Seller API 非 2xx 响应现读取并展示 Ozon 返回正文（压缩空白并限制 800 字符），不再丢失 400 的平台错误码与消息；Finance 逐笔交易与现金流错误补充请求日期区间、页码以及“本地缓存未清除”说明。新增错误正文与空正文测试；`cargo check --locked`、`pnpm build` 通过，Rust 全量测试 135 passed / 4 ignored。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `A269AC576C0722F8CC4D29E4A2BC2C59A4F0751145F9A78992AFDFA87AFED2E5`，大小 `30,461,952` bytes；根目录程序已启动且响应正常。
- Seller Finance 时间格式修复：根据平台返回 `code: 9 / timezone method cannot be used`，将逐笔交易与现金流请求时间从无毫秒的 `T00:00:00Z`/`T23:59:59Z` 统一为接口示例使用的 RFC3339 毫秒 UTC 格式 `T00:00:00.000Z`/`T23:59:59.999Z`。新增时间序列化回归测试；`cargo check --locked`、`pnpm build` 通过，Rust 全量测试 136 passed / 4 ignored。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `63CA02DFADC78A3D7E5CF32F91C962AC6FB5EC87B7C45EEBEE50031C7F303D19`，大小 `30,461,952` bytes；根目录程序已启动且响应正常。
- Seller Finance 废弃接口迁移：Ozon 已停用 `/v3/finance/transaction/list` 并返回 `obsolete method cannot be used`，财务明细同步迁移至 `/v1/finance/accrual/by-day`，按自然日请求并使用 `last_id` 游标分页；同时读取 `/v1/finance/accrual/types`，新增兼容转换层，将应计销售额、销售佣金、配送费用、SKU、发货单号和总金额映射到既有报表字段，避免破坏利润及商品分析。新增新结构转换测试；`cargo check --locked`、`pnpm build` 通过，Rust 全量测试 137 passed / 4 ignored。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `D5E277D4F49CFD7198FD92A549971848FFCE4DC49AED68D8033A28107C943E20`，大小 `30,447,104` bytes；根目录程序已启动且响应正常。尚未使用用户店铺凭证执行真实同步，需由用户在界面重新同步完成最终数据验收。
- Finance 广告应计对账修复：按用户后台账单逐项复核后，确认 `StarsMembership` 属于会员服务而非“推广和广告”，并补充新应计接口服务名 `PayPerClick` 的广告分类；报表缓存指纹升级，历史月份无需清库即可重算。现有数据库回放结果：2026-08 广告应计由 `-1,500,059.92` 修正为 `-1,320,832.46` RUB，与后台取整值 `-1,320,832` 对齐；2026-09 同步快照修正为 `-398,436.73` RUB，与稍后后台截图 `-398,724` 的 `287.27` RUB 差额对应当日新增应计。验证：`cargo check --locked`、`pnpm build` 通过，Rust 全量测试 137 passed / 4 ignored。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `3F581E66B9955F2300A87A457AA8F60EDD3066ECE7049D35213CD0A29C80E095`，大小 `30,447,104` bytes；根目录程序已启动且响应正常。当前会话未执行原生窗口截图级验收。
- 广告实验阶段流转修复：`next_stage` 改为幂等操作，同一父阶段/目标阶段只保留一个活动子实验；创建下一阶段后父阶段自动标记 `completed`，默认列表隐藏已完成阶段，仍可通过“已完成”筛选查看。初始化兼容整理会将旧版产生的重复子阶段中较早记录归档，保留最新记录为活动阶段，不删除历史数据；本次已对当前默认本土店的既有 `wzw` 与 `WZW001-Desert Digital-10` 重复阶段执行整理。新增流转幂等回归测试；`cargo check --locked`、`pnpm build` 通过，Rust 全量测试 138 passed / 4 ignored。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `EC16BEE45EED00844CC6B893E33BB9690F233C871094568837F967A745CEBDEC`，大小 `30,448,128` bytes；根目录程序已启动且响应正常。当前会话未执行原生窗口截图级验收。

## 2026-09-14 — 广告实验下一阶段门槛调整

- “进入下一阶段”的资格改为仅检查三项业务标准：观察完整日数量达到实验设定值、观察期整体 TACOS 不高于当前阶段目标、观察期日均销量不低于当前阶段目标。
- 评分、置信度、库存覆盖、逐日连续达标、诊断否决和平台执行确认继续展示为风险信息，但不再锁定下一阶段按钮；下一阶段仍只创建待核对草稿，不自动修改 Ozon。
- 现有 `wzw` 实验按已保存评估数据满足 Day 3/3、日均销量 57.33 ≥ 20、TACOS 4.50% ≤ 10%，点击“刷新并评估”后应允许进入下一阶段。未直接改写该实验状态，以保留用户业务记录。
- 验证：广告实验专项测试 23 passed；`cargo check --locked`、`pnpm build` 通过；Rust 全量测试 137 passed / 4 ignored。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `B7B9590F31784E54A0569EC9B49498F9AB02C3DF119F60B2D29F05880FC38DD1`，大小 `30,529,024` bytes；根目录程序已启动且响应正常。当前会话未执行原生窗口截图级验收。

## 2026-09-14 — 跨境店铺利润周报发送到飞书群

- 在“报表与利润 → 跨境店铺利润”的日期工具栏新增“发送周报到飞书群”；使用页面当前店铺和日期范围，发送前由后端调用同一跨境利润核算函数重新计算，避免发送旧缓存或本土店铺口径。
- 飞书互动卡片包含店铺、统计期间、销售额、销量、预估利润、Performance/Stars 广告拆分、预估平台费用、采购及头程、Finance 已结算净额、FBP/RFBS/WHD 履约订单及人民币兑卢布汇率；成本缺失时明确显示缺失 SKU 数，不伪造利润。
- 发送复用当前跨境店铺的飞书 App ID、App Secret 与群 Chat ID，并校验当前店铺类型；未配置时返回可操作提示。新增卡片内容回归测试，不在自动化测试中向真实群发送消息。
- 验证：`cargo check --locked`、`pnpm build` 通过；Rust 全量测试 139 passed / 4 ignored，新增跨境飞书卡片测试通过。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `FC8FF5DAF5862764ED58079BB6945330B336F64BF2CEA0A83390F4A776C7231A`，大小 `30,561,792` bytes。
- 可见验收：根目录正式程序成功启动，窗口响应正常且加载内嵌前端；跨境利润页面已显示发送按钮及真实核算数据。首次验收发现工具栏 CSS 将按钮渲染成白底白字，已修正为深色可见按钮并重新构建发布。未代替用户向真实飞书群发送消息；当前跨境店铺还提示旧凭证无法由 Windows DPAPI 解密，需在“连接设置”重新保存该店铺凭证后才能完成真实发送。
- 库存发送补充：跨境利润周报新增当前店铺库存快照，汇总 SKU 数、可售、在途、待供货、国内生产/仓库及建议补货量，并逐项列出最多 20 个缺货、7 天内断货或库存偏低 SKU（货号、可售、在途、待供货、日均销量、健康状态、建议补货）。明细上限用于避免飞书互动卡片超长被拒绝。
- 库存补充验证：`cargo check --locked`、`pnpm build` 通过；Rust 全量测试 139 passed / 4 ignored，卡片测试覆盖库存汇总与低库存明细。正式脚本重新构建并覆盖根目录 EXE，Release/root SHA-256 均为 `420CF6C43CE6D20FC1BFF923291C10ACE1895E593D41F7A66A96A5C0948742DD`，大小 `30,552,576` bytes；根目录程序已重新启动并创建 `Ozon ERP` 窗口。未向真实群发送验收消息。

### 库存管理独立发送修正

- 按用户确认后的业务边界，将库存内容从跨境利润周报中移除；利润按钮恢复为只发送利润数据。
- 在“库存与供应链 → 库存管理”顶部新增独立“发送库存与补货到飞书群”按钮，只读取库存管理口径，并沿用页面当前目标库存天数、采购运输天数和安全库存天数重新计算补货建议。
- 飞书库存卡片首屏提供 SKU、可售、Ozon 在途、已申请、国内生产、国内仓、海外在途、海外到仓、建议补货及风险 SKU 汇总；每个 SKU 以分隔符表格行展示货号/SKU、预留、各供应链阶段、日均销量、覆盖天数、建议/计划及健康状态。全部 SKU 每 20 项自动分页发送，不截断为风险商品前 20 项。
- 验证：`cargo check --locked`、`pnpm build` 通过；Rust 全量测试 140 passed / 4 ignored，新增库存与补货字段及独立卡片回归测试通过。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `4F5EC2AD0D0B169963F5CBF0AB8A355C524B0CC7C913BDD99265EA11AA198C62`，大小 `30,454,784` bytes；根目录正式程序已启动并保持响应。因用户正在操作窗口，未继续自动导航或向真实飞书群发送验收消息。

### 库存飞书发送范围自选

- 库存明细增加逐项复选框与当前页全选，可按当前风险/搜索筛选批量选择或清空选择；发送按钮实时显示已选 SKU 数，未选择商品时禁止发送。
- 库存页读取已有产品系列，用户选择系列后可一次加入该系列中与当前库存匹配的全部 SKU；没有匹配时显示明确提示，不把不存在的 SKU 计入发送数量。
- 前端将已选 SKU 列表提交给后端，后端再次按精确 SKU 白名单过滤库存计算结果，因此飞书卡片的汇总、库存明细与补货建议都只包含用户选中的商品，避免仅靠界面过滤造成整店误发。
- 验证：`cargo check --locked`、`pnpm build` 通过；Rust 全量测试 140 passed / 4 ignored。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `83BBEA1B7A9B24B6F6B191310C1B5A9D9524EDE5AE9B9ED94D0578613205A359`，大小 `30,463,488` bytes。
- 启动验收：根目录正式程序已成功启动并创建唯一 `Ozon ERP` 窗口；准备继续可见页面检查时检测到用户正在操作该窗口，为避免干扰未接管界面，也未向真实飞书群发送测试消息。

## 2026-09-14 — 采购单提交飞书审核

- “采购单添加”页面新增“提交审核到飞书群”按钮；普通“保存草稿”保持本地操作，不会向群内发送消息。提交审核会先校验并保存当前最新表单，再调用当前店铺的飞书应用与群 Chat ID。
- 飞书互动卡片标记为“待审核”，包含采购单号、采购/预计出货日期、经办人、审批人、工厂地址、商品项数、数量、箱数、总金额，以及每项商品的名称、SKU、单价、数量、箱数、装箱率、小计和备注；超过 15 项自动分页。
- 发送成功后采购单状态更新为 `submitted`，历史列表显示“已提交飞书”；已提交采购单再次修改保存后恢复为草稿，要求重新提交，避免领导看到的版本与软件当前版本不一致。发送失败时本地草稿保留并给出重新配置后再提交的提示。
- 当前实现用于群内查看审核；飞书中的通过/驳回结果尚未自动回写软件，该能力需要可被飞书访问的事件回调服务。
- 验证：`cargo check --locked`、`pnpm build` 通过；Rust 全量测试 141 passed / 4 ignored，新增采购单飞书卡片合计与商品明细测试通过。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `C284C44723C95FC3AEC85DF7FFF7182859A44BD13BEB8DB20FA7F32C94FEFD17`，大小 `30,625,280` bytes。
- 可见验收：根目录正式程序已启动，采购单页面显示“提交审核到飞书群”，历史采购单显示“已提交飞书”，页面反馈“采购单已提交并发送到飞书群，共 1 张卡片”。

## 2026-09-15 — 广告数据产品系列面板视觉优化

- 将“产品系列 · 每日广告与销量”从扁平表单重构为三个连续步骤：建立产品系列、选择统计周期、选择系列产品；每个步骤使用独立卡片、序号、说明和状态摘要，降低控件拥挤感。
- 已保存系列改为带产品数量徽标的可选标签，当前系列提供高亮状态；统计周期统一日期控件尺寸并增加日期范围摘要。
- 商品选择区改为响应式卡片网格，支持悬停与选中高亮，搜索框、匹配数量、已选数量、全选及清空形成独立工具栏；已选商品以可移除标签集中展示。
- 生成预览、同步广告和导出 JSON 移入固定视觉层级的底部操作区；保持原有系列保存、筛选、选择、同步、导出及广告实验逻辑不变。
- 验证：`pnpm build`、`cargo check --locked` 通过；Rust 全量测试 141 passed / 4 ignored。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `2EDE3FEC26DACB19F3C787701FAE7A0F5FC3D6E7C8B15AA9011D322B8085A390`，大小 `30,629,376` bytes。
- 可见验收：根目录正式程序成功启动；广告运营页面实际显示三段式卡片、系列数量徽标、日期范围、商品卡片网格及蓝色选中态，数据和既有选择均正常加载。

## 2026-09-15 — WB 本土财务扣费与物流占比

- WB 报告中心接入当前 Finance v1 销售结算明细接口，按结算日期缓存实际销售额、商品应付、佣金、物流、仓储、付费入库、支付手续费、罚款、扣款和其他调整；旧 v5 接口已停用，不再新增依赖。
- 报告页新增本土店明确扣费表，以结算销售额为统一分母显示每项费用金额与占比，并突出物流费用占销售额比例；Finance 无权限或请求失败时保留旧缓存，不使用订单预估覆盖结算数据。
- 后段物流说明区记录 2026-08-11 官方口径：1 升内分档基础费、超过 1 升的首升/续升公式、正向物流的仓库系数与本地化指数，以及反向物流不乘上述系数的区别。最终核算始终以 Finance logistics 字段为准。
- 单次返回达到 100000 行时拒绝覆盖缓存并提示缩短日期，避免分页限额造成不完整财务报表。
- 验证：`pnpm build`、`cargo check --locked` 通过；Rust 全量测试 143 passed / 4 ignored。正式脚本构建并覆盖根目录 EXE，Release/root SHA-256 均为 `34832A501A50D2D9BC6BB8E2E3C9AAAF443B1B234C7E0F1DE0757965AA6C0441`，大小 `30,761,472` bytes。未使用用户 Token 发起真实 Finance 同步，避免在未确认接口限频时占用生产请求额度。

### WB 本土/跨境口径隔离修正

- WB 设置新增互斥业务类型 `domestic` / `cross_border`，工作区标题、利润说明和财务模块按当前类型呈现；侧栏合并为唯一“店铺利润”入口，不再让同一店铺同时出现本土利润与跨境利润。
- 本土 Finance 实际扣费表仅在本土模式显示；跨境模式保留采购、头程与暂估利润口径。切换业务类型或提交新 Token 时，清除订单、广告、仓库、库存与财务等可重新同步缓存，防止上一店铺数据串入；人工维护的商品成本不会删除。
- API 配置包同步携带业务类型。验证：`pnpm build` 通过；Rust 全量测试 143 passed / 4 ignored。正式 Release/root SHA-256 均为 `282739FCAF1B85283FDFCF6189974CF3591AA1E04C06615970F7462127B9D4BA`，根目录 EXE 大小 `30,683,648` bytes。

### WB 同步失败原因持久显示

- WB 经营页顶部新增常驻同步诊断条，区分尚未同步、同步中、全部成功、部分成功和失败；保存最后尝试时间与完整诊断，重启或切换页面后仍可查看。
- HTTP 401/403/429 分别解释为 Token 无效、权限不足和接口限频，并附带截断后的 WB 平台响应正文；网络错误与解析错误保留具体原因。Finance 等非核心数据源失败标记为部分成功，不再用笼统的“同步完成”掩盖。
- WB GET/POST 成功响应兼容 HTTP 204 与空响应体，将其解释为“当前无数据”而非继续 JSON 解析；修复库存 Analytics 接口无数据时误报 `EOF while parsing a value`、继而错误保留旧库存缓存的问题。验证：`pnpm build` 通过；Rust 全量测试 143 passed / 4 ignored。正式 Release/root SHA-256 均为 `A98E6CC1954DCBFFCDA5393D33C0DFAACE09464D53B85AE58DE8CFE94499BA6F`，大小 `30,977,024` bytes。
- WB 订单同步改为双来源：Statistics `/api/v1/supplier/orders` 保留 FBO 与经营统计口径，Marketplace `/api/v3/orders` 按 30 天分片和 `next` 游标补充 FBS 装配订单；按 `rid` 优先去重，价格分值换算为卢布，并按莫斯科时区归日。同步诊断分别展示 Statistics 原始条数、日期内入库条数、FBS 实时条数及 Marketplace 权限错误，避免 Statistics 延迟或日期过滤后只显示无法解释的“订单 0”。验证：`pnpm build` 通过；Rust 全量测试 143 passed / 4 ignored。正式 Release/root SHA-256 均为 `B2CCA5AFC57845038984B4A77E443DB76CBFDF2FC99F2A4EC6356A89D8E562AA`，大小 `30,989,824` bytes。
- WB Finance v1 物流字段映射修正：实际金额读取 `deliveryService` / `delivery_service`，同时兼容旧版 `deliveryRub` / `delivery_rub`；明确排除仅代表次数的 `deliveryAmount` 与 `returnAmount`。新增真实 v1 结构回归测试（`deliveryService: "85.23"`），防止有物流扣费却显示 0。验证：`pnpm build` 通过；Rust 全量测试 144 passed / 4 ignored。正式 Release/root SHA-256 均为 `960549415D2896CF0062642118D926B43F03785C2CEF53AB306D582B130D4FF7`，大小 `30,989,824` bytes。
- WB Finance v1 其余费用字段复核：仓储改读 `paidStorage` / `paid_storage` 并兼容旧字段，入库验收改读 `paidAcceptance` / `paid_acceptance` 并兼容旧字段；“其他扣款”改为独立累加 `additionalPayment` 与 `rebillLogisticCost`，修复前者存在但为 0 时吞掉后者的问题。罚款继续按 `rrDate` 所属结算日过滤，不将范围外费用混入当前周期。验证：`pnpm build` 通过；Rust 全量测试 145 passed / 4 ignored。正式 Release/root SHA-256 均为 `5271D0A0154A2B5454C09F727856E78B3A8DEA263E8F92EEA3B0785AE42663F2`，大小 `30,990,848` bytes。
- 验证：`pnpm build` 通过；Rust 全量测试 143 passed / 4 ignored。正式 Release/root SHA-256 均为 `9896F7B7D735957B1E30F32737341745745FFDA3B26B1E4407D7596F64EF1F71`，根目录 EXE 大小 `30,964,736` bytes。

## 2026-09-15 产品库提升为独立一级模块

- 将产品库从 WB 工作区的“商品资料中心”子页移出，增加左侧始终可见的一级“产品库”入口。
- 新增 `product_library` 独立工作区，直接加载标准 SKU、图片/采购成本和多店铺铺货页面；WB 导航不再保留重复入口。
- 前端验证：`pnpm build` 通过。
- Rust 验证：`cargo check --locked` 通过；`cargo test --locked product_master::` 40 项全部通过。
- 正式构建：使用 `desktop-next/scripts/build-tauri-release.cmd` 成功生成嵌入式 Release EXE。
- 覆盖结果：根目录 `ozon-analytics-next.exe` 已替换，大小 30,761,472 字节，SHA-256 `B33BF7531BB5FEC26CF4124D1FAFDD46BBD1F78BAEF8D693FEA1038CEAC7CBAE`。

## 2026-09-16 WB 完整月报 Excel 导出

- WB 报告中心新增按月导出完整经营月报：覆盖每个 nmId/SKU 的销量、销售额、平均售价、采购成本、广告费、Finance 平台及履约费用、总成本、利润率和利润贡献，并在顶部用 Excel 公式汇总月销量、月销售额、月广告、月采购成本、月费用、月总成本与月利润。
- 缺采购成本的 SKU 明确标黄并从利润合计中排除；Finance 明细缺少 nmId 时汇总到“未归属到 SKU 的 Finance 结算费用”行，避免费用静默丢失。工作簿包含成本完整性、逐行利润公式校验及打开时强制重算设置。
- 验证：Rust 全量测试 146 passed / 4 ignored；TypeScript 类型检查与 Vite 正式构建通过；公式/缺成本/筛选范围专项测试通过。
- 正式交付：使用唯一入口 `desktop-next/scripts/build-tauri-release.cmd` 生成内嵌正式前端的 Release，并覆盖根目录 `ozon-analytics-next.exe`。Release 与根目录 EXE 均为 31,066,624 字节，SHA-256 均为 `7EAB947AF228D2746A26621D682E80EE569187857E8548D1E42D604EF35E5C49`。
- 启动验收：根目录程序成功启动，窗口识别为 `Ozon ERP`，进程保持运行。页面级继续检查时检测到用户正在操作窗口，因此未抢占用户输入；程序保留开启状态供直接验收“报告中心 → 导出完整月报”。

## 2026-09-16 Ozon ERP 完整月报 Excel 导出

- Ozon ERP“报表与利润 → 月度盈亏”工具栏新增“导出完整月报”，按当前核算月份导出当前 Ozon 店铺，不读取 WB 数据。
- Excel 包含 SKU、货号、商品名、月销量、平均售价、销售额、SKU 广告、采购成本、头程、预估平台履约费、总成本、预估利润、利润率、利润贡献、成本完整性和逐行公式校验。顶部提供月销售、店铺广告、SKU 广告、广告分配差异、采购成本、头程、SKU 月总成本、SKU 预估利润以及 Finance 结算口径数据。
- 店铺广告与 SKU 广告分别保留并以公式显示分配差异；缺成本 SKU 标黄且不按零成本虚增利润。工作簿启用打开时自动重算、冻结表头、筛选和横向打印。
- 验证：`cargo check --locked`、TypeScript 类型检查、Vite 正式构建和 Excel 公式专项测试通过；Rust 全量测试 147 passed / 4 ignored。
- 正式交付：使用 `desktop-next/scripts/build-tauri-release.cmd` 构建并覆盖根目录 `ozon-analytics-next.exe`。Release 与根目录 EXE 均为 31,057,920 字节，SHA-256 均为 `E77605046B6829FA5EB19364606B38FC5C61D52001AF30538C06B47999427009`。根目录程序已成功启动，窗口识别为 `Ozon ERP`。

## 2026-09-16 跨境店铺利润 Excel 导出

- “报表与利润 → 跨境店铺利润”日期工具栏新增“导出跨境利润报表”，支持按当前选择的日、周、月份或自定义日期区间导出。
- Excel 使用跨境利润页面的 CNY 口径，包含每个 SKU 的销量、FBP/RFBS/WHD 履约订单、售价、销售额、采购成本、重量、跨境运费、平台及收单调整、Finance 结算额、佣金率、收单费率、总成本、利润率及利润贡献。
- Performance 广告与 Stars 会员费作为来源控制项保留；总广告按 SKU 销售额占比用 Excel 公式分摊，使 SKU 利润汇总与跨境利润总额对齐。缺采购成本、重量、运费或平台费率的 SKU 标黄且不按零成本虚增利润，并提供逐行公式校验。
- 验证：Rust 全量测试 148 passed / 4 ignored；TypeScript 类型检查、Vite 正式构建、广告分摊与利润对账公式专项测试通过。
- 正式交付：使用唯一正式入口构建并覆盖根目录启动器。Release 与根目录 `ozon-analytics-next.exe` 均为 31,165,440 字节，SHA-256 均为 `43C356AD3C1D94F33E0E49A4E5BE908A2A01907B57B37C53CBCEAA5C57E5AD73`。程序已成功启动并识别为 `Ozon ERP`。
## 2026-09-16 广告实验阶段计划与完整 JSON 历史

- 广告优化实验的每个阶段目标新增 `plannedBudgetRub`，用于记录该阶段计划周预算；旧实验缺少该字段时兼容为未设置。
- “进入下一阶段”成功后立即打开新阶段草稿的“修改内容”步骤，要求运营人员核对并记录逐 SKU 的预算、价格、广告状态和操作原因，保存后再启动观察。
- 阶段内补记操作新增预算、出价、状态、售价、素材、页面、促销等变更类型，前值、后值、SKU、原因与操作时间写入该阶段事件时间轴。
- 原“导出实验 JSON”升级为“导出全部阶段 JSON”：后端沿 `parent_id` 递归收集第一阶段至当前阶段的输入、锁定基准、配置、逐日指标、评估、事件与 AI 结论，并附带 schema 版本和导出时间。
- 回归验证：`pnpm build` 通过；`cargo check --locked` 通过；Rust 全量测试 148 通过、0 失败、4 ignored；阶段专项测试 24 通过。
- 正式发布：使用 `desktop-next/scripts/build-tauri-release.cmd` 构建，Release EXE 与根目录 `ozon-analytics-next.exe` 均为 31,149,568 bytes，SHA-256 均为 `97C4A6C91DB8FDB0D47F831D0094E74623ADD6F45D1067D679895A7F01A077C9`。
- 启动验收：根目录 EXE 已启动并由窗口枚举识别为 `Ozon ERP`；进一步页面截图验收时检测到用户正在操作该窗口，因此未抢占输入，保留程序运行。
## 2026-09-16 广告实验轮次与 SKU 边际扩量规则

- 广告阶段新增“滚动检查窗口”（默认 3 个完整自然日），正式观察期继续用于阶段晋级；二者职责分离。
- 每个 SKU 可独立设置 ACOS 上限、CPA 上限、CVR 下限、TACOS 上限、达标后的下一档预算及越线后的降档预算。
- 新增 `ad_experiment_rounds`：首次确认平台执行时建立 Round 1；阶段内补记预算、出价、状态、售价、素材、页面或促销变更时，自动结束当前 Round 并从下一个完整自然日建立新 Round。
- 启动实验现在只锁定基准，不再提前开始观察；必须点击“确认已执行并开始观察”，从次日计入完整自然日。
- 3 日检查严格只读取当前 Round 的数据，输出每个 SKU 的预算利用率、预算是否受限及 `INCREASE / HOLD / REDUCE / INSUFFICIENT_DATA` 建议，避免不同预算档位混算。
- 预算利用率口径：当前 Round 最近 N 个完整日平均广告费 × 7 ÷ 当前计划周预算；只有规则达标且利用率不低于 90% 才建议继续扩量。
- 完整阶段 JSON 自动包含各阶段的 `rounds`、每轮配置、检查结果、SKU 规则、近期指标和操作时间线。
- 验证与发布：`pnpm build`、`cargo check --locked`、Rust 全量测试均通过（151 passed / 0 failed / 4 ignored；广告实验专项 27 passed）。使用正式入口 `desktop-next/scripts/build-tauri-release.cmd` 构建并覆盖根目录 EXE。
- Release 与根目录 `ozon-analytics-next.exe` 均为 31,366,144 bytes，SHA-256 均为 `8D22922C298C721CD6D78ECE144BE64FF74FC59D822063EB6F9E41AA32F8A095`；根目录程序已启动，窗口识别为 `Ozon ERP`。
## 2026-09-16 实验矩阵预算与补记操作同步修复

- 修复“补记预算调整只写入时间轴、SKU 实验矩阵仍显示旧预算”的数据分叉问题。
- 预算补记现在以事务方式同时更新：操作事件、`ad_experiment_skus` 当前配置、动作方向（增加/减少/保持）、阶段预算合计（预算完整时）和新 Round 配置快照。
- 价格与广告状态补记同样同步更新矩阵配置，确保矩阵、滚动判断与完整 JSON 均读取同一份最新阶段配置。
- 新增历史修复：应用加载实验数据库时按时间顺序回放已有结构化 `manual_change` 事件，自动修复此前已录入但尚未反映到矩阵的预算、价格和状态。
- 验证：广告实验专项 28 项通过；Rust 全量测试 152 passed / 0 failed / 4 ignored；`cargo check --locked`、`pnpm build`、`git diff --check` 均通过。
- 正式发布：使用 `desktop-next/scripts/build-tauri-release.cmd` 构建；Release 与根目录 EXE 均为 31,244,800 bytes，SHA-256 均为 `FDEA2F64142A059C862DB04BC86838985851AB05D8CBAD70DA52F1950ECD63BA`。根目录新版已启动，窗口识别为 `Ozon ERP`。

## 2026-09-16 采购单自动数量与导出命名

- 采购单“数量”改为只读自动结果，统一按“装箱率 × 箱数”即时计算；页面合计、总价、保存草稿、飞书审核卡片及导出均使用同一口径。
- 后端保存时重新计算数量并覆盖旧值，避免旧草稿或客户端残留数量造成数据分叉；装箱率或箱数为空、为零时给出明确校验错误。
- Excel 数量列写入逐行公式 `装箱率单元格 × 箱数单元格`，总价与合计继续引用公式结果，打开 Excel 后可直接核验。
- 使用现有采购单 `title` 作为“产品名称（用于导出文件名）”，界面新增明确输入框和文件名预览。Excel 与打印/PDF 使用 `采购单-采购单编号-产品名称` 命名，非法文件名字符自动替换。
- 验证：采购单专项测试 5 项通过；Rust 全量测试 153 passed / 0 failed / 4 ignored；`cargo check --locked`、`pnpm build`、`git diff --check` 均通过。
- 正式发布：使用 `desktop-next/scripts/build-tauri-release.cmd` 构建；Release 与根目录 `ozon-analytics-next.exe` 均为 31,362,560 bytes，SHA-256 均为 `BC6312CE690B44C2858A8C80DD259706BEA7E64AF6CEF041288CD96BFF42C0C0`。根目录新版已启动且进程响应正常；窗口句柄存在，但 Windows 枚举未返回标题文本，因此未完成页面截图级自动验收。

## 2026-09-17 Ozon 全店启动与定时自动同步

- 数据同步页新增“全店自动同步”设置，可分别启用软件启动后同步、周期同步，并选择 30 分钟至 24 小时的间隔及 7–90 天回溯范围。
- 调度器在 Rust 后台运行，不依赖当前页面是否打开；启动同步默认启用，周期同步默认关闭且默认间隔为 60 分钟。
- 每次任务从 `shops.json` 读取全部 Ozon 店铺，逐店复用 Seller、Performance、Finance、FBS/FBO、取消与退货同步链路；每个店铺仍以独立 `AppState` 写入自己的数据库，不切换界面当前店铺、不混合数据。
- 使用全局运行锁避免启动、定时和手工“立即同步全部店铺”重复并发；异常退出遗留的 `running` 状态在达到恢复阈值后允许重新调度。
- 配置、最近开始/完成时间、总体状态、总体消息及逐店成功/失败原因持久化到全局 `auto-sync.json`，界面每 3 秒刷新，方便识别凭证或单一 API 失败。
- 验证：`cargo check --locked`、`pnpm build` 通过；Rust 全量测试 156 passed / 0 failed / 4 ignored，其中新增启动默认值、周期到期与异常退出恢复专项测试。
- 正式发布：使用唯一正式入口 `desktop-next/scripts/build-tauri-release.cmd` 构建并覆盖根目录启动器；Release 与根目录 `ozon-analytics-next.exe` 均为 31,457,280 bytes，SHA-256 均为 `F144EC50B4077121E703ADFE0F27F2CD262697249EC0466CCA273F037475AAEE`。根目录新版已启动且进程响应正常。

## 2026-09-17 物流询价配货表

- “库存与供应链”新增“物流询价配货表”，用于维护询价编号、线路、目的地、联系人及逐产品包装/装箱参数；草稿修改后 500ms 自动缓存在本机，也支持手动保存。
- 明细包含产品图片、产品名称、SKU、包装长宽高、单件重量、装箱率、箱规长宽高、单箱重、箱数与备注；页面即时计算总数量、总重、总体积及密度，并在页首显示整票汇总。
- Excel 导出使用公式保留计算链：总数量=`装箱率×箱数`、总重=`单箱重×箱数`、总体积=`箱规长×宽×高÷1,000,000×箱数`、密度=`总重÷总体积`；合计行再以公式汇总整票箱数、数量、重量、体积和总密度。
- 网络 HTTPS 图片和本地 PNG/JPG 路径在导出时写入 XLSX 媒体与 Drawing 关系，真正嵌入产品图片；无法读取的图片不会阻断其余产品与公式导出，界面会报告嵌入成功数量。
- Excel 使用横向打印、冻结产品识别列和表头、输入/公式分色、中文字体与自动筛选，文件输出至 `exports/freight-quotes` 并自动打开。
- 验证：`cargo check --locked`、`pnpm build` 通过；Rust 全量测试 159 passed / 0 failed / 4 ignored，其中新增公式、工作簿可读性、图片嵌入和必填尺寸专项测试。
- 正式发布：使用 `desktop-next/scripts/build-tauri-release.cmd` 构建并覆盖根目录启动器；Release 与根目录 `ozon-analytics-next.exe` 均为 31,514,624 bytes，SHA-256 均为 `CFBFC74CC3D402EE1BE10D22CB9043D93E048BDFBC85B7B727BE0376B3A27BAC`。新版已启动且进程响应正常。

## 2026-09-18 全店自动同步固定最近七天

- 软件启动自动同步与周期定时同步统一固定为“含今天在内最近 7 个自然日”，不再允许选择 14、30、60 或 90 天，减少每轮 Seller、Performance 与 Finance 请求时间。
- 后端使用固定常量生成日期范围，不信任客户端或旧配置中的回溯天数；历史 `auto-sync.json` 即使保存了更长周期，读取时也会自动归一为 7 天。
- 数据同步页面移除可变回溯范围下拉框，改为“最近 7 天（固定）”状态，启动同步和定时同步开关均明确标注七天范围；手工同步日期选择保持不变。
- 验证：`cargo check --locked`、自动同步专项测试（4 项）和 `pnpm build` 通过，其中新增旧配置 90 天自动归一为 7 天的回归测试。
- 正式发布：使用唯一入口 `desktop-next/scripts/build-tauri-release.cmd` 生成内嵌正式前端的 Release，并覆盖根目录 `ozon-analytics-next.exe`。Release 与根目录文件均为 31,515,136 bytes，SHA-256 均为 `15B3B207787766F5EBC22B23210393A1E99B394A4D9071FF49963A275AB1AE9F`；根目录新版已启动且进程响应正常。
## 2026-09-18 Finance 逐笔应计 SKU 归属与已核算销量修复

- 原因：`/v1/finance/accrual/by-day` 的实际返回将数值型 SKU 放在 `item_fees.fees[].sku` 或 `posting.products[].sku`，而旧归一化仅按字符串读取 `posting.products`，造成全部费用被标记为店铺级未分摊，已结算销量也无法识别。
- 修复：Finance 归一化同时兼容新旧两种结构、字符串/数值标识符和 `accrual_id`；按正/负销售应计识别已交付/退货操作。月报打开时会在本地自动修复旧 `AccrualType0` 缓存，无需重新下载整月 Finance。
- 数据审计：默认本土店 2026-09 共 10,493 个唯一 Finance 应计 ID，重复 ID 为 0；其中可从原始响应恢复约 9,991 笔单 SKU 归属，销售结算操作约 2,597 笔。
- 验证：`cargo check --locked` 通过；Rust 166 项测试中 162 通过、4 项按设计忽略；`pnpm build` 通过；新增 Finance 新结构归一化与旧缓存修复测试通过。
- 发布：使用 `desktop-next/scripts/build-tauri-release.cmd` 构建正式版并覆盖根目录 EXE；大小 31,630,336 字节，SHA-256 `F84289C7F792E9366BE925E49C633104A4C518AC4CD5FBA3BDBEE056E7B0A767`。根目录程序已启动且进程响应正常；当前计算机界面工具未枚举出该原生窗口，未完成月报页面的截图级可见验收。
## 2026-09-18 启动自动同步店铺选择与月报首屏性能优化

- 数据同步页新增“启动时同步店铺”多选区，显示已选/全部店铺数；下次软件启动只遍历勾选店铺，手动“立即同步全部店铺”和定时同步保持原全店行为。
- 旧 `auto-sync.json` 没有选择字段时自动迁移为勾选当前全部店铺；保存时校验店铺 ID，并在开启启动同步时要求至少选择一家。
- 月度盈亏卡顿原因是首次修复 10,493 条旧 Finance 缓存时，每条 `UPDATE` 都单独自动提交。现已改为一次 SQLite 事务批量修复和单次缓存清理，避免长时间占用页面请求。
- 验证：`cargo check --locked` 通过；Rust 167 项测试中 163 通过、4 项按设计忽略；`pnpm build` 通过；新增旧设置自动选中全店的迁移测试。
- 发布：通过 `desktop-next/scripts/build-tauri-release.cmd` 生成正式版并覆盖根目录 EXE；大小 31,680,512 字节，SHA-256 `95B28D288F98DD95A294F6FB0DF986A531CF6857608A1F6F064C963DE90CD861`。根目录程序已启动且进程响应正常；当前计算机界面工具仍未枚举出该原生窗口，未完成勾选区的截图级可见验收。

## 2026-09-18 Finance 费用分类名称恢复

- 原因：上一轮旧缓存 SKU 归属修复在重建 Finance 明细时缺少应计类型字典，把原有 `Logistic`、`Acquiring`、`PackageCost` 等语义名称覆盖为 `AccrualTypeXX`。金额并未丢失，但分类器无法识别编号名称，导致物流、退货物流、仓储包装、收单支付、罚款及 Finance 广告被集中计入“其他 Finance 项目”。
- 修复：新增稳定的 Ozon 应计类型 ID 名称映射，并继续优先使用 `/v1/finance/accrual/types` 返回的实时字典；Finance 归一化和旧缓存修复统一使用该映射，未知类型仍保留编号以便审计。
- 迁移：月度盈亏首次打开时扫描包含 `AccrualType` 占位名称的旧明细，在单个 SQLite 事务中重新生成分类名称、清除月报缓存并记录修复版本；无需重新同步整月数据，也不会重复迁移。
- 验证：`cargo check --locked`、`pnpm build` 通过；Rust 全量测试 168 项中 164 通过、4 项按设计忽略，新增无 API 字典时仍能保持已知费用分类名称的回归测试。
- 发布：使用 `desktop-next/scripts/build-tauri-release.cmd` 构建并覆盖根目录 `ozon-analytics-next.exe`；Release 与根目录文件均为 31,682,048 字节，SHA-256 均为 `7008020DA398FB4FD5538E3053A11D7E9FD5F741F4C90D2E4B32258637235C1E`。

## 2026-09-18 启动同步改为显式开启

- 默认关闭“软件启动后同步”，让用户先配置启动店铺后再自行开启，手动同步与定时同步不受影响。
- 为兼容旧版本已经保存的自动同步配置，读取旧 `auto-sync.json` 时执行一次迁移：强制关闭启动同步并写入同意版本标记；用户随后在页面勾选并保存后，后续启动不会再次覆盖该选择。
- 新增回归测试覆盖默认关闭、旧配置一次性关闭及用户重新开启后保持开启。
- 验证：Rust 全量测试 165 passed / 0 failed / 4 ignored，`cargo check --locked`、`pnpm build` 通过。
- 发布：使用 `desktop-next/scripts/build-tauri-release.cmd` 构建并覆盖根目录 `ozon-analytics-next.exe`；Release 与根目录文件均为 31,681,536 字节，SHA-256 均为 `175B126D30BAB3381F2F61CD8E87B306EA96B1620A8A58FA48208115566CA907`。新版已启动且进程响应正常。

## 2026-09-18 自动同步设置保存竞态修复

- “保存设置”不再因全店同步运行而禁用；配置写入与同步任务相互独立，“立即同步”仍在任务运行期间防止重复点击。
- 修复页面每 3 秒轮询状态覆盖未保存表单的问题：有本地编辑时只刷新运行状态与结果，保留启动开关、定时开关、间隔和店铺选择，保存成功后再恢复完整状态刷新。
- 修复后台同步任务使用启动时旧快照回写 `auto-sync.json` 的竞态：每次写入进度和最终结果前在文件锁内合并最新配置，确保同步结束不会撤销用户刚保存的店铺选择。
- 启动时发现上次遗留的 `running` 状态且当前没有实际任务时，自动标记为“上次同步被中断”，解除按钮永久禁用。
- 验证：Rust 全量测试 167 passed / 0 failed / 4 ignored，新增配置竞态与中断状态恢复测试；`cargo check --locked`、`pnpm build` 通过。
- 发布：Release 与根目录 `ozon-analytics-next.exe` 均为 31,684,608 字节，SHA-256 均为 `C215406BCE4C94B2120B81BBC44ECC6A02DA1FB05F02E3394083DCD165D960D0`。

## 2026-09-18 手动一次性同步店铺选择

- 自动同步设置新增独立的“手动一次性同步店铺”列表，与“启动时同步店铺”分别持久化，修改任意一组后统一通过“保存设置”保存。
- 原“立即同步全部店铺”改为“立即同步已选店铺”，按钮显示当前手动选择数量；执行时将所选店铺 ID 传给后端，只遍历有效选中店铺，未选择时明确提示。
- 旧配置首次读取时手动同步列表默认选择全部已有店铺，保持升级前行为；用户保存子集后不再自动补回其他店铺。
- 后台同步进度写入会同时保护启动选择与手动选择，避免运行中的状态更新覆盖配置。
- 验证：Rust 全量测试 167 passed / 0 failed / 4 ignored，`cargo check --locked`、`pnpm build` 通过。
- 发布：Release 与根目录 `ozon-analytics-next.exe` 均为 31,692,800 字节，SHA-256 均为 `DB46A5E4FE4AA582D56363C34270B79BA6970F2D7C452C88A77C60D95C0F3E82`。

## 2026-09-18 约仓供应单货品与箱唛明细

- 约仓计划的活动供应单新增“货品 / 箱唛”按需查询；明细按“产品、SKU、货号、箱唛”展示，并附带供应数量，不在页面进入时批量加载，避免供应单较多时卡顿。
- 数据链路使用供应单详情取得 `supply_id` 与 `bundle_id`，通过 bundle 明细解析商品和货号，再以 cargo 明细中的 `bundle_id` 将 `cargo_id` 精确关联到 SKU；一个商品分布于多个箱唛时全部展示，尚未分配时明确显示“未设置箱唛”。
- 商品名称或货号缺失时仅回退当前店铺本地商品库；箱唛接口单独失败时保留已经读取的商品明细，并把具体失败原因显示在明细区，不伪造箱唛。
- 验证：`cargo check`、Rust 全量测试（167 passed / 0 failed / 4 ignored）与 `pnpm build` 通过。
- 发布：通过 `desktop-next/scripts/build-tauri-release.cmd` 生成正式版并覆盖根目录 EXE；Release 与根目录文件均为 31,855,616 字节，SHA-256 均为 `2ABC5C5FB6F79209182E6CE3109DD1ED99A87326113E39E2A3B662080FB78EBA`。
- 实机反馈修复：Ozon 的商品 `sku` 与 `cargo_id` 实际为 JSON 数值，初版字符串解析将其过滤，造成“暂未返回货品明细”。现统一保留字符串和数值标识符；箱唛优先改读 `/v1/cargoes/supplies/get` 返回的可打印 `barcode`，不存在条码时才回退 `cargo_id`，并保留旧 `/v1/cargoes/get` 兼容路径。
- 修正版验证与发布：Rust 全量测试 169 passed / 0 failed / 4 ignored（新增数值标识符及条码优先级测试），`cargo check` 与 `pnpm build` 通过；正式版与根目录 EXE 均为 31,857,152 字节，SHA-256 `B0140D81D524708DFBBC3C8BA49C713C4975CB27A64C58FC87E473685C7C847A`。
- 排版与缓存优化：货品/箱唛从页面底部长表改为紧凑弹窗，固定表头、内部滚动、箱唛标签化，并显示数据来源和读取时间。成功读取的数据按当前店铺数据库和供应单 ID 持久缓存，跨页面及软件重启复用；仅弹窗中的“重新读取 Ozon”绕过缓存并覆盖旧数据。
- 缓存版发布：Rust 全量测试 169 passed / 0 failed / 4 ignored，`cargo check` 与 `pnpm build` 通过；根目录正式版大小 31,886,336 字节，SHA-256 `042A2F7B9ACFB507E834875221AADFFC955698B8F9753B1D00FAB159FA393CDB`。
- 读取状态看板：后端按供应单维护真实任务状态，覆盖供应单详情、箱唛信息、箱唛与 SKU 关联、商品 bundle 明细和完成/失败；前端读取期间每 350ms 拉取一次状态，展示阶段说明、已完成/总步骤和进度条，缓存命中直接呈现完成态。
- 看板版发布：Rust 全量测试 169 passed / 0 failed / 4 ignored，`cargo check` 与 `pnpm build` 通过；根目录正式版大小 31,932,416 字节，SHA-256 `CE751A91A5F039825345351141F15AD52A182BD196986B3A4B9FC18C7657EA20`。

## 2026-09-18 箱唛明细导出与文件批量下载

- 货品/箱唛弹窗新增“导出箱唛 Excel”：按商品与箱唛展开为一唛一行，固定列为“物流箱唛、物流箱号、Ozon 货号、Ozon SKU、箱唛”；前两列留空并以黄色标记供物流商填写，货号、SKU 与箱唛强制写为文本，避免长数字、前导零或科学计数法破坏标识符。
- Excel 导出复用当前店铺按供应单保存的明细缓存，不重复请求 Ozon；即使某商品尚未分配箱唛，也保留一行空箱唛用于人工核查。
- 新增“下载全部箱唛 PDF”：从 `/v1/cargoes/supplies/get` 精确取得每个供应的 `cargo_id`，按供应调用 `/v1/cargoes-label/create`，轮询 `/v1/cargoes-label/get` 的当前 `file_url`，下载并校验 PDF 后放入独立文件夹并自动打开。未调用已经废弃的 `file_guid` 下载接口。
- 验证：`cargo check`、`pnpm build` 与 Rust 全量测试通过（170 passed / 0 failed / 4 ignored）；新增测试验证一个商品多个箱唛会展开多行，且 Ozon SKU/货号以文本保存。
- 发布：正式版已覆盖根目录 `ozon-analytics-next.exe`；文件大小 32,001,536 字节，SHA-256 `23D0B06A510202B4BE49CAA8599AFF78DE0A00E27B15954A6EBA988223FB85FA`。

## 2026-09-18 约仓计划工作区排版重构

- 将原来同页纵向堆叠的“库存集群计划、活动供应单、预约时段”拆分为“计划生成”和“供应单预约”两个工作区，通过顶部双标签切换；相关功能没有删除，只在对应流程中展示。
- 顶部新增计划候选数、活动供应单数和当前所选计划摘要；计划生成区保持搜索、目标天数、计划数量及采用操作，供应单预约区保持查询时段、货品/箱唛、预约及箱唛导出下载。
- 计划与供应单列表改为视口内固定高度、内部滚动、吸顶工具栏和吸顶表头；供应单与预约时段继续采用主列表加右侧操作栏，减少页面整体纵向长度。
- 统一增强卡片层级、间距、表格密度、输入框、按钮、选择态和悬停反馈，并补充窄屏单列响应式布局。
- 验证：`pnpm build` 通过。
- 发布：正式版已覆盖根目录 `ozon-analytics-next.exe`；大小 32,005,632 字节，SHA-256 `B8D02061462C1D84B9550E22EAF970281B8AF5E3C3240EAB4B2F210C81A8294D`。

## 2026-09-18 全局时间显示统一

- 新增公共时间格式化工具，对接口返回的时间统一显示“业务时区（默认 Ozon 欧洲店铺为 Europe/Moscow） + 中国 Asia/Shanghai 时间”；原始 UTC 仅用于后台计算和写回接口，不再直接作为用户界面时间。
- 已覆盖约仓、供应单、同步日志、同步状态、任务记录、库存更新时间、价格中心历史等高频显示入口；约仓仍优先使用供应单返回的实际 `timezone_info.iana_name`。
- 日期筛选、统计周期和 API 提交参数继续保持原有日期/UTC 语义，避免展示层转换影响数据查询。
- 验证：`pnpm build` 通过；正式版大小 32,005,632 字节，SHA-256 `2602042D23BE8F5F0E8116C539432FDB0E97A8DC5EC62087B1C848556E60840A`。
- 发布：根目录正式版大小 32,005,632 字节，SHA-256 `139EE02644761339082E149C89B53FA7BD5D3D1C8BCFB3DFA5BD1F55BCB82630`。

## 2026-09-18 约仓时段时区显示修复

- 原因：Ozon 预约接口返回 ISO 8601 UTC 时间（以 `Z` 结尾），旧界面直接显示原始值；Ozon Seller 后台按仓库所在地时区显示，造成同一预约看起来相差数小时，但实际预约值没有改变。
- 活动供应单当前时段和可预约时段现在均以供应单 `timezone_info.iana_name` 转换并标注“仓库当地时间”，同时附加 `Asia/Shanghai` 中国时间，杜绝把 UTC、仓库时间和电脑时间混为一谈。
- 预约确认框同时列出仓库当地时间和中国时间；提交仍使用 Ozon 返回的原始 UTC 起止值，不对写入参数做二次转换，避免时区重复偏移。
- 当 Ozon 未返回有效仓库时区时明确按 UTC 展示，不根据地址或电脑时区猜测。
- 验证：`pnpm build` 通过。
## 2026-09-20 约仓双工作台与正式启动器更新

- 约仓计划拆分为直送与越库两个独立工作流：直送仅允许莫斯科集群；越库支持多集群、多 SKU 数量、Ozon 越库发货点搜索、本地草稿以及 30/60 分钟时段监控与桌面提醒。
- 新增真实 Ozon 草稿链路：按集群创建 DIRECT/CROSSDOCK 草稿、读取草稿校验与目的仓、查询草稿可用时段，并在二次确认后从草稿创建正式供应单。远程写请求使用单次提交，响应不明确时不自动重试。
- 验证：TypeScript/Vite 正式构建通过；Rust `cargo check` 通过；供应单与箱唛回归测试 3/3 通过。
- 发布：使用强制入口 `desktop-next/scripts/build-tauri-release.cmd` 生成内嵌正式前端的 Release EXE，并覆盖根目录 `ozon-analytics-next.exe`。文件大小 32,265,728 字节，Release 与根目录 SHA-256 均为 `6029C7F747204383039D2AA8C42D4FCD06092C1AD785BF71CC4CF7539BEE53CE`。
- 启动核验：根目录 EXE 已启动，进程路径正确且处于 Responding 状态；当前自动化环境未枚举到该原生窗口的可访问性树，因此未代替用户执行真实 Ozon 草稿写入验收。

## 2026-09-20 约仓新品搜索与手工计划

- 约仓“计划生成”不再只查询 `inventory_stock` 集群库存快照：输入 SKU、货号或商品名称后，会同时检索当前店铺完整 `products` 商品库。
- 对尚未产生集群库存/销量记录的新品，系统按当前店铺已有配送集群生成“新品手工计划”候选行，库存、在途、已申请和日均销量保持为 0，由用户自行填写约仓数量并选择直送或越库流程。
- 空搜索仍保持原有库存建议计划，不把全量商品与所有集群做笛卡尔展开；关键词搜索支持回车触发，并以标签明确区分手工计划，避免误认为系统建议量。
- 已核对当前注册店铺实际名称为 `GHGTH`，目标商品 SKU `5246274984` 已存在于该店铺商品库；修复后不再要求该商品先出单或先拥有库存集群记录。
- 验证：`cargo check --locked`、TypeScript/Vite 正式构建及 Rust 全量测试通过（170 passed / 0 failed / 4 ignored）。
- 发布：已关闭占用旧文件的运行实例、覆盖并重新启动根目录正式版；新版大小 32,270,336 字节，SHA-256 `1917E460749A5266E964BF0C56281FB4648B5420168F877DA84A635A99E56824`。

## 2026-09-20 采购合同打印与 Word 自适应排版

- 修复打印样式中两套 `@media print` 规则互相覆盖的问题；取消固定定位、固定 210mm 纸张与页面边距叠加造成的二次缩放，改由 `@page` 统一控制 A4 纵向和页边距，正文宽度随可打印区域自动适配。
- 浏览器预览与打印共用明确的列宽比例、自动换行、表头重复和防止单行/签章区被分页拆开的规则；长产品名、银行名、地址和账号不再撑破页面。
- Word 商品明细改为全页固定布局表格，设置差异化列宽、单元格内边距、垂直/水平对齐和重复表头；甲乙方信息由全角空格拼接改为真正的无边框双列表格，避免不同字体、Word 版本和打印机下错位。
- 验证：前端正式构建、`cargo check --locked` 与 Rust 全量测试通过（171 passed / 0 failed / 5 ignored）；生成 DOCX 样例后使用文档解析器确认 A4 尺寸、页边距、商品表 5 列和签章表 2 列结构。当前工作区未提供内置 LibreOffice，规范渲染器无法生成 PNG，因此未使用本机 Office 替代该渲染门禁。
- 发布：正式版已覆盖并重新启动根目录 `ozon-analytics-next.exe`；大小 32,274,432 字节，SHA-256 `5E16172996E9C3BA9CE0A4FBA7A32801290EE3BE40924845785C841FF634959C`。

## 2026-09-20 约仓集群中文化

- 根据当前所有店铺库存数据库中的实际值，建立 Ozon 集群中文映射，覆盖阿拉木图、阿斯塔纳、白俄罗斯、沃罗涅日、远东地区、叶卡捷琳堡、喀山、加里宁格勒、克拉斯诺达尔、克拉斯诺亚尔斯克、马哈奇卡拉、莫斯科区域、涅温诺梅斯克、新西伯利亚、鄂木斯克、奥伦堡、彼尔姆、罗斯托夫、萨马拉、圣彼得堡区域、萨拉托夫、特维尔、秋明、乌法和雅罗斯拉夫尔。
- 约仓计划列表、顶部当前选择摘要及已选计划说明统一显示中文集群名；底层仍保留 Ozon 原始名称和 `macrolocal_cluster_id`，API 查询、保存草稿和正式约仓参数不变。
- 验证：TypeScript/Vite 正式构建通过。
- 发布：根目录正式版已覆盖并重新启动；大小 32,274,432 字节，SHA-256 `0D1294D1820F5409B5A25266313C9FF3F4A5F96ADDF687927B2EDB2D1E6657B7`。
# 2026-09-20：约仓计划支持 Ozon 多集群统一越库

- 修复越库计划虽然允许勾选多行、实际却按集群分别调用单集群草稿接口的问题。
- 越库创建改用 Ozon `/v1/draft/multi-cluster/create`，一次提交 `clusters_info`，最多 20 个集群；直送仍使用独立直送草稿。
- 发货点保留 Ozon 返回的 `warehouse_type`；多集群草稿校验后，统一携带各集群目的仓查询时段，并在最终约仓时一次提交全部 `selected_cluster_warehouses`。
- 界面行选择、顶部统计和底部摘要均以多选集合为准；“保存并加入”可连续加入不同集群，并显示集群数、商品行数及合计数量。
- 验证：`pnpm build` 通过；`cargo check --locked` 通过；`cargo test --locked` 171 项通过、5 项按设计忽略。
- 正式构建：使用 `desktop-next/scripts/build-tauri-release.cmd`；Release 与根目录 `ozon-analytics-next.exe` 均为 32,358,912 字节，SHA-256 `48CA1359336D49C5DB9A8054B2550CE027ABAEB31F2772E7CF92C340EC9E2895`。
- 已关闭旧进程、覆盖并启动根目录正式版。当前电脑控制接口未暴露原生窗口，无法自动执行页面点击验收；进程启动与正式二进制一致性已核对。

## 2026-09-20：多集群草稿发货点枚举修复

- 修复 `/v1/warehouse/fbo/list` 返回的默认仓库类型枚举 `0` 被错误转发给 `/v1/draft/multi-cluster/create`，造成 `DropOffWarehouse.WarehouseType` HTTP 400。
- 搜索结果与草稿创建请求均规范化为草稿接口要求的 `CROSS_DOCK`，旧页面状态即使仍持有 `0` 也不会继续发送无效枚举。
- 验证：`cargo check --locked`、`pnpm build` 与枚举回归测试通过。
- 使用正式构建脚本重新打包并覆盖根目录启动器；大小 32,357,376 字节，SHA-256 `07F186CFFAA89E2F062BDB3BFB9B950A2A70B995FE58F6780944D7EC057AA301`，正式进程已启动。

## 2026-09-20：新版多集群草稿目的仓及时段解析修复

- 按 `/v2/draft/create/info` 新结构解析 `clusters[].warehouses[].storage_warehouse.warehouse_id`，多集群草稿校验成功后可得到全部集群目的仓。
- 多集群查时段和最终创建供应单使用 `supply_type=MULTI_CLUSTER`，不再误传 `CROSSDOCK`。
- 递归解析 `/v2/draft/timeslot/info` 的 `result.drop_off_warehouse_timeslots.days[].timeslots[]`；非 `UNSPECIFIED` 的 `error_reason` 会直接显示。
- 草稿卡片增加“查询中 / 找到 N 个 / 当前范围暂无 / 查询失败”反馈，空结果不再表现为按钮无响应。
- 验证：`pnpm build`、`cargo check --locked` 通过；3 项供应草稿专项测试通过。
- 正式构建、覆盖和启动完成；大小 32,235,008 字节，SHA-256 `763EA72D480EDD3EEBED5A80D7DB5844EDC3E753B9724ACD52149064D07D9BD6`。

## 2026-09-20：按指定草稿或供应单监控时段

- 越库自动检查增加“监控对象”，可选择一份已校验草稿或一份活动越库供应单。
- 定时监控只请求所选对象，不再遍历全部草稿或全部供应单；切换对象会停止旧监控，需明确重新开启。
- 未选择对象时禁止开启监控并给出提示；选择项和 30/60 分钟间隔保存到本机工作流草稿设置。
- 新建单个多集群草稿后自动将其设为监控对象，但仍需用户手动开启定时监控。
- 验证：`pnpm build`、`cargo check --locked` 通过；Rust 174 项测试通过、5 项按设计忽略。
- 正式构建、覆盖和启动完成；大小 32,235,008 字节，SHA-256 `1C21F4D518EC6FEF9E670BC64A97ECE2035BC78E548CBE8574D6615F6A719466`。

## 2026-09-20：草稿无目的仓诊断与错误查询回退修复

- 修复已有草稿但无目的仓时，“统一查询”错误回退并显示检查旧供应单的问题；现在会停在当前草稿并明确说明无法查询时段。
- 草稿状态新增集群总数、可用目的仓数、无目的仓集群名单和 Ozon `error_reasons`，便于定位不可接收商品或无仓集群。
- 无目的仓时按钮改为“暂无目的仓”并禁用，避免产生“点击无反应”的误解。
- 验证：`pnpm build`、`cargo check --locked` 通过；4 项供应草稿专项测试通过。
- 正式构建、覆盖和启动完成；大小 32,232,960 字节，SHA-256 `4CB915E38E920502DC68EDD797C8F4339774DB55DB2DC6EC399E14CB1BE3CEB1`。

## 2026-09-20：多集群集中配送点类型与界面语义修复

- 根因修复：`/v1/draft/multi-cluster/create` 的实际集中配送点现在按接口要求发送 `warehouse_type=DELIVERY_POINT`，不再错误发送 `CROSS_DOCK`；仓库搜索接口返回的默认或旧枚举也不会被转发到草稿接口。
- 界面明确区分“集中配送地址（实际送货及预约地址）”与“平台分配仓（Ozon 内部转运路由）”；平台分配仓只是 Ozon 按集群计算的内部转运参数，不再以“目的仓”误导用户。
- 查询时段按钮与状态提示改为集中配送语义；草稿尚未获得内部路由时，会明确提示等待平台分配，而不会误认为还要选择另一个实际送货地址。
- 旧草稿的请求参数不可修改，需使用新版重新创建多集群越库草稿后再读取平台路由和预约时段。
- 验证：`pnpm build`、`cargo check --locked` 通过；4 项供应草稿专项测试通过。
- 正式构建、覆盖和启动完成；Release 与根目录启动器均为 32,232,960 字节，SHA-256 `A64B50DE530D796D6D8FA72746E5E417D8E5E782C14090406D87DA6EC6DFDB98`；进程 PID 21604，启动后处于 Responding 状态。

## 2026-09-20：草稿平台分配仓兼容解析修复

- 根因：Ozon 多集群草稿详情存在两种兼容结构。新版为 `macrolocal_cluster_id + storage_warehouse`，实际部分响应仍为 `cluster_id + supply_warehouse`；原解析器只继承前一种集群字段，导致响应明明包含仓库却显示“12 个集群、平台分配仓 0”。
- 仓库递归解析现在同时继承 `macrolocal_cluster_id` 与 `cluster_id`，并兼容嵌套 `storage_warehouse`、`supply_warehouse`；能够自动生成 `/v2/draft/timeslot/info` 所需的集群与仓库 ID，无需预先创建正式供应单。
- 验证：5 项供应草稿专项测试通过（包含两种仓库结构回归用例），`cargo check --locked` 与 `pnpm build` 通过。
- 正式构建、覆盖和启动完成；Release 与根目录启动器均为 32,232,960 字节，SHA-256 `537E7522F5351A178B1F89174C9BF6C6E8E5A4473716BD004401D4BE9AFCE714`；进程 PID 39084，启动后处于 Responding 状态。
## 2026-09-20 — Ozon 多集群统一发运自动路由兼容

- 修正 `/v2/draft/create/info` 的新版返回解析：当 `availability_status.state=FULL_AVAILABLE` 且 `storage_warehouse=null` 时，按 Ozon 统一发运协议识别为“平台自动分配”，并向时段及供应单接口传递 `storage_warehouse_id=0`，不再误报“平台分配仓 0 / 等待路由”。
- 真实只读 API 验证草稿 `129458966`：12 个集群均为 `FULL_AVAILABLE`；使用 `MULTI_CLUSTER` 与仓 ID `0` 成功返回 2026-09-23 至 2026-10-05 的可预约时段，证实无需先创建正式供应单。
- 界面将该状态显示为“统一发运（Ozon 自动分配）/ 无需指定内部目的仓”，并将统计项改为“可用路线”。正式程序可见验收中，新草稿显示 12 条可用路线并成功展示 132 个可预约时段。
- 验证：`cargo test --locked supply_draft_tests`（6 项通过）、`cargo check --locked`、`pnpm build` 均通过。`cargo fmt --check` 仍报告工作区既有文件 `ad_experiments.rs`、`freight_quotes.rs` 等历史格式差异，本次未批量格式化以免覆盖无关修改。
- 正式构建使用 `desktop-next/scripts/build-tauri-release.cmd`。Release 与根目录 `ozon-analytics-next.exe` 大小均为 `32233472` 字节，SHA-256 均为 `B68F5A5A161F9FC1DBB29564CBFAE2FF798C665DC4F31C85FAEEB3490C0A795D`；根目录程序已重启，内嵌页面地址为 `http://tauri.localhost/`。

## 2026-09-20 — 约仓产品体积与分集群配送成本测算

- 约仓集群计划返回商品成本资料中的长、宽、高，并按 `长 × 宽 × 高 ÷ 1000` 计算单件包装体积（L）；缺少任一尺寸时明确显示“缺尺寸”，不会按 0 体积计算。
- 约仓计划新增“莫斯科 → 各集群配送成本测算”：可选择 SKU、填写售价，并自动切换 `≤300 ₽` / `＞300 ₽` 基础配送费档位；每个集群分别保存两档官方路线费率。
- 越库成本按 `单件体积 × 约仓数量 × 路线费率（₽/L）` 计算，数量变化会即时影响总体积和本次越库费用；基础配送与越库合计均保留可审计的组成项。
- Ozon 当前基础物流采用体积、价格档和路线固定矩阵，界面不内置伪造的通用公式。官方矩阵未录入时显示“待录入”；`1.5 ₽/L` 仅能通过明确按钮作为兜底估算填入，并与仓库/分拣中心当前 `0 ₽/L` 处理费区分。
- 测算商品、售价与各 SKU/集群费率保存在本机，下次打开页面继续使用。
- 验证：`pnpm build`、`cargo check --locked` 通过；`cargo test --locked supply_draft_tests` 6 项通过。`cargo fmt --check` 仍报告仓库既有 `ad_experiments.rs`、`freight_quotes.rs` 等历史格式差异，本次未批量格式化无关文件。
- 正式构建使用 `desktop-next/scripts/build-tauri-release.cmd`。Release 与根目录 `ozon-analytics-next.exe` 大小均为 `32240640` 字节，SHA-256 均为 `41308322BE598F396B5152F46B63FEC72BA21066ADC0310B96EA2CE43FC4E814`。
- 已启动根目录正式版并完成可见验收：窗口标题为 `Ozon ERP`，页面地址为 `http://tauri.localhost/`；约仓计划真实显示产品选择、售价、包装尺寸、单件体积、两档基础配送费、越库费率、本次越库费和合计参考。当前示例 SKU 未维护尺寸，正确显示“商品成本中未填写 / 缺尺寸”。
## 2026-09-20：约仓计划接入 Ozon 官方基础配送费矩阵

- 从 Ozon Seller Education 官方 CDN 保存现行 `logistika-fbo-fbs-28082026` 费率工作簿，并新增可重复执行的 `scripts/generate_ozon_logistics_tariffs.py`，只提取“莫斯科、莫斯科州及远东地区”为发货集群的路线，生成 31 个目的集群、1333 条体积/售价档费率。
- 约仓计划不再要求运营人员手工填写基础配送费或越库 ₽/L；选择 SKU 后根据包装体积、售价档和目的集群自动命中 2026-08-28 官方路线矩阵，同时保留官方通用费率作为无法识别路线时的明确降级结果。
- 越库展示遵循官方计费结构：交货点处理费 + 到目的仓路线运输费；整批体积向上取整到整数升。仓库/分拣中心处理费为 0 ₽/L，PVZ 为 5 ₽/L，PPZ 为 4 ₽/L，Ozon 上门取件为 1.55 ₽/L。平台路线未返回时仅使用官方通用 1.5 ₽/L 作预估，并明确提示最终金额在创建供应申请时由 Ozon 锁定。
- 验证：`pnpm build` 通过；`cargo check --locked` 通过；`cargo test --locked` 通过（177 passed、5 ignored）；使用 `desktop-next/scripts/build-tauri-release.cmd` 完成正式构建。
- 发布：Release 与根目录 `ozon-analytics-next.exe` 均为 32,247,808 bytes，SHA-256 `8475F3596330EBF469F3D0901AAD3E47A740B703C2945F994BDB6341E360643D`。已启动根目录正式版并在 `tauri.localhost` 内嵌页面可见验收：SKU 5246274984、1.508 L、售价 299 ₽ 能自动显示多个集群的官方两档基础配送费，旧手工费率输入框已移除。

## 2026-09-20：约仓计划与供应单预约解耦、草稿恢复及多产品越库

- 供应单预约视图不再渲染计划生成工作区；计划生成仅在“计划生成”视图出现，减少重复操作和页面纵向长度。
- 计划选品改为本地购物车模型：跨搜索、跨集群保留已选产品与数量，避免重新搜索后选择丢失；一次越库草稿按集群聚合多个 SKU 明细，支持同一请求提交多产品。
- 新增本地草稿架：保存时记录模式、集中配送地址、选中产品/集群/数量和时间，可在页面直接恢复或删除；兼容旧版草稿数据。
- 官方配送成本测算改为可折叠面板，默认收起，展开后仍保留体积、价格档、基础配送和越库费用的可审计明细。
- 验证：`pnpm build`、`cargo check --locked`、`cargo test --locked supply_draft_tests`（6 项通过）；正式构建使用 `desktop-next/scripts/build-tauri-release.cmd`。Release 与根目录启动器均为 32,248,832 bytes，SHA-256 `9791919A6F6EBD9CECF4292CD8530538BFAF02E47B41B49A9B6126150293ECBC`；正式版已启动且进程处于 Responding 状态。

## 2026-09-21：Ozon 广告促销中心

- 营销与洞察导航新增“广告促销”独立页面，使用 Ozon Seller API `GET /v1/actions` 读取当前店铺促销；每项促销生成独立卡片。
- 卡片展示活动名称、类型、起止日期、参与状态、参与商品数、候选商品数、禁用商品数、优惠规则、冻结日期和活动 ID；支持名称/类型/ID 搜索以及可参加、正在参与、即将开始、已结束四类筛选。
- 每张卡片可独立调用 `POST /v1/actions/products` 和 `POST /v1/actions/candidates`，查看参与商品或候选商品的商品 ID、原价、活动价、库存和加入方式。
- 促销列表按店铺数据库缓存；首次进入优先使用缓存，点击“刷新 Ozon 促销”才覆盖缓存，避免重复请求平台。商品明细按用户点击按需加载。
- 验证：`pnpm build`、`cargo check --locked`、`cargo test --locked seller_api_error_tests`（7 项通过）；使用 `desktop-next/scripts/build-tauri-release.cmd` 完成正式构建。Release 与根目录启动器均为 32,399,872 bytes，SHA-256 `DC2278E5835B4AA7405A18D70CC755F7606FB7AD2ECAA70C2DED1B1196D26B04`。
- 根目录正式版已成功启动；可见验收读取窗口时检测到用户正在操作目标窗口，自动操作按安全规则停止，未继续抢占输入。

## 2026-09-21：促销商品加入、修改与移出管理

- 广告促销卡片的商品明细升级为可编辑管理界面：候选商品可填写活动价与活动数量后加入活动；已参与商品可修改活动价与数量，也可移出活动。
- 写操作分别调用 Seller API `POST /v1/actions/products/activate` 与 `POST /v1/actions/products/deactivate`；只有响应明确返回目标商品 ID 且没有拒绝原因时才判定成功。
- 提交前展示商品、活动价和数量的二次确认；前端校验活动价大于 0、活动数量为非负整数，并使用 Ozon 返回的最高活动价作为输入上限提示。
- Ozon 拒绝时保留原商品数据并展示平台原因；成功后重新读取当前商品列表与促销摘要，清除旧列表缓存。所有写操作保存在店铺数据库 `ozon_promotion_action_logs` 供审计。
- 验证：`pnpm build`、`cargo check --locked`、`cargo test --locked seller_api_error_tests`（7 项通过）；使用 `desktop-next/scripts/build-tauri-release.cmd` 正式打包。Release 与根目录启动器均为 32,441,856 bytes，SHA-256 `32BD14FD69CDC66318CE6C73D33CA8E8B8C5213E7C6A5FC5C8CE9227AB156C24`。
- 根目录正式版已启动，窗口为内嵌 `http://tauri.localhost/` 且进程 Responding；尝试导航到促销页时检测到用户正在操作窗口，按安全规则停止自动输入。未在验收中执行任何真实促销写操作。
## 2026-09-18：Ozon 商品条形码获取与缓存

- 商品中心新增“获取产品条形码”操作，按当前店铺已缓存的货号分批调用 Seller `/v3/product/info/list`，读取接口返回的 `barcodes`/`barcode`，不再以 `offer_id`、SKU 或商品 ID 伪装条码。
- `products` 表新增 `barcodes_json`，旧店铺数据库启动时自动迁移；一个商品可保存多个条码，结果去空、排序并去重。
- 商品列表新增“产品条形码”列，展示首个条码及额外条码数量；没有条码时明确显示“条码缺失”，搜索框也支持按条码查询。
- 条码任务返回请求商品数、命中商品数、有条码商品数、保存条码总数及 Ozon 返回无条码商品数。常规 Seller 商品详情同步同时刷新条码缓存，减少重复手工操作。
- 解析兼容字符串、数值和对象形式的条码值；测试明确保证不会把货号或 Ozon SKU 当作条码。

### 测试与发布

- `cargo check --manifest-path desktop-next/src-tauri/Cargo.toml --locked`：通过。
- `cargo test --manifest-path desktop-next/src-tauri/Cargo.toml product_barcode_tests --locked`：2 项通过。
- `pnpm build`：通过；既有大型图表 chunk 超过 500 kB 的 Vite 提示仍存在，不阻断构建。
- `desktop-next/scripts/build-tauri-release.cmd`：正式 Release 构建通过。
- Release 与根目录 `ozon-analytics-next.exe` 均为 `32,024,576` 字节，修改时间均为 `2026-09-18 21:41:00`，SHA-256 均为 `D0034EBE628D0AF3477A3C4F986A037260F87EA919A4C0E85CD6DE4F75A37ABE`。
- 根目录正式 EXE 已启动并保持响应，确认没有出现 `localhost` 拒绝连接。当前会话没有可用的原生窗口自动点击能力，因此未完成商品中心按钮的截图级可见验收；真实条码数量还取决于当前店铺 Seller Token 的商品读取权限及 Ozon 是否为相应商品返回条码。

## 2026-09-20：同步远端最新版并合入商品条形码功能

- 本地 `main` 已同步远端提交 `e14f814`，并在其上重新合入商品条形码获取、数据库缓存、列表展示与条码搜索能力。
- 远端源码引用但未提交的 `ozon-logistics-tariffs-2026-08-28.json` 已通过仓库脚本从官方工作簿确定性生成并纳入版本控制，避免全新检出后前端构建失败。
- 验证：`cargo check --locked`、`cargo test --locked product_barcode_tests`（2 项通过）及 `pnpm build` 均通过；Vite 仍有既有的部分 chunk 超过 500 kB 提示，不阻断构建。
- 使用 `desktop-next/scripts/build-tauri-release.cmd` 完成正式 Release 构建并覆盖根目录启动器。Release 与根目录 `ozon-analytics-next.exe` 均为 `32,378,880` 字节，修改时间 `2026-09-20 20:16:34`，SHA-256 均为 `9B2E49B41C52DAFF141E12F2D7A1F6AE8A00ACB8D92105A6186B2EF09574393F`。

## 2026-09-20：商品条形码选择导出与手工设置

- 商品中心增加跨分页商品勾选，并支持将所选商品导出为带 UTF-8 BOM 的 CSV；文件包含 SKU、货号、商品名称、条形码和条码序号，一个商品有多个条码时逐条输出，无条码商品保留空行便于核对。
- 每个商品的条码列增加设置入口，可按换行、逗号或分号录入多个条码；保存时去空、排序、去重，限制单条最多 128 个字符、单商品最多 20 个条码，也支持清空全部条码。
- 手工条码只写入当前店铺独立数据库的 `products.barcodes_json`，不会将货号或 Ozon SKU 自动当作条码。
- 验证：`cargo check --locked`、`cargo test --locked product_barcode_tests`（3 项通过）及 `pnpm build` 均通过；既有大型 chunk 提示不阻断构建。
- 使用 `desktop-next/scripts/build-tauri-release.cmd` 完成正式构建并覆盖根目录启动器。Release 与根目录 EXE 均为 `32,404,992` 字节，修改时间 `2026-09-20 20:32:24`，SHA-256 均为 `ECB7D6EC7BFFD0D6CA3576530B206FA38126F07672E0E8B1FE604141744675DB`。
- 根目录正式 EXE 已启动，进程 PID 7460 且处于 Responding 状态。当前会话的电脑操作插件未开放原生应用控制接口，因此未执行按钮级可见点击验收；没有用源码构建成功替代这一限制说明。

## 2026-09-21：每日库存更新与商品预警

- 库存管理页新增独立的每日库存任务：可开启/关闭、设置本地固定时间（默认 10:00），并从当前店铺库存中选择需要监控的商品及各自预警线。
- 后台线程每分钟检查一次任务；软件在设定时间正常运行时当天执行一次，若设定时间之后才首次启动，则启动后自动补跑当天任务，并通过 `last_run_day` 保证不会重复执行。
- 每日任务只调用 Seller 库存接口，不触发销量、广告或 Finance 全量同步；监控商品可来自多家店铺，任务按店铺顺序更新各自独立数据库。
- 配置和最近检查结果保存在数据目录 `inventory-alerts.json`；达到“可售库存 ≤ 预警线”时生成应用内全局弹窗，列出店铺、商品、当前库存与预警线，用户确认后清除本次提示。
- 增加“立即更新并检查”用于配置验证；库存任务加入进程级防重锁，店铺更新失败不会用该店铺的历史库存制造本次误报。
- 验证：`cargo check --locked`、`cargo test --locked inventory_alert_tests`（2 项通过）及 `pnpm build` 均通过；正式 `build-tauri-release.cmd` 构建完成。Release 与根目录启动器均为 `32,461,312` bytes，SHA-256 `74B2196898DA54AEA743F3CC048D3223658E411136B87D5473327269F63795BE`。
- 根目录正式版已启动并返回唯一 `Ozon ERP` 窗口。准备读取窗口进行可见验收时检测到用户正在操作该窗口，按 Windows 自动化安全规则停止后续界面输入；未自动开启每日任务，也未触发真实库存接口。

### 店铺选择与可售天数预警完善

- 每日库存任务增加独立的店铺多选；定时与手动检查只更新所选店铺，但预警商品配置仍按店铺隔离保存。
- 原“库存件数阈值”升级为“可售天数阈值”：预计可售天数 = 最新可售库存 ÷ 近 7 天日均销量，结果低于商品设定天数时触发全局弹窗。
- 库存为 0 时按 0 个可售日处理；商品有库存但近 7 天无销量时显示“无法估算”且不误报。界面同时展示当前库存、近 7 天日均销量、预计可售天数和预警天数。
- 兼容上一版配置文件：旧监控商品沿用原数值作为预警天数，并首次自动带出已有监控商品所属店铺；保存后以用户选择为准。异常退出留下的 `running` 状态会在下次启动恢复为可重试状态。
- 验证：`cargo test --locked inventory_alert_tests`（3 项通过）、`cargo check --locked`、`pnpm build` 与正式 `build-tauri-release.cmd` 均通过。Release 与根目录启动器均为 `32,491,520` bytes，SHA-256 `B4ABA041D3D1D7BC1F7E42FBBCB2556EF448C739591F42D6D6CE78A25EE9C066`；根目录正式版已启动且进程 Responding。

## 2026-09-21：选品资料库

- “营销与洞察”新增独立的“选品资料库”，数据写入当前店铺数据库，切换店铺时资料自动隔离。
- 支持自定义类目及类目备注；删除类目时保留候选产品并转为“未分类”。
- 候选产品可录入产品名称、图片链接、目标市场、竞品链接、采购链接、竞品价、采购价、目标售价、预计月销量、包装长宽高、重量、状态、优先级、标签、优势、风险和调研备注。
- 卡片列表支持关键词、类目、状态筛选，展示核心价格、销量与包装信息，并可直接打开竞品或采购链接；支持编辑与二次确认删除。
- 后端严格校验必填名称、非负数值和 HTTP(S) 链接，数据库自动创建 `selection_categories`、`selection_items` 及筛选索引。

### 选品资料编辑器视觉重构

- 修复新增/编辑弹窗沿用通用样式导致白色容器缺失、输入框裸露和视觉层级混乱的问题。
- 弹窗改为固定头部、独立滚动内容区和固定底部操作栏，并按“基础信息、链接与价格、包装参数、选品判断”四个区块组织字段。
- 统一标签、输入框、下拉框、文本域、焦点状态和占位提示；重量及尺寸增加单位后缀，产品名称增加明确必填标记。
- 增加 850px 与 560px 两级响应式布局，小窗口自动从双列分区收敛为单列并在手机宽度使用全屏编辑器。
- 验证：`pnpm build` 与 `cargo check --locked` 均通过；使用 `desktop-next/scripts/build-tauri-release.cmd` 完成正式构建。Release 已覆盖根目录启动器，文件大小 `32,611,328` bytes，SHA-256 `262C6E5005DC1BA310B2CBAEEFA080A2C594086C4C80541CBF8018EF9405AB6C`。

## 2026-09-21：独立基础配送费查询

- “库存与供应链”新增独立“基础配送费查询”页面，与约仓计划、供应单预约完全解耦。
- 可按当前店铺的 SKU、货号或商品名称查找商品，自动带出包装长宽高；缺失或需试算时可在页面临时修改尺寸，并实时按 `长 × 宽 × 高 ÷ 1000` 计算升数。
- 页面读取内置 Ozon 官方费率表，按莫斯科始发、目的区域、体积档和商品售价 `≤ 300 ₽ / > 300 ₽` 展示单件基础配送费；同时保留两档费率以便直接对比。
- 目的区域统一显示中文和俄文原名，支持区域筛选，并展示官方表生效日期与来源链接。页面明确提示基础配送费不包含佣金、末端附加费及越库费用。
- 验证：`pnpm build`、`cargo check --locked` 与正式 `build-tauri-release.cmd` 均通过。Release 已覆盖唯一根目录入口 `Ozon ERP.exe`，文件大小 `32,615,424` bytes，SHA-256 `46C65FF98D0AE4FAC33C96F950D04D1F8A174F5B24EE296C9F94F78A033D38AA`；程序已启动且 Responding。

## 2026-09-22：竞品店铺拆解与飞书同步

- “营销与洞察”新增“竞品店铺拆解”：可导入 Ozon 店铺 `.xlsx`，自动识别首个工作表并按“店铺名称 + SKU”新增或更新，原始数据保存在当前店铺数据库的 `competitor_shop_imports` 与 `competitor_shop_products`。
- 商品卡片集中展示链接、图片、类目、履约方式、售价、销量、销售额、增长率、毛利率、曝光、访问、加购/下单转化、退货取消、评分与重量；广告费估算按销售额乘广告费占比计算，并支持将单品加入选品资料库。
- 新增“同步当前店铺到飞书”按钮，复用系统设置中的飞书 App ID、App Secret、App Token 与商品 Table ID；缺少的竞品字段会自动创建。
- 飞书记录以“数据类型=竞品 + 竞品店铺 + SKU”作为更新键，同一店铺重复同步会更新原记录，不会覆盖普通自有商品记录。同步只在用户点击按钮时发生，不在导入或启动时自动向外部发送数据。
- 已通过竞品解析单元测试（1 项）、`pnpm build`、`cargo check --locked` 与正式 `build-tauri-release.cmd`。Release 已覆盖唯一根目录入口 `Ozon ERP.exe`，文件大小 `32,906,240` bytes，SHA-256 `C34CECADEBA7E2185CA5F6780258812BDDF8FF37261B9C9B775A0F24BA556D99`；程序已启动且 Responding，根目录未保留多余的 `ozon-analytics-next.exe`。

### 竞品卡片与链接修复

- 修复竞品页样式类与旧“竞品跟踪”页面全局样式重名导致卡片被强制压成三列的问题；所有样式改为页面级作用域，商品改成单列宽卡片，指标在宽屏四列、小屏两列显示。
- 卡片补齐 Excel 已导入的销售额增长、搜索曝光、搜索加购、平均折扣、促销销量占比、曝光下单、卖家类型、销售方式与上架时间等字段，不再用横向溢出隐藏数据。
- Seerfar Excel 的图片列实际为 `IMAGE("URL")` 公式，导入和读取时会提取其中的 HTTP(S) 地址；已有缓存无需重新导入即可恢复图片。失效图片显示明确占位。
- “打开商品”不再复用仅允许 1688 域名的采购链接命令，改用独立的 HTTP(S) 商品链接校验与系统浏览器打开命令，并在页面展示具体失败信息。
- 验证：读取原始 `Seerfar-Shop-4971118.xlsx` 确认图片公式与 Ozon 商品 URL；竞品解析单元测试、`pnpm build`、`cargo check --locked` 和正式 `build-tauri-release.cmd` 均通过。唯一根目录入口 `Ozon ERP.exe` 为 `32,943,104` bytes，SHA-256 `0A2E478DC111D44896EBEC12116639C442FBF0DF29AD3951332CAFF0E3776BBA`，程序已启动且 Responding。

### 竞品飞书目标表独立配置

- 修复竞品同步错误复用全局“商品表 Table ID”造成 `1254041: TableIdNotFound` 的问题。
- 竞品页增加独立“飞书目标多维表格”输入框，支持直接粘贴完整飞书链接，自动解析 `/base/` 后的 App Token 与 `table=` 后的 Table ID；`view=` 参数不会进入 API 路径。
- 当前指定目标为 `IxeZbgbIIaJjPqsetkXcxDMjnXc / tblbO9mtOJ22kCcf`。目标链接按当前店铺数据库保存，App ID 与 App Secret 继续复用系统连接设置。
- 验证：链接解析与竞品解析测试共 2 项通过，`pnpm build`、`cargo check --locked` 和正式 `build-tauri-release.cmd` 均通过。唯一根目录入口 `Ozon ERP.exe` 为 `32,709,632` bytes，SHA-256 `CE7BCFCABF1B5B92D815CFD9C56FA9DA73330D2031F0A0D4F7BBB3C5C112DFBB`，程序已启动且 Responding。

### 飞书 403 权限诊断

- 竞品目标表增加“测试权限”按钮，先验证当前 App ID/App Secret 获取的租户令牌是否能读取目标表字段，再允许用户决定是否执行真实同步。
- Feishu HTTP 非 2xx 响应会读取并展示响应体中的平台错误码和消息；遇到 HTTP 403 时明确提示检查多维表格记录/字段读写权限、发布应用版本，并将应用加入目标表的协作者或高级权限。
- 验证：竞品测试 2 项、`pnpm build`、`cargo check --locked` 与正式 `build-tauri-release.cmd` 均通过。唯一根目录入口 `Ozon ERP.exe` 为 `32,715,264` bytes，SHA-256 `485BEE3DB15487741CEBB0D05A455C13B7B7944E71B8C086168FF6D88941A7B7`，程序已启动且 Responding。

### 竞品飞书字段适配

- 按用户现有“宜春-产品利润测算表”结构调整竞品同步映射：`品名`写入 Ozon 商品链接，`包装重`写入 Excel 产品重量（kg）。
- 不再自动创建或写入重复用途的`产品链接`与`重量kg`字段；再次同步同一竞品店铺时按现有同步键更新记录。
- 验证：竞品测试 2 项、`pnpm build`、`cargo check --locked` 与正式 `build-tauri-release.cmd` 均通过。唯一根目录入口 `Ozon ERP.exe` 为 `32,714,240` bytes，SHA-256 `55BFB90501CECB6D3EAEAB437D48FC7506760EA341F5B806FD500795710C4D7D`，程序已启动且 Responding。
# 2026-09-23：独立价格、Ozon 补贴与跨境利润监控

- 新增“价格与利润监控”独立页面，统一适配本土店和跨境店，读取 Seller API `/v5/product/info/prices` 中的前台营销价、卖家促销价与设置原价。
- 最终定价按“促销价与原价取较低有效值”计算；Ozon 补贴金额为最终定价减前台价，补贴比例为补贴金额除以最终定价，负补贴归零。
- `product_price_cache` 向后兼容增加 `marketing_price` 字段，保留接口原始 JSON；旧店铺数据库在首次打开模块时自动迁移。
- 修正前台价来源：新版 `/v5/product/info/prices` 已不再返回买家前台价，因此读取时额外调用 Premium Pro `/v1/product/prices/details`，以 `customer_price.amount` 作为唯一前台价、以 `price.amount` 作为促销价。接口无权限或未返回时保持空值并提示，禁止用卖家价回退冒充前台价。
- 跨境利润扫描优先处理成本、头程、包装尺寸、重量完整的商品。按当前店铺汇率将定价换算为人民币，并复用既有跨境运费阶梯。
- 单件利润口径：最终定价 - 采购成本 - 广告 10% - `(采购成本 + 贴单费 + 运费) × 3%` - 运费 - 平台佣金 - 物流佣金 2% - 贴单费 2 元。人民币售价大于 134 元时平台佣金 15%，否则 13%。
- 扫描结果写入店铺独立数据库缓存，支持全量刷新、选择商品刷新和可配置利润率预警线；资料不完整的商品显示缺失项，不参与错误利润预警。

## 2026-09-23：价格全量扫描响应性优化

- 全量及选中商品扫描改为每批 5 个 SKU 分次调用，批次间刷新已处理、成功、失败进度；可在当前批次结束后停止，已写入的缓存不回滚。
- 价格接口遇到 429 不再在单次调用内长时间等待重试，并设置 25 秒单请求超时。扫描发现限频、认证或权限错误时停止后续批次，避免连续无效请求。
- 验证：`pnpm build`、`cargo check --locked`、`cargo test --locked price_intelligence`（3 项通过）、正式 `build-tauri-release.cmd` 均成功。根目录唯一启动器 `Ozon ERP.exe` 已覆盖为 Release 产物（32,973,824 bytes；SHA-256 `B37ECED90A793DA907A2665C4E88DF264E535495E4382C0A026B7CDF5BB75BBD`），进程启动后 Responding。未执行带真实 Ozon 账号的全量扫描或页面可见验收。

## 2026-09-23：跨境人民币显示与首次价格同步加速

- 跨境店的前台价、促销价、设置原价、最终定价和 Ozon 补贴金额统一显示为人民币；原始价格为 RUB 时按当前店铺汇率换算，原始价格为 CNY 时不重复换算。利润计算同样按原始币种判定。
- 打开页面只从店铺本地数据库读取缓存；“扫描未缓存商品”仅请求未同步过的 SKU，已有缓存不会在每次启动或再次点击时重复请求。需要更新已有商品时使用“更新所选”。
- 首次同步改为每批最多 25 个 SKU 调用 Seller 批量价格接口和批量 Price Details 接口，正常情况下每批最多 2 次价格 API 请求，而非逐 SKU 两次。瞬时接口故障不会写入不完整缓存，可重试；Price Details 权限拒绝时仅缓存可读取的卖家价格，前台价继续留空。
- 验证：`pnpm build`、`cargo check --locked`、`cargo test --locked price_intelligence`（3 项通过）、正式 `build-tauri-release.cmd` 均通过。根目录唯一启动器 `Ozon ERP.exe` 已覆盖，大小 33,003,520 bytes，SHA-256 `A4DE55F5036CC4E1CBEBA5FB38879A20BACE91B3F6A00AC480EBFC31ECA0388A`，与 Release 产物一致；启动后进程 Responding。未使用真实账号执行批量 API 或完成页面可见验收。

## 2026-09-23：更新所选商品时的界面响应

- 价格刷新命令改为异步派发到后台阻塞线程，避免 Seller API 等待和 SQLite 写入占用界面事件循环；店铺状态在任务启动时固定为快照。
- “更新所选”每批最多 5 个 SKU，进度条在首批请求前绘制，并允许在当前批次结束后停止。未缓存商品的首次批量扫描仍按每批最多 25 个 SKU 执行。
- 每批只改写本批 SKU 的利润快照，不再重写整店所有商品的快照。
- 验证：`cargo check --locked`、`cargo test --locked price_intelligence`（3 项通过）、`pnpm build` 和正式 `build-tauri-release.cmd` 均通过。根目录唯一启动器 `Ozon ERP.exe` 已覆盖为 Release 产物（33,136,640 bytes，SHA-256 `9E97B736C0E77CCFFC6171509C205049EE1D4794A4F3CF9712160F5E30189AC8`），进程启动后 Responding。尚未用真实 Seller 账号完成“更新所选”的可见验收。

## 2026-09-23：跨境费用独立计算与本土口径隔离

- 根据用户审核后的公式，将跨境阶梯运费与头程拆开：人民币最终定价和有效重量齐全即可计算跨境运费；总运费仅在头程有值时为“跨境运费 + 头程”。缺头程或包装尺寸不再隐藏已可计算的跨境运费。
- 广告费、平台佣金、物流佣金按最终定价独立显示；货损仍需采购成本与总运费；完整利润仍需采购成本、总运费及货损。包装体积不参与现有按重量计费公式，不再作为利润计算门槛。
- 本土店不调用跨境运费阶梯，页面明确其物流费用应使用本土实际结算口径，不将跨境估算当作本土物流费。低利润预警与其他缺失项可同时显示。
- 新增回归测试覆盖“有售价和重量、缺头程时仍显示跨境运费”。`cargo check --locked`、`cargo test --locked price_intelligence`（4 项通过）、`pnpm build` 与正式 `build-tauri-release.cmd` 均通过。根目录 `Ozon ERP.exe` 已覆盖为 Release 产物（33,137,152 bytes，SHA-256 `33D3381E8B8FBD0D3CFCB38EA47DDD3E4C8B29A2CA6A82A8398DCDF7A6A9A2E8`），进程启动后 Responding。未用真实店铺进行页面可见验收。

## 2026-09-23：跨境运费即全部运费

- 根据用户明确确认的模型，跨境阶梯运费本身包含全部运费，价格利润监控中不再读取头程参与跨境总运费、货损、利润计算，也不再将头程视为缺失项。跨境货损为 `(采购成本 + 贴单费 + 跨境运费) × 3%`。
- 页面删除“跨境运费 + 头程”及头程展示，明确显示“跨境运费（全部运费）”。本土店仍保持独立的实际结算口径，不使用跨境阶梯。
- 以最终价 ¥95、成本 ¥22.50、重量 0.6 kg 验证：跨境运费 ¥41.57、货损 ¥1.9821、利润 ¥3.1979；即使无头程记录也可完整核算。`cargo check --locked`、`cargo test --locked price_intelligence`（4 项通过）、`pnpm build` 和正式 `build-tauri-release.cmd` 均成功。
- 根目录唯一启动器 `Ozon ERP.exe` 已覆盖为 Release 产物（33,136,640 bytes，SHA-256 `AABA3A91998840A88C2594240368487495F6A3675F478EC53BBAEBC873C0AC6A`），进程启动后 Responding。尚未完成真实店铺页面的可见验收。

## 2026-09-23：预警商品改价试算与按活动区间处理

- 价格与利润监控支持选择全部或部分低利润预警商品；按跨境店独立利润模型反推严格高于预警线的最低人民币售价，显示建议价和预计利润率。手动输入目标售价可逐项提交，自动模式按建议价批量处理，执行前均需确认。
- 执行前重新读取 Ozon 活动、活动商品及商品价格，核验商品 ID、币种和活动价格范围。目标在活动允许范围内时修改促销价；低于返回的活动最低价时取下限；高于活动最高价时逐个退出相关促销，再修改普通售价。活动列表分页不完整、冻结、价格区间或币种无法核对时拒绝自动执行。每步提交结果单独展示；Ozon 多接口调用不具备事务回滚能力。
- 不改变本土店物流及利润模型，本土店不开放该跨境利润反推入口。未对真实 Ozon 账号提交改价或退出促销。
- 验证：`cargo check --locked`、`cargo test --locked reprice_tests`（2 项通过）、`pnpm build` 与正式 `build-tauri-release.cmd` 均通过。根目录唯一启动器 `Ozon ERP.exe` 已覆盖，大小 33,140,224 bytes，SHA-256 `3B0C772B4492063236C8D47BBE95447932B045E60D6F5632580B18570A2FC7E4`，与 Release 产物一致；启动后进程 Responding。未完成价格页面的可见验收或真实 Ozon API 改价验收。

## 2026-09-23：改价试算缺少 Ozon 商品 ID 修复

- 修复商品表的空字符串 ID 遮蔽价格缓存有效 ID 的查询。打开改价试算时，仅对缺少有效 ID 的所选商品，从 Ozon 商品目录按 SKU/货号补查并缓存；匹配不唯一或接口失败时仍禁止自动改价，避免错改商品。
- 单品价格刷新也可使用价格缓存中的货号与商品 ID，避免产品表字段为空时误报缺少标识。执行改价仍会再次核对实时商品 ID、币种和促销活动。
- 验证：`cargo check --locked`、`cargo test --locked reprice_tests`（4 项通过）、`pnpm build` 和正式 `build-tauri-release.cmd` 均成功。根目录 `Ozon ERP.exe` 已覆盖为 Release 产物（33,198,592 bytes，SHA-256 `8B038872426264739B1CEB34338FD428536598367EA364BF7784F9FFC963ACF6`），启动后进程 Responding。未用真实店铺完成商品 ID 补查及改价可见验收，也未提交真实改价。

## 2026-09-23：改价过程界面响应优化

- 将促销活动查询、活动商品查询、促销商品改价、单品价格刷新、普通售价修改、利润试算与校验、利润缓存读取等耗时 Tauri 命令移至后台阻塞线程，避免 Seller API 等待、改价后的回读等待及数据库读取占用界面事件处理。
- 自动批量改价每组最多 5 件，组前统一重新核对活动，组内顺序提交，组末批量刷新价格缓存，减少重复查询。弹窗新增当前商品、已处理数量和“完成当前件后停止”；已提交的 API 步骤不自动回滚，仍逐项记录结果。
- 验证：`cargo check --locked`、`cargo test --locked`（194 passed、5 ignored）、`pnpm build` 与正式 `build-tauri-release.cmd` 均通过。根目录原 `Ozon ERP.exe` 已覆盖（33,447,936 bytes，SHA-256 `CE282742DF995404B4D71C765D9BB799B6DA61983F2782DF195EE2720778ACDA`），与 Release 产物一致；启动后进程 Responding。未以真实店铺执行批量改价或完成页面可见验收。

## 2026-09-23：拉取最新版后的正式启动器重建

- 基于本地 `main` 提交 `2d4a519`，通过 `desktop-next/scripts/build-tauri-release.cmd` 构建内嵌前端的 Release EXE，并复制到根目录 `ozon-analytics-next.exe`。
- `cargo check --locked` 和 `pnpm build` 通过。完整 Rust 测试在沙箱中为 193 passed、1 failed、5 ignored；唯一失败的 Windows DPAPI 测试在正常用户环境单独复测通过，属于沙箱权限差异。
- Release 与根目录 EXE 大小均为 33,458,176 bytes，修改时间均为 `2026-09-23 20:36:43`，SHA-256 均为 `323DB45FE2AE31052CF6C346067ECD5CB15E4904550D8E02C841AD7D1BC60265`。
- 根目录启动器已启动，进程 Responding。可见窗口的文档地址为 `http://tauri.localhost/`，已加载“价格与利润监控”页面。验收时页面已有正在执行的改价流程，未触碰该流程，也未对真实改价结果作验证。

## 2026-09-23：清理多余旧版启动入口

- 保留当前根目录 `ozon-analytics-next.exe` 和正式构建产物 `desktop-next/src-tauri/target/release/ozon-analytics-next.exe`；两者大小均为 33,510,400 字节、SHA-256 均为 `D23DC7F0C316EC8A8916A2C76F49C840BF0474A879FA7873ECDC8A4C101BCE64`。
- 删除启动旧 Python 版的 `run_app.bat`、`run_debug.bat`，并将 README 启动说明指向当前根目录 EXE。旧 Python 源代码和构建脚本保留供迁移核对。
- 删除 `release/` 中 2026 年 8 月的旧便携 EXE（含重复副本）、便携 ZIP、旧 Setup EXE，以及 `target/release/bundle/nsis/` 中旧安装包；这些文件均非当前 2026-09-23 Release 产物。
- 删除桌面和开始菜单中指向 `D:\Users\Windows\AppData\Local\Ozon Analytics\ozon-analytics-next.exe` 旧安装目录的两个 `Ozon Analytics` 快捷方式。旧安装程序本体与业务数据未删除，避免直接破坏卸载结构或误伤数据。上述删除为文件系统删除，未提供回收站恢复。

## 2026-09-23：竞品店铺 Seerfar 可见面板补全试验

- 核对用户提供的 `Seerfar-Shop-4918548.xlsx`：13 条商品记录，店铺 `529GHKJ`，SKU 均与 Ozon 商品链接的 ID 对应。现有 Excel 导入已在默认本土店数据库形成 13 条商品记录。
- “竞品店铺拆解”新增单品 `Seerfar 补全` 入口，打开浏览器时附加 90 秒一次性令牌；本机仅监听随机 `127.0.0.1` 端口，并校验令牌、SKU 与商品链接 ID 后保存。浏览器辅助扩展源码位于 `desktop-next/seerfar-bridge/`，需用户自行安装与授权。只读取网页 DOM 可见的 Seerfar 字段，无法读取其他扩展私有存储、跨源 iframe 或封闭 Shadow DOM。
- 插件实际售价、重量、体积、类目、库存、卖家、上架日期及商品图独立保存到 `competitor_shop_seerfar_capture`，不覆盖 Excel 售价或其他原始字段。前端独立显示补全结果及采集时间；未收到数据时提示超时，不将缺失字段写为零。
- `cargo check --locked`、`cargo test --locked competitor_capture::tests`（2 项通过）、`pnpm build`、`desktop-next/scripts/build-tauri-release.cmd` 均通过。Release 与根目录 `ozon-analytics-next.exe` 均为 33,568,256 bytes，修改时间 `2026-09-23 22:43:58`，SHA-256 均为 `D6C9CBB133E41EAA172A0A0E7C75E9395F695620256A93637FE5D8848F685F5C`。
- 用户截图证实 Ozon 商品页面可打开且 Seerfar 面板可见；但默认本土店数据库的真实回传记录仍为 0 条。辅助扩展的安装状态尚未核实，未完成真实浏览器到 ERP 的端到端验收。上一轮尝试桌面可见验收时用户按 Escape 停止 Computer Use，故不能声称正式程序 UI 或真实采集已验收。

## 2026-09-24：拉取更新后的正式启动器重建

- 对当前提交 `32f1bfb` 执行 `cargo check --locked`、`cargo test --locked`（197 passed、5 ignored）及 `pnpm build`，均通过；再用 `desktop-next/scripts/build-tauri-release.cmd` 完成正式 Release 构建。
- 将 Release 产物覆盖到唯一用户入口 `Ozon ERP.exe`，未新增根目录第二份 ERP EXE。两者均为 33,557,504 bytes，SHA-256 均为 `EAF2B4858776C4597D333A54CAC2952456BCD221345DCD1B0C5FDF680F446831`。
- 可见验收：启动后 Ozon ERP 窗口正常加载「价格与利润监控」，Web 内容地址为内嵌 `http://tauri.localhost/`，并非开发服务器 `localhost:1420`。未运行真实 Ozon 改价或数据同步。
- 清理核对：根目录只有 `Ozon ERP.exe` 这个 ERP 启动器；`competitor-collector.exe` 是独立竞品采集工具，构建目录 EXE/旧安装包是产物而非额外启动器。因此没有安全可确认的旧 ERP 启动器需要删除，本次未删除文件。

## 2026-09-24：Seerfar 补全扩展的慢加载兼容性

- 浏览器辅助扩展允许面板使用全角 `SKU：` 标签；监听 DOM 文本变更，并每 2 秒重试一次，以覆盖面板先渲染容器后填充文字、以及开放式 Shadow DOM 未触发页面观察器的情形。等待时长与本机一次性接收窗口统一为 90 秒。仍不读取跨源 iframe、closed Shadow DOM 或其他扩展的私有数据。
- 新增 `seerfar-bridge/content.test.cjs`：验证全角 SKU 标签可回传字段，且不匹配的 SKU 不回传。`node --test` 2 项通过；`cargo check --locked`、`cargo test --locked competitor_capture::tests`（2 项通过）、`pnpm build` 及正式 `build-tauri-release.cmd` 均通过。
- Release 产物 SHA-256 为 `D486E5BA44B34A64979A3BF08EB8B3A483F5E5877F139B06E2462CE318BBFBB7`。旧 `Ozon ERP.exe` 进程仍在运行，正常关闭请求未生效；为避免丢失用户未保存工作，本轮尚未强制结束进程、覆盖根目录入口或完成新版启动器可见验收。等待用户退出软件后继续交付。
- 已安装的浏览器扩展不会随 ERP 启动器自动更新，需用户在 Chrome/Edge 扩展管理页手动重新加载。真实 Seerfar 面板采集到 SQLite 的端到端流程仍待验收。
- 用户退出旧版后，已将正式 Release 产物覆盖根目录唯一用户入口 `Ozon ERP.exe`。两者均为 33,557,504 bytes，SHA-256 均为 `D486E5BA44B34A64979A3BF08EB8B3A483F5E5877F139B06E2462CE318BBFBB7`。启动后主界面“经营总览”加载正常，Web 地址为内嵌 `http://tauri.localhost/`。继续导航至“竞品店铺拆解”时检测到用户正在操作窗口，按 Computer Use 安全流程停止自动输入；该页面与真实 Seerfar 回传未作可见验收。

## 2026-09-24：Seerfar 采集失败可见诊断

- 用户已在 Chrome 为 `127.0.0.1` 与两个 Ozon 域名开启访问权限，但仍反馈无反应、无回填。本机只读核对：默认本土店数据库有 97 条竞品商品、跨境店 36 条、另一店 0 条；三个数据库的 `competitor_shop_seerfar_capture` 记录均为 0。现有信息尚不足以判定是采集标记丢失、面板解析失败还是本机回传失败。
- 浏览器辅助扩展在识别到 ERP 一次性采集链接时于 Ozon 页面右上角显示状态条，分别提示等待面板、SKU 不一致、售价未识别、回填中、本机错误和成功；普通商品页不显示。状态条只写本地 DOM，不上传额外数据。扩展需在 `chrome://extensions` 手动重新加载后生效。
- `node --test desktop-next/seerfar-bridge/content.test.cjs` 2 项通过；`cargo check --locked`、`cargo test --locked competitor_capture::tests`（2 项通过）、`pnpm build` 与正式 `build-tauri-release.cmd` 均通过。新 Release SHA-256 为 `F9FBB7A983DE5772CFE86ABEAFF7AB3EE086EF43F6FFB5B927F6C43028FD6358`。
- 此轮未修改 ERP 本体源码；旧 `Ozon ERP.exe` 仍在运行，未强制关闭、未覆盖根目录 EXE。待用户保存并退出后按交付规则覆盖与验收；真实 Seerfar 端到端回传仍未验收。
- 用户随后关闭 ERP 后，已覆盖根目录唯一入口 `Ozon ERP.exe`；正式产物与根目录均为 33,557,504 bytes、SHA-256 `F9FBB7A983DE5772CFE86ABEAFF7AB3EE086EF43F6FFB5B927F6C43028FD6358`。启动后确认主界面从内嵌 `http://tauri.localhost/` 加载，且可见“竞品店铺拆解”导航入口；进一步点击时用户按 Escape 停止 Computer Use，故未执行该页面的可见验收或真实采集验收。

## 2026-09-24：Seerfar 面板可见却采集超时的读取修正

- 用户截图同时显示 ERP 的“等待超时”及 Ozon 商品页右上角由本扩展产生的“采集超时”状态条，页面上 Seerfar 面板和目标 SKU、实际售价肉眼可见。由此确认 ERP 已发起采集、扩展已识别一次性链接；故障在面板 DOM 读取阶段，不能再归因于扩展未安装或网站访问权限。
- 扩展优先扫描同页可见 `innerText` 中目标 SKU 与“卖家实际售价”，并将祖先搜索深度由 9 层扩至 24 层、放宽文本长度限制；仍严格核对商品 SKU，避免误把别的商品数据回填。超时提示区分目标 SKU 不匹配、字段识别失败以及售价标签不在可读取 DOM（可能为其他扩展的隔离 iframe 或封闭 Shadow DOM）。不尝试跨越浏览器隔离边界。
- 扩展测试 4 项通过（含深层 DOM、分支文本与错误 SKU），`cargo check --locked`、`cargo test --locked competitor_capture::tests`（2 项通过）、`pnpm build` 和正式 `build-tauri-release.cmd` 均通过。新 Release SHA-256 为 `02890B9CBD69EA4FF61CFD3BC170AE368C5A30E22354AC532025D1798333B53F`。
- 当前 ERP 进程仍在运行，本轮未强制关闭或覆盖根目录 `Ozon ERP.exe`；浏览器扩展源码可经 `chrome://extensions` 手动重新加载立即测试。待用户关闭 ERP 后完成根目录 EXE 覆盖与可见验收。真实 Seerfar 数据回填尚未确认成功。
- 用户关闭 ERP 后，已将正式 Release 覆盖根目录唯一用户入口 `Ozon ERP.exe`；根目录与 Release 产物均为 33,557,504 bytes、SHA-256 `02890B9CBD69EA4FF61CFD3BC170AE368C5A30E22354AC532025D1798333B53F`。启动后“经营总览”正常加载，Web 内容地址为内嵌 `http://tauri.localhost/`，不是开发服务器。此轮未执行真实 Seerfar 补全；Chrome 辅助扩展仍需手动重新加载，并以实际回填结果验收。

## 2026-09-24：Seerfar 同 SKU 误报修正

- 用户截图中商品页与 Seerfar 面板都显示 SKU `4753186677`，但扩展报告“找到售价标签，未找到匹配的商品 SKU”；这是可见文本解析失败，不能视为真实 SKU 不同。ERP 顶部当时显示的卡片是另一商品，不能据此判断这次请求的目标商品。
- 扩展读取时剔除零宽字符，兼容 SKU 标签与数字之间的换行、全角冒号及分支文本；保留目标 SKU 精确核对，错误 SKU 不发送至本机接收端。新增 2 项测试，总计 6 项通过。`cargo check --locked`、`cargo test --locked competitor_capture::tests`（2 项通过）、`pnpm build` 及正式 `build-tauri-release.cmd` 均通过。
- 正式 Release SHA-256 为 `A5E12FC4CC82D5BC17BFB8DCDFE207A2AA680F5F6C453FBC1C2422C630B3DD3A`。根目录 `Ozon ERP.exe` 仍在运行，未强制关闭或覆盖；浏览器扩展可在 `chrome://extensions` 手动重新加载后测试。真实 Seerfar 回填仍待验收。

## 2026-09-24：竞品飞书同步按筛选勾选及包装尺寸映射

- 审计发现竞品数据库只保存 Excel 首条图片 URL、Seerfar 采集只保存页面 `og:image` 一条 URL，没有本地批量下载图片。商品卡图片加懒加载，避免列表打开即请求所有图片；飞书“图片链接”仍仅写一条 URL，不传图片二进制。
- 竞品页加入售价和销量的独立或组合区间筛选、匹配数量、逐个勾选/勾选当前筛选结果/清空勾选；飞书按钮仅在有勾选时启用，提交前显示数量并确认。后端要求明确的商品 ID 集合、核对所选商品属于当前店铺，不再默认同步整店。
- Seerfar `dimensions_mm` 按长宽高次序换算为厘米，分别写到飞书“包装长/包装宽/包装高”数值列；无有效尺寸则不填。包装重优先用 Seerfar 克重换算为千克，否则沿用 Excel 重量。既有“品名”仍写商品链接。新增尺寸解析测试。
- `cargo check --locked`、`cargo test --locked competitor_shop::tests`（2 项通过）、`pnpm build` 均通过。正式 Release 构建通过，但随后补充了“重新导入时清空勾选”的前端改动，需重新执行正式构建。用户当前正在运行根目录 `Ozon ERP.exe`，未强制结束或覆盖，也未向飞书实际发送任何数据；可见验收与正式覆盖待关闭 ERP 后完成。
- 补充改动后已重新执行正式 `build-tauri-release.cmd`，构建成功；最终 Release SHA-256 为 `B25C61D8B70C57726BF951223B63D9D4F2D0763ECA91DA2858EE4EBF4A5C42E5`。根目录旧 ERP 进程仍在运行，保持未覆盖状态，等待用户保存并关闭后再覆盖和可见验收。
- 用户确认关闭后，核实旧 ERP 进程已退出；正式 Release 覆盖根目录唯一入口 `Ozon ERP.exe`，两者 SHA-256 均为 `B25C61D8B70C57726BF951223B63D9D4F2D0763ECA91DA2858EE4EBF4A5C42E5`，根目录文件大小 33,536,000 bytes。启动根目录入口后，“经营总览”页面可见并加载本地缓存数据。未实际进入“竞品店铺拆解”执行筛选，也未向飞书发送记录；真实 Seerfar 尺寸回填与飞书列映射仍待实际数据验收。

## 2026-09-24：经营总览自选日期与 9 月 22 日数据差异核查

- 默认本土店只读核查：`sales_daily` 2026-09-22 共 85 个 SKU、279 件、698,315 ₽，均来自 Seller Analytics API；`ad_daily` 当日 27 条活动级汇总（`sku=''`）合计 34,099.58 ₽，最后更新于本地 `2026-09-24 05:40:22`。ERP 趋势图正是对这些字段逐日求和，不是图表绘制误差。
- Ozon 后台截图同日“按售价计算”合计 304,236 ₽、“按最低价格计算”合计 695,273 ₽；其中 GJYB001-YELLOW 的最低价格金额 75,168 ₽ 与本地 Seller API `revenue` 完全一致（27 件）。据此现有 ERP `revenue` 与后台最低价格口径高度一致，而不能标成实际售价口径；总差 3,042 ₽ 与件数 277/279 的差异仍需在平台同一快照下核对，未擅改历史数据或利润公式。
- 广告后台截图 34,102.48 ₽ 与本地 API 快照相差 2.90 ₽；本地使用 27 条活动级日统计，总和已核对，并未同时加上 SKU 级数据造成重复。截图时间晚于本地快照，可能是平台对历史花费的后续调整；没有再次读取平台同一时点的原始 API 响应，不能断言具体是哪一条活动变化。
- 经营总览趋势区增加自选起止日期，快捷 7 天/30 天/月份保留；选定日期驱动仪表盘从本地缓存查询该区间，不自动触发 API 同步。自选范围限定在经营总览，不影响订单和广告页面原有日期范围。`pnpm build`、`cargo check --locked`、`cargo test --locked competitor_shop::tests`（2 项）已通过；最终范围隔离调整后需重新正式构建。当前用户仍在运行 `Ozon ERP.exe`，不强制结束，待用户关闭后覆盖及可见验收。
- 范围隔离调整后已通过正式 `build-tauri-release.cmd`，最终 Release SHA-256 为 `870589987F2FAA12A04B72927965831E84EF95E7C5987872C284C9C766E0F526`。当前根目录旧 `Ozon ERP.exe` 仍在运行（PID 25832），未覆盖或声称用户已看到新日期控件。
- 用户确认关闭后，核实旧 ERP 进程已退出；已用正式 Release 覆盖根目录唯一入口 `Ozon ERP.exe`，文件大小 33,536,000 bytes，入口与 Release 的 SHA-256 均为 `870589987F2FAA12A04B72927965831E84EF95E7C5987872C284C9C766E0F526`。从根目录入口启动后，经营总览与趋势区自选起止日期控件可见，本地缓存数据正常加载；未执行平台重新同步或修改历史数据。
- 2026-09-28 Ozon 促销接口迁移：按用户提供的 Ozon 官方公告截图，活动参与商品和候选商品查询切换到 `/v2/actions/products`、`/v2/actions/candidates`；活动商品价格/加入使用 `/v1/actions/products/update`（SKU、Money），优惠码强制移出使用 `/v2/actions/products/deactivate`。`/v1/actions` 活动目录在公告未列迁移，继续保留。商品列表按 `limit=100`、`last_id` 分页并拒绝不完整列表；Money 价格字段转数值供现有界面使用。普通活动不再走旧的强制移出接口，利润监控若目标高于活动上限且不是优惠码则阻止自动执行，以免普通售价先改而活动仍生效。促销页按币种显示价格。`cargo check --locked`、Rust 相关测试（含新增 v2 Money 用例）和 `pnpm build` 通过；正式 `desktop-next/scripts/build-tauri-release.cmd` 通过，Release SHA-256 `D4854E192AFAD1299AE5A213A8389CCA627685C6E2FF7312FF6EB194243A34C2`。根目录 `Ozon ERP.exe` 仍在运行（PID 32948），未强制关闭或覆盖；真实店铺写操作未执行，接口字段和平台返回仍需实际只读/受控验收。

## 2026-09-28：弹性促销超过上限时的改价提交

- 原因：上次接口迁移将所有非优惠码活动一律禁止自动退出。实际新版活动接口对“弹性加速/库存折扣”允许通过 `/v1/actions/products/update` 传入高于活动上限的 `action_price`，由平台自动移出；截图中的 `WZW001-forest-10` 因被一刀切拦截，提交按钮灰置。
- 改为仅对已识别的弹性加速/库存折扣使用价格更新退出，并要求响应 `deactivated_product_ids` 包含该商品才确认成功。未知活动仍阻止；多个活动价格上限不一致且不能同时退出时仍阻止；普通售价先更新、再尝试退出，第二步失败明确提示普通售价已提交但活动可能仍生效。未对真实商品执行写入。
- `cargo check --locked`、`cargo test --locked seller_api_error_tests::promotion_v2_money_and_response_shapes`、`pnpm build` 与正式 `desktop-next/scripts/build-tauri-release.cmd` 均通过。正式 Release、根目录 `ozon-analytics-next.exe` 和用户入口 `Ozon ERP.exe` 的 SHA-256 均为 `D270486C38A342C3123E6C8518BFE16EA6BA8BC5C97F935C34EA1BBC6300761D`，大小均为 33,538,560 bytes。启动 `Ozon ERP.exe` 后可见价格与利润监控页面，Web 内容 URL 为 `http://tauri.localhost/`（内嵌前端）。尚未在真实店铺执行改价，也未确认平台对目标商品返回的退出状态。

## 2026-09-28：促销退出复核与采购单样式对齐

- `WZW001-forest-10` 的普通售价 ¥117.72 有两次平台确认记录，但前一步截图的促销退出报错是本地商品 ID 到 SKU 映射失败；普通售价确认不代表促销已退出。此前已改用新版活动商品列表取得 SKU 映射，本次不对真实商品执行写操作，也不宣称平台已确认退出。
- 采购单 Excel 导出按用户提供的 `CG-2026092802-工具腰包.xlsx` 对齐为 A–V 22 列：第一行大标题，第二行分组表头、蓝色箱数与黄色数量/金额，明细从第三行开始，随后合计和经办人行；保留数值及总价、数量、重量、体积、密度公式，并设置字体、列宽、行高、边框与横向单页宽打印。图片列仍保留原始图片链接，没有把远程图片嵌入工作簿。
- `cargo check --locked`、`cargo test --locked purchase_orders::tests::creates_xlsx_with_formulas` 与 `pnpm build` 通过。正式构建及启动器覆盖状态见本节后续记录。
- 用户确认关闭后，核实旧 `Ozon ERP.exe` 进程已退出。正式 `desktop-next/scripts/build-tauri-release.cmd` 构建通过，Release、根目录 `ozon-analytics-next.exe` 和 `Ozon ERP.exe` 均为 33,571,840 bytes，SHA-256 均为 `03D5308B09900A998317405B8D9FA814AD03AA895F8351B5ADCE36A5DCC28F1A`。从根目录入口启动成功（PID 20536）；未进行可见界面验收，也未对真实店铺执行促销退出。

## 2026-09-28：发货装箱单上传飞书按文件夹归档

- 原上传逻辑把 Excel 装箱单与 PDF 箱唛直接放进配置的“发货装箱单”父文件夹。现改为以装箱单 Excel 文件名（去除扩展名）命名子文件夹，先分页查找同名文件夹并复用，未找到再创建；两份文件上传至该子文件夹。文件夹列表不完整、创建失败或缺少 token 时明确报错，不回退到父文件夹，避免无声混放。
- 上传成功信息显示飞书子文件夹名。原有历史文件不会自动搬迁；再次上传同一份装箱单时复用文件夹，但文件本身仍会重新上传。按飞书云空间列出文件夹及创建文件夹 API 实现，未在真实飞书云盘执行写入验收。
- `cargo test --locked packing::tests` 四项通过，`cargo check --locked`、`pnpm build` 通过。正式 Release 构建及根目录启动器覆盖状态见后续记录。
- 正式 `desktop-next/scripts/build-tauri-release.cmd` 构建通过。用户打开的 ERP 进程已自行退出；关闭了上一轮由本任务启动的隐藏验收进程后，根目录两个入口均由正式 Release 覆盖。Release、`ozon-analytics-next.exe`、`Ozon ERP.exe` 均为 33,399,808 bytes，SHA-256 均为 `720BC68AB015464F10C16A04AC18D3751E279ECB791939C245DB19BBD6E674FD`。根目录 `Ozon ERP.exe` 启动检查成功，随后关闭本任务测试进程；未进行可见界面或真实飞书上传验收。
## 2026-09-28：拉取 GitHub 更新并重建启动器

- 从 `origin/main` 快进两个提交至 `bc62327`，拉取前工作区干净；更新包括 Seerfar 浏览器桥接、竞品店铺、采购单、装箱单、促销及经营总览代码。
- `cargo check --locked`、`cargo test --locked competitor_shop::tests`（2 项）、`node --test seerfar-bridge/content.test.cjs`（6 项）及 `pnpm build` 均通过。Vite 仍提示部分代码包超过 500 kB。
- 使用 `desktop-next/scripts/build-tauri-release.cmd` 正式构建，已覆盖根目录 `ozon-analytics-next.exe`。Release 与根目录启动器均为 33,411,072 bytes，SHA-256 均为 `7349B7E986078F97C59D8B80965379BFF4125D612397E636C06D831DBBD96F40`。本轮未执行可见界面验收，也未执行真实平台写入。

# 2026-09-29 · 供应单箱式货位分配

- 在“约仓计划 → 供应单预约”增加“指定货位”。按 Ozon 当前供货的 SKU 数量和用户填写的每货位件数生成箱式货位，余数单独成箱，支持逐箱修改 SKU 和件数。
- 提交前逐 SKU 校验分配总量与平台供应单一致，并限制每次最多 30 箱；提交到 `/v1/cargoes/create`，写请求不自动重试，明确提示替换该供货已有货位。
- 验证：`cargo check --locked`、`cargo test --locked`（199 通过、5 忽略）、`pnpm build` 均通过。使用 `desktop-next/scripts/build-tauri-release.cmd` 构建 Release，覆盖根目录 EXE；两者大小均为 33,613,312 字节，SHA-256 均为 `E4863B93850C1C1D2B904B57FC77ADB53536835D32197A9D201F7F8C7B79709D`。
- 已启动根目录 EXE，窗口加载 `http://tauri.localhost/` 内嵌前端。约仓页面可见交互与 Ozon 真实货位提交尚未验收：界面检查时用户正在操作窗口，未继续点击或提交真实供应单。
# 2026-09-29 · 批量集群货位

- “供应单预约 → 指定货位”改为整单读取所有集群供货。平台已有货位数随商品一同读取，已有货位默认不参与批量提交；状态未知的供货禁止勾选。
- 每个 SKU 统一填写每货位件数，批量生成全部勾选集群的货位，逐集群核对并可修改每箱 SKU 与数量。提交前按供货逐 SKU 校验总量与 Ozon 当前供应数量一致。
- 读取商品组成在后台线程中以最多 3 个并发请求进行；批量写入最多 2 个供货并发，按供货显示结果与操作 ID，查询 `/v2/cargoes/create/info` 验证平台处理状态。写请求不自动重试；已有货位的供货需显式勾选并在总确认中提示替换。
- 验证：`cargo check --locked`、`cargo test --locked`（201 通过、5 忽略）、`pnpm build` 均通过。使用 `desktop-next/scripts/build-tauri-release.cmd` 构建 Release，覆盖根目录 EXE；两者大小均为 33,758,720 字节，SHA-256 均为 `993284241BBC424C254F114F22B42CF21E3503A366DEA71D4FE7FBBCB26FB9D4`。
- 已启动根目录 EXE 并确认约仓页面从 `http://tauri.localhost/` 内嵌前端加载。当前打开的是无活动供应单的默认本土店，用户同时操作窗口，故未继续切换店铺或执行真实货位提交；批量弹窗的可见验收与 Ozon 远程处理结果仍待实际供应单验证。

## 2026-09-30 单品经营弹窗广告占比

- 在经营总览的单品弹窗中，于价格信息与 30 天趋势图之间增加“单品广告占比 · 近 30 天”。按同一 SKU、同一 30 天区间的广告花费合计 ÷ 销售额合计计算；销售额为零时显示“—”。同时展示分子和分母，并说明广告仅包含可归属该 SKU 的花费。
- 验证：`pnpm build`、`cargo check --locked`、`cargo test --locked --lib` 均通过；Rust 单元测试 201 通过、5 忽略。
- 通过 `desktop-next/scripts/build-tauri-release.cmd` 构建正式版，并覆盖根目录 `ozon-analytics-next.exe`。两份 EXE 大小均为 33,758,720 字节，修改时间均为 2026-09-30 15:03:13 +08:00，SHA-256 均为 `62DF5CBAF211E94D35028273B8E0B02757662C067D086BAD867C1AE6B2D1B7DA`。
- 启动根目录 EXE 后可见内嵌经营总览和单品弹窗，不存在 localhost 错误页；在 SKU 5246274984 的实际弹窗中看到广告占比 11.95%，广告花费 ₽3,259.55、销售额 ₽27,276，界面布局正常。

## 2026-09-30 连接设置配置导出与导入

- 在“系统设置 → 连接设置”新增配置导出与导入区，支持导出当前店铺配置包、输入 `.ozon-api.json` 路径导入、导入前确认覆盖、显示结果并即时刷新连接状态和表单。
- 沿用既有 Python/React 通用配置包及本机 DPAPI 重新加密逻辑；配置包补充本土店与跨境店汇率、税率、回款手续费。导入时校验新增数字字段并清除旧报表缓存，旧版不含这些字段的配置包仍可导入。
- 验证：`pnpm build`、`cargo check --locked`、`cargo test --locked --lib` 通过，Rust 测试 201 通过、5 忽略。
- 使用 `desktop-next/scripts/build-tauri-release.cmd` 构建正式版，覆盖根目录 EXE。两份文件大小均为 33,764,864 字节，修改时间均为 2026-09-30 17:20:25 +08:00，SHA-256 均为 `DD23E5BD164AD9CC7189DBF1668FE1DF017D1E665ADC26F11B5A5FC08ABA74CF`。
- 启动根目录 EXE，确认内嵌页面正常加载、连接设置中的导出与导入区及输入框、按钮正常显示。未对实际店铺执行导入覆盖。

## 2026-10-08 跨境广告活动批量控制与利润参数编辑

- 广告运营新增跨境店活动控制区：通过 Performance API 当前店铺完整活动清单选择活动，支持批量暂停、批量重启和一键暂停全部；执行前重新读取活动清单并确认，逐个调用既有广告写接口及回读/操作日志，汇总成功与失败；每次操作核验店铺 ID，避免切换店铺后继续写入。
- 价格与利润监控的预警线、广告费率、货损率、贴单费、佣金分界价、两档平台佣金率与物流佣金率改为当前店铺独立保存。利润、费用拆解、预警、改价建议和价格校验共用保存后的参数。阶梯跨境运费仍按现有公式估算。
- 验证：`pnpm build`、`cargo check --locked`、`cargo test --locked --lib` 通过；Rust 测试 202 通过、5 忽略。自定义广告费率影响利润和改价建议的专项测试通过。
- 使用 `desktop-next/scripts/build-tauri-release.cmd` 构建正式版，覆盖根目录 EXE。两份文件大小均为 33,851,392 字节，修改时间均为 2026-10-08 09:45:01 +08:00，SHA-256 均为 `8B00944B627C16D056B0A727896EE49A235A2E51F3099E1B696EC0BC052CC731`。
- 启动根目录 EXE，确认内嵌经营总览正常加载；在跨境店“价格与利润监控”页面可见八项参数编辑及保存按钮。广告批量控制区的真实界面尚未完成可见验收；未对真实活动执行暂停或重启。

## 2026-10-08 修复活动成员存在但缺少 SKU 时的退出失败

- 原流程已按商品 ID 确认促销成员，却要求活动列表必须返回数字 SKU；列表没有 sku 时在发出退出请求前停止。现在确认活动成员后，如果缺少 SKU，会通过 `/v3/product/info/list` 按 product_id 实时补查，严格核对唯一商品 ID 和数字 SKU；同时兼容字符串商品 ID。无法唯一核对仍停止。
- 新增回归测试覆盖活动清单缺少 SKU、顶层 SKU、sources SKU、字符串 ID、错误商品 ID、多个 SKU 与无效 SKU。`cargo check --locked`、`cargo test --locked --lib`（203 通过、5 忽略）和 `pnpm build` 通过。
- 使用 `desktop-next/scripts/build-tauri-release.cmd` 构建并覆盖根目录 EXE，两份大小均为 33,861,120 字节，修改时间 2026-10-08 09:59:33 +08:00，SHA-256 均为 `EA2B1123BC442FAF9325C18A2ECA648D22AC08B090D59971648AEF57A8E22D50`。
- 已启动根目录正式版，经营总览内嵌页面正常加载。进入相关功能验收时用户按 Escape 停止 Computer Use，未完成真实促销退出验收，未提交商品改价或退出促销操作。

## 2026-10-08 修正促销更新请求 ProductId 字段

- 用户真实 HTTP 400 返回明确指出 ActionsProductsUpdateRequest.Product.ProductId 必须大于 0。此前请求误发 sku，补查 SKU 并不能满足接口的 product_id 校验。更新请求现发送活动清单核对过的 product_id，保留 action_price 金额和币种；不再为该更新操作额外要求活动清单提供 SKU。
- 新增请求回归测试，核验 product_id、金额、币种、无 sku 字段以及无效 ID/金额拒绝。cargo check --locked、cargo test --locked --lib（204 通过、5 忽略）、pnpm build 通过。
- 使用指定 build-tauri-release.cmd 生成正式版并覆盖根目录 EXE，大小 33,851,392 字节、修改时间 2026-10-08 10:05:13 +08:00，两份 SHA-256 均为 0E0801A2C13C30FC0532E9612191DFA5624F6558DD18A723860406286A9E211C。
- 已启动新 EXE，可见内嵌价格与利润监控页面；未提交真实商品改价或退出促销，本次真实退出结果仍待 API 操作验证。

## 2026-10-08 取消提活动价退出的错误假设

- 用户实际拒绝结果 DiscountPercent must be greater or equal than 15.7561 说明高于活动上限的 action_price 被当成价格修改并按折扣规则拒绝，不能保证自动退出。此前“按弹性促销名称支持提价退出”的断言不成立。
- 调价流程改为明确调用 `/v2/actions/products/deactivate` 移出请求，不再发送高价冒充退出；旧 exit_by_price 命令明确拒绝。活动成员按 product_id 核对，移出成功响应后再次读取完整成员列表，不在列表才确认成功，否则 pending_verification 并提示人工核对。平台可拒绝非优惠码活动，界面不保证 API 一定能移出，并提供后台人工处理提示。
- 促销中心参与商品均显示申请移出按钮，接口权限/活动资格由 Ozon 返回结果决定。新增移出请求不包含活动价格的回归测试。
- cargo check --locked、cargo test --locked --lib（205 通过、5 忽略）、pnpm build 通过。正式 build-tauri-release.cmd 成功，根目录 EXE 已覆盖；大小 33,852,928 字节，时间 2026-10-08 10:12:38 +08:00，SHA-256 两份一致为 68A3F6296B5D0943306A6F53A7255A9A86542070059393E81B4FD9D108B2CBB7。
- 新正式版已启动，可见跨境价格与利润监控及商品手动调价窗口。未由代理提交真实改价或移出请求，未确认本商品实际退出成功。

## 2026-10-08 草稿商品与集群配送数量校验

- 约仓草稿结果新增商品 × 集群校验表，展示 SKU/货号/名称、集群名称与 ID、计划数量、平台可送数量、缺口、全量/部分/不可配送/数量未确认和原因。读取可用 bundle 与 restricted_bundle 明细，候选仓是替代路由而非可累加数量；读取失败和不完整分页不按零数量处理。
- 创建 Ozon 草稿时按当前店铺数据库保存准确的 SKU/集群/数量提交快照。旧草稿没有快照时清楚标明当前配货篮参考来源，只有平台明确的组成数量可用于对比；不能仅依据路由将旧草稿全部数量判为可配送。商品校验错误阻止将 FULL_AVAILABLE 推断为全量通过。
- 在平台没有集群名称时回填库存集群名称。没有路线的集群列出对应产品；NOT_AVAILABLE 路由不参与可用路线统计。单草稿时段查询发现路线数量少于计算集群数时先提示 INVALID_CLUSTERS_COUNT，避免直接漏传查询。
- 新增已有草稿 ID 只读查询入口，重启后可读取旧草稿。未创建新平台草稿，未预约或修改供应单。
- cargo check --locked、cargo test --locked --lib（206 通过、5 忽略）、pnpm build 和最终 tsc --noEmit 通过；专项测试覆盖 100 计划/60 可送/40 缺口、完全不可送、未确认、旧草稿和候选仓不重复累计。
- 使用 build-tauri-release.cmd 正式构建并覆盖根目录 EXE。大小 33,965,568 字节，修改时间 2026-10-08 11:29:59 +08:00；两份 SHA-256 一致为 8E13233981C0B381D9613B3D2350A39171805D0FD1FFC79CC672B649E16A9206。
- 启动正式版，看到约仓计划内嵌页面、已有草稿 ID 及只读查询入口。进一步读取用户草稿时用户按 Escape 停止 Computer Use，未完成真实草稿数量表验收。

## 2026-10-08：本机拉取更新与启动器重建

- 从 `bc62327` 快进两个提交至 `f9c5e6c`，恢复保留的 2026-09-28 本机构建记录。
- `cargo check --locked`、`cargo test --locked --lib`（206 通过、5 忽略）及 `pnpm build` 通过。沙箱路径解析失败后，在正常权限下完成验证；Vite 仍有大于 500 kB 的代码包提示。
- 使用 `desktop-next/scripts/build-tauri-release.cmd` 构建并覆盖根目录 `ozon-analytics-next.exe`。两份文件均为 33,975,296 bytes，修改时间 2026-10-08 22:59:17，SHA-256 均为 `371A732DB5F8DFD4E0DA06FCAEB2E60A94C6C17A9047F6E88A8E67CB6B007414`。
- 已启动根目录 EXE，并检测到 Ozon ERP 窗口。读取界面时用户按 Escape 停止 Computer Use，因此未完成内嵌页面和更新功能的可见验收。

## 2026-10-12 本土店单周经营周报

- 本土店经营周报改为周一至周日单周七项指标：销售总额、广告销售总额、销售数量、广告销售数量、广告 ACOS、TACOS、一周利润。支持上一周、下一周、最新完整周与刷新；最新完整周排除尚未结束的本周。跨境周报沿用原页面。
- 广告按日优先取店铺级缓存，无店铺级行时取 SKU 明细，避免双重计数；ACOS/TACOS 按整周分子分母计算，零分母为空。广告销售数量取既有 Performance API orders 归因订单数，界面注明并使用“单”。
- 周利润沿用月度盈亏已结算税后口径（Finance 净额减已结算商品采购/头程成本与税费、回款手续费），Finance 已含广告扣费不重复减广告费。无 Finance 或成本未齐时显示待确认，并提示缺失原因。
- 新增周日期跨月七天和逐日广告层级去重测试。cargo check --locked、两项周报 Rust 专项测试、pnpm build 通过。沙箱真实路径权限导致 EPERM/OUT_DIR，移至已批准的沙箱外运行后成功。
- 指定 build-tauri-release.cmd 正式构建成功，根目录 EXE 已覆盖并启动。大小 34,055,680 字节、修改时间 2026-10-12 14:40:19 +08:00，两份 SHA-256 均为 961541F1C68EE0FC8632C40C26F53E11F4B1D409E9551F3C50DAFA6267C0A211。
- 用户按 Escape 停止 Computer Use，未完成新周报的可见界面验收，未执行财务或广告外部写操作。

## 2026-10-12 本土经营周报增加明细

- 保留七项周汇总，新增每日明细、商品明细、利润明细三个标签。每日固定显示完整七天及周合计，金额和数量与周汇总共用逐日广告去重口径；展示广告费用于核对 ACOS/TACOS。
- 商品明细包含货号/SKU/名称、销售额、广告归因销售额、销售数量、广告归因数量、广告费、ACOS/TACOS，支持搜索及每页 100 行分页。仅使用可归属 SKU 的广告明细，缺失显示空值；店铺级未分摊广告不按比例分摊，明确说明商品广告合计与店铺汇总可能不同。
- 利润明细列出 Finance 净额、采购、头程、税费、回款手续费和税后利润，复用周利润原口径；成本/Finance 未齐时总利润仍待确认。
- cargo check --locked、三项周报专项测试、pnpm build 通过。新增测试验证七天明细合计一致、广告有数据但无销售的日期保留、零分母空值、无 SKU 归因广告不伪造零值。
- build-tauri-release.cmd 正式构建成功，根目录 EXE 已覆盖并启动。大小 33,979,904 字节、修改时间 2026-10-12 14:51:35 +08:00，两份 SHA-256 均为 D0D59465A8806B91C9E84D00E1949DE18E2BE19479420753615888F6AD806DAD。
- 正式版内嵌经营总览正常加载。切换到本土店验收时用户按 Escape 停止 Computer Use，未完成新增明细表的可见验收。

## 2026-10-14 经营总览新增扣除取消后的日看板

- 新增 net_dashboard.rs，在当前日期范围内逐日、逐 SKU 核对取消件数。取消事件与 Seller 日汇总使用较大值避免重复相加；可匹配完整价格的取消订单按 order_price × quantity 扣除，否则按该商品当天件均金额估算；超出当天销量的取消件数单独提示，不扣成负数。
- Dashboard 返回 netDaily；新增 NetDashboard.tsx 和样式。展示指定日期净销售额、净销量、取消件数/金额、广告花费、广告净销售额估算、ACOS 估算、净 TACOS、净件均金额；支持日期切换、逐日明细、逐商品明细搜索及分页。
- 口径：按订单所属日期、最新同步取消状态计算；当前广告没有订单级取消关联，广告净销售额按当天销售额留存比例估算，并明确标注。广告花费保留，退货不在本看板扣除。缺失价格和无法匹配销量的数量均显示说明。
- 验证：cargo check --locked 通过；cargo test --locked --lib net_dashboard 两个测试通过，覆盖订单实际价格、估算、店铺/SKU 广告去重、跨境换汇、全部取消和零分母；pnpm build 通过。
- 正式发布：desktop-next/scripts/build-tauri-release.cmd 成功；关闭旧进程并覆盖根目录 EXE。大小 34,163,200 字节，修改时间 2026-10-14 15:54:24 +08:00，根目录与 Release SHA-256 一致：F9470ADF5E78B3CD626B868E8D26F8307085DA232F2F56AED48B4D98A01EB349。
- 已启动根目录正式 EXE，并可见确认内嵌经营总览加载（当前跨境店）。切换本土店验收时用户按物理 Escape 停止 Computer Use；本土店新看板及明细尚未完成可见确认，停止后未继续桌面操作。

## 2026-10-14 越库仓库列表连接超时处理

- 截图报错来自只读 /v1/warehouse/fbo/list 网络连接超时。此前 seller_post 对网络错误立即退出。
- 仅为仓库列表只读查询增加网络重试：最多 3 次、每次请求超时 15 秒、重试间隔 1/2 秒；HTTP 认证或参数拒绝仍立即返回。没有新增创建草稿、改价等写入接口网络重试。
- 前端发货点搜索增加独立错误提示及查询状态，未返回匹配结果也显示说明；失败时保留已选计划和现有查询结果。编辑搜索词时清除旧候选和选择，查询过程中禁用输入避免结果与搜索词错配。
- 验证：cargo check --locked、cargo test --locked --lib supply_lookup_retry_tests（1 个通过）、pnpm build 均通过；正式 build-tauri-release.cmd 构建通过。
- 根目录正式 EXE 已替换并启动。大小 34,164,224 字节，修改时间 2026-10-14 16:52:12 +08:00；与 Release 文件 SHA-256 一致：7DE4944E697022728A9FA0A417C6C4208F5084E01866B80D4C492E3DDDC08896。
- 可见确认：内嵌约仓计划页面正常加载，已恢复 19 行商品、10 个集群、6200 件。用户按物理 Escape 停止仓库查询验收，停止后未继续电脑操作。真实网络查询结果尚未验证，不能断言 Ozon 网络连接已经恢复。

## 2026-10-17：本机拉取更新与启动器重建

- 从 `f9c5e6c` 快进两个提交至 `25c8b72`，保留本地既有构建记录。更新包括本土经营周报与明细、扣除取消订单后的净销售日看板，以及仓库列表只读查询超时重试。
- `cargo check --locked`、`cargo test --locked --lib`（212 通过、5 忽略）、`pnpm build` 均通过。Vite 仍提示部分代码包超过 500 kB。
- 使用 `desktop-next/scripts/build-tauri-release.cmd` 正式构建并覆盖根目录 `ozon-analytics-next.exe`。两份文件大小均为 34,174,464 bytes，修改时间均为 2026-10-17 13:35:37，SHA-256 均为 `15E8C21713536B98B5494C9D6624D378DCCA971E6459E59F8698F59566307C94`。
- 已启动根目录新版 EXE 并检测到 Ozon ERP 窗口。读取界面时用户按物理 Escape 停止 Computer Use，未完成内嵌页面和更新功能的可见验收；停止后未继续桌面操作。

## 2026-10-17：跨境店目标利润率批量双向调价

- 仅在跨境店价格与利润监控中新增独立目标利润率输入、“试算所选”和“试算当前全店”。全店使用当前店铺完整商品目录，不受搜索条件影响；目标与预警线独立，非预警商品也可参与。
- 沿用当前店铺广告、货损、贴单、佣金及阶梯跨境运费模型，在每个费用区间按分寻找目标售价，支持涨价与降价。预计利润率在目标上方 0.1 个百分点内视为达标；成本/重量缺失、运费范围不支持或阶梯/价格精度无法满足目标时跳过。此为用户确认后执行的一次性批量调价，不是持续后台调价。
- 预览显示原价/利润率、建议价/利润率和涨跌金额，每页 50 项。执行前完整核对活动、实时价格币种、商品 ID 及最新利润参数；目标模式不沿用预警涨价 20% 上限，确认文案明确提示双向变价和不可回滚步骤。活动不允许调整时保留原因。
- 每次写入携带预期店铺 ID，由后端对捕获的店铺快照核验；关闭窗口或切店停止后续任务。每批最多 5 项并回读缓存，只有回读售价及预计利润率均符合目标才显示已达标，其他显示待核对。没有提交真实店铺改价。
- `cargo check --locked`、7 项利润改价专项测试、`cargo test --locked --lib`（214 通过、5 忽略）、`pnpm build` 通过。新增测试覆盖双向变价、已达标不变、定制佣金边界与逐分枚举交叉核对、无效参数及不可达目标。正式构建、覆盖及界面验收结果在后续记录。
- 正式 `desktop-next/scripts/build-tauri-release.cmd` 成功。原根目录启动器被运行中的旧 ERP 占用，核对其经营总览无编辑弹窗后正常关闭窗口，再完成覆盖。根目录与 Release 均为 34,112,000 bytes，修改时间 2026-10-17 20:42:02，SHA-256 均为 `526307DA89332DEBCCC17609D0462EA696DB6DB706014116B4F5BC3FC07B8899`。启动新版验收时用户按物理 Escape 停止 Computer Use，未确认新窗口加载或新功能可见效果；停止后未继续桌面操作。未提交真实商品改价，代码与文档未上传 GitHub。

## 2026-10-19 更新项目后覆盖根目录启动器

- 按用户要求对已更新项目重新执行 desktop-next/scripts/build-tauri-release.cmd，前端 tsc/Vite 和 Tauri Release 构建通过。本次未修改业务源码，未另外运行 Rust 单元测试。
- 已关闭旧的根目录进程，将正式 Release 产物覆盖根目录 ozon-analytics-next.exe 并启动。
- 根目录 EXE 大小 34,101,760 字节，修改时间 2026-10-19 17:08:48 +08:00；根目录和 Release 产物 SHA-256 一致：32AC2CAD93425993798FF06FC05EFF551E7AEE7C57B1C7B0894ABB12304CEAA9。
- 已确认根目录进程运行并返回 Ozon ERP 窗口。用户按物理 Escape 停止 Computer Use，未完成页面截图可见验收；停止后未继续桌面操作。

## 2026-10-20 跨境利润监控运费按实际重量计算

- 按用户确认的表格公式修改 cross_border_shipping：去掉 ceil(weight*10)/10，计费和档位判断均使用实际 kg；最终金额四舍五入到两位小数。价格与利润监控的运费、利润、建议价格、目标利润试算均调用该共享公式；共享跨境报表调用处同步生效。
- 页面增加“按实际 kg 计费，不进位到 0.1kg；仅运费金额保留两位小数”说明。
- 售价低于 135 元示例：0.3kg=11.80 元，0.301kg=11.83 元，0.401kg=14.64 元，0.499kg=17.39 元；到 0.5kg 才进入下一档（38.76 元）。2kg、5kg、30kg 边界也按真实重量判断。
- cargo check --locked 通过；cross_border_tests 4 项及 price_intelligence 12 项测试均通过，包含阶梯边界、原重量示例、建议价格及逐分穷举对照；pnpm build 通过。
- 正式构建脚本成功，覆盖并启动根目录 ozon-analytics-next.exe。大小 34,101,760 字节，修改时间 2026-10-20 14:35:08 +08:00；根目录与 Release SHA-256 一致：65A7597EC348AF0E07AE2D5EBE1EB1B8090C5A5B315A08A8ACCCB1A320F16184。
- 已确认根目录进程和 Ozon ERP 窗口存在；用户按物理 Escape 停止 Computer Use，价格与利润监控页面未完成可见验收。停止后未继续桌面操作。

## 2026-10-20 动态佣金分界及浮点边界修复

- 用户确认保留原表真实档位，仅消除提前进位和浮点误差。未将运费改成连续累进模型。
- 佣金比较集中为 commission_rate_at，商品利润与调价试算使用同一店铺设置；等于分界价使用低档佣金。统一 reprice_band_ends，移除预警建议算法中残留固定 134 元分界，仅保留真实运费售价边界和用户配置佣金边界。
- 新增 normalized_cents，仅校正机器精度级的整数分误差，避免分界价乘 100 后错误向下取整、建议价错误向上多进一分钱。跨境运费在 0.5/2/5/30kg 和售价 135/635/22525 附近仅校正机器精度误差，不将 0.01g 或实际重量进位。
- 回归：cargo check --locked 通过；cross_border_tests 5 项和 price_intelligence 13 项均通过，验证保存 120/150 元设置、分界价相等及高一分的佣金、临界重量前后 0.01g、分币误差及按不同佣金设置逐分穷举的建议价；pnpm build 通过。
- 正式 build-tauri-release.cmd 成功，关闭旧进程后覆盖根目录 EXE 并启动。大小 34,101,760 字节，修改时间 2026-10-20 14:44:15 +08:00；根目录与 Release SHA-256 相同：4B1C2F905C75F6454DBDE71D8636433B72500CAD0E4C7B593D37BBD97D1ED447。
- 已确认根目录进程及 Ozon ERP 窗口存在；用户按物理 Escape 停止 Computer Use，未完成页面可见验收，停止后未继续桌面操作。

## 2026-10-20 运费售价首档分界与佣金配置统一、跨境月报纠正

- 用户进一步明确：原 135 元是 1500 RUB 的旧折算值，首档运费售价门槛应与填写的佣金分界价一起变化。cross_border_shipping 现在显式接收当前店铺保存的 commission_threshold_cny，不再在生产路径固定 135。等于分界价走低档，下一分进入下一档；635/22525 后续售价档位和真实重量档位保留。联合分界校验范围为 0（含）到 635（不含），避免档位重叠。
- 利润监控、预警建议和目标利润试算共用设置；定价搜索仅保留自定义首档门槛及后续真实运费门槛。UI 名称改为“运费 / 佣金分界价”，保存后清除前端报表缓存。
- 核实当前跨境月度统计走 cross_profit / cross_border_report。原月报按整月 SKU 均价套运费档，和逐日采用的档位可能不一致。新增 cross_border_freight_totals，逐日 SKU 均价 × 真实重量计算件均运费，再乘日销量后汇总，月报单位运费为加权平均，缺少重量仍标记不完整。月报主表、产品明细、导出均使用此口径。
- analytics_detail 按同一逐日运费汇总，缓存指纹包含算法版本、分界价和汇率；跨境月报返回 freightThresholdCny，在页面及导出核算说明中明示。导出原有文件不原地改写，重新导出可得到新结果。
- 回归验证：cargo check --locked、pnpm build 通过；cross_border_tests 6 项、price_intelligence 13 项、ozon_monthly 2 项均通过。覆盖设置 120/150 元后运费和佣金同步变化、月度汇总与日合计一致、避免整月均价误分档、重量边界及导出分界说明；现有缺成本处理保留。
- 正式构建脚本 build-tauri-release.cmd 成功，根目录 EXE 已替换并启动。大小 34,107,392 字节，修改时间 2026-10-20 14:59:20 +08:00；与 Release 产物 SHA-256 一致：5990B49653FA6283C568A78B82F707DAC071ABD1DC7F9131370D9C4469A347BB。
- 已确认根目录进程与 Ozon ERP 窗口存在；用户按物理 Escape 停止 Computer Use，利润监控与跨境月报未完成可见验收。停止后未继续桌面操作。

## 2026-10-20 固定卢布首档门槛并随汇率换算
- 价格与利润监控保存 cross_profit_commission_threshold_rub，默认 1500 RUB。首档运费和佣金共用该值除以当前跨境 RUB/CNY 汇率得到的人民币门槛；旧人民币门槛不再作为输入。界面展示卢布设置和人民币换算值。
- 换算保留完整精度，实际重量计费与真实重量档位继续保留。后续 635/22525 CNY 售价档位保持原表。本次仅转换指定首档门槛。
- 跨境月报、商品利润明细和导出表通过共享门槛函数同步使用当前汇率；报表说明同步更新。
- cargo check --locked、price_intelligence 14 项、cross_border_tests 6 项、ozon_monthly 2 项通过；前端 tsc/Vite 构建通过。
- 使用 desktop-next/scripts/build-tauri-release.cmd 构建，停止旧根目录进程后覆盖并启动根目录 ozon-analytics-next.exe。大小 34116096 字节，修改时间 2026-10-20 15:10:55 +08:00，根目录与 Release SHA256 均为 982A1F63888947439D0354BFBEAAA7C7F0B441F1DED2B782C290331E08398FA8。
- 可见验收：根目录程序正常显示经营总览，UI 自动化确认地址 http://tauri.localhost/（内嵌前端）。进入报表与利润菜单时用户按物理 Escape 停止 Computer Use，遵照停止要求未继续；新参数页及月报页面未完成可见验收。未提交任何线上调价。

## 2026-10-20 修复促销降价缺少最低价时预览与执行规则冲突
- AUTO-2 从 19 降至 14.10 的截图错误来自 RepriceDialog 本地执行检查：预览允许缺失最低价，执行却因 minActionPrice<=0 拦截，尚未向平台提交。
- 新增共享 promotionPriceBounds：保留所有已知正数最低价，最低价缺失时允许按明确目标价提交平台校验，并在预览说明平台可能拒绝；每个活动均须有有效最高价。执行继续调用相同 planFor 对新读取活动核验，移除矛盾的降价拦截。
- 保留店铺、商品 ID、币种、活动冻结期、完整清单和目标利润率检查。未代用户提交任何线上改价。
- scripts/test-promotion-price-bounds.mjs 4 项通过，覆盖截图降价、缺失最低价、多活动已知最低价和缺失上限；cargo check --locked、Rust promotion 4 项、pnpm build 均通过。
- 使用 scripts/build-tauri-release.cmd 正式构建，覆盖并重启根目录 EXE；大小 34116096 字节，修改时间 2026-10-20 15:20:55 +08:00，根目录及 Release SHA256 一致：30D563412218F152CB7CA30553C1759E9416321E11E82E29EE4DA43D04B8D96A。
- 可见确认：根目录程序经营总览正常加载，地址 http://tauri.localhost/，非开发服务器。进入相关菜单时用户按 Escape 停止 Computer Use，已停止；改价预览页面未完成可见验收，真实平台调价未测试。

## 2026-10-20 跨境 Finance 入账订单利润核算
- 用户明确选择按 Finance 平台入账核算，银行卡到账单独标注未核实。审计原跨境实时预估利润：使用下单 sales_daily 的 ordered_units/revenue、估计佣金/收单和阶梯运费，未扣取消退货；原 Finance 净额是所选入账日期 amount 总和，不等于银行到账。
- 新增 finance_settlement.rs：按入账日期逐笔净额、销售应计、退款、佣金、实际正向物流、退货物流、广告推广、其他费用拆解，恒等式与 amount 对齐；净额扣对应商品成本，不重复扣运费和 Performance 广告。无 SKU 的实际运费按订单号聚合，多 SKU 订单不猜测摊分到单品。
- 数量读取 Finance 明确 quantity（优先 accrual_raw 商品）或精确订单 SKU 数量；不以一笔流水当一件。销售入账在全部已缓存历史中按订单/SKU 去重计成本，跨期费用不再扣采购成本；重复正销售入账、缺数量、缺成本或损坏原始数据均待核对。采购成本采用当前录入值，未承诺历史批次成本。
- 退款已经减少净额；不推定退货商品已回仓，不自动恢复成本。退款组列为待核对，不输出最终利润；另展示退货成本未冲回前利润。未入账费用、平台外费用、税费、银行卡到账与结汇差额不在当前已核实范围。
- 新增 FinanceSettlementView：总览、净额拆解、订单/货号/SKU/流水搜索、仅待核对筛选、每页30组、订单展开商品成本与逐笔流水。旧预测表明确标为下单预估参考（未扣退货取消）。
- 跨境 Excel 导出包含 Finance订单核算、Finance原始流水、入账商品成本、下单预估参考四张表；本土单表导出保留。新增导出 ZIP 工作表及关联验证。
- 只读审计当前非凡智汇店 2026-10-01 至 2026-10-20：1661 笔，117867.83 RUB / 12 = 9822.3191667 CNY；实际正向物流 -7047.5175 CNY，实扣广告 -1996.7433333 CNY；对应采购 5306.65 CNY，退货成本未冲回前利润 4515.6691667 CNY；缺成本/数量0组，退款待核对3组。独立 SQLite JSON 商品数量核对 278 商品行、326件，采购成本同为5306.65。实际平台扣费与预估/Performance区分，不重复扣除。
- cargo check --locked、finance_settlement 5项、ozon_monthly 3项、cross_border_tests 6项及显式只读真实店铺审计1项通过（共15项）；pnpm build、正式构建内 tsc/Vite 均通过，git diff --check通过。
- 按 scripts/build-tauri-release.cmd 构建正式程序，停止旧根目录进程，覆盖并启动根目录 EXE。大小34278400字节，修改时间2026-10-20 15:49:53 +08:00，根目录/Release SHA256一致：4949ABD00E4AAFA3B3F63C533941907AA38F05AEFD100665FB05073A8EA66832。
- 可见验收：已确认新根目录进程及 Ozon ERP 窗口。激活/截图时用户按物理Escape停止Computer Use，已停止，未完成新版本内嵌页面和新核算页面的可见验收。无线上调价、银行操作或数据写入。

## 2026-10-20 按俄通收 RETS 2026.07.24 俄罗斯段纠正运费与卢布档位
- 用户在读取8月CIS费率表后指定以“俄通收RETS新品价格测算表2026.07.24执行xlsx.xlsx”为准；实际采用Sheet1俄罗斯/莫斯科主段，G/M行6、10、17、13、19、21，经济渠道优先，Big为源表唯一列出的Standard。该区段资费文本与测算公式一致。
- 新增 rets_shipping.rs 统一计算：货值档位以1500/7000/250000 RUB为准，运费票费/重量费保持CNY；Extra Small 3.37+28.1/kg，Small 17.97+28.1/kg，Premium Small 24.71+28.1/kg，Budget 25.83+19.1/kg，Big 40.44+28.1/kg，Premium Big 69.64+25.8/kg。纠正原Budget/Premium Small票费串档与Premium Big旧票费。
- 采用该主段原M列直接实重R4公式，不加体积重。实重不进位，0.5/2/5/30kg含端点，重叠端点优先尺寸合规小件；校验长宽高、三边和及最长边。缺尺寸或超限不输出虚假0运费。未验证带电/禁运品资格，当前模型为费率尺寸测算。
- 价格利润监控、目标利润率调价/校验、日/跨境月报预估运费采用同一规则；按真实卢布档位拆分价格求解区间并以分为单位搜索。Finance实际入账表使用后台实扣费用，不套预估模型。所有委托线上改价动作均未执行。
- 监控参数新增可编辑rubPerCny并保存至当前店铺cross_border_rub_per_cny，事件清理报表缓存；显示三个RUB档位对应的人民币值。佣金卢布分界配置与固定来源运费档位分开，佣金仍保留用户配置。报告/Excel预估说明同步更新。
- 从原始G/M列解析并相互校对生成fixtures/rets_russia_20260724.json；32项相关Rust测试通过（来源费率与边界4、价格模型14、跨境报告6、导出3、Finance实际核算5），cargo check --locked与pnpm build通过，git diff --check通过。
- 使用内置artifact-tool生成 outputs/rets-20261020/RETS俄罗斯运费测算.xlsx；同目录提供图二_K15公式.txt与图二公式设置.md。参考测算文件黄色J2为汇率，图二公式用N2且假设Q/R/S是长宽高；说明需同步更新E3:F8及C/D档位文字。
- Excel测算表和独立图二LET单格公式各23组样例重算通过，验证汇率12改14、无效汇率、0.301kg、401g、所有真实端点/相邻重量、价格门槛、尺寸缺失/超限；错误扫描0项。已渲染查看全表上下区域，检查保存xlsx缓存值；未在原WPS在线表中粘贴操作，原附件未覆盖。
- 正式构建入口 scripts/build-tauri-release.cmd 成功；关闭旧根目录进程、覆盖并启动根目录EXE。大小34327040字节，修改时间2026-10-20 16:25:32 +08:00，根目录与Release SHA256一致：83C2591F263073722A0E385BEB94B7A67EDEC548CDF7EEFBC39BB155C3B1BC7F。
- 可见验收：确认根目录Ozon ERP新进程/窗口；激活截图时用户按物理Escape停止Computer Use，已停止，未完成新版参数页/内嵌前端可见验收。

## 2026-10-20 九月跨境销售额与 Finance 后台对账修复

- 根因：下单销售额与平台应计销售混用；Finance 使用 seller_price 而非 sale_amount，使用 sale_commission 而非 commission；九月本地缓存缺少 9 月 30 日后补的 43 笔流水。
- 修复：归一化优先实际应计/佣金总额，缺字段兼容旧格式；修复版本升至 3，重算数据库金额列及分类，跨境报告也执行迁移。总净额始终取平台 total_amount，没有补差凑数。
- 页面增加“销售和退货 / 应计费用及其他调整 / 合计净额”的 RUB 原额及 CNY 换算；新增全量重读本期 Finance 按钮，成功后立即重载跨境报告。下单预估继续单独标注口径。
- 已先做 SQLite 一致性备份，然后通过只读 Seller Finance 接口完整读取 2026-09-01 至 2026-09-30。旧 3629 笔、新 3672 笔；新增均为 9 月 30 日，净额 +3507.63 RUB，原有流水净额未变化。
- 九月核验：销售和退货 590974.76 RUB，应计费用 -376283.20 RUB，净额 214691.56 RUB，佣金 -70934.72 RUB。与用户后台整数截图一致。汇率 12.5，销售和退货 47277.98 CNY，净额 17175.32 CNY。
- 测试：cargo check --locked 通过；seller_api_error_tests 11 通过（另 1 显式维护测试默认忽略）；finance_settlement 5 通过（另 1 只读审计默认忽略）；显式九月刷新维护测试成功；pnpm build 通过。
- 发布：使用 desktop-next/scripts/build-tauri-release.cmd 成功。关闭根目录旧进程并覆盖、启动根目录 EXE。大小 34321408 字节，时间 2026-10-20 16:42:07 +08:00；根目录与 release SHA256 相同：2C7554D720781810721E7BBC7860B3DCF253561F54F88D02DB1F745BD9709209。
- 可见验收：找到根目录新版 Ozon ERP 窗口 2360846；在激活/页面捕获时用户按物理 Escape 停止 Computer Use，已停止 UI 操作。因此尚未完成内嵌前端页面及新增看板的可见验收，不宣称该项通过。
- 对账说明与原始金额汇总保存在 outputs/finance-september-audit/九月对账说明.md 和 audit.json。

## 2026-10-20 Finance 待核对记录的商品身份与成本编辑

- 用户要求知道待核对的具体商品并双击定位。为每组 Finance 记录增加 relatedProducts（SKU、货号、名称），从原始商品、明确 SKU、精确订单号关联的 posting_routes 获取，独立于商品成本确认。因此费用/退款或异常分类记录也能定位商品，不增加或重复扣采购成本。
- 汇总行显示对应货号和 SKU；展开后每个关联商品显示名称及“查看 / 编辑成本”按钮，双击商品行也打开现有成本编辑器。只按完全一致 SKU 找商品；未同步商品不误开其他产品。保存后重读跨境报告，保持当前日期。
- 截图订单 0200980082-0344-2 对应 WZW001-forest-6 / SKU 2483087902 / 1 件，当前采购单价 15 CNY。旧 AccrualType0 分类是截图待核对原因；当前九月确认销售商品未发现采购单价为空。
- 验证：cargo check --locked 通过；finance_settlement 6 个测试通过、1 只读审计默认忽略；新增费用记录从订单路由找到商品但不确认采购成本的回归测试。pnpm build 通过。
- 使用指定 build-tauri-release.cmd 正式构建，关闭旧根目录进程后覆盖并启动。根目录与 release 同为 34319872 字节，修改时间 2026-10-20 16:50:31 +08:00，SHA256 4810470C37B6EDD6121A15BF63C84D64BC990B9DC70509B14E18417AC2BD9962。
- 可见验收：找到新版 Ozon ERP 窗口 1704086；激活/捕获页面时用户按物理 Escape 停止 Computer Use，已停止 UI 操作，尚未完成内嵌页面与双击功能的可见验收。

## 2026-10-20 跨境预估运费暂不校验尺寸

- 按用户要求，跨境月度/每日盈亏与价格利润监控共享的 RETS quote 改为只按实际重量选择档位和计费。尺寸为空、无效、超限均不再阻止计算或使端点重量跳到更大档位。
- 保留来源费率、固定卢布货值档位 1500/7000/250000、汇率换算及真实重量边界 0.5/2/5/30 kg；保持不做 0.1 kg 提前进位。尺寸资料仍保留在产品中。
- 取消调价试算中的缺尺寸提示；更新监控/跨境利润页面文字，缺失原因仅提示货值或重量超范围。分析明细缓存标识升至 weight-only-v3，避免沿用原来缺尺寸导致无法核算的结果。
- 验证：cargo check --locked 通过；RETS 4、跨境 6、价格监控 7 项测试通过，共 17 项；pnpm build 通过。覆盖无尺寸/超大尺寸、重量端点不因尺寸跳档、0.301/0.401 kg 实重、真实档位与汇率等情形。
- 正式交付：指定脚本构建成功，根目录旧进程关闭后已覆盖并启动；大小 34321920 字节，时间 2026-10-20 16:56:15 +08:00，根目录与 release SHA256 一致：4317B7769EC7A49F06D3358C0C4279716468604C58630A4D1DEBE7448500AFA2。
- 可见验收：成功读取新版窗口 3737502，页面来源 http://tauri.localhost/，经营总览正常显示，确认内嵌前端已加载；进入价格与利润监控时用户按物理 Escape 停止 Computer Use，已停止操作，修改页面的可见验收尚未完成。

## 2026-10-20 跨境付款结算汇率
- 在跨境店铺利润页增加“付款与结算汇率”：按日期调用 /v1/finance/balance，读取 RUB 付款净额，手填同批人民币合计，自动计算并按店铺保存。
- 保存使用各店独立数据库 settings/payment_rate_records_v1；重新获取付款发生变化时清空人民币及汇率，要求重新核对。不自动修改利润汇率。
- 检查通过：cargo check --locked；cargo test --locked payment_rates --lib（2/2）；pnpm build。
- 使用 desktop-next/scripts/build-tauri-release.cmd 构建正式嵌入前端 Release，成功覆盖根目录 ozon-analytics-next.exe，大小34398720字节，SHA256 D1928D93183F510CED34A5C86B514F8010AB2335B0710D0B8B2B80D4042E9591，与构建产物一致。
- 已启动根目录新版 EXE。用户按物理 Escape 停止 Computer Use；未完成新版可见页面及获取/填写/保存流程验收，未声称实际验收通过。

## 2026-10-20 付款模块显示范围修复
- 用户报告模块残留于其他页面；旧程序真实观察到本土店广告促销页面底部仍有付款模块。
- 修复原 PaymentRates 与相邻报表使用相同店铺 key 导致的重复 React key；付款组件改用 payment-店铺ID 独立标识，仅挂载于 monthly_profit 分支且店铺 kind 为 cross_border。
- 恢复跨境店月度盈亏导航，移除切店时从月度盈亏跳到跨境利润的旧逻辑。本土月度盈亏不挂载付款模块；历史记录不变。
- cargo check --locked、cargo test --locked payment_rates --lib（2/2）、pnpm build 通过。
- 通过 desktop-next/scripts/build-tauri-release.cmd 构建并覆盖根目录 EXE；34398720 字节，SHA256 831B5CB12E2E163B3B0C4B73D1D72B6952C166589B6AE0646011972A2416BAB5 与 Release 产物一致。
- 已启动根目录修复版；用户按物理 Escape 停止 Computer Use，未完成新版三个显示场景的可见验收，未宣称验收通过。

## 2026-10-20 统一价格促销退出迁移
- 弹性加速、库存折扣和最大加速活动退出改用 /v1/actions/products/update，要求用户明确填写退出价格，后端按最新 max_action_price 校验两位小数价格严格高于限价；/v2/actions/products/deactivate 仅用于优惠码。
- 更新促销页按钮为“按填写价格退出”，明确统一价格对其他活动的影响；传入 expectedShopId，退出响应须包含 deactivated_product_ids 并回读确认不在活动内才显示成功。未知类型或无有效限价不提交。
- 现有加入/更新本已使用新版 update，保留商品 Product ID 与 Money 请求格式；不再对非优惠码强制要求库存数量。
- 官方 /v1/actions 和 /v2/actions/products 已真实只读验证成功；未执行真实店铺写入。官方 Swagger 受反机器人限制，未绕过。补充 docs/ozon-promos-unified-price.md。
- cargo check --locked、cargo test --locked seller_api_error_tests --lib（12通过、1维护测试忽略）、pnpm build 通过；正式 build-tauri-release.cmd 成功。
- 根目录 EXE已更新并启动，大小34404864字节，SHA256 7ABD18641591CA52AF247D8182DFEC5E588AD3E42AFEEA9B00F53644008B2C15，与Release产物一致。
- 新版可见验收被用户物理Escape停止；未完成界面验收和真实改价退出端到端验证，不声称已验证真实退出成功。

## 2026-10-23 跨境商品批量切仓与库存
- 用户确认目标仓已创建，逐项填写目标库存并清零原仓。新增跨境店商品中心独立切仓面板；本土与其他页面不挂载，使用独立组件key。
- /v2/warehouse/list 和 /v2/product/info/stocks-by-warehouse/fbs 已真实只读测试成功；识别 RETS Harbin 2 与 OGL，保留平台 warehouse_type 区分。未执行真实库存写入。
- 每批1至50件，支持搜索与跨页勾选、逐项数量、实时库存预览；目标数量为覆盖值而非增加值，用户确认后执行。
- 使用 /v2/products/stocks 单次写入并核对逐项回执；目标仓写入且回读一致、原仓未变化后才清零原仓，再回读两仓。预览过期库存变化、目标仓拒绝、网络响应不明确均不清零原仓；部分完成独立记录。操作非平台事务，不迁移预留或已有订单、实物。平台若拒绝OGL兼容性会如实报错。
- 各店独立数据库 warehouse_switch_plans 持久记录预览、执行阶段与最终结果；同一计划不可重复执行，未知状态须人工核对后重新预览；写请求不自动重试。
- cargo check --locked、cargo test --locked warehouse_switch --lib（1通过，覆盖可售/预留区分、重复及缺失字段）、pnpm build 通过。
- 使用 desktop-next/scripts/build-tauri-release.cmd 正式构建成功，覆盖根目录 EXE 并启动。34593280字节，SHA256 35D8C615B1376D8C16DF987AFBB54D69ED255951734C40FA02628686C9AB5CCF 与Release一致。
- 用户物理Escape停止桌面控制，未完成可见界面验收与真实库存切仓端到端验证，不能声称真实切仓成功。

## 2026-10-23 切仓全选与自动原仓识别增强
- 新增表头全选和“全选筛选结果”，跨页保留选择，单批上限由50提高至5000（超过明确提示缩小筛选，不静默截断）。支持取消全部选择。
- 读取店铺仓库与商品时按每100 SKU自动分页读取实时分仓库存，展示仓库、可售及预留数量；唯一可编辑原仓或唯一有正库存原仓自动识别，多原仓需逐项选择，不猜测；目标仓不作为原仓候选。
- 选择目标仓，填写目标覆盖库存和原仓调整后库存，可批量应用到已选或逐项编辑；预览逐项显示两仓前后数量。后端支持每件商品不同原仓，原仓不再固定清零。
- FBP及未知类型仓库仅显示，原仓和目标仓下拉不允许编辑，后端再次校验阻止FBP作为写入仓；不改动其他仓库存。旧预览缺少逐项原仓ID时禁止执行，要求重新预览。
- 目标仓确认及回读成功、原仓未变化后才设置原仓指定数量；结果、部分完成与未知状态仍按店铺持久化，不自动重试写请求。
- cargo check --locked、cargo test --locked warehouse_switch --lib（2通过：可售库存识别、FBP原仓/目标仓双向拦截）、pnpm build通过。
- 正式 build-tauri-release.cmd 构建成功，根目录EXE已覆盖并启动；34733056字节，SHA256 2E6651D45F4B9CB71F6DE974D2D308D0DD9F4BBB38BCEA33146C2088A267C989 与Release一致。
- 用户物理Escape停止桌面控制，未完成新版可见验收；未执行任何真实库存变更，不声称真实切仓端到端通过。

## 2026-10-23 库存上传入口显式化与无效SKU读取修复
- 针对用户找不到提交入口，增加列表顶部固定“①核对修改并生成预览”“②确认上传库存修改”操作栏；上传按钮始终可见，未预览时禁用并明确原因；预览完成提示尚未写入平台及下一步上传操作。
- 修复SKU=0等非法数据导致整批读取400：前端跳过非法SKU，后端发送前再次拦截非正数SKU。批量读取400时拆分逐商品读取，跳过单品400继续其余商品；其他认证/限频/网络错误不持续重试。已成功读取的商品保留可提交。
- cargo check --locked、cargo test --locked warehouse_switch --lib（3通过，新增无效SKU在网络前拦截）、pnpm build通过。正式build-tauri-release.cmd成功；根目录EXE覆盖启动，34733056字节，SHA256 2C19E5F6C871D0B2691690BB705013D0A4546A5A3C99C3E442DB343E60E3E177 与Release一致。
- 补充 docs/warehouse-stock-upload.md 使用说明。未执行真实库存变更。用户物理Escape停止桌面控制，未完成新版可见验收。

## 2026-10-23 实时执行进度及目标仓库存排除
- 新增 warehouse_switch_progress：按当前店铺及计划ID读取持久执行快照，前端提交期间每1.5秒轮询，不重叠请求；执行结束取消轮询，并防止旧进度覆盖终态。
- 逐商品持久化 actual_source/actual_target/observed_at，来源为真实分仓API回读；主列表及结果表显示阶段、原仓/目标仓最近回读数量和时间，不将填写目标值当成实际库存。
- 增加总量、成功、失败、部分完成、待核对、跳过、处理中和待处理统计及结果筛选；历史记录支持查看逐项结果，未结束历史批次明确提示可能中断。
- 增加“排除目标仓已有库存（含预留）”及“从已选中去除目标仓已有库存”；选择OGL后可隐藏并取消选择已有库存商品。预览和执行前再次检查目标仓 free_stock/reserved/present，勾选排除时有库存即跳过整件，原仓不修改；未勾选仍保留明确覆盖功能。
- 只读核对已有最近完成批次：171件中144确认成功，27目标未确认且原仓未修改；未替用户重试或追加库存写入。
- cargo check --locked、cargo test --locked warehouse_switch --lib（5通过：含预留库存排除、真实回读值区别于目标值）、pnpm build通过；正式 build-tauri-release.cmd 成功。
- 根目录EXE已覆盖启动：34775040字节，SHA256 61438E35455B49DD4B3D8DE51DE8D670AFDB17FDA50BB8AD8BC2B9E8DA096E10，与Release一致。更新 docs/warehouse-stock-upload.md。
- 用户物理Escape停止桌面控制，未完成新版可见验收或真实库存修改端到端验收。

## 2026-10-24 WB 工作台重建：经营总览、订单中心、退货中心
- 移除旧 WB 主导航和页面挂载，替换为 WbWorkspace 三个业务页面；店铺连接改为弹窗，保留历史数据库和本机加密凭据。
- 对齐 Ozon 经营总览的指标卡、趋势、逐日经营明细、状态待办、分仓汇总、日期筛选和同步状态设计。
- 新增 wb_operations 命令及按店铺隔离的 wb_ops_rows/wb_ops_sync 表；读取卖家仓库、FBS/DBS 订单与状态、当前 item-returns 实物退货及 claims 退货申请。逐资源显示同步结果，同步过程中刷新已完成的数据源。
- 订单保留原始编号、RID、配送模式、仓库和平台状态，提供等待备货、已经备货、配送中、等待签收、已签收、退货/拒收、取消及未知状态。已备货是本地标记，平台终态优先；不向平台提交备货/发货操作。
- 退货按原订单号/SRID 精确关联仓库，未匹配时手动指定；取件地址、截止日、到达核实、取件完成时间、备注独立保留，后续同步不覆盖。提醒跨日期显示；买家待签收状态不误用为卖家取件提醒。
- 增加多仓及配送模式筛选、订单号/货号搜索、状态筛选、50条分页和 CSV 导出；可开启 WB 工作台打开时每小时同步。关闭程序后无系统通知。
- cargo check --locked、cargo test --locked wb_operations::tests --lib（6项通过）、pnpm build 均通过；正式 scripts/build-tauri-release.cmd 构建成功。
- 根目录 EXE 已覆盖：34889216 字节，2026-10-24 10:52:03；SHA256 976FEA8C3460942F86A743EC52F2847B286B9E00164F076A743C5DAF6828FAA9，与 Release 一致。可见验收结果后续追加。
- 当前本机仅有一条 seller_type=local 的 WB 连接；未使用真实跨境店 Token 进行 FBS/DBS/退货端到端联调，不声称真实平台同步通过。DBS 官方文档抓取受限，提供新旧状态路径 404 兼容；首次接入前的历史在途 DBS 完整性仍需按店铺响应核验。使用说明见 docs/wb-operations-redesign.md。
- 已通过桌面工具启动根目录新版 EXE；随后用户物理 Escape 停止桌面控制，因此未完成内嵌页面及 WB 三页面的可见验收。未执行真实跨境店平台写入或端到端同步。

## 2026-10-24 WB 后台存在退货但退货中心为零：实际接口核对及修复
- 根因：原同步把10/18—10/24的订单日期用于退回卖家接口，漏掉较早订单的实物退回；并未读取销售统计中的买家退货记录。截图9/24、10/02、10/12均早于原查询起日；查看全部缓存不会自动扩大接口查询窗口。
- 当前跨境店官方接口只读核验：9/01起返回45条实物退回、5条买家退货；独立扩大到近90天7/27—10/24后返回64条实物退回、8条买家退货。截图三个日期各有一条R退货事件；近14天claims返回0不代表没有已发生买家退货。
- 新增supplier/sales统计退货读取，只接收saleID的R事件，按lastChangeDate分页，保留saleID/SRID/date及平台仓库名；销售S事件不误判为退货。买家退货状态独立，不自动产生实物可取件提醒。
- 实物退回和买家退货同步与订单日期解耦，固定回补近90天；退货申请仍读近14天。同步结果显示各来源缓存数量及实际查询范围。前端增加来源筛选和独立计数、买家退货状态、saleID显示及搜索、日期识别、CSV来源字段，明确不同来源不直接合计成物理件数。
- 已将官方真实响应回补到对应跨境店缓存，共72条来源记录（64实物退回、8买家退货），未删除旧记录或覆盖本地取件/备货安排；回补前本地快照保存于outputs/wb-return-diagnosis/before-backfill.json。接口原始响应留在本机，未将Token写入文件或输出日志。
- cargo check --locked、pnpm build通过；wb_operations 8项常规测试通过，另执行真实API响应fixture回归测试1项通过，确认截图三个日期均能被生产解析逻辑识别且不会误报可取件。无真实平台写操作。
- 正式build-tauri-release.cmd成功，根目录EXE已覆盖，与Release SHA256一致：9048503887BDAA1002EEFF9293328C1785A6ABDF4490A6973D39ECFDBEF77107，34839040字节，2026-10-24 11:08:11。启动及可见验收结果后续追加。
- 已通过桌面工具启动根目录正式EXE；用户物理Escape停止桌面控制，未完成新版退货中心的可见验收。实际官方接口读取、缓存回补及真实响应解析测试已完成，不能据此声称页面可见验收通过。

## 2026-10-24 默认本土店净经营看板取消件数连续为0：订单接口迁移
- 查明销量缓存正常更新，但posting_routes只更新到10/19；10/19后取消事件缺失，原显示0无法代表真实取消状态。
- 使用当前店铺凭据只读核对旧/v3/posting/fbs/list和/v2/posting/fbo/list，均返回HTTP400/code9/obsolete method cannot be used；原三个销量同步入口let _忽略订单同步错误。
- 新增posting_sync.rs，迁移/v4/posting/fbs/list及/v3/posting/fbo/list，按顶层postings/has_next/cursor分页，每页100，校验游标与响应结构；支持price.amount/currency金额对象，非RUB价格不误作为RUB精确扣减。
- 订单与取消事件事务更新，重复同步不重复累计，取消状态恢复会移除对应取消事件。三个统一同步入口改为上报订单/取消错误，单独写Seller Orders FBS/FBO日志。
- 新增posting_sync_coverage逐日逐履约模式记录成功/失败及核对时间。净看板仅在FBS+FBO最近24小时均完整核对时显示已核对取消数，否则显示待核对及缓存数量，并提示净值为缓存估算；显示最近核对时间。
- 已读取真实新接口全部分页：FBS 1页20单，FBO 23页2220单；10/17—24取消数量依次34、39、26、31、21、9、15、2，合计177件（按订单日期归属、核对时点状态）。已回补默认本土店订单与取消事件，回补前快照在outputs/ozon-cancel-diagnosis/before-backfill.json，无任何平台写操作。
- cargo check --locked、pnpm build通过；posting_sync常规3项、net_dashboard2项测试通过，另执行真实接口响应fixture测试1项通过，验证177件能够进入净看板。使用说明docs/ozon-cancellation-sync.md。正式构建与覆盖结果随后追加。
- 正式build-tauri-release.cmd成功；根目录EXE已覆盖，34740736字节，2026-10-24 15:40:29，SHA256 6719209D4BE1A2308168BA28293B03191FC224C1AF00BAA8EAFEF96594AA2BA6，与Release一致。
- 已通过桌面工具启动根目录EXE；随后用户物理Escape停止桌面控制，未完成内嵌页面及取消件数的可见验收。真实平台只读查询、完整分页、缓存回补及净看板解析测试已完成；不把这些等同于页面验收通过。

## 2026-10-26 Windows x64 离线安装包

- 用户要求新电脑无开发环境即可安装。Tauri 改为 NSIS，currentUser 安装，中英双语、开始菜单 Ozon ERP 分组，内置 offlineInstaller WebView2 完整运行库。构建入口 scripts/build-tauri-release.cmd 新增 --installer 参数；默认仍只构建正式内嵌前端程序。
- 数据资源核验：只含空白 data-next-template（shops.json/database-generation.json/ozon_next_default.db），settings/products/sales_daily/finance_transactions 均为 0 行；无密钥或历史业务数据。首次安装复制到 %LOCALAPPDATA%/com.ozonanalytics.desktop/data-next。
- 检查主程序 x64 PE：无 Python/Node/Rust/VC++ vcruntime 外部 DLL 导入；SQLite 已 bundled，系统 DLL/UCRT 由支持的 Windows 10/11 提供。浏览器采集需系统 Edge 或 Chrome，联网业务仍需网络。
- cargo check --locked 通过；首次安装可写数据目录初始化测试通过；指定正式脚本执行的 tsc/vite 前端构建与 release 成功。首次打包发生 DNS 错误；随后用 tauri bundle --bundles nsis --verbose 对同一个正式产物重试成功（无另行 cargo release）。微软 WebView2 离线安装程序 214823632 字节，Authenticode Valid / Microsoft Corporation。
- 安装包：安装包/Ozon-ERP-Windows-x64-Setup.exe，226810758 字节，SHA256 CF7400BABD826AA4F3F5308673769FD28C9BD05713B135A4D9A67FCA61CC2B5F；附安装说明.txt、SHA256SUMS.txt。
- 实际 /S 试装到独立 TEMP/OzonERP-Installer-Smoke-20261026：退出码 0；主程序、卸载器和空白数据库资源齐全，安装后主程序 SHA256 与 release 相同。启动安装版后自动创建本地空白数据目录；UI 窗口 265214 已读取到 http://tauri.localhost/、默认本土店和经营总览，尚未同步且销售/广告缓存为空，证明脱离源码目录可启动。当前主机已有 WebView2；未做无 WebView2 的干净虚拟机测试，不宣称全新系统实测。
- 根目录启动器已关闭旧进程后覆盖启动；大小 34740736，时间 2026-10-26 10:03:25 +08:00，与 release/试装版一致的 SHA256：245CA20C31CD4378DAC43D48D32B71D4AE764936B5ACE0024F7A70CB6E306538。
- 最后继续核验根目录窗口时用户按物理 Escape 停止 Computer Use；已停止 UI 操作，根目录本次页面捕获未完成。试装进程关闭并静默卸载，未要求卸载器删除应用数据，原项目业务数据库未改动。
## 2026-10-26：跨境店铺商品搬家（首版）

- 新增“跨境运营 → 商品搬家”，支持源店分页/全量读取、图片预览、筛选勾选、货号前缀、同币种售价倍率、迁移草稿详情与 JSON 导出。
- 后端新增 product_transfer 模块，显式绑定源店与目标店，拒绝同店、相同 Seller Client ID 和本土店迁移；读取源商品详情、属性和描述，并向目标类目查询必填属性。
- 目标货号预检及提交前双重查重，默认不覆盖已有商品；不迁移库存。发布只使用预检通过的持久化草稿，单件提交记录 Ozon task_id，支持手动刷新导入/审核结果。
- 独立 product-transfer.db 保存迁移草稿、任务和结果；事务认领防止重复点击，未知响应、缺失 task_id 和网络异常进入待核对，不自动重发。已提交、审核中、已导入及待核对记录不可被重新预检覆盖。
- 第一版限制：不自动换汇，不承诺视频/变体关系/资质迁移；图片使用源商品公开链接，需由平台实际抓取审核。真实平台发布尚未验证。
- 验证：cargo check --locked、pnpm build 通过；product_transfer::tests 共 5 passed，覆盖字段/图片顺序、币种与尺寸拦截、异常响应结构、状态保护、持久化及跨店隔离。
- 使用 desktop-next/scripts/build-tauri-release.cmd 成功构建 Release，已覆盖根目录 ozon-analytics-next.exe。两处均为 35,186,688 bytes，SHA-256：91BB6D457840B13A1D121A3DE1DABD85678729125BD35722800EDCA498F9275B。
- 可见验收未完成：已通过 computer-use 检查旧程序为 http://tauri.localhost/，关闭旧程序并替换正式 EXE；启动新版验收时用户按物理 Escape 停止 Computer Use，因此停止 UI 操作，未确认新版页面加载、真实商品读取和真实发布结果。

## 2026-10-26：增长中心日期与商品流量排行

- 增长中心新增可见统计起止日期、自定义日期与近 7/30/90 天快捷切换；本页经营指标和流量排行共用所选范围，标注刷新读取本地缓存。店铺切换重新挂载页面，异步请求序号防止旧数据覆盖新范围，各模块独立处理读取错误。
- 新增 product_traffic / product_traffic_days，只读查询当前店铺 sales_daily，按 SKU 聚合 hits_view 缓存，保留无销量商品；与商品目录合并以显示图片、货号、名称。无缓存与真实 0 次区分，不把缺失日期补零。
- 新增商品流量排行、浏览量升降序、加购/下单/下单件数与浏览比排序，SKU/货号/名称搜索，每页 50 件、每日明细与 CSV 导出；展示所选范围、实际有记录首末日期和来源，不以首末日期宣称完整覆盖。
- 验证：cargo check --locked、pnpm build、相关 Rust 聚合测试通过；测试覆盖区间过滤、零销量浏览、目录外 SKU、无缓存与真实零区分、总量对账和反向日期拦截。PETLOVE 实际缓存总浏览量 936；前五货号 kzn-1022-009 / kzn-1022-023 / kzn-1024-039 / kzn-1022-026 / kzn-1022-012 分别 54/40/32/30/28 次。
- 经 desktop-next/scripts/build-tauri-release.cmd 构建正式 EXE，关闭旧程序后覆盖根目录，大小 35,305,472 bytes；根目录和 Release SHA-256 均为 4D1467C6CA39FAEDD2FFB1E53B007B42799CD03658FEC85E40CF62AFB00FDE70。
- 已启动新版，返回 Ozon ERP 窗口。捕获新版界面时用户按物理 Escape 停止 Computer Use，已停止后续 UI 操作；新版内嵌地址、日期切换、排序及每日明细的可见验收尚未完成。更新前旧程序确认地址为 http://tauri.localhost/。


## 2026-10-27 商品搬家：补充属性与 AI 帮助
- 将“查看草稿”改为“补充资料 / AI”，读取目标类目的缺失必填属性；支持文本填写、平台字典选项（前 500 项）、保存后重检与本机持久化。复合属性明确提示到目标后台处理。
- 新增 transfer_edit 后端命令；写入时再次核验属性和字典选项，事务内重读草稿状态，禁止编辑已提交任务。保留其他预检阻塞项并再次检查目标同货号。
- AI 使用现有连接设置，读取当前商品草稿及类目属性，提供中文建议，用户核实后手动填写；不自动保存或发布。
- 验证：cargo check --locked --offline 通过；cargo test --locked --offline product_transfer::tests --lib 6 项通过；pnpm build 通过；git diff --check 通过。新增必填值检测测试，覆盖空白值、字典 ID 和复合属性。
- 正式构建：desktop-next/scripts/build-tauri-release.cmd 成功；关闭旧程序后覆盖项目根目录 ozon-analytics-next.exe。大小 35,300,352 字节，产物和根目录 SHA-256 均为 2B83A573945B7FF310E1C3F1D8339AC9525FE9246C16828BFEC2D93520D72DA7。
- 启动验收：新版根目录 EXE 已启动，窗口可见，Web 内容地址为 http://tauri.localhost/，确认加载内嵌页面。后续 UI 点击持续被 computer-use 的 user input was detected 保护阻止，未完成补填弹窗、真实 AI 响应和真实保存/发布验收，未发布任何商品。

## 2026-10-27 商品搬家：目标仓库和库存设置
- 新增目标店仓库读取（/v2/warehouse/list，游标分页）、每件商品可售库存设置（支持 0），设置随预检草稿保存，支持批量应用到当前目标店待发布草稿。
- 导入完成后，在刷新平台结果时执行 /v2/products/stocks；按源草稿指定的目标店、货号、仓库、数量写入，逐条匹配平台响应。库存状态与商品导入状态独立显示，失败/结果不明确支持确认后单独重试，不重复创建商品。成功记录不自动重发。
- 写入前重新核验目标仓库，事务抢占防重复，已中断写入超过 120 秒转为待核对；库存参数兼容旧草稿缺省值。确认发布和搬家记录及 CSV 均显示仓库库存。
- 验证：pnpm build、cargo check --locked --offline、cargo test --locked --offline product_transfer::tests --lib（7 项）通过；包含库存参数、商品/仓库响应匹配及旧草稿兼容测试。git diff --check 通过。
- 使用 desktop-next/scripts/build-tauri-release.cmd 成功构建正式程序，并复制覆盖根目录 EXE。启动和页面验收待执行；未对线上商品/库存进行写入测试。

## 2026-10-27 调整为独立“导入后库存”模块
- 商品搬家与库存设置拆为独立页签。移除预检时仓库库存设置和导入刷新时自动写库存；旧草稿库存计划保留为历史信息，不再自动执行。
- 新模块可按目标货号识别、从当前目标店搬家记录识别、读取目标店已有商品（分页）及重新识别列表。区分有效商品 ID、暂未找到和已归档；识别操作不修改线上商品或库存。
- 识别后独立读取仓库，勾选已存在且未归档商品，输入可售库存，确认后写入。写前重新查询目标商品、核对仓库、校验记录版本并事务抢占，防止并发重复；平台尚不允许写入时记录错误，超时结果待核对。
- 使用独立 inventory_operations 表按目标店和目标货号持久化识别与库存结果，不依赖导入任务，不污染搬家去重记录。库存成功后允许以后再次人工设置同一数量，以支持库存变化后的补货。
- 验证：cargo check --locked --offline 通过；cargo test --locked --offline product_transfer::tests --lib 8 项通过；pnpm build 通过；git diff --check 通过。新增无导入任务商品识别、未创建/归档、保留库存结果和店铺隔离验证。
- 正式构建、覆盖和界面验收结果后续追加。未执行线上库存写入验收。
- 独立库存正式程序已通过 desktop-next/scripts/build-tauri-release.cmd 构建并覆盖根目录 EXE；两者 SHA-256 一致：5FD5C37C807B13DB5C2A80E18FFA3BB2DCF53DC22FD4FB94B837A70B5E1444BA。准备启动与界面验收。

## 2026-10-27 修复仓库读取“分页游标重复”
- 原逻辑仅凭 cursor 判定是否继续，未读取 /v2/warehouse/list 的 has_next；终页保留游标时继续请求并丢弃已获取列表，导致界面仓库下拉框为空。
- 修复为 has_next=false 优先结束；缺少结束标志的旧响应按不足一页结束，正常多页按游标读取。仓库按 ID 去重；确实仍有下一页但游标不前进、缺失游标或异常结构继续明确报错，避免静默遗漏。
- 验证：cargo check --locked --offline、pnpm build 通过；cargo test --locked --offline product_transfer::tests --lib 共 10 项通过。新增保留终页游标、嵌套结果、空仓库、旧格式短页、有效多页去重及真正异常分页回归测试。
- 正式 Release 构建、根目录 EXE 覆盖、启动和界面验收结果后续追加。
- 仓库分页修复正式构建成功（build-tauri-release.cmd）；关闭旧程序并覆盖根目录 EXE。文件 35,585,024 字节，根目录与 Release SHA-256 均为 1F3DC09B57B1D3666D4C94D3D05B2F0B961F91B4A5CF822CB6ED389991818061。准备启动并进行只读仓库验收，尚未完成真实店铺读取验证。

## 2026-10-27 1.0.1 覆盖升级安装包
- 保持 productName=Ozon Analytics、identifier=com.ozonanalytics.desktop、currentUser 安装模式与此前 1.0.0 安装包一致；同步提升前端、Rust、Tauri 和 Cargo.lock 中应用版本为 1.0.1。
- 使用与 Tauri CLI 2.11.4 对应的官方 NSIS 模板，定制为直接覆盖安装：删除调用旧卸载器的维护页面/逻辑，恢复原安装目录，已有主程序时跳过改目录页，初始化检查拒绝版本降级。保留用户自行卸载功能，但升级流程不会调用它。
- 数据目录标识不变，安装仅更新程序及干净初始化模板，升级不删除用户本地数据库、配置或操作记录。
- 验证：cargo check --locked --offline、正式构建前端检查通过；cargo test --locked --offline data --lib 的 3 项数据初始化和店铺隔离测试通过；模板和生成后的 NSIS 脚本检查确认版本/标识稳定、恢复旧路径、没有旧卸载器调用和升级时的数据删除。
- desktop-next/scripts/build-tauri-release.cmd --installer 构建成功，包含 WebView2 离线安装资源；交付到 发布安装包/Ozon-Analytics-1.0.1-覆盖升级安装包.exe，附安装说明和 SHA256。
- 尚未在真实用户已安装版本上执行覆盖升级；准备启动程序进行可见验收，不自动执行安装。
- 交付安装包 SHA-256：4CE65C8E18894E5F25B426B4637BD48E77371E334FEEE914C711E79E9B9EB1DB（与原构建产物一致）。
- 根目录 EXE 已同步为 1.0.1，SHA-256 与 Release 主程序一致：050E6154B7E112AA3B225DB4ADF983ACE6A9F1C2D57E78E0670266808DB9E795。覆盖升级包已交付，未对用户系统执行实际安装。

## 2026-10-28 按目标仓库实际库存剔除商品（1.0.2）
- 独立库存模块默认开启“剔除目标仓库已有库存的商品（含预留）”。选择仓库后自动按当前店铺/仓库查询实际库存；列表显示总库存、可售、预留和查询时间，已有库存商品从列表及可提交集合剔除，搜索/全选均遵循相同规则。
- 使用 /v2/product/info/stocks-by-warehouse/fbs 按目标货号分批读取所有分页，按仓库 ID 匹配，仅依据远程实际库存，不将本地上次写入记录当作当前库存。切换店铺/仓库和重新识别商品使相关缓存失效。
- 零库存需由平台显式返回；未返回记录、异常结构或查询不完整不当作零库存，默认不允许直接提交；可由用户明确关闭剔除后进行人工覆盖设置。
- inventory_apply 在实际写入前再查所选仓库；有库存时记录 skipped_stock 并跳过写入，库存未查明时阻止写入。查询不修改线上库存。
- 验证：cargo check --locked --offline 通过，商品搬家 Rust 测试 11 项通过；新增仓库范围匹配、分页结束保留游标、预留库存、零库存及未知/异常响应回归。pnpm --config.verify-deps-before-run=false run build 通过（当前 pnpm 的自动依赖检查尝试重装现有模块失败，因此关闭自动安装检查，仅运行现有项目构建）；git diff --check 通过。
- 应用版本同步更新为 1.0.2，沿用此前直接覆盖升级的 NSIS 安装配置。正式构建/覆盖/可见验收结果后续追加，未修改真实店铺库存。
- 1.0.2 正式构建和 NSIS 打包成功；生成后的安装脚本已验证继续保留原应用标识、恢复安装目录且不调用旧卸载器。交付安装包 发布安装包/Ozon-Analytics-1.0.2-覆盖升级安装包.exe，SHA-256：D28ADBA08342EDA7DFD9ACD5FC42E39A5447F1F9253E74358557BAFE0A632285（与构建源一致）。准备覆盖根目录 EXE 并执行可见验收，尚未对真实店铺执行库存读取或写入验收。
- 根目录 EXE 已覆盖为 1.0.2，SHA-256 与 Release 一致：A38A093908AE363EA9D0688504C886CD10BDA8F6E635B92F19AC7816B36921D7。

## 2026-10-28 修正新品首次设置库存被拦截
- 根据用户要求，本次仅更新正式 EXE，不重新生成安装包。
- 将“完整查询成功但目标仓库无商品库存记录”与“查询失败/未完成/返回数量异常”分开。完整查询后无记录视为该仓库尚未设置库存，数量为 0，可首次设置；新增 recordFound 标识，前端明确显示“尚未设置该仓库库存 / 新品可首次设置库存”。
- 仍剔除实际已有库存（含预留）的商品；其他仓库有库存不会阻止目标仓库首次设置。提交前复查使用相同规则，因此新品不会在提交阶段再次被错误拦住。
- 新规则只在库存分页全部成功完成后生效；网络/平台错误、异常结构、分页不完整不会伪装成空仓库。已有目标仓库记录但数量无法解析时保留异常状态。
- 前端 pnpm --config.verify-deps-before-run=false run build 和 cargo check --locked --offline 通过。回归覆盖完整空列表、无目标仓库记录、其他仓库有库存、真实零库存、预留库存、数据异常和分页异常；测试与正式构建结果后续追加。
- 新品首次库存修复已通过 11 项 Rust 回归测试；使用 build-tauri-release.cmd（无 --installer）成功生成正式 EXE，覆盖根目录后 SHA-256 与 Release 一致：E49E4BB36E910E1BAE1F1CDA25A5FDF977C43465097DBCEAC31A3041B0954D8A。本次没有构建或更新安装包。准备启动可见验收，未执行线上库存写入。

## 2026-10-29 最终定价直接改价
- 按用户要求，RepriceDialog 手动、预警和目标利润率调价均移除活动目录/成员查询依赖，以及逐活动改价与退出请求；直接调用现有商品价格更新接口，由 Ozon 联动活动参与。
- 保留当前跨境店铺、商品 ID、CNY 币种、有效两位小数、目标利润率校验及预警自动涨幅限制。提交后回读价格，不一致提示尚未确认，不宣称促销退出成功。
- cargo check --locked 通过；seller_api_error_tests：12 通过、1 维护测试跳过；pnpm run build 通过（设置 pnpm_config_verify_deps_before_run=false，避免环境自动重装）；git diff --check 通过。
- 使用 desktop-next/scripts/build-tauri-release.cmd 构建成功；已关闭旧程序、覆盖并启动根目录 EXE。大小 35742208，根目录与 Release SHA256 均为 8EDBEB167BC66C555C43B79A882A3B0B1DA61EF19E42DD3D9AD4C71AE794B94E。
- computer-use 已读取新版经营总览，确认内嵌页面 http://tauri.localhost/ 正常加载。打开改价页验收时用户按 Escape 停止了 Computer Use，因此改价窗口可见验收未完成；未执行真实店铺改价，平台促销联动未实测。

## 2026-10-29 草稿失败错误字段修复
- 修复草稿校验响应 message 为空时遮蔽 error_message 的问题；两字段分别读取，保留平台错误码、关联集群 ID 与 SKU。
- ITEMS_COUNT_MORE_THAN_MAX 显示商品数量超限及重新调整创建提示，不推测平台未返回的具体上限；FAILED 无路线按钮显示草稿校验失败。
- 以草稿 135597461 的真实响应形状补充回归测试，覆盖数字集群 ID、空 message、顶层及 result 包装；supply_draft_tests 共 8 项通过，cargo check --locked、pnpm run build、git diff --check 通过。
- 正式构建成功，已覆盖并启动根目录 EXE，大小 35744256；两份 SHA256 一致：F591F9E123E9ABBD15F4542FB3F8CDA3EEE4E6DF5A2F62D15BE04DB2A7666D51。确认内嵌 tauri.localhost 页面加载；进入约仓页验收时用户按 Escape 停止 Computer Use，草稿错误可见验收未完成。未修改或重新创建真实草稿。

## 2026-10-29 草稿集群中文名称展示
- 草稿错误关联集群、包含集群列表、配送路线统一显示中文名称（ID）；匹配当前店铺配货计划、配货篮与草稿商品校验中的集群名称，保留原始请求标识。
- 未匹配名称显示未知集群（ID），不猜测；仅替换错误中集群段，不误替换 SKU。
- 新增 test-draft-cluster-labels.mjs 验证中文映射、多集群、未知 ID 和 SKU 不受影响；检查通过。cargo check --locked、8 项 supply_draft_tests、pnpm run build、git diff --check 均通过。
- 正式入口构建成功并覆盖重启根目录 EXE；大小 35744256，根目录和 Release SHA256 一致：1EC6B5FBF3DB55BEF9135B4B13EBCB60FBA95AECBDE52EEC4B5302E2FA78068F。可见读取确认 tauri.localhost 内嵌页面正常；打开约仓页时工具检测到用户正在操作窗口，未继续争用界面，具体草稿名称展示可见验收未完成。

## 2026-10-30 竞品整店采集首版
- 竞品店铺拆解新增店铺链接入口，验证 Ozon HTTPS seller 链接，打开带整店标记页面。辅助扩展升级 0.2.0，新增店铺列表卡片隔离读取、按 SKU 去重、滚动与明确下一页翻页（重复页/500页停止）、手动停止。
- CSV（UTF8 BOM、公式前缀防护）和原始JSON导出，保留尺寸重量单位原文、类目、销量库存等可见字段、来源页、时间、缺失字段和面板原文；暂存于当前标签页 sessionStorage，当前未回写 ERP 数据库，未实现逐详情页补全，未验证整店完整性。
- node --test content.test.cjs shop.test.cjs 共7项通过；cargo check --locked、2项 competitor_capture 测试、pnpm run build 和 git diff --check 通过。浏览器真实店铺采集尚未验收；需要用户重新加载已安装辅助扩展。
- 正式构建已覆盖并启动根目录 EXE，大小35650048，根目录与Release SHA256一致：61423655FF1B85E8DC1EFF045210F18493CC0B8AB1334F1EB8AC00CEF5DB9CC4。已读取确认 tauri.localhost 内嵌页面；导航时窗口边界改变，功能页及真实Chrome采集导出尚未完成可见验收。

## 2026-10-30 Seerfar 明确使用 Chrome
- 整店采集与单商品补全不再调用系统默认浏览器，改为查找本机 Chrome 并传入 --new-tab 与 URL，使用正常用户配置，不建立隔离配置；未安装/启动失败明确报错，不回退 Edge。
- 入口改名使用 Chrome 采集。cargo check --locked、2 项 competitor_capture 测试、pnpm run build、git diff --check 通过。
- 正式入口构建成功，已覆盖启动根目录EXE；大小35737088，两份SHA256一致：1BD4A5AA0826701F6DCA9597590744303DE4B72A32A053FC364004C470CE4729。可见确认 tauri.localhost 页面正常加载；实际 Chrome 链接打开与插件数据采集尚未完成端到端验收。

## 2026-10-30 Seerfar 店铺列表采集修复
- 浏览器辅助扩展 0.2.1：从 Seerfar 可见 SKU 面板定位并按 SKU 关联商品链接，兼容面板和商品链接位于不同分支；检测到其他 SKU 时停止向上合并，防止串商品。保持已有数据，重新采集可补齐字段。
- 扩展两组测试共 8 项通过，覆盖截图类似的同一行重量/尺寸与类目/库存及两个相邻商品；node --check 和 git diff --check 通过。仅修改浏览器扩展，桌面 EXE 无需重建；需在 Chrome 手动重新加载扩展并刷新采集页面。真实目标店铺未完成端到端验证。
- 2026-10-30：用户导出 CSV 显示实际 Seerfar DOM 文本字段与 SKU 标签无冒号，导致无法提取；扩展 0.2.2 容许有无冒号及换行，以真实响应形状回归，9 项测试通过。对工作区副本从现有原文恢复部分字段，原文件未改；真实页面仍需重新加载扩展验证。
- 2026-10-30：扩展 0.2.3 避免推荐商品混入 CSV：以页面 h1 店铺名和 Seerfar 面板卖家名匹配（去除本土/跨境徽标），仅导出名称一致的商品；缺卖家、未识别店铺名、不匹配及旧缓存均保留为待核对，原始 JSON 单独列出，未删除缓存。滚动结束改用页面位置而非商品数判断。10 项扩展测试通过，含旧缓存和其他卖家排除；真实页面 DOM及完整性未验收。
- 2026-10-30：辅助扩展 0.2.4 从顶部滚动采集，检测独立的中俄文推荐标题作为边界，排除其后商品并等待最后一批插件渲染；明确下一页存在时继续，否则停止并提示完整性未确认。无标题时到页面底部也仅提示待核对；未实现平台商品总数准确核对。修复按钮对比度。11 项扩展测试通过，推荐边界含模拟测试；真实 Ozon 页面和分页未验收，需在 Chrome 重新加载扩展。
- 2026-10-30：辅助扩展 0.2.5 修复店铺标题缺失问题：按实际店铺标题格式作为 h1 缺失的后备，并在每次核对时动态读取标题；未知名称仍不导出。增加标题后备和延迟加载测试，12 项扩展测试通过。需重新加载 Chrome 扩展，目标店铺真实验收尚未完成。

## 2026-10-30 竞品店铺批量补全和 Excel 导出
- 竞品店铺拆解增加当前店铺逐件补全、停止与再次运行；跳过已有重量、尺寸和类目的商品，按商品ID依次通过已安装辅助扩展回填，等待超时停止后续队列。每件打开 Chrome 新标签；失败/缺失仍可再次补全。
- 新增 .xlsx 导出：读取当前店铺数据库已存的导入字段及 Seerfar 补全字段，按商品左连接；空值保留空白，保存到数据目录 exports。不包含导入时未存储的额外源文件列。
- cargo check --locked、2 项 competitor_capture 测试、pnpm run build 和 git diff --check 通过。正式构建并覆盖启动，大小35747328，根目录与 Release SHA256 均 B122B35E03F9BCEA8A988CC6515CF1865F81EBDBE9BA012DE061C21D5369E987；已见 tauri.localhost 内嵌页面。批量补全与导出真实可见验收尚未完成，Excel 导出文件尚未实际核验；未使用真实店铺发起采集。

## 2026-10-30 跨境店每日增长看板
- 增长中心新增仅跨境店显示的每日看板，按所选日期逐日展示商品创建数量、销售件数和商品浏览次数。销售件数和流量来自本地 Seller Analytics 缓存，缺失日期显示为“—”。
- 商品创建日期通过源店商品详情读取，按北京时间归日；分页重复或不完整时报错，存在缺失创建时间时不显示可能不完整的新增数量。创建时间不等于实际上架时间，当前商品列表也不保证包含已删除及归档商品。
- cargo check --locked --offline、product_traffic 相关测试通过；前端和正式 EXE 正在构建。用户要求本次不生成安装包。
- 正式构建及前端构建通过，product_traffic 测试 1 项通过；已覆盖根目录 EXE，SHA-256 与 Release 一致：6BC66ED3BDE41AB4EB4C10A2F3E6469596D1B108858564376C0E16CF291D6B5E。未构建安装包；真实店铺数据和页面待验收。

## 2026-11-03 经营总览趋势图
- 销售额、销量和广告费同时显示，销量使用独立坐标轴；移除指标切换。前端构建与 cargo check 通过，正式 Release 构建并覆盖根目录 EXE，哈希一致；已启动，界面可见验收尚未完成。
2026-11-03：月度盈亏增加按店铺、月份和完整货号同步采购成本，汇总与月报导出复用月份修正。通过前端构建、Rust 检查、周报测试和月份/SKU 隔离验证。Release 已覆盖根目录程序并核对 SHA-256。

## 2026-11-07 每日 TACOS
- 商品30天趋势悬浮提示加入每日 TACOS（当日广告花费 / 当日销售额），两位小数；无销售额显示不可计算。
- TypeScript/Vite 正式前端构建、cargo check --locked 通过。Rust 测试259通过、9忽略、3因访问拒绝失败；pnpm build 受沙箱符号链接权限限制，正式脚本的等效前端构建通过。
- build-tauri-release.cmd 构建成功，覆盖根目录 EXE 并校验 SHA-256，已发起启动。未完成实际页面可见验收。

- 更正：根目录 EXE 被进程占用，复制两次失败，哈希不一致。正式构建产物已生成，但未完成覆盖和新版启动验收。

- 2026-11-07 用户关闭旧程序后重新覆盖成功；根目录 EXE 与 Release 产物 SHA-256 一致（AB5409224851120265A9E904616B5824D5BC7AD721838BFEDDF12C7D298BBBC6），已启动新版进程。每日 TACOS 悬浮提示尚待页面可见验收。

## 2026-11-07 看板切换性能优化
- 看板查询移至 spawn_blocking，快照固定店铺；取消订单关联改为直接匹配订单编号；前端拒绝旧看板响应覆盖新结果。
- cargo check --locked、两项 net_dashboard 测试、TypeScript 和正式脚本前端构建通过；build-tauri-release.cmd 成功。
- 覆盖或启动失败：The process cannot access the file 'D:\ozon软件\Ozon_analytics_ui_upgrade_source\Ozon_analytics_ui_upgrade_source\ozon-analytics-next.exe' because it is being used by another process.。尚未完成可见验收和真实数据耗时对比；未加入缓存或明细懒加载。

- 用户要求重新覆盖后，根目录 EXE 覆盖成功，与正式 Release 产物 SHA-256 一致（A7AC789B543007BD533FA6DBFD097FC56322ABB44FA374808A672247F6EFAA79），已发起新版启动。尚未完成看板切换可见验收及耗时对比。

## 2026-11-09 本土单品与系列结算贡献明细
- 新增 local_profit_detail 命令及 LocalProfitDetail 共用组件，接入月度盈亏与经营周报；支持搜索、系列汇总、新建系列、财务流水、首批评价费用及 ACOS/TACOS。
- 单品利润为 Finance 净额减采购与头程，未分摊店铺税费、回款手续费和未归因费用。多系列成员以组合分组显示，避免重复统计。
- 验证：cargo check --locked、3 项周报测试、1 项财务标准化测试、内存 SQLite 查询验证及前端构建通过。
- 使用 scripts/build-tauri-release.cmd 正式构建并覆盖根目录 EXE；大小 35893760，SHA256 1B693E09BDE7A1F8D06836B99DE014DD53F770F8D16F2C94EB1D5745E6004AD5，与产物一致。
- 启动可见验收确认 http://tauri.localhost/ 内嵌前端正常加载。当前启动为跨境店，店铺选择 UI 未成功切换；本土两个报表真实数据页面验收尚未完成，不宣称已完全验收。
- 待完善：单品税后利润、独立平台物流汇总列、重叠系列的独立查看，以及真实首批评价数据完整性核验。

## 2026-11-09 利润、搜索与流水核对迭代
- 产品搜索改为按期间加载后本地筛选，避免每次输入重复运行销售/广告/集群查询；去掉该接口前 1000 条截断，保留前端分页和过期请求保护。
- 利润表每页 25 项、流水每页 50 笔；统一表格与按钮样式，预计算评价费索引。
- 单品经营利润扣商品广告、销售税和正结算净额回款费；可识别 CPC/CPO 已入账扣费冲回。广告缺失不视为零。该口径与店铺财务口径可能有差额，显示核对表，不强行分摊未归因费用。
- 增加筛选全分页税前/税后汇总、全店同期间 business_report 对照及差额。
- 流水使用中文分类与可展开原始编码；拆分销售入账/退款、佣金、服务费及剩余调整，分类净额与流水净额核对。未知类型保留其他项目。
- 已通过 cargo check --locked、周报 3 项测试、财务标准化 1 项测试以及正式入口前端构建。PT01 示例按税率 7%、回款费率 5% 验算：税前 14638.64，税后 1694.10。
- 尚未完成真实负结算商品 GJYB003-YELLOW 的逐笔核验；不得宣称具体亏损原因已核实。广告冲回名称识别并非完整平台类型映射，其他广告收费类型可能仍需核对。
- 最终正式构建已覆盖根 EXE，大小 35943936，SHA256 0593D801A52AEE236840456EF68B3FD3183F168AFC96BCCA42858314B5DEF6A4，与 Release 一致。启动后确认 tauri.localhost 内嵌前端；实际本土周报加载新增税费列、税后利润及核对汇总。定位负结算商品流水时检测到用户同时操作，停止争用窗口；分类流水及该商品明细未完成可见验收。

## 2026-11-09 周报宽度与利润核查
周报去除内外层最大宽度与多余边距，指标卡和明细列适配可用宽度；前端构建及 cargo check 通过。通过正式脚本构建并替换 EXE，大小 35943936，SHA256 E99907044ACD4368F0726A943A96AA22EC676FB4E7AD472D2611E94A68376E95 与产物一致；启动确认内嵌前端与周报宽屏布局。当前周店铺利润 -18093.25，Finance 670336.45、采购 374681.58、头程 140917.25、销售税 105797.22、回款费 67033.65。店铺公式未被本次单品利润公式修改；历史快照缺失，旧正值变化原因无法确认。明细表格所有列的屏幕可见验收仍需继续。

## 2026-11-09 财务销售口径重核
- 默认本土店 11/2–11/8 财务销售与退货 accruals_for_sale 2852299.00，与后台截图一致；下单销售额 3526574。10 月分别为 13448957.04 与 17359822，月报同样存在口径差。
- 月报和周报税额按 Finance 销售和退货净额的正数计算，缓存版本更新。周报新增财务销售和退货卡片，保留 Seller 下单额和以其为分母的 TACOS。单品税费按正 SKU 财务应计分摊全店税额，属于分摊估算。
- 预计截图所示周税额 85568.97、利润 2135.00（其余数据不变）。cargo check 与周报三项测试通过，前端构建通过；正式脚本构建并覆盖 EXE，大小 35966976，SHA256 8FD98A9BE5FC0BA8B8EC64061B30F6542F917BD4189FC98D0E862F0B16E517D8，一致。内嵌前端已启动；导航时 UI 返回坐标不可用，周报和月报重算结果尚未完成可见验收。

## 2026-11-09 系列每日 TACOS
经营总览自定义系列新增每日 TACOS，查询近 30 天各成员 SKU 的日销售额及可归属广告费，按总广告费/总销售额计算。缺失数据及零分母显示 —，店铺广告不分摊。通过 cargo check、周报 3 项测试、30 天多成员 SQL 验证及前端构建；正式脚本生成并覆盖 EXE，35982336 字节，SHA256 F91509E2F7019426F687C776729B52C1F73C27AD2E0669453F5B0DA6A86A10B2，与产物一致。已启动并确认内嵌前端；切换系列时窗口坐标状态变化，系列明细真实界面尚未完成可见验收。
## 2026-10-20：本机拉取更新

- 从 `4530b40` 快进至 `bb19db9`，拉取前工作区干净。包含 RETS 实重运费、财务结算明细、付款结算汇率及统一价格促销退出更新；未替换本机业务数据库。
- `cargo check --locked`、`cargo test --locked --lib`（233 通过、7 忽略）、促销价格边界脚本（4 通过）和 `pnpm build` 通过。Vite 仍提示部分代码包超过 500 kB。正式构建与本机启动器验收见后续记录。
- 指定 `desktop-next/scripts/build-tauri-release.cmd` 构建成功，已覆盖根目录 `ozon-analytics-next.exe`。Release 与根目录文件均为 34,411,520 bytes，修改时间 2026-10-20 20:27:12，SHA-256 均为 `F40DF5F06A697828FE07815B96AFAD32EE25035C8C6FF3DDCE1BB39018321A06`。已启动根目录新版并检测到 ERP 窗口；读取界面时用户按物理 Escape 停止 Computer Use，未完成内嵌页面及更新功能可见验收，未执行真实店铺写入。此本机交付记录未提交 GitHub。

## 2026-10-23：本机拉取与正式构建

- 快进至 `a0a3520`，保留远端切仓功能文档及本地 10 月 20 日构建记录，文档追加位置冲突已解决。
- `cargo check --locked`、Rust 测试（238 通过、7 忽略）、`pnpm build` 和指定正式构建脚本均通过。
- 根目录启动器已覆盖，与 Release 均为 34,785,280 bytes，修改时间 2026-10-23 19:23:42，SHA-256 均为 `F650006F72C9B9E79E97BCDAD2AB1DEC83537DB83B53024253B663465E08A441`。已发起启动；本轮未完成可见界面及真实切仓验收，未提交库存写入。本机记录未上传 GitHub。

## 2026-10-27：本机拉取更新

- 从 `a0a3520` 快进四个提交至 `c90ad83`（应用版本 1.0.1），保留原有本机构建记录。新增商品跨店转移、商品流量、订单同步及 WB 模块等更新。未替换本机业务数据库。
- `cargo check --locked --offline`、`cargo test --locked --offline --lib`（260 通过、9 忽略）、`pnpm build` 均通过。指定正式脚本构建与覆盖结果后续追加。
- 指定 `desktop-next/scripts/build-tauri-release.cmd` 构建成功，已覆盖根目录启动器。Release 与根目录均为 35,595,776 bytes，修改时间 2026-10-27 22:45:03，SHA-256 均为 `0240D508A17605C91C9CC415603B146B437119DA68915E72E22B0F1CE8ADAA8C`。已启动根目录 1.0.1 并检测到 ERP 窗口；读取界面时用户按物理 Escape 停止 Computer Use，未完成内嵌页面及新功能可见验收。未执行真实库存修改、商品转移或安装包安装。本机记录未上传 GitHub。

## 2026-10-29：本机拉取更新

- 从 `c90ad83` 快进至 `52db2ad`（1.0.2），保留本地历史构建记录，解决文档追加位置冲突。包含直接改价、新品库存与草稿错误/集群名称更新。
- `cargo check --locked --offline`、Rust 全量测试（262 通过、9 忽略）、集群名称专项检查、`pnpm run build` 及指定正式 Release 脚本均通过。
- 根目录启动器已覆盖，与 Release 的 SHA-256 均为 `10B00D629EC0C418DD2FF809A3DD532AD5A078EB00490B36B978A7C9AF81BA42`，大小 35,755,008 bytes，修改时间 2026-10-29 21:39:46。已发起启动，未完成可见界面及真实改价/库存操作验收。本机记录未上传 GitHub。

## 2026-10-31：本机拉取更新

- 从 `52db2ad` 快进至 `766f91a`，保留本地构建记录。更新 Seerfar 店铺采集、竞品店铺及商品流量展示。
- `cargo check --locked --offline`、Rust 测试（262 通过、9 忽略）、Seerfar 测试（12 通过）、前端构建及指定正式 Release 脚本均通过。
- 根目录 EXE 已覆盖，与 Release 均为 35,683,328 bytes，修改时间 2026-10-31 11:49:30，SHA-256 均为 `825DC55810DA8734EB2BF514E75EC6A13C877E1C039634EF6D94B433055FA54A`。已发起启动，未完成可见界面验收和真实采集端到端验证；未替换本机业务数据库。本机记录未上传 GitHub。

## 2026-11-08：本机拉取更新

- 从 766f91a 快进至 5c610eb，保留本地历史记录并解决文档追加冲突；stash 备份保留。
- cargo check --locked 通过；Rust 测试沙箱权限失败后在沙箱外通过（262 通过、9 忽略）。正式脚本的 TypeScript/Vite 前端构建及 Release 构建通过。
- 使用指定 build-tauri-release.cmd 构建并覆盖根目录 EXE；大小 35,712,512 bytes，修改时间 2026-11-08 01:01:29，两份 SHA-256 均 8969997B9D21EE69FAF12B84F14EF0BE93A7AB6DC919B6B2A74A092018732E4B。
- 已启动并确认 http://tauri.localhost/ 内嵌页面，经营总览及销售额/销量/广告花费趋势图可见。WB 定价和采购成本同步未执行真实业务端到端验收。本机记录未上传。

## 2026-11-08 撤回月度系列修改
- 按用户要求撤回本次 MonthlySeriesPanel、monthly_series 命令、月报后台线程及前端缓存修改；两份原有源码与 HEAD 字节一致，删除本次新增源码。保留此前本地历史文档改动。
- 清理本次 monthly_series_cache、monthly_series_revision 及对应 ms_* 触发器；未删除产品、既有系列或业务数据，已只读校验清理结果。
- cargo check --locked、月度结算 Rust 测试及 pnpm build 通过；指定 build-tauri-release.cmd 正式构建通过。
- 根目录 EXE 已覆盖：35,712,512 字节，2026-11-08 16:16:50；与 Release SHA256 一致：A3BAED0211752AA12ECD54A268AB19EE93963E00596CFF96C117AB9604F03389。
- 已启动根目录程序并发现 Ozon ERP 窗口；本轮桌面工具未取得可核验的月度页面内容，无法宣称完成页面可见验收。

## 2026-11-09：本机拉取并覆盖启动器
- 从 5c610eb 快进至 b9211e9，保留本地历史记录并解决文档追加冲突，stash 备份保留。
- cargo check --locked、Rust 全量测试（263 通过、9 忽略）、pnpm build 与指定 build-tauri-release.cmd 均通过；pnpm 沙箱符号链接权限失败后在沙箱外重跑成功。
- 根目录启动器已覆盖并启动，两份 EXE 均为 35,988,992 字节，修改时间 2026-11-09 23:52:13，SHA256 C7B2A14AD306791C1F92D31A356DBDDF085C044D41AE5F821F8EA4451A20FD13。
- 确认 http://tauri.localhost/ 内嵌前端正常加载，经营总览可读取。截图时其他窗口覆盖且页面位置变化，未争用桌面；新增利润明细和系列每日 TACOS 尚未完成详细可见及真实数据验收。本机记录未上传。

2026-11-11：按用户要求撤回本次约仓费用预估及 Super 字段修改，三处源码与 HEAD 一致，保留此前历史记录。cargo check --locked、16 项 supply_ 测试及 pnpm build 通过；指定 build-tauri-release.cmd 重建完成，根目录 EXE 已覆盖，两份 SHA256 均为 40035B3615DFA9B1B07AC65C2E351593A242C9E29227B077FBA5B3054DFD3134，大小 35988992 字节。已尝试启动，但窗口列表未发现程序窗口，未完成可见页面验收。

## 2026-11-14 采购履约统筹看板首版
- 经营管理新增采购履约看板，以采购单号贯穿采购、合同、付款、工厂发货/装箱、物流仓、发往海外、海外到仓、约仓及送仓，另记录开票状态与日期。全店共用独立 procurement-board.sqlite，不修改原采购单与合同。
- 支持现有采购单编号/标题/负责人带入，手动维护环节状态、计划/实际日期、备注；提供搜索、逾期、未付款、未开票、闭环筛选。
- 支持文件副本、HTTP(S) 链接及可编辑表格，表格增删行列和单元格修改，资料可跨环节移动或移除。上传 Excel 暂作为附件，不自动解析为可编辑表格；未自动关联原合同/装箱/约仓记录或推断履约状态。
- cargo check --locked 与 Rust 全量测试通过（265通过、9忽略），含持久化、资料移动、重复单号与版本冲突测试；pnpm build 通过。正式构建及界面验收结果待追加。
- 正式 build-tauri-release.cmd 构建通过，根目录 EXE 已覆盖并启动；与 Release 均为 36,010,496 字节，修改时间 2026-11-14 00:27:52，SHA256 7397C49D33A8A5AECDC284CBF5FD98787DE01DEBB783A36E8F16F4E87AE6A928。
- 启动后读取确认 http://tauri.localhost/ 内嵌前端及采购履约看板导航入口。点击工具两次返回 coordinate input geometry is unavailable，刷新窗口后仍失败，未完成看板实际可见与文件/在线表格编辑端到端验收。未创建真实业务链路。

## 2026-11-16 GitHub 51ff1fb 启动器更新
使用 Ozon_analytics_server 已拉取的 51ff1fb 正式构建。构建前从原工作目录恢复缺失的同名运费 JSON，复用相同前端锁文件对应依赖。TypeScript/Vite 与 Tauri Release 构建通过。原工作目录 EXE 已覆盖，35984896 字节，SHA-256 820D01B7C6D346F4CBB89534FE110B5B4CF1234FE8F7E4369D799B2C27D4CDEE，与构建产物一致。已确认 Ozon ERP 窗口响应，未逐项验收采购功能。

## 2026-11-16 采购看板与单品广告补齐
从原工作副本 51ff1fb 重建，前次误用旁边的服务器源码目录。正式前端与 Release 构建通过，前端产物已确认包含采购履约看板。单品详情使用历史唯一归属且与货号同名的活动补齐没有 SKU 记录的日期，实际缓存验证 GJJB002-BLACK 11/14 为 858.06 RUB。已覆盖并启动原目录 EXE，36004352 字节，SHA256 CD2B095DB9E46A7417DCAB49114EE1C21FC55261FCB94AA1FE90A6D0F0590573，与产物一致。窗口正常响应，两处功能尚未完成桌面可见验收。

## 2026-11-16 WB 经营总览广告指标
新增今日、最近 7 天及所选日期的广告费、ACOS、TACOS，按店铺与莫斯科日期缓存推广统计；TACOS 采用已同步 FBS/DBS 有效订单金额。cargo check --locked、WB 8 项测试（1 忽略）、前端及指定 Release 构建通过。根目录 EXE 已覆盖，36082688 字节，SHA256 3382785D5EC1ACB9813AB2DA1A7D6E902B71A1417C4F8CEF8A63AF67E4AF66DE，与正式产物一致。启动确认内嵌前端，已在 WB 经营总览查看三个期间并实际同步，近 7 天覆盖 7/7。

## 2026-11-16 Ozon 订单发货来源

- 用真实货件验证 Ozon FBO 列表和详情的顶层 storage_type。pvz 对应从取货点发货，独立于买家收货方式。
- 每店数据库按货件号保存 FBO 发货来源。订单中心支持“从取货点”标签、服务端筛选及按当前区间同步来源。
- cargo check --locked、4 项订单同步测试、订单筛选 SQL 验证和 pnpm build 通过。另有 1 项依赖本地认证响应文件的旧测试按原配置跳过。
- build-tauri-release.cmd 构建完成，根目录启动器已覆盖、核对并启动。大小 36101120 字节，修改时间 2026-11-16 17:59:22，SHA-256 5C9145B4AF003ED39ECE765AE1FBE3A0A06F2109528DC64BC43415695E1D08E3。
- 正式版使用内嵌 tauri.localhost 页面。已在默认本土店验收最近 7 天取货点筛选，界面显示匹配 129 条，2026-11-16 的 6 笔 API 样本全部显示“从取货点”标签。

## 2026-11-17 月度盈亏费用精细分类

- 月度盈亏增加「费用精细分类」。按 Ozon Cash Flow 的服务代码汇总所选期间，区分 FBO 额外包装、包装材料、入库短缺及超量、投诉及两类罚款、评价费用、赔偿及返还等项目。
- Cash Flow 期间必须完整、连续且不重叠。无原始费用的分类显示「未查到」，未确认的图表分类单独标注。该视图不计入原盈亏汇总。
- cargo check --locked、财务分类测试、2026 年 10 月本地原始 API 缓存验证均通过。越库、额外包装、包装材料和赔偿返还金额已断言，并验证截断周期会被拒绝。
- 正式前端类型检查及构建通过。使用 build-tauri-release.cmd 生成并覆盖根目录 EXE，大小 36025856 字节，修改时间 2026-11-17 11:51:37，两份 EXE 的 SHA-256 一致：F45BC933BBEBC1E77832D074C9C43AF9A95F0BEF1DFEE986F6E5B5574CBBDB14。本次没有生成安装包。
- 已启动根目录 EXE，进程状态 HasExited=False，窗口标题：Ozon ERP。

## 2026-11-17 跨境店每日增长看板销售总额

- 在「出单件数」之后增加「销售总额」，使用当前店铺 Seller Analytics 本地缓存的 sales_daily.revenue 按日汇总，按店铺币种显示。有数据且销售额为零时显示 0，缺少日数据时显示「—」。
- cargo check --locked、product_traffic 相关测试、前端类型检查与 Vite 正式构建通过。用本地跨境店缓存验证了每日汇总包含有销售和零销售日期。
- 正式构建已覆盖根目录 EXE，大小 36022784 字节，修改时间 2026-11-17 14:50:38，两份 EXE 的 SHA-256 一致：3071BBC2716B4ECC2DCF312FD216151D27E0A4C41F9F04FEAC49ECEC9704A473。未生成安装包。
- 已启动根目录 EXE，HasExited=False。
- 正式窗口内嵌页面 tauri.localhost 已加载。在跨境店每日增长看板验证列顺序为出单件数、销售总额、总浏览次数，并确认金额按店铺币种正常显示。

## 2026-11-17 跨境增长看板人民币金额与按钮修正

- 每日销售总额复用经营总览的店铺汇率和金额换算函数。刷新诊断时一并重新读取每日数据。读取商品创建时间的按钮沿用增长中心的圆角按钮样式，移动至看板标题区。
- 真实缓存核对：2026-11-10 至 2026-11-17 原值 ₽141,674.99，店铺汇率 13，换算 ¥10,898.08。11 月 16 日 ₽60,777.77 换算 ¥4,675.21。cargo check --locked、product_traffic 相关测试、前端类型检查和构建通过。
- build-tauri-release.cmd 正式构建后覆盖启动器，大小 36019712 字节，修改时间 2026-11-17 14:57:26，SHA-256 一致：5BADB53AEA3A80D1F774FC1403E579E68BCBB9ABAD81FBC8281D3E428DD3591B。未重制安装包。

## 2026-11-17 经营周报利润变动记录

- 本土店经营周报加入「利润变动记录」。按店铺数据库和周结束日期保存初始基线与后续变化，记录北京时间、项目、变动前后金额和差额。
- 追踪税后利润、Finance 结算净额及组成、采购成本、头程、税费和回款手续费。打开或刷新所选周时比较，以分为精度避免重复记录。同步期间未打开该周时，下次读取会记录两次读取之间的累计差异。
- cargo check --locked、经营周报 4 项测试、正式前端类型检查和 Vite 构建通过。测试覆盖基线、重复读取、变动前后快照保留和周间隔离。
- build-tauri-release.cmd 正式构建并覆盖启动器，大小 36131328 字节，修改时间 2026-11-17 15:17:01，SHA-256 一致：5A72642205F02157AFE94821381D80F601221EDBABB4D88759D1C79ED65446EE。
- 已启动正式内嵌页面 tauri.localhost，界面核验了「利润变动记录」标签及 2026-11-09 至 11-15 周报的 ₽94,080.57 基线。

## 2026-11-17 单品与系列利润状态筛选

- 「单品与系列利润明细」在搜索框右侧加入全部、待确认、盈利、未盈利（含零）。按税后经营利润的显示精度分类，和关键词同时生效。系列汇总仅纳入符合筛选条件的商品，全店核对始终使用全部商品。
- cargo check --locked 与经营周报四项测试通过。

## 2026-11-17 单品广告费暂估

- 单品广告费按所选日期内 Performance 广告明细的 SKU 归集，店铺或活动级合计不分摊。缺少 SKU 广告明细时暂按 0 计算；已含在 Finance 净额内的广告扣款继续保留，避免把实际费用冲回。广告费和估算利润标红，本类商品仍归入待确认。
- 使用 11 月 9–15 日的缓存核对：WZW002-JUGLE-4X6 共 6 条 SKU 广告明细、合计 2,634.96 RUB；WZW002-WHITE-3X4 与 WZW002-WHITE-4X6 没有 SKU 广告明细。Rust 检查、单品利润相关测试与正式前端构建通过。
- build-tauri-release.cmd 正式构建并覆盖启动器，大小 36131328 字节，修改时间 2026-11-17 15:35:50，SHA-256 一致：0B902AF00EE572D4DE2DEC35BA13993682D79655ED3771839B470EAC475E6E46。

## 2026-11-17 单品利润筛选合计

- 在利润筛选旁加「计算筛选合计」，按当前关键字和状态汇总所有分页的税后经营利润，显示计入、估算和无法计算的产品数量；筛选或数据变化后清除旧合计。
- cargo check --locked、单品利润测试通过；复核了跨页、零值、亏损、暂估和缺失数据。
- build-tauri-release.cmd 正式构建并覆盖启动器，大小 36131328 字节，修改时间 2026-11-17 15:42:36，SHA-256 一致：38D243C15EA546F28569A09683E06547366C6EF684CF85A10AFF8920844F2775。
- 正式内嵌界面验收通过：筛选栏显示计算按钮，待确认结果跨 3 页共 68 项，显示 18 项估算计入及 50 项无法计算。

## 2026-11-17 商品中心条码标签下载

- 商品行新增 SVG 标签下载，工具栏新增批量下载。使用商品已保存的条形码生成 Code 128 标签；保留前导零、增加条码静区、不以货号或 SKU 补充缺失条码。原 CSV 导出仍用于条码清单。
- 验证了 Code 128 编码表、字母和数字条码校验码、重复与不支持字符处理；cargo check --locked、6 项条码相关测试及正式前端构建通过。
- build-tauri-release.cmd 正式构建并覆盖启动器，大小 36131328 字节，修改时间 2026-11-17 17:05:37，SHA-256 一致：A39563FAFBD23E5902FC78BF87DFFAEE326A19A24FDBB957896BB66BCC3BC8E3。
- 正式内嵌界面商品中心的单个和批量下载入口已核验，Windows 下载目录已生成 PT01 SVG，并核对 SVG 可解析且包含对应标签和条码图形。


### 2026-11-18 · Ozon 本土 FBO 选品

- 在「营销与洞察」新增「Ozon 本土选品」，预置两档各 10 款，并支持新增候选、编辑报价和按 ROI 查看达标前 10 款。
- 低价档校验售价低于 ₽300、整套采购 ¥1–3、ROI 至少 100%，并倒推其他费用上限。高价档校验售价高于 ₽1,000、ROI 至少 50%，并倒推到俄仓成本上限。报价和费率由操作者确认，页面编辑为临时测算。
- `cargo check --locked` 通过，`cargo test --locked` 269 项通过、10 项忽略。前端生产构建通过，10 项渲染和边界断言通过。
- 使用正式 Tauri 脚本构建并覆盖根目录 EXE，大小 36,135,424 字节，两份文件 SHA-256 一致。用户停止了电脑操作，启动和可见验收未完成。

### 2026-11-18 · 新品利润测算与采购单联动

- 新品利润测算依据宜智工作簿样例复原，已有 26 行完整样例对照利润、利润率、ROI、头程与回款。ROI 为利润除以采购价与头程合计。
- 采购价和单件头程自动计算。基础物流费按卖家售价和包装体积读取莫斯科至叶卡捷琳堡的现有费率，可手填并恢复自动。
- 支持按店铺新增、保存、打开、删除本机测算记录。采购单列表和明细通过现有命令只读查询，选中单条商品后带入新测算。
- Rust 检查成功，269 项通过、10 项忽略。前端生产构建通过，公式与费率边界、测算增删改查和多商品采购单单条导入测试通过。
- 使用正式 Tauri 脚本构建并覆盖根目录启动器，源与目标 SHA-256 一致。


### 2026-11-19 · 经营总览切换单品与系列

- 经营总览按当前店铺默认显示整店趋势。通过单品或自定义系列列表的「查看总览」切换同一图表和指标，保留日期范围，并提供「返回整店」入口。
- 单品按 SKU 查询，系列汇总实际成员 SKU。广告指标使用缓存中的 SKU 级数据。整店统计与净销售看板只在整店视图展示。单品与系列的退货和取消件数使用商品销售统计。
- `cargo check --locked`、前端生产构建和 `cargo test --locked --lib` 通过。Rust 测试 269 项通过，10 项忽略。SQLite 样例覆盖了 SKU 隔离、系列汇总、日期边界、无销售的广告日及无数据日期。
- 正式 Tauri 构建成功，已覆盖项目根目录启动器。文件大小为 36,120,064 字节，SHA-256 为 `4EC73D5CD9DD04D202CB5F6BA0E8ECBA17A0E2EAD462B7FAECF4B20316B52059`，与 Release 产物一致。
- 已启动根目录 EXE，确认加载 `http://tauri.localhost/` 的内嵌前端。实际窗口已观察到默认整店和切换后的系列标题、日期与指标。窗口检测到用户输入，未完成单品切换与返回整店的桌面点击验收。

### 2026-11-19 · 经营总览商品对比表与售后件数

- 单品及系列列表按经营总览日期显示平均售价、销量、销售额、广告费、TACOS、取消件数和退货件数，保留集群信息和原有操作。
- 表格和范围看板共同使用按 SKU、日期聚合的事件口径。同一 SKU 同一天同一类指标优先使用事件件数，缺少事件时使用商品销售统计。系列汇总成员数据，无可用记录显示破折号。
- Cargo 检查、Rust 测试（269 通过、10 忽略）和 SQLite 专项断言通过。专项验证覆盖事件优先、销售统计回退、仅事件日期和系列汇总。
- 前端生产构建与正式 Tauri 发布构建通过，已覆盖根目录程序并核对 SHA-256（6FBEA34B025713C91C9DB18D2D8842BBB73F22FC1D282441C079DEC927E25BB3）与发布产物一致，大小 36,165,632 字节。
- 启动正式程序后，从窗口确认已加载内嵌前端且商品表出现取消和退货列。桌面输入工具无法获取点击坐标，单品下钻的点击验收未完成。


### 2026-11-20 经营周报系列明细
- 周报按现有产品系列汇总销售及广告数据。TypeScript、Vite 和正式 Tauri Release 构建通过，根目录 EXE 已更新并校对 SHA-256。页面展示待验收。

- 系列明细新增销售额周环比、全店广告订单占比及平均单价。正式 Release 构建通过，根目录 EXE 已更新并核对 SHA-256。

- 系列广告订单占比分母改为系列内去重发货单数；历史周订单未同步齐全显示缺失。Rust 检查、周报测试及正式构建通过，已更新根目录 EXE 并核对哈希、启动，页面尚未人工验收。

## 2026-11-20 调整物流箱号位置与字重

- 对原始 PDF 绘图状态进行隔离，使用页面坐标在供应商信息右侧印制大号粗体箱号。
- cargo check、样表测试和正式前端构建通过。样表重新生成 45 张标签、13 个 PDF，并渲染检查箱号 39 和 11。已覆盖正式启动器，核对 SHA-256 一致并确认 ERP 窗口启动。


## 2026-11-23 商品中心导入新品利润测算

- 复用商品中心查询与卖家价格读取，支持搜索并选取单个 SKU，带入商品名称、采购成本、包装三边和重量。有效卢布卖家售价自动带入，缺失字段留空。
- cargo check、269 项 Rust 测试及正式前端构建通过。已覆盖并启动正式 EXE，SHA-256 与发布产物一致。真实店铺选品导入尚未执行。

## 2026-11-23 WB 商品销售筛选

- 经营总览可按货号或 WB 商品 ID 查找并多选商品，可将组合保存为当前店铺的本地系列。订单额、每日明细与订单中心按同一选择汇总。
- cargo check、269 项 Rust 测试及正式前端构建通过。已覆盖启动器并核对哈希，正式窗口加载内嵌前端。实际界面观察到选择 5 款商品后有效订单额从 ₽30,847 更新至 ₽28,151。

## 2026-11-23 WB 订单金额人民币补算

- 优先使用平台返回的有效卢布金额，缺失时按 12.5 RUB/CNY 换算人民币金额。WB 经营总览与 TACOS 共用该计算。
- 验证两笔实单及卢布优先和未知币种分支，269 项 Rust 测试与正式构建通过。已覆盖启动器并验证哈希，已执行启动，未核对新版界面金额。

## 2026-11-23 WB 广告费币种修正

- 广告费以人民币显示，TACOS 按 12.5 RUB/CNY 将广告费换算为卢布，再除以同期全店有效订单卢布金额。ACOS 沿用广告报表原始口径。
- 截图样例计算、cargo check、269 项 Rust 测试及正式构建通过。已覆盖启动器、核对哈希并执行启动。未复核新版界面的实际店铺金额。

## 2026-11-23 WB 商品广告归因

- 广告同步保存每日和商品 ID 级花费、归因销售额及广告订单，经营总览新增销售额、销量、广告订单及其占比，联动商品和系列筛选。旧广告缓存需重新同步。
- cargo check、269 项 Rust 测试及正式前端构建通过。启动器已覆盖并核对 SHA-256，已执行启动，实店广告同步未验收。

## 2026-11-23 约仓计划越库费用

- 供应单预约新增越库费用，按申请及子供应编号精确匹配本店已同步的两类越库流水，汇总净入账费用及最近入账日期，并标记待核对子供应。
- cargo check、270 项 Rust 测试与正式构建通过。启动器已覆盖、核对 SHA-256 并启动。实际店铺供应单界面金额尚未验收。

## 2026-11-23 正式覆盖升级包

- 使用正式发布脚本 --installer 构建 NSIS x64 安装包，内置 WebView2 离线组件。发布安装包目录已保存成品与 SHA256SUMS.txt。
- 本机没有已登记的旧版 NSIS 安装，已覆盖项目目录启动器，校验与 Release 一致并确认 Ozon ERP 窗口从该路径启动。未执行已安装副本的原位升级验收。

## 2026-11-24 库存明细供应链数量编辑

库存管理可双击编辑生产、国内仓、海外在途和海外到仓。Enter 保存，Esc 取消。手动数量按店铺数据库、SKU 和阶段持久化，优先用于明细及顶部汇总。

`cargo check --locked`、6 项库存相关 Rust 测试和 `pnpm build` 通过。用内存 SQLite 验证了飞书默认值、四阶段覆盖、零值、重复编辑及 SKU 隔离。使用 `desktop-next/scripts/build-tauri-release.cmd` 完成正式打包并覆盖根目录 EXE。两个 EXE 均为 36,691,968 字节，修改时间为 2026-11-24 09:50:51，SHA-256 均为 `9FEC397B5BB2E587874242A5C3C9D2325DAA99FBC44D16B107548B35B321D431`。

已启动根目录 EXE，确认从内嵌页面加载，库存明细显示四项编辑入口。桌面自动化检测到用户输入，真实界面中的双击保存流程未完整验收。

## 2026-11-24 采购履约与库存阶段联动

按当前店铺唯一采购单号关联链路，使用采购单 SKU 或唯一匹配货号及整件数量。工厂发货／装箱完成后由生产进入国内仓，发往海外完成后转海外在途，海外到仓完成后转海外仓，送仓完成后退出这四项。已联动的 SKU 以履约批次合计为准，其他 SKU 沿用手动值与飞书数据。旧链路在对应店铺打开并保存一次即可确认归属。

通过 cargo check --locked、采购看板与库存 Rust 测试及 pnpm build。内存 SQLite 验证了完整阶段迁移、同 SKU 多批次、货号匹配、未同步 Ozon 商品、手动值回退和重复单号防重。使用 desktop-next/scripts/build-tauri-release.cmd 构建并直接覆盖原根目录 ozon-analytics-next.exe。文件大小 36,592,640 字节，修改时间 2026-11-24 10:03:28，SHA-256 为 83B1EA6B05EBD00D8ECAE6F7503D953EDC6D1D5ABB097C4E5583802E367E83A9，与 Release 产物一致。已从原启动器启动并确认加载内嵌页面。桌面输入被用户操作打断，未完成界面端到端验收。临时验收副本已清理。

## 2026-11-24 履约链路产品明细

在采购履约看板新增库存同步产品，可逐项编辑 SKU／货号、名称和数量，支持载入采购单产品后调整。链路自定义明细随阶段进入库存汇总，空明细取消该链路的产品贡献。未配置自定义明细的链路仍使用采购单数据。

cargo check --locked、履约和库存 Rust 测试、前端构建均通过。内存 SQLite 验证了自定义数量、阶段变化、清空明细和旧链路回退。已用正式构建脚本直接覆盖原 ozon-analytics-next.exe，大小 36,569,600 字节，修改时间 2026-11-24 10:19:37，SHA-256 CB5E0165B0545EE675EBC5D0F6A5A11A2DFBAF5946960BB1500D625E959D7179，与 Release 产物一致。启动验证时用户停止桌面操作，未确认窗口启动及界面端到端流程。

## 2026-11-24 WB 每日价格变动记录

已接入 WB 全店每日价格读取，程序运行时按北京时间每日同步，失败后由后台重新检查。按店铺、商品和规格保存价格基线及变动记录，覆盖原价、折后价、普通折扣和 WB Club 折扣与会员价。页面支持按日期和商品筛选。近期匹配到的 ERP 同字段改价任务显示任务号，其余标记来源待核实。

cargo check --locked、2 项 WB 价格相关 Rust 测试和 pnpm build 均通过。正式构建脚本生成 Release 并直接覆盖根目录 ozon-analytics-next.exe。两个文件均为 36,759,040 字节，修改时间为 2026-11-24 10:39:22，SHA-256 均为 F51B2DD075D357140C23E0312833AE969F385287A37AC76467496368109668CF。已通过原启动器启动内嵌页面并进入 WB 价格与利润监控，确认每日价格变动入口与今日全店已同步状态。真实价格变化的记录及归因通过隔离测试验证，桌面验收未提交任何改价。

## 2026-11-24 WB 库存与销量预估

WB 工作区新增库存与销量预估。按店铺分别读取 WB 仓库存、卖家仓库存及历史成交，支持按仓和商品筛选、可售合计、近 7／30 个完整自然日日均和未来 7／14／30 天预估，显示预计可售天数。

cargo check --locked、WB 库存 Rust 测试和 pnpm build 通过。使用正式发布脚本构建并覆盖原根目录 ozon-analytics-next.exe，文件大小 36,744,192 字节，修改时间 2026-11-24 15:28:11，SHA-256 为 24BA5D272FBBE872C2E7C31473FB4BA8887D567136DF2E2A056CA1573239342C，与 Release 产物一致。启动验收时用户按 Escape 停止桌面操作，尚未确认新版页面与真实店铺接口。

## 2026-11-24 越库个别箱装箱数量

补货装箱支持按批次箱号维护少数箱子的实际件数，计入草稿、汇总和 Excel 逐箱明细。越库货位显示各 SKU 的分配差额，并明确逐箱编辑入口。

cargo check --locked、4 项装箱 Rust 测试和前端构建通过。测试核对 Excel 逐箱写入 10、6 件和合计 16 件。已用正式脚本构建并覆盖原根目录 ozon-analytics-next.exe，大小 36,760,576 字节、修改时间 2026-11-24 17:28:30，SHA-256 为 5D99DD7CA7F7B0EA293BF1C49FCF81DA54A14C801EEA67D2B96405EE38A3B613，与 Release 一致。已启动内嵌页面，打开补货装箱前用户按 Escape 停止桌面操作，未完成界面验收。

## 2026-11-24 越库箱唛逐箱件数

从 Ozon 货位的货品明细读取每个 SKU 在对应箱唛下的实际件数。数量齐全且同 SKU 有过半箱子使用同一件数时，将件数不同的箱唛标为特殊箱。页面及箱唛 Excel 均显示逐箱件数和标记，旧缓存可通过重新读取补全。

cargo check --locked、4 项供应单箱唛 Rust 测试和前端构建通过，验证了 14／10／14 件中特殊箱的 Excel 输出、数量缺失和旧缓存兼容。已使用正式构建脚本覆盖根目录原启动器并校验，修改时间 2026-11-24 17:47:43，大小 36,815,872 字节，SHA-256 为 0B90944DC90AABA05F1FA99810DF6DFBDC174A3F532BA1AD75A20BFDCBD66437。已启动内嵌页面。用户按 Escape 结束桌面操作，真实供应单中的逐箱数量尚未现场验收。


## 2026-11-25 WB 库存管理

WB 菜单中的库存与销量预估入口调整为库存管理，保留库存同步和销量预估。卖家仓明细支持按仓库和商品规格修改可售量，使用 WB Marketplace 库存接口的 chrtId 字段。平台回读确认后更新店铺库存缓存。

cargo check --locked、WB 库存相关 Rust 测试和 pnpm run build 已通过。
正式脚本构建成功。Release EXE 修改时间 2026-11-25 10:52:52，大小 36814336 字节，SHA-256 为 56789FBA4A539747A333059A4DD595FA85B9A89CA6BA53A719AD4A33CE8F6C1D。旧版运行中并锁定根目录 EXE，自动审批因可能丢失未保存状态而拒绝关闭旧版。根目录覆盖、启动验收和真实库存写入验证待完成。

已使用上述 Release EXE 原位覆盖根目录启动文件，两者 SHA-256 一致。新版已启动并加载内嵌前端，已看到 WB 库存管理页面、卖家仓库存明细及修改库存按钮。未提交真实库存变更。开发要求已明确根目录固定启动文件只做原位覆盖。

## 2026-11-25 WB 选择商品加入库存

库存明细增加加入库存入口。读取当前店铺的卖家仓和 WB 商品卡规格，支持按商品编号或卖家货号搜索。新增前检查目标仓的现有库存，平台确认后将新增行写入本地明细。清理库存面板内误显示的换行标记。
cargo check --locked、WB 库存相关 Rust 测试、pnpm run build 及正式发布脚本通过。Release 时间 2026-11-25 16:56:27，大小 36729856 字节，SHA-256 为 7E32718087F8933C660186DB33843279469181FB487CBC7E862F0A74E31D43D5。 根目录启动文件替换未完成。The process cannot access the file 'D:\ozon软件\Ozon_analytics_ui_upgrade_source\Ozon_analytics_ui_upgrade_source\ozon-analytics-next.exe' because it is being used by another process.
已原位覆盖根目录 EXE，SHA-256 与 Release 一致，为 7E32718087F8933C660186DB33843279469181FB487CBC7E862F0A74E31D43D5。

## WB 搜索词效果评估模板初版

经营总览的广告表现增加搜索词效果评估模板，按广告活动编号及 WB 商品编号查询近 30 天的逐日搜索词组。按近 14 天聚合评分、近 7 天观察和近 30 天同活动商品基准计算。用户可编辑五项权重、目标 CPA 和运营阈值，逐词标记相关性，并按店铺保存模板。目标 CPA 使用广告账户币种，初版按单个活动和商品查询。
cargo check --locked、WB 操作模块测试（8 通过、2 跳过）、前端构建及正式发布脚本通过。Release 时间 2026-11-25 17:28:21，大小 37006336 字节，SHA-256 为 7618760C2106DAEB7454005990D64A33F1A26275BF49F3110EDEE9CFAB2EFD32。 启动文件尚未覆盖。The process cannot access the file 'D:\ozon软件\Ozon_analytics_ui_upgrade_source\Ozon_analytics_ui_upgrade_source\ozon-analytics-next.exe' because it is being used by another process.
搜索词模板版本已原位覆盖根目录启动文件并核对 SHA-256，值为 7618760C2106DAEB7454005990D64A33F1A26275BF49F3110EDEE9CFAB2EFD32。

## WB 广告优化与评估独立模块

WB 工作台左侧新增广告优化与评估导航。将搜索词模板及结果表移入独立页面，沿用店铺选择和已保存的模板参数。经营总览保留广告汇总指标。
Rust 检查、WB 操作测试（8 通过、2 跳过）、前端与正式构建通过。Release 时间 2026-11-25 17:34:17，大小 37006336 字节，SHA-256 B3A548B851EC50CE8365693173DFCBCC465552765EF1AA4134EC086D7A23CB2A。 启动文件尚未覆盖。The process cannot access the file 'D:\ozon软件\Ozon_analytics_ui_upgrade_source\Ozon_analytics_ui_upgrade_source\ozon-analytics-next.exe' because it is being used by another process.
独立广告模块已覆盖根目录原启动文件并校验 SHA-256 B3A548B851EC50CE8365693173DFCBCC465552765EF1AA4134EC086D7A23CB2A。

## WB 逐日广告花费

广告优化与评估增加逐日广告花费，支持选定 1 至 50 个活动和最多 31 天。用活动元数据判定计费方式与币种，按日汇总活动广告统计中的展示、点击和花费。CPM 与 CPC 从累计花费和累计展示或点击计算，缺少指标时显示空值。计费方式和币种各自汇总。
Rust 检查、WB 操作测试（8 通过、2 跳过）、前端及正式发布构建通过。Release 时间 2026-11-25 17:46:49，大小 36778496 字节，SHA-256 038C3A4A8C3B7EE366086B20C7EF83FE80BA2B0D7E37A94D007B628457E20D8F。 已原位覆盖根目录启动器，SHA-256 一致。

## WB 搜索广告成交商品归因

通过广告活动 V4 统计读取搜索广告位实际成交商品、归因类型、订单量和销售额。活动评分计入直接、关联与同卡跨商品成交，以目标 CPA 达成度和成交规模计分。词组接口缺少成交商品连接字段，词组评分继续基于其原有归因。

## WB 广告活动自动读取

进入广告优化与评估时，自动按分页读取当前店铺可由 WB 广告接口列出的活动。逐日花费按名称多选，搜索词和成交归因共用活动下拉。WB 返回投放商品列表时可直接选择商品。
cargo check --locked、WB 模块测试（8 通过、2 跳过）、前端与正式构建通过。EXE 已原位覆盖并核对，时间 2026-11-25 18:03:07，大小 36938752 字节，SHA-256 B7B1F6C9778169F18B03A9F8BD534166DD8DA09AE896112F5FF8EFC527448DC4。


## WB 促销活动

WB 工作台新增独立促销日历，按选定店铺读取本地记录，支持手动同步、名称与 ID 搜索和状态筛选。同步沿用现有价格中心的 Wildberries 促销接口与缓存，范围为过去 30 天至未来 180 天。页面显示莫斯科及中国时间。

`cargo check --locked` 和价格中心测试（2 项通过）通过。直接运行 `pnpm build` 时依赖校验因无法创建符号链接受阻，正式发布脚本内的 TypeScript 检查和 Vite 构建通过。Release 已覆盖根目录 EXE，大小 36938240 字节，SHA-256 为 052974BBC49863B5EEC8641A4F7DF084E602D1601DDF3F62BF8CE1CE49810F10。已启动核验内嵌前端、WB 菜单、同步按钮、筛选和空列表。真实店铺接口回包尚未验证。

## WB 促销商品管理

促销列表新增商品管理。普通促销支持分页查看可报名商品和已参与商品、预览 WB 活动价、选择生效时间并提交报名。提交前回读并核对活动价与商品资格，成功响应显示 WB 上传任务号，后续可刷新参加状态。公开促销接口提供按平台活动价报名，取消参与、自定义活动价和自动促销商品管理由卖家后台处理。

`cargo check --locked` 和价格中心测试（2 项）通过。直接 `pnpm build` 因依赖校验无法创建符号链接受阻，正式发布脚本内的 TypeScript 和 Vite 构建通过。Release EXE 已覆盖根目录并核对，大小 37051392 字节，SHA-256 05034C65A11112DA6405DBD557AEAB2B1083F048EBA5A5CFD40B3C0832524391。新版已启动并验证内嵌前端、商品管理入口和自动促销管理面板，真实普通活动报名未执行。

## WB 经营看板对齐 Ozon

经营总览改为双摘要卡、全宽业绩趋势和下方履约进度。趋势展示卢布销售额、有效销量和人民币广告花费，缺少广告覆盖时留空。支持最近 7 天、最近 30 天及原有日期和商品筛选，点击趋势日期进入订单明细。

Rust 检查及 WB 测试通过（8 通过、2 跳过）。直接 pnpm build 的依赖校验因符号链接权限受阻，正式脚本内 TypeScript、Vite 和 Release 构建通过。根目录 EXE 已覆盖并启动，验收确认内嵌前端、双摘要及三条曲线可见。SHA-256 C1D874906FC149E4C06BE47264677070BA126383ABBF39D65D738B45AF896ACC，大小 37051904 字节。

## WB 看板币种与商品编辑

经营看板按 WB 卖家类型统一金额，跨境以 CNY 展示，本土以 RUB 展示。历史广告缓存采用店铺广告原币假设，订单金额按现有 ¥1 = ₽12.5 换算，TACOS 在销售金额与广告覆盖完整时使用同币种计算。摘要数字按单行基线对齐。

WB 商品编辑支持当前店铺商品查询、标题和描述更新、图片预览及 HTTPS 直链增删排序。提交时回读商品版本，并保留接口支持的规格、属性和文档字段。正式发布构建、Rust 检查通过，WB 测试 8 项通过、2 项跳过。直接 pnpm build 因符号链接权限受阻，正式脚本内 TypeScript 与 Vite 构建通过。EXE 已覆盖、核对并启动，SHA-256 122152B944D814D3CE635824A41CBED087BA13AFB0B089F01DC88681B560580F，大小 37125120 字节。桌面已核验内嵌页面、跨境看板金额和商品编辑入口，用户终止 Computer Use 后未继续验证商品读取、本土显示或真实写入。

## WB 业绩曲线展开动效

曲线进入页面和重新选取数据时按 1.2 秒渐出动画展开，服从系统减少动态效果偏好。Rust 检查通过，WB 测试 8 项通过、2 项跳过。直接 pnpm build 受符号链接权限限制，正式脚本内 TypeScript、Vite 和 Release 构建通过。根目录 EXE 已覆盖并启动内嵌前端。大小 37125120 字节，SHA-256 D013A0A0AB3F1ABE496F661865EC8E47C6D11CF22D1BE18909FCCA49C3C0179B。桌面验收因用户按 Esc 停止，未观察到完整动画。

## WB 周报、月报与商品中心

WB 工作台新增独立经营周报、经营月报和商品中心。报表按莫斯科周一或自然月分期，汇总已同步订单的订单量、有效订单、取消拒收和销售额，继承店铺币种。商品中心增加列表主图并保留搜索、分页、图片预览与商品编辑。

Rust 检查及 WB 测试通过（8 通过、2 跳过）。直接 pnpm build 的依赖校验受符号链接权限限制，正式脚本内 TypeScript、Vite 与 Release 构建通过。已覆盖并启动根目录 EXE，大小 37124608 字节，SHA-256 FAF315F7F48715554166704905B83FAF9230432B4CCE545009E2F25048F4A226。桌面已确认内嵌前端、三个菜单与周报页面；月报和商品中心未完成逐页桌面操作验收。

## WB 经营周报利润与广告口径

按订单创建周汇总广告费、广告归因订单、总订单、ACOS 和 TACOS。利润只取已签收和本机逐单明确确认到账的订单，以实收净额扣采购、按仓库规则计算的仓配费用及整周广告费。国内仓规则采用固定费加计费重量乘单价，海外仓按商品头程、仓库操作费、仓库出仓费和商品后段费计算。缺少费用或广告覆盖时利润显示待确认。仓库规则和实收凭证按店铺及币种存于本机。

Rust 检查、WB 测试（8 通过、2 跳过）及正式脚本中的 TypeScript、Vite、Release 构建通过。直接 pnpm build 因符号链接权限受阻。根目录 EXE 已覆盖和启动，大小 37125120 字节，SHA-256 8450A9BDB2E0FA05ECEACCA054775D28EA08866B26A011B76707DFD873A87DB4。已核验内嵌页面及指标、仓库和回款入口，未录入真实回款做利润对账。


## Ozon 与 WB 广告预算管理

WB 经营总览手动及定时同步纳入广告，订单退货与广告依次执行并独立报错。广告活动表提供账户余额、活动预算、期间费用、曝光、CTR、归因订单及活动充值确认。Ozon 广告运营顶部增加活动 ID、名称、周预算和费用管理，复用已有周预算写入流程。活动弹窗提供按店铺、活动及 SKU 保存的手工售价与出价对比图。

Rust 检查、WB 测试（8 通过、2 跳过）及正式脚本中的 TypeScript、Vite、Release 构建通过。直接 pnpm build 受符号链接权限限制。根目录 EXE 已覆盖并启动，大小 37167616 字节，SHA-256 ACE4FBE4E02B50E60E7BBF479A1FF1854EFB883ADFACFF8A05B9647BFCF73AF9。桌面验收确认内嵌前端、Ozon 活动表和预算入口。WB 页面及真实预算写入、充值未做桌面端交易验证。

## Ozon 广告运营子页

广告运营拆为活动与预算、投放概览、产品系列、单品分析四个入口。默认展示活动与预算，切换时保留当前日期、搜索条件和系列选品。

Rust 检查、广告相关测试（28 通过）、正式脚本内 TypeScript 与 Vite 构建及 Release 构建通过。直接 pnpm build 受符号链接权限限制。根目录 EXE 已覆盖并启动，大小 37167616 字节，SHA-256 782EAAF6247786B4AF697AFBAB503087C0F89C2A4B8666A3CA8AEFAE06A8E7A8。已检查内嵌前端，桌面操作因用户按 Esc 停止，子页未逐一验收。

## Ozon 昨日 SKU CPC 自动填报

活动监控按莫斯科昨日读取同活动同 SKU 已同步的点击计费记录，以花费除以点击量填入观察表单。支持手填覆盖，保存时区分 CPC 日期与手填来源。缺少数据留空。

Rust 检查、广告测试 28 项及正式脚本内 TypeScript、Vite、Release 构建通过。直接 pnpm build 受符号链接权限限制。根目录 EXE 已覆盖并启动，大小 36934656 字节，SHA-256 C62EC796918B9029999539173301474FE4558DDF5BCC103EFC3771C9F353997E。用户按 Esc 停止桌面验收，未核对真实 SKU 自动填值。

## Ozon 广告活动宽表、商品预览与 CPC 趋势

广告活动与账户清单合并成宽表，活动预算在弹窗集中维护。活动弹窗通过 Performance API 读取 SKU 并关联本机图片和 SKU 广告明细。售价与出价记录常驻，通过活动商品下拉选择 SKU。活动图表新增独立 CPC 刻度及悬浮金额，日周月均按花费除以点击量，无点击留空。

Rust 检查、广告测试 28 项和正式脚本中的 TypeScript、Vite、Release 构建通过。直接 pnpm build 受符号链接权限限制。已覆盖并启动根目录 EXE，大小 37071360 字节，SHA-256 136A1009EE6283D8DC8FFC26468ACA127D4C55AAFD804FC90444C5B8659D4F36。桌面确认活动商品 API 读到数据、SKU 下拉、CPC 紫线及 2026-11-24 悬浮值 ₽5.0930。部分活动若 API 暂不可用会回退到已同步 SKU。

## Ozon 广告曝光曲线与自定义日期

活动趋势增加曝光数曲线及独立刻度，按日展示已同步数据，按周、月加总。广告运营主表、投放概览及单品分析支持自定义起止日期，快捷周期可清除自定义范围。

Rust 检查、28 项广告测试、TypeScript、Vite 与正式 Release 构建通过。直接 pnpm build 受符号链接权限限制。根目录 EXE 已覆盖并启动，大小 37071360 字节，SHA-256 409637FE74B43866A9CB86B309208B46B9951EF387902FF2B9F755CE36F50B57。内嵌前端启动已核验，用户按 Esc 停止页面操作，未现场核验日期选取与曝光曲线。

## WB 官方周度销售报告查看器

经营周报以导入的 WB XLSX 为数据源，按工作表保留原始列顺序和单元格值，支持工作表切换、分页和字段说明。按店铺保存最近导入的工作簿数据。样表用相同 Calamine 读取器验证，三张表分别为 40×79（含表头）、14×16、18×17。

Rust 检查、WB 测试（8 通过、2 跳过）和正式脚本内 TypeScript、Vite、Release 构建通过。环境没有 pnpm，构建脚本在内置 Node 缺失时回退到 PATH 中的 Node。根目录 EXE 已覆盖启动并确认内嵌前端，大小 36840448 字节，SHA-256 2057E631C1A097F5DFF436B4E9DC12CAA8165C13344206AC55DBE034460EA89A。未在真实店铺执行桌面导入。

## WB 官方周报自动读取

经营周报默认按莫斯科日期加载最近已结束完整周，使用 Finance 销售报告明细接口。支持历史周、主动刷新、按店铺及周次缓存，保留 API 全部返回字段和原币。XLSX 查看入口保留在本地工作簿子页。

Rust 检查、WB 测试（8 通过、2 跳过）、正式脚本内 TypeScript、Vite、Release 构建通过。当前环境无 pnpm。根目录 EXE 已覆盖启动并核对内嵌前端，大小 37006336 字节，SHA-256 34692B6538B61F8FF2B6A6474A10177BD7CF58E413806AC912F4AC50A77805E1。用户按 Esc 停止桌面验收，未验证真实财务回包。

## WB 周报按商品和发货仓整理

通过财务报告列表显示官方汇总，销售明细按 WB 商品编号、发货仓、币种分组。优先以 SRID 匹配订单仓，无法匹配时保留报告仓。采购、头程、海外仓操作和跨境费用按周、分组在本机填写。利润以官方应付总额扣录入成本，再扣尚未包含在平台扣款的广告费用。广告支持同期同步和完整周覆盖检查。

Rust 检查、WB 测试（8 通过、2 跳过）、正式脚本的 TypeScript、Vite 和 Release 构建通过，当前环境无 pnpm。根目录 EXE 已覆盖启动，大小 37101568 字节，SHA-256 D6AF33CBAA7D56F3CDF0A77970DEAB7B29A839D02A1D948F0F36058D34C9FF1C。桌面核对报告 2001261086 销售 1543.05 CNY、应付 1167.13 CNY、同周广告缓存 407.64 CNY 且覆盖 7/7 天，已确认商品分组及未填成本的待确认状态。未录入实际成本或发起广告刷新。

## WB 商品缓存与周报成本联动

商品中心首次读取全量商品，之后按店铺使用 SQLite 缓存，搜索和分页在本地执行。「更新商品」完成后整体替换缓存。单件商品成本、头程、长宽高和重量存于本机。周报根据仓库规则按商品联动核算，国内直发仅扣商品成本，财报跨境运费不再另算。海外仓按签收件数计头程和操作费，商品成本按非负净销售件数计，卢布报告沿用 12.5 换算。

Rust 检查、WB 测试（8 通过、2 跳过）和正式 TypeScript、Vite、Release 构建通过。环境无 pnpm。根目录 EXE 已覆盖并启动，大小 36977152 字节，SHA-256 713815C87F2B73C21E0521E3FDE45516CBD485A41771A89212C8AA07B48BE0D9。确认桌面内嵌页面和入口，桌面助手无法继续获取前台进程，未做真实成本和仓库规则录入验收。

## WB 周报商品成本修正与系列同步

周报标准化币种大小写并清理商品编号空白。商品采购成本独立于仓型和财务金额完整性显示，仓型只决定头程与仓库操作费。商品编辑按同店铺缓存的卖家货号前缀预览匹配，经确认后批量写入单件采购成本，保留其他成本与规格。

已验证四种周报成本情形，以及 F5067 前缀匹配、大小写和非成本字段保留。Rust 检查、WB 测试（8 通过、2 跳过）及正式 TypeScript、Vite、Release 构建通过。环境无 pnpm。根目录 EXE 已覆盖并启动，大小 36977152 字节，SHA-256 0DB714D8E36E6366B5D8D7EA5699DE487695FFC99C0734E097245E5145F5D468。桌面助手未能读取前台页面，未执行真实店铺批量覆盖。

## WB 官方汇总缓存与系列规格同步

官方周报汇总按店铺及周次写入 SQLite，优先读取缓存。更新成功保存当前与上次快照并展示报告级字段变化，接口失败或空回包保留已有非空缓存。系列货号批量同步扩展到非空的采购成本、头程、长宽高及重量。

系列字段合并检查、Rust 检查、WB 测试（8 通过、2 跳过）及正式 TypeScript、Vite、Release 构建通过。环境无 pnpm。根目录 EXE 已覆盖启动并确认进程的主窗口存在，大小 37020160 字节，SHA-256 AB963DB856E6379EB4874270A322BB2BF559AD76CA3BE8DF6570D6A16F231900。桌面助手未能枚举到该窗口，未现场核对真实变更明细或执行批量写入。

### 2026-11-27 · WB 周报渠道利润与广告活动竞价

- 周报按国内和海外发货仓核算渠道毛利润，按结算销售订单比例分摊同周广告费，展示渠道净利润和海外仓 ROI。新增实际投入拆项、净利润率、结算回款率和渠道净利润与官方口径的差额。国内直发运费沿用官方财报扣款。
- WB 广告活动支持双击或点击名称打开详情。弹窗复用预算、统计接口，读取投放位置和商品竞价，提交前核对旧值，收到 WB 确认后更新显示。
- `cargo check --locked` 通过，WB 相关测试 8 项通过、1 项需真实样本而跳过，前端 TypeScript 与 Vite 构建、周报模拟数据校验及正式 Tauri Release 构建通过。根目录 EXE 已覆盖并启动，大小 37,057,536 字节，SHA-256 为 `3B5B3ED9EB7FF76F44C0EA4697E492D767DBD9176B3E4BB5B266919C34696DAA`，与 Release 一致。用户停止桌面操作，可见验收未完成，未提交真实竞价。

### 2026-11-27 · Ozon 广告活动多选汇总

- 活动与预算新增只读多选看板，按当前店铺与日期汇总曝光、点击、订单、消耗及归因销售，按总量计算 CTR、CPC、ROAS、ACOS；搜索保留选中项，区间无记录的活动会提示覆盖情况。
- `cargo check --locked`、广告历史测试（7 通过、3 跳过）、多选模拟校验及正式构建入口的 TypeScript、Vite、Tauri Release 均通过。用户停止桌面操作，根目录覆盖、启动及可见验收未完成。

- 后续按用户要求覆盖根目录启动文件并启动。覆盖后大小为 37,061,632 字节，SHA-256 为 `341402FB44B3617E3DD622153B77C1319D3756235580F295F4EE04444EE00EF0`，与正式产物一致。

### 2026-11-27 · Ozon 活动趋势和 WB 竞价修复

- Ozon 所选活动看板新增按日、多活动双轴折线，保留区间汇总，缺失日期留空。WB 商品竞价兼容 v3 投放位置及竞价数组，保留旧响应兼容、提交前旧值核对和平台回执确认。
- cargo check、广告历史测试 7 项、WB 测试 9 项、SQLite 与折线模拟检查、TypeScript/Vite 及正式 Tauri Release 构建通过。根目录启动器已替换并启动，大小 37,176,320 字节，SHA-256 为 88CCA72236A31F3750A28AAF16791B7C3A88C6114E6933E6DB102AF5EB5DB6BB，与正式产物一致。确认新版窗口打开后，用户停止桌面操作，可见验收未完成，未提交真实竞价。

### 2026-11-30 · Ozon 广告活动单品经营总览

- 广告详情按活动商品 SKU 和活动商品统计周期读取既有单品总览，复用指标卡和趋势图。TACOS 使用该 SKU 全部广告花费除以同期总销售额。
- Cargo 检查、广告历史测试（7 通过、3 跳过）、TypeScript/Vite 及正式 Tauri Release 构建通过。根目录启动器已覆盖，大小 37,176,320 字节，SHA-256 为 E60839154F1DA34876F981A007B0098EB44439EEC3DA8D26E426384C8BE09E32，与构建产物一致。已找到新版窗口，桌面操作被用户停止，页面和实际 SKU 数据未完成可见验收。

- 单品经营总览新增 CVR（同期广告订单 ÷ 广告点击），经营总览和广告弹窗共用。Cargo 检查、广告历史测试与正式前端/Release 构建通过。根目录程序已覆盖并发起启动，大小 37176320 字节，SHA-256 为 7FC2964C9E9E1DA03DA08285AEE97FDC8F5A88A4DCEEF1A340C5AAD6ED2DB4C6。桌面操作被用户停止，可见验收未完成。

- Ozon 单品经营总览趋势图新增每日 TACOS 折线、百分比轴和悬停值。缺数据、销售额非正时留空。Cargo 检查、广告历史测试、图表模拟数据、TypeScript/Vite 和 Tauri Release 构建通过。根目录启动器已覆盖并发起启动，37,176,320 字节，SHA-256 B538304A931A674568DC38ADD5AA2C3987460605CFC19AB7A6F3C86093DD35AC。桌面操作被用户停止，界面验收未完成。

### 2026-11-30 · 采购单商品联动采购合同

- 合同可读取已保存采购单的商品、SKU、数量、单位和单价，可选含税口径，合同草稿保存来源采购单。再次带入先确认替换。
- Cargo 检查、合同测试、导入模拟校验、TypeScript/Vite 和正式 Release 构建通过。根目录启动器已覆盖并确认内嵌 ERP 已加载，大小 37,191,168 字节，SHA-256 1772B1C8C363CEC1839EF27996BC1F154B9E508C3368BB3451A6626DF9C43485。桌面操作被用户停止，合同页实单导入验收未完成。
## 2026-11-17 本机拉取与正式构建
- main 从 51ff1fb 快进 4 个提交至 11d794e。
- cargo check --locked、Rust 测试（269 通过、10 忽略）、pnpm build 与指定 build-tauri-release.cmd 通过。
- 根目录 EXE 已覆盖并启动。两份 EXE 均为 36,141,568 字节，修改时间 2026-11-17 20:53:50，SHA-256 均为 BDA9BDE117A514805CBF26C1E39EC13922EE2647BEDD58833AC6D142AFADB0CD。
- 已确认 tauri.localhost 内嵌页面及经营总览，成功切换至 WB 工作区。用户按 Esc 停止桌面控制，WB 定价和对账未完成详细验收。


## 2026-11-18 本机拉取与正式构建
- main 从 11d794e 快进至 9e649ad，包含 Ozon 本土选品与新品利润测算，保留本地架构记录及费用核对报告。
- cargo check --locked、Rust 测试（269 通过、10 忽略）、pnpm build 与 build-tauri-release.cmd 通过。
- 根目录 EXE 已覆盖并启动。与 Release 大小、修改时间及 SHA-256 一致，36,149,760 字节，2026-11-18 21:22:33，065B90F083A108B8C789DD4CD31A0CDE32D19F5FDEED3906451A20480EC1BB2B。
- 已确认 tauri.localhost 内嵌前端正常加载。用户按 Esc 停止桌面控制，新增页面未完成可见验收。


## 2026-11-19 本机拉取与正式构建
- main 从 9e649ad 快进至 7de3a48，保留本地记录。
- cargo check --locked、Rust 测试（269 通过、10 忽略）、pnpm build 与 build-tauri-release.cmd 通过。
- 根目录启动器已覆盖并启动，与 Release 大小、修改时间和 SHA-256 一致。大小 36,176,384 字节，修改时间 2026-11-19 21:27:06，SHA-256 9EDBD7C892811A42825E84D299A71264E652F19DE5133CEB27D854827516088D。
- 已确认 tauri.localhost 内嵌前端和商品对比表的平均售价、取消件数、退货件数列。桌面工具的按钮状态失效，单品和系列切换未完成验收。


## 2026-11-21 本机拉取与正式构建
- main 从 7de3a48 快进至 2d79407，保留本地架构记录及费用核对报告。
- cargo check --locked、Rust 测试（269 通过、11 忽略）、pnpm build 和 build-tauri-release.cmd 通过。
- 根目录 EXE 已覆盖并启动，与 Release 大小、修改时间及 SHA-256 一致。36,663,808 字节，2026-11-21 11:53:32，C4277EF477AE4208D0377296FC7148398C049A256A5CD941E1F4DDE516076677。
- 已确认 tauri.localhost 内嵌前端，打开经营周报的系列明细并确认环比说明、广告订单占比和平均单价。物流箱号 PDF 未在本机重新生成验收。


## 2026-11-24 本机更新与对外安装包
- main 快进至 360855f，保留本机记录。cargo check、Rust 库测试、对外配置 cargo check、pnpm build 均通过。
- 正式脚本的 --installer 模式构建对外 NSIS 包，排除搬家页面及搬家/配套库存命令，保留增长中心所需的只读商品查询。检查对外前端与 EXE 均无对应搬家能力。安装包大小 307,523,200 字节，SHA-256 4A44C85C376217804F4A1E8DB42F071BA389E6AF495DF29789780076CA0DFBBD，复制后与产物一致。未实机安装对外包。
- 正式脚本构建自用版，覆盖启动器并核对大小、修改时间和 SHA-256。36,826,624 字节，2026-11-24 22:54:54，3E2EAA9632A6929E76F2E022DABF77C09292D509D55992B5AA9E41B9F33DCD17。已启动并确认内嵌前端及跨境运营的商品搬家入口。

## 2026-11-25 本机更新与正式构建
- main 快进至 73a15ca，保留本地双版本配置和记录。
- cargo check --locked、Rust 库测试（275 通过、11 忽略）、pnpm build 及正式 Release 构建通过。
- 根目录 EXE 已覆盖并启动，大小、修改时间及 SHA-256 与 Release 一致。36,953,088 字节，2026-11-25 21:08:56，7E9FD9F0959AE9D7A0896CDDD6B7BB33748F94E546DD8A76A863F31A8024D9F4。
- 已确认 tauri.localhost 内嵌前端和经营总览正常。用户按 Esc 停止桌面控制，WB 新功能未完成界面验收。

## 2026-11-26 本机拉取与正式构建
- main 快进至 352b6c2，保留本地双版本配置与交付记录。
- cargo check --locked、Rust 库测试（275 通过、11 忽略）、pnpm build 与正式 Release 构建通过。
- 根目录 EXE 已覆盖并启动，大小、修改时间与 SHA-256 均与 Release 一致。37,138,432 字节，2026-11-26 21:59:21，2E1BDA44E2C13A08BB03F583AD7B5E97BB86A7A69CD050C220D1605BA98C62D4。
- 已确认 tauri.localhost 内嵌前端与经营总览正常加载。用户按 Esc 停止桌面控制，WB 更新未完成界面验收。

## 2026-11-27 本机更新与正式构建
- main 快进至 8f06a2e，保留本地双版本配置。
- cargo check --locked、Rust 库测试（276 通过、11 忽略）、pnpm build 与指定正式脚本构建通过。
- 根目录 EXE 已覆盖并启动，与 Release 大小、修改时间及 SHA-256 一致。37,191,168 字节，2026-11-27 21:41:08，16853F9E3FB29714D2637BCD197FA7F45D1FA46413CC1CD303CC8AAD56D06EEF。
- 已确认内嵌前端正常加载并切换至 WB 工作区，经营周报入口可见。用户按 Esc 停止桌面控制，新版周报和财务明细尚未完成界面验收。

## 2026-11-29 广告活动详情导出与转化指标
- 广告活动详情新增 CTR 和 CVR 汇总及 SKU 明细。单活动 JSON 导出提供日期范围、活动汇总、日级明细、所选周/月汇总和 SKU 明细，附计算口径。
- cargo check --locked、Rust 测试（276 通过、11 忽略）、pnpm build 通过。使用样例在导出处理函数中验证文件名、JSON、汇总比率、零值及缺失值。
- 首次并行构建的 Release 在启动时缺少 index.html。关闭该进程后单独重跑正式构建脚本，覆盖根目录 EXE 并启动。与 Release 大小、修改时间及 SHA-256 一致。37,191,168 字节，2026-11-29 19:28:14，98EFCFFEB9BAE4070D443F1FBC58FB5BB72232D3CFAC5545179BDB6A6CF5BF37。
- 用户按 Esc 停止桌面控制，重建后内嵌页面、广告详情和实际文件下载尚未完成桌面验收。

## 2026-11-29 广告 JSON 目录
- 广告 JSON 改为由桌面程序写入 `exports/广告数据`，文件名附导出时间，活动详情显示保存路径或失败原因。
- cargo check --locked、Rust 测试（276 通过、11 忽略）、pnpm build 和正式 Release 构建通过。已创建目录并覆盖、启动根目录 EXE，大小、修改时间及 SHA-256 均与 Release 一致。37,194,752 字节，2026-11-29 19:47:03，FA60AC0D130FDA3C7914EF13C52EE92032D6467B07C956F8E39DB037D390BA90。
- 已验证经营总览由 tauri.localhost 内嵌页面加载。用户按 Esc 停止桌面控制，未执行活动详情的实际导出。

## 2026-11-30 本机更新与正式构建
- main 快进至 0cba796，合并交付记录冲突并保留本地功能与自用版配置。
- cargo check --locked、Rust 测试（276 通过、11 忽略）、pnpm build 与正式 Release 构建均通过。
- 根目录 EXE 已覆盖并启动，大小、修改时间及 SHA-256 与 Release 一致。37,209,088 字节，2026-11-30 20:36:50，D5C8B25409705E37A4460DD41EF720FF5192092805481841FDFEC3615C370CD0。
- 已确认 tauri.localhost 内嵌前端和采购合同页面加载，Word 与 PDF 导出入口可见。

### 2026-12-01 · Ozon CPC 广告创建

- 活动与预算新增通过 Performance API 创建 CPC 活动及进入 Ozon Seller 管理的入口。Cargo 检查、广告历史测试、TypeScript/Vite、正式 Release 构建通过。根目录已覆盖并发起启动，大小 37104640 字节，SHA-256 860437152E691F2061B7368243A48B275F3E7A1C18CBF79F35048DE4BBC30425。桌面验收被停止，未提交真实创建请求。

### 2026-12-01 · WB 商品中心新建商品

- 新增类目搜索、属性输入、条码获取、异步创建商品卡和货号状态查询。确认商品卡后跳转到现有图片及资料编辑。
- Cargo 检查、WB 测试、TypeScript/Vite 和正式 Tauri Release 构建通过。根目录启动器已覆盖并发起启动，大小 37184000 字节，SHA-256 880F96B7A160D913FCBD30CF58978ED4DD3A05089010500DE87B52663E2F92C9。桌面操作被用户停止，未完成可见验收或提交真实商品。

### 2026-12-02 · 本土月度盈亏平均配送费

- 商品和系列新增平均配送费，按当期已归因正向配送净扣费除以同期已送达件数。Cargo 检查、相关 Rust 测试、前端及正式 Release 构建通过。根目录已覆盖并启动，大小 37336064 字节，SHA-256 502D302864132768BD37B8DBEE8F1A24D5C1A654E4AA6E19F1E4715A9E4FD537。已核对内嵌前端和月度盈亏新增列。

### 2026-12-02 · Ozon 全部广告 JSON 导出

- 当前店铺按日期从广告缓存导出全部活动档案、活动逐日统计和商品逐日统计，保存至广告数据目录。Cargo 检查、广告历史测试、TypeScript/Vite、正式 Release 构建通过。根目录启动器已覆盖并启动，大小 37266432 字节，SHA-256 FC9CD9BDF912813C0AEAEB0F8F2F2E9E554925A650964438B19F2AF84EE077E5。桌面操作被用户停止，未实际导出店铺文件。

### 2026-12-02 · 公开版覆盖升级安装包

- 使用正式 NSIS 入口生成公开版。确认前端没有商品搬家页面产物，Release 二进制没有搬家准备、编辑、提交和历史等命令入口。共用商品读取保留。验证随包数据库模板各业务表为空。
- 公开模式 Cargo 检查、前端与正式 NSIS 构建通过，发布目录安装包与构建产物 SHA-256 一致，校验值 910E85688F393DE0E4D886650983CBE74D9533FAEC32E0CEFEA44B00BF9A2195。未执行实机覆盖安装。

### 2026-12-02 · 新品测算联动物流询价

- 新品测算将品名、包装尺寸、单件重量、装箱率、箱规和整箱毛重追加至询价草稿，实际箱数由用户填写，沿用询价 Excel 导出。
- Cargo 检查、物流相关 11 项测试、TypeScript/Vite 及正式 Release 构建通过。已覆盖根目录并发起启动，大小 37270528 字节，SHA-256 4060B21FA418DECDD479D68F082A218C43738C3DB555BE18C9403C7155A828A0。桌面操作被用户停止，未完成界面和导出实测。

### 2026-12-03 · 补货装箱载入采购单

- 补货装箱可从已保存的采购单载入商品、SKU、箱数、装箱率、外箱重量和尺寸、商品备注及预计出货日期。确认替换后沿用装箱草稿自动保存，缺失的外箱重量或尺寸采用页面默认值。
- `cargo check --locked`、`cargo test --locked`（276 通过，11 跳过）和前端构建通过。使用正式 Tauri 脚本构建并覆盖根目录 EXE，大小 37270528 字节，SHA-256 为 472BE9DADDD57423A1A10EE159F09F70553C525EFD4B35DE803FEE9826983F7C，与 Release 产物一致。新进程已打开 Ozon ERP 窗口，桌面操作被用户停止，内嵌页面及实际采购单载入待验收。

### 2026-12-03 · 整店业绩趋势新增 TACOS

- 整店趋势图按日显示广告花费占销售额的百分比。当天销售额为零时留空。
- Cargo 检查、Rust 测试（276 通过，11 跳过）、前端构建和正式 Tauri Release 构建通过。已覆盖根目录启动器，大小 37270528 字节，SHA-256 为 69840C939AD13AE6436811AC559D982E0004955E8326F33A077C46B3543A5716，与 Release 产物一致。桌面验收此前由用户停止，本次完成启动器覆盖。

### 2026-12-03 · Ozon 月报和周报应计费用分类

- [Ozon Seller API 迁移公告](https://dev.ozon.ru/news/783-Izmeneniia-v-metodakh-dlia-raboty-s-finansovymi-otchetami-v-Seller-API/) 确认以 accrual/by-day 获取按日明细、accrual/types 获取类型字典、accrual/postings 按发货单查询，并说明 API 和卖家后台可能有差异。此次通过只读缓存核对 12 月 1–3 日响应结构。实时刷新在 accrual/types 步骤因 Seller API 域名解析失败，未覆盖业务缓存。
- 交易标识和范围使用 accrual_id、date、accrued_category、unit_number；posting.delivery_schema 表示履约方案，posting.products 记录 SKU、商品数量及各组件。金额对象保留 amount 和 currency。报表以 total_amount 为应计净额，按发货单汇总不同 accrual_id 的独立应计。
- commission.sale_amount 作为入账销售及退款金额，commission.commission 或兼容 sale_commission 作为佣金。sale_price、seller_price 是价格字段。bonus、coinvestment、commission_ratio 为原始组成或参考字段，保留完整响应，暂无已验证的“合作伙伴计划”独立归属，因此未额外加到销售净额。
- delivery.services、item_fees.fees[].fees、non_item_fee 中的 type_id 用字典解释，accrued 为单项有符号金额。item_fees.fees[].sku 和 quantity 提供商品关联。delivery.total_accrued 是配送汇总，不再次叠加到细项。container_fees 在核对样本内均为空，已有未知组件保留在原始应计和其他应计差额中。
- 费用按配送、佣金、合作伙伴服务、其他服务与罚款、赔偿及返还、推广广告、FBO/仓储包装、Ozon 配送、其他应计、融资、Ozon Technologies 展示。仅对可识别类型归类，未识别类型和残差仍计入其他应计。费用重算单列并计入 Finance 净额，Cash Flow others 独立用于对账。
- 截图发货单 64084600-0149-1 可核对为销售 212.38、佣金 −8.33、配送 −21.00、合作伙伴末端配送 −3.56、星星商品 −2.39，合作伙伴合计 −5.95，应计费用 −35.28，净额 177.10 RUB。

#### 按 Ozon 后台分类复核并发布

- 读取 commission.coinvestment 单列合作伙伴计划，读取 commission.bonus 单列服务费用重算。按 12 月 1–3 日的 2,435 条原始应计复核，销售金额 413836.48、合作伙伴计划 14597.78、应计费用 −211439.36、服务费用重算 +15755.91、净额 232750.81 RUB。推广广告 −86838.37、配送 −60054.00、合作伙伴服务 −25566.85、佣金 −25540.19、FBO −6413.00、Ozon Technologies −4990.00、赔偿及返还 −1521.95、其他服务与罚款 −515.00 RUB，其他应计差额为零。
- Cargo 检查、Rust 测试（276 通过，11 跳过）、前端与正式 Tauri 构建通过。已覆盖根目录 EXE，大小 37305856 字节，SHA-256 DBC5AB9101194E8D3A9D26FDC1DDD6412A82BAB9C7B7EAA0CA350548D7016164，与 Release 产物一致。

### 2026-12-03 · TACOS 趋势平滑

- 经营总览共用图表使用 0.35 平滑度和 X 轴单调约束，保留原始数据点、悬浮数值和缺失日期断点。Cargo 检查、276 项 Rust 测试、前端及正式 Release 构建通过。已覆盖启动器，大小 37305856 字节，SHA-256 CAA6CDF8305F06D1841BC10A7FFC8CBF24A7AB033FD1DC4C49BC29B9662DC5EC，与 Release 一致。

## 2026-12-04 WB 采购功能

- WB 工作台新增采购单添加、采购合同、采购跟踪入口。合同可从当前 WB 店铺的采购单带入产品明细，采购跟踪记录商品与国内快递运单号。
- WB 采购记录按店铺保存在 `wb-v2/procurement/<shopId>.sqlite`，Excel 和 Word 导出按平台及店铺分目录保存。WB 采购单暂未接入飞书审核。
- `cargo check --locked`、`pnpm build` 通过。采购、合同和 WB 店铺隔离测试合计 12 项通过，合同版式生成夹具按原配置跳过。

## 2026-12-04 Ozon 广告商品搜索与缓存

- 在活动与预算页加入商品名、SKU、货号搜索。搜索读取当前店铺的最近一次成功同步的活动商品快照。
- 活动列表与活动详情默认读取本地 SQLite。详情继续复用已缓存的日级投放数据，活动商品快照记录同步时间。
- 「同步广告数据」更新活动清单、预算、商品归属和所选日期的统计。「同步活动商品」仅更新打开的活动。单个活动分页同步失败时保留其旧快照。
- `cargo check --locked`、`pnpm build` 和两项活动相关测试通过。
- 正式构建通过，根目录启动器已覆盖并核对文件长度、修改时间与 SHA-256。

## 2026-12-04 跨境店整店库存与改价

- 商品中心为跨境店新增整店批量入口。实时分页获取店铺商品，按已有的可写卖家仓库存记录生成库存预览，按平台基础售价和原币种生成倍率改价预览。
- 确认后按批次提交，改价前复核平台基础售价，保留逐项回执。批次按店铺存储，执行时锁定同店整店写入，响应不明确时保留待核对状态。
- `cargo check --locked`、`pnpm build` 和六项相关测试通过。
- 使用正式 Tauri 构建入口生成 Release，已覆盖根目录启动器并核对文件长度、修改时间和 SHA-256。未执行真实店铺库存写入或改价。

## 2026-12-04 指定 OGL 仓直接设置库存

- 跨境商品中心批量入口支持读取并选择一个可写 OGL 仓，按该仓现有商品库存记录生成预览。库存提交绑定单一仓库，并在提交前重新确认仓库状态。旧版未绑定仓库的库存预览不可提交。
- `cargo check --locked`、`pnpm build` 和两项批量设置测试通过。
- 正式 Tauri Release 已覆盖根目录启动器，文件长度、修改时间和 SHA-256 一致。未执行真实店铺库存写入。

## 2026-12-04 指定任意可写仓库设置库存

- 将指定仓库入口开放给当前店铺已启用且支持写入库存的 FBS、rFBS、OGL 仓。预览和回执以选中的仓库为准，提交前重新核验该仓是否可写。
- `cargo check --locked`、`pnpm build` 和两项批量设置测试通过。测试涵盖可写仓类型、已停用仓及跨仓预览限制。
- 正式 Release 构建完成并覆盖根目录启动器，文件长度、修改时间和 SHA-256 一致。未提交真实店铺库存修改。

## 2026-12-04 商品中心库存提交流程

- 从商品中心移除旧版跨境批量切仓面板。指定仓库库存与整店改价的提交按钮固定在生成预览旁，按钮禁用时显示原因。待提交项和库存项优先显示。
- `cargo check --locked`、`pnpm build` 和两项批量设置测试通过。
- 正式 Release 已覆盖根目录启动器并通过 SHA-256 校验。实际启动并打开跨境店商品中心，确认顶部提交按钮可见、无预览时有提示，旧切仓面板已移除。未提交真实库存或价格修改。

## 2026-12-04 隐藏所选仓无库存记录的预览行

- 指定仓库库存预览自动排除「所选仓库没有该商品的库存记录」的库存行。摘要统计排除数量，分页使用过滤后的数据。同一货号的价格预览和提交结果继续分别显示。
- `cargo check --locked`、`pnpm build` 和两项批量设置测试通过。

## 2026-12-05 拆分库存和售价提交

- 跨境商品中心分别提供设置库存与更改售价卡片。确认后自动读取目标并提交单项操作，页面显示平台回执汇总。
- 前端构建、Rust 检查与两项批量设置测试通过。

## 2026-12-05 修复指定仓清零全部跳过

- HELLOWORLD 的 555 项清零在按仓读取阶段未匹配到库存记录，旧版没有发起库存写入。清零改为将符合条件的商品按货号和所选仓库直接生成数量为 0 的请求，提交结果仍以平台逐项回执为准。
- 前端构建、Rust 检查和三项批量设置测试通过。
- 正式 Release 已覆盖根目录启动器，文件长度与 SHA-256 一致，并已启动新版窗口。未提交实际仓库清零。

## 2026-12-05 WB 经营总览与月报利润

- 经营总览按莫斯科日期显示取消与退货。已确认退货按 SRID、RID 或唯一订单号回归原订单创建日。重复事件按订单去重，未关联事件列出数量。
- 实时利润从订单额扣除商品成本与同币种广告费，支持今日、近七天、近三十天和自选日期。经营总览打开时每日回补订单、退货与广告。
- 月报读取关联完整周的官方周报明细，跨月按发生日划分，并沿用经营周报商品、仓库和成本核算。月度明细利润与平台实际回款分别看待。
- 前端构建、Rust 检查及 WB 经营测试通过。9 项原则性测试通过，2 项依赖真实账号或样本的测试保留跳过。另核对退货归因、重复记录及 31 天分批场景。

### 2026-12-05 WB 趋势与商品成本明细
经营总览趋势新增订单、取消和按原订单归属的退货序列。月报利润展示实时预估、逐单商品与可双击编辑的采购成本，使用店铺商品中心的成本键保存并重算。按已知成本和缺失件数展示覆盖情况。pnpm build、cargo check --locked、WB 相关测试（9 通过、2 忽略）及正式 Tauri 发布通过，启动器覆盖后哈希一致。正式窗口已确认经营趋势、月报实时预估及部分成本小计；未在真实店铺写入成本验收。

### 2026-12-05 WB 实时仓配估算
按订单发货仓 ID 与周报共用仓型及操作费。海外仓根据商品包装三边估算尾程，另计头程及操作费；直发读取价格监控的分段费用。仅有效订单计费，缺资料阻止利润结算。6 项运费断言通过，前端构建、cargo check、WB 测试及正式构建通过。固定启动器已覆盖并验证哈希，实际打开 WB 月报确认发货仓、尾程及直发费用栏展示。

### 2026-12-05 私有业务快照覆盖安装包
正式 public-distribution 前后端构建，关闭商品搬家。NSIS 仅在定义 ERP_PRIVATE_SNAPSHOT 时启用私有快照恢复。通过独立目录暂存、校验、改名替换安装目录业务库、导出与 ERP WebView Local Storage；旧目录另存 before 备份。已验证 4 至 5、6 至 5 和真实 8 条店铺清单、519 个导出文件的隔离恢复。根启动器已核对并启动。目标电脑安装及跨机凭据未实测。安装包 SHA256 86AB19320B5880A0BF5948538275C67330B95F8886FFFA133BA957414A2FBED9。

### 2026-12-07 广告活动商品售价
选择广告 SKU 时读取当前店铺 Seller 售价。复用商品价格提交及回读流程，界面按原币种确认并保留原划线价和最低价。卢布观察保存在本机。pnpm build、cargo check、9 项价格测试及 public-launcher 正式构建通过。覆盖启动器哈希与 Release 一致，已启动 Ozon ERP，未对真实商品执行改价。

### 2026-12-07 越库集群时段对比
使用同一发货点、日期及原始配货快照创建独立查询草稿，对比全量、单集群和逐个移除后的最早时段。确认后才创建草稿，原预约流程独立。前端构建、cargo check、18 项供应单测试及正式 public-launcher 构建通过。根启动器覆盖并核对哈希，已启动 Ozon ERP；真实店铺对比请求未执行验收。

### 2026-12-07 · 广告活动单品预算测算与 JSON 导出

- 活动单品经营总览新增周预算订单预测、广告预算模拟计算器及竞价 CPC 参考表。活动 JSON 的 skuOverview 随所选 SKU 导出经营汇总、每日数据、当前模拟参数和测算结果。
- cargo check --locked、广告实验 Rust 测试（28 项）、pnpm build 和预算示例公式核对通过。通过正式 build-tauri-release.cmd 构建并覆盖根目录启动文件，已核对 SHA-256 一致，文件 38,033,920 字节，SHA-256 为 714C27C0B5CE9E28A93F10390C44894244CDF0933B62E4CE89A87EA86B420BAE。
- 已启动根目录程序并确认内嵌经营总览正常加载。用户停止桌面操作，广告弹窗交互和真实 JSON 落盘验收待确认。

### 2026-12-08 · 广告活动列表日趋势

- 在状态和计费之间新增广告趋势列，每个活动分别显示 CPC 和 TACOS 迷你折线。TACOS 按活动日消耗除以所选区间内出现的关联 SKU 当日总销售额。零分母和缺失数据留空。
- cargo check --locked、28 项广告实验测试、SQLite 计算样例与 pnpm build 通过。正式 Release 已覆盖根目录 EXE，文件 38,039,040 字节，SHA-256 为 681FBAC81D5F003566EA73A7D619F9781E8FF497C2661ED07234814BAB8ED5AF，与发布产物一致。
- 已发起启动。用户停止桌面操作，内嵌页面和列表趋势图可见验收未完成。

### 2026-12-08 · 广告调整日志

- 广告运营「活动与预算」日期筛选旁新增广告调整日志。支持按店铺保存调整日期、可选活动 ID、调整内容及原因，按页面日期范围回看并编辑历史记录。日志仅记录手工备注。
- cargo check --locked、28 项广告实验测试、SQLite 新增、编辑、日期筛选及隔离样例和 pnpm build 通过。正式 Release 已覆盖根目录 EXE，文件 37,995,520 字节，SHA-256 为 9E926A1B119B8457361307B61905871678D298F817A714E0FFBD69444371482C，与发布产物一致。
- 已发起新版程序启动。用户停止桌面操作，内嵌页面及日志表单的可见验收未完成。

### 2026-12-08 · 活动操作日志与调整备注

- 广告调整日志直接读取当前店铺的活动操作日志，按日期显示时间、活动、调整和状态，与手工补记一起查看。备注按原始操作日志 ID 独立保存。
- cargo check --locked、28 项广告实验测试、SQLite 日志关联与备注更新样例、pnpm build 和正式 Release 构建通过。
- 自动审批拦截关闭旧版窗口，理由是可能丢失未保存内容。根目录启动器覆盖、启动及可见验收等待授权。

### 2026-12-08 · 按日期和活动带出操作内容

- 调整日志表单按日期和活动 ID 匹配源日志并带出内容。多条可切换，保存备注绑定源日志。无匹配可手工补记，查询失败时显示错误。
- 前端及正式 Release 构建通过。已获授权关闭旧版并覆盖根目录启动器，文件 37,981,696 字节，SHA-256 为 5AC135050D5A03BCCC36AB2C6708F70EB7A3024432636AD74C577F324E0157F9，与 Release 一致。
- 新版内嵌首页已加载。用户停止了桌面操作，真实活动的联动和备注保存未完成可见验收。

### 2026-12-08 · WB 月报预估与实际利润

- WB 月报拆为两个独立导航页。预估按有效订单额的 25% 扣除佣金，并列出每日和期间佣金。实际仍从已扣佣金和支付费的 WB 商品应付额核算，展示按报告费率计算的净佣金。
- cargo check --locked、5 项 WB 测试、截图金额样例及 pnpm build 通过。正式构建已覆盖根目录，37,985,792 字节，SHA-256 为 00FDEF2F362AA033A26859A8B876CFCB9B183AFA02D18397A442D3C265578252，与发布产物一致。
- 已启动内嵌前端并确认 WB 侧栏显示两个入口。用户停止桌面操作，两个利润页面的金额显示未完成可见验收。

### 2026-12-08 · WB 按普通折后价预估

- 预估月报保留买家订单金额，新增按 WB 后台当前普通折后价汇总的销售额，佣金与利润基于新口径。按商品和规格匹配，价格缺失时标记待确认。支持读取本地价格快照及手动同步。
- cargo check --locked、5 项 WB 测试、价格规格与币种样例、pnpm build 和正式 Release 通过。根目录启动器已覆盖，37,985,792 字节，SHA-256 为 640ADB73351CB7AC772138B5370A72AB65D08F61A7DE36675ABB56465AE6F879，与发布产物一致。
- 新版已发起启动，用户停止桌面操作，内嵌首页和 WB 预估页未完成可见验收。

### 2026-12-08 · 修复 WB 价格快照未计入月报

- 补上订单日汇总对普通折后价的累加与缺价计数。混合样例验证了有价、缺价、取消和退货四种订单。
- cargo check --locked、WB 测试、pnpm build、正式 Release 通过。根目录启动器已覆盖，37,985,792 字节，SHA-256 为 418E5FF4560183787F27CCDCE31AE43D97A70C4E74E1BFFD23C6C258116019AC，与发布产物一致。
- 已验证内嵌首页正常启动。用户停止桌面操作，WB 实际订单金额未完成可见验收。

### 2026-12-09 · 广告单品销量与库存覆盖

- 单品经营总览显示最近 30 个自然日的日均下单件数、当前可售库存和按日均销量估算的可售天数。数据随 SKU 切换，纳入广告 JSON 的 skuOverview.stockCoverage。
- cargo check --locked、28 项广告实验测试、SQLite 汇总样例、pnpm build 和正式 Release 通过。根目录启动器已覆盖，37,997,056 字节，SHA-256 为 17F15D7B587D9F8086DB0A6E468DF5331FA65704BBF9F8E9BEDA6FE79F1FC553，与发布产物一致。
- 已启动内嵌首页并打开广告运营。用户停止桌面操作，活动弹窗与实际导出未完成可见验收。

### 2026-12-09 · 基础配送费本地线路对比

- 从现有 2026-08-28 官方费率工作簿提取 28 个同集群线路，配送费查询并列显示莫斯科和本地发货的两档售价费率。工作簿未列出的本地路线留空。
- 费率样例、cargo check --locked、28 项广告实验回归、pnpm build 和正式 Release 通过。已覆盖根目录启动器，38,001,152 字节，SHA-256 为 6F32728334A2BCFFDF21DE5D8BED9121D1CBCAAFAC9FD82D2F8BF1BE3E05414C，与发布产物一致。
- 新版已发起启动，用户停止桌面操作，页面可见验收未完成。

### 2026-12-14 OGR 多方案与垫资 ROI
报表与利润新增按店铺保存在本机的多方案、复制、预览、异常分摊、税务试算。垫资只计成交及损坏件的采购与国内运费，汇总按总利润除以总垫资。cargo check --locked、5 项 Rust profit 测试、3 项 Node ROI 测试、pnpm build 和 scripts/build-tauri-release.cmd 通过。根目录覆盖后校验 SHA256 FC4341DB4570F297CE28558D678C4657672F93C8063010CE3BE38B61B050ADE8。启动后在 tauri.localhost 确认可见 OGR 页面、垫资 ROI、汇总与明细，未改动用户方案。

### 2026-12-14 OGR 企业所得税与凭证对比
旧方案兼容默认有效税率 5%、采购可扣除 100%，按批估计，不跨方案抵亏。加入采购不可扣、普票和专票试算及税后垫资 ROI。cargo check --locked、5 项 Rust profit、5 项 Node OGR、pnpm build、scripts/build-tauri-release.cmd 均通过。覆盖根目录启动器并核对 SHA256 2FF940C895F7FF042D4CECD2D7E6BB2290C09C921EF405997C3445FA39CF038B。启动后通过 tauri.localhost 实际窗口检查了税后汇总、对比表头与采购凭证明细。
## 2026-12-02 正式版启动器更新
- 使用 main 的 d2aadc3 执行 cargo check --locked、Rust 测试（276 通过、11 忽略）、pnpm build 和指定 Release 构建，均通过。
- 已覆盖并启动根目录 EXE，大小、修改时间及 SHA-256 与 Release 一致。37,193,728 字节，2026-12-02 00:43:26，8BABF852FF86A98E122493B42A62747D2B3A51097867150D31C12C5DD1732F58。
- 已确认经营总览从 tauri.localhost 内嵌页面加载。用户按 Esc 停止桌面控制，WB 商品编辑和广告更新未完成界面验收。

## 2026-12-06 正式版启动器更新
- 使用 main 的 a607061 执行 cargo check --locked、Rust 测试（282 通过、11 忽略）、pnpm build 和指定 Release 构建，均通过。
- 已覆盖并启动根目录 EXE，大小、修改时间及 SHA-256 与 Release 一致。38,038,016 字节，2026-12-06 00:17:26，8CA1F3E95CA854A4D67E06BC0F7F20D47E586910BC2F848AA535C6E642CCC165。
- 已确认 tauri.localhost 内嵌经营总览正常加载，TACOS 趋势线可见。用户按 Esc 停止桌面控制，采购履约看板等页面未完成验收。

## 2026-12-07 本机更新与正式构建
- main 快进至 168228f，保留远程及本地交付记录。
- cargo check --locked、Rust 测试（282 通过、11 忽略）、pnpm build 和指定 Release 构建通过。
- 已覆盖并启动根目录 EXE，大小、修改时间和 SHA-256 与 Release 一致。38,044,160 字节，2026-12-07 23:35:59，8A61D14CDB11892348CCF7784E11D17048B68056C095D222542A0F1C8071AAE0。
- 已确认 tauri.localhost 内嵌前端及广告运营的活动与预算页面正常加载，按商品查广告活动入口可见。未执行实际广告修改。

## 2026-12-08 本机更新与正式构建
- main 快进至 390abb5，保留远程及本地交付记录。
- cargo check --locked、Rust 测试（282 通过、11 忽略）、pnpm build 和正式 Release 构建通过。
- 已覆盖并启动根目录 EXE，大小、修改时间及 SHA-256 与 Release 一致。37,995,520 字节，2026-12-08 23:35:36，534E4280522B0825EE7FD2681EAEA5759A7406FB2C4476DD975D9769DE32504B。
- 已确认 tauri.localhost 内嵌经营总览正常加载。用户按 Esc 停止桌面操作，广告调整日志未完成界面验收。

## 2026-12-13 本机更新与正式构建
- main 快进至 39d46cf，保留远程及本地交付记录。
- cargo check --locked、Rust 测试（282 通过、11 忽略）、pnpm build 和正式 Release 构建通过。
- 已覆盖并启动根目录 EXE，大小、修改时间及 SHA-256 与 Release 一致。38,011,392 字节，2026-12-13 18:57:48，41E15BC4EBB477BACF88FEA5E5130AA43337E66A4FD0A0A929B8F0F70DDC8B4E。
- 已确认 tauri.localhost 内嵌经营总览正常加载。

## 2026-12-13 至 14 日 跨境店铺利润明细与正式版更新
- 未完整核算 SKU 明细增加商品主图、缺图提示和按 SKU 编辑成本入口，保存后重新读取利润报表。
- 13 日正式版已覆盖并启动，确认内嵌页面、图片列与编辑按钮。未实测编辑保存。
- 14 日合并 bc0cdeb 后 cargo check --locked、Rust 测试（282 通过、11 忽略）、OGR 测试（5 通过）和 pnpm build 通过。两次均使用 desktop-next/scripts/build-tauri-release.cmd 构建并校验根目录 EXE 的大小、修改时间和 SHA-256。
- 14 日正式版 38,026,240 字节，SHA-256 为 29647578C02122E78001A1F7D99F7AC8AAC6B94CAD82FEBBADCC20A6142180C5。已启动并确认 tauri.localhost 加载，桌面验收中止，OGR 页面未实测。

### 2026-12-15 OGR 退货物流
ogrModel.ts / OgrPage.tsx：保留平台原始预算，manualReturns 未设时预算为零才使用逐笔口径。调整额为可售退货物流估算减已含预算（平台模式为零），另加 extraReturn 按可售退货件数分摊。旧方案需检查逆向运费中混入的整备费。6 项 Node 测试、5 项 Rust 利润测试、正式构建通过，根启动器已覆盖，SHA256 1AEDB3121A1A265990FEE2F808BAFEBB1514C44CBFB01EDFEA09BD13FCAEEAFA。Excel 示例两种模式所得税前 80299 / 77745 元。

### 2026-12-16 新品利润测算
OGR 分票与本土页面独立，按票分摊，按店铺导入本土新草稿。整箱毛重自动显示，保留手动优先、清空恢复。OGR 测试、cargo check --locked、cargo test --locked profit、pnpm build、重量样例（21 kg、7.88 ₽，手动及清空联动）通过。scripts/build-tauri-release.cmd 构建并覆盖根目录 EXE，长度、时间、SHA256 一致（9DB1B3F4D14FE56C767E845019E704778E571D2534204241A320C545B4D120F3）。正式程序 tauri.localhost 已见本土毛重自动标记和 OGR 商品列表，未改动用户表单。
2026-12-18 移除营销菜单与页面路由中的系列广告归因、亚马逊差异化选品、AI 分析。保留数据。cargo check --locked、cargo test --locked advertising、pnpm build、build-tauri-release.cmd 完成，覆盖根目录启动器，时间、大小和 SHA256 一致。正式版 tauri.localhost 展开营销菜单，三项已移除，实验中心与竞品跟踪仍可见。
2026-12-21 本土新品单品与批量 Excel 导出，投资摘要预留图片列、测算明细公式、配送费率。cargo check --locked、profit 6 项、pnpm build、build-tauri-release.cmd 通过，覆盖根目录启动器，时间大小及 SHA256 一致。独立 Excel 改价 280→320 验证利润 85.22→52.52。tauri.localhost 正式页面确认 3 款导出成功，回读工作簿和公式通过。
2026-12-21 全局新版外观及经典切换，深色店铺选择器。两轮 cargo check --locked、profit 测试、pnpm build、build-tauri-release.cmd 通过，覆盖正式版，时间、长度和 SHA256 已核对。tauri.localhost 经营总览截图确认 8 店深色下拉及选中标识，未切店。其他工作区未逐页验收。

### 2026-12-21 月度盈亏平均配送费修复
优先累计已送达财务行中匹配 SKU 的商品数量，缺失回退配送事件和销售统计。增加费用及件数提示。cargo check --locked、local_profit_detail 测试、pnpm build、SQLite 多件及回退检查通过。XSB002 12 月查询 295 件。build-tauri-release.cmd 正式构建覆盖根启动器，时间、大小、SHA256 一致。启动 tauri.localhost 月度盈亏验证 2180/10=218 及提示。

### 2026-12-22 竖版箱唛
按宽高比支持原始竖版，保留横版定位。cargo check --locked、实际 Excel 配对 Rust 测试、pnpm build、build-tauri-release.cmd 通过。供应单 145922497 共13份30页，渲染核对首份4页和全部条码区域。覆盖根启动器并核对大小、时间、SHA256，重启验证 tauri.localhost。未重复操作远端供应单。

### 2026-12-22 采购单智能补货
Ozon 单选多选、库存日销推算、整箱调整、按保存的采购单复用规格。cargo check --locked、5 项采购测试、公式检查、pnpm build 和 build-tauri-release.cmd 通过，覆盖根启动器并核对大小时间及 SHA256。tauri.localhost 实际看到智能补货及库存、日均，未写测试单。

### 2026-12-24 导出归档
按店铺和业务类型分目录，保留越库、直送。清单 outputs/archive-final.json。cargo check --locked、导出测试6通过2忽略、pnpm build、build-tauri-release.cmd 通过。覆盖核对时间大小SHA256，正式窗口 tauri.localhost 启动，未逐项实机导出。
2026-12-25 跨境调价新增逐 SKU 还原加税前利润率，分档重算运费、佣金及税损，复用调价确认与校验。cargo check、16 项核价测试、pnpm build、Tauri Release 通过。根目录已覆盖，大小时间与 SHA256 一致，tauri.localhost 商品中心已验证预览倍率入口，未提交线上调价。
价格与利润监控性能优化：50行分页、缓存表格和搜索索引、复用金额格式器，所选刷新每批25。cargo check、16项核价测试、pnpm build、Tauri Release通过。用户要求暂不关闭，未覆盖、未启动、未实机验收。
WB 核价更新：按折后价保原利润率或目标利润率反推原价，加入税损及物流增量。cargo check、2项 wb_pricing 测试、计算样例、pnpm build、正式构建通过。已覆盖并核对 SHA256、大小、时间，tauri.localhost WB 核价页已打开，当前店铺无已同步商品，未验收实际改价弹窗或提交。
WB 全店调价：CNY/RUB 反推、全店预览与提交前复核、历史延迟加载和40规格分页。cargo check、2项 WB 测试、CNY 样例及无效输入、pnpm build、Tauri release 通过。已覆盖并校验大小时间和 SHA256，tauri.localhost 验收全店调价、读取预览按钮与分页，未提交真实价格。
WB 原价补税涨价与四工作区选择菜单。cargo check、WB 测试、无成本和零价样例、pnpm build、正式构建通过。已覆盖核对大小时间及 SHA256，tauri.localhost 已确认切换工作区入口和两种调价按钮。未执行线上改价或实测跨区跳转。
Ozon 断点续改、批次展示与货损基数说明。cargo check、3项批量操作测试、pnpm build、正式构建通过。启动器已覆盖，时间大小SHA256核对一致，tauri.localhost 商品中心已验证续改及回执入口，未提交改价。
### 2026-12-15 本机更新 0ccece1
- cargo check --locked、Rust 测试（282 通过、11 忽略）、OGR 测试（6 通过）、pnpm build 和 build-tauri-release.cmd 均通过。
- 已覆盖根目录启动器并启动，确认 tauri.localhost 内嵌页面加载。大小 38,026,240 字节、修改时间和 SHA-256 与本机 Release 一致，C1AF2C0CE14FE7BC664195C66A03409865D635BE3E61E252556538044B06DD15。

### 2026-12-16 本机更新 b255846
- cargo check --locked、Rust 测试（282 通过、11 忽略）、OGR 测试（8 通过）、pnpm build 和 build-tauri-release.cmd 均通过。
- 已覆盖根目录启动器并启动，确认 tauri.localhost 加载。大小 38,104,064 字节、修改时间和 SHA-256 与本机 Release 一致，03390524A0A8FAF804AA675F881C324EEC79787B21579D051122C71D5447B16C。

### 本机更新 d42babf
- 保留两侧交付日志。cargo check --locked、cargo test --locked（283 通过、12 忽略）、pnpm build 和 build-tauri-release.cmd 均成功。
- 已覆盖并启动根目录程序，大小 38,272,512 字节、修改时间及 SHA-256 与 Release 一致，D8D5CEC36B0221FF19E67748C67A845CAF1011C8C6AED80A45E927A6EC0B866F。
- 已确认 tauri.localhost 内嵌经营总览和切换经典外观按钮。未实测补货、箱唛、配送费与 Excel 导出。

### 本机更新 a2d56ac
- 保留两侧交付日志。cargo check --locked、cargo test --locked（285 通过、12 忽略）、pnpm build 和 build-tauri-release.cmd 均成功。
- 已覆盖并启动根目录程序，大小 38,400,512 字节、修改时间及 SHA-256 与 Release 一致，F5E1421EF1B2F3CA3EA101EAC1A658C127C40BCF2F10DC1BD4D8D97D8E92EDE0。
- 已确认 tauri.localhost 内嵌经营总览显示店铺余额和现金流快照，未实际导出文件验证归档路径。

### 2026-12-26 产品调整日志
- 经营管理新增按 Ozon 店铺查看的产品调整日志，接入广告历史、调价、促销、成本、条码、库存及商品搬家。支持手工补记、备注和 JSON 合并导入导出。
- 改版后分行显示商品名称与编号，突出价格和预算变化。cargo check --locked、Rust 测试（289 通过、12 忽略）、pnpm build 和 build-tauri-release.cmd 均通过。
- 已覆盖并启动根目录 EXE，大小 38,458,368 字节、修改时间及 SHA-256 与 Release 一致，4D6E51CB4B9243C7944AC8737E2229579585BB9BA27F333C104930D3347BC225。
- 已确认 tauri.localhost 内嵌页面及日志入口。改版前已见广告和价格历史，改版后截图验收因 Esc 中止，未实测文件导入导出。
### 广告周预算与单品经营表
活动表新增单项预算编辑与提交前核对，经营表增加商品缩略图和按日期汇总的销量曲线。cargo check、3 项预算测试、前端构建及正式 Release 构建通过。关闭旧窗口后结束残留进程，覆盖根目录 EXE 并校验哈希，启动正常，已核对每日销量曲线数据。未提交真实预算。
### 广告运营页面性能优化
活动表每页渲染 30 项，保留全量搜索和跨页批量选择，缓存活动索引与筛选结果。产品系列按需挂载，预算快照仅在活动页轮询。Rust 检查、预算测试、前端及正式 Release 构建通过，已覆盖根目录启动器并核验哈希，验收新版广告页分页控件。
