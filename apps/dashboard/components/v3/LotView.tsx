'use client';

import { useMemo } from 'react';

import type { Desk } from '../../lib/desk-v3/derive';
import { lotTimeline, tradeStats } from '../../lib/desk-v3/derive';
import { dateShort, humanize, money, pct, price, qty, signedMoney, stamp } from '../../lib/desk-v3/format';
import { HorizonAxis, HorizonTrack, horizonDomain } from './charts';
import { Card, Chip, Clamp, Empty, Fig, Go, Stat } from './ui';

export function LotView({ desk, symbol, compact = false }: { desk: Desk; symbol: string; compact?: boolean }) {
  const lot = desk.lots.find((l) => l.symbol === symbol) ?? null;
  const closed = desk.closed.filter((c) => c.symbol === symbol);
  const episode = desk.raw.tables.position_episodes.find((e) => lot ? e.id === lot.id : e.symbol === symbol) ?? null;
  const timeline = useMemo(() => lotTimeline(desk.raw.tables, symbol, desk.fills, lot?.id), [desk, symbol, lot?.id]);
  const domain = useMemo(() => horizonDomain(lot ? [lot] : []), [lot]);
  const stats = tradeStats(closed);

  if (!lot && !closed.length && !episode) {
    return (
      <div className="lot view-in">
        <h1 className="lot-sym">{symbol}</h1>
        <Empty>No lot, fill or closed trade for {symbol} in the ledger.</Empty>
        <Go href="/" className="link">← Back to the book</Go>
      </div>
    );
  }

  return (
    <div className={'lot view-in' + (compact ? ' lot-compact' : '')}>
      <header className="lot-h">
        <div>
          <div className="eyebrow">
            <span>{lot ? 'Open lot' : 'Closed'}</span>
            {episode?.thesis_id ? <><span className="dot-sep" /><span>{humanize(episode.thesis_id)}</span></> : null}
            {lot?.sector ? <><span className="dot-sep" /><span>{lot.sector}</span></> : null}
          </div>
          <h1 className="lot-sym">{symbol}</h1>
        </div>
        {lot ? (
          <div className="lot-pnl">
            <Fig value={signedMoney(lot.pnl)} toneOf={lot.pnl} big />
            <Fig value={pct(lot.pnlPct, 2, true)} toneOf={lot.pnlPct} className="pill" />
          </div>
        ) : (
          <div className="lot-pnl">
            <Fig value={signedMoney(stats.realized)} toneOf={stats.realized} big />
            <span className="muted">realized over {closed.length} trade{closed.length === 1 ? '' : 's'}</span>
          </div>
        )}
      </header>

      {lot ? (
        <>
          <Card className="ladder" title="Price vs line and ratchet tiers">
            <div className="hz-grid hz-grid-wide hz-head"><HorizonAxis domain={domain} /></div>
            <div className="hz-grid hz-grid-wide"><HorizonTrack lot={lot} domain={domain} height={84} detailed /></div>
            <p className="ladder-note">
              {lot.nextTier
                ? <>Next step: <b>{lot.nextTier.tier === 'cost' ? 'line to cost' : lot.nextTier.tier === 'trail' ? '93% trail' : 'sell half'}</b> at {price(lot.nextTier.price)} ({pct(lot.nextTier.pct, 1, true)} from here).</>
                : <>Past +20%: half-trim tier reached.</>}
              {lot.seatTaken && lot.impliedMovePct !== null
                ? <> The print on {lot.nextReport} implies ±{pct(lot.impliedMovePct)}; the line sits {lot.lineInsideImplied ? <b className="t-down">inside</b> : <b>outside</b>} that move.</>
                : null}
            </p>
          </Card>
          <div className="facts">
            <Stat label="Shares" value={qty(lot.qty)} sub={'value ' + money(lot.value)} />
            <Stat label="Avg cost" value={price(lot.cost)} sub={lot.openedAt ? 'opened ' + stamp(lot.openedAt) : undefined} />
            <Stat label="Last" value={price(lot.last)} sub={lot.daysHeld !== null ? lot.daysHeld.toFixed(1) + ' days held' : undefined} />
            <Stat label="Line" value={price(lot.line)} sub={lot.lineReason ? humanize(lot.lineReason) : 'entry line'} />
            <Stat label="To line" value={pct(lot.toLinePct)} sub={'risk ' + money(lot.riskToLine)} />
            <Stat label="Ratchet" value={lot.stage ? humanize(lot.stage) : 'no signal'} sub={lot.stageStored ? 'ledger stage' : 'derived from gain'} />
            <Stat label="High water" value={price(lot.highWater)} sub={lot.trailLine !== null ? 'trail ' + price(lot.trailLine) : undefined} />
            <Stat label="Implied move" value={lot.impliedMovePct === null ? 'no signal' : '±' + pct(lot.impliedMovePct)} sub={lot.nextReport ? 'print ' + lot.nextReport : 'no print scheduled'} />
          </div>
          <div className="chips-row">
            {lot.starter ? <Chip kind={lot.belowGate ? 'ember' : 'mute'}>starter {lot.starter}{lot.belowGate ? ' · below gate' : ''}</Chip> : null}
            {lot.seat ? <Chip kind="gold">earnings seat {lot.seat}</Chip> : null}
            {lot.lane ? <Chip kind="mute">{humanize(lot.lane)}</Chip> : null}
          </div>
          {lot.lineNote || lot.riskBasis ? (
            <Card title="Why this line, why this size">
              {lot.lineNote ? <Clamp text={lot.lineNote} lines={4} className="prose" /> : null}
              {lot.riskBasis ? <p className="prose muted">Sizing: {lot.riskBasis}</p> : null}
            </Card>
          ) : null}
        </>
      ) : null}

      {closed.length ? (
        <Card title="Closed trades">
          <ul className="rows">
            {closed.map((c) => (
              <li key={c.id} className="row row-closed">
                <span className="row-date fig">{c.closedDate ? dateShort(c.closedDate) : 'open'}</span>
                <Fig value={signedMoney(c.pnl)} toneOf={c.pnl} />
                <Fig value={pct(c.ret, 1, true)} toneOf={c.ret} className="muted" />
                <span className="muted">{c.holdDays === null ? '' : c.holdDays.toFixed(0) + 'd'}</span>
                {c.exitReason ? <span className="row-why">{c.exitReason}</span> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card title="Timeline" aside={<span className="muted">{timeline.length} events</span>}>
        {timeline.length ? (
          <ol className="tl">
            {timeline.slice(0, compact ? 12 : 80).map((e, i) => (
              <li key={e.kind + e.at + i} className={'tl-i tl-' + e.kind}>
                <span className="tl-dot" />
                <div className="tl-b">
                  <div className="tl-h">
                    <span className="tl-t">{e.title}</span>
                    {e.pnl !== undefined ? <Fig value={signedMoney(e.pnl)} toneOf={e.pnl} /> : null}
                    <span className="tl-at">{stamp(e.at)}</span>
                  </div>
                  {e.body ? <Clamp text={e.body} lines={2} className="tl-p" /> : null}
                </div>
              </li>
            ))}
          </ol>
        ) : <Empty>No events stored for {symbol}.</Empty>}
      </Card>
    </div>
  );
}
