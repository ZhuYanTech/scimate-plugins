# SciMate 插件目录

SciMate 从同源的 [插件索引](https://zhuyantech.github.io/scimate-plugins/index/v1/index.json) 和 [插件市场](https://zhuyantech.github.io/scimate-plugins/index/v1/market.json) 读取已发布版本。源代码候选可在网络隔离的分发路径中演练。

- `plugins/` 是审核过的源码。包名采用 `@zhuyan-tech/<id>`，首次正式版本为 `0.1.0`。`catalog.json` 保存旧包名、原作者、分类和双语展示字段。宿主的库内 ID 继续使用末段 `<id>`。
- `provider` 表示原供应方。首批七个已核验插件来自 Penguin，使用 `provider: penguin`；发行方为 ZhuYan 铸衍。SciMate v0.1.0 通过固定的 `publisher: ZhuYanTech` 标识读取发行方。作者沿用上游，在 `authors` 与 `upstreamAuthors` 中保留。市场 JSON 的 `publisher` 表示目录发行方，单个插件的来源从索引读取。社区插件单独用 `collection: community`，须逐项核对发布权、代码、素材、数据和依赖。
- `vendor/` 是上游 Apache-2.0 索引源码快照，固定提交为 `0cf394a38cf6de48c206795ae31b97acb4415fe3`。当前发布链复用其名称、SPDX 和 npm 通道校验代码。上游目录清单、工作流与作品的原始下载地址留在上游仓库。各包许可证和来源见 [NOTICE](NOTICE)。
- RSI 工作台带原仓自带的示例基准，外部基准数据留在各自来源。重打包保持插件 ID、技能、工作台标识和内容自身的日期版本。

## 隔离演练

使用 Node 24.22.3 和 npm 11.20.0，执行以下命令。演练用回环地址提供 npm 风格的公开元数据和归档，然后对被替换的归档做失败验证。产物包括每版 SHA-512、安装包和可供宿主联调的目录。

```sh
npm ci
npm run verify:vendor
npm test
npm run pack:plugins -- packs/one
npm run pack:plugins -- packs/two
diff -rq packs/one packs/two
npm run stage:check -- packs/one site
```

宿主联调可执行 `npm run stage:check -- packs/one site --serve 7515`。该地址只监听回环接口，索引和 tarball 在服务运行期间可访问。

## 首次授权与正式发布

1. 仓库管理员先在默认分支审阅通过候选，启用 `plugins-v*` 标签创建限制及禁止更新、删除的规则，并用规则回读确认。配置 `npm-release` 环境只允许该标签、要求发行负责人审核。配置 Pages 为 GitHub Actions 来源，并让 `github-pages` 环境只允许同类受保护标签发布。
2. npm 组织管理员确认 `@zhuyan-tech` 归属及七个包名。首次配置的受信任发布者需要包先存在。若包名尚未登记，管理员在发行授权后把审阅过的源码以独立预发行版本 `0.1.0-oidc-bootstrap.0` 打包，使用交互式 2FA 发到 `scimate-candidate`，确认匿名回读，只发这次授权所需包。依次核对权限和受信任发布者设置后可废弃引导版本。正式源码版本和正式目录在这一步保持原样。
3. 对每包配置 GitHub Actions 受信任发布者，组织 `ZhuYanTech`，仓库 `scimate-plugins`，工作流文件 `release.yml`，环境 `npm-release`，允许 `npm publish`。在配置后的两天内完成首个受信任发布。随后可锁定基于令牌的发布。
4. 联合验收后由发行负责人创建受保护标签（如 `plugins-v0.1.0`），指向默认分支已审阅提交。工作流重复打包比较散列，通过 GitHub Actions OIDC 将具体归档发到 `scimate-candidate`，保留 npm 自带的出处证明。
5. 工作流匿名核对每个准确版本的 npm 元数据、分发地址与 tarball SHA-512，全部通过才生成并部署目录，之后匿名回读正式 Pages 的两个 JSON。后续目录保留经重新核验的旧版本安装行。npm 标签晋级由发行负责人协调执行。

npm 发布、受信任发布者配置和 Pages 启用均需要外部权限。演练工作流只创建 Actions 工件。详见 [npm 受信任发布](https://docs.npmjs.com/trusted-publishers/) 和 [GitHub 标签规则](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)。
