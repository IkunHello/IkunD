# IkunD 工程交接与最新进度

最后更新：2026-12-20（Asia/Shanghai）  
适用场景：换电脑 / 新会话让 AI 直接接手继续开发、联调与发版。

---

## 1. 产品定位与背景

IkunD 基于 OpenPencil `0.18.0-beta.1`（Vue 3 + CanvasKit WASM + Taffy WASM + Tauri v2），已于 **2026-12-18** 从旧版 Cloud/SaaS 平台全面转型为 **闭源、本地优先桌面设计软件**（旧 Cloud 代码与文档已完整冻结在 Git Tag `freeze/cloud-legacy-20261218` / commit `a58d23e`）。

### 核心产品逻辑与商业闭环
1. **类 Figma 零弹窗实时本地保存（Managed Workspace Vault）**：
   - 所有新建与编辑的设计稿自动实时保存在**独立应用数据目录**（`$APP_DATA_DIR/vault/<docId>/`），完全隔离于软件安装目录与 WebView 缓存，软件升级/重装永不丢稿。
   - 无需手动选目录另存为；仍支持「导出 `.fig`」到任意磁盘路径，以及通过「草稿与迁移」导入旧版草稿备份。
2. **自带阿里云 OSS（BYOS）自动双向同步**：
   - 官方不托管用户设计稿、不收存储/流量费；用户绑定自己的私有阿里云 OSS（HTTPS CNAME 域名 + RAM/STS 凭证存于系统密钥串）。
   - **连接即自动合并**：轻索引拉取 `meta.json`、大文件按需下载；本地独有文档自动后台防抖（10s）上传；双端同时改动产生分叉时自动保留 `原名 (冲突副本)`，**绝不静默覆盖**；版本对象采用 `x-oss-forbid-overwrite: true` 不可变留存，严禁 `DeleteObject` / `ListBuckets`。
3. **获客与变现入口**：
   - 未配置 OSS 的用户在「我的 OSS」页和官网看到公众号引导，回复关键词 **`IkunD免费云部署`** 获取阿里云 OSS 免费配置教程，沉淀私域。

---

## 2. 已完成里程碑与发布记录

完整技术方案见 [IkunD-闭源桌面版产品与技术实施方案.md](IkunD-闭源桌面版产品与技术实施方案.md)，M5 验收矩阵见 [M5_ACCEPTANCE_CHECKLIST.md](M5_ACCEPTANCE_CHECKLIST.md)。

| 阶段 / 版本 | 状态 | 核心交付 |
| --- | --- | --- |
| **M0 冻结与基线** | 已完成 | 打标 `freeze/cloud-legacy-20261218`（`a58d23e`），确认闭源分发与边界 |
| **M1 纯本地桌面版** | 已完成 | `vite.config.ts` 默认 `cloud = false`；硬关闭遥测、捐赠、在线字体默认开启、上游云/AI 首启弹窗；切换身份 `top.ikundata.ikund` / `ikund://` / `IkunD` |
| **M2 落盘恢复与迁移** | 已完成 | Rust 原子落盘恢复 `desktop/src/files/recovery.rs` + 旧草稿迁移包 `src/app/storage/migration/` |
| **M3 闭源发版流水线与官网** | 已完成 | `.github/workflows/release-desktop.yml` 自动构建 macOS/Windows 并发布到公开仓 `IkunHello/IkunD-Releases`；生成独立 IkunD minisign 签名密钥对；静态官网 `website/` + 清单脚本 `tools/release/ikund-desktop/` |
| **M4 原生阿里云 OSS 驱动** | 已完成 | `desktop/src/oss/mod.rs`（OSS V4 `OSS4-HMAC-SHA256`、`AdditionalHeaders=host`、直连 `.http1_only().no_proxy()`、系统密钥串隔离、`.part` + SHA-256 下载校验） |
| **v0.18.0-beta.1 ~ beta.3** | 已发布实测 | 在 Apple Silicon macOS Ventura 13.7.8 上完成实机安装、门禁放行、自动更新验证及 `ikunlab.com` 实桶连通性排错 |
| **v0.18.0-beta.4** | 已发布（`225a71a`） | 落地 **独立数据目录工作区 Vault + OSS v2 自动双向同步 + 全产品 1–4 级界面精简清理**（移除旧 S3 存储、隐私遥测页、Nightly 更新通道、协作名称、上游 P2P 分享按钮、在线字体提供商、上游 Discord/GitHub/Docs 外链；原「未保存的工作」改名「草稿与迁移」） |
| **v0.18.0-beta.5（最新）** | 已提交打标 | 全平台 **UI/UX 体验三轮精修**：工作区移除二次确认与准确文案、主页合并单一工作区视图与筛选/网格切换、封面按版本实时刷新、浏览器中文字体授权引导、编辑页自动保存/OSS 同步状态胶囊、左上 Logo 返回主页、标签双击与菜单重命名、`+` 新建重置视图、OSS 默认自动同步/RAM 推荐与行内红框校验、幻灯片演示底部退出控制条、去白板英文随机昵称、修复多处 `zh-CN` 错翻与中英混杂、Toast 移至右下角、窄屏画布优化、折叠设置中开发者级 AI 选项 |

