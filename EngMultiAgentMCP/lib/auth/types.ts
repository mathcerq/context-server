import type { AppRole } from '@/lib/types';
export type { AppRole };

export const APP_KEYS = [
  'governance-insight',
  'journey-designer-web',
  'journey-designer-api',
  'capability-registry',
  'orchestrator',
  'mcp-bff',
  'context-server'
] as const;

export type AppKey = (typeof APP_KEYS)[number];
export type AppPermission = 'READ' | 'WRITE' | 'ADMIN';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  password: string;
  role: AppRole;
  tenant: string;
  isActive: boolean;
  appProfiles: Record<AppKey, AppPermission[]>;
  createdAt: string;
  updatedAt: string;
}

export interface SessionRecord {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}
