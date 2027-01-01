# yc-HentaiPark updates

公开更新源，用于 **yc-HentaiPark** 的 App 更新提示与插件更新（比依赖鹿谷社区审核更快）。

## 文件

- `version.json`：App 最新版本、versionCode、assetVersion、APK 下载地址与更新日志。
- `plugins.json`：插件更新清单（源 key / 版本 / 文件）。
- `plugins/*.js`：由本仓库分发的站点插件文件（优先覆盖内置/官方同名插件，写入 App 的 `data/plugin-feed-sources`，不改 APK 内置文件）。
- Releases：`yc-HentaiPark-v*.apk` 安装包。

## App 接入

- 更新提示：读取 `version.json`，对比当前 `ASSET_VERSION`（或 Release 的 versionCode）。
- 插件更新：读取 `plugins.json`，只安装远端版本更高的插件，不降级；可覆盖官方、内置自定义和用户自定义插件。
- 仅公开文件；不要把 GitHub Token 或任何登录态数据提交到本仓库。

## 官方插件源备份（AGPL-3.0）

- `upstream/` 是官方 [twobirdsfly/Hentai-Park](https://github.com/twobirdsfly/Hentai-Park) 的插件源/运行时**未修改克隆**（commit 见 `upstream/COMMIT`、`upstream/NOTICE.md`），原样保留 AGPL-3.0 `upstream/LICENSE` 与署名。
- 本仓库根目录 `LICENSE` 同为 AGPL-3.0；再分发本仓库或其中官方插件代码时必须保留原作者署名、许可证与对应源码。
- 官方 GitHub 不可用时，App 的插件索引/更新包会回退到 `upstream/` 镜像；官方恢复后仍优先官方源。
- `upstream/Hentai-Park-main.tar.gz` 供 App 整包回退下载，内容与 `upstream/` 镜像一致。

## 发布流程

1. 更新 `version.json`（版本/versionCode/assetVersion/changelog/APK URL）。
2. 创建 GitHub Release（tag `vX.Y.Z`），上传 `yc-HentaiPark-vX.Y.Z.apk`。
3. 如需更新插件：更新 `plugins.json` 中版本并替换 `plugins/<key>.js`。
4. 用户 App 检查时会优先尝试本仓库 raw / jsDelivr，失败后回退官方内置源。

## 当前版本

- `1.1.33`（versionCode 1232 / v202）：App 更新提示、GitHub 插件更新合并、官方插件源镜像回退。

- `1.1.34`（versionCode 1233 / v203）：取消 URL 导入 40 条限制，重复/版本冲突由用户逐项选择保留或覆盖。

- `1.1.35`（versionCode 1234 / v204）：修复 feed 更新被内置版本覆盖导致反复提示；撤销 GGBases 测试版本 0.0.2。
