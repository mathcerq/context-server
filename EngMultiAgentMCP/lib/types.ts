export type AppRole = 'operator' | 'ops_lead' | 'tech_lead' | 'admin' | 'auditor';

export type Status = 'SUCCESS' | 'FAILED' | 'RUNNING' | 'PENDING' | 'RETRYING' | 'CANCELLED';

export interface PlanItem {
  plan_id: string;
  intent: string;
  status: string;
  requested_by?: string;
  requested_role?: string;
  correlation_id?: string;
  created_at?: string;
  started_at?: string;
  completed_at?: string;
}

export interface CapabilityItem {
  capability_key: string;
  display_name: string;
  owner_team: string;
  status: string;
  updated_at?: string;
}
