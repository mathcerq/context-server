#!/usr/bin/env bash
set -e

echo "==> Changing to /opt/context-server..."
cd /opt/context-server

echo "==> Stopping old backend containers..."
docker compose down --remove-orphans 2>/dev/null || true

echo "==> Building backend service images..."
docker compose build db ops-mock whisper resource-registry capability-registry \
  ui-component-registry backend orchestrator journey-designer bff

echo "==> Starting backend containers (frontend managed by PM2)..."
docker compose up -d --no-deps \
  db ops-mock whisper resource-registry capability-registry \
  ui-component-registry backend orchestrator journey-designer bff

echo "==> Pruning dangling images..."
docker image prune -f

echo "==> Building EngMultiAgentMCP (Governance Console)..."
if [ -d "EngMultiAgentMCP" ]; then
  cd EngMultiAgentMCP
  rm -rf .next 2>/dev/null || sudo -n rm -rf .next 2>/dev/null || true
  npm install --production=false 2>/dev/null || true
  npm run build || echo "    [WARN] EngMultiAgentMCP build failed — manual rebuild needed"
  cd ..
  sudo -n pm2 restart eng-multi-agent-mcp 2>/dev/null || pm2 restart eng-multi-agent-mcp 2>/dev/null || echo "    [WARN] Could not restart PM2 eng-multi-agent-mcp — manual restart needed"
fi

echo "==> Patching and building EOIW..."
if [ -d "/opt/EOIW" ] && [ -d "eoiw-patches/components" ]; then
  echo "    Copying patched files to EOIW..."
  cp eoiw-patches/components/app-context.tsx /opt/EOIW/components/app-context.tsx 2>/dev/null || sudo -n cp eoiw-patches/components/app-context.tsx /opt/EOIW/components/app-context.tsx 2>/dev/null || true
  cp eoiw-patches/components/sidebar.tsx /opt/EOIW/components/sidebar.tsx 2>/dev/null || sudo -n cp eoiw-patches/components/sidebar.tsx /opt/EOIW/components/sidebar.tsx 2>/dev/null || true
  cd /opt/EOIW
  rm -rf .next 2>/dev/null || sudo -n rm -rf .next 2>/dev/null || true
  npm run build || echo "    [WARN] EOIW build failed — manual rebuild needed"
  sudo -n pm2 restart eoiw 2>/dev/null || pm2 restart eoiw 2>/dev/null || echo "    [WARN] Could not restart PM2 eoiw — manual restart needed"
  cd /opt/context-server
elif [ -d "/opt/EOIW" ]; then
  cd /opt/EOIW
  rm -rf .next 2>/dev/null || sudo -n rm -rf .next 2>/dev/null || true
  npm run build || echo "    [WARN] EOIW build failed — manual rebuild needed"
  sudo -n pm2 restart eoiw 2>/dev/null || pm2 restart eoiw 2>/dev/null || echo "    [WARN] Could not restart PM2 eoiw — manual restart needed"
  cd /opt/context-server
fi

echo "==> Deploy complete."
