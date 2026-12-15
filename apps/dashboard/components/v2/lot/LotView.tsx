'use client';

import { useCallback, useState, useSyncExternalStore, type ReactNode } from 'react';

import { missing } from '../../../lib/desk-v2/trace';
import type { Traced } from '../../../lib/desk-v2/types';
import { Figure, proofOf, useHold, type FigureProof } from '../figure/figure';
import { pacificDate, pacificStamp, plainPercent, signedMoney, signedPercent, unsignedMoney } from '../figure/format';
import { TruthCard } from '../figure/truth-card';
import type { FigureTone } from '../shell/view';
import { VoiceList } from '../voice/Voice';
import { Ladder } from './Ladder';
import type { ClosedLotPage, LotFill, LotPage, LotPass, OpenLotPage } from './model';
import styles from './lot.module.css';
import { Thread } from './Thread';
import { toneOf, type Tone } from './thread-layout';

export type LotContext = {
  readonly steward: string;
  readonly last4: string | null;
  readonly lightAge: string | null;
  readonly marketOpen: boolean;
};

const WIDE = '(min-width: 1080px)';

function subscribeWide(onChange: () => void): () => void {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);
}

const STAGE_WORD = { none: 'no ratchet yet', cost: 'line at cost', trail: 'trailing', half_sold: 'half sold' } as const;

const FIGURE_TONE = { lumen: 'lumen', neutral: 'primary', ember: 'ember', hot: 'ember', signal: 'ember' } satisfies Record<Tone, FigureTone>;

function money(trace: Traced<number>): string | null {
  return trace.value === null ? null : unsignedMoney(trace.value);
}

export type LotViewProps = {
  readonly page: LotPage;
  readonly context: LotContext;
  /** Inside the home's lot sheet: no page chrome, no back link (the sheet owns both). */
  readonly embedded?: boolean;
  /** Shown beside the identity: the live read state of the page payload. */
  readonly status?: ReactNode;
};

export function LotView({ page, context, embedded = false, status }: LotViewProps) {
  const [proof, setProof] = useState<FigureProof | null>(null);
  const close = useCallback(() => setProof(null), []);
  const wide = useWide();
  const body = page.state === 'open' ? (
    <OpenLot page={page} context={context} wide={wide} onProof={setProof} />
  ) : (
    <ClosedLot page={page} wide={wide} onProof={setProof} />
  );
  return (
    <>
      {embedded ? (
        <div className={styles.page} data-embedded="true" data-lot-state={page.state} data-symbol-page={page.symbol}>
          {body}
        </div>
      ) : (
        <main className={styles.page} data-lot-state={page.state} data-symbol-page={page.symbol}>
          <nav className={styles.top} aria-label="Lot">
            <a className={styles.back} href="/v2">
              <span aria-hidden="true">‹</span> Book
            </a>
            <span className={styles.identity}>
              {context.steward}
              {context.last4 === null ? null : <span> · {context.last4}</span>}
              {status}
            </span>
          </nav>
          {body}
        </main>
      )}
      {proof === null ? null : <TruthCard proof={proof} lightAge={context.lightAge} onClose={close} />}
    </>
  );
}

