#!/usr/bin/env bash
# 阿里云 ECS 一次性初始化脚本（Ubuntu 22.04）
#
# 用法：以 root 身份在服务器上执行
#   sudo bash setup.sh
#
# 做完这些事：装 nginx/node/certbot、建运行用户和目录、装 systemd 服务。
# 不含证书申请和站点启用 —— 那两步要等备案通过、域名解析过来之后再做。

set -euo pipefail

APP_DIR=/opt/youzhi
ENV_DIR=/etc/youzhi
RUN_USER=youzhi

echo "==> 更新软件包索引"
apt-get update -qq

echo "==> 安装 nginx / certbot / 基础工具"
apt-get install -y -qq nginx certbot python3-certbot-nginx rsync ufw

echo "==> 安装 Node.js 24 LTS"
# 与 systemd 使用同一个二进制，避免把用户 PATH 里的 Node 当作服务运行环境。
node_major=""
if [[ -x /usr/bin/node ]]; then
  node_major=$(/usr/bin/node -p 'process.versions.node.split(".")[0]')
fi
if [[ "$node_major" != 24 ]]; then
  if [[ -n "$node_major" && "$node_major" -gt 24 ]]; then
    echo "已有更高版本的系统 Node.js ($node_major)，请先确认官网的目标运行版本。" >&2
    exit 1
  fi
  nodesource_setup=$(mktemp)
  trap 'rm -f "$nodesource_setup"' EXIT
  curl -fsSL https://deb.nodesource.com/setup_24.x -o "$nodesource_setup"
  bash "$nodesource_setup"
  node_candidate=$(LC_ALL=C apt-cache policy nodejs | awk '/Candidate:/ {print $2}')
  if [[ "$node_candidate" != 24.* ]]; then
    echo "Node.js 24 软件源尚未就绪，当前候选版本为 ${node_candidate}。" >&2
    exit 1
  fi
  apt-get install --no-remove -y -qq "nodejs=$node_candidate"
fi
/usr/bin/node --version

echo "==> 创建运行用户与目录"
id -u "$RUN_USER" >/dev/null 2>&1 || useradd --system --shell /usr/sbin/nologin --home "$APP_DIR" "$RUN_USER"
mkdir -p "$APP_DIR/dist" "$ENV_DIR" /var/www/certbot
chown -R "$RUN_USER:$RUN_USER" "$APP_DIR"
chmod 750 "$ENV_DIR"

echo "==> 准备环境变量文件"
if [ ! -f "$ENV_DIR/api.env" ]; then
  cat > "$ENV_DIR/api.env" <<'ENVEOF'
# 企业微信机器人 Webhook，从 Vercel 环境变量里复制同一个值
WECOM_WEBHOOK_URL=
# 可选：额外放行的来源，逗号分隔
ALLOWED_ORIGINS=
ENVEOF
  chmod 640 "$ENV_DIR/api.env"
  echo "    已创建 $ENV_DIR/api.env —— 记得填入 WECOM_WEBHOOK_URL"
else
  echo "    $ENV_DIR/api.env 已存在，跳过"
fi

echo "==> 安装 systemd 服务"
cp youzhi-api.service /etc/systemd/system/youzhi-api.service
systemctl daemon-reload
systemctl enable youzhi-api

echo "==> 配置防火墙"
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
ufw status

echo
echo "✅ 初始化完成。接下来："
echo "   1. 编辑 $ENV_DIR/api.env 填入 WECOM_WEBHOOK_URL"
echo "   2. 等备案通过、域名解析到本机后，再执行 enable-site.sh 申请证书并启用站点"
