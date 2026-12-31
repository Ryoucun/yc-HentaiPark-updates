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

## 发布流程

1. 更新 `version.json`（版本/versionCode/assetVersion/changelog/APK URL）。
2. 创建 GitHub Release（tag `vX.Y.Z`），上传 `yc-HentaiPark-vX.Y.Z.apk`。
3. 如需更新插件：更新 `plugins.json` 中版本并替换 `plugins/<key>.js`。
4. 用户 App 检查时会优先尝试本仓库 raw / jsDelivr，失败后回退官方内置源。
