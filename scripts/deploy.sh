#!/usr/bin/env bash
set -e

echo "==> Changing to /opt/context-server..."
cd /opt/context-server

echo "==> Pulling latest code..."
git pull

echo "==> Building all service images..."
docker compose build

echo "==> Starting/restarting containers..."
docker compose up -d --remove-orphans

echo "==> Pruning dangling images..."
docker image prune -f

echo "==> Deploy complete."
