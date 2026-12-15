import type { ReactNode } from 'react';
import { V2Nav } from '../tide/nav';
import { pacific } from '../tide/text';

import { MindFilters } from './MindFilters';
import { filterCounts, filterKeys, type MindItem, type MindModel, type ThesisCard } from './filters';

const GLYPH = {
  killed: '✕',
  survived: '✓',
  retired: '○',
  placeholder: '·',
  lookahead_invalid: '·',
  other: '·',
  active: '◇',
  up: '△',
  down: '▽',
  flat: '–',
} as const;

const LONG = 420;

function monthOf(at: string | null): string {
  if (at === null) return 'Undated';
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'long', year: 'numeric' }).format(new Date(at));
}

function pct(value: number | null): string | null {
  if (value === null) return null;
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return sign + Math.abs(value).toFixed(1) + '%';
}

function Proof({ item }: { readonly item: MindItem }) {
  return (
    <p className="mind-proof">
      {item.ref.table} · {item.ref.row_id.length > 12 ? item.ref.row_id.slice(0, 8) : item.ref.row_id} · {item.ref.column} · {item.at === null ? <span className="v2-hatch-label">no signal</span> : pacific(item.at)}
    </p>
  );
}

function Body({ text }: { readonly text: string | null }) {
  if (text === null) {
    return (
      <p className="mind-text mind-missing">
        <span className="v2-hatch-label">no signal</span> no stored reason
      </p>
    );
  }
  if (text.length <= LONG) return <p className="mind-text">{text}</p>;
  const cut = text.slice(0, LONG);
  const head = cut.slice(0, Math.max(cut.lastIndexOf(' '), 300));
  return (
    <details className="mind-more">
      <summary>
        <span className="mind-text">{head}…</span>
        <span className="mind-more-label">read the whole row</span>
      </summary>
      <p className="mind-text">{text}</p>
    </details>
  );
}

function Item({ item }: { readonly item: MindItem }) {
  const keys = filterKeys(item).join(' ');
  if (item.kind === 'test') {
    const ret = pct(item.totalReturn);
    const dd = pct(item.maxDrawdown);
    return (
      <li className="mind-item" data-keys={keys} data-kind="test" data-status={item.status}>
        <p className="mind-kicker">
          <span className="mind-glyph" aria-hidden="true">{GLYPH[item.status]}</span>
          test {item.status.replace('_', ' ')} · <span className="mind-title">{item.title}</span>
          {ret === null ? null : <span className="mind-fig"> · return {ret}</span>}
          {dd === null ? null : <span className="mind-fig"> · drawdown {dd}</span>}
        </p>
        <Body text={item.text} />
        <Proof item={item} />
      </li>
    );
  }
  if (item.kind === 'lesson') {
    return (
      <li className="mind-item" data-keys={keys} data-kind="lesson" data-status={item.status}>
        <p className="mind-kicker">
          <span className="mind-glyph" aria-hidden="true">{GLYPH[item.status]}</span>
          lesson · <span className="mind-title">{item.title}</span>
          {item.thesis === null ? null : <span> · {item.thesis.replace(/_/g, ' ')}</span>}
          {item.status === 'retired' ? <span className="mind-retired"> · retired{item.retireReason === null ? '' : ': ' + item.retireReason}</span> : null}
        </p>
        <Body text={item.text} />
        <Proof item={item} />
      </li>
    );
  }
  return (
    <li className="mind-item" data-keys={keys} data-kind="belief" data-status={item.status}>
      <p className="mind-kicker">
        <span className="mind-glyph" aria-hidden="true">{GLYPH[item.status]}</span>
        belief · <span className="mind-title">{item.title}</span>
        {item.prior === null || item.next === null ? (
          <span> · confidence <span className="v2-hatch-label">no signal</span></span>
        ) : (
          <span className="mind-fig">
            {' '}
            · confidence {item.prior} → <b data-dir={item.status}>{item.next}</b>
          </span>
        )}
      </p>
      <Body text={item.text} />
      <Proof item={item} />
    </li>
  );
}

function Spark({ card }: { readonly card: ThesisCard }) {
  const width = 132;
  const height = 28;
  if (card.path.length < 2) {
    return (
      <span className="mind-spark-none">
        {card.path.length === 0 ? 'no stored updates' : '1 stored update'}
      </span>
    );
  }
  const d = card.path
    .map((point, index) => {
      const x = (index / (card.path.length - 1)) * width;
      const y = height - (point.value / 100) * height;
      return (index === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1);
    })
    .join('');
  const last = card.path[card.path.length - 1];
  return (
    <svg className="mind-spark" width={width} height={height} viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label={card.path.length + ' stored confidence updates, last ' + (last?.value ?? '')}>
      <line x1={0} x2={width} y1={height / 2} y2={height / 2} className="mind-spark-mid" />
      <path d={d} className="mind-spark-path" />
    </svg>
  );
}

