# A/B 数据库同步

- 每台电脑首次只执行一次：`powershell -ExecutionPolicy Bypass -File scripts/cloud-data-sync.ps1 -Action Configure -Slot A`（家里电脑改为 `B`）。身份写入 `%LOCALAPPDATA%\OzonERP\cloud-device.json`，不随 Git 仓库迁移。
- 两台电脑必须使用相同的 `OZON_CLOUD_PASSPHRASE` 或相同的 `%LOCALAPPDATA%\OzonERP\cloud-sync.key`。密钥绝不提交 GitHub。
- 上传本机数据：关闭程序后运行 `powershell -ExecutionPolicy Bypass -File scripts/cloud-data-sync.ps1 -Action Push`。
- 更新代码和本机数据库：关闭程序后运行 `powershell -ExecutionPolicy Bypass -File scripts/update-workstation.ps1`。
- A 只能读写 `cloud-data/devices/A`，B 只能读写 `cloud-data/devices/B`；传入相反槽位会立即拒绝。
- 每次恢复先在 `%LOCALAPPDATA%\OzonERP\backups` 备份当前 `data-next`，再校验远端包 SHA-256 和加密认证码。

## 共享快照（独立于 A/B）

使用 PowerShell 7.4 或更新版本。共享包包括 data-next 的店铺、采购、商品迁移及平台数据库和相关配置。每次发布前关闭 ERP，先执行 git pull --ff-only origin main。只由一台电脑发布，避免覆盖其他人的更新。

- 发布：运行 `./scripts/shared-data.ps1 -Action Publish`。验证通过后执行 `git add -- cloud-data/shared`、`git commit -m "Update shared ERP snapshot"`、`git push origin main`。
- 接收：通过独立安全渠道取得发布者的 `%LOCALAPPDATA%\OzonERP\shared.key`，放在本机相同位置，切勿提交密钥。拉取最新代码后执行 `./scripts/shared-data.ps1 -Action Verify`。
- 恢复：关闭 ERP，执行 `./scripts/shared-data.ps1 -Action Restore`。脚本先备份本机数据到 `%LOCALAPPDATA%\OzonERP\backups`，再覆盖同名文件。保留本地独有文件。请勿同时使用 A/B 恢复流程。

共享是按次发布的数据库快照，无法合并并发写入。Git 历史保留旧快照，密钥持有者可读取相应历史数据。