function OpenLot({ page, context, wide, onProof }: { readonly page: OpenLotPage; readonly context: LotContext; readonly wide: boolean; readonly onProof: (proof: FigureProof) => void }) {
  const lot = page.lot;
  const d = lot.distancePct.value;
  const tone = toneOf(d);
  const last = page.history.at(-1);
  const stage = lot.stage.value;
  const liveLine = lot.liveLine.value;
  const lineMovedAfter = liveLine !== null && lot.line.value !== null && Math.abs(liveLine - lot.line.value) > 0.005;
  const weight = lot.weight.value === null ? null : { ...lot.weight, value: lot.weight.value * 100 };
  return (
    <div className={styles.layout}>
      <section className={styles.heroCol}>
        <header className={styles.head}>
          <div className={styles.titleRow}>
            <h1 className={styles.symbol}>{page.symbol}</h1>
            {stage === null ? <span className="v2-hatch-label">stage no signal</span> : <span className={styles.chip} data-stage={stage}>{STAGE_WORD[stage]}</span>}
            <Earnings page={page} />
          </div>
          <div className={styles.heroLine} data-region="distance" data-tone={tone}>
            <Figure
              id={page.symbol + '-distance'}
              text={d === null ? null : plainPercent(d)}
              tone={FIGURE_TONE[tone]}
              size="display"
              trace={lot.distancePct}
              label={page.symbol + ' distance to its line'}
              onProof={onProof}
            />
            <span className={styles.heroWords}>{d !== null && d < 0 ? 'under its line' : 'above its line'}</span>
          </div>
          <p className={styles.heroSub}>
            {last === undefined ? 'no stored session' : 'at the ' + pacificDate(last.session) + ' close'}
            {last !== undefined && last.low.value !== null && last.lowDistance !== null ? (
              <>
                <span className={styles.sep} aria-hidden="true">·</span>
                <span className={styles.lowPhrase}>
                  session low{' '}
                  <Figure id={page.symbol + '-low'} text={money(last.low)} tone="neutral" size="body" trace={last.low} label="session low" onProof={onProof} />{' '}
                  was {plainPercent(last.lowDistance)} above
                </span>
              </>
            ) : null}
          </p>
          {lineMovedAfter ? (
            <p className={styles.liveLine} data-region="live-line">
              <span className={styles.liveDot} aria-hidden="true" />
              <span>
                Line raised to{' '}
                <Figure id={page.symbol + '-live-line'} text={money(lot.liveLine)} tone="primary" size="body" trace={lot.liveLine} label="live line" onProof={onProof} />{' '}
                after the close
                {page.liveDistance.value === null ? null : (
                  <>
                    {' '}·{' '}
                    <Figure id={page.symbol + '-live-distance'} text={plainPercent(page.liveDistance.value)} tone="primary" size="body" trace={page.liveDistance} label="distance to live line" onProof={onProof} /> from the book mark
                  </>
                )}
              </span>
            </p>
          ) : null}
        </header>

        <Thread
          symbol={page.symbol}
          history={page.history}
          costPct={lot.costPct}
          cost={page.entryCost}
          line={lot.line}
          height={wide ? 460 : 300}
          wide={wide}
          onProof={onProof}
        />

        <dl className={styles.figures} data-region="lot-figures">
          <Cell label="Mark" id="mark" text={money(lot.mark)} trace={lot.mark} symbol={page.symbol} onProof={onProof} />
          <Cell label="Line" id="line" text={money(lot.line)} trace={lot.line} symbol={page.symbol} onProof={onProof} />
          <Cell label="Cost" id="cost" text={money(page.entryCost)} trace={page.entryCost} symbol={page.symbol} onProof={onProof} />
          <Cell
            label="Open P/L"
            id="pnl"
            text={lot.pnl.value === null ? null : signedMoney(lot.pnl.value)}
            tone={lot.pnl.value === null ? 'neutral' : lot.pnl.value < 0 ? 'ember' : 'lumen'}
            trace={lot.pnl}
            symbol={page.symbol}
            onProof={onProof}
          />
          <Cell label="Shares" id="qty" text={lot.quantity.value === null ? null : lot.quantity.value.toFixed(6)} trace={lot.quantity} symbol={page.symbol} onProof={onProof} />
          <Cell label="At risk to line" id="risk" text={money(lot.riskToStop)} trace={lot.riskToStop} symbol={page.symbol} onProof={onProof} />
          <Cell label="High since entry" id="high" text={money(page.highWater)} trace={page.highWater} symbol={page.symbol} onProof={onProof} />
          <Cell label="Weight" id="weight" text={weight === null || weight.value === null ? null : plainPercent(weight.value)} trace={weight ?? lot.weight} symbol={page.symbol} onProof={onProof} />
        </dl>
      </section>

      <aside className={styles.side}>
        <Why page={page} onProof={onProof} />
        <Ladder steps={page.ratchet} cost={page.entryCost} mark={lot.mark} line={lot.line} highWater={page.highWater} stage={lot.stage} symbol={page.symbol} onProof={onProof} />
        <VoiceList rows={page.words} onProof={onProof} revealFirst={context.marketOpen} />
        <Fills fills={page.fills} openedAt={page.openedAt} symbol={page.symbol} onProof={onProof} />
        <Passes passes={page.passes} symbol={page.symbol} onProof={onProof} />
      </aside>
    </div>
  );
}

function Earnings({ page }: { readonly page: OpenLotPage }) {
  const next = page.earnings.next.value;
  if (next !== null) {
    return (
      <span className={styles.chip} data-gate="true" title="Next stored report date">
        ◇ reports {pacificDate(next)}
        {page.earnings.nextTiming === null ? '' : ' ' + page.earnings.nextTiming}
      </span>
    );
  }
  const last = page.earnings.last.value;
  if (last !== null) {
    return <span className={styles.chipDim}>reported {pacificDate(last)}{page.earnings.lastTiming === null ? '' : ' ' + page.earnings.lastTiming}</span>;
  }
  return <span className="v2-hatch-label">earnings no signal</span>;
}

