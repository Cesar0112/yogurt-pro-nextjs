'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useDb } from '@/components/app-provider';
import { Button, Card, EmptyState, Screen, SectionTitle } from '@/components/ui';
import { DEFAULT_HOME_SHORTCUT_IDS, HOME_SHORTCUTS } from '@/lib/home-shortcuts';
import { getHomeShortcutIds, setHomeShortcutIds } from '@/lib/home-settings';
import { notify } from '@/lib/dialogs';

export default function ConfigurarHomePage() {
  const db = useDb();
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(() => getHomeShortcutIds(db));
  const [saving, setSaving] = useState(false);

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const save = () => {
    setSaving(true);
    try {
      setHomeShortcutIds(db, selected);
      notify('Home actualizada', 'Los accesos directos se han guardado en este dispositivo.');
      router.push('/');
    } catch (error) {
      notify('Error', error instanceof Error ? error.message : 'No se pudo guardar la Home');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <SectionTitle>Configurar Home</SectionTitle>
      <Card>
        <p className="mb-2 text-[13px] leading-[18px] text-muted">
          Elige los accesos que quieres ver en Home. Se mostrarán en tarjetas de dos en dos.
        </p>
        {HOME_SHORTCUTS.length === 0 ? <EmptyState message="No hay accesos disponibles" /> : null}
        {HOME_SHORTCUTS.map((shortcut) => {
          const active = selected.includes(shortcut.id);
          return (
            <button
              key={shortcut.id}
              type="button"
              role="checkbox"
              aria-checked={active}
              onClick={() => toggle(shortcut.id)}
              className="flex w-full items-center gap-3 border-b border-line py-2.5 text-left"
            >
              <span className={`text-xl ${active ? 'text-primary' : 'text-muted'}`}>
                {active ? '◉' : '○'}
              </span>
              <span className="text-lg">{shortcut.icon}</span>
              <span className="flex-1">
                <span className="block text-[15px] font-semibold text-ink">{shortcut.label}</span>
                <span className="mt-0.5 block text-xs text-muted">{shortcut.description}</span>
              </span>
            </button>
          );
        })}
        <Button title="Guardar" loading={saving} disabled={saving} onPress={save} />
        <Button
          title="Restablecer selección"
          variant="secondary"
          disabled={saving}
          onPress={() => setSelected([...DEFAULT_HOME_SHORTCUT_IDS])}
        />
      </Card>
    </Screen>
  );
}
