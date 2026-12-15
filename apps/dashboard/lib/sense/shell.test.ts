import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { ASSET_CACHE, BUNDLE_CACHE, SHELL_CACHE } from './offline';

const root = join(import.meta.dir, '../../../..');
const sw = readFileSync(join(import.meta.dir, '../../public/sw.js'), 'utf8');
const manifest = readFileSync(join(import.meta.dir, '../../public/manifest.webmanifest'), 'utf8');
const migration = readFileSync(join(root, 'supabase/migrations/20261215235900_push_subscriptions.sql'), 'utf8');
const schema = readFileSync(join(root, 'supabase/schemas/124_push_subscriptions.sql'), 'utf8');

describe('installable shell', () => {
  test('the worker is under 30 KB and names the same caches as the page', () => {
    expect(Buffer.byteLength(sw)).toBeLessThan(30 * 1024);
    expect(sw).toContain(SHELL_CACHE);
    expect(sw).toContain(BUNDLE_CACHE);
    expect(sw).toContain(ASSET_CACHE);
    expect(sw).toContain('Offline · sky as of ');
    expect(sw).toContain('Offline · sky time not stored');
    expect(sw).toContain('Offline · no sky stored');
    expect(sw).toContain('/api/desk');
    expect(sw).toContain('/api/ledger');
    expect(sw).toContain('web_push');
    expect(sw).toContain('8030');
    expect(sw.includes('.click(')).toBe(false);
    expect(sw.includes('typeof ')).toBe(false);
  });

  test('the manifest is a standalone home-screen app on the void palette', () => {
    const parsed = z
      .object({
        display: z.string(),
        background_color: z.string(),
        theme_color: z.string(),
        start_url: z.string(),
        icons: z.array(z.object({ src: z.string(), purpose: z.string(), sizes: z.string() })),
      })
      .parse(JSON.parse(manifest));
    expect(parsed.display).toBe('standalone');
    expect(parsed.background_color).toBe('#05060A');
    expect(parsed.theme_color).toBe('#05060A');
    expect(parsed.start_url).toBe('/');
    const purposes = parsed.icons.map((icon) => icon.purpose);
    expect(purposes).toContain('any');
    expect(purposes).toContain('maskable');
    expect(parsed.icons.some((icon) => icon.sizes === '192x192')).toBe(true);
    expect(parsed.icons.some((icon) => icon.sizes === '512x512')).toBe(true);
  });
});

describe('push_subscriptions draft', () => {
  test('the schema file is the migration, RLS is on, and other workers are not granted', () => {
    expect(schema).toBe(migration);
    expect(schema).toContain('enable row level security');
    expect(schema).toContain('security invoker');
    expect(schema).toContain("set search_path = ''");
    expect(schema).toContain('quantanamo_worker_select');
    expect(schema).toContain('quantanamo_worker_insert');
    expect(schema).toContain('quantanamo_worker_update');
    expect(schema).toContain('quantanamo_worker_delete');
    expect(schema).not.toContain('security definer');
    const grants = [...schema.matchAll(/^grant\b[\s\S]*?;/gim)].map((match) => match[0]);
    expect(grants.length).toBeGreaterThan(0);
    for (const grant of grants) {
      expect(grant).not.toContain('desk_public_reader');
      expect(grant).not.toContain('oddsborne_worker');
      expect(grant).not.toContain('bandit_worker');
      expect(grant).not.toContain(' anon');
    }
    expect(schema).toContain('revoke all on table public.push_subscriptions');
    expect(schema).toContain('desk_public_reader');
  });
});
