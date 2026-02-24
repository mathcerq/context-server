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
  role: AppRole;
  studio_role: string | null;
  eoiw_role: string | null;
  tenant: string;
  is_active: boolean;
  appProfiles: Record<AppKey, AppPermission[]>;
  app_profiles: Record<string, string[]>;
  created_at: string;
  updated_at: string;
}
