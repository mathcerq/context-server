#!/usr/bin/env bash
set -e

echo "==> Changing to /opt/context-server..."
cd /opt/context-server

# Env vars for PM2-managed frontends (they run outside Docker, so use localhost)
export ORCH_INTERNAL_BASE_URL=http://localhost:4300
export REGISTRY_INTERNAL_BASE_URL=http://localhost:4200
export JOURNEY_INTERNAL_BASE_URL=http://localhost:4400
export RESOURCE_INTERNAL_BASE_URL=http://localhost:4500
export CONTEXT_INTERNAL_BASE_URL=http://localhost:4600
export BFF_INTERNAL_BASE_URL=http://localhost:5000
export WHISPER_INTERNAL_BASE_URL=http://localhost:4700
export UI_COMPONENTS_INTERNAL_BASE_URL=http://localhost:4800

# Load JWT_SECRET from .env if available
if [ -f .env ]; then
  export JWT_SECRET=$(grep '^JWT_SECRET=' .env | cut -d'=' -f2-)
fi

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
  mkdir -p .data/uploads
  rm -rf .next 2>/dev/null || sudo -n rm -rf .next 2>/dev/null || true
  npm install --production=false 2>/dev/null || true
  npm run build || echo "    [WARN] EngMultiAgentMCP build failed — manual rebuild needed"
  cd ..

  pm2 delete eng-multi-agent-mcp 2>/dev/null || true
  cd EngMultiAgentMCP
  pm2 start npm --name eng-multi-agent-mcp -- start -- -p 3100
  cd ..
fi

echo "==> Patching and building EOIW..."
if [ -d "/opt/EOIW" ] && [ -d "eoiw-patches/components" ]; then
  echo "    Copying patched files to EOIW..."
  cp eoiw-patches/components/app-context.tsx /opt/EOIW/components/app-context.tsx 2>/dev/null || sudo -n cp eoiw-patches/components/app-context.tsx /opt/EOIW/components/app-context.tsx 2>/dev/null || true
  cp eoiw-patches/components/sidebar.tsx /opt/EOIW/components/sidebar.tsx 2>/dev/null || sudo -n cp eoiw-patches/components/sidebar.tsx /opt/EOIW/components/sidebar.tsx 2>/dev/null || true
  cp eoiw-patches/components/topbar.tsx /opt/EOIW/components/topbar.tsx 2>/dev/null || sudo -n cp eoiw-patches/components/topbar.tsx /opt/EOIW/components/topbar.tsx 2>/dev/null || true
  if [ -d "eoiw-patches/app" ]; then
    cp -r eoiw-patches/app/ /opt/EOIW/app/ 2>/dev/null || sudo -n cp -r eoiw-patches/app/ /opt/EOIW/app/ 2>/dev/null || true
  fi
  cd /opt/EOIW
  rm -rf .next 2>/dev/null || sudo -n rm -rf .next 2>/dev/null || true
  npm run build || echo "    [WARN] EOIW build failed — manual rebuild needed"

  pm2 delete eoiw 2>/dev/null || true
  pm2 start npm --name eoiw -- start -- -p 3200
  cd /opt/context-server
elif [ -d "/opt/EOIW" ]; then
  cd /opt/EOIW
  rm -rf .next 2>/dev/null || sudo -n rm -rf .next 2>/dev/null || true
  npm run build || echo "    [WARN] EOIW build failed — manual rebuild needed"

  pm2 delete eoiw 2>/dev/null || true
  pm2 start npm --name eoiw -- start -- -p 3200
  cd /opt/context-server
fi

pm2 save

echo "==> Deploy complete."
