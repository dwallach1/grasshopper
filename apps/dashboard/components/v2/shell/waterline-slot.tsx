import { plainPercentTrimmed } from '../figure/format';
import { cssVars } from './css-var';
import type { FilamentView } from './home-model';

const LINE = 62;

type Band = { top: number; size: number };

function band(signed: number): Band {
  if (signed >= 0) {
    const size = signed * LINE;
    return { top: LINE - size, size };
  }
  const size = Math.min(Math.abs(signed) * (100 - LINE), 100 - LINE);
  return { top: LINE, size };
}

/**
 * Composition stand-in for the Waterline.
 * TODO(WS2): replace this module with components/v2/waterline (canvas, labels, table).
 * Heights, order, and temperatures are the stored distances. Text stays HTML.
 */
export function WaterlineSlot({
  filaments,
  summary,
  focus,
  onFocus,
}: {
  filaments: readonly FilamentView[];
  summary: string;
  focus: number;
  onFocus: (index: number) => void;
}) {
  return (
    <section id="waterline" className="v2-waterline v2-bleed" aria-label={summary}>
      <div className="v2-sea" data-focus={String(focus)}>
        <div className="v2-line" />
        {filaments.map((filament) => {
          const x = ((filament.slot + 0.5) / filaments.length) * 100;
          if (filament.distancePct === null) {
            return (
              <div
                key={filament.symbol}
                className="v2-filament v2-filament-missing"
                style={{ left: `${x}%` }}
                data-focus={focus === filament.slot ? 'true' : 'false'}
              />
            );
          }
          const now = band(filament.height);
          const prev = filament.prevHeight === null ? null : band(filament.prevHeight);
          const cost = filament.costHeight === null ? null : band(filament.costHeight);
          const wake = prev === null ? null : between(now.top, prev.top);
          return (
            <div key={filament.symbol}>
              {filament.breath ? (
                <div className="v2-stain" style={{ left: `${x}%` }} />
              ) : null}
              {filament.costBelow && cost ? (
                <div
                  className="v2-locked"
                  style={{ left: `${x}%`, top: `${LINE}%`, height: `${cost.size}%`, width: `${filament.widthPx}px` }}
                />
              ) : null}
              {wake && wake.size > 0.4 ? (
                <div
                  className="v2-wake"
                  style={{
                    left: `${x}%`,
                    top: `${wake.top}%`,
                    height: `${wake.size}%`,
                    width: `${Math.max(1, filament.widthPx - 0.5)}px`,
                    ...cssVars([['--ink', `var(--${ink(filament.temperature)})`]]),
                  }}
                />
              ) : null}
              <div
                className="v2-reflect"
                style={{
                  left: `${x}%`,
                  top: `${LINE}%`,
                  height: `${now.size * 0.7}%`,
                  width: `${filament.widthPx}px`,
                  ...cssVars([['--ink', `var(--${ink(filament.temperature)})`]]),
                }}
              />
              <div
                className="v2-filament"
                data-focus={focus === filament.slot ? 'true' : 'false'}
                data-breath={filament.breath ? 'true' : 'false'}
                style={{
                  left: `${x}%`,
                  top: `${now.top}%`,
                  height: `${Math.max(now.size, 0.6)}%`,
                  width: `${filament.widthPx}px`,
                  ...cssVars([['--ink', `var(--${ink(filament.temperature)})`]]),
                }}
              >
                <span className="v2-tip" data-breath={filament.breath ? 'true' : 'false'} />
                {filament.capped ? <span className="v2-cap">⌃</span> : null}
              </div>
              {filament.stage !== 'none' ? (
                <div
                  className={`v2-stage v2-stage-${filament.stage}`}
                  style={{ left: `${x}%` }}
                />
              ) : null}
              {cost && !filament.costBelow && cost.top >= now.top && cost.top <= LINE ? (
                <div className="v2-cost" style={{ left: `${x}%`, top: `${cost.top}%` }} />
              ) : null}
              {filament.gateDays !== null ? (
                <div
                  className="v2-gate"
                  data-seat={filament.gateSeat ? 'true' : 'false'}
                  style={{ left: `${x}%`, top: `${Math.max(now.top - 7, 2)}%` }}
                >
                  <span>{filament.gateDays}d</span>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="v2-labels" role="list">
        {filaments.map((filament) => (
          <button
            key={filament.symbol}
            id={`lot-${filament.symbol}`}
            type="button"
            className="v2-lot"
            data-focus={focus === filament.slot ? 'true' : 'false'}
            role="listitem"
            onFocus={() => onFocus(filament.slot)}
          >
            <span className="v2-ticker">{filament.symbol}</span>
            {filament.distancePct === null ? (
              <span className="v2-hatch-label">no signal</span>
            ) : (
              <span className={`v2-pct v2-ink-${filament.temperature}`}>
                {plainPercentTrimmed(filament.distancePct)}
              </span>
            )}
          </button>
        ))}
      </div>
      <table className="v2-sr">
        <caption>{summary}</caption>
        <thead>
          <tr>
            <th>Symbol</th>
            <th>Percent to line</th>
            <th>Stage</th>
          </tr>
        </thead>
        <tbody>
          {filaments.map((filament) => (
            <tr key={filament.symbol}>
              <td>{filament.symbol}</td>
              <td>{filament.distancePct === null ? 'no signal' : plainPercentTrimmed(filament.distancePct)}</td>
              <td>{filament.stage}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function between(a: number, b: number): Band {
  return { top: Math.min(a, b), size: Math.abs(a - b) };
}

function ink(temperature: FilamentView['temperature']): string {
  if (temperature === 'neutral') return 'neutral-tip';
  if (temperature === 'ember') return 'ember';
  if (temperature === 'signal') return 'signal';
  return 'lumen';
}
