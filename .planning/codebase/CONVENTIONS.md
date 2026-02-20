# Coding Conventions

**Analysis Date:** 2026-02-20

## Naming Patterns

**Files:**
- React/Next.js components: `PascalCase.tsx` (e.g., `topbar.tsx`, `app-shell.tsx`, `page-header.tsx`)
- API route handlers: `route.ts` in directory structure following Next.js app router (e.g., `app/api/auth/login/route.ts`)
- Page components: `page.tsx` in corresponding directories
- Utilities/libraries: `kebab-case.ts` (e.g., `use-query.ts`, `auth-store.ts`, `app-context.tsx`)
- Middleware: `middleware.ts` at root level

**Functions:**
- Async functions: use `async`/`await` pattern consistently
- Helper functions: camelCase (e.g., `parseJson`, `buildTargetUrl`, `maskByPolicy`)
- Handler functions: suffix with `Handler` (e.g., `publishVersionHandler`)
- React hooks: prefix with `use` (e.g., `useQuery`, `useRouter`, `useAppContext`)
- Export named functions and re-exports: `export { hookName }` for forwarding

**Variables:**
- Constants: SCREAMING_SNAKE_CASE for module-level constants (e.g., `SESSION_COOKIE`, `DAY_MS`, `API_PROXY`)
- Query/state objects: camelCase with descriptive suffixes (e.g., `plansQ`, `capsQ`, `execQ` for React Query results)
- DOM elements and refs: camelCase (e.g., `contentType`, `responseHeaders`)
- Type instances: camelCase matching their types

**Types:**
- Interface definitions: PascalCase with `Record` prefix for maps (e.g., `StoreShape`, `UserRecord`, `SessionRecord`)
- Type aliases: PascalCase (e.g., `AppRole`, `Status`, `PlanItem`)
- Union types: PascalCase (e.g., `AppPermission`)

## Code Style

**Formatting:**
- No explicit formatter configured (no .prettierrc, no eslint config found at root)
- Observed style: 2-space indentation (Next.js default)
- Line length: No strict limit observed, varies by project (50-120 chars typical)
- Semicolons: Required at statement end
- String quotes: Single quotes preferred in JS/TS, double quotes in JSX attributes

**Linting:**
- Next.js built-in `next lint` command available (see `GovernanceInsight/package.json`)
- No strict ESLint config detected across projects
- Code appears to follow loose JavaScript conventions rather than strict rules

**Import/Export Style:**
- ES6 modules throughout (`.ts`, `.tsx` files)
- CommonJS in legacy `.js` files with `import`/`export` syntax
- Re-export pattern: `export { hookName }` for simple forwarding (see `use-query.ts`)
- Mixed import paths: relative (`./db.js`) and alias paths (`@/lib/api`)

## Import Organization

**Order:**
1. React/Next.js core imports
2. Framework-specific imports (next/router, next/navigation)
3. Third-party library imports (@tanstack/react-query, recharts, zod)
4. Local utility/library imports (prefix with `@/` or relative `../`)
5. Type imports (inline with regular imports, not separate)

**Examples from codebase:**

TypeScript/React file (`GovernanceInsight/app/dashboard/page.tsx`):
```typescript
import { useMemo } from 'react';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilityExecutions, fetchCapabilities } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { Bar, BarChart, CartesianGrid } from 'recharts';
```

Next.js API route (`GovernanceInsight/app/api/proxy/[service]/[...path]/route.ts`):
```typescript
import { NextRequest, NextResponse } from 'next/server';
```

**Path Aliases:**
- `@/*` maps to project root (configured in `tsconfig.json`)
- Used consistently across TypeScript projects for cleaner imports

## Error Handling

**Patterns:**
- Try-catch with typed error handling: `catch (error: any)` for flexibility
- Status codes returned in HTTP responses (400, 401, 403, 404, 500, 502)
- Error messages in JSON responses: `{ message: string, error?: string }`
- Fallback parsing: JSON parsing wrapped with try-catch, returns `{ raw: text }` on failure
- Database transactions with rollback: explicit `BEGIN`/`COMMIT`/`ROLLBACK` for multi-step operations

