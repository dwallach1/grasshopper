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
    }, null);
    expect(report.ok).toBe(false);
    expect(report.degraded).toBe(true);
    expect(report.note).toContain('FINANCIAL_DATASETS_API_KEY is not set');
    expect(report.retry).toEqual(['NONE']);
    expect(report.error).toBe('FINANCIAL_DATASETS_API_KEY not set');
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

  test('a 404 is stored as no_sector and a 402 does not mark the names still waiting', async () => {
    const upserts: string[] = [];
    const fetchImpl = async (url: string) => {
      const ticker = new URL(url).searchParams.get('ticker');
      if (ticker === 'AMAT') {
        return new Response(JSON.stringify({ ticker: 'AMAT', sector: 'Producer Manufacturing', industry: 'Industrial Machinery' }), { status: 200 });
      }
      if (ticker === 'NONE') return new Response('missing', { status: 404 });
      return new Response('{"error":"prepaid balance exhausted"}', { status: 402 });
    };
    const report = await fillSymbolSectors(async (fn, args) => {
      if (fn === 'symbol_sector_gaps') return { symbols: ['AMAT', 'NONE', 'ZZZZ'] };
      if (fn === 'symbol_sector_vault') return { rows: [] };
      upserts.push(String(args.symbol));
      return {
        ok: true,
        symbol: args.symbol,
        skip_reason: args.sector ? null : 'no_sector',
      };
    }, 'test-key', { fetchImpl });
    expect(report.ok).toBe(true);
    expect(report.skip).toBe('financialdatasets_credit_exhausted');
    expect(report.unfetched).toEqual(['ZZZZ']);
    expect(upserts).toEqual(['AMAT', 'NONE']);
    expect(report.no_sector).toEqual(['NONE']);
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
    expect(index).toContain('FINANCIAL_DATASETS_API_KEY');
    expect(index).toContain("error: 'unauthorized'");
    const config = readFileSync(join(root, 'supabase/config.toml'), 'utf8');
    expect(config).toContain('[functions.symbol-sector-fill]');
    expect(config).toContain('verify_jwt = false');
  });
});
