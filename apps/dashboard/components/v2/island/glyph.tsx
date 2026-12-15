import type { IslandGlyph } from '../../../lib/desk-v2/types';

/**
 * 7×7 dot-matrix status marks (bible §3.3). Each one is a picture of the state,
 * not a letter: near is a bead resting just over the waterline, closed is a sun
 * under the horizon, open is a sun above it.
 */
const MATRIX = {
  near: ['0000000', '0011100', '0111110', '0011100', '0000000', '1111111', '0000000'],
  closed: ['0000000', '0000000', '0000000', '0000000', '0011100', '1111111', '0000000'],
  open: ['0011100', '0111110', '0111110', '0011100', '0000000', '1111111', '0000000'],
  working: ['0000000', '1110111', '1000001', '1000001', '1000001', '1110111', '0000000'],
  earnings: ['0001000', '0011100', '0111110', '1111111', '0111110', '0011100', '0001000'],
  stale: ['1111111', '0100010', '0010100', '0001000', '0010100', '0100010', '1111111'],
  rule: ['0001000', '0010100', '0010100', '0100010', '0100010', '1111111', '0000000'],
  breach: ['0000000', '0000000', '1111111', '0000000', '0011100', '0111110', '0011100'],
} satisfies Record<IslandGlyph, readonly string[]>;

export function StatusGlyph({ kind }: { kind: IslandGlyph }) {
  const rows = MATRIX[kind];
  const cells: { x: number; y: number }[] = [];
  rows.forEach((row, y) => {
    row.split('').forEach((cell, x) => {
      if (cell === '1') cells.push({ x, y });
    });
  });
  return (
    <svg className="v2-matrix" data-glyph={kind} viewBox="0 0 7 7" width="14" height="14" aria-hidden="true">
      {cells.map((cell) => (
        <rect key={`${cell.x}-${cell.y}`} x={cell.x + 0.08} y={cell.y + 0.08} width="0.84" height="0.84" rx="0.22" />
      ))}
    </svg>
  );
}
