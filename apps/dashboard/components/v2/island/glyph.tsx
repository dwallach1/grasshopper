import type { IslandGlyph } from './priority';

const MATRIX = {
  near: ['0000000', '0000000', '0001000', '0000000', '1111111', '0000000', '0000000'],
  closed: ['0000000', '0000000', '0000000', '1111111', '0000000', '0000000', '0000000'],
  order: ['0000000', '0111110', '0100010', '0100010', '0100010', '0111110', '0000000'],
  scan: ['0000000', '0001000', '0011100', '0111110', '0011100', '0001000', '0000000'],
  rule: ['0000000', '0011100', '0010100', '0010100', '0011100', '0000000', '0001000'],
  breach: ['1000001', '0100010', '0010100', '0001000', '0010100', '0100010', '1000001'],
} satisfies Record<IslandGlyph, readonly string[]>;

export function StatusGlyph({ kind }: { kind: IslandGlyph }) {
  const rows = MATRIX[kind];
  return (
    <span className="v2-matrix" aria-hidden="true">
      {rows.map((row, rowIndex) => (
        <span className="v2-matrix-row" key={rowIndex}>
          {row.split('').map((cell, cellIndex) => (
            <span key={cellIndex} className={cell === '1' ? 'v2-matrix-on' : 'v2-matrix-off'} />
          ))}
        </span>
      ))}
    </span>
  );
}
