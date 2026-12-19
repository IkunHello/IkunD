# IkunD 闭源桌面版 M5 发布验收测试清单（A01–A14）

更新时间：2026-12-19 · 基线分支：`main`（冻结旧版标签：`freeze/cloud-legacy-20261218`） · 测试环境：macOS 13.0 (Apple Silicon `arm64`) / Node v24.14.0 / Bun 1.4.4 / Rust 1.98.1

> [!IMPORTANT]
> 本清单严格对照 [IkunD-闭源桌面版产品与技术实施方案.md](IkunD-闭源桌面版产品与技术实施方案.md) 第 8 节（A01–A14）编制。每项均明确区分**已在本机通过自动化/静态/单测验证**与**需外部凭据、签名证书或双端真机补测**的边界，绝不冒充通过。

---

## 一、自动化回归与环境自检总览

| 检查项目 | 执行命令 | 状态 | 实测摘要 |
|---|---|---|---|
| 默认 Cloud-off 生产构建 | `./node_modules/.bin/vite build` | **通过** | 9,531 模块，11.47s，产物 0 `cloud-portal` / 0 `ko-fi` / 0 `net.dannote.open-pencil` |
| 官方 Cloud-off 边界门禁 | `bun run check:cloud-off` | **通过** | `The build without Cloud bundles none of its modules (9531 modules).`（13s） |
| TypeScript 全局类型检查 | `./node_modules/.bin/tsc --noEmit` | **通过** | 0 errors（17s） |
| Oxlint 严格规则检查 | `./node_modules/.bin/oxlint -c oxlint.json --deny-warnings <M1-M4改动文件>` | **通过** | 0 warnings, 0 errors |
| 多语言结构检查 | `bun run check:i18n` | **通过** | 11 语种结构完整，zh-CN 98.9% |
| M1–M4 前端单元测试 | `bun test --preload @open-pencil/test-support/vue/sfc tests/app/storage/migration/bundle.test.ts tests/app/shell/updater/check.test.ts tests/app/shell/updater/session.test.ts tests/app/document/recovery/` | **通过** | **64/64 pass**（更新器 26 项、恢复存储/调度/控制器/会话/封面 37 项、迁移包校验 1 项） |
| 静态下载官网打包 | `node tools/release/ikund-desktop/build-website.mjs` | **通过** | 独立输出 `dist-website/`，零编辑器、零后端、零统计 |
| 发布清单生成与防篡改单测 | `tools/release/ikund-desktop/generate-manifests.mjs` 回归 | **通过** | 三架构 `latest.json` / `downloads.json` / `SHA256SUMS.txt` 生成、拒非 HTTPS、拒缺 `.sig` 全通过 |
| Rust 核心模块单元测试 | `recovery.rs` / `oss/mod.rs` / `updates.rs`（Rust 1.98.1） | **通过（10/10）** | **10 passed, 0 failed**（磁盘原子写入/SHA-256 校验、损坏回退上一代际、索引损坏重建、路径穿越拒绝、未来 schema 拒绝、OSS V4 CNAME + UTF-8 签名、拒非 HTTPS、取消跨通道降级）。注：完整 `desktop` crate 的 macOS `swift-rs` (`sf-symbols`) 链接步骤需完整 `Xcode.app`（本机仅 CommandLineTools） |

---

## 二、M5 发布验收表（A01–A14）

