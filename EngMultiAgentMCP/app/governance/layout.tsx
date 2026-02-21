import { RoleGuard } from '@/components/role-guard';

export default function GovernanceLayout({ children }: { children: React.ReactNode }) {
  return <RoleGuard allowedRoles={['admin', 'auditor', 'tech_lead']}>{children}</RoleGuard>;
}
