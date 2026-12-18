'use client';

import { useActionState } from 'react';

import { loginAction, type LoginState } from '@/app/actions/auth';
import { Icon } from '@/components/icons';

const INITIAL_STATE: LoginState = {};

const inputClass =
  'mt-1.5 w-full rounded-xl border border-line bg-[#FBFDFC] px-3.5 py-2.5 text-[15px] text-ink outline-none transition-shadow placeholder:text-muted/70 focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 disabled:bg-[#F5F5F5]';

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(loginAction, INITIAL_STATE);

  return (
    <div className="app-backdrop flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-white shadow-lg shadow-primary/30">
            <Icon name="droplet" size={28} />
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-ink">Yogurt Pro</h1>
          <p className="mt-1 text-sm text-muted">Acceso privado a la gestión de la fábrica</p>
        </div>

        <form
          action={formAction}
          className="rounded-2xl border border-line/80 bg-surface p-6 shadow-[0_1px_2px_rgba(16,40,28,0.04),0_18px_40px_-24px_rgba(16,40,28,0.45)]"
        >
          <label className="mb-4 block text-[13px] font-semibold text-muted">
            Correo electrónico
            <input
              name="email"
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="tu@correo.com"
              disabled={pending}
              className={inputClass}
            />
          </label>

          <label className="mb-4 block text-[13px] font-semibold text-muted">
            Contraseña
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
              placeholder="Tu contraseña"
              disabled={pending}
              className={inputClass}
            />
          </label>

          {state?.error ? (
            <p
              role="alert"
              className="mb-3 rounded-xl bg-[#FDEDEC] px-3 py-2 text-sm font-semibold text-danger"
            >
              {state.error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-[15px] font-semibold text-white shadow-sm shadow-primary/25 transition-colors hover:bg-primary-dark disabled:opacity-50"
          >
            {pending ? (
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <>
                <Icon name="lock" size={16} />
                <span>Entrar</span>
              </>
            )}
          </button>

          <p className="mt-4 text-center text-xs leading-[17px] text-muted">
            Entra con tu correo y contraseña del sistema. Si no hay conexión con el servidor, puedes
            entrar con un usuario local.
          </p>
        </form>
      </div>
    </div>
  );
}
