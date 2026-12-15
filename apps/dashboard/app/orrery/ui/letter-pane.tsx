'use client';

import type { DailyLetter } from '@quantanamo/contracts/orrery';

import { pctPoints, signedUsd, usd } from './format';
import { letterFigures, type LetterFigure, type Proof } from './model';
import { Num } from './num';

export function LetterPane({
  letter,
  missing,
  compact = false,
}: {
  letter: DailyLetter | null;
  missing: string | null;
  compact?: boolean;
}) {
  if (!letter) {
    return (
      <section>
        <h2 className="pane-title">Nightfall</h2>
        <p className="letter-body">No letter today (not stored)</p>
        <p className="meta">{missing ?? 'not_stored'}</p>
      </section>
    );
  }
  const figures = letterFigures(letter);
  if (compact) {
    return (
      <article>
        <h2 className="pane-title">Nightfall · {letter.session_date}</h2>
        <p className="voice">{excerpt(letter.body)}</p>
        <p><a href="/letter">Read the letter</a></p>
      </article>
    );
  }
  return (
    <article>
      <h2 className="pane-title">Nightfall · {letter.session_date}</h2>
      <p className="letter-body">{letter.body}</p>
      <div className="chrono-figures">
        {figures.map((figure) => (
          <Figure key={figure.key} figure={figure} letter={letter} />
        ))}
      </div>
      <p>
        <button type="button" className="quiet" onClick={() => { void shareLetter(letter, figures); }}>
          Share card
        </button>
      </p>
    </article>
  );
}

function Figure({ figure, letter }: { figure: LetterFigure; letter: DailyLetter }) {
  const proof: Proof = {
    label: figure.label,
    valueText: figureText(figure),
    table: 'daily_letter',
    row: `${letter.steward}:${letter.session_date}`,
    asOf: letter.published_at ?? letter.session_date,
    missing: figure.value === null ? 'not_stored' : null,
  };
  return (
    <p>
      <span className="meta">{figure.label}</span>
      <br />
      <Num proof={proof} />
    </p>
  );
}

function excerpt(body: string): string {
  const cut = body.slice(0, 180).trim();
  return body.length > 180 ? `${cut}…` : cut;
}

function figureText(figure: LetterFigure): string {
  if (figure.value === null) return 'NO SIGNAL';
  if (figure.format === 'pct') return pctPoints(figure.value, 1);
  if (figure.key === 'realized_pnl_day') return signedUsd(figure.value);
  return usd(figure.value);
}

async function shareLetter(letter: DailyLetter, figures: readonly LetterFigure[]) {
  const svg = shareCard(letter, figures);
  const file = new File([svg], `nightfall-${letter.session_date}.svg`, { type: 'image/svg+xml' });
  // SAFETY: canShare is part of Web Share Level 2. This DOM lib's Navigator type omits the files check we run before share().
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    await nav.share({ files: [file], title: `Nightfall ${letter.session_date}` });
    return;
  }
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function shareCard(letter: DailyLetter, figures: readonly LetterFigure[]): string {
  const lines = figures.map((figure, index) => {
    const y = 520 + index * 36;
    return `<text x="64" y="${String(y)}" fill="#8A93A6" font-family="Geist Mono, monospace" font-size="18">${escapeXml(figure.label)}  ${escapeXml(figureText(figure))}</text>`;
  }).join('');
  const body = escapeXml(letter.body).slice(0, 700);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <rect width="1080" height="1350" fill="#05060A"/>
  <text x="64" y="120" fill="#8A93A6" font-family="Geist, sans-serif" font-size="18" letter-spacing="4">NIGHTFALL ${escapeXml(letter.session_date)}</text>
  <text x="64" y="220" fill="#E8ECF4" font-family="Instrument Serif, serif" font-size="42">${body}</text>
  ${lines}
</svg>`;
}
function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
