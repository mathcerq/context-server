#!/usr/bin/env bash
set -e

echo "==> Changing to /opt/context-server..."
cd /opt/context-server

echo "==> Stopping PM2 apps to free ports..."
pm2 stop eoiw 2>/dev/null || true
pm2 stop eng-multi-agent-mcp 2>/dev/null || true

echo "==> Stopping old containers..."
docker compose down --remove-orphans 2>/dev/null || true

echo "==> Building all service images..."
docker compose build

echo "==> Starting containers..."
docker compose up -d --remove-orphans

echo "==> Pruning dangling images..."
docker image prune -f

echo "==> Building EngMultiAgentMCP (Governance Console)..."
if [ -d "EngMultiAgentMCP" ]; then
  cd EngMultiAgentMCP
  npm install --production=false 2>/dev/null || true
  npm run build
  cd ..
  pm2 restart eng-multi-agent-mcp 2>/dev/null || true
fi

echo "==> Patching and building EOIW..."
if [ -d "/opt/EOIW" ] && [ -d "eoiw-patches/components" ]; then
  echo "    Copying patched files to EOIW..."
  cp eoiw-patches/components/app-context.tsx /opt/EOIW/components/app-context.tsx
  cp eoiw-patches/components/sidebar.tsx /opt/EOIW/components/sidebar.tsx
  cd /opt/EOIW
  npm run build
  pm2 restart eoiw 2>/dev/null || true
  cd /opt/context-server
elif [ -d "/opt/EOIW" ]; then
  cd /opt/EOIW
  npm run build
  pm2 restart eoiw 2>/dev/null || true
  cd /opt/context-server
fi

echo "==> Deploy complete."
