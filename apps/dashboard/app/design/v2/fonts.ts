import localFont from 'next/font/local';

/**
 * Self-hosted OFL faces. Latin subsets only.
 * Mono is the only preload: numerals are the LCP. Sans and serif swap in
 * without a preload so the first paint is not waiting on voice type.
 * next/font size-adjusts the fallback, which is what keeps CLS at 0.
 */

export const geistSans = localFont({
  src: './fonts/geist-latin.woff2',
  variable: '--font-geist-sans',
  weight: '100 900',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Arial',
  fallback: ['Arial', 'ui-sans-serif', 'system-ui', 'sans-serif'],
});

export const geistMono = localFont({
  src: './fonts/geist-mono-latin.woff2',
  variable: '--font-geist-mono',
  weight: '100 900',
  display: 'swap',
  preload: true,
  adjustFontFallback: 'Arial',
  fallback: ['Arial', 'ui-monospace', 'monospace'],
});

export const instrumentSerif = localFont({
  src: './fonts/instrument-serif-latin.woff2',
  variable: '--font-instrument-serif',
  weight: '400',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Times New Roman',
  fallback: ['Times New Roman', 'Palatino', 'Georgia', 'serif'],
});

export const v2FontVariables = `${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable}`;
