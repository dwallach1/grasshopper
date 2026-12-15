import type { LetterModel, LetterStrand } from './model';
import { shareFigures } from './model';

/**
 * The 1200×630 share card. Inline styles and flex only, so the same element
 * renders in next/og (Satori) and in tests. Hex values are the sRGB fallbacks
 * of the v2 tokens (Satori has no oklch or CSS variables). Every number is a
 * LetterFigure from the same model the letter page prints.
 */

export const CARD = { width: 1200, height: 630 } as const;

const C = {
  abyss: '#030509',
  sea: '#070a10',
  text1: '#eff2f5',
  text2: '#a7abb1',
  text3: '#777d83',
  hair: 'rgba(255,255,255,0.10)',
  lumen: '#b6f1f8',
  neutral: '#dcd7c9',
  ember: '#fda856',
  hot: '#fd7933',
  signal: '#f84c45',
} as const;

const TIP = { lumen: C.lumen, neutral: C.neutral, ember: C.ember, hot: C.hot, signal: C.signal } as const;

const TONE_TEXT = { primary: C.text1, ember: C.ember, lumen: C.lumen, neutral: C.text2 } as const;

const WATER_Y = 548;
const RISE = 112;

function height(distance: number | null): number {
  if (distance === null) return 0;
  const d = Math.max(0, Math.min(distance, 12));
  return Math.max(6, (RISE * Math.log1p(d)) / Math.log1p(12));
}

function Strand({ strand, x }: { readonly strand: LetterStrand; readonly x: number }) {
  const h = height(strand.distance);
  const color = TIP[strand.tone];
  const missing = strand.distance === null;
  return (
    <div style={{ position: 'absolute', left: x - 40, top: WATER_Y - RISE - 20, width: 80, height: RISE + 64, display: 'flex' }}>
      {missing ? (
        <div style={{ position: 'absolute', left: 36, top: 20, width: 8, height: RISE, display: 'flex', backgroundImage: 'repeating-linear-gradient(135deg, rgba(255,255,255,0.14) 0px, rgba(255,255,255,0.14) 1px, transparent 1px, transparent 5px)' }} />
      ) : (
        <div style={{ position: 'absolute', left: 39, top: 20 + RISE - h, width: 2, height: h, display: 'flex', backgroundImage: 'linear-gradient(to top, rgba(255,255,255,0.05), ' + color + ')', boxShadow: '0 0 12px ' + color }} />
      )}
      {missing ? null : (
        <div style={{ position: 'absolute', left: 35, top: 16 + RISE - h, width: 10, height: 10, borderRadius: 5, display: 'flex', backgroundColor: color, boxShadow: '0 0 18px 2px ' + color }} />
      )}
      <div style={{ position: 'absolute', left: 0, top: RISE + 34, width: 80, display: 'flex', justifyContent: 'center', fontFamily: 'Geist Mono', fontSize: 15, letterSpacing: 1, color: strand.tone === 'ember' || strand.tone === 'hot' ? C.ember : C.text2 }}>
        {strand.symbol}
      </div>
    </div>
  );
}

export function ShareCard({ model }: { readonly model: LetterModel }) {
  const figures = shareFigures(model);
  const nav = figures.find((figure) => figure.key === 'nav');
  const rest = figures.filter((figure) => figure.key !== 'nav');
  const strands = model.strands.slice(0, 12);
  const pitch = strands.length === 0 ? 0 : 1072 / strands.length;
  const nearest = strands[0];
  const stain = nearest !== undefined && nearest.distance !== null && nearest.distance < 2;
  return (
    <div
      data-share-card={model.date}
      style={{
        width: CARD.width,
        height: CARD.height,
        display: 'flex',
        position: 'relative',
        backgroundColor: C.abyss,
        backgroundImage: 'linear-gradient(to bottom, ' + C.abyss + ' 0%, ' + C.sea + ' 86%, ' + C.abyss + ' 87%)',
        color: C.text1,
        fontFamily: 'Geist',
      }}
    >
      <div style={{ position: 'absolute', left: 64, top: 56, right: 64, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div style={{ display: 'flex', fontFamily: 'Geist Mono', fontSize: 17, letterSpacing: 2.4, color: C.text2 }}>
          {'LETTER · ' + model.dateLabel.toUpperCase()}
        </div>
        <div style={{ display: 'flex', fontFamily: 'Instrument Serif', fontSize: 30, color: C.text1 }}>{model.steward.toUpperCase()}</div>
      </div>
      <div style={{ position: 'absolute', left: 58, top: 100, display: 'flex', flexDirection: 'column' }}>
        <div data-figure="nav" style={{ display: 'flex', fontFamily: 'Geist Mono', fontSize: 132, letterSpacing: -7, lineHeight: 1, color: nav?.text === null || nav === undefined ? C.text3 : C.text1 }}>
          {nav?.text ?? 'NO SIGNAL'}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 64, top: 268, right: 64, display: 'flex', justifyContent: 'space-between' }}>
        {rest.map((figure) => (
          <div key={figure.key} style={{ display: 'flex', flexDirection: 'column' }}>
            <div data-figure={figure.key} style={{ display: 'flex', fontFamily: 'Geist Mono', fontSize: 32, letterSpacing: -0.8, color: figure.text === null ? C.text3 : TONE_TEXT[figure.tone] }}>
              {figure.text ?? 'NO SIGNAL'}
            </div>
            <div style={{ display: 'flex', marginTop: 6, fontSize: 18, color: C.text2 }}>{figure.label}</div>
          </div>
        ))}
      </div>
      {stain ? (
        <div style={{ position: 'absolute', left: 64 + pitch / 2 - 48, top: WATER_Y - 2, width: 96, height: 4, borderRadius: 48, display: 'flex', backgroundColor: 'rgba(253,168,86,0.16)', boxShadow: '0 0 40px 22px rgba(253,168,86,0.18)' }} />
      ) : null}
      <div style={{ position: 'absolute', left: 0, top: WATER_Y, width: CARD.width, height: 1, display: 'flex', backgroundColor: 'rgba(239,242,245,0.72)', boxShadow: '0 0 14px rgba(89,228,243,0.45)' }} />
      {strands.map((strand, index) => (
        <Strand key={strand.symbol} strand={strand} x={64 + pitch * index + pitch / 2} />
      ))}
      <div style={{ position: 'absolute', left: 64, bottom: 26, right: 64, display: 'flex', justifyContent: 'space-between', fontFamily: 'Geist Mono', fontSize: 13, letterSpacing: 1.6, color: C.text3 }}>
        <div style={{ display: 'flex' }}>DISTANCE TO THE LINE · NEAREST LEFT</div>
        <div style={{ display: 'flex' }}>EVERY FIGURE IS A STORED VALUE</div>
      </div>
    </div>
  );
}
