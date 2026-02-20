# Testing Patterns

**Analysis Date:** 2026-02-20

## Test Framework

**Runner:**
- No test framework detected in codebase
- No Jest, Vitest, Mocha, or other test runner configuration found
- No `.test.ts`, `.spec.ts`, or test files present in repository

**Assertion Library:**
- Not applicable - no test infrastructure present

**Run Commands:**
- No test commands configured in any `package.json`
- Only commands found: `dev`, `build`, `start`, `lint` (Next.js projects)
- Manual smoke testing via bash scripts in `/scripts` directory (see `Makefile`)

**Available Smoke Tests:**
```bash
make test-mcp                    # scripts/smoke.sh
make test-registry               # scripts/capability-registry-smoke.sh
make test-resource-registry      # scripts/resource-registry-smoke.sh
make test-resource-ui            # scripts/resource-registry-ui-smoke.sh
make test-orchestrator           # scripts/orchestrator-smoke.sh
make test-journey                # scripts/journey-designer-smoke.sh
make test-web                    # scripts/journey-web-smoke.sh
make test-governance             # scripts/governance-insight-smoke.sh
```

## Test File Organization

**Status:** Not implemented

**Expected Location (if implemented):**
- Co-located pattern would align with Next.js conventions
- API routes: `app/api/[endpoint]/__tests__/route.test.ts`
- Components: `components/__tests__/[component].test.tsx`
- Utilities: `lib/__tests__/[utility].test.ts`
- Backend services: `src/__tests__/[service].test.js`

**Naming Convention (if implemented):**
- Suffix: `.test.ts`, `.test.tsx`, or `.spec.ts`
- Mirror source structure exactly

## Test Structure

**Suite Organization:**
- Not applicable - no test framework configured

**Expected Pattern (if Vitest/Jest were adopted):**
```typescript
describe('Module Name', () => {
  describe('function name', () => {
    test('should do X when Y', () => {
      // test body
    });
  });
});
```

**Patterns (if tests existed):**
- Setup: would follow Jest conventions with `beforeEach`/`beforeAll`
- Teardown: would use `afterEach`/`afterAll`
- Assertions: would depend on chosen framework (Vitest uses Chai-like, Jest has built-in)

## Mocking

**Framework:** Not configured

**What Would Need Mocking:**
- Database queries: Mock `pg` connection pool or use test database
- External HTTP calls: Mock `fetch` or use MSW (Mock Service Worker)
- Next.js router: Mock `next/router` and `next/navigation` for client components
- React Query: Mock fetch responses that React Query depends on
- Express middleware: Mock `req`, `res` objects

**Current Test Approach (Smoke Tests):**
- Integration-style: HTTP requests to running services
- Health checks via curl to endpoints like `/health`
- No mocking - relies on running service infrastructure

**Where Mocking is Currently Used:**
- Simulated responses in mock services:
  - `ops-mock/src/server.js` - returns simulated data
  - `CapabilityRegistry` simulates HTTP execution and AI job responses
  - Journey service simulation endpoint: `/api/journey/simulate`

**Testable Seams (without mocking infrastructure):**
- `GovernanceInsight/lib/api.ts` - fetch functions, can inject mock fetch
- `CapabilityRegistry/src/helpers.js` - pure functions like `parsePagination`, `maskByPolicy`
- `GovernanceInsight/lib/auth/store.ts` - in-memory store functions, can be called directly

## Fixtures and Factories

**Test Data:**
- No fixture/factory pattern implemented
- Bootstrap data in auth store: `GovernanceInsight/lib/auth/store.ts`

**Default Data (from codebase):**

Admin user fixture in auth store:
```typescript
const admin: UserRecord = {
  id: randomUUID(),
  name: 'Buddy Admin',
  email: 'admin@buddy.local',
  password: 'admin123',
  role: 'admin',
  tenant: 'default',
  appProfiles: defaultProfiles('admin'),
  createdAt: now,
  updatedAt: now
};
```

