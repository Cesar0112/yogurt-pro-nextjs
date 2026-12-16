'use client';

import { useEffect, useSyncExternalStore } from 'react';

import { Dialog } from '@/components/ui';
import {
  getDialogRequests,
  getServerDialogRequests,
  settleDialog,
  subscribeDialogs,
} from '@/lib/dialogs';

const PRIMARY_BTN =
  'rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-primary/25 hover:bg-primary-dark';
const SECONDARY_BTN =
  'rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-muted hover:bg-app-bg';

/** Muestra los avisos y confirmaciones de la app con un modal propio. */
export function DialogHost() {
  const requests = useSyncExternalStore(
    subscribeDialogs,
    getDialogRequests,
    getServerDialogRequests,
  );
  const current = requests[0];

  useEffect(() => {
    if (!current) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        settleDialog(current.id, false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current]);

  if (!current) return null;

  const dismiss = () => settleDialog(current.id, false);
  const accept = () => settleDialog(current.id, true);

  return (
    <Dialog
      visible
      title={current.title}
      onClose={dismiss}
      footer={
        current.kind === 'confirm' ? (
          <>
            <button type="button" onClick={dismiss} autoFocus className={SECONDARY_BTN}>
              Cancelar
            </button>
            <button type="button" onClick={accept} className={PRIMARY_BTN}>
              Aceptar
            </button>
          </>
        ) : (
          <button type="button" onClick={accept} autoFocus className={PRIMARY_BTN}>
            Entendido
          </button>
        )
      }
    >
      {current.message ? (
        <p className="text-[15px] leading-6 whitespace-pre-line text-ink">{current.message}</p>
      ) : null}
    </Dialog>
  );
}
