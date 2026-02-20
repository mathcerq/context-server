.PHONY: up down restart ps logs health test-mcp test-registry test-resource-registry test-resource-ui test-orchestrator test-journey test-web test-governance test-orchestrator-web test-agent-web clean

up:
	docker compose up --build -d

down:
	docker compose down

restart: down up

ps:
	docker compose ps

logs:
	docker compose logs -f --tail=120

health:
	@curl -fsS http://localhost:3100 >/dev/null && echo "governance-insight: ok"
	@curl -fsS http://localhost:3000 >/dev/null && echo "journey-designer-web: ok"
	@curl -fsS http://localhost:3300 >/dev/null && echo "buddy-agent-web: ok"
	@curl -fsS http://localhost:3200 >/dev/null && echo "orchestrator-web: ok"
	@curl -fsS http://localhost:4400/health && echo
	@curl -fsS http://localhost:4300/health && echo
	@curl -fsS http://localhost:4200/health && echo
	@curl -fsS http://localhost:4500/health && echo
	@curl -fsS http://localhost:4100/health && echo
	@curl -fsS http://localhost:4000/health && echo
	@curl -fsS http://localhost:5000/health && echo

test-mcp:
	bash scripts/smoke.sh

test-registry:
	bash scripts/capability-registry-smoke.sh

test-resource-registry:
	bash scripts/resource-registry-smoke.sh

test-resource-ui:
	bash scripts/resource-registry-ui-smoke.sh

test-orchestrator:
	bash scripts/orchestrator-smoke.sh

test-journey:
	bash scripts/journey-designer-smoke.sh

test-web:
	bash scripts/journey-web-smoke.sh

test-governance:
	bash scripts/governance-insight-smoke.sh

test-orchestrator-web:
	bash scripts/orchestrator-web-smoke.sh

test-agent-web:
	bash scripts/agent-web-smoke.sh

clean:
	docker compose down -v --remove-orphans
