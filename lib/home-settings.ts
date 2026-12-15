import type { AppDb } from './store';
import { DEFAULT_HOME_SHORTCUT_IDS, getShortcutById } from './home-shortcuts';
import { HOME_SHORTCUTS_KEY } from './sync-protocol';
import { getSetting, setSetting } from './sync';

/** Los accesos de Home son exclusivos del dispositivo y no viajan con la sincronización. */
export function getHomeShortcutIds(db: AppDb): string[] {
  const raw = getSetting(db, HOME_SHORTCUTS_KEY);
  if (raw === null) return [...DEFAULT_HOME_SHORTCUT_IDS];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_HOME_SHORTCUT_IDS];
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      if (seen.has(item) || !getShortcutById(item)) continue;
      seen.add(item);
      ids.push(item);
    }
    return ids;
  } catch {
    return [...DEFAULT_HOME_SHORTCUT_IDS];
  }
}

export function setHomeShortcutIds(db: AppDb, ids: string[]): void {
  const seen = new Set<string>();
  const valid = ids.filter((id) => {
    if (seen.has(id) || !getShortcutById(id)) return false;
    seen.add(id);
    return true;
  });
  setSetting(db, HOME_SHORTCUTS_KEY, JSON.stringify(valid));
}
