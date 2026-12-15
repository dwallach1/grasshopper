import { formatSessionDay } from '../../../lib/desk-v2/clock';
import { signedFractionPct, signedMoneyText, signedPctPoints, moneyText } from '../../../lib/desk-v2/format';
import type { DayOne as DayOneModel, Traced } from '../../../lib/desk-v2/types';

import { NoSignal } from '../truth/NoSignal';
import { TruthTarget } from '../truth/TruthTarget';

export function DayOne({
  day,
  proved,
  onProve,
}: {
  day: DayOneModel;
  proved: Traced<number | string> | null;
  onProve: (traced: Traced<number | string>, display: string | null) => void;
}) {
  const peakDay = formatSessionDay(day.peakSession);
  const hit = day.hitRate.value === null ? null : `${(day.hitRate.value * 100).toFixed(1)}%`;
  return (
    <section className="wl-day" aria-label="Since Day One">
      <h2>{day.sinceLabel === null ? <NoSignal reason={null} /> : `Since ${day.sinceLabel}`}</h2>
      <Row label="vs start" traced={day.vsStart} text={signedMoneyText(day.vsStart.value)} note={signedFractionPct(day.vsStartPct.value)} proved={proved} onProve={onProve} />
      <Row label="from peak" traced={day.fromPeakPct} text={signedPctPoints(day.fromPeakPct.value)} note={peakDay} proved={proved} onProve={onProve} />
      <Row label="peak" traced={day.peak} text={moneyText(day.peak.value)} note={peakDay} proved={proved} onProve={onProve} />
      <Row label="SPY" traced={day.spy.spyReturn} text={signedFractionPct(day.spy.spyReturn.value)} note={day.spy.label.replace('SPY ', '')} proved={proved} onProve={onProve} />
      <Row label="book" traced={day.spy.bookReturn} text={signedFractionPct(day.spy.bookReturn.value)} note={day.spy.bookTo === null ? null : `through ${formatSessionDay(day.spy.bookTo) ?? day.spy.bookTo}`} proved={proved} onProve={onProve} />
      <Row
        label="trades"
        traced={day.trades}
        text={day.trades.value === null ? null : String(day.trades.value)}
        note={day.wins.value === null ? null : `${day.wins.value} wins${hit === null ? '' : ` · ${hit}`}`}
        proved={proved}
        onProve={onProve}
      />
      <Row label="expectancy" traced={day.expectancy} text={signedMoneyText(day.expectancy.value)} note="per closed trade" proved={proved} onProve={onProve} />
    </section>
  );
}

function Row({
  label,
  traced,
  text,
  note,
  proved,
  onProve,
}: {
  label: string;
  traced: Traced<number>;
  text: string | null;
  note: string | null;
  proved: Traced<number | string> | null;
  onProve: (traced: Traced<number | string>, display: string | null) => void;
}) {
  const hot = proved !== null && proved.source === traced.source && proved.field === traced.field && proved.row_id === traced.row_id;
  return (
    <TruthTarget traced={traced} hot={hot} label={label} display={text} className="wl-row" onProve={onProve}>
      <span>{label}</span>
      <span className={toneOf(text)}>{text ?? <NoSignal reason={traced.missing_reason} />}</span>
      <span>{note ?? ''}</span>
    </TruthTarget>
  );
}

function toneOf(text: string | null): string {
  if (text === null) return 'wl-flat';
  if (text.startsWith('−') || text.startsWith('-')) return 'wl-loss';
  if (text.startsWith('+')) return 'wl-gain';
  return 'wl-flat';
}
