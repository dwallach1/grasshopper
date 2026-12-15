'use client';

import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent } from 'react';
import { useRouter } from 'next/navigation';

import type { LookDiff } from '../../../lib/desk-v2/look';
import type { HomeModel, LotModel, RuleLamp, SinceSummary, Traced, VoiceRow, WaterlineInput } from '../../../lib/desk-v2/types';
import { Figure, proofOf, useHold, type FigureProof } from '../figure/figure';
import { signedMoney, unsignedMoney } from '../figure/format';
import { TruthCard } from '../figure/truth-card';
import { Island } from '../island/island';
import { LiveStatus } from '../live/LiveStatus';
import { pathSegment } from '../live/location';
import type { LiveState } from '../live/use-live';
import { Waterline } from '../waterline';
import { clockLabel, homeView, type HomeView, type SpyView } from './view';

const LotSheet = lazy(() => import('../sheet/LotSheet'));

const WIDE = '(min-width: 1080px)';
type SheetState = { readonly symbol: string; readonly fromY: number | null };

/** Viewport y of the horizon: the Waterline's water starts about 74% down its picture. */
function horizonY(): number | null {
  const figure = document.querySelector<HTMLElement>('#waterline [role="img"]');
  if (figure === null) return null;
  const rect = figure.getBoundingClientRect();
  return Math.round(rect.top + rect.height * 0.74);
}

function plainClick(event: ReactMouseEvent): boolean {
  return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0);
}

function subscribeWide(onChange: () => void): () => void {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);
}

export type WaterlineHomeProps = {
  readonly home: HomeModel;
  readonly steward: string;
  /** First stored book_daily session (YYYY-MM-DD). */
  readonly firstSession: string | null;
  /** Where the numbers came from: the static snapshot, a live read, or a failed read (snapshot kept). */
  readonly liveState?: LiveState;
  /** Client-side diff against this browser's last look. Null when there is no prior look or no live read yet. */
  readonly diff?: LookDiff | null;
};

