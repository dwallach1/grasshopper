'use client';

import { useMemo } from 'react';

import type { Desk } from '../../lib/desk-v3/derive';
import { buildLetter } from '../../lib/desk-v3/letter';
import { clock, dateLong, dateShort, price, qty, signedMoney, pct, humanize } from '../../lib/desk-v3/format';
import { Linked } from './Mind';
import { openSheet } from './router';
import { Empty, Fig, Go } from './ui';

export function LetterView({ desk, date }: { desk: Desk; date: string | null }) {
  const day = date ?? desk.letterDates[0] ?? null;
  const letter = useMemo(() => (day ? buildLetter(desk, day) : null), [desk, day]);
  const symbols = useMemo(() => new Set([...desk.lots.map((l) => l.symbol), ...desk.closed.map((c) => c.symbol)]), [desk]);
  if (!letter || !day) return <div className="letter view-in"><Empty>No sessions stored yet.</Empty></div>;
  return (
    <article className="letter view-in">
      <nav className="letter-nav" aria-label="Sessions">
        {letter.prev ? <Go href={'/letter/' + letter.prev} className="link">← {dateShort(letter.prev)}</Go> : <span />}
        <span className="eyebrow"><span>The Daily Letter</span></span>
        {letter.next ? <Go href={'/letter/' + letter.next} className="link">{dateShort(letter.next)} →</Go> : <span />}
      </nav>
      <header className="letter-h">
        <time className="letter-date" dateTime={day}>{dateLong(day)}</time>
        <h1 className="letter-headline">{letter.headline}</h1>
        <p className="letter-dek">{letter.dek}</p>
      </header>
      <div className="letter-figs">
        {letter.figures.map((f) => (
          <div key={f.label} className="letter-fig">
            <span className="stat-l">{f.label}</span>
            <Fig value={f.value} className={f.tone ? 't-' + f.tone : ''} />
          </div>
        ))}
      </div>
      {letter.hasData ? null : <Empty>No rows stored for this session.</Empty>}
      <div className="letter-body">
        {letter.paragraphs.map((p, i) => <p key={i} className={i === 0 ? 'lede' : ''}><Linked text={p} symbols={symbols} /></p>)}
      </div>

      {letter.exits.length || letter.fills.length ? (
        <section className="letter-sec">
          <h2>The tape</h2>
          <ul className="rows">
            {letter.fills.map((f) => (
              <li key={f.id} className="row">
                <span className="row-date fig">{clock(f.at)}</span>
                <span className={'side side-' + f.side}>{f.side === 'buy' ? 'BUY' : 'SELL'}</span>
                <button type="button" className="row-sym" onClick={() => openSheet(f.symbol)}>{f.symbol}</button>
                <span className="fig muted">{qty(f.qty)} @ {price(f.price)}</span>
              </li>
            ))}
          </ul>
          {letter.exits.length ? (
            <h3 className="sub">Realized</h3>
          ) : null}
          {letter.exits.length ? (
            <ul className="rows exits">
              {letter.exits.map((e) => (
                <li key={e.id} className="row">
                  <span className="row-sym static">{e.symbol}</span>
                  <Fig value={signedMoney(e.pnl)} toneOf={e.pnl} />
                  <Fig value={pct(e.ret, 1, true)} toneOf={e.ret} className="muted" />
                  <span className="row-why">{e.exitReason ?? ''}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {letter.lessons.length ? (
        <section className="letter-sec">
          <h2>What we learned</h2>
          {letter.lessons.map((l) => <p key={String(l.id)} className="letter-lesson"><Linked text={l.summary} symbols={symbols} /></p>)}
        </section>
      ) : null}

      {letter.notes.length ? (
        <section className="letter-sec">
          <h2>From the desk, as it happened</h2>
          <ol className="tl">
            {letter.notes.map((n) => (
              <li key={n.id} className="tl-i tl-note">
                <span className="tl-dot" />
                <div className="tl-b">
                  <div className="tl-h"><span className="tl-t">{humanize(n.kind)}</span><span className="tl-at">{clock(n.ts)}</span></div>
                  <p className="tl-p"><Linked text={n.text} symbols={symbols} /></p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {letter.stored ? (
        <section className="letter-sec letter-stored">
          <h2>The evening note</h2>
          {letter.stored.body.split(/\n{2,}/).map((p, i) => <p key={i}><Linked text={p} symbols={symbols} /></p>)}
        </section>
      ) : null}

      <footer className="letter-foot">
        <span className="muted">Synthesized in your browser from the ledger&rsquo;s raw fills, marks, notes and lessons.</span>
      </footer>
    </article>
  );
}
