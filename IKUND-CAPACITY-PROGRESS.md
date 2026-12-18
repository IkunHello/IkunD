# IkunD 容量试点开发记录

对应方案 v1.1 第 16 章。当前仅在本地开发，未执行存量迁移、真实扣费、生产对账或部署。首批交付为容量权益、成员可见范围、上传预留和只读核对。真实 OSS 账单与影子用量未验证，不能放行新限制。

## 调用链与变更

以下后端路径相对 packages/cloud/src/server。

| 任务 | 入口和实现 | 当前状态 |
| --- | --- | --- |
| D01 | auth 注册后，workspaces 维护 workspace.ownerId 与 workspaceMember。policy/workspace.ts 按所有者求值。app/services.ts 注入策略。账号页 src/app/cloud-portal/plan.ts 通过 billingToken 跳转外部结算 | 注册到默认权益、上传、回收和支付边界已定位。独立部署的交易服务、真实存量分布仍待核验 |
| D02 | policy/configured.ts → database.ts → capacity.ts，复用 accountEntitlement.values.storage。contract/entitlements.ts 增加可选字段，无 DDL | 仅官方云数据库策略下显式含 capacity 的账号参与。没有标记维持原策略。静态配置不切换。老承诺写入前禁止批量标记 |
| D03 | documents/uploads.ts 校验对象大小和摘要，quota/reconcile.ts 汇总 documentRevision、documentVersion.libraryObjectId、workspaceImage，剔除永久删除文档 | 新增所有者去重影子报告。在线计数仍按工作区汇总。未核对封面、自动历史、快照、孤儿分片及下载账单 |
| D04 | documents/limits.ts → quota/storage.ts，uploadStorageReservation 从预留到提交或释放，workspaceStorageUsage 保存已用字节 | 同一上传重试、冲突、过期和取消保护已接入。跨池交接、提交时重读权益、无预留旧路径和增量缓冲仍须专项验证 |
| D05 | policy/service.ts 返回成员工作区用量和池满状态。src/components/home/cloud/CloudWorkspaceView.vue 及 cloud-portal/account/PortalPlan.vue 共用 CloudStorageStatus | 已有用量页加可用量、预留、80% 和 90% 提示。已接文件明细和清理预览，见下方 D05 更新 |
| D06 | src/app/integrations/storage/cloud/adapter.ts、src/app/storage/sync/engine.ts、src/components/cloud/status/CloudDocumentStatus.vue、src/components/editor/EditorNavigationRail.vue、src/app/cloud/rooms/live.ts、packages/cloud/src/server/quota/broadcast.ts | 已完成超额保存停靠与缺口提示、本地持久化失败告警、跨账号恢复隔离、返回工作台未同步拦截、断网重连冲突保护、失权停同步及跨会话容量状态广播，见下方 D06 更新 |
| D07 | quota/notices.ts、quota/migration.ts、quota/grace.ts、contract/entitlements.ts | 已完成 5% 迟滞提醒去重、90 天存量迁移预演/分批入组/按批回滚（保留新增付费周期）及 30 天到期宽限与 10 MB 累计编辑缓冲，见下方 D07 更新 |
| D08 | contract/billing.ts、server/billing/{capacity-catalog,capacity-orders}.ts、src/components/cloud-portal/account/PortalPlan.vue | 已完成年度容量商品目录、北京时间周年与按秒折算报价、沙箱/无商户浏览保护、幂等支付回调与查单补发、退款失败/成功与宽限保护、发票申请及旧商品拦截，见下方 D08 更新 |
| D09～10 | 未修改运营后台与发布入口 | 待接入运营只读/售后/风控视图及官网发布 |

## 隔离复现和回滚

1. 在 packages/cloud 使用测试数据库和内存对象存储，运行 bun test tests/integration/server/quota tests/integration/server/policy tests/integration/server/documents。入组样例见 policy/service.test.ts。仅在测试库给新账号设置 storage.capacity.periods 为空数组，验证 524288000 字节。旧账号不写入。生效期为左闭右开，保护期 protection.until 为 null 表示长期保护。已有显式 maximumBytes 是最低保障。
2. 两个工作区归同一账号，另一人只加入第二个区。负责人查看合计，成员只能看到第二个区用量，不能看到个人限额。向第一工作区上传达到阈值，核对负责人页面的提示及预留。页面尚未手动验收。
3. 在已准备好表结构的隔离副本配置只读连接，于 packages/cloud 执行 bun run quota:audit。输出 owners 和 differences，字节为字符串。只读入口不运行迁移。不要把另一个 quota:reconcile 修复命令用于此步骤。影子结果不可直接覆盖真实计数。
4. 回滚时停止新增试点标记，按账号比对 revision 后恢复入组前的 storage 字段，保留其他权益和后续订单。当前未变更任何真实账号。不得回滚作品数据库。关闭试点后仍保留成员数据隔离。