---

## 3. 核心架构与关键文件地图

### Rust 桌面后端（`desktop/src/`）
- `desktop/src/files/vault.rs`：独立数据目录工作区 Vault（`$APP_DATA_DIR/vault/<docId>/{document.fig, meta.json, cover.png}`，原子写入 + SHA-256 回读校验 + `vault_*` 命令 + 单元测试）。
- `desktop/src/oss/mod.rs`：阿里云 OSS V4 原生驱动 + v2 同步命令（`oss_sync_list_docs`、`oss_sync_pull_cover`、`oss_sync_pull_version`、`oss_sync_push_doc`）。
- `desktop/src/files/recovery.rs`：外部 `.fig` 文件崩溃恢复存储。
- `desktop/src/lib.rs`：已注册 `VaultLock`、`vault_*` 与 `oss_sync_*` 全套命令。
- `desktop/tauri.conf.json`：更新源主地址指向 `https://github.com/IkunHello/IkunD-Releases/releases/latest/download/latest.json`，内置 IkunD 独立 minisign 公钥。

### 前端核心模块（`src/`）
- `src/app/storage/vault/{schema,store,sync,keeper}.ts`：Vault Valibot schema、Tauri/IndexedDB 双端存储、OSS v2 自动拉取/防抖上传/冲突分叉引擎、`DocumentKeeper` 实时自动保存绑定。
- `src/app/tabs/open/vault.ts` & `src/app/tabs/state.ts`：新建文档自动绑定 Vault、打开云端/本地 Vault 文档、关闭标签页与退出时无弹窗静默落盘并触发同步。
- `src/app/integrations/storage/aliyun-oss/{schema,store,client}.ts`：阿里云 OSS 配置存储与 Rust 命令封装。
- `src/components/home/vault/HomeVaultSection.vue`：首页统一「工作区文件」视图（封面预览、同步状态角标、行内重命名、导出 `.fig`、打开数据目录、手动立即同步）。
- `src/components/home/oss/HomeOssSection.vue`：「我的 OSS」配置页（保存配置后自动触发首次工作区双向同步）。
- `src/app/shell/menu/schema/{file,help}.ts` & `src/constants.ts`：精简后的菜单与 IkunD 专属发行说明/下载链接。

### 发版与静态官网
- `.github/workflows/release-desktop.yml`：推 `v*` 标签自动触发构建并发布至 `IkunHello/IkunD-Releases`。
- `website/` & `tools/release/ikund-desktop/{generate-manifests,build-website}.mjs`：独立官网与 `latest.json` / `downloads.json` 生成器。

---

## 4. 换电脑开发必知的环境与避坑记录

1. **两个 GitHub 仓库分工**：
   - 私有源码仓：`https://github.com/IkunHello/IkunD`（推代码与 `v*` Tag 触发 CI）
   - 公开分发仓：`https://github.com/IkunHello/IkunD-Releases`（只存编译好的安装包与 `latest.json`，**绝不推源码**）
