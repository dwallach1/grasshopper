'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';

import type { Desk, Lot, Seen, SinceDiff } from '../../lib/desk-v3/derive';
import { seenFrom, sinceDiff, START_NAV } from '../../lib/desk-v3/derive';
import { ago, clock, dateShort, humanize, money, pct, price, qty, signedMoney, stamp } from '../../lib/desk-v3/format';
import { DeployBar, HorizonAxis, HorizonTrack, horizonDomain, Spark } from './charts';
import { openSheet } from './router';
import { Card, Chip, Empty, Fig, Go, Lamp, Stat } from './ui';

const SEEN_KEY = 'desk.v3.seen';


let seenBaseline: Seen | null | undefined;
function readSeenBaseline(): Seen | null {
  if (seenBaseline === undefined) {
    try {
      const text = localStorage.getItem(SEEN_KEY);
      seenBaseline = text ? (JSON.parse(text) as Seen) : null;
    } catch {
      seenBaseline = null;
    }
  }
  return seenBaseline;
}
const noopSubscribe = () => () => {};

function useSince(desk: Desk): { diff: SinceDiff | null; firstVisit: boolean } {
  const curr = useMemo(
    () => seenFrom(desk.book, desk.lots, desk.fills, desk.lessons, desk.narration, desk.raw.generated_at),
    [desk],
  );
  // Baseline = what this device saw last visit, read once per tab (stable snapshot for useSyncExternalStore).
  const base = useSyncExternalStore(noopSubscribe, readSeenBaseline, () => undefined);
  const state = useMemo(
    () => (base === undefined ? { diff: null, firstVisit: false } : { diff: sinceDiff(base, curr, desk.fills), firstVisit: base === null }),
    [base, curr, desk.fills],
  );
  useEffect(() => {
    const t = window.setTimeout(() => {
      try { localStorage.setItem(SEEN_KEY, JSON.stringify(curr)); } catch { /* quota */ }
    }, 4000);
    return () => window.clearTimeout(t);
  }, [curr]);
  return state;
}