## 验收记录

- 改动前 policy/service 与 quota/storage 共 7 项通过。扩大后发现两条旧 access 测试与当前角色规则不符，更新了创建人降为查看者及删除、复制权限断言，未放宽运行时权限。
- 改动后上述三个云端测试目录 73 项通过，tests/app/cloud-portal/plan.test.ts 9 项通过。根项目与云端 typecheck、check:i18n、check:cloud-off 通过。未跑完整 test:cloud 和浏览器端到端测试。
- T01、T02、T04、T05、T07、T14、T15 仅有部分自动化覆盖，尚未逐条完成。T03、T06、T08～T13、T16～T18 尚未按方案完成验收。
- 下一批继续 D03、D04，先核实所有对象分类和跨池移交，补提交时并发降额与 T03，继续验证 D05 的清理和计量差异。对账和用户保护未过关前保持新额度关闭。

## D05 第二批交付记录

- 云端工作台 WorkbenchView 和编辑器首页 CloudWorkspaceSection 的「管理空间」共用 CloudSpaceManager。通过工作台切换团队，弹窗列当前工作区，顶部区分所有者合计和成员本区用量。
- POST /workspaces/{workspaceId}/storage/files 支持按大小、更新时间排序及文件名过滤。按游标每页 30 项。文件大小包含去重后的设计修订和库版本。图片显示工作区总量。文件行的引用大小不能直接相加作为账号用量。
- 预览传 preview 文件 ID 列表。令牌包含用户、工作区、文件、动作、修订、时间和独占对象信息的摘要，仅用于版本比对。POST /workspaces/{workspaceId}/storage/clean 在文档锁内重读权限与预览。移入回收站不减少用量。永久删除复用 markPurged、原保留期及清理策略，共享引用保守估算。
- 按本页选择逐项提交。显示进度、成功数、未确认项，未确认项可重新预览。切换团队停止后续请求，已发出的请求可能完成。没有新增后台队列或数据库字段。
- 验收路径为新建两份有历史记录的测试稿，搜索、切换排序、选中当前页并核对清单，移入回收站后检查用量不变。恢复一份后重新预览剩余稿件并永久删除，检查释放与用量刷新。切换查看者检查复选框禁用。只在隔离库测试永久删除。
- API、文档、清理、配额、策略共 82 项通过，另新增共享引用与非成员拒绝场景后单测文件 3 项全部通过（前两项与 82 项重叠）。根项目和云端类型检查、多语言结构检查通过。未操作线上数据。浏览器验收见下方更新。
- 发布先更新云端接口再更新前端。回退先下线两个入口，然后撤回新增 API。已永久删除的内容不会因撤回代码自动恢复。未完成跨区统一明细、图片单项管理和版本级清理。

### D05 浏览器复验

- Chrome 简体中文通过两条 Playwright 用例。云端工作台挂载 WorkbenchView，首页在 CloudWorkspaceView 插槽挂载实际管理组件。HTTP 数据由测试拦截，未覆盖真实登录、首页连接发现、远端 OSS 和生产数据库。
- 桌面 1280 × 800、窄屏 375 × 740。检查搜索、只读禁选、全选、第二个请求冲突、单独重试、取消永久删除、再次确认和容量由 3 MB 刷新为 1 MB。取消时请求总数保持 3，完成时为 5。
- 改进失败项入口、取消预览时的选中范围、长文件名展示和窄屏布局。后端隔离用例重跑 83 项通过。类型检查、多语言检查通过。
- 测试入口 tests/e2e/storage-center.spec.ts。使用仓库 Playwright 配置的 openpencil 项目，OPENPENCIL_TEST_SERVER 设为 app，使用系统 Chrome 时 IKUND_CHROME 设为 1。
### D05 多工作区与文件占用拆分

