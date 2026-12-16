'use client';

import { Fragment, useMemo, useState } from 'react';

import type { ClosedTrade, Desk } from '../../lib/desk-v3/derive';
import { START_NAV, searchText, tradeStats, ts } from '../../lib/desk-v3/derive';
import { dateShort, humanize, money, pct, signedMoney, stamp } from '../../lib/desk-v3/format';
import { EquityChart, Underwater } from './charts';
import { openSheet } from './router';
import { wallClock } from './store';
import { Card, Empty, Fig, Stat } from './ui';

type Range = '1M' | '3M' | 'ALL';
type SortKey = 'closed' | 'symbol' | 'hold' | 'cost' | 'pnl' | 'ret';

export function Tide({ desk }: { desk: Desk }) {
  const [range, setRange] = useState<Range>('ALL');
  const [filter, setFilter] = useState<'all' | 'win' | 'loss'>('all');
  const [thesis, setThesis] = useState<string>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'closed', dir: -1 });
  const [open, setOpen] = useState<string | null>(null);

  const curve = useMemo(() => {
    if (range === 'ALL') return desk.curve;
    const n = range === '1M' ? 21 : 63;
    return desk.curve.slice(-n);
  }, [desk.curve, range]);
  const first = curve[0];
  const last = curve.at(-1);
  const bookRet = first && last ? last.nav / first.nav - 1 : null;
  const benchRet = first?.bench && last?.bench ? last.bench / first.bench - 1 : null;

  const theses = useMemo(() => [...new Set(desk.closed.map((c) => c.thesis).filter((t): t is string => !!t))].sort(), [desk.closed]);
  const rows = useMemo(() => {
    const out = desk.closed.filter((c) =>
      (filter === 'all' || (filter === 'win' ? (c.pnl ?? 0) > 0 : (c.pnl ?? 0) <= 0))
      && (thesis === 'all' || c.thesis === thesis)
      && searchText(q, c.symbol, c.thesis, c.exitReason));
    const val = (c: ClosedTrade): number | string => {
      switch (sort.key) {
        case 'closed': return ts(c.closedAt) ?? 0;
        case 'symbol': return c.symbol;
        case 'hold': return c.holdDays ?? -1;
        case 'cost': return c.cost ?? -1;
        case 'pnl': return c.pnl ?? -Infinity;
        case 'ret': return c.ret ?? -Infinity;
      }
    };
    return [...out].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [desk.closed, filter, thesis, q, sort]);
  const stats = useMemo(() => tradeStats(rows), [rows]);

  const th = (key: SortKey, label: string, num = false) => (
    <th className={num ? 'num' : ''} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === 'symbol' ? 1 : -1 }))}>
        {label}{sort.key === key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
      </button>
    </th>
  );

  return (
    <div className="tide view-in">
      <header className="page-h">
        <div>
          <div className="eyebrow"><span>Performance</span></div>
          <h1>The Tide</h1>
        </div>
        <div className="seg" role="tablist" aria-label="Range">
          {(['1M', '3M', 'ALL'] as Range[]).map((r) => (
            <button key={r} type="button" role="tab" aria-selected={range === r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{r === 'ALL' ? 'All' : r}</button>
          ))}
        </div>
      </header>

      <Card
        title={<>Book vs SPY <span className="h-sub">SPY rebased to the book on {first ? dateShort(first.date) : 'no signal'}</span></>}
        aside={
          <div className="legend">
            <span><i className="lg lg-nav" />Book <Fig value={pct(bookRet, 1, true)} toneOf={bookRet} /></span>
            <span><i className="lg lg-bench" />SPY <Fig value={pct(benchRet, 1, true)} toneOf={benchRet} /></span>
          </div>
        }
      >
        {curve.length ? (
          <>
            <EquityChart points={curve} startNav={START_NAV} height={320} />
            <div className="uw-h"><span>Underwater</span><span className="muted">drawdown from the running high</span></div>
            <Underwater points={curve} />
          </>
        ) : <Empty>No daily marks stored.</Empty>}
      </Card>

      <div className="stats4 stats8">
        <Stat label="Realized" value={signedMoney(stats.realized)} toneOf={stats.realized} sub={stats.n + ' closed'} />
        <Stat label="Win rate" value={pct(stats.winRate, 0)} sub={stats.wins + 'W · ' + stats.losses + 'L'} />
        <Stat label="Expectancy" value={signedMoney(stats.expectancy)} toneOf={stats.expectancy} sub="per trade" />
        <Stat label="Profit factor" value={stats.profitFactor === null ? 'no signal' : stats.profitFactor.toFixed(2)} sub="gross win / gross loss" />
        <Stat label="Avg win" value={signedMoney(stats.avgWin)} toneOf={stats.avgWin} />
        <Stat label="Avg loss" value={signedMoney(stats.avgLoss)} toneOf={stats.avgLoss} />
        <Stat label="Avg hold" value={stats.avgHoldDays === null ? 'no signal' : stats.avgHoldDays.toFixed(1) + ' d'} />
        <Stat label="Best / worst" value={stats.best ? stats.best.symbol + ' / ' + (stats.worst?.symbol ?? '') : 'no signal'} sub={stats.best ? signedMoney(stats.best.pnl) + ' / ' + signedMoney(stats.worst?.pnl) : undefined} />
      </div>

      <Card
        title={<>Closed-trade ledger <span className="h-sub">{rows.length} of {desk.closed.length}</span></>}
        aside={
          <div className="filters">
            <div className="seg seg-sm">
              {(['all', 'win', 'loss'] as const).map((f) => (
                <button key={f} type="button" className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : f === 'win' ? 'Wins' : 'Losses'}</button>
              ))}
            </div>
            <select value={thesis} onChange={(e) => setThesis(e.target.value)} aria-label="Thesis">
              <option value="all">All theses</option>
              {theses.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
            </select>
            <input type="search" placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter trades" />
          </div>
        }
      >
        {rows.length ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  {th('closed', 'Closed')}
                  {th('symbol', 'Symbol')}
                  <th className="hide-sm">Thesis</th>
                  {th('hold', 'Hold', true)}
                  {th('cost', 'Cost', true)}
                  {th('pnl', 'P/L', true)}
                  {th('ret', 'Return', true)}
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <Fragment key={c.id}>
                    <tr className={'tr' + (open === c.id ? ' tr-open' : '')} onClick={() => setOpen(open === c.id ? null : c.id)}>
                      <td className="fig muted">{c.closedDate ? dateShort(c.closedDate) : 'no signal'}</td>
                      <td className="sym">{c.symbol}</td>
                      <td className="hide-sm muted">{humanize(c.thesis)}</td>
                      <td className="num fig">{c.holdDays === null ? 'no signal' : c.holdDays.toFixed(0) + 'd'}</td>
                      <td className="num fig">{money(c.cost)}</td>
                      <td className="num"><Fig value={signedMoney(c.pnl)} toneOf={c.pnl} /></td>
                      <td className="num"><Fig value={pct(c.ret, 1, true)} toneOf={c.ret} /></td>
                    </tr>
                    {open === c.id ? (
                      <tr className="tr-autopsy"><td colSpan={7}><Autopsy desk={desk} trade={c} /></td></tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>No trades match.</Empty>}
      </Card>
    </div>
  );
}

function Autopsy({ desk, trade }: { desk: Desk; trade: ClosedTrade }) {
  const ep = desk.raw.tables.position_episodes.find((e) => e.id === trade.episodeId)
    ?? desk.raw.tables.position_episodes.find((e) => e.symbol === trade.symbol && e.opened_at === trade.openedAt) ?? null;
  const a = ts(trade.openedAt) ?? 0;
  const b = (ts(trade.closedAt) ?? wallClock()) + 86_400_000;
  const notes = desk.narration.filter((n) => {
    const t = ts(n.ts) ?? 0;
    return t >= a && t <= b && (n.symbol === trade.symbol || new RegExp('\\b' + trade.symbol + '\\b').test(n.text));
  }).slice(0, 4);
  const lessons = desk.lessons.filter((l) => new RegExp('\\b' + trade.symbol + '\\b').test(l.summary)).slice(0, 3);
  return (
    <div className="autopsy">
      <div className="autopsy-grid">
        <div><span className="lbl">Opened</span>{stamp(trade.openedAt)}</div>
        <div><span className="lbl">Closed</span>{stamp(trade.closedAt)}</div>
        <div><span className="lbl">Proceeds</span>{money(trade.proceeds)}</div>
        <div><span className="lbl">Entry line</span>{ep?.invalidation_price != null ? '$' + Number(ep.invalidation_price).toFixed(2) : 'no signal'}</div>
      </div>
      <p className="prose"><span className="lbl">Exit</span>{trade.exitReason ?? 'no exit reason stored'}</p>
      {ep?.invalidation_note ? <p className="prose muted"><span className="lbl">Line note</span>{ep.invalidation_note}</p> : null}
      {notes.map((n) => <p key={n.id} className="prose voice-s"><span className="lbl">{n.kind}</span>{n.text}</p>)}
      {lessons.map((l) => <p key={String(l.id)} className="prose"><span className="lbl">Lesson</span>{l.summary}</p>)}
      <button type="button" className="link" onClick={() => openSheet(trade.symbol)}>Open {trade.symbol} →</button>
    </div>
  );
}