export function Pulse({ desk, now }: { desk: Desk; now: number }) {
  const { book, lots, lamps } = desk;
  const domain = useMemo(() => horizonDomain(lots), [lots]);
  const since = useSince(desk);
  const spark = desk.curve.slice(-30).map((p) => p.nav);
  const breaches = lamps.filter((l) => l.lamp === 'breach').length;
  const watches = lamps.filter((l) => l.lamp === 'warn').length;
  const closest = lots[0] ?? null;
  return (
    <div className="pulse view-in">
      <section className="hero" aria-label="Book">
        <div className="hero-main">
          <div className="eyebrow">
            <span>Net asset value</span>
            <span className="dot-sep" />
            <span>Agentic ••7638</span>
          </div>
          <Fig value={money(book.nav)} big className="hero-nav" />
          <div className="hero-sub">
            <Fig value={signedMoney(book.dayPnl)} toneOf={book.dayPnl} />
            <Fig value={pct(book.dayPct, 2, true)} toneOf={book.dayPct} className="pill" />
            <span className="muted">today</span>
            <span className="dot-sep" />
            <Fig value={signedMoney(book.sinceStart)} toneOf={book.sinceStart} />
            <span className="muted">since {money(START_NAV, 0)} on Aug 24</span>
          </div>
        </div>
        <div className="hero-spark">
          <Spark values={spark} up={(book.dayPnl ?? 0) >= 0} height={64} />
          <div className="hero-spark-l">30 sessions · marked {clock(book.asOf)}</div>
        </div>
      </section>

      <div className="stats4">
        <Stat label="Cash" value={money(book.cash)} sub={book.nav && book.cash !== null ? pct(book.cash / book.nav) + ' of NAV' : undefined} />
        <Stat label="Deployed" value={pct(book.deployedPct)} sub="target 60–80% · ceiling 90%">
          <DeployBar value={book.deployedPct} />
        </Stat>
        <Stat label="Open lots" value={String(lots.length)} sub={closest ? 'closest to line: ' + closest.symbol + ' ' + pct(closest.toLinePct) : 'flat book'} />
        <Stat label="From high-water" value={pct(book.drawdownPct, 1, true)} toneOf={book.drawdownPct} sub={'HWM ' + money(book.hwm)} />
      </div>

      <Card
        className="horizon"
        title={<>Risk horizon <span className="h-sub">each lot vs its line and the ratchet</span></>}
        aside={<HorizonLegend />}
      >
        {lots.length ? (
          <>
            <div className="hz-grid hz-head">
              <span />
              <HorizonAxis domain={domain} />
              <span />
            </div>
            <ul className="hz-lanes">
              {lots.map((lot) => (
                <li key={lot.id}>
                  <button type="button" className="hz-lane hz-grid" onClick={() => openSheet(lot.symbol)} aria-label={'Open ' + lot.symbol}>
                    <span className="hz-id">
                      <span className="hz-sym">{lot.symbol}</span>
                      <span className="hz-meta">
                        <StageChip lot={lot} />
                        {lot.seatTaken ? <Chip kind="gold">print {lot.nextReport?.slice(5, 10).replace('-', '/')}</Chip> : null}
                      </span>
                    </span>
                    <HorizonTrack lot={lot} domain={domain} />
                    <span className="hz-num">
                      <Fig value={pct(lot.pnlPct, 1, true)} toneOf={lot.pnlPct} />
                      <span className={'hz-dist' + (lot.toLinePct !== null && lot.toLinePct < 0.03 ? ' hot' : '')}>{lot.toLinePct === null ? 'no signal' : pct(lot.toLinePct) + ' to line'}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <Empty>No open lots. The book is in cash.</Empty>
        )}
      </Card>

      <div className="grid2">
        <Card title="Rule lamps" aside={<span className={'muted' + (breaches ? ' t-down' : watches ? ' t-warn' : '')}>{breaches ? breaches + ' breach' + (breaches > 1 ? 'es' : '') : watches ? watches + ' to watch' : 'all clear'}</span>}>
          <ul className="lamps">
            {lamps.map((l) => (
              <li key={l.id} className={'lamp-row lamp-row-' + l.lamp} title={l.detail}>
                <Lamp kind={l.lamp} />
                <span className="lamp-l">{l.label}</span>
                <Fig value={l.value} className="lamp-v" />
              </li>
            ))}
          </ul>
        </Card>
        <SinceCard since={since.diff} firstVisit={since.firstVisit} now={now || desk.now} />
      </div>

      <div className="grid2">
        <Card title="Latest fills" aside={<Go href="/tide" className="link">Ledger →</Go>}>
          {desk.fills.length ? (
            <ul className="rows">
              {desk.fills.slice(0, 6).map((f) => (
                <li key={f.id} className="row">
                  <span className={'side side-' + f.side}>{f.side === 'buy' ? 'BUY' : 'SELL'}</span>
                  <button type="button" className="row-sym" onClick={() => openSheet(f.symbol)}>{f.symbol}</button>
                  <span className="fig muted">{qty(f.qty)} @ {price(f.price)}</span>
                  <span className="row-t">{stamp(f.at)}</span>
                </li>
              ))}
            </ul>
          ) : <Empty>No fills stored.</Empty>}
        </Card>
        <Card title="Next catalysts" aside={<Go href="/mind#upcoming" className="link">Mind →</Go>}>
          {desk.upcoming.length ? (
            <ul className="rows">
              {desk.upcoming.slice(0, 6).map((u) => (
                <li key={u.symbol + u.date + u.kind} className="row">
                  <span className="row-date fig">{dateShort(u.date)}</span>
                  <span className="row-sym static">{u.symbol}</span>
                  <span className="muted">{humanize(u.kind)}</span>
                  {u.held ? <Chip kind="lumen">held</Chip> : <span />}
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing on the calendar.</Empty>}
        </Card>
      </div>

      {desk.narration[0] ? (
        <Card title="Latest from the desk" aside={<span className="muted">{ago(desk.narration[0].ts, now || desk.now)}</span>}>
          <blockquote className="voice">{desk.narration[0].text}</blockquote>
        </Card>
      ) : null}
    </div>
  );
}

function StageChip({ lot }: { lot: Lot }) {
  const s = lot.stage;
  if (!s) return <Chip kind="mute">no signal</Chip>;
  const label = s === 'structural' ? 'structural' : s === 'cost' ? 'locked @ cost' : s === 'trail' ? 'trailing' : 'trim due';
  return <Chip kind={s === 'structural' ? 'mute' : s === 'cost' ? 'lumen' : s === 'trail' ? 'lumen' : 'gold'}>{label}</Chip>;
}

function HorizonLegend() {
  return (
    <div className="legend">
      <span><i className="lg lg-line" />line</span>
      <span><i className="lg lg-now" />price</span>
      <span><i className="lg lg-implied" />implied move</span>
    </div>
  );
}

function SinceCard({ since, firstVisit, now }: { since: SinceDiff | null; firstVisit: boolean; now: number }) {
  if (firstVisit || !since) {
    return (
      <Card title="Since you last looked">
        <Empty>First visit on this device. Next time this card shows what moved: fills, lines, ratchet steps, lessons.</Empty>
      </Card>
    );
  }
  const items: Array<{ k: string; text: string; tone?: 'up' | 'down' }> = [];
  for (const s of since.opened) items.push({ k: 'o' + s, text: 'Opened ' + s });
  for (const s of since.closed) items.push({ k: 'c' + s, text: 'Closed ' + s });
  for (const m of since.lineMoves) items.push({ k: 'l' + m.symbol, text: m.symbol + ' line ' + price(m.from) + ' → ' + price(m.to), tone: (m.to ?? 0) > (m.from ?? 0) ? 'up' : 'down' });
  for (const m of since.stageMoves) items.push({ k: 's' + m.symbol, text: m.symbol + ' ' + (m.from ?? 'n/a') + ' → ' + (m.to ?? 'n/a') });
  if (since.newFills.length) items.push({ k: 'f', text: since.newFills.length + ' new fill' + (since.newFills.length > 1 ? 's' : '') });
  if (since.newLessons) items.push({ k: 'le', text: since.newLessons + ' new lesson' + (since.newLessons > 1 ? 's' : '') });
  if (since.newNotes) items.push({ k: 'n', text: since.newNotes + ' new desk note' + (since.newNotes > 1 ? 's' : '') });
  return (
    <Card title="Since you last looked" aside={<span className="muted">{ago(since.since, now)}</span>}>
      <div className="since-nav">
        <span className="muted">NAV</span>
        <Fig value={signedMoney(since.navDelta)} toneOf={since.navDelta} />
      </div>
      {since.quiet ? (
        <Empty>Nothing else moved.</Empty>
      ) : (
        <ul className="since">
          {items.map((i) => <li key={i.k} className={i.tone ? 't-' + i.tone : ''}>{i.text}</li>)}
        </ul>
      )}
    </Card>
  );
}