- GET /account/storage-workspaces 仅返回当前账号拥有且保留成员身份的工作区，按已用量排序，单列有效上传预留。账号级读取受令牌范围约束。旧服务缺少该接口时保留当前区管理。
- 负责人可在管理空间切换工作区。切换清空勾选、搜索与分页，预览及执行期间禁止切换。完成清理后重新读取额度和各区用量。暂不支持一次勾选跨多个区的文件。
- 点击文件名展开当前稿、历史与组件库合计及其中共享引用。当前稿按当前修订的对象大小计，历史与库为去重总量减当前稿。共享部分按总量减可释放量估算，不额外累加。工作区图片仍单列。没有启用单独删图或删版本。
- 后端 24 个文件共 110 项通过。简体中文 Chrome 两项通过，分别覆盖 1280 与 375 像素窗口。验证切换清空勾选、预览禁止切换、清理后工作区计数刷新及展开 512 KB 历史明细。浏览器仍使用隔离模拟接口。云端与前端类型检查、翻译结构检查通过。

### D05 闲置图片与旧自动保存

- 工作区管理员在管理空间可查看「闲置图片」「旧自动保存」。沿用 storage/files 与 storage/clean，新增可选 resource 字段 image 或 revision。可按大小或更新时间排序、分页、批量预览、逐项确认执行、重试失败项。旧服务未声明 canManageResources 时隐藏入口。
- 复用后台清理规则。图片最后触碰超过 24 小时，排除修订图片及封面引用。旧自动保存要求超过 24 小时，排除当前稿、回收站、禁用稿、正在清理的稿件、其他修订共用的对象、命名版本、检查点和发布版本。两类均排除协作快照及组件库对象。
- 仅对以上资源直接永久清理，不进回收站。服务端锁定身份和目标，重新校验预览与引用；清理元数据和扣减空间在同一事务完成。仍有引用或余额不符则回滚。实际对象由原清理任务后续回收。没有新表，无需迁移。回退时先隐藏入口，不可通过代码回滚恢复已删除资源。
- 隔离测试覆盖非管理员拒绝、重复执行、预览后命名版本、图片重新触碰和设为封面。24 个后端测试文件共 112 项通过，追加封面断言后专项 5 项通过。前后端类型检查与多语言检查通过。Chrome 模拟接口覆盖两类资源预览、确认及列表刷新。未删除真实文件，未验证真实 OSS 的回收时间。

## D06 编辑器容量超额保护交付记录

- **超额保存与缺口提示**：`src/app/integrations/storage/errors.ts` 与 `cloud/adapter.ts` 区分 `StorageQuotaExceededError`（409 `storage_quota_exceeded`，附带 `requiredBytes` / `availableBytes` / `shortfallBytes`）、`StorageFileTooLargeError`（413）与 `StorageAccessRevokedError`（403/404）。`src/app/storage/sync/engine.ts` 与 `retry.ts` 将上述终态立即停靠在 outbox（不盲目重试 8 次），本地 `.fig` 字节与 `quotaShortfall` 完整保留在 `LocalCanvasMeta`（新增 `quota` / `revoked` 状态）。
- **编辑器状态栏与角色区分**：`CloudDocumentStatus.vue` 与 `CloudDocumentStatusHost.vue` 在超额或只读满额时展示剩余量、本次需要与差额，并强调「仅保存在本机，待同步」；负责人/管理员可见「管理空间」及（仅负责人且开启计费时）「扩容」，成员仅提示联系负责人，不展示扩容计费入口；所有异常状态均保留「保存本地副本」（`saveFigFileAs`），不阻断导出。
- **本地持久化失败、跨账号隔离与离开拦截**：新增无环依赖叶模块 `src/app/storage/sync/local-failure.ts`，由 `autosave/feedback.ts` 在本地写入失败时标记并驱动状态栏显示「修改尚未保存」及立即下载副本按钮，避免误报「已保存在本机」。`LocalCanvasMeta` 记录 `accountId`，`openCachedCloudDocument` 拒绝跨账号读取缓存；`RecoverySnapshotMeta` 增加可选 `scope`，`forgetCloudAccountCopies` 登出或切换账号时同步清理对应服务端的恢复副本。`exit.ts` 将 `pendingSyncCount > 0` 与本地持久化失败纳入 `beforeunload` 保护；`EditorNavigationRail.vue` 点击返回工作台时对未同步修改弹出确认，提供留在当前页、保存本地副本或仍然返回。
- **断网重连、冲突保护与跨会话广播**：`src/app/cloud/rooms/live.ts` 在 `restartCloudRoom` 时先检查本地未同步修改（`hasUnsavedChanges` / `pending` / `quota` / `conflict`），存在本地未同步内容时不执行 `adoptStoredVersion` 覆盖，交由冲突流程保留独立副本；成员失权（403/404）时丢弃待上传队列并标记 `revoked`，不自动上传到个人空间。后端新增 `packages/cloud/src/server/quota/broadcast.ts`，在 `trash.ts`（`storageClean` / `purge`）释放空间跨过限额或 `uploads.ts` 提交后触达限额时推进该所有者名下全部工作区的 `collaborationEpoch` 并通过 `onDocumentAccessChanged` 刷新在线协作房间；前端新增 `src/app/cloud/documents/quota-broadcast.ts` 通过 `BroadcastChannel` 在 `CloudSpaceManager` 清理释放空间后跨标签页恢复停靠的 `quota` 任务并刷新受限房间，无需重新登录。
- **变更边界与回滚**：无数据库 DDL 变更，无新增表或迁移；保持 `storage.capacity` 显式开关默认关闭。回滚时可回退 D06 前端状态与后端 `notifyIfStorageLimitChanged` 触发点，不影响已有文档修订与本地缓存读取。
- **验收结果**：
  - 新增前端单测 `tests/app/cloud/documents/d06-protection.test.ts`（覆盖超额停靠与释放后恢复、T08 断网重连不覆盖他人修改并保留冲突副本、失权停同步、本地持久化失败状态追踪、登出跨账号隔离），连同 `status`、`revisions`、`retry`、`forget`、`refused`、`saver`、`off` 共 8 个文件 36 项通过；`plan.test.ts`、`document/close/`、`document/recovery/` 共 10 个文件 62 项通过。
  - 新增后端集成测试 `packages/cloud/tests/integration/server/documents/trash/storage-broadcast.test.ts`（覆盖移入回收站不广播、永久删除释放空间跨过限额时推进同所有者全部工作区 epoch 并通知房间），连同 `quota`、`policy`、`documents` 三个目录 17 个文件共 79 项全部通过。
  - 根项目与云端 `typecheck`、`check:i18n`（含 11 种非英语语言完整翻译）通过；`check:cloud-off` 校验通过。
  - **待真机/后续批次复验**：浏览器多标签页真实 WebSocket 协作房间断网重连与 IndexedDB 配额耗尽实机演练；D07 提醒去重、90 天迁移预演与宽限期到期保护。下一批任务编号：**D07**。

