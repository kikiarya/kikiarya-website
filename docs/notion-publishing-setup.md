# Notion 自动发布接入记录

2026-10-03。代码与本地测试已补齐；真实自动发布尚未启用。

## 已创建的写作入口

- [内容库：Kikiarya · 博客与阅读札记](https://app.notion.com/p/59d934c40fe14fa58a1024314fce24fa)
- [博客草稿模板](https://app.notion.com/p/3ee6517ad91681e4a330ff6ecb038ce1)
- [阅读札记草稿模板](https://app.notion.com/p/3ee6517ad916812aa83fc56e5e9c2c50)
- [使用说明](https://app.notion.com/p/3ee6517ad9168198b782d94455d2c0d3)

数据库 ID：`59d934c4-0fe1-4fa5-8a10-24314fce24fa`。
同步使用数据源 ID：`e080180a-25eb-4a4c-b0e6-6b01926d2cfc`，不是数据库 ID。

两份模板是可复制的草稿页面，尚非 Notion 原生“新建”下拉菜单模板。库内有博客、阅读札记两个筛选视图。模板和说明保持草稿，不填写 Slug，避免误发。

已确认 Vercel 账户中存在 `kikiarya-website`，project ID 为 `prj_AxnQtXUDQvjJSCUc7i7PhVv1Qyv7`，team ID 为 `team_YJfwk1YyW6AUSbKo17lFmtFY`。项目详情连接器返回参数校验错误，尚未核实正式域名、生产构建配置及环境变量；没有修改线上配置。

## 激活顺序

1. 在 Notion 建立网站专用只读集成，授权此内容库。把令牌保存到本地 `.env.local` 和 GitHub `production` Environment 的 `NOTION_TOKEN` secret，不发送到聊天。
2. 设置 `NOTION_DATA_SOURCE_ID`；迁移需要保留的现有文章，保留原 Slug，检查正文，再设为已发布。模板和使用说明保持草稿。
3. 运行 `npm run content:check`。本命令读取和校验媒体，但不写快照或资源。核对文章清单后，首次设置 `NOTION_ACTIVATE=true`；已有成功快照的后续本地同步不需要重复激活。
4. 按 README 配置 GitHub `production` 环境的 Vercel 凭据、ID、正式域名和明确的 `VERCEL_CLI_VERSION`。关闭其他自动生产部署入口，避免覆盖此工作流发布的快照。
5. 将本次代码提交至默认分支，设置仓库 variable `CONTENT_PUBLISH_ENABLED=true`，手动运行 `Publish Notion content`，先完成一次正式同步、构建、候选部署核验和生产核验。
6. 按 README 的加密握手步骤配置 Notion webhook：正文变更、属性变更、新增、删除/恢复和移动等事件，订阅能力以当前 Notion 面板为准。专用集成只授权此库；事件只触发全量对账，不能决定发布来源。
7. 各演练一次新增博客、新增札记、修改、撤回、取消助手引用。检查运行报告和正式网址。随后移除 `NOTION_ACTIVATE` 或设为 false；小时核对用于补偿漏通知。

`NOTION_ACTIVATE` 在 CI 中以线上版本接口的 enabled 状态判断首次切换；若旧站没有该接口，需明确激活。接口网络/权限异常阻止发布，不当作空站。

## 实现边界

- GitHub Actions 自身保存已接受的任务；并发组串行运行，后来的 pending 任务可以替换旧 pending 任务。每次全量读取当前状态，因此不依赖每条事件都执行；重复通知可能产生多次同步，但相同内容与代码版本不重复部署。
- 小时调度可能延迟；没有声称实时发布，也没有部署独立常驻队列。
- 图片仅接受公开 HTTPS PNG/JPEG/WebP/GIF，最多 10 MB、4000 万像素；IPv4 DNS 结果校验并固定到连接。GIF 发布为静态首帧；不支持 IPv6-only 图片源。
- 页面内容更新期间的跨请求一致性不由 Notion API 保证；后续事件和定时核对收敛到新状态。
- 同步、构建或候选核验失败不会执行 promote。生产切换后的核验失败会显示失败，不自动回滚；旧部署 URL 与历史聊天内容无法追溯删除。
- 命令行依赖 sharp 已在现有 node_modules 可用并补上直接依赖声明；联网重装受环境限制，未完成全新环境安装演练。

## 验证记录

内容转换、分页树结构、原子快照/撤回、图片处理、限流重试、Webhook 验签/加密握手、发布失败不切换、无变化跳过部署的测试已执行；助手回归测试、TypeScript 和 Next.js 生产构建已执行。真实 Notion REST 集成和 GitHub → Vercel 发布尚待上述配置后演练，不能用本地通过代替线上通过。

官方依据：[Notion Webhooks](https://developers.notion.com/reference/webhooks)、[GitHub workflow dispatch](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)、[Vercel staged production deploy](https://vercel.com/docs/cli/deploy#skip-domain)。
