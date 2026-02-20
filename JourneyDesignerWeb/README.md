# Journey Designer Web

Frontend MVP da Solution 4.

- Stack: Next.js App Router + Tailwind + React Flow
- Port: `3000`
- Backend alvo: `journey-designer` (`http://localhost:4400/api`)

## Rotas

- `/journeys`
- `/journeys/[journeyId]`
- `/journeys/[journeyId]/versions/[versionId]/designer`
- `/journeys/[journeyId]/versions/[versionId]/simulate`
- `/audit`

## Rodar no stack

```bash
make up
make health
make test-web
```
