/**
 * Fill public.symbol_sectors for names symbol_sector_gaps still lists.
 *
 * Vault first, then Financial Datasets GET /company/facts. A payload with no
 * sector is skip_reason no_sector. A missing key, a timeout, or HTTP
 * 401/429/5xx stores nothing for that ticker. HTTP 402, or a credit refusal,
 * stops the run and does not mark the remaining names. Nothing here invents
 * a sector. The key is never put on the report.
 */

export const FACTS_URL = 'https://api.financialdatasets.ai/company/facts';
export const SOURCE = 'financialdatasets_company_facts';
export const EDGAR_SOURCE = 'sec_edgar_sic';
export const SEC_TICKERS = 'https://www.sec.gov/files/company_tickers.json';
export const SEC_USER_AGENT = 'Grasshopper QUANTANAMO research (quantanamo-research@example.com)';
export const DEFAULT_LIMIT = 40;
const TIMEOUT_MS = 20_000;

const CREDIT_MARKERS = [
  'insufficient credit',
  'insufficient balance',
  'not enough credit',
  'out of credit',
  'no credits',
  'credit balance',
  'prepaid balance',
  'payment required',
  'credits exhausted',
  'balance exhausted',
  'exceeded your credit',
  'quota exceeded',
];

export class SourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SourceError';
  }
}

export class CreditExhausted extends SourceError {
  constructor(message: string) {
    super(message);
    this.name = 'CreditExhausted';
  }
}

export type SectorArgs = {
  symbol: string;
  sector: string | null;
  industry: string | null;
  source: typeof SOURCE | typeof EDGAR_SOURCE;
};

export type LedgerCaller = (
  fn: 'symbol_sector_gaps' | 'symbol_sector_vault' | 'upsert_symbol_sector',
  args: Record<string, unknown>,
) => Promise<unknown>;

export type FillReport = {
  ok: boolean;
  wrote: number;
  no_sector: string[];
  retry: Array<{ symbol: string; error: string } | string>;
  rows: Array<Record<string, unknown>>;
  skip?: string;
  skip_reason?: string;
  unfetched?: string[];
  error?: string;
  degraded?: boolean;
  degraded_reason?: string;
  note?: string;
};

type FetchImpl = (input: string, init: RequestInit) => Promise<Response>;

export function creditExhausted(status: number, raw: string): boolean {
  if (status === 402) return true;
  if (status < 400) return false;
  const folded = raw.toLowerCase();
  return CREDIT_MARKERS.some((marker) => folded.includes(marker));
}

export function classifyHttp(status: number): 'none' | 'credit' | 'retry' | 'ok' {
  if (status === 404) return 'none';
  if (status === 402) return 'credit';
  if (status === 401 || status === 429 || status >= 500) return 'retry';
  if (status === 200) return 'ok';
  return 'retry';
}

function factsObject(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {};
  const record = body as Record<string, unknown>;
  const nested = record.company_facts;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    return nested as Record<string, unknown>;
  }
  return record;
}

function textField(facts: Record<string, unknown>, key: string): string | null {
  const value = facts[key];
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text || null;
}

export function sectorFromPayload(body: unknown, symbol: string): SectorArgs {
  const facts = factsObject(body);
  const got = textField(facts, 'ticker');
  if (got && got.toUpperCase() !== symbol.toUpperCase()) {
    throw new SourceError(`company facts ticker ${got.toUpperCase()} is not ${symbol.toUpperCase()}`);
  }
  return {
    symbol: symbol.toUpperCase(),
    sector: textField(facts, 'sector'),
    industry: textField(facts, 'industry'),
    source: SOURCE,
  };
}

export async function fetchFacts(
  symbol: string,
  apiKey: string,
  fetchImpl: FetchImpl = fetch,
): Promise<SectorArgs> {
  const url = `${FACTS_URL}?${new URLSearchParams({ ticker: symbol })}`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        'X-API-KEY': apiKey,
        accept: 'application/json',
        'user-agent': 'grasshopper-symbol-sector-fill',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : 'Error';
    const message = error instanceof Error ? error.message : 'request failed';
    throw new SourceError(`${name}: ${message.slice(0, 200)}`);
  }
  const raw = await response.text();
  const kind = classifyHttp(response.status);
  if (kind === 'credit' || creditExhausted(response.status, raw)) {
    throw new CreditExhausted(`financial datasets prepaid balance exhausted (HTTP ${response.status})`);
  }
  if (kind === 'none') {
    return { symbol: symbol.toUpperCase(), sector: null, industry: null, source: SOURCE };
  }
  if (kind === 'retry') {
    throw new SourceError(`financial datasets company facts HTTP ${response.status}`);
  }
  let body: unknown;
  try {
    body = raw ? JSON.parse(raw) as unknown : {};
  } catch {
    throw new SourceError('company facts response is not JSON');
  }
  return sectorFromPayload(body, symbol);
}