export function WaterlineHome({ home, steward, firstSession, liveState = 'live', diff = null }: WaterlineHomeProps) {
  const router = useRouter();
  const wide = useWide();
  const view = homeView(home, { steward, firstSession });
  const [proof, setProof] = useState<FigureProof | null>(null);
  const [command, setCommand] = useState(false);
  const [query, setQuery] = useState('');
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const closeProof = useCallback(() => setProof(null), []);

  // the lot sheet owns /lot/SYMBOL in the address bar while it is up; Back sinks it
  // pushed: this page put /lot/SYMBOL on the history stack, so closing is Back
  const pushed = useRef(false);
  useEffect(() => {
    const onPop = () => {
      const symbol = pathSegment(window.location.pathname, 'lot');
      pushed.current = symbol !== null;
      setSheet(symbol === null ? null : { symbol, fromY: horizonY() });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openSheet = useCallback((symbol: string) => {
    setCommand(false);
    setProof(null);
    setSheet({ symbol, fromY: horizonY() });
    // keep the router's own state entry; v2Sheet only marks the entry for debugging
    window.history.pushState({ ...window.history.state, v2Sheet: symbol }, '', '/lot/' + encodeURIComponent(symbol));
    pushed.current = true;
  }, []);

  const closeSheet = useCallback(() => {
    if (pushed.current) window.history.back();
    else setSheet(null);
  }, []);

  useEffect(() => {
    const root = document.querySelector('.v2-root');
    function markKeyboard() {
      root?.setAttribute('data-modality', 'keyboard');
    }
    function markPointer() {
      root?.setAttribute('data-modality', 'pointer');
    }
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        markKeyboard();
        setCommand((open) => !open);
        return;
      }
      if (event.key === 'Escape') {
        markKeyboard();
        setCommand(false);
        setProof(null);
        return;
      }
      if (typing) return;
      if (event.key === 'j' || event.key === 'k') {
        // J/K walk the filaments; the Waterline owns focus once it has it.
        const figure = document.querySelector<HTMLElement>('#waterline [role="img"]');
        if (figure !== null && document.activeElement !== figure) {
          markKeyboard();
          figure.focus();
        }
      } else if (event.key === 'g') {
        markKeyboard();
        armGo(event, router);
      }
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', markPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', markPointer);
    };
  }, [router]);

  const strands = home.waterline;
  const matches = strands.filter((strand) => strand.symbol.toLowerCase().includes(query.trim().toLowerCase()));
  const openStrand = (symbol: string) => {
    if (strands.some((item) => item.symbol === symbol)) openSheet(symbol);
  };
  const sheetLot = sheet === null ? null : home.lots.find((lot) => lot.symbol === sheet.symbol) ?? null;

  return (
    <div className="v2-live-scope" data-live-state={liveState} data-sheet={sheet === null ? undefined : 'open'}>
      <div className="v2-frame">
        <nav className="v2-rail" aria-label="Desk" data-region="rail">
          <span className="v2-mark" aria-hidden="true"><i /></span>
          <a href="/v2" aria-current="page" aria-label="Home"><span className="v2-ico v2-ico-home" /></a>
          <a href="/tide?ui=v2" aria-label="Tide"><span className="v2-ico v2-ico-tide" /></a>
          <a href="/mind?ui=v2" aria-label="Mind"><span className="v2-ico v2-ico-mind" /></a>
          <button type="button" aria-label="Command" onClick={() => setCommand(true)}><span className="v2-ico v2-ico-cmd" /></button>
        </nav>
        <main className="v2-main">
          <header className="v2-identity">
            <span>{view.steward}</span>
            {view.last4 === null ? null : (
              <>
                <span className="v2-dot" aria-hidden="true" />
                <span>{view.last4}</span>
              </>
            )}
            <span className="v2-identity-age">
              <span>{view.status}</span>
              <span className="v2-ring" aria-hidden="true" />
              {view.lightAge === null ? <span className="v2-hatch-label">no signal</span> : <span>{view.lightAge}</span>}
              <LiveStatus state={liveState} generatedAt={home.generatedAt} />
            </span>
          </header>
          <div className="v2-island-slot">
            <Island items={home.island} lightX={view.nearestX} />
          </div>
          <section className="v2-nav-block" aria-label="Net asset value">
            <div data-region="nav">
              <Figure
                id={view.nav.id}
                text={view.nav.text}
                tone={view.nav.tone}
                size="display"
                trace={view.nav.trace}
                label={`Net asset value ${view.nav.text ?? ''}`}
                onProof={setProof}
              />
            </div>
            <Subline view={view} onProof={setProof} />
          </section>
          <section id="waterline" className="v2-waterline" data-region="waterline" aria-label="Distance to the line">
            <Waterline
              key={wide ? 'desk' : 'phone'}
              lots={strands}
              height={wide ? 440 : 330}
              initialWidth={wide ? 1020 : 393}
              onSelect={openStrand}
            />
          </section>
          <div className="v2-under">
            <Rules lamps={home.constitution} view={view} onProof={setProof} where="phone" />
            <SincePanel since={home.since} diff={diff} liveState={liveState} />
            <Lots lots={home.lots} order={strands} onProof={setProof} onOpen={openSheet} />
          </div>
        </main>
        <aside className="v2-side">
          <VoiceRows voice={home.voice} onProof={setProof} />
          <LetterRow letter={home.letter} label={view.letterLabel} />
          <Rules lamps={home.constitution} view={view} onProof={setProof} where="desk" />
        </aside>
      </div>
      <nav className="v2-tabbar v2-glass" aria-label="Desk">
        <a href="/v2" aria-current="page">Home</a>
        <a href="/tide?ui=v2">Tide</a>
        <a href="/mind?ui=v2">Mind</a>
        <button type="button" aria-label="Command" onClick={() => setCommand(true)}>⌘</button>
      </nav>
      {command ? (
        <Command
          query={query}
          symbols={matches.map((strand) => strand.symbol)}
          onQuery={setQuery}
          onClose={() => setCommand(false)}
          onPick={(symbol) => {
            setCommand(false);
            openStrand(symbol);
          }}
        />
      ) : null}
      {proof ? <TruthCard proof={proof} lightAge={view.lightAge} onClose={closeProof} /> : null}
      {sheet === null ? null : (
        <Suspense fallback={null}>
          <LotSheet key={sheet.symbol} symbol={sheet.symbol} lot={sheetLot} fromY={sheet.fromY} onClose={closeSheet} />
        </Suspense>
      )}
    </div>
  );
}

