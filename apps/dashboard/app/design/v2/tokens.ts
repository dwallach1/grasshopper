/**
 * ORRERY v2 tokens. OKLCH is the source; CSS emits an sRGB fallback,
 * then oklch(), then Display P3 where the gamut exists.
 *
 * `--text-3` lightness is 0.586, not the bible's 0.56. At 0.56 the sRGB
 * fallback measures 4.39:1 on abyss and 4.08:1 on surface-1, short of the
 * bible's own 4.5:1 text rule (§10). Hue and chroma stay. 0.586 clears 4.5
 * on both surfaces.
 */

import { oklchCss, p3Css, srgbCss, type Oklch } from './color';

export type TokenName =
  | 'abyss'
  | 'sea'
  | 'surface-1'
  | 'surface-2'
  | 'hairline'
  | 'hairline-strong'
  | 'text-1'
  | 'text-2'
  | 'text-3'
  | 'lumen'
  | 'lumen-glow'
  | 'neutral-tip'
  | 'ember'
  | 'ember-hot'
  | 'signal'
  | 'gold'
  | 'dawn';

export type ColorToken = {
  name: TokenName;
  oklch: Oklch;
};

function solid(l: number, c: number, h: number): Oklch {
  return { l, c, h, alpha: 1 };
}

export const COLOR_TOKENS: readonly ColorToken[] = [
  { name: 'abyss', oklch: solid(0.115, 0.012, 255) },
  { name: 'sea', oklch: solid(0.145, 0.014, 255) },
  { name: 'surface-1', oklch: solid(0.175, 0.012, 255) },
  { name: 'surface-2', oklch: solid(0.21, 0.012, 255) },
  { name: 'hairline', oklch: { l: 1, c: 0, h: 0, alpha: 0.07 } },
  { name: 'hairline-strong', oklch: { l: 1, c: 0, h: 0, alpha: 0.12 } },
  { name: 'text-1', oklch: solid(0.96, 0.005, 255) },
  { name: 'text-2', oklch: solid(0.74, 0.01, 255) },
  { name: 'text-3', oklch: solid(0.586, 0.012, 255) },
  { name: 'lumen', oklch: solid(0.92, 0.06, 205) },
  { name: 'lumen-glow', oklch: solid(0.85, 0.12, 205) },
  { name: 'neutral-tip', oklch: solid(0.88, 0.02, 90) },
  { name: 'ember', oklch: solid(0.8, 0.14, 62) },
  { name: 'ember-hot', oklch: solid(0.72, 0.18, 45) },
  { name: 'signal', oklch: solid(0.66, 0.21, 27) },
  { name: 'gold', oklch: solid(0.84, 0.12, 85) },
  { name: 'dawn', oklch: solid(0.32, 0.06, 40) },
];

export const TEXT_TOKEN_NAMES = ['text-1', 'text-2', 'text-3'] as const;

export const TEXT_BACKGROUNDS = ['abyss', 'surface-1'] as const;

/** Body text, including 13px captions. Large numerals only need 3:1; they clear 4.5 too. */
export const TEXT_CONTRAST_MIN = 4.5;

export function tokenByName(name: string): ColorToken | null {
  return COLOR_TOKENS.find((token) => token.name === name) ?? null;
}

function block(property: (token: ColorToken) => string): string {
  return COLOR_TOKENS.map((token) => `  --${token.name}: ${property(token)};`).join('\n');
}

export function tokensCss(): string {
  return `/* Generated from app/design/v2/tokens.ts. Do not hand-edit. */

.v2-root {
  color-scheme: dark;
${block((token) => srgbCss(token.oklch))}
${block((token) => oklchCss(token.oklch))}
  --hatch: repeating-linear-gradient(135deg, oklch(1 0 0 / 0.08) 0 1px, transparent 1px 6px);
  --instant: 0ms;
  --tap: 120ms;
  --tap-ease: cubic-bezier(0.2, 0, 0, 1);
  --quick: 200ms;
  --quick-ease: cubic-bezier(0.23, 1, 0.32, 1);
  --reveal: 280ms;
  --reveal-ease: cubic-bezier(0.16, 1, 0.3, 1);
  --digit: 360ms;
  --digit-ease: cubic-bezier(0.23, 1, 0.32, 1);
  --breath: 2s;
  --font-sans: var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif;
  --font-mono: var(--font-geist-mono), ui-monospace, monospace;
  --font-voice: var(--font-instrument-serif), "Iowan Old Style", Palatino, "Palatino Linotype", Georgia, serif;
  --space-page: 20px;
  --space-desk: 24px;
  --radius-chip: 4px;
  --radius-row: 8px;
  --radius-card: 14px;
  --radius-sheet: 22px;
  --radius-pill: 999px;
  --island-h: 36px;
  --tab-h: 56px;
  --rail-w: 56px;
  --sea-h: 320px;
  --line-top: 62%;
  background: var(--abyss);
  color: var(--text-1);
  font-family: var(--font-sans);
  font-weight: 450;
  font-synthesis: none;
  letter-spacing: -0.005em;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

@media (color-gamut: p3) {
  .v2-root {
${block((token) => p3Css(token.oklch))}
  }
}

@media (prefers-contrast: more) {
  .v2-root {
    --hairline: oklch(1 0 0 / 0.2);
    --hairline-strong: oklch(1 0 0 / 0.28);
    --text-3: var(--text-2);
  }
}
`;
}
