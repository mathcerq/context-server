'use client';

import { useAppContext } from '@/components/app-context';
import type { AppRole } from '@/lib/types';

export function RoleGuard({ allowedRoles, children }: { allowedRoles: AppRole[]; children: React.ReactNode }) {
  const { role } = useAppContext();

  if (!allowedRoles.includes(role)) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
        Access denied for role <strong>{role}</strong>. Allowed: {allowedRoles.join(', ')}.
      </div>
    );
  }

  return <>{children}</>;
}