function Subline({ view, onProof }: { view: HomeView; onProof: (proof: FigureProof) => void }) {
  return (
    <p className="v2-subline">
      <span data-region="today">
        <Figure
          id={view.day.id}
          text={view.day.text}
          tone={view.day.tone}
          size="body"
          trace={view.day.trace}
          label={`${view.day.text ?? 'no signal'} today`}
          onProof={onProof}
        />
        <span className="v2-subword">today</span>
      </span>
      <span className="v2-desk-inline" data-region="since-start">
        <Figure
          id={view.sinceStart.id}
          text={view.sinceStart.text}
          tone={view.sinceStart.tone}
          size="body"
          trace={view.sinceStart.trace}
          label={`${view.sinceStart.text ?? 'no signal'} since the first stored session${view.firstSessionLabel ? `, ${view.firstSessionLabel}` : ''}`}
          onProof={onProof}
        />
        <a className="v2-subword" href={view.startHref} title={view.firstSessionLabel ? `First stored session ${view.firstSessionLabel}` : undefined}>
          since start
        </a>
      </span>
      <span data-region="peak">
        <Figure
          id={view.fromPeak.id}
          text={view.fromPeak.text}
          tone={view.fromPeak.tone}
          size="body"
          trace={view.fromPeak.trace}
          label={`${view.fromPeak.text ?? 'no signal'} from peak${view.peakLabel ? `, high water ${view.peakLabel}` : ''}`}
          onProof={onProof}
        />
        <a className="v2-subword" href={view.peakHref}>from peak</a>
      </span>
      <Spy spy={view.spy} onProof={onProof} />
    </p>
  );
}

function Spy({ spy, onProof }: { spy: SpyView | null; onProof: (proof: FigureProof) => void }) {
  const hold = useHold(() => {
    if (spy) onProof(proofOf('spy', spy.trace, spy.text));
  });
  if (spy === null) {
    return (
      <span className="v2-spy v2-desk-inline">
        <span className="v2-hatch-label">no signal</span>
        <span className="v2-subword">SPY same dates</span>
      </span>
    );
  }
  return (
    <button type="button" className="v2-spy v2-desk-inline" {...hold}>
      {spy.text}
    </button>
  );
}

const STAGE_WORD = { none: null, cost: 'line at cost', trail: 'trailing', half_sold: 'half sold' } as const;

function Lots({ lots, order, onProof, onOpen }: { lots: readonly LotModel[]; order: WaterlineInput; onProof: (proof: FigureProof) => void; onOpen: (symbol: string) => void }) {
  const bySymbol = new Map(lots.map((lot) => [lot.symbol, lot]));
  const ranked = order.map((strand) => bySymbol.get(strand.symbol)).filter((lot): lot is LotModel => lot !== undefined);
  return (
    <section className="v2-lots" aria-label="Lots" data-region="lots">
      {ranked.map((lot) => (
        <LotCell key={lot.lotId} lot={lot} onProof={onProof} onOpen={onOpen} />
      ))}
    </section>
  );
}

function LotCell({ lot, onProof, onOpen }: { lot: LotModel; onProof: (proof: FigureProof) => void; onOpen: (symbol: string) => void }) {
  const pnl = lot.pnl.value;
  const stage = lot.stage.value === null ? null : STAGE_WORD[lot.stage.value];
  return (
    <article className="v2-lot" data-symbol-lot={lot.symbol}>
      <header>
        <a
          className="v2-lot-symbol"
          href={`/lot/${lot.symbol}`}
          onClick={(event) => {
            if (!plainClick(event)) return;
            event.preventDefault();
            onOpen(lot.symbol);
          }}
        >
          {lot.symbol}
        </a>
        {stage === null ? null : <span className="v2-lot-stage" data-stage={lot.stage.value ?? undefined}>{stage}</span>}
      </header>
      <div className="v2-lot-figures">
        <Figure id={`${lot.symbol}-mark`} text={lot.mark.value === null ? null : unsignedMoney(lot.mark.value)} tone="primary" size="body" trace={lot.mark} label={`${lot.symbol} mark`} onProof={onProof} />
        <Figure
          id={`${lot.symbol}-pnl`}
          text={pnl === null ? null : signedMoney(pnl)}
          tone={pnl === null ? 'neutral' : pnl < 0 ? 'ember' : pnl > 0 ? 'lumen' : 'primary'}
          size="body"
          trace={lot.pnl}
          label={`${lot.symbol} open P/L`}
          onProof={onProof}
        />
      </div>
      <p className="v2-lot-line">
        <span>line</span>
        <Figure id={`${lot.symbol}-line`} text={lot.line.value === null ? null : unsignedMoney(lot.line.value)} tone="neutral" size="body" trace={lot.line} label={`${lot.symbol} line`} onProof={onProof} />
      </p>
    </article>
  );
}

const SINCE_GLYPH = { fill: '●', line: '—', thought: '◇', letter: '✉', routine: '○' } as const;

/**
 * Since you looked: the stored events after this browser's last look (server,
 * from the ledger) plus what moved between the two looks (client, two stored
 * values each). Nothing here is interpolated; a side that was not stored drops out.
 */
/** Chips shown before "+N more"; the rest open with the stored events. */
const CHIP_CAP = 4;

