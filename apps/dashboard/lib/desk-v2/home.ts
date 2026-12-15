import { readMarket } from './clock';
import { buildConstitution } from './constitution';
import { buildDayOne } from './day-one';
import { moneyText, pctPoints, signedMoneyText, signedPctPoints } from './format';
import { buildIsland } from './island';
import { buildLots, waterlineOf } from './lots';
import { parseDeskText, type DeskBundle } from './parse';
import { buildSince } from './since';
import { missing, traced } from './trace';
import type { HomeModel, HomeOptions } from './types';
import { latestVoice } from './voice';

export function buildHome(bundle: DeskBundle, options: HomeOptions): HomeModel {
  const lots = buildLots(bundle);
  const constitution = buildConstitution(bundle);
  const market = readMarket(options.now, bundle.book?.observedAt ?? null);
  const dayOne = buildDayOne(bundle);
  const letter = bundle.letter === null
    ? missing<string>('daily_letter', 'body', 'not_stored')
    : traced(bundle.letter.body, bundle.letter.table, bundle.letter.sessionDate, 'body', bundle.letter.publishedAt, null);

  return {
    generatedAt: bundle.generatedAt,
    accountLabel: bundle.book?.label ?? null,
    last4: bundle.book?.last4 ?? null,
    observedAt: bundle.book?.observedAt ?? null,
    nav: dayOne.nav,
    dayPnl: dayOne.dayPnl,
    vsStart: dayOne.vsStart,
    fromPeakPct: dayOne.fromPeakPct,
    deployedPct: dayOne.deployedPct,
    openRisk: dayOne.openRisk,
    figures: {
      nav: moneyText(dayOne.nav.value),
      day: signedMoneyText(dayOne.dayPnl.value),
      vsStart: signedMoneyText(dayOne.vsStart.value),
      fromPeak: signedPctPoints(dayOne.fromPeakPct.value),
      deployed: pctPoints(dayOne.deployedPct.value),
      openRisk: moneyText(dayOne.openRisk.value),
    },
    market,
    lots,
    waterline: waterlineOf(lots),
    island: buildIsland(bundle, lots, constitution, market),
    constitution,
    since: buildSince(bundle, options.lastSeenAt),
    dayOne,
    voice: latestVoice(bundle, 2),
    letter,
  };
}

export function homeProjection(
  text: string,
  now: string,
  lastSeenAt: string | null,
): { ok: true; model: HomeModel } | { ok: false; reason: string } {
  const parsed = parseDeskText(text);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  return { ok: true, model: buildHome(parsed.bundle, { now, lastSeenAt }) };
}
