'use client';

import type { RatchetStage, Traced } from '../../../lib/desk-v2/types';
import { Figure, type FigureProof } from '../figure/figure';
import { unsignedMoney } from '../figure/format';
import type { RatchetStep } from './model';
import styles from './lot.module.css';

type Props = {
  readonly steps: readonly RatchetStep[];
  readonly cost: Traced<number>;
  readonly mark: Traced<number>;
  readonly line: Traced<number>;
  readonly highWater: Traced<number>;
  readonly stage: Traced<RatchetStage>;
  readonly symbol: string;
  readonly onProof: (proof: FigureProof) => void;
};

const STATE_WORD = { done: 'done', live: 'live', ahead: 'ahead', no_signal: 'no signal' } as const;

function pctVsCost(price: number | null, cost: number | null): number | null {
  if (price === null || cost === null || cost === 0) return null;
  return (price / cost - 1) * 100;
}

/**
 * The exit plan as an instrument: one track measured from cost, with the line,
 * the mark, the stored high and the three ratchet triggers on it. The live step
 * is the stored ratchet_stage; nothing here guesses a stage from price.
 */
export function Ladder({ steps, cost, mark, line, highWater, stage, symbol, onProof }: Props) {
  const c = cost.value;
  const linePct = pctVsCost(line.value, c);
  const markPct = pctVsCost(mark.value, c);
  const highPct = pctVsCost(highWater.value, c);
  const known = [linePct, markPct, highPct, 0, 20].filter((value): value is number => value !== null);
  const lo = Math.min(...known) - 2;
  const hi = Math.max(...known) + 2;
  const at = (p: number) => ((p - lo) / (hi - lo)) * 100 + '%';
  const airFrom = linePct === null || markPct === null ? null : Math.min(linePct, markPct);
  const airTo = linePct === null || markPct === null ? null : Math.max(linePct, markPct);
  const span = hi - lo;
  const crowded = (p: number) => markPct !== null && Math.abs(p - markPct) / span < 0.07;
  const tone = markPct === null || linePct === null ? 'neutral' : markPct - linePct < 2 ? 'ember' : markPct >= 0 ? 'lumen' : 'neutral';

  return (
    <section className={styles.section} aria-label="What I'll do" data-region="exit-plan" data-stage={stage.value ?? 'no_signal'}>
      <p className={styles.kicker}>What I&apos;ll do</p>
      {c === null ? (
        <span className="v2-hatch-label">no signal</span>
      ) : (
        <div className={styles.ladder} aria-hidden="true">
          <div className={styles.track} />
          {airFrom !== null && airTo !== null ? (
            <div className={styles.air} data-tone={tone} style={{ left: at(airFrom), width: 'calc(' + at(airTo) + ' - ' + at(airFrom) + ')' }} />
          ) : null}
          {[0, 8, 12, 20].map((p) => (
            <span key={p} className={styles.rung} style={{ left: at(p) }} data-rung={p}>
              <i />
              {crowded(p) ? null : <em>{p === 0 ? 'cost' : '+' + String(p)}</em>}
            </span>
          ))}
          {linePct === null ? null : (
            <span className={styles.lineMark} style={{ left: at(linePct) }}>
              <i />
              <em>line</em>
            </span>
          )}
          {highPct === null ? null : (
            <span className={styles.highMark} style={{ left: at(highPct) }} title="Stored high since entry">
              <i />
            </span>
          )}
          {markPct === null ? null : (
            <span className={styles.markDot} data-tone={tone} style={{ left: at(markPct) }}>
              <i />
              <em>mark</em>
            </span>
          )}
        </div>
      )}
      <ol className={styles.steps}>
        {steps.map((step) => (
          <li key={step.id} className={styles.step} data-state={step.state} data-step={step.id}>
            <span className={styles.stepDot} aria-hidden="true" />
            <span className={styles.stepText}>
              <span className={styles.stepTitle}>
                {step.title}
                <span className={styles.stepState}>{STATE_WORD[step.state]}</span>
              </span>
              <span className={styles.stepRule}>{step.rule}</span>
            </span>
            {step.price === null ? <span className={styles.stepGone}>replaced</span> : <Figure
              id={symbol + '-' + step.id}
              text={step.price.value === null ? null : unsignedMoney(step.price.value)}
              tone={step.state === 'live' ? 'primary' : 'neutral'}
              size="body"
              trace={step.price}
              label={step.title + ' price'}
              onProof={onProof}
            />}
          </li>
        ))}
      </ol>
    </section>
  );
}
