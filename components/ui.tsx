'use client';

import { useState, type PropsWithChildren, type ReactNode } from 'react';

import { Icon } from '@/components/icons';
import { WEEKDAY_OPTIONS, parseWeekdays } from '@/lib/weekdays';

export function Screen({ children, className = '' }: PropsWithChildren<{ className?: string }>) {
  return (
    <div className={`mx-auto w-full max-w-5xl px-4 py-5 pb-16 sm:px-6 lg:px-8 ${className}`}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  icon,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon ? (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-white shadow-sm shadow-primary/30">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
          {subtitle ? <p className="mt-0.5 text-sm text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Card({
  children,
  className = '',
}: PropsWithChildren<{ className?: string }>) {
  return (
    <div
      className={`mb-4 rounded-2xl border border-line/80 bg-surface p-5 shadow-[0_1px_2px_rgba(16,40,28,0.04),0_10px_28px_-20px_rgba(16,40,28,0.35)] ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children, className = '' }: PropsWithChildren<{ className?: string }>) {
  return (
    <h2 className={`mb-3 text-base font-bold tracking-tight text-ink sm:text-[17px] ${className}`}>
      {children}
    </h2>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'primary',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
  tone?: 'primary' | 'amber' | 'neutral' | 'danger';
}) {
  const tones: Record<string, string> = {
    primary: 'bg-primary-light text-primary-dark',
    amber: 'bg-[#FFF4E5] text-warning',
    neutral: 'bg-[#EEF2F0] text-ink',
    danger: 'bg-[#FDEDEC] text-danger',
  };
  return (
    <div className="rounded-2xl border border-line/80 bg-surface p-4 shadow-[0_1px_2px_rgba(16,40,28,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">{label}</span>
        {icon ? (
          <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${tones[tone]}`}>
            {icon}
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-[26px] leading-none font-extrabold tracking-tight text-ink">{value}</p>
      {hint ? <p className="mt-1.5 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: PropsWithChildren<{ tone?: 'primary' | 'amber' | 'neutral' | 'danger' }>) {
  const tones: Record<string, string> = {
    primary: 'bg-primary-light text-primary-dark',
    amber: 'bg-[#FFF4E5] text-warning',
    neutral: 'bg-[#EEF2F0] text-muted',
    danger: 'bg-[#FDEDEC] text-danger',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function CollapsibleCard({
  title,
  children,
  defaultExpanded = true,
}: PropsWithChildren<{ title: string; defaultExpanded?: boolean }>) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  return (
    <div className="mb-4 overflow-hidden rounded-2xl border border-line/80 bg-surface shadow-[0_1px_2px_rgba(16,40,28,0.04)]">
      <button
        type="button"
        onClick={() => setExpanded((current) => !current)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left transition-colors hover:bg-app-bg/60"
      >
        <span className="text-[15px] font-bold text-ink">{title}</span>
        <Icon
          name="chevronDown"
          size={18}
          className={`text-muted transition-transform ${expanded ? 'rotate-180' : ''}`}
        />
      </button>
      {expanded ? <div className="border-t border-line/70 px-5 pt-4 pb-2">{children}</div> : null}
    </div>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  className = '',
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  className?: string;
}) {
  const styles: Record<string, string> = {
    primary:
      'bg-primary text-white shadow-sm shadow-primary/25 hover:bg-primary-dark active:bg-primary-dark',
    secondary:
      'border border-line bg-surface text-primary-dark hover:border-primary/40 hover:bg-primary-light/60',
    danger: 'bg-danger text-white hover:brightness-95',
    ghost: 'text-primary-dark hover:bg-primary-light/70',
  };
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled || loading}
      className={`mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition-all disabled:opacity-50 ${styles[variant]} ${className}`}
    >
      {loading ? (
        <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : (
        <>
          {icon}
          <span>{title}</span>
        </>
      )}
    </button>
  );
}

/** Botón de icono para cabeceras y filas de acciones. */
export function IconButton({
  label,
  icon,
  onPress,
  variant = 'secondary',
  disabled,
  className = '',
}: {
  label: string;
  icon: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  className?: string;
}) {
  const styles: Record<string, string> = {
    primary: 'bg-primary text-white shadow-sm shadow-primary/25 hover:bg-primary-dark',
    secondary: 'border border-line bg-surface text-primary-dark hover:bg-primary-light/60',
    danger: 'border border-[#F5D5D1] bg-[#FDEDEC] text-danger hover:brightness-95',
  };
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition-all disabled:opacity-50 ${styles[variant]} ${className}`}
    >
      <Icon name={icon} size={19} />
    </button>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  type = 'text',
  multiline,
  editable = true,
  secureTextEntry,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  type?: 'text' | 'numeric' | 'decimal-pad' | 'email-address' | 'phone-pad';
  multiline?: boolean;
  editable?: boolean;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  const inputType =
    type === 'numeric' || type === 'decimal-pad'
      ? 'text'
      : type === 'email-address'
        ? 'email'
        : type === 'phone-pad'
          ? 'tel'
          : 'text';
  const inputMode =
    type === 'numeric' ? 'numeric' : type === 'decimal-pad' ? 'decimal' : undefined;
  const shared =
    'w-full rounded-xl border border-line bg-[#FBFDFC] px-3.5 py-2.5 text-[15px] text-ink transition-shadow outline-none placeholder:text-muted/70 focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 disabled:bg-[#F5F5F5] disabled:text-muted';
  return (
    <div className="mb-4">
      <label className="mb-1.5 block text-[13px] font-semibold text-muted">
        {label}
        {multiline ? (
          <textarea
            className={`${shared} mt-1.5 min-h-[78px] resize-y`}
            value={value}
            onChange={(event) => onChangeText(event.target.value)}
            placeholder={placeholder}
            disabled={!editable}
            autoCapitalize={autoCapitalize}
          />
        ) : (
          <input
            className={`${shared} mt-1.5`}
            type={secureTextEntry ? 'password' : inputType}
            inputMode={inputMode}
            value={value}
            onChange={(event) => onChangeText(event.target.value)}
            placeholder={placeholder}
            disabled={!editable}
            autoCapitalize={autoCapitalize}
            autoComplete="off"
          />
        )}
      </label>
    </div>
  );
}

export function SwitchField({
  label,
  value,
  onValueChange,
  description,
}: {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  description?: string;
}) {
  return (
    <div className="mb-4">
      <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-semibold text-ink">
        <span>{label}</span>
        <button
          type="button"
          role="switch"
          aria-checked={value}
          onClick={() => onValueChange(!value)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${value ? 'bg-primary' : 'bg-line'}`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${value ? 'left-[22px]' : 'left-0.5'}`}
          />
        </button>
      </label>
      {description ? <p className="mt-1 text-xs leading-[17px] text-muted">{description}</p> : null}
    </div>
  );
}

/** Selección múltiple de días de la semana, guardada como "1,3,5". */
export function WeekdayField({
  label,
  value,
  onChange,
  description,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  description?: string;
}) {
  const selected = parseWeekdays(value);
  const toggle = (day: number) => {
    const next = selected.includes(day)
      ? selected.filter((item) => item !== day)
      : [...selected, day].sort((a, b) => a - b);
    onChange(next.join(','));
  };
  return (
    <div className="mb-4">
      <p className="mb-1.5 text-[13px] font-semibold text-muted">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAY_OPTIONS.map((day) => {
          const active = selected.includes(day.value);
          return (
            <button
              key={day.value}
              type="button"
              onClick={() => toggle(day.value)}
              aria-pressed={active}
              className={`min-w-[44px] rounded-xl border px-2.5 py-1.5 text-xs transition-colors ${
                active
                  ? 'border-primary bg-primary text-white font-bold'
                  : 'border-line bg-white font-semibold text-muted hover:border-primary/40'
              }`}
            >
              {day.label}
            </button>
          );
        })}
      </div>
      {description ? <p className="mt-1 text-xs leading-[17px] text-muted">{description}</p> : null}
    </div>
  );
}

export function EmptyState({ message, icon = 'box' }: { message: string; icon?: string }) {
  return (
    <div className="mb-4 flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-10 text-center">
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-light text-primary-dark">
        <Icon name={icon} size={22} />
      </span>
      <p className="max-w-sm text-sm leading-5 text-muted">{message}</p>
    </div>
  );
}

export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/70 py-2.5 last:border-b-0">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-right text-sm font-semibold text-ink">{value}</span>
    </div>
  );
}

/** Diálogo modal centrado, con fondo oscuro. Reemplaza las pantallas completas en escritorio. */
export function Dialog({
  visible,
  title,
  onClose,
  children,
  footer,
  wide,
}: PropsWithChildren<{
  visible: boolean;
  title?: string;
  onClose: () => void;
  footer?: ReactNode;
  wide?: boolean;
}>) {
  if (!visible) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`my-auto w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} rounded-2xl border border-line bg-surface shadow-2xl`}
      >
        {title ? (
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 className="text-lg font-bold tracking-tight text-ink">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-app-bg hover:text-ink"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        ) : null}
        <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
