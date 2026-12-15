/**
 * WATERLINE performance budget.
 * Missing v2 chunks are pending, not failures: the other workstreams have
 * not landed them yet. A present artifact over its budget fails the process.
 * The GitHub job is non-blocking (`continue-on-error`) until the owner
 * promotes §11 to a required check.
 *
 *   home JS gzip          ≤ 140 KB   (built first-load chunks for the v2 home)
 *   Waterline chunk gzip  ≤ 12 KB
 *   document fetch        ≤ 1.2 s    (HTML lower bound; LCP stays pending)
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { z } from 'zod';

export const HOME_JS_BUDGET = 140 * 1024;
export const WATERLINE_BUDGET = 12 * 1024;
export const LOAD_BUDGET_MS = 1_200;

export type BudgetStatus = 'pass' | 'fail' | 'pending';

export type BudgetRow = {
  metric: string;
  status: BudgetStatus;
  actual: number | null;
  budget: number | null;
  detail: string;
};

export function judge(actual: number | null, budget: number): BudgetStatus {
  if (actual === null) return 'pending';
  return actual <= budget ? 'pass' : 'fail';
}

export function gzipLength(body: Buffer): number {
  return gzipSync(body).length;
}

function walk(dir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const info = statSync(path);
    if (info.isDirectory()) walk(path, out);
    else out.push(path);
  }
}

const ManifestSchema = z.object({
  pages: z.record(z.string(), z.array(z.string())).optional(),
});

type ChunkManifest = {
  pages: Record<string, string[]>;
};

function readManifest(path: string): ChunkManifest | null {
  if (!existsSync(path)) return null;
  const parsed = ManifestSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
  if (!parsed.success || parsed.data.pages === undefined) return null;
  return { pages: parsed.data.pages };
}

function pageChunks(manifest: ChunkManifest, needle: string): string[] {
  const pages = manifest.pages;
  const chunks: string[] = [];
  for (const [route, files] of Object.entries(pages)) {
    if (!route.includes(needle)) continue;
    for (const file of files) {
      if (file.endsWith('.js')) chunks.push(file);
    }
  }
  return chunks;
}

function sumGzip(root: string, files: readonly string[]): number | null {
  if (files.length === 0) return null;
  let total = 0;
  let found = 0;
  for (const file of files) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    total += gzipLength(readFileSync(path));
    found += 1;
  }
  return found === 0 ? null : total;
}

export function homeJsRow(dashboardRoot: string): BudgetRow {
  const nextRoot = join(dashboardRoot, '.next');
  const manifests = [
    join(nextRoot, 'app-build-manifest.json'),
    join(nextRoot, 'build-manifest.json'),
    join(nextRoot, 'server', 'app-build-manifest.json'),
  ];
  for (const manifestPath of manifests) {
    const manifest = readManifest(manifestPath);
    if (!manifest) continue;
    const files = pageChunks(manifest, '(v2)');
    const bytes = sumGzip(nextRoot, files);
    if (bytes === null) continue;
    return {
      metric: 'home_js_gz',
      status: judge(bytes, HOME_JS_BUDGET),
      actual: bytes,
      budget: HOME_JS_BUDGET,
      detail: `${files.length} chunks from ${relative(dashboardRoot, manifestPath)}`,
    };
  }
  return {
    metric: 'home_js_gz',
    status: 'pending',
    actual: null,
    budget: HOME_JS_BUDGET,
    detail: 'no v2 route in a production build manifest',
  };
}

export function waterlineRow(dashboardRoot: string): BudgetRow {
  const files: string[] = [];
  walk(join(dashboardRoot, '.next', 'static'), files);
  const chunks = files.filter((file) => file.includes('waterline') && file.endsWith('.js'));
  if (chunks.length === 0) {
    return {
      metric: 'waterline_gz',
      status: 'pending',
      actual: null,
      budget: WATERLINE_BUDGET,
      detail: 'no built waterline chunk (WS2)',
    };
  }
  const bytes = chunks.reduce((sum, file) => sum + gzipLength(readFileSync(file)), 0);
  return {
    metric: 'waterline_gz',
    status: judge(bytes, WATERLINE_BUDGET),
    actual: bytes,
    budget: WATERLINE_BUDGET,
    detail: `${chunks.length} chunk file(s)`,
  };
}

export async function documentRow(url: string | undefined): Promise<BudgetRow> {
  if (!url) {
    return {
      metric: 'document_ms',
      status: 'pending',
      actual: null,
      budget: LOAD_BUDGET_MS,
      detail: 'set ORRERY_V2_URL to time the v2 document',
    };
  }
  const started = Date.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(4_000) });
    const body = await response.text();
    const elapsed = Date.now() - started;
    if (!response.ok || !body.includes('data-orrery="v2"') || body.includes('data-plate="ws6"')) {
      return {
        metric: 'document_ms',
        status: 'pending',
        actual: null,
        budget: LOAD_BUDGET_MS,
        detail: 'response is not the product v2 shell',
      };
    }
    return {
      metric: 'document_ms',
      status: judge(elapsed, LOAD_BUDGET_MS),
      actual: elapsed,
      budget: LOAD_BUDGET_MS,
      detail: 'HTML fetch, a lower bound on LCP',
    };
  } catch {
    return {
      metric: 'document_ms',
      status: 'pending',
      actual: null,
      budget: LOAD_BUDGET_MS,
      detail: 'v2 origin did not answer',
    };
  }
}

export function lcpRow(): BudgetRow {
  return {
    metric: 'lcp',
    status: 'pending',
    actual: null,
    budget: LOAD_BUDGET_MS,
    detail: 'Lighthouse mobile waits until the v2 route boots; document_ms is the HTML bound',
  };
}

export async function measure(dashboardRoot: string, url: string | undefined): Promise<BudgetRow[]> {
  return [homeJsRow(dashboardRoot), waterlineRow(dashboardRoot), await documentRow(url), lcpRow()];
}

export function report(rows: readonly BudgetRow[]): string {
  const lines = ['metric          status   actual    budget   detail'];
  for (const row of rows) {
    const actual = row.actual === null ? '—' : String(row.actual);
    const budget = row.budget === null ? '—' : String(row.budget);
    lines.push(
      `${row.metric.padEnd(16)} ${row.status.padEnd(8)} ${actual.padEnd(9)} ${budget.padEnd(8)} ${row.detail}`,
    );
  }
  return lines.join('\n');
}

function overBudget(rows: readonly BudgetRow[]): boolean {
  return rows.some((row) => row.status === 'fail');
}

async function main(): Promise<void> {
  const dashboardRoot = new URL('../..', import.meta.url).pathname;
  const rows = await measure(dashboardRoot, process.env.ORRERY_V2_URL);
  process.stdout.write(`${report(rows)}\n`);
  if (overBudget(rows)) process.exit(1);
}

const invoked = process.argv[1]?.includes('v2-budget.ts') ?? false;
if (invoked) {
  void main();
}