function Cell({
  label,
  id,
  text,
  trace,
  symbol,
  tone = 'primary',
  onProof,
}: {
  readonly label: string;
  readonly id: string;
  readonly text: string | null;
  readonly trace: Traced<number>;
  readonly symbol: string;
  readonly tone?: FigureTone;
  readonly onProof: (proof: FigureProof) => void;
}) {
  return (
    <div className={styles.cell} data-figure={id}>
      <dt>{label}</dt>
      <dd>
        <Figure id={symbol + '-' + id} text={text} tone={tone} size="body" trace={trace} label={symbol + ' ' + label} onProof={onProof} />
      </dd>
    </div>
  );
}

function Proved({ trace, className, children, onProof }: { readonly trace: Traced<string>; readonly className: string; readonly children: React.ReactNode; readonly onProof: (proof: FigureProof) => void }) {
  const hold = useHold(() => onProof(proofOf(trace.row_id ?? 'text', trace, trace.value ?? undefined)));
  return (
    <button type="button" className={className} {...hold}>
      {children}
    </button>
  );
}

function Why({ page, onProof }: { readonly page: OpenLotPage; readonly onProof: (proof: FigureProof) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={styles.section} aria-label="Why" data-region="why">
      <p className={styles.kicker}>Why</p>
      {page.thesisName.value === null ? (
        <span className="v2-hatch-label">thesis no signal</span>
      ) : (
        <Proved trace={page.thesisName} className={styles.thesis} onProof={onProof}>{page.thesisName.value}</Proved>
      )}
      {page.entryReason.value === null ? (
        <p className={styles.missingRow}>
          <span className="v2-hatch-label">no signal</span> <span>no stored entry decision for this lot</span>
        </p>
      ) : (
        <Proved trace={page.entryReason} className={styles.reason} onProof={onProof}>{page.entryReason.value}</Proved>
      )}
      <div className={styles.lineWhy}>
        <p className={styles.miniKicker}>
          The line
          {page.lineKind.value === null ? null : <span className={styles.lineKind}>{page.lineKind.value}</span>}
        </p>
        {page.lineReason.value === null ? (
          <span className="v2-hatch-label">no signal</span>
        ) : (
          <>
            <p className={open ? styles.note : styles.noteClamped}>{page.lineReason.value}</p>
            <button type="button" className={styles.more} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
              {open ? 'Less' : 'Full note'}
            </button>
          </>
        )}
      </div>
      {page.falsifier.value === null ? null : (
        <div className={styles.lineWhy}>
          <p className={styles.miniKicker}>Wrong if</p>
          <Proved trace={page.falsifier} className={styles.note} onProof={onProof}>{page.falsifier.value}</Proved>
        </div>
      )}
    </section>
  );
}

