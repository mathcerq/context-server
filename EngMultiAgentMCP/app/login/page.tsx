'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import Image from 'next/image';
import { useAppContext } from '@/components/app-context';

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(4)
});

type LoginForm = z.infer<typeof schema>;

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser, branding } = useAppContext();
  const form = useForm<LoginForm>({ resolver: zodResolver(schema), defaultValues: { email: 'admin@buddy.local', password: 'admin123' } });

  const onSubmit = form.handleSubmit(async (values) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values)
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      form.setError('root', { message: body.message || 'Login failed' });
      return;
    }

    await refreshUser();
    router.push('/governance/dashboard');
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface bg-[radial-gradient(ellipse_at_top_right,rgba(99,102,241,0.15)_0%,transparent_50%),radial-gradient(ellipse_at_bottom_left,rgba(124,58,237,0.1)_0%,transparent_50%)] p-6">
      <form onSubmit={onSubmit} className="w-full max-w-md rounded-3xl border border-border bg-surface-raised p-6 shadow-soft">
        <Image src={branding?.governanceLogoUrl || '/eng-logo.png'} alt="logo" width={100} height={40} className="mb-4 brightness-0 invert" unoptimized />
        <p className="text-xs uppercase tracking-[0.2em] text-muted">Platform</p>
        <h1 className="mt-2 text-3xl font-bold text-white">{branding?.governanceTitle || 'Governance Console'} Login</h1>
        <p className="mt-1 text-sm text-muted">Use `admin@buddy.local` / `admin123` no primeiro acesso.</p>

        <div className="mt-5 space-y-3">
          <input {...form.register('email')} placeholder="Email" className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-slate-200 placeholder:text-muted" />
          <input {...form.register('password')} type="password" placeholder="Password" className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-slate-200 placeholder:text-muted" />
        </div>

        {form.formState.errors.root ? <p className="mt-3 text-sm text-rose-400">{form.formState.errors.root.message}</p> : null}

        <button type="submit" className="mt-5 w-full rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-light transition">
          Entrar
        </button>
      </form>
    </div>
  );
}
