import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  CreditExhausted,
  SOURCE,
  creditExhausted,
  fetchFacts,
  fillSymbolSectors,
  sectorFromPayload,
} from '../../../supabase/functions/symbol-sector-fill/fill.ts';

const root = join(import.meta.dir, '../../..');

describe('symbol sector fill', () => {
  test('a payload sector is kept and a blank sector is not invented', () => {
    const flat = sectorFromPayload(
      { ticker: 'FIXT', sector: 'Utilities', industry: 'Electric Utilities' },
      'fixt',
    );
    expect(flat).toEqual({
      symbol: 'FIXT',
      sector: 'Utilities',
      industry: 'Electric Utilities',
      source: SOURCE,
    });
    const wrapped = sectorFromPayload(
      { company_facts: { ticker: 'FIXT', sector: 'Materials', industry: 'Metals & Mining' } },
      'FIXT',
    );
    expect(wrapped.sector).toBe('Materials');
    expect(sectorFromPayload({ ticker: 'FIXT', industry: 'Only' }, 'FIXT').sector).toBeNull();
    expect(() => sectorFromPayload({ ticker: 'OTHER', sector: 'Financials' }, 'FIXT')).toThrow(/OTHER/);
  });

  test('402 is a credit stop and a 200 balance sheet is not', () => {
    expect(creditExhausted(402, '')).toBe(true);
    expect(creditExhausted(403, '{"error":"Insufficient credits remaining"}')).toBe(true);
    expect(creditExhausted(200, '{"sector":"Finance","balance_sheet":{"cash":1}}')).toBe(false);
    expect(creditExhausted(429, 'rate limited')).toBe(false);
  });

  test('the vault is written first and a missing key does not invent the rest', async () => {
    const upserts: Array<Record<string, unknown>> = [];
    const report = await fillSymbolSectors(async (fn, args) => {
      if (fn === 'symbol_sector_gaps') return { symbols: ['FIXT', 'NONE'] };
      if (fn === 'symbol_sector_vault') {
        return { rows: [{ symbol: 'FIXT', sector: 'Utilities', industry: 'Electric Utilities' }] };
      }
      upserts.push(args);
      return { ok: true, symbol: args.symbol, theme_id: 'sector_utilities' };
    }, null, { fetchImpl: async () => { throw new Error('no network'); } });
    expect(report.ok).toBe(false);
    expect(report.note).toContain('SEC SIC');
    expect(report.retry).toEqual([{ symbol: 'NONE', error: 'no network' }]);
    expect(upserts).toEqual([{
      symbol: 'FIXT',
      sector: 'Utilities',
      industry: 'Electric Utilities',
      source: SOURCE,
    }]);
    expect(report.rows.some((row) => row.symbol === 'NONE')).toBe(false);
  });

  test('a vault row with no sector is skip_reason no_sector', async () => {
    const upserts: Array<Record<string, unknown>> = [];
    const report = await fillSymbolSectors(async (fn, args) => {
      if (fn === 'symbol_sector_gaps') return { symbols: ['ZZQZ'] };
      if (fn === 'symbol_sector_vault') return { rows: [{ symbol: 'ZZQZ', sector: null, industry: 'Nowhere' }] };
      upserts.push(args);
      return { ok: true, symbol: 'ZZQZ', skip_reason: 'no_sector' };
    }, 'test-key', { fetchImpl: async () => { throw new Error('the vault row should not call the network'); } });
    expect(report.ok).toBe(true);
    expect(report.no_sector).toEqual(['ZZQZ']);
    expect(upserts).toEqual([{ symbol: 'ZZQZ', sector: null, industry: 'Nowhere', source: SOURCE }]);
  });

  test('a known CIK is stored and an unknown ticker is not given a sector', async () => {
    const upserts: Array<Record<string, unknown>> = [];
    const fetchImpl = async (url: string) => {
      if (url.includes('company_tickers.json')) {
        return new Response(JSON.stringify({ '0': { ticker: 'AMAT', cik_str: 6951 } }), { status: 200 });
      }
      if (url.endsWith('CIK0000006951.json')) {
        return new Response(JSON.stringify({ sic: '3559', sicDescription: 'Special Industry Machinery' }), { status: 200 });
      }
      return new Response('missing', { status: 404 });
    };
    const report = await fillSymbolSectors(async (fn, args) => {
      if (fn === 'symbol_sector_gaps') return { symbols: ['AMAT', 'NONE'] };
      if (fn === 'symbol_sector_vault') return { rows: [] };
      upserts.push(args);
      return { ok: true, symbol: args.symbol };
    }, null, { fetchImpl });
    expect(report.ok).toBe(false);
    expect(upserts).toEqual([{
      symbol: 'AMAT',
      sector: 'Special Industry Machinery',
      industry: '3559',
      source: 'sec_edgar_sic',
    }]);
    expect(report.retry).toEqual([{ symbol: 'NONE', error: 'sec edgar has no cik for this ticker' }]);
  });

  test('fetchFacts turns a 404 into an empty sector and does not send the key back', async () => {
    let sawKey = false;
    const args = await fetchFacts('ZZQZ', 'secret-key', async (_url, init) => {
      const headers = new Headers(init.headers);
      sawKey = headers.get('x-api-key') === 'secret-key';
      return new Response('nope', { status: 404 });
    });
    expect(sawKey).toBe(true);
    expect(args.sector).toBeNull();
    expect(args.symbol).toBe('ZZQZ');
    await expect(fetchFacts('ZZQZ', 'secret-key', async () => new Response('no', { status: 402 }))).rejects.toBeInstanceOf(CreditExhausted);
  });

  test('the migration matches the schema and the function checks the secret key', () => {
    const schema = readFileSync(join(root, 'supabase/schemas/112_symbol_sector_fill.sql'), 'utf8');
    const migration = readFileSync(join(root, 'supabase/migrations/20261203190000_symbol_sector_fill.sql'), 'utf8');
    expect(migration).toBe(schema);
    const index = readFileSync(join(root, 'supabase/functions/symbol-sector-fill/index.ts'), 'utf8');
    expect(index).toContain('authorized(request)');
    expect(index).not.toContain('api.financialdatasets.ai');
    expect(index).toContain("error: 'unauthorized'");
    const config = readFileSync(join(root, 'supabase/config.toml'), 'utf8');
    expect(config).toContain('[functions.symbol-sector-fill]');
    expect(config).toContain('verify_jwt = false');
  });
});