## D07 通知去重、90 天存量迁移与到期宽限保护交付记录

- **提醒阈值与 5% 迟滞去重**：`packages/cloud/src/server/quota/notices.ts` 新增纯整数阈值判断 `storageUsageThreshold`（精确区分 80% / 90% / 100% 边界，无浮点舍入漂移）及 `shouldClearThresholdNotice`（默认 5 个百分点迟滞区间，满额通知需回落至 95% 以下才清除重武装，90% 警告需回落至 85% 以下才重武装），防止用量在阈值附近小幅抖动反复发信。
- **90 天存量迁移预演与按批回滚**：在 `packages/cloud/src/contract/entitlements.ts` 的 `storage.capacity` 内扩展可选 `migration` 与 `grace` 元数据（无 DDL、无新表）。新增 `packages/cloud/src/server/quota/migration.ts`：
  - `analyzeMigration` 只读输出四类账号分布（`promised` / `trial` / `new` / `unknown`）、超额字节、有效上传预留数和无主工作区数。
  - `enrollMigrationBatch` 默认 `dryRun: true`；有明确承诺的账号写入永久保护（`protection.until = null`），存量试用账号记录 `notifiedAt` 与 90 天过渡截止 `transitionEndsAt` 并快照迁移前上限与来源；重复执行幂等跳过已入组账号，绝不覆盖后续新增的付费周期。
  - `rollbackMigrationBatch` 按 `batchId` 精准回滚：无付费订单的账号恢复迁移前配置，已新增付费 `periods` 的账号严格保留付费周期并仅撤销迁移元数据，不触碰文档与订单。
- **30 天到期宽限与 10 MB 累计编辑缓冲**：新增 `packages/cloud/src/server/quota/grace.ts`：
  - `evaluateCapacityGraceState` 按最后到期时间 + 30 天判定 `normal` / `grace` / `read-only` 状态，支持配置或关闭（`bufferLimitBytes: 0`）编辑缓冲。
  - `consumeGraceEditBuffer` 在事务锁内校验：宽限期内拒绝新建文档/导入/新素材（`new-resource-blocked`），允许到期前已有稿件在累计 10 MB 缓冲内写入并原子累计 `bufferUsedBytes`，超出拒绝（`buffer-exhausted`）；第 30 天截止点自动转只读（`grace-expired`）；清理回落至上限以内立即恢复 `normal` 并清除宽限记录。
