/**
 * Sound and haptics are off until the operator turns them on.
 * A missing or unreadable record stays off. It is not treated as consent.
 */

import { z } from 'zod';

export const SENSE_STORAGE_KEY = 'orrery.sense';

export type SenseChoices = {
  sound: boolean;
  haptics: boolean;
};

export type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

const SenseChoicesSchema = z.object({
  sound: z.boolean(),
  haptics: z.boolean(),
});

export const SENSE_OFF: SenseChoices = { sound: false, haptics: false };

export function parseSenseChoices(raw: string | null): SenseChoices {
  if (raw === null || raw.trim() === '') return SENSE_OFF;
  try {
    const parsed = SenseChoicesSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return SENSE_OFF;
    return { sound: parsed.data.sound, haptics: parsed.data.haptics };
  } catch {
    return SENSE_OFF;
  }
}

export function readSenseChoices(store: KeyValueStore): SenseChoices {
  try {
    return parseSenseChoices(store.getItem(SENSE_STORAGE_KEY));
  } catch {
    return SENSE_OFF;
  }
}

export function writeSenseChoices(store: KeyValueStore, choices: SenseChoices): SenseChoices {
  const next = { sound: choices.sound, haptics: choices.haptics };
  store.setItem(SENSE_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function memoryStore(seed: string | null = null): KeyValueStore {
  const items = new Map<string, string>();
  if (seed !== null) items.set(SENSE_STORAGE_KEY, seed);
  return {
    getItem(key: string) {
      return items.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      items.set(key, value);
    },
  };
}
