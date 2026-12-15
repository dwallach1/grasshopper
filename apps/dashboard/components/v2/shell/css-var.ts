import type { CSSProperties } from 'react';

/** Custom properties for inline style. React's CSSProperties type has no `--*` keys. */
export function cssVars(pairs: readonly (readonly [string, string])[]): CSSProperties {
  const style: { [key: string]: string } = {};
  for (const [name, value] of pairs) style[name] = value;
  // SAFETY: every key is a `--` custom property written by this shell, not an unknown CSS field.
  return style as CSSProperties;
}
