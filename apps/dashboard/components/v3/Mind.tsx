'use client';

import { Fragment, useMemo, useState, type ReactNode } from 'react';

import type { Desk } from '../../lib/desk-v3/derive';
import { searchText } from '../../lib/desk-v3/derive';
import { ago, dateShort, humanize, stamp } from '../../lib/desk-v3/format';
import { openSheet } from './router';
import { Card, Chip, Empty } from './ui';

type Tab = 'stream' | 'rules' | 'lessons' | 'queue' | 'upcoming';

/** Turns known tickers in desk prose into lot links. */
export function Linked({ text, symbols }: { text: string; symbols: ReadonlySet<string> }) {
  const parts = text.split(/\b([A-Z]{2,5})\b/);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 && symbols.has(p)
          ? <button key={i} type="button" className="tick" onClick={() => openSheet(p)}>{p}</button>
          : <Fragment key={i}>{p}</Fragment>,
      )}
    </>
  );
}

export function Mind({ desk, now }: { desk: Desk; now: number }) {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Tab>('stream');
  const [kind, setKind] = useState<string>('all');
  const [limit, setLimit] = useState(30);
  const symbols = useMemo(() => new Set([...desk.lots.map((l) => l.symbol), ...desk.closed.map((c) => c.symbol)]), [desk]);
  const kinds = useMemo(() => [...new Set(desk.narration.map((n) => n.kind))].sort(), [desk.narration]);
  const stream = desk.narration.filter((n) => (kind === 'all' || n.kind === kind) && searchText(q, n.text, n.symbol, n.kind));
  const rules = desk.rules.filter((r) => searchText(q, r.title, r.rule_id, r.purpose, r.ruling_summary, r.mechanism));
  const lessons = desk.lessons.filter((l) => searchText(q, l.summary, l.lesson_type, l.thesis_id));
  const queue = desk.raw.tables.research_queue.filter((x) => searchText(q, x.topic, x.reason));
  const upcoming = desk.upcoming.filter((u) => searchText(q, u.symbol, u.kind, u.summary));
  const count: Record<Tab, number> = { stream: stream.length, rules: rules.length, lessons: lessons.length, queue: queue.length, upcoming: upcoming.length };
  const label: Record<Tab, string> = { stream: 'Stream', rules: 'Rules', lessons: 'Lessons', queue: 'Queue', upcoming: 'Upcoming' };
  const now_ = now || desk.now;

  const panel = (t: Tab): ReactNode => {
    switch (t) {
      case 'stream':
        return stream.length ? (
          <>
          <ol className="stream">
            {stream.slice(0, limit).map((n) => (
              <li key={n.id} className={'note note-' + n.kind}>
                <div className="note-h">
                  <Chip kind={n.kind === 'alert' ? 'signal' : n.kind === 'fill' ? 'lumen' : n.kind === 'lesson' ? 'gold' : 'mute'}>{n.kind}</Chip>
                  {n.symbol && symbols.has(n.symbol) ? <button type="button" className="tick" onClick={() => openSheet(n.symbol!)}>{n.symbol}</button> : n.symbol ? <span className="tick static">{n.symbol}</span> : null}
                  <span className="note-at" title={stamp(n.ts)}>{ago(n.ts, now_)}</span>
                </div>
                <p className="note-p"><Linked text={n.text} symbols={symbols} /></p>
              </li>
            ))}
          </ol>
          {stream.length > limit ? <button type="button" className="more" onClick={() => setLimit((n) => n + 40)}>Show {Math.min(40, stream.length - limit)} more · {stream.length - limit} older</button> : null}
          </>
        ) : <Empty>No notes match.</Empty>;
      case 'rules':
        return rules.length ? (
          <ul className="rules">
            {rules.map((r) => (
              <li key={r.rule_id} className={'rule rule-' + (r.status ?? 'x')}>
                <div className="rule-h">
                  <span className="rule-t">{r.title}</span>
                  <Chip kind={r.status === 'in_force' ? 'lumen' : 'mute'}>{humanize(r.status)}</Chip>
                </div>
                {r.ruling_summary || r.purpose ? <p className="rule-p">{r.ruling_summary ?? r.purpose}</p> : null}
                <div className="rule-f">
                  <code>{r.rule_id}</code>
                  {r.ruling_date ? <span>ruled {dateShort(r.ruling_date)}</span> : null}
                  {r.next_review_date ? <span>review {dateShort(r.next_review_date)}</span> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty>No rules match.</Empty>;
      case 'lessons':
        return lessons.length ? (
          <>
          <ul className="lessons">
            {lessons.slice(0, limit).map((l) => (
              <li key={String(l.id)} className={'lesson' + (l.retired_at ? ' retired' : '')}>
                <div className="note-h">
                  <Chip kind={l.retired_at ? 'mute' : l.incorporated ? 'lumen' : 'gold'}>{l.retired_at ? 'retired' : l.incorporated ? 'incorporated' : 'open'}</Chip>
                  {l.lesson_type ? <span className="muted">{humanize(l.lesson_type)}</span> : null}
                  <span className="note-at">{dateShort(l.created_at.slice(0, 10))}</span>
                </div>
                <p className="note-p"><Linked text={l.summary} symbols={symbols} /></p>
              </li>
            ))}
          </ul>
          {lessons.length > limit ? <button type="button" className="more" onClick={() => setLimit((n) => n + 40)}>Show {Math.min(40, lessons.length - limit)} more · {lessons.length - limit} older</button> : null}
          </>
        ) : <Empty>No lessons match.</Empty>;
      case 'queue':
        return queue.length ? (
          <ul className="lessons">
            {queue.map((x) => (
              <li key={String(x.id)} className="lesson">
                <div className="note-h">
                  <Chip kind="mute">{x.status}</Chip>
                  {x.priority !== null ? <span className="muted">p{x.priority}</span> : null}
                  <span className="note-at">{dateShort(x.created_at.slice(0, 10))}</span>
                </div>
                <p className="note-p strong">{x.topic}</p>
                {x.reason ? <p className="note-p muted clamp">{x.reason}</p> : null}
              </li>
            ))}
          </ul>
        ) : <Empty>The research queue is empty.</Empty>;
      case 'upcoming':
        return upcoming.length ? (
          <ul className="rows" id="upcoming">
            {upcoming.map((u) => (
              <li key={u.symbol + u.date + u.kind} className="row">
                <span className="row-date fig">{dateShort(u.date)}</span>
                {symbols.has(u.symbol) ? <button type="button" className="row-sym" onClick={() => openSheet(u.symbol)}>{u.symbol}</button> : <span className="row-sym static">{u.symbol}</span>}
                <span className="muted" title={u.summary ?? undefined}>{humanize(u.kind)}{u.summary ? ' · ' + u.summary : ''}</span>
                {u.held ? <Chip kind="lumen">held</Chip> : <span />}
              </li>
            ))}
          </ul>
        ) : <Empty>Nothing upcoming.</Empty>;
    }
  };

  return (
    <div className="mind view-in">
      <header className="page-h">
        <div>
          <div className="eyebrow"><span>What the desk thinks</span></div>
          <h1>Mind</h1>
        </div>
        <input className="mind-q" type="search" placeholder="Search notes, rules, lessons…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the mind" />
      </header>
      <div className="seg seg-tabs" role="tablist">
        {(Object.keys(label) as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {label[t]} <span className="seg-n">{count[t]}</span>
          </button>
        ))}
      </div>
      <div className="mind-cols">
        <Card
          className="mind-main"
          title={label[tab]}
          aside={tab === 'stream' ? (
            <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind">
              <option value="all">All kinds</option>
              {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          ) : undefined}
        >
          {panel(tab)}
        </Card>
        <div className="mind-side">
          {tab !== 'upcoming' ? <Card title="Upcoming" aside={<span className="muted">{upcoming.length}</span>}>{panel('upcoming')}</Card> : null}
          {tab !== 'rules' ? (
            <Card title="Rules in force" aside={<span className="muted">{desk.rules.filter((r) => r.status === 'in_force').length}</span>}>
              <ul className="mini">
                {desk.rules.filter((r) => r.status === 'in_force').slice(0, 10).map((r) => <li key={r.rule_id}><button type="button" className="link-plain" onClick={() => { setTab('rules'); setQ(r.rule_id); }}>{r.title}</button></li>)}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