function rows(payload: unknown, key: string): unknown[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new SourceError(`${key} missing from ledger reply`);
  }
  const value = (payload as Record<string, unknown>)[key];
  if (!Array.isArray(value)) throw new SourceError(`${key} missing from ledger reply`);
  return value;
}

function capOf(limit: number | undefined): number {
  if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) {
    return Math.min(Math.trunc(limit), 80);
  }
  return DEFAULT_LIMIT;
}

async function fillFromEdgar(
  symbols: string[],
  fetchImpl: FetchImpl,
  wrote: Array<Record<string, unknown>>,
  skipped: string[],
  retried: Array<{ symbol: string; error: string }>,
  caller: LedgerCaller,
): Promise<FillReport> {
  const headers = { 'user-agent': SEC_USER_AGENT, accept: 'application/json' };
  let tickers = new Map<string, number>();
  try {
    const response = await fetchImpl(SEC_TICKERS, { method: 'GET', headers });
    if (!response.ok) throw new SourceError(`sec tickers HTTP ${response.status}`);
    const body = await response.json() as Record<string, { ticker?: string; cik_str?: number }>;
    for (const row of Object.values(body)) {
      if (row && row.ticker && row.cik_str) tickers.set(String(row.ticker).toUpperCase(), Number(row.cik_str));
    }
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : 'sec tickers failed';
    for (const symbol of symbols) retried.push({ symbol, error: message });
    return { ok: false, wrote: wrote.length, no_sector: skipped, retry: retried, rows: wrote };
  }
  for (const symbol of symbols) {
    const cik = tickers.get(symbol);
    if (!cik) {
      retried.push({ symbol, error: 'sec edgar has no cik for this ticker' });
      continue;
    }
    const url = `https://data.sec.gov/submissions/CIK${String(cik).padStart(10, '0')}.json`;
    let sector: string | null = null;
    let industry: string | null = null;
    try {
      const response = await fetchImpl(url, { method: 'GET', headers });
      if (!response.ok) throw new SourceError(`sec submissions HTTP ${response.status}`);
      const body = await response.json() as { sicDescription?: string; sic?: string };
      sector = body.sicDescription?.trim() || null;
      industry = body.sic?.trim() || null;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 200) : 'sec submissions failed';
      retried.push({ symbol, error: message });
      continue;
    }
    const args: SectorArgs = { symbol, sector, industry, source: EDGAR_SOURCE };
    const result = (await caller('upsert_symbol_sector', args)) as Record<string, unknown> | null;
    wrote.push({ symbol, via: 'edgar', ...(result || {}) });
    if (!sector || result?.skip_reason === 'no_sector') skipped.push(symbol);
  }
  return {
    ok: retried.length === 0,
    wrote: wrote.length,
    no_sector: skipped,
    retry: retried,
    rows: wrote,
  };
}

export async function fillSymbolSectors(
  caller: LedgerCaller,
  apiKey: string | null,
  options: { limit?: number; fetchImpl?: FetchImpl } = {},
): Promise<FillReport> {
  void apiKey;
  const gaps = rows(await caller('symbol_sector_gaps', {}), 'symbols')
    .map((symbol) => String(symbol).toUpperCase())
    .filter((symbol) => /^[A-Z]{1,5}$/.test(symbol))
    .slice(0, capOf(options.limit));
  const wanted = new Set(gaps);
  const wrote: Array<Record<string, unknown>> = [];
  const skipped: string[] = [];
  const retried: Array<{ symbol: string; error: string }> = [];

  for (const row of rows(await caller('symbol_sector_vault', {}), 'rows')) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const record = row as Record<string, unknown>;
    const symbol = String(record.symbol || '').toUpperCase();
    if (!wanted.has(symbol)) continue;
    const args: SectorArgs = {
      symbol,
      sector: typeof record.sector === 'string' && record.sector.trim() ? record.sector.trim() : null,
      industry: typeof record.industry === 'string' && record.industry.trim() ? record.industry.trim() : null,
      source: SOURCE,
    };
    const result = (await caller('upsert_symbol_sector', args)) as Record<string, unknown> | null;
    wrote.push({ symbol, via: 'vault', ...(result || {}) });
    if (result?.skip_reason === 'no_sector') skipped.push(symbol);
    wanted.delete(symbol);
  }

  if (wanted.size === 0) {
    return { ok: retried.length === 0, wrote: wrote.length, no_sector: skipped, retry: retried, rows: wrote };
  }
  const edgar = await fillFromEdgar(
    [...wanted].sort(),
    options.fetchImpl ?? fetch,
    wrote,
    skipped,
    retried,
    caller,
  );
  return {
    ...edgar,
    note: 'Sectors came from the SEC SIC description. No company-facts request was made.',
  };
}
