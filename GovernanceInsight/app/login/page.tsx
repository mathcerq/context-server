'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useAppContext } from '@/components/app-context';

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(4)
});

type LoginForm = z.infer<typeof schema>;

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser } = useAppContext();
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
    router.push('/dashboard');
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top_right,#bfdbfe_0%,transparent_40%),radial-gradient(circle_at_bottom_left,#fde68a_0%,transparent_38%)] p-6">
      <form onSubmit={onSubmit} className="w-full max-w-md rounded-3xl border border-border bg-white p-6 shadow-soft">
        <p className="text-xs uppercase tracking-[0.2em] text-muted">Buddy Platform</p>
        <h1 className="mt-2 text-3xl font-bold">Governance Console Login</h1>
        <p className="mt-1 text-sm text-muted">Use `admin@buddy.local` / `admin123` no primeiro acesso.</p>

        <div className="mt-5 space-y-3">
          <input {...form.register('email')} placeholder="Email" className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
          <input {...form.register('password')} type="password" placeholder="Password" className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
        </div>

        {form.formState.errors.root ? <p className="mt-3 text-sm text-rose-600">{form.formState.errors.root.message}</p> : null}

        <button type="submit" className="mt-5 w-full rounded-xl bg-foreground px-4 py-2 text-sm font-semibold text-white">
          Entrar
        </button>
      </form>
    </div>
  );
}