function Thesis({ card }: { readonly card: ThesisCard }) {
  return (
    <li className="mind-thesis" data-status={card.status ?? 'none'}>
      <div className="mind-thesis-top">
        <span className="mind-thesis-status">{card.status ?? 'no signal'}{card.paperOnly ? ' · paper' : ''}</span>
        <span className="mind-thesis-conf">{card.confidence === null ? <span className="v2-hatch-label">no signal</span> : card.confidence}</span>
      </div>
      <h3>{card.name}</h3>
      <Spark card={card} />
      {card.falsifier === null ? null : <p className="mind-falsifier">Wrong if: {card.falsifier}</p>}
      <p className="mind-proof">theses · {card.id} · confidence · {card.updatedAt === null ? 'no signal' : pacific(card.updatedAt)}</p>
    </li>
  );
}

export function Mind({ model, steward, status }: { readonly model: MindModel; readonly steward: string; readonly status?: ReactNode }) {
  const counts = filterCounts(model.items);
  const groups: { month: string; items: MindItem[] }[] = [];
  for (const item of model.items) {
    const month = monthOf(item.at);
    const group = groups[groups.length - 1];
    if (group !== undefined && group.month === month) group.items.push(item);
    else groups.push({ month, items: [item] });
  }
  const withheld = Object.entries(model.withheld).filter(([, value]) => value > 0);
  const t = model.testCounts;
  return (
    <div className="mind-frame">
      <V2Nav here="mind" />
      <main className="mind-main">
        <header className="v2-identity">
          <span>Mind</span>
          <span className="v2-dot" aria-hidden="true" />
          <span>{steward}</span>
          <span className="v2-identity-age">as of {pacific(model.generatedAt)}{status}</span>
        </header>
        <h1 className="mind-title-big">What I believe, what I tested, what I learned.</h1>
        <p className="mind-lead">Every line below is a stored row. Most ideas die here, and that is the point: nothing trades until it beats the baseline on data it has never seen.</p>

        <section className="mind-ledger" aria-label="Strategy tests" data-region="tests">
          <div>
            <b>{t.killed}</b>
            <span>killed</span>
          </div>
          <div data-tone="survived">
            <b>{t.survived}</b>
            <span>survived</span>
          </div>
          <div>
            <b>{t.retired}</b>
            <span>retired</span>
          </div>
          <p className="mind-ledger-note">
            {t.placeholder} placeholder{t.placeholder === 1 ? '' : 's'} and {t.lookahead_invalid} look-ahead-invalid run{t.lookahead_invalid === 1 ? '' : 's'}, never credited · strategy_tests, {t.killed + t.survived + t.retired + t.placeholder + t.lookahead_invalid + t.other} rows
          </p>
        </section>

        <section className="mind-theses-wrap" aria-label="Theses" data-region="theses">
          <h2 className="mind-h2">Theses <span>{model.theses.length} · confidence 0–100, stored</span></h2>
          <ul className="mind-theses">
            {model.theses.map((card) => (
              <Thesis key={card.id} card={card} />
            ))}
          </ul>
        </section>

        <MindFilters counts={counts} olderMonths={Math.max(0, groups.length - 2)}>
          {groups.map((group, order) => (
            <section key={group.month} className="mind-month" aria-label={group.month} data-recent={order < 2 ? 'true' : 'false'}>
              <h2 className="mind-month-h">{group.month}</h2>
              <ol className="mind-list">
                {group.items.map((item) => (
                  <Item key={item.kind + ':' + item.id} item={item} />
                ))}
              </ol>
            </section>
          ))}
        </MindFilters>

        <footer className="mind-foot">
          {withheld.length === 0
            ? 'Nothing withheld.'
            : 'Withheld here because they name a restricted symbol (they stay in the ledger): ' + withheld.map(([table, value]) => value + ' ' + table).join(', ') + '.'}{' '}
          Other desks’ theses (prediction markets, memecoins) live on their own desks. Read-only snapshot of the ledger, {pacific(model.generatedAt)}.
        </footer>
      </main>
    </div>
  );
}