function Fills({ fills, openedAt, symbol, onProof }: { readonly fills: readonly LotFill[]; readonly openedAt: Traced<string>; readonly symbol: string; readonly onProof: (proof: FigureProof) => void }) {
  return (
    <section className={styles.section} aria-label="Fills" data-region="fills">
      <p className={styles.kicker}>Fills</p>
      {fills.length === 0 ? (
        <p className={styles.missingRow}>
          <span className="v2-hatch-label">no signal</span>
          <span>{openedAt.value === null ? 'no stored fill' : 'opened ' + pacificStamp(openedAt.value) + ', fill not in the stored log'}</span>
        </p>
      ) : (
        <ul className={styles.fills}>
          {fills.map((fill) => (
            <li key={fill.id} data-fill={fill.id}>
              <span className={styles.fillSide} data-side={fill.side}>{fill.side === 'buy' ? 'Bought' : fill.side === 'sell' ? 'Sold' : fill.side}</span>
              <Figure id={symbol + '-fill-qty-' + fill.id} text={fill.quantity.value === null ? null : String(fill.quantity.value)} tone="primary" size="body" trace={fill.quantity} label="fill quantity" onProof={onProof} />
              <span className={styles.at}>@</span>
              <Figure id={symbol + '-fill-px-' + fill.id} text={fill.price.value === null ? null : unsignedMoney(fill.price.value)} tone="primary" size="body" trace={fill.price} label="fill price" onProof={onProof} />
              <time dateTime={fill.at} className={styles.fillTime}>{pacificStamp(fill.at)}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Passes({ passes, symbol, onProof }: { readonly passes: readonly LotPass[]; readonly symbol: string; readonly onProof: (proof: FigureProof) => void }) {
  if (passes.length === 0) return null;
  return (
    <section className={styles.section} aria-label="Passes" data-region="passes">
      <p className={styles.kicker}>Passes · ghost threads</p>
      {passes.map((pass) => (
        <Ghost key={pass.id} pass={pass} symbol={symbol} onProof={onProof} />
      ))}
    </section>
  );
}

function Ghost({ pass, symbol, onProof }: { readonly pass: LotPass; readonly symbol: string; readonly onProof: (proof: FigureProof) => void }) {
  const base = pass.price.value;
  const pts = [{ sessions: 0, price: base }, ...pass.marks.map((mark) => ({ sessions: mark.sessions, price: mark.close.value }))].filter(
    (point): point is { sessions: number; price: number } => point.price !== null,
  );
  const lastMark = pass.marks.at(-1);
  const lastClose = lastMark?.close.value ?? null;
  const move = base === null || lastClose === null || base === 0 ? null : (lastClose / base - 1) * 100;
  const maxS = Math.max(5, ...pts.map((point) => point.sessions));
  const prices = pts.map((point) => point.price);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const W = 300;
  const H = 52;
  const px = (s: number) => 8 + ((W - 16) * s) / maxS;
  const py = (p: number) => (hi === lo ? H / 2 : 8 + ((H - 16) * (hi - p)) / (hi - lo));
  const path = pts.map((point, index) => (index === 0 ? 'M' : 'L') + px(point.sessions).toFixed(1) + ' ' + py(point.price).toFixed(1)).join(' ');
  return (
    <article className={styles.ghost} data-pass={pass.id}>
      <svg className={styles.ghostSvg} viewBox={'0 0 ' + String(W) + ' ' + String(H)} preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" x2={W} y1={base === null ? H / 2 : py(base)} y2={base === null ? H / 2 : py(base)} className={styles.ghostBase} />
        {pts.length > 1 ? <path d={path} className={styles.ghostPath} /> : null}
        {pts.map((point) => (
          <circle key={point.sessions} cx={px(point.sessions)} cy={py(point.price)} r="2.2" className={styles.ghostDot} />
        ))}
      </svg>
      <p className={styles.ghostLine}>
        <span>Passed {pacificDate(pass.at.slice(0, 10))} at</span>
        <Figure id={symbol + '-pass-' + pass.id} text={base === null ? null : unsignedMoney(base)} tone="neutral" size="body" trace={pass.price} label="price when passed" onProof={onProof} />
        {lastMark === undefined ? (
          <span className="v2-hatch-label">later marks no signal</span>
        ) : (
          <>
            <span>· {lastMark.sessions} sessions later</span>
            <Figure id={symbol + '-pass-close-' + pass.id} text={lastClose === null ? null : unsignedMoney(lastClose)} tone="neutral" size="body" trace={lastMark.close} label="later close" onProof={onProof} />
            {move === null ? null : <span className={styles.ghostMove}>{signedPercent(move)}</span>}
          </>
        )}
      </p>
      {pass.reason.value === null ? null : <p className={styles.ghostReason}>{pass.reason.value}</p>}
    </article>
  );
}

function ClosedLot({ page, wide, onProof }: { readonly page: ClosedLotPage; readonly wide: boolean; readonly onProof: (proof: FigureProof) => void }) {
  const closedAt = page.closedAt.value;
  const empty = missing<number>(null, null, 'closed_lot');
  return (
    <div className={styles.layout}>
      <section className={styles.heroCol}>
        <header className={styles.head}>
          <div className={styles.titleRow}>
            <h1 className={styles.symbol}>{page.symbol}</h1>
            <span className={styles.chipDim} data-closed="true">closed</span>
          </div>
          <p className={styles.closedLine}>
            {closedAt === null ? 'Closed' : 'Closed ' + pacificDate(closedAt.slice(0, 10))}. Not on the book; nothing here is live.
          </p>
          {page.thesisName.value === null ? null : <p className={styles.heroSub}>{page.thesisName.value}</p>}
        </header>
        <Thread symbol={page.symbol} history={page.history} costPct={empty} cost={empty} line={empty} height={wide ? 360 : 240} wide={wide} closed onProof={onProof} />
        <p className={styles.closedNote}>Stored distance to its line, session by session, while it was held.</p>
      </section>
      <aside className={styles.side}>
        <VoiceList rows={page.words} onProof={onProof} />
        <Fills fills={page.fills} openedAt={page.openedAt} symbol={page.symbol} onProof={onProof} />
      </aside>
    </div>
  );
}
