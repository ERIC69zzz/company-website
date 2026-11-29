# 阿里云 ECS 部署

网站同时部署在两处，内容一致：

| 域名 | 托管 | 用途 |
|---|---|---|
| `www.youzhiyes.com` | 阿里云 ECS（本目录） | 已备案，对外主域名 |
| `www.bjyzyes.com` | Vercel | 备份，阿里云停用时仍可访问 |

两边由同一次 `git push` 触发更新：Vercel 用自身的 Git 集成，ECS 用
`.github/workflows/deploy-ecs.yml`。

两份产物完全相同：canonical、og:url、sitemap、robots.txt 一律指向主域名
youzhiyes.com（`src/data/domain.js`）。搜索引擎因此把 bjyzyes.com 当成同一个站的
副本，收录和排名集中在主域名上，不会被两个域名分走；备用站照常可以访问。

## 首次部署

### 1. 服务器初始化

把本目录传到服务器后执行：

```bash
sudo bash setup.sh
```

装 nginx、Node.js 24 LTS、certbot，建 `youzhi` 运行用户和 `/opt/youzhi` 目录，
装 systemd 服务，开防火墙（22 / 80 / 443）。

### 2. 填环境变量

```bash
sudo nano /etc/youzhi/api.env
```

填入 `WECOM_WEBHOOK_URL`，值与 Vercel 环境变量里的相同。

### 3. 创建部署账号

在服务器上执行，传入你本机生成的 SSH 公钥：

```bash
sudo bash setup-deploy-user.sh "ssh-ed25519 AAAA... you@mac"
```

该账号只能写 `/opt/youzhi` 与重启 `youzhi-api`，不具备其它权限。
不用 root 做 CI 部署，凭据泄露时损失可控。

### 4. 配置 GitHub Secrets

仓库 Settings → Secrets and variables → Actions：

| 名称 | 值 |
|---|---|
| `ECS_HOST` | 服务器公网 IP |
| `ECS_USER` | 部署用的 SSH 用户名 |
| `ECS_SSH_KEY` | 该用户的私钥（完整内容，含首尾行） |

再到同页的 **Variables** 标签新增仓库变量 `ECS_ENABLED` = `true`，
部署 workflow 才会真正执行。在此之前它会自动跳过，不会因缺凭据而失败。

### 5. 等备案通过后启用站点

**备案审核期间不要做这一步** —— 域名指向境内服务器并可访问会导致备案被驳回。

备案通过后按顺序做：

1. 阿里云控制台 → 云解析 DNS，给 `youzhiyes.com` 加两条 A 记录（主机记录 `@` 和 `www`），指向服务器公网 IP；
2. ECS **安全组**入方向放行 TCP 80、443 —— 服务器里 ufw 放行了还不够，安全组是外面另一道门，80 不通证书会申请失败；
3. 把本目录最新版重新传到服务器（CI 只同步 `dist/`、`api/`、`server.js`，不同步这里的脚本和 nginx 配置），然后执行：

```bash
sudo bash enable-site.sh
```

申请 Let's Encrypt 证书、启用 nginx 站点、验证自动续期。

## 日常维护

- **部署**：push 到 `main` 即可，无需手动操作
- **看日志**：`journalctl -u youzhi-api -f`
- **重启 API**：`sudo systemctl restart youzhi-api`
- **证书续期**：certbot 自动处理，可用 `sudo certbot renew --dry-run` 验证
- **系统更新**：建议每月 `sudo apt update && sudo apt upgrade`

## 更新 nginx 配置

CI 不同步 `nginx.conf`，改了它要手动应用（需要 root，只能在阿里云控制台 →
ECS → 远程连接 → Workbench 里做）。先用 deploy 账号把文件传上去：

```bash
scp -i ~/.ssh/youzhi_deploy deploy/nginx.conf deploy@<服务器IP>:/home/deploy/youzhi-deploy/nginx.conf
```

再在 Workbench 里：

```bash
sudo cp /etc/nginx/sites-available/youzhi.conf /etc/nginx/sites-available/youzhi.conf.bak
sudo cp /home/deploy/youzhi-deploy/nginx.conf /etc/nginx/sites-available/youzhi.conf
sudo nginx -t && sudo systemctl reload nginx
```

`nginx -t` 不通过时 reload 不会执行，线上仍是旧配置；用 `.bak` 还原即可。

**预渲染（2026-09）的配置依赖构建产物**：`try_files $uri $uri.html =404` 要求 dist
里已经有 `products.html` 这类预渲染文件。顺序必须是先合并部署、确认线上
`/products.html` 能访问，再换 nginx 配置；反过来所有子页面都会 404。
旧配置 + 新产物是安全的：子页面拿到首页的 HTML，JS 加载后按实际地址重新渲染。

换完后验证：

```bash
curl -sI https://www.youzhiyes.com/products | head -1          # 200
curl -s https://www.youzhiyes.com/products | grep -o '<title>[^<]*'   # 产品中心 - 友质科技
curl -sI https://www.youzhiyes.com/no-such-page | head -1      # 404
curl -sI https://www.youzhiyes.com/products/ | grep -i location     # 跳到 /products
```

## 结构

```
/opt/youzhi/
  dist/        构建产物，nginx 直接托管
  api/         业务逻辑，与 Vercel 共用同一份源码
  server.js    平台适配层（Vercel 特性 → 裸 Node）
/etc/youzhi/
  api.env      环境变量，不进 git
```

`server.js` 只做三件适配：解析 body、补 `res.status().json()`、路由分发。
业务逻辑仍在 `api/notify.js`，两个部署共用，避免行为漂移。
