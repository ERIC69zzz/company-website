# 阿里云 ECS 部署

| 域名 | 托管 | 用途 |
|---|---|---|
| `www.youzhiyes.com` | 阿里云 ECS | 对外主站 |
| `www.bjyzyes.com` | Vercel | 按需启用的备用站 |

每次主站发布都会把同一份网页、图片、前端脚本和咨询接口打成备用包。GitHub 在「部署到阿里云 ECS」运行页保留备用包 14 天。发布成功后，该页摘要列出主站正式版本的完整提交号。网页的 canonical、社交分享地址和站点地图统一指向主域名。

## 启用 Vercel 备用站

1. 在 [GitHub 部署历史](https://github.com/ERIC69zzz/company-website/deployments) 选择 `aliyun-ecs-production`，找到最近一次成功上线的提交。对应的[主站发布运行](https://github.com/ERIC69zzz/company-website/actions/workflows/deploy-ecs.yml?query=branch%3Amain)有完整的 40 位提交号和备用包。如果故障由最新代码引起，可选择上一个验证通过的版本。
2. 先确认 Vercel 团队已开通支持商业用途的套餐，在 [Vercel 部署记录](https://vercel.com/eric-s-projects2/company-website/deployments) 检查 **Current Production**。如果当前生产版本已是第 1 步的提交且状态为 **Ready**，在项目设置中点击 **Resume Project**（部分界面显示 **Resume Service**），然后直接执行第 6 步。
3. **需要换版本时，先封住公网入口，再恢复项目。** 项目暂停期间，Git 推送触发的新生产构建会被 Vercel 拦下。先到原项目 `company-website` 的 **Firewall** 添加一条名为 `standby-maintenance` 的临时规则。条件选 **Request Path → Starts with → `/`**，动作选 **Deny**，置于其他自定义规则之前并发布。核对该规则显示为启用；如果无法确认，保持项目暂停。若 **Ignored Build Step** 曾被手动设为跳过构建，将其恢复为 **Automatic**。现在点击 **Resume Project**，并用未登录的浏览器访问备用域名的首页和商品页，确认请求均被防火墙拦截。既有咨询限流规则保留。
4. **在已恢复、仍拦截公网的项目中准备目标版本。** 在 **Deployments → Create Deployment** 填入第 1 步的完整提交号，归属分支选 `main`，使用 **Production** 配置。待状态为 **Ready**，核对提交号。若尚未成为当前生产版本，点击 **Promote**。备用包过期后也可按此方式从 Git 重新构建。

   如需直接使用阿里云已经发布的网页文件，可在这一步改用备用包。从同一次 GitHub 运行下载 ZIP，核对其中 `vercel-standby.tar.gz` 的 SHA-256 与运行页面摘要一致，再把它解到空文件夹（macOS 可用 `shasum -a 256 vercel-standby.tar.gz`）。包内 `standby-commit.txt` 应与目标提交号相同。在解包目录使用已登录的 Vercel CLI，先准备生产版本，取得部署地址后再提升该版本。

   ```bash
   vercel link --scope eric-s-projects2 --project company-website --yes
   vercel deploy --scope eric-s-projects2 --prod --skip-domain --meta "standbyCommit=$(cat standby-commit.txt)"
   vercel promote '替换为上一步返回的部署地址' --scope eric-s-projects2
   ```

   备用包的 `standbyCommit` 是部署附加信息，控制台可能不会将其显示为 Git 提交号。用校验过的提交文件及 CLI 返回的部署地址识别该版本。若构建或提升失败，保留临时拦截并重新暂停项目。
5. 在控制台确认 **Current Production** 已指向第 4 步选定的 **Ready** 部署，且已分配备用域名。仅移除本次添加的 `standby-maintenance` 规则并发布防火墙变更。
6. 用备用域名打开首页、商品页和咨询页。对 `/api/notify` 发 GET 请求，预期 HTTP 405。企业微信使用原项目的生产环境变量 `WECOM_WEBHOOK_URL`。要确认实际送达，可提交一条标记为测试的咨询并核对收件群。访客可直接使用备用域名。主域名的流量切换需要单独配置。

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
