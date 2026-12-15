import { pctPoints } from './format';
import type { DeskBundle } from './parse';
import { traced } from './trace';
import type { IslandItem, LotModel, MarketState, RuleLamp, Traced } from './types';
import { isForbiddenTradeSymbol } from './voice-guard';

const NEAR_PCT = 1;
const EARNINGS_WITHIN_DAYS = 1;
const ISLAND_CAP = 5;
const WORKING = new Set(['submitted', 'working']);

function sentenceTrace(sentence: string, basis: Traced<number> | Traced<string>): Traced<string> {
  return traced(sentence, basis.source ?? 'book', basis.row_id, basis.field ?? 'value', basis.observed_at, basis.writer);
}

export function buildIsland(
  bundle: DeskBundle,
  lots: readonly LotModel[],
  lamps: readonly RuleLamp[],
  market: MarketState,
): IslandItem[] {
  const items: IslandItem[] = [];

  const breaches = lots.filter((lot) => lot.distancePct.value !== null && lot.distancePct.value < 0);
  for (const lot of breaches) {
    const distance = lot.distancePct.value;
    if (distance === null) continue;
    const depth = pctPoints(Math.abs(distance)) ?? 'no signal';
    const sentence = `${lot.symbol} ${depth} under its line`;
    items.push({
      id: `breach:${lot.symbol}`,
      priority: 'breach',
      sentence,
      symbol: lot.symbol,
      glyph: 'breach',
      traced: sentenceTrace(sentence, lot.distancePct),
    });
  }

  for (const intent of bundle.intents) {
    if (!WORKING.has(intent.status)) continue;
    if (isForbiddenTradeSymbol(intent.symbol)) continue;
    const sentence = `${intent.symbol} order working`;
    items.push({
      id: `order:${intent.id}`,
      priority: 'order_working',
      sentence,
      symbol: intent.symbol,
      glyph: 'working',
      traced: traced(sentence, 'trade_intents', intent.id, 'status', intent.updatedAt, null),
    });
  }

  for (const lot of lots) {
    const distance = lot.distancePct.value;
    if (distance === null || distance < 0 || distance >= NEAR_PCT) continue;
    const depth = pctPoints(distance);
    const sentence = distance === 0 || depth === null
      ? `${lot.symbol} is on its line`
      : `${lot.symbol} ${depth} above line`;
    items.push({
      id: `near:${lot.symbol}`,
      priority: 'near_line',
      sentence,
      symbol: lot.symbol,
      glyph: 'near',
      traced: sentenceTrace(sentence, lot.distancePct),
    });
  }

  for (const lot of lots) {
    const days = lot.gateDays.value;
    if (days === null || days > EARNINGS_WITHIN_DAYS) continue;
    const sentence = days <= 0 ? `${lot.symbol} earnings today` : `${lot.symbol} earnings in ${days}d`;
    items.push({
      id: `earnings:${lot.symbol}`,
      priority: 'earnings_soon',
      sentence,
      symbol: lot.symbol,
      glyph: 'earnings',
      traced: sentenceTrace(sentence, lot.gateDays),
    });
  }

  if (market.stale) {
    const sentence = market.lightAge === null ? 'Quotes are not stored' : `Quotes are ${market.lightAge} old`;
    items.push({
      id: 'stale',
      priority: 'stale',
      sentence,
      symbol: null,
      glyph: 'stale',
      traced: traced(sentence, 'book', bundle.book?.observedAt ?? null, 'observed_at', bundle.book?.observedAt ?? null, bundle.book?.writer ?? null),
    });
  }

  for (const lamp of lamps) {
    if (lamp.state !== 'broken') continue;
    const sentence = `${lamp.label} ${lamp.detail}`;
    items.push({
      id: `rule:${lamp.id}`,
      priority: 'rule_broken',
      sentence,
      symbol: null,
      glyph: 'rule',
      traced: sentenceTrace(sentence, lamp.traced),
    });
  }

  const openCount = lots.length;
  const sentence = market.status === 'open' ? `Market open · ${openCount} lots` : market.sentence;
  items.push({
    id: 'market',
    priority: 'market',
    sentence,
    symbol: null,
    glyph: market.status === 'open' ? 'open' : 'closed',
    traced: traced(sentence, 'market_calendar', market.status, 'status', bundle.book?.observedAt ?? null, null),
  });

  return items.slice(0, ISLAND_CAP);
}