| 编号 | 验收场景 | 必须得到的结果 | 当前状态 | 已有证据 / 实测记录 | 放行前待补测项（外部依赖） |
|---|---|---|---|---|---|
| **A01** | 新机点官网推荐和其他架构入口 | 版本、签名、系统、架构和校验一致，非源码压缩包 | **部分通过（代码就绪）** | `website/` + `build-website.mjs` + `generate-manifests.mjs` 已验证：仅展示 `.exe` / `.dmg` 首装包，不把 `.app.tar.gz` 当首装包，附带真实 SHA-256 与 `SHA256SUMS.txt` | 需正式双端签名构建上传至 `IkunHello/IkunD-Releases` 后在无开发环境新机实点下载验证 |
| **A02** | 禁网启动、编辑中文、保存、重开、导出 | 无登录无阻塞，正常读取原件，缺字体明确提示 | **部分通过（逻辑就绪）** | Cloud 默认关闭、首次启动 AI/统计/活动弹窗已移除、`DEFAULT_ONLINE_FONTS = false`、`check:cloud-off` 0 云模块 | 需在正式签名桌面包断网实机走通“新建→中文编辑→保存→退出→双击重开→导出” |
| **A03** | 冷启动、打开、空闲、退出抓取目的主机 | 关闭更新且未连 OSS 时无应用主动外呼；开启更新只访问已披露主机 | **部分通过（静态扫描已收口）** | `m0-dist-audit.mjs` 核验 `ko-fi` 归零、`FEEDBACK_ENABLED = false`、默认在线字体关闭、MCP/WebMCP/协作房间启动项关闭；更新源限定 `ikundata.top` 与 `IkunD-Releases` | 需在正式桌面包用抓包工具（Proxyman/Wireshark）完成冷启动/空闲/退出全链路主机抓包留证 |
| **A04** | 输入错误地域、失效证书、过期 STS、受限 RAM | 分项报错，日志无敏感值，本地保存仍成功 | **单测通过（待真桶补测）** | `desktop/src/oss/mod.rs` 2 项 Rust 单测通过（拒非 HTTPS / 路径穿越、OSS V4 CNAME + UTF-8 签名）；实现 `dnsTls` / `clockSkew` / `regionAndSign` / `listPrefix` 分步诊断，凭据不入日志且不返回前端 | 需用真实隔离阿里云测试桶实测错误地域、错误域名证书、过期 STS、只读 RAM 策略 |
| **A05** | 只读列表、分页、同名文件、中文与特殊路径 | 可拉取授权范围 `.fig`，越界拒绝，无写删操作 | **单测通过（待真桶补测）** | `desktop/src/oss/mod.rs` Rust 单测验证前缀越界拒绝、`..` / `\` / Windows 保留名（`CON`）拒绝、UTF-8 中文路径支持；无 `DeleteObject` 接口，支持分页游标 | 需真桶实测分页、中文文件名、同名文件自动建议新名不覆盖 |
| **A06** | A 上传 B 下载，断网重试、上传期间继续修改 | 同一版本 SHA-256 相同，未上传的新编辑明确提示 | **代码就绪** | 上传写入不可变新键并带 `x-oss-forbid-overwrite: true` 与 `x-oss-meta-ikund-sha256`；拉取先写 `.part` 校验 SHA-256 后落盘 | 需两台设备（A/B）实桶交叉验证断网重试与上传期间继续编辑提示 |
| **A07** | 两台电脑离线分别修改后上传，再断开 OSS | 两份均可取回，无静默覆盖；本机和远端原稿都在 | **代码就绪** | 每次上传生成唯一 `versionId` 新对象，永不覆盖远端；`oss_forget_profile` 仅清凭据、不删本机或远端文件 | 需双机离线并发编辑实桶验证，并核对 RAM 吊销提醒 |
| **A08** | 未保存、仅内存草稿、磁盘满、拒绝退出 | 升级被拦截，编辑仍可继续，无法持久化必须告知 | **单测通过** | `updater/session.test.ts`（16 项）全部通过；`src/app/shell/updater/approvals.ts` 已接入 `!isRecoveryDurable()` 拦截并弹明确提示 | 需在正式桌面包模拟低磁盘空间与未保存草稿状态下点击安装更新实测 |
| **A09** | `N→N+1`、`N→N+2`，升级后只读校验 | 未编辑原稿逐份 SHA-256 相同；草稿可恢复、设置可用，无重复上传 | **代码就绪** | 独立磁盘草稿位于 `$APP_DATA_DIR/recovery/`（与 WebView 缓存分离），二进制名已固定为 `IkunD` | 需双端签名包在 `staging` 通道实机跑通 `N→N+1` 与 `N→N+2` 并比对原稿 SHA-256 |
| **A10** | 篡改测试包、错误架构、网络中断、下载不完整 | 禁止安装，旧版正常工作，可重试 | **单测通过** | `tauri.conf.json` 开启 `requireSignedVersion: true`；`updates.rs` 取消跨通道降级；`generate-manifests.mjs` 拒缺 `.sig` 与非 HTTPS | 需替换正式 IkunD minisign 公钥后在真机实测篡改包拒绝安装 |
| **A11** | 迁移中断、数据库损坏、旧版并存、重新安装 | 原库及备份仍可恢复，不清空文档，不继承其他产品凭据 | **单测通过** | `recovery.rs` 实现损坏回退上一代际、索引损坏自动扫描 `.fig` 重建、拒更高 schema；`bundle.test.ts` 验证冲突保留副本与拒损坏包；独立 `top.ikundata.ikund.credentials` 命名空间 | 需在真机实测破坏 `index.json`、与上游 OpenPencil 并存及卸载重装不清空用户文件夹 |
| **A12** | 大文件和外部回读、字体替换、关联资源 | 限制写入说明，避免损坏原稿，未通过场景不宣传 | **部分通过** | 官网 `#limits` 已明确标注大文件/跨文件组件/本地字体限制，单对象上限 200 MiB；历史样本报告见 `FIGMA_COMPATIBILITY_TEST_REPORT.md` | 需在正式桌面包重测 Gold、Material 3、Nuxt UI 导入/保存/重开及 Figma 外部回读 |
| **A13** | 公众号新用户、已有用户、无微信用户 | 正确关键词收到教程，无微信也能直接配 OSS、下载和更新 | **部分通过** | 官网明确“下载安装无需关注公众号”；客户端配置向导提供“复制关键词（`IkunD免费云部署`）”且不拦截配置与下载 | 需公众号正式名称、二维码素材与未关注微信号实测自动回复 |
| **A14** | 检查公开附件与应用资源、第三方许可证、隐私说明 | 无私有源码同步、无密钥或客户样本，保留上游声明，网络行为与文案相符 | **通过（本地构建层）** | `dist-website/LICENSE` 与 `dist/THIRD-PARTY-NOTICES.md` 均已随产物生成；隐私文案严格对齐方案 §4.3 | 正式发布至公开 `IkunD-Releases` 仓库前复检附件清单与 Git 历史隔离 |

---

## 三、外部发布阻塞红标清单（需由项目方提供后完成最终 M5 放行）

1. **双端代码签名与公证凭据**：Apple Developer ID 证书 & 公证凭据、Windows 代码签名证书、IkunD 独立 minisign 更新密钥对（替换 `desktop/tauri.conf.json` 中的占位 `pubkey`）。
2. **公开分发仓库与静态官网域名**：创建公开 `IkunHello/IkunD-Releases` 仓库并部署 `dist-website/` 至正式域名（如 `https://ikundata.top`）。
3. **隔离阿里云测试桶 + 已备案 HTTPS CNAME 域名**：用于完成 A04–A07 双机实桶验收。
4. **公众号正式名称与二维码**：填入 `HomeOssSection.vue` 并完成 A13 未关注新微信号实测。
