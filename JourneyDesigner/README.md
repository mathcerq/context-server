# Journey Designer (Solution 4)

Definition Engine para desenho e governanca de jornadas.

- Service: `journey-designer`
- Port: `4400`
- Base path: `/api`

## Endpoints

- `POST /api/journeys`
- `GET /api/journeys`
- `GET /api/journeys/:journeyId`
- `POST /api/journeys/:journeyId/versions`
- `GET /api/journeys/:journeyId/versions`
- `GET /api/journeys/:journeyId/versions/:versionId`
- `PUT /api/journeys/:journeyId/versions/:versionId`
- `POST /api/journeys/:journeyId/versions/:versionId/validate`
- `POST /api/journeys/:journeyId/versions/:versionId/publish`
- `POST /api/journey/resolve`
- `POST /api/journey/simulate`
- `GET /api/capabilities/catalog`

## Exemplo rapido

```bash
curl -X POST http://localhost:4400/api/journeys \
  -H "Content-Type: application/json" \
  -H "x-role: admin" \
  -H "x-actor-id: tech-lead" \
  -d '{
    "name":"Billing Journey",
    "domain":"Billing",
    "productKey":"InternetFibra",
    "description":"Fluxo de inadimplencia",
    "ownerTeam":"callcenter-billing"
  }'
```

## Smoke test

```bash
make test-journey
```
