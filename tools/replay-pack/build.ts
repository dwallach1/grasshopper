/**
 * Build a Chronoscope replay pack from a desk bundle or a chronoscope ledger file.
 *
 *   bun tools/replay-pack/build.ts <input.json> --out <pack.json>
 *
 * Exits 1 when the gzipped pack exceeds the phone budget. Does not write that file.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import {
  REPLAY_GZIP_BUDGET_BYTES,
  buildReplayPack,
  parseChronoscopeDocument,
  replayPackJson,
} from '../../apps/dashboard/lib/chronoscope/index.ts';

export type PackReport = {
  gzip_bytes: number;
  json_bytes: number;
  sessions: number;
  events: number;
  over_budget: boolean;
  wrote: string | null;
};

export function packPaths(inputPath: string, outputPath: string): PackReport {
  const document = parseChronoscopeDocument(readFileSync(inputPath, 'utf8'));
  const pack = buildReplayPack(document);
  const json = replayPackJson(pack);
  const jsonBytes = Buffer.byteLength(json);
  const gzipBytes = gzipSync(Buffer.from(json)).byteLength;
  const events = pack.sessions.reduce((sum, session) => sum + session.events.length, 0);
  const overBudget = gzipBytes > REPLAY_GZIP_BUDGET_BYTES;
  if (!overBudget) writeFileSync(outputPath, json);
  return {
    gzip_bytes: gzipBytes,
    json_bytes: jsonBytes,
    sessions: pack.sessions.length,
    events,
    over_budget: overBudget,
    wrote: overBudget ? null : outputPath,
  };
}

export function main(argv: string[]): number {
  const outFlag = argv.indexOf('--out');
  const outputPath = outFlag >= 0 ? argv[outFlag + 1] ?? '' : '';
  const inputPath = argv.find((arg) => arg !== '--out' && arg !== outputPath) ?? '';
  if (!inputPath || !outputPath) {
    process.stderr.write('usage: bun tools/replay-pack/build.ts <input.json> --out <pack.json>\n');
    return 2;
  }
  const report = packPaths(inputPath, outputPath);
  process.stdout.write(`${JSON.stringify(report)}\n`);
  return report.over_budget ? 1 : 0;
}

if (import.meta.main) {
  process.exit(main(process.argv.slice(2)));
}
