import { randomUUID } from 'crypto';
import type { AppPermission, AppRole, AppKey, SessionRecord, UserRecord } from '@/lib/auth/types';
import { APP_KEYS } from '@/lib/auth/types';

interface StoreShape {
  users: UserRecord[];
  sessions: SessionRecord[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function defaultProfiles(role: AppRole): Record<AppKey, AppPermission[]> {
  const base: Record<AppKey, AppPermission[]> = Object.fromEntries(APP_KEYS.map((k) => [k, ['READ']])) as Record<AppKey, AppPermission[]>;

  if (role === 'admin') {
    APP_KEYS.forEach((k) => {
      base[k] = ['READ', 'WRITE', 'ADMIN'];
    });
  }
  if (role === 'tech_lead') {
    base['governance-insight'] = ['READ', 'WRITE'];
    base['journey-designer-web'] = ['READ', 'WRITE'];
    base['journey-designer-api'] = ['READ', 'WRITE'];
    base['capability-registry'] = ['READ', 'WRITE'];
    base['orchestrator'] = ['READ'];
  }

  return base;
}

function bootstrap(): StoreShape {
  const now = new Date().toISOString();
  const admin: UserRecord = {
    id: randomUUID(),
    name: 'Platform Admin',
    email: 'admin@buddy.local',
    password: 'admin123',
    role: 'admin',
    tenant: 'default',
    isActive: true,
    appProfiles: defaultProfiles('admin'),
    createdAt: now,
    updatedAt: now
  };

  return { users: [admin], sessions: [] };
}

const globalStore = globalThis as unknown as { __GI_AUTH_STORE__?: StoreShape };
if (!globalStore.__GI_AUTH_STORE__) {
  globalStore.__GI_AUTH_STORE__ = bootstrap();
}

const store = globalStore.__GI_AUTH_STORE__;

export function listUsers() {
  return store.users.map((user) => ({ ...user, password: '***' }));
}

export function findUserByEmail(email: string) {
  return store.users.find((u) => u.email.toLowerCase() === email.toLowerCase()) || null;
}

export function findUserById(id: string) {
  return store.users.find((u) => u.id === id) || null;
}

export function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: AppRole;
  tenant: string;
  appProfiles?: Partial<Record<AppKey, AppPermission[]>>;
}) {
  if (findUserByEmail(input.email)) {
    throw new Error('Email already exists');
  }

  const now = new Date().toISOString();
  const profile = defaultProfiles(input.role);
  if (input.appProfiles) {
    for (const key of Object.keys(input.appProfiles) as AppKey[]) {
      profile[key] = input.appProfiles[key] || [];
    }
  }

  const user: UserRecord = {
    id: randomUUID(),
    name: input.name,
    email: input.email,
    password: input.password,
    role: input.role,
    tenant: input.tenant,
    isActive: true,
    appProfiles: profile,
    createdAt: now,
    updatedAt: now
  };

  store.users.push(user);
  return { ...user, password: '***' };
}

export function updateUser(userId: string, patch: Partial<Omit<UserRecord, 'id' | 'createdAt'>>) {
  const user = findUserById(userId);
  if (!user) return null;

  if (patch.name !== undefined) user.name = patch.name;
  if (patch.role !== undefined) user.role = patch.role;
  if (patch.tenant !== undefined) user.tenant = patch.tenant;
  if (patch.password !== undefined) user.password = patch.password;
  if (patch.isActive !== undefined) user.isActive = patch.isActive;
  if (patch.appProfiles !== undefined) user.appProfiles = patch.appProfiles;
  user.updatedAt = new Date().toISOString();

  return { ...user, password: '***' };
}

export function deleteUser(userId: string) {
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx < 0) return false;
  store.users.splice(idx, 1);
  // Also remove any sessions for this user
  store.sessions = store.sessions.filter((s) => s.userId !== userId);
  return true;
}

export function createSession(userId: string) {
  const token = randomUUID();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + DAY_MS);
  const session: SessionRecord = {
    token,
    userId,
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString()
  };
  store.sessions.push(session);
  return session;
}

export function findSession(token: string) {
  const session = store.sessions.find((s) => s.token === token);
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    deleteSession(token);
    return null;
  }
  return session;
}

export function deleteSession(token: string) {
  const idx = store.sessions.findIndex((s) => s.token === token);
  if (idx >= 0) store.sessions.splice(idx, 1);
}

export function sanitizeUser(user: UserRecord | null) {
  if (!user) return null;
  return { ...user, password: undefined };
}