/** "MCO", "MCO, AAPL", or "MCO, AAPL +3". */
function symbolsLabel(symbols: readonly string[]): string {
  const head = symbols.slice(0, 2).join(', ');
  return symbols.length > 2 ? head + ' +' + (symbols.length - 2) : head;
}

function SincePanel({ since, diff, liveState }: { since: SinceSummary; diff: LookDiff | null; liveState: LiveState }) {
  const [open, setOpen] = useState(false);
  if (since.lastSeenAt === null || liveState !== 'live') {
    return (
      <section className="v2-since" data-region="since" aria-label="Since you looked">
        <span className="v2-hatch-label">no signal</span>
        <span>
          since you looked · {liveState === 'snapshot' ? 'reading the ledger' : liveState === 'failed' ? 'live read failed' : 'first look on this device'}
        </span>
      </section>
    );
  }
  const chips: { key: string; text: string; tone: 'ember' | 'lumen' | 'neutral' }[] = [];
  if (diff !== null) {
    if (diff.navDelta !== null && diff.navDelta !== 0) chips.push({ key: 'nav', text: 'NAV ' + signedMoney(diff.navDelta), tone: diff.navDelta < 0 ? 'ember' : 'lumen' });
    if (diff.opened.length > 0) chips.push({ key: 'opened', text: 'opened ' + symbolsLabel(diff.opened), tone: 'lumen' });
    if (diff.closed.length > 0) chips.push({ key: 'closed', text: 'closed ' + symbolsLabel(diff.closed), tone: 'neutral' });
    for (const move of diff.crossed) chips.push({ key: 'cross-' + move.symbol, text: move.symbol + (move.under ? ' under its line' : ' back above'), tone: move.under ? 'ember' : 'lumen' });
    for (const move of diff.lines) chips.push({ key: 'line-' + move.symbol, text: move.symbol + ' line ' + unsignedMoney(move.from) + ' → ' + unsignedMoney(move.to), tone: move.to > move.from ? 'lumen' : 'ember' });
    for (const move of diff.stages) chips.push({ key: 'stage-' + move.symbol, text: move.symbol + ' ' + (move.to ?? 'no signal').replace('_', ' '), tone: 'neutral' });
  }
  const events = since.events.slice(0, 12);
  const hidden = open ? 0 : Math.max(0, chips.length - CHIP_CAP);
  const shown = hidden > 0 ? chips.slice(0, CHIP_CAP) : chips;
  return (
    <section className="v2-since" data-region="since" data-new={since.nothingNew && chips.length === 0 ? 'false' : 'true'} aria-label="Since you looked">
      <p className="v2-since-kicker">
        <span>since you looked</span>
        <time dateTime={since.lastSeenAt}>{clockLabel(since.lastSeenAt)} PT</time>
      </p>
      <p className="v2-since-line">{since.line}</p>
      {chips.length === 0 ? null : (
        <ul className="v2-since-chips">
          {shown.map((chip) => (
            <li key={chip.key} data-tone={chip.tone}>{chip.text}</li>
          ))}
          {hidden > 0 ? (
            <li data-tone="neutral">
              <button type="button" className="v2-since-more" onClick={() => setOpen(true)}>+{hidden} more</button>
            </li>
          ) : null}
        </ul>
      )}
      {events.length === 0 ? null : (
        <>
          <button type="button" className="v2-since-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
            {open ? 'hide' : events.length === 1 ? '1 stored event' : events.length + ' stored events'}
          </button>
          {open ? (
            <ol className="v2-since-events">
              {events.map((event, index) => (
                <li key={(event.traced.row_id ?? event.at) + index} data-kind={event.kind}>
                  <span aria-hidden="true">{SINCE_GLYPH[event.kind]}</span>
                  <time dateTime={event.at}>{clockLabel(event.at)}</time>
                  <span>{event.symbol === null ? event.text : event.symbol + ' · ' + event.text}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </>
      )}
    </section>
  );
}

function VoiceRows({ voice, onProof }: { voice: readonly VoiceRow[]; onProof: (proof: FigureProof) => void }) {
  if (voice.length === 0) {
    return (
      <section className="v2-voice" data-region="voice">
        <p className="v2-kicker">Voice</p>
        <span className="v2-hatch-label">no signal</span>
      </section>
    );
  }
  return (
    <section className="v2-voice" aria-label="Voice">
      <p className="v2-kicker">Voice</p>
      {voice.map((row, index) => (
        <VoiceLine key={row.traced.row_id ?? `${row.at}-${index}`} row={row} onProof={onProof} />
      ))}
    </section>
  );
}

function VoiceLine({ row, onProof }: { row: VoiceRow; onProof: (proof: FigureProof) => void }) {
  const [open, setOpen] = useState(false);
  const hold = useHold(() => onProof(proofOf(row.traced.row_id ?? 'voice', row.traced, row.text)));
  const time = clockLabel(row.at);
  return (
    <article className="v2-voice-row" data-region="voice">
      <button
        type="button"
        className={open ? 'is-open' : undefined}
        aria-expanded={open}
        {...hold}
        onClick={(event) => {
          if (event.altKey) {
            hold.onClick(event);
            return;
          }
          setOpen((value) => !value);
        }}
      >
        <span className="v2-voice-glyph" aria-hidden="true">{row.glyph}</span>
        <span className="v2-voice-text">{row.text}</span>
        {time === null ? null : <time dateTime={row.at}>{time} PT</time>}
      </button>
    </article>
  );
}

function LetterRow({ letter, label }: { letter: Traced<string>; label: string | null }) {
  if (letter.value === null) {
    return (
      <p className="v2-letter" data-region="letter">
        <span className="v2-letter-label">Letter</span>
        <span className="v2-hatch-label">no signal</span>
      </p>
    );
  }
  const href = letter.row_id === null ? '/letter?ui=v2' : `/letter/${letter.row_id}?ui=v2`;
  return (
    <a className="v2-letter" href={href} data-region="letter">
      <span className="v2-letter-label">Letter{label ? ` · ${label}` : ''}</span>
      <span className="v2-chevron" aria-hidden="true">›</span>
      <span className="v2-letter-body">{letter.value}</span>
    </a>
  );
}

function Rules({
  lamps,
  view,
  onProof,
  where,
}: {
  lamps: readonly RuleLamp[];
  view: HomeView;
  onProof: (proof: FigureProof) => void;
  where: 'phone' | 'desk';
}) {
  return (
    <section className={`v2-rules v2-rules-${where}`} aria-label="Constitution" data-region={where === 'desk' ? 'constitution' : 'constitution-phone'}>
      <div className="v2-lamps">
        <span className="v2-lamp-row">
          {lamps.map((lamp) => (
            <Lamp key={lamp.id} lamp={lamp} onProof={onProof} />
          ))}
        </span>
        <span className="v2-lamps-label">
          {view.lamps.broken > 0 ? view.lamps.label : (
            <>
              <span className="v2-wide-only">rules </span>held {view.lamps.held}/{view.lamps.total}
            </>
          )}
        </span>
        {view.lamps.silent > 0 ? <span className="v2-hatch-label">{view.lamps.silent} no signal</span> : null}
      </div>
      {where === 'desk' ? (
        <ul className="v2-rule-list">
          {lamps.map((lamp) => (
            <li key={lamp.id} data-state={lamp.state}>
              <i />
              <span className="v2-rule-name">{lamp.label}</span>
              {lamp.state === 'no_signal' ? <span className="v2-hatch-label">no signal</span> : <span className="v2-rule-detail">{lamp.detail}</span>}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Lamp({ lamp, onProof }: { lamp: RuleLamp; onProof: (proof: FigureProof) => void }) {
  const hold = useHold(() => onProof(proofOf(lamp.id, lamp.traced)));
  return (
    <button
      type="button"
      className="v2-lamp"
      data-state={lamp.state}
      aria-label={`${lamp.label}: ${lamp.state === 'no_signal' ? 'no signal' : lamp.detail}`}
      {...hold}
    />
  );
}

function Command({
  query,
  symbols,
  onQuery,
  onClose,
  onPick,
}: {
  query: string;
  symbols: readonly string[];
  onQuery: (value: string) => void;
  onClose: () => void;
  onPick: (symbol: string) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
  }, []);
  return (
    <div className="v2-command-layer" role="presentation" onClick={onClose}>
      <div className="v2-command" role="dialog" aria-label="Command" onClick={(event) => event.stopPropagation()}>
        <input
          ref={field}
          value={query}
          placeholder="Jump to a lot"
          aria-label="Symbol"
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            const first = symbols[0];
            if (event.key === 'Enter' && first !== undefined) onPick(first);
          }}
        />
        <ul>
          {symbols.map((symbol) => (
            <li key={symbol}>
              <button type="button" onClick={() => onPick(symbol)}>{symbol}</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function armGo(event: KeyboardEvent, router: { push: (href: string) => void }) {
  function finish(next: KeyboardEvent) {
    const key = next.key.toLowerCase();
    if (key === 'h') router.push('/v2');
    if (key === 't') router.push('/tide?ui=v2');
    if (key === 'm') router.push('/mind?ui=v2');
  }
  document.addEventListener('keydown', finish, { once: true });
  event.preventDefault();
}