**Examples from codebase:**

API error response (`GovernanceInsight/app/api/auth/login/route.ts`):
```typescript
try {
  const body = await request.json();
  const email = String(body.email || '').trim();
  if (!email || !password) {
    return NextResponse.json({ message: 'email and password are required' }, { status: 400 });
  }
  // ...
} catch (error: any) {
  return NextResponse.json({ message: 'Login failed', error: error.message }, { status: 500 });
}
```

JSON parsing with fallback (`GovernanceInsight/lib/api.ts`):
```typescript
async function parseJson(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}
```

Database transaction (`CapabilityRegistry/src/routes/index.js`):
```javascript
const client = await pool.connect();
try {
  await client.query('BEGIN');
  // multiple operations
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```

## Logging

**Framework:** `console` (no dedicated logging library detected)

**Patterns:**
- Error logging: `console.error('context message:', error)`
- Info logging: minimal, mainly for startup messages
- Health checks: respond with JSON status object `{ status: 'ok' | 'error', service: string }`
- No request/response logging middleware found

**Example from codebase (`CapabilityRegistry/src/server.js`):**
```javascript
app.use((error, _req, res, _next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({ message: 'Internal error', error: error.message });
});
```

## Comments

**When to Comment:**
- Functional requirements with business logic
- Complex permission checks or policy application
- Non-obvious calculations or transformations
- Migration steps and database schema changes
- No JSDoc/TSDoc patterns observed

**Observed patterns:**
- Comments are sparse throughout codebase
- Inline comments minimal (one observed: masking logic in `maskByPolicy`)
- Self-documenting code through clear function/variable names preferred

## Function Design

**Size Guidelines:**
- Route handlers: 30-150 lines typical (permission check + query + response)
- Helper functions: 5-20 lines (parsing, extraction, transformation)
- React components: 30-100 lines for page components
- Utility functions: under 30 lines

**Parameters:**
- HTTP handlers: `(req, res)` pattern in Express, `(request, params)` in Next.js
- React components: destructured props with TypeScript interfaces
- Async functions: standardized with `await` inside try-catch blocks
- Optional parameters: denoted with `??` nullish coalescing or `||` fallback

**Return Values:**
- HTTP responses: always return `res.status(...).json(...)` or `NextResponse.json(...)`
- Promises: always awaited or returned
- Null safety: explicit `|| []`, `|| {}` defaults for missing data
- No implicit returns except in arrow functions

**Example function design (`CapabilityRegistry/src/helpers.js`):**
```javascript
export function parsePagination(query) {
  const page = Math.max(1, Number(query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize || 20)));
  const offset = (page - 1) * pageSize;
  return { page, pageSize, offset };
}
```

## Module Design

**Exports:**
- Named exports preferred: `export function name() {}`, `export const value = {}`
- Default exports for components: `export default function PageComponent() {}`
- Type exports: `export type TypeName = ...`
- Re-exports for convenience: `export { useQuery }` from libraries

**Barrel Files:**
- Not heavily used; imports usually point directly to source files
- Path aliases (`@/lib/api`, `@/hooks`) used instead of index files

**Examples:**
- API module (`GovernanceInsight/lib/api.ts`): all named exports for specific fetch operations
- Auth store (`GovernanceInsight/lib/auth/store.ts`): all named exports for auth operations
- Components: default export of component, imported with path

## Input Validation

**Patterns:**
- String conversion and trimming: `String(body.email || '').trim()`
- Type coercion: `Number(query.page || 1)` with bounds checking
- Existence checks: `!email || !password` pattern
- Explicit null checks: `if (!result.rowCount)` for database results
- Optional chaining: `?.` for safe property access
- Zod schema validation in form components (imported in `GovernanceInsight/package.json`)

**Example from codebase (`GovernanceInsight/app/api/auth/login/route.ts`):**
```typescript
const email = String(body.email || '').trim();
const password = String(body.password || '');
if (!email || !password) {
  return NextResponse.json({ message: 'email and password are required' }, { status: 400 });
}
```

---

*Convention analysis: 2026-02-20*