**Location (if fixtures were implemented):**
- `[project]/__tests__/fixtures/` for data factories
- `[project]/__tests__/mocks/` for service mocks

## Coverage

**Requirements:** None enforced

**View Coverage:**
- No coverage tooling configured
- Would require: `jest --coverage` or `vitest --coverage`

**Estimated Coverage:** Unknown due to lack of test infrastructure

**Critical Untested Areas (by observation):**
- Error handling in HTTP proxy (`GovernanceInsight/app/api/proxy/[service]/[...path]/route.ts`)
- Permission checking in all API handlers (`CapabilityRegistry/src/routes/index.js`)
- Database transaction rollback scenarios
- React component rendering with various query states
- Authentication flow integration

## Test Types

**Unit Tests:**
- **Not currently implemented**
- Candidates for unit testing:
  - `maskByPolicy()` function: pure logic for field masking
  - `parsePagination()` function: input validation and calculation
  - `headerActor()`, `headerRole()` functions: header extraction
  - `buildTargetUrl()` function: URL construction logic

**Integration Tests:**
- **Currently only smoke tests (see `/scripts`):**
  - HTTP health checks on running services
  - Basic curl requests to endpoints
  - Example: `curl http://localhost:4200/health`

**E2E Tests:**
- Not implemented
- Would benefit from E2E testing:
  - Full user login flow in GovernanceInsight
  - Capability creation, versioning, and publishing workflow
  - Plan execution and status tracking

## Common Test Patterns (if implemented)

**Async Testing:**
```typescript
// Proposed pattern based on codebase async usage
test('should fetch plans successfully', async () => {
  const result = await fetchPlans();
  expect(result).toHaveProperty('items');
  expect(Array.isArray(result.items)).toBe(true);
});
```

**Error Testing:**
```typescript
// Proposed pattern based on error handling observed
test('should throw on invalid JSON response', async () => {
  // Would need to mock fetch to return invalid JSON
  await expect(request(invalidUrl)).rejects.toThrow();
});

test('should return 404 for missing resource', async () => {
  // API route should return 404 status
  expect(res.status).toHaveBeenCalledWith(404);
});
```

**React Query Testing:**
```typescript
// Proposed pattern for useQuery hooks
test('should load plans and show success state', () => {
  const { result } = renderHook(() => useQuery({
    queryKey: ['plansList'],
    queryFn: fetchPlans
  }));

  // Wait for loading, then check data
  expect(result.current.data).toBeDefined();
});
```

**Permission Testing Pattern:**
```typescript
// Proposed pattern for permission checks
test('should deny access without required permission', async () => {
  const hasAccess = await requirePermission(req, res, 'capability:write');
  expect(hasAccess).toBe(false);
  expect(res.status).toHaveBeenCalledWith(403);
});
```

## Recommendations for Testing Infrastructure

**Phase 1 - Setup (Quick Wins):**
1. Add Vitest to Next.js projects: `GovernanceInsight`, `JourneyDesignerWeb`, `OrchestratorWeb`, `BuddyAgentWeb`
2. Add Jest to Node.js backends: `CapabilityRegistry`, `JourneyDesigner`, `Orchestrator`, `ResourceRegistry`
3. Configure test scripts in respective `package.json` files
4. Start with utility function tests (pure functions first)

**Phase 2 - Unit Tests:**
- Test all helper functions in `src/helpers.js` (masking, pagination, headers)
- Test auth store operations in `GovernanceInsight/lib/auth/store.ts`
- Test API utility functions in `GovernanceInsight/lib/api.ts`
- Test input validation logic

**Phase 3 - Integration Tests:**
- Mock database for CapabilityRegistry routes
- Test full request/response cycles for API endpoints
- Test React Query integration with mocked fetch
- Test permission enforcement across endpoints

**Phase 4 - E2E Tests:**
- Use Playwright or Cypress for browser testing
- Test user journeys (login → create capability → publish → execute)
- Test data flow through multiple services

---

*Testing analysis: 2026-02-20*