- **变更边界与回滚**：无数据库 DDL 变更，所有存量迁移均需显式传入 `dryRun: false` 才会写入；未触碰任何真实账号或生产数据。
- **验收结果**：
  - 新增后端集成测试 `packages/cloud/tests/integration/server/quota/d07-lifecycle.test.ts`（完整覆盖 **T07** 阈值与 5% 迟滞去重、**T09** 5 GB 到期 700 MB 宽限期 +6 MB 成功 / +5 MB 拒绝 / 第 30 天转只读 / 清至 490 MB 恢复、**T13** 10 GB 承诺保护与 90 天试用过渡 / 幂等重跑 / 回滚保留新购 S5 周期）。
  - 云端 `typecheck` 通过；`quota` / `policy` / `documents` 共 18 个测试文件 **82 项全部通过**（0 失败）。
  - **下一步**：免费试点批（D05～D07）核心代码与隔离验收已收口，下一批任务编号：**D08（交易与年度容量商品）** 或按需先将 D07 推送到 GitHub。

## D08 年度容量交易与沙箱引擎交付记录

- **契约与目录**：`packages/cloud/src/contract/billing.ts` 与 `index.ts` 保留全部旧版契约读取，新增年度容量商品（`FREE` / `S5` / `S20` / `S50`）、报价、订单、退款、开票契约。`packages/cloud/src/server/billing/capacity-catalog.ts` 实现：
  - 商品版本与年价（500 MB ¥0、5 GB ¥39、20 GB ¥119、50 GB ¥299 仅邀请可见并由服务端二次校验）。
  - `addBeijingAnniversaryYear` 按北京时间（UTC+8）计算周年，闰年 2 月 29 日次年非闰年取 2 月 28 日同时刻；提前续期顺延原到期点不损失天数。
  - `quoteCapacityChange` 冻结 15 分钟报价与权益版本号：中途升级保留原到期日、单次舍入精确到分（S5→S20 剩一半为 4000 分），多周期叠加返回 `manual_quote_required` 转人工；降档仅记录下周期意向（0 分）不生成付费周期。
  - `assertNotLegacyOfficialProduct` 在官方云拒绝旧席位/积分包购买并返回升级提示；`recommendCapacitySku` 按已用+预留推荐最低可容纳档位。
- **幂等结算、回调、查单与售后**：`packages/cloud/src/server/billing/capacity-orders.ts` 实现 `createCapacityBillingService`：
  - 无真实商户配置（`merchantConfigured = false`）或关闭新单开关（`isCheckoutEnabled = false`）时禁止创建新订单（仅允许浏览，绝不模拟发放正式权益），但在途订单仍可正常查单、接收回调和发放已付权益（T18）。
  - 校验报价过期、金额篡改与权益版本漂移；支付回调按签名、金额与 `eventId` 幂等去重，5 次重复成功仅发放一次周期，迟到失败消息不得覆盖已付订单，漏单通过服务端 `queryAndReconcileOrder` 补发（T11）；仅付款人本人可查单、申退、申票（T14）。
  - 退款申请初始为 `requested`（不直接显示退款成功）；退款失败保持原权益有效，退款成功仅撤销一次对应周期，超额自动进入 30 天宽限保护且不删稿（T12）；发票申请初始为 `requested`。
- **前端账号页**：`src/components/cloud-portal/account/PortalPlan.vue` 展示公开年度容量档位与最低推荐档，未配置计费时保持只读浏览。
- **变更边界与安全开关**：无数据库 DDL 变更，未接入真实生产商户密钥，未开启正式收款。
- **验收结果**：
  - 新增后端集成测试 `packages/cloud/tests/integration/server/billing/d08-capacity-commerce.test.ts`（覆盖 **T10**、**T11**、**T12**、**T14 订单隔离**、**T15**、**T17**、**T18**）。
  - 云端 `typecheck`（3 个 tsconfig）通过；`billing` / `quota` / `policy` 共 10 个测试文件 **34 项全部通过**；前端 `tests/app/cloud-portal/plan.test.ts` **9 项通过**。
  - **待真实环境接入项**：真实支付渠道商户配置与持久化订单/退款/开票表迁移（待支付渠道与合同条款确认后启用）。下一批任务编号：**D09（运营后台与审计）**。
