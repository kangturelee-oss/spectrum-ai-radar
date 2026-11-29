# Spectrum 在华为云 ECS 上部署

使用 Ubuntu 24.04 LTS、Python 3 和 Caddy。ECS 同时运行页面、Python API、SQLite、资讯采集和 GitHub 星标追踪。华为云 ModelArts MaaS 仍由访问者在页面内配置。

浏览器通过同源 API 显示业务结果。`POST /api/radar` 返回筛选后的资讯、早晚报时间窗口和画像优先级。`POST /api/rank` 由后端选择候选并调用 MaaS。模型结果按当前会话、画像和语言保存在内存中。

## 准备 ECS

在华为云控制台为 ECS 绑定弹性公网 IP（EIP）。在安全组开放 TCP 80 和 443，将 TCP 22 的来源限制为部署者的公网 IP。应用端口 8765 绑定到回环地址。

如果使用域名，将站点的 A 记录指向 EIP。也可用 EIP 作为站点地址，由支持公网 IP 证书的 Caddy 2.11.4 或更高版本申请 Let's Encrypt 短期证书。

- [华为云 ECS 文档](https://support.huaweicloud.com/intl/en-us/usermanual-ecs/ecs-usermanual-pdf.pdf)
- [Caddy 官方安装说明](https://caddyserver.com/docs/install)
- [Let's Encrypt IP 证书](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability)

## 安装应用

先按[本地运行说明](../../README.md#run-locally--本地运行)下载前端依赖并初始化 SQLite。使用空白数据库部署时，首次启动后由后台任务采集数据。也可以使用已包含采集记录的本地数据库。

在本地用 `bundle.py` 生成部署包。导出包包含页面和后端源码，以及公开资讯、星标历史和采集状态。首次启动时会创建云端账号和社区表。

```sh
python3 -B deploy/ecs/bundle.py --db .local/radar.sqlite --output .local/spectrum-ecs.tar.gz
```

把部署包通过 SCP 上传到 ECS。下列命令在 ECS 上执行，把 `spectrum.example.com` 换成评委将访问的域名或 EIP。

```sh
sudo install -d -m 0755 /opt/spectrum
sudo tar --no-same-owner -xzf spectrum-ecs.tar.gz -C /opt/spectrum
sudo install -m 0644 /opt/spectrum/deploy/ecs/spectrum.service /etc/systemd/system/spectrum.service
printf '%s\n' 'SPECTRUM_PUBLIC_ORIGIN=https://spectrum.example.com' | sudo tee /etc/spectrum.env >/dev/null
sudo chmod 600 /etc/spectrum.env
sudo systemctl daemon-reload
sudo systemctl enable --now spectrum
```

把随包的 `Caddyfile` 用作专用 ECS 的 `/etc/caddy/Caddyfile`，把首行替换成同一个域名或 EIP。有现有站点时，将 Spectrum 站点块合并到当前配置。使用纯 IP 时，在文件顶部设置 `default_sni`，让通过 EIP 转发且未发送 SNI 的浏览器获得公网 IP 证书。把示例 IP 改为实际 EIP，然后在 Spectrum 的站点块内加入下面的 `tls` 配置。

```caddy
{
	default_sni 203.0.113.10
}
```

```caddy
tls {
	issuer acme {
		dir https://acme-v02.api.letsencrypt.org/directory
		profile shortlived
		disable_http_challenge
	}
}
```

```sh
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

## 验证与更新

从 ECS 以外的网络打开 HTTPS 地址，在页面测试资讯检索、注册登录和华为云配置弹窗。用 `/api/archive` 检查资讯快照，用 `/api/feed` 检查后台采集状态。用团队的 MaaS 凭据测试模型排序。

```sh
sudo systemctl status spectrum caddy
sudo journalctl -u spectrum -u caddy -n 80
```

云端数据库为 `/var/lib/spectrum/radar.sqlite`。更新前备份该数据库，再覆盖 `/opt/spectrum` 中的应用文件并重启 Spectrum。启动服务时仅在该数据库缺失的情况下导入快照。

## 数据库备份与恢复演练

将 `deploy/ecs/ops/` 随应用部署到 ECS 后，安装定时器。备份每天 03:15（马来西亚时间）运行，使用 SQLite 在线备份接口并检查完整性和外键。备份以 UTC 时间命名，保存在本机 `/var/lib/spectrum-backups`，保留 14 天。

```sh
cd /opt/spectrum/deploy/ecs/ops
sudo install -m 0644 spectrum-backup.service spectrum-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now spectrum-backup.timer
sudo systemctl start spectrum-backup.service
sudo journalctl -u spectrum-backup.service -n 10
```

使用指定的备份文件启动隔离的恢复演练。脚本比较恢复前后的账号、帖子和资讯记录，再用临时账号验证登录、帖子回读和归档访问。

```sh
sudo systemd-run --wait --pipe --collect -p PrivateNetwork=yes -p PrivateTmp=yes \
  -p ProtectSystem=strict -p ProtectHome=yes -p NoNewPrivileges=yes -p UMask=0077 \
  /usr/bin/python3 -B /opt/spectrum/deploy/ecs/ops/restore_drill.py \
  /var/lib/spectrum-backups/spectrum-YYYYmmddTHHMMSSZ.sqlite
```

## HTTPS 与服务检查

ECS 上的定时器每分钟检查 Caddy 证书和 Spectrum HTTPS API。证书剩余不足 36 小时，或者证书、连接、接口响应异常时，在 systemd 日志中记录告警。故障恢复时记录恢复信息。

```sh
cd /opt/spectrum/deploy/ecs/ops
sudo install -m 0644 spectrum-watch.service spectrum-watch.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now spectrum-watch.timer
sudo journalctl -t spectrum-watch -n 25
```