2. **GitHub Actions Secrets（已在私有仓配置）**：
   - `TAURI_SIGNING_PRIVATE_KEY`：IkunD 独立 minisign 私钥（原机备份在 `~/.ikund-signing/ikund-updater.key`，切勿提交到 Git）。
   - `RELEASES_REPO_TOKEN`：仅授权 `IkunD-Releases` 的 `Contents: Read and write` Fine-grained PAT。
   - 目前暂无 Apple Developer ID（$99/年）与 Windows 代码签名证书，处于 **公开测试版 / Preview** 阶段；工作流会自动 `unset` 空的 `APPLE_*` 环境变量避免 `security import` 报错。
3. **本机快速调试（免等 15 分钟云打包）**：
   - 新电脑拉完代码先执行 `bun install && bun run build:packages`。
   - 启动本地热更新：`bun run dev`（浏览器访问 `http://127.0.0.1:1420/`，Vault 自动降级到 IndexedDB，可直接调试全部 UI 与交互）。
   - 如果新电脑装有完整 Xcode.app（macOS）或 MSVC 工具链（Windows），可直接 `bun run tauri dev` 本地跑桌面端。
4. **已知硬坑（不要回退）**：
   - **OSS V4 签名** 必须在 `CanonicalRequest` 与 `Authorization` 中携带 `AdditionalHeaders=host`，否则 CNAME 域名会报 `SignatureDoesNotMatch`。
   - **OSS HTTP 客户端** 必须使用 `.http1_only().no_proxy()`，否则用户本机开 VPN/代理会导致 `PUT` 上传连接重置。
   - **macOS 系统最低要求**：WebKit / Safari 16.4+（对应 **macOS 13.3+**）。
   - **CI 构建内存**：`release-desktop.yml` 必须保留 `NODE_OPTIONS: --max-old-space-size=6144`，否则 `tsdown` 构建 `packages/cloud` 会 OOM。
   - **顺序检查**：在低内存机器上 `tsc --noEmit` 与 `vite build` 请顺序执行，不要并行。
   - **Commit 规范**：使用 Conventional Commits（头部 ≤ 100 字符），提交前可用 `bun run check:commits --last` 校验。

---

## 5. 下一阶段待办计划（Next Steps）

1. **实测 `v0.18.0-beta.4` 桌面端完整闭环**：
   - 验证从 `beta.3` 应用内一键更新到 `beta.4`（或全新安装 DMG）。
   - 验证新建设计 → 自动写入独立数据目录 → 关闭标签页无弹窗 → 重启客户端仍在首页「工作区文件」中。
   - 绑定**私有**阿里云 OSS 桶（正式使用时切勿用公共读写桶），实测：自动拉取云端索引、新建文档 10s 后自动上传、另一台电脑拉取编辑、双端同时编辑自动生成 `(冲突副本)` 不丢稿。
2. **Windows 端实机验收**：
   - 下载 `IkunD-Releases` 中的 Windows NSIS 安装包，在 Windows 10/11 上完成安装、自动保存、OSS 自动同步与升级验收。
3. **正式官网与公众号导流上线**：
   - 将 `website/` 填入正式公众号名称与二维码图片，运行 `build-website.mjs` 生成静态站点并部署到 `https://ikundata.top`（同时配置 `/updates/stable/latest.json` 镜像加速国内更新）。
   - 实测未关注微信号扫码回复 `IkunD免费云部署` 自动下发教程。
4. **后续体验打磨（按优先级）**：
   - 为工作区卡片增加「历史版本回溯」弹窗（直接读取 OSS `IkunD/v2/docs/<docId>/versions/` 列表，支持一键拉取任意历史快照为新文档）。
   - 视用户反馈决定是否精简编辑器设置中的极客向 AI 子页（如 MCP / 技能 / 工具访问权限）。
   - 商业化起量后接入 Apple Developer ID 公证（消除 macOS 门禁提示）与 Windows EV/OV 代码签名证书。

---

> 历史记录说明：2026-12-07 至 2026-12-09 的旧版 Cloud/SaaS 平台迭代记录已归档于 Git Tag `freeze/cloud-legacy-20261218`（commit `a58d23e`）。
