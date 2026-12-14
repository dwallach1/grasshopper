import { afterEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

import { PLAYBOOK_RULE_KIND, type BeliefUpdateRow } from './beliefs';
import { MARK_NOT_IN_LEDGER } from './book-performance';
import { deskFromWire } from './desk-client';
import { fallbackTeam } from './desk-team';
import type { DeskPayload } from './ledger-types';
import { emptyLedgerWatchdog } from './ledger-watchdog';
import type { CycleRow, StrategyTestRow } from './ledger-types';
import { emptyStewardScorecard } from './steward-scorecard';

const AT = '2026-09-16T20:00:00.000Z';
const EARNINGS = 'earnings_gap_structure';
const WEATHER = 'weather_same_day_high';
const EARNINGS_SUMMARY = 'Gap leftovers are not a chase.';
const WEATHER_SUMMARY = 'Same-day high is the contract.';
const EARNINGS_FALSIFIER = 'A printed gap that still pays.';

const dom = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, {
  window: dom,
  document: dom.document,
  HTMLElement: dom.HTMLElement,
  HTMLButtonElement: dom.HTMLButtonElement,
  HTMLInputElement: dom.HTMLInputElement,
  HTMLTextAreaElement: dom.HTMLTextAreaElement,
  Element: dom.Element,
  Node: dom.Node,
  DocumentFragment: dom.DocumentFragment,
  SVGElement: dom.SVGElement,
  KeyboardEvent: dom.KeyboardEvent,
  MouseEvent: dom.MouseEvent,
  Event: dom.Event,
  navigator: dom.navigator,
  getComputedStyle: dom.getComputedStyle.bind(dom),
  requestAnimationFrame: dom.requestAnimationFrame.bind(dom),
  cancelAnimationFrame: dom.cancelAnimationFrame.bind(dom),
  MutationObserver: dom.MutationObserver,
  IS_REACT_ACT_ENVIRONMENT: true,
});

const { createElement, act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { BookPanel } = await import('../app/terminal/book-panel');

function belief(extra: Partial<BeliefUpdateRow> = {}): BeliefUpdateRow {
  return {
    id: extra.id ?? 'b-gap',
    thesis_id: extra.thesis_id ?? EARNINGS,
    domain_id: extra.domain_id ?? 'fallback-equity',
    agent_id: extra.agent_id ?? null,
    prior_confidence: extra.prior_confidence ?? 82,
    new_confidence: extra.new_confidence ?? 84,
    rationale: extra.rationale ?? 'No chase leftovers.',
    observed_at: extra.observed_at ?? AT,
    kind: extra.kind ?? PLAYBOOK_RULE_KIND,
    rules: extra.rules ?? ['no_chase_already_printed_leftovers'],
    steward: extra.steward ?? 'quantanamo',
    research_lesson_id: extra.research_lesson_id ?? null,
  };
}

function nameRow(symbol: string) {
  return {
    symbol,
    quantity: 10,
    average_cost: 10,
    cost: 100,
    mark: 11,
    pnl: 10,
    note: '',
    venue: 'equity' as const,
  };
}

function position(id: string, symbol: string, thesisId: string) {
  return {
    id,
    account_key: 'agentic-7638',
    symbol,
    status: 'open',
    quantity: 10,
    average_cost: 10,
    opened_at: AT,
    closed_at: null,
    next_review_at: null,
    thesis_id: thesisId,
    invalidation_price: 10.35,
    invalidation_note: 'Under the post-print base.',
  };
}

function desk(
  extraNames: ReturnType<typeof nameRow>[] = [],
  extraPositions: ReturnType<typeof position>[] = [],
  lessons: unknown[] = [],
): DeskPayload {
  return {
    ...wireDesk(extraNames, extraPositions, lessons),
    scorecard: {
      ...emptyStewardScorecard(),
      theses: [{
        thesis_id: EARNINGS,
        name: 'Earnings gap structure',
        steward: 'quantanamo',
        stated_confidence: 70,
        results_confidence: 56,
        outcome_implied_confidence: null,
        confidence_gap: null,
        priced_trades: 6,
        wins: 2,
        miscalibrated: false,
        thin: true,
        backtest_tests: 2,
        backtest_trades: 400,
        backtest_weight: 2,
        backtest_mean_ret: 0.004,
        backtest_effect: 'for',
        calibration_basis: 'stated_vs_hit_rate',
        expected_wins: null,
        expected_win_rate: null,
        calibration_trades: null,
        calibration_p: null,
      }],
    },
    watchdog: {
      ...emptyLedgerWatchdog(),
      available: true,
      exposure: [
        { steward: 'quantanamo', unit: 'USD', open_risk: 351.4, risk_budget: 550.06, used_share: 0.064, headroom: 198.66, over: false, risk_basis: 'to_invalidation' },
        { steward: 'oddsborne', unit: 'USD', open_risk: 0, risk_budget: 27.69, used_share: 0, headroom: 27.69, over: false, risk_basis: 'full_notional' },
        { steward: 'bandit', unit: 'SOL', open_risk: 0.2, risk_budget: 0.18, used_share: 1.1, headroom: -0.02, over: true, risk_basis: 'full_notional' },
      ],
    },
  };
}

function wireDesk(
  extraNames: ReturnType<typeof nameRow>[],
  extraPositions: ReturnType<typeof position>[],
  lessons: unknown[],
): DeskPayload {
  return deskFromWire({
    generated_at: AT,
    source: 'snapshot',
    snapshots: [],
    routines: [],
    book: {
      account_label: 'robinhood_agentic_7638',
      observed_at: AT,
      last4: '7638',
      buying_power: null,
      starting_nav: 5000,
      current_nav: 5157,
      cash: null,
      deployed: null,
      vs_start: 157,
      vs_start_note: MARK_NOT_IN_LEDGER,
      day_pnl: null,
      day_pnl_note: MARK_NOT_IN_LEDGER,
      vs_cost: null,
      vs_cost_note: MARK_NOT_IN_LEDGER,
      names: [nameRow('CODA'), ...extraNames],
    },
    positions: [position('ep-coda', 'CODA', EARNINGS), ...extraPositions],
    theses: [{
      id: EARNINGS,
      name: 'Earnings gap structure',
      summary: EARNINGS_SUMMARY,
      status: 'hardening',
      confidence: 70,
      time_horizon: 'days_to_weeks',
      stance: 'bullish',
      variant_perception: null,
      falsifier: EARNINGS_FALSIFIER,
      created_at: AT,
      updated_at: AT,
      symbols: ['CODA'],
      lots: [],
    }, {
      id: WEATHER,
      name: 'Same-day city-high weather',
      summary: WEATHER_SUMMARY,
      status: 'hardening',
      confidence: 70,
      time_horizon: 'hours',
      stance: 'bullish',
      variant_perception: null,
      falsifier: 'The city high misses the strike.',
      created_at: AT,
      updated_at: AT,
      symbols: [],
      lots: [],
    }],
    exposures: [],
    fills: [],
    intents: [],
    beliefs: [
      belief(),
      belief({
        id: 'b-weather',
        thesis_id: WEATHER,
        domain_id: 'fallback-prediction',
        observed_at: '2026-09-15T20:00:00.000Z',
        rationale: 'Kill into a no-bid close.',
        rules: ['no_bid_close'],
      }),
    ],
    lessons,
    team: fallbackTeam(),
    prediction_markets: {
      desk: 'ODDSBORNE',
      venue: 'prediction',
      markets: [],
      positions: [],
      orders: [],
      fills: [],
      pnl: [],
      notes: [],
    },
    meme_coins: {
      desk: 'BANDIT',
      venue: 'meme',
      tokens: [],
      positions: [],
      orders: [],
      fills: [],
      pnl: [],
      notes: [],
    },
  });
}

type Mounted = {
  host: HTMLElement;
  unmount: () => void;
};

async function mount(node: ReturnType<typeof createElement>): Promise<Mounted> {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(node);
  });
  return {
    host,
    unmount() {
      act(() => {
        root.unmount();
      });
      host.remove();
    },
  };
}

function button(host: ParentNode, selector: string): HTMLButtonElement {
  const node = host.querySelector(selector);
  if (!(node instanceof HTMLButtonElement)) {
    throw new Error(`missing button ${selector}`);
  }
  return node;
}

afterEach(() => {
  document.body.replaceChildren();
});


function lesson(id: number, summary: string, created = AT) {
  return {
    id,
    cycle_id: 1,
    test_id: null,
    thesis_id: EARNINGS,
    lesson_type: 'missed_swing',
    summary,
    market_regime: 'post_print_hold',
    incorporated: false,
    created_at: created,
  };
}

describe('Books page: one section per steward', () => {
  test('header line, open row says why and the exit, no public review queue', async () => {
    const view = await mount(createElement(BookPanel, { desk: desk(), nowIso: AT }));
    const sections = [...view.host.querySelectorAll('.books-steward')].map((node) => node.getAttribute('data-steward'));
    expect(sections).toEqual(['quantanamo', 'oddsborne', 'bandit']);
    const q = view.host.querySelector('[data-steward="quantanamo"]');
    expect(q?.querySelector('.books-line')?.textContent).toBe('$5,157 · +3.1% since start · risk $351 of $550');
    expect(q?.querySelector('.books-over')).toBeNull();
    const bandit = view.host.querySelector('[data-steward="bandit"]');
    expect(bandit?.querySelector('.books-over')?.textContent).toBe(' · over budget');
    expect(bandit?.querySelector('.books-line')?.textContent).toContain('risk 0.20 of 0.18 SOL');
    const coda = button(view.host, 'button.books-lot[data-lot="eq:CODA"]');
    expect(coda.querySelector('b')?.textContent).toBe('CODA');
    expect(coda.querySelector('.books-lot-amt')?.textContent).toBe('$110.00');
    expect(coda.querySelector('.books-lot-pnl')?.textContent).toBe('+$10.00 (+10.0%)');
    expect(coda.querySelector('.books-lot-pnl')?.classList.contains('up')).toBe(true);
    expect(coda.querySelector('.books-lot-why')?.textContent)
      .toBe('Earnings gap structure. Exits below $10.35.');
    expect(coda.querySelector('.books-lot-rules')).toBeNull();
    expect(coda.textContent).not.toContain('score');
    expect(coda.textContent).not.toContain('backtest');
    expect(coda.textContent).not.toContain('Rules in force');
    expect(coda.textContent).not.toContain('no chase');
    expect(view.host.querySelector('[data-steward="oddsborne"] .books-none')?.textContent).toBe('Nothing open right now.');
    expect(view.host.querySelector('[data-forecast]')).toBeNull();
    expect(view.host.textContent).not.toContain('Operator review');
    expect(view.host.textContent).not.toContain('To review');
    expect(view.host.querySelector('.thesis-page')).toBeNull();
    view.unmount();
  });

  test('oddsborne section says whether the odds beat the market', async () => {
    const payload = desk();
    payload.scorecard = {
      ...payload.scorecard!,
      forecast: [
        {
          steward: 'oddsborne', decision: 'all', thesis_id: null, all_theses: true,
          n: 75, brier: 0.209029, market_brier: 0.215499, brier_gap: -0.00647, skill: 0.030023,
          thin: false, excluded_no_book: 1,
        },
        {
          steward: 'oddsborne', decision: 'skip', thesis_id: null, all_theses: true,
          n: 69, brier: 0.216379, market_brier: 0.215233, brier_gap: 0.001146, skill: -0.005324,
          thin: false, excluded_no_book: 0,
        },
        {
          steward: 'oddsborne', decision: 'enter', thesis_id: null, all_theses: true,
          n: 6, brier: 0.124511, market_brier: 0.218547, brier_gap: -0.094036, skill: 0.43028,
          thin: true, excluded_no_book: 0,
        },
      ],
    };
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    const line = view.host.querySelector('[data-steward="oddsborne"] [data-forecast]');
    expect(line?.textContent).toBe(
      "ODDSBORNE's odds vs the market's: better than the market (75 settled). "
      + 'Worse than the market on bets it passed up (69). '
      + 'Better than the market on bets taken (6, too few to trust). '
      + '1 settled bet had no market price, left out.',
    );
    expect(line?.textContent).not.toMatch(/brier|skill|calibration/i);
    expect(view.host.querySelector('[data-steward="quantanamo"] [data-forecast]')).toBeNull();
    expect(view.host.querySelector('[data-steward="bandit"] [data-forecast]')).toBeNull();
    view.unmount();
  });

  test('visible surface has no ids, stated, or inval jargon', async () => {
    const view = await mount(createElement(BookPanel, { desk: desk(), nowIso: AT }));
    const text = view.host.textContent ?? '';
    expect(text).not.toContain(EARNINGS);
    expect(text).not.toContain(WEATHER);
    expect(text).not.toContain('stated');
    expect(text).not.toContain('inval');
    expect(text).not.toContain('hardening');
    await act(async () => {
      button(view.host, 'button.books-lot[data-lot="eq:CODA"]').click();
    });
    const detail = view.host.querySelector('.books-detail')?.textContent ?? '';
    expect(detail).not.toContain(EARNINGS);
    expect(detail).not.toContain('stated');
    expect(detail).not.toContain('inval');
    expect(detail).not.toContain('playbook_rule');
    view.unmount();
  });

  test('tapping a position opens its detail with the thesis, beliefs, and exit plan', async () => {
    const view = await mount(createElement(BookPanel, { desk: desk(), nowIso: AT }));
    await act(async () => {
      button(view.host, 'button.books-lot[data-lot="eq:CODA"]').click();
    });
    const detail = view.host.querySelector('.books-detail');
    expect(detail?.querySelector('h2')?.textContent).toBe('CODA');
    expect(detail?.getAttribute('data-desk-nested-scroll')).toBe('1');
    expect(view.host.querySelector('.books-stage')?.getAttribute('data-reading')).toBe('1');
    expect(detail?.textContent).toContain('QUANTANAMO · open position');
    expect(detail?.textContent).toContain('Under the post-print base.');
    expect(detail?.querySelector('h3')?.textContent).toBe('Earnings gap structure');
    expect(detail?.textContent).toContain(EARNINGS_SUMMARY);
    expect(detail?.querySelector('.thesis-page-falsifier')?.textContent).toBe(`Wrong if ${EARNINGS_FALSIFIER}`);
    expect(detail?.textContent).toContain('Track record: 6 trades + 2 backtests, score 56 · 2 wins');
    expect(detail?.textContent).toContain('Backtests: 2 logged (400 trades), +0.40% per trade after costs, counts for the score');
    expect(detail?.textContent).toContain('No chase leftovers.');
    expect(detail?.textContent).toContain('no chase already printed leftovers');
    expect(detail?.textContent).toContain('Rules in force');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(view.host.querySelector('.books-detail')).toBeNull();
    expect(view.host.querySelector('.books-stage')?.getAttribute('data-reading')).toBe('0');
    view.unmount();
  });

  test('earnings gap detail keeps process rules beside kill and negative_result', async () => {
    const payload = desk();
    payload.beliefs = [
      belief({
        id: 'b-80',
        observed_at: '2026-10-01T18:00:00.000Z',
        rationale: 'Walk-forward autopsy: kill.',
        rules: ['kill'],
      }),
      belief({
        id: 'b-79',
        observed_at: '2026-10-01T17:00:00.000Z',
        rationale: 'Walk-forward autopsy: negative result.',
        rules: ['negative_result'],
      }),
      belief({
        id: 'b-78',
        observed_at: '2026-10-01T16:00:00.000Z',
        rationale: 'Earlier negative result, same slug.',
        rules: ['negative_result'],
      }),
      belief({
        id: 'b-quality',
        observed_at: '2026-09-18T15:00:00.000Z',
        rationale: 'Drawdown into the print can still be the structure.',
        rules: ['quality_drawdown_into_print'],
      }),
      belief({
        id: 'b-recycle',
        observed_at: '2026-09-17T15:00:00.000Z',
        rules: ['recycle_over_exact_tp'],
      }),
      belief(),
    ];
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    await act(async () => {
      button(view.host, 'button.books-lot[data-lot="eq:CODA"]').click();
    });
    const detail = view.host.querySelector('.books-detail');
    expect(detail?.querySelector('.book-rules-domain')?.textContent).toBe('Stocks');
    const rules = [...(detail?.querySelectorAll('.book-rules li') ?? [])].map((node) => node.textContent ?? '');
    expect(rules.some((line) => line.includes('quality drawdown into print'))).toBe(true);
    expect(rules.some((line) => line.includes('recycle over exact tp'))).toBe(true);
    expect(rules.some((line) => line.includes('no chase already printed leftovers'))).toBe(true);
    expect(rules.some((line) => line.includes('kill'))).toBe(true);
    expect(rules.filter((line) => line.includes('negative result'))).toHaveLength(2);
    expect(detail?.textContent).not.toMatch(/Rules in force quality drawdown/);
    expect(detail?.textContent).toContain('Walk-forward autopsy: kill.');
    expect(detail?.textContent).toContain('Drawdown into the print can still be the structure.');
    view.unmount();
  });

  test('one watched idea is a short line; a tap opens that thesis', async () => {
    const view = await mount(createElement(BookPanel, { desk: desk(), nowIso: AT }));
    expect(view.host.querySelector('[data-steward="quantanamo"] .books-fold-toggle')).toBeNull();
    const idea = button(view.host, `button.books-idea[data-thesis="${WEATHER}"]`);
    expect(idea.getAttribute('data-watch')).toBe('1');
    expect(idea.textContent).toBe('Watching · Same-day city-high weather');
    expect(idea.textContent).not.toContain('score');
    expect(idea.textContent).not.toContain('not scored');
    idea.focus();
    expect(document.activeElement).toBe(idea);
    await act(async () => {
      idea.click();
    });
    const hiddenList = view.host.querySelector('.books');
    expect(hiddenList?.getAttribute('aria-hidden')).toBe('true');
    expect(hiddenList?.contains(document.activeElement)).toBe(false);
    const detail = view.host.querySelector('.books-detail');
    expect(detail?.querySelector('h2')?.textContent).toBe('Same-day city-high weather');
    expect(detail?.textContent).toContain(WEATHER_SUMMARY);
    expect(detail?.textContent).toContain('Kill into a no-bid close.');
    expect(detail?.textContent).toContain('No positions on this idea yet.');
    await act(async () => {
      button(view.host, '.thesis-page-back').click();
    });
    expect(view.host.querySelector('.books-detail')).toBeNull();
    view.unmount();
  });

  test('several watched ideas stay behind one line until it opens', async () => {
    const payload = desk();
    payload.theses = [...payload.theses, {
      id: 'second_watch',
      name: 'Second watch idea',
      summary: 'Another idea with nothing open.',
      status: 'hardening',
      confidence: 60,
      time_horizon: 'days',
      stance: 'neutral',
      variant_perception: null,
      falsifier: null,
      created_at: AT,
      updated_at: AT,
      symbols: [],
      lots: [],
    }];
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    const toggle = button(view.host, '[data-steward="quantanamo"] .books-fold-toggle');
    expect(toggle.textContent).toContain('Watching · 2 ideas');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(view.host.querySelector('button.books-idea')).toBeNull();
    await act(async () => {
      toggle.click();
    });
    const idea = button(view.host, `button.books-idea[data-thesis="${WEATHER}"]`);
    expect(idea.getAttribute('data-watch')).toBeNull();
    expect(idea.textContent).toContain('Same-day city-high weather');
    await act(async () => {
      idea.click();
    });
    expect(view.host.querySelector('.books-detail h2')?.textContent).toBe('Same-day city-high weather');
    view.unmount();
  });

  test('open lessons lead with the oldest, and show all past five', async () => {
    const lessons = Array.from({ length: 7 }, (_, index) => lesson(
      index + 1,
      `Lesson ${index + 1}`,
      `2026-09-1${index}T20:00:00.000Z`,
    ));
    const view = await mount(createElement(BookPanel, { desk: desk([], [], lessons), nowIso: AT }));
    await act(async () => {
      button(view.host, 'button.books-lot[data-lot="eq:CODA"]').click();
    });
    const shown = () => [...view.host.querySelectorAll('.books-lessons li p')].map((node) => node.textContent);
    expect(view.host.querySelector('.books-detail')?.textContent).toContain('Ready to write into the playbook · 7');
    expect(shown()).toEqual(['Lesson 1', 'Lesson 2', 'Lesson 3', 'Lesson 4', 'Lesson 5']);
    expect(view.host.querySelector('.books-lessons li span')?.textContent).toContain('missed swing · post print hold');
    expect(view.host.querySelector('.books-lesson-age')?.textContent).toContain('Open');
    await act(async () => {
      button(view.host, '.books-more').click();
    });
    expect(shown()).toHaveLength(7);
    view.unmount();
  });

  test('a survived test sits with the lesson that cites it, and a placeholder does not', async () => {
    const survived: StrategyTestRow = {
      id: 40,
      external_key: 'serial-negative-reactor-hold-vs-exit-v1-20261016',
      cycle_id: 144,
      variant_label: 'serial-negative-reactor-hold-vs-exit-v1',
      status: 'survived',
      total_return: 0.932264,
      max_drawdown: -0.242176,
      deflated_sharpe: -0.067909,
      cost_multiplier: 1,
      stress_regime: null,
      failure_reason: null,
      autopsy: null,
      tested_at: AT,
      price_source: null,
      window_start: '2025-10-06',
      window_end: '2026-10-15',
      symbols: ['AAPL'],
      params_json: null,
    };
    const placeholder: StrategyTestRow = { ...survived, id: 1, status: 'placeholder', total_return: 11.2, variant_label: 'power-breadth-v4' };
    const cycle: CycleRow = {
      id: 144,
      external_key: 'cycle-144',
      thesis_id: EARNINGS,
      hypothesis: 'Hold through the print.',
      preregistered_outcome: 'Hold beats the exit.',
      preregistered_at: AT,
      stage: 'tested',
      status: 'complete',
      iteration: 1,
      market_regime: null,
    };
    const payload = desk([], [], [{
      ...lesson(132, 'Test 40 survived the preregistered rule.'),
      test_id: 40,
      lesson_type: 'pattern_confirm',
    }]);
    payload.tests = [survived, placeholder];
    payload.cycles = [cycle];
    payload.backtest_artifacts = [{
      id: 143,
      test_id: 40,
      thesis_id: EARNINGS,
      artifact_kind: 'summary_json',
      title: 'summary',
      mime_type: 'application/json',
      payload_json: {
        mean_diff_a_minus_b: 0.019635894872020693,
        bootstrap90_diff: [0.005222170077015214, 0.03414937865245927],
        hit_a: 0.7,
        hit_b: 0.5,
        trade_count: 50,
        total_return_a_book: 0.9322635607284417,
        spy_same_dates_book: 0.09744632442763934,
        events: [{ symbol: 'NFLX', note: 'do not publish the blotter' }],
      },
      payload_items: null,
      payload_text: null,
      storage_bucket: null,
      storage_path: null,
      source: 'robinhood_mcp',
      created_at: AT,
    }];
    payload.counts = { ...payload.counts, tests_survived: 0, tests_killed: 0 };
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    await act(async () => {
      button(view.host, 'button.books-lot[data-lot="eq:CODA"]').click();
    });
    const detail = view.host.querySelector('.books-detail');
    expect(detail?.textContent).toContain('Tests · 1');
    expect(detail?.textContent).toContain('hold-through beat selling before by +1.96 pts/trade (90% CI +0.52 to +3.41), hit 70% vs 50%, n=50');
    expect(detail?.textContent).toContain('1-yr compounded book +93.2% (SPY +9.7%)');
    expect(detail?.textContent).not.toContain('return +93.2%');
    expect(detail?.textContent).not.toContain('do not publish the blotter');
    expect(detail?.textContent).not.toContain('power breadth');
    expect(detail?.querySelector('[data-test="40"]')?.getAttribute('data-status')).toBe('survived');
    expect(detail?.querySelector('.books-lessons [data-linked-test="40"]')?.textContent).toContain('hold-through beat selling before');
    expect(detail?.querySelector('.books-lessons [data-linked-test="40"]')?.textContent).toContain('passed');
    expect(detail?.querySelector('.books-lesson-wait')).toBeNull();
    view.unmount();
  });

  test('an open lesson says which queued test it is waiting on', async () => {
    const queued: StrategyTestRow = {
      id: 41,
      external_key: 'gap-follow-v1',
      cycle_id: 160,
      variant_label: 'gap-follow-v1',
      status: 'queued',
      total_return: null,
      max_drawdown: null,
      deflated_sharpe: null,
      cost_multiplier: 1,
      stress_regime: null,
      failure_reason: null,
      autopsy: null,
      tested_at: '2026-10-16T23:31:00.000Z',
      price_source: null,
      window_start: '2026-10-01',
      window_end: '2026-10-15',
      symbols: ['NFLX'],
      params_json: null,
    };
    const payload = desk([], [], [
      { ...lesson(134, 'The follow-through is preregistered as strategy_test #41.'), test_id: 41 },
      lesson(200, 'A later check is still unnamed.'),
    ]);
    payload.tests = [queued];
    payload.cycles = [{
      id: 160,
      external_key: 'cycle-160',
      thesis_id: EARNINGS,
      hypothesis: 'The gap follows through.',
      preregistered_outcome: 'Mean return stays positive.',
      preregistered_at: AT,
      stage: 'preregistered',
      status: 'open',
      iteration: 1,
      market_regime: null,
    }];
    payload.lesson_waits = [
      {
        lesson_id: 134,
        thesis_id: EARNINGS,
        test_id: 41,
        test_status: 'queued',
        age_days: 4,
      },
      {
        lesson_id: 200,
        thesis_id: EARNINGS,
        test_id: 99,
        test_status: 'queued',
        age_days: null,
      },
    ];
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    await act(async () => {
      button(view.host, 'button.books-lot[data-lot="eq:CODA"]').click();
    });
    const lines = [...view.host.querySelectorAll('.books-lesson-wait')].map((node) => node.textContent);
    expect(lines).toEqual([
      'Waiting on test 41, queued 4 days',
      'Waiting on test 99, still queued',
    ]);
    expect(view.host.querySelector('.books-detail')?.textContent).toContain('Still waiting on a test · 2');
    expect(view.host.querySelector('[data-lesson-lane="ready"]')).toBeNull();
    expect([...view.host.querySelectorAll('[data-lesson-lane="waiting"] [data-lesson]')].map((node) => node.getAttribute('data-lesson')))
      .toEqual(['134', '200']);
    expect(view.host.querySelector('.books-detail')?.textContent).not.toContain('stale_queued');
    expect(view.host.querySelector('.books-detail')?.textContent).not.toContain('v_open_lesson');
    view.unmount();
  });

  test('a killed test sits ready to write, and a queued test stays in the waiting group', async () => {
    const payload = desk([], [], [
      lesson(142, 'An old structure note still needs a decision.', '2026-10-20T16:00:00.000Z'),
      { ...lesson(203, 'Waiting on a test that already finished.', '2026-11-04T00:29:52.000Z'), test_id: 51 },
      { ...lesson(134, 'The follow-through is preregistered as strategy_test #41.', '2026-11-03T16:00:00.000Z'), test_id: 41 },
    ]);
    payload.lesson_waits = [
      { lesson_id: 203, thesis_id: EARNINGS, test_id: 51, test_status: 'killed', age_days: 1 },
      { lesson_id: 134, thesis_id: EARNINGS, test_id: 41, test_status: 'queued', age_days: 4 },
    ];
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: '2026-11-04T18:00:00.000Z' }));
    await act(async () => {
      button(view.host, 'button.books-lot[data-lot="eq:CODA"]').click();
    });
    const ready = view.host.querySelector('ul[data-lesson-lane="ready"]');
    const waiting = view.host.querySelector('ul[data-lesson-lane="waiting"]');
    if (!(ready instanceof HTMLElement) || !(waiting instanceof HTMLElement)) throw new Error('missing lesson groups');
    expect(view.host.querySelector('.books-detail')?.textContent).toContain('Needs a disposition · 1');
    expect(view.host.querySelector('.books-detail')?.textContent).toContain('Ready to write into the playbook · 1');
    expect(view.host.querySelector('.books-detail')?.textContent).toContain('Still waiting on a test · 1');
    expect([...ready.querySelectorAll('[data-lesson]')].map((node) => node.getAttribute('data-lesson'))).toEqual(['142']);
    const needs = view.host.querySelector('ul[data-lesson-lane="needs_disposition"]');
    expect([...needs!.querySelectorAll('[data-lesson]')].map((node) => node.getAttribute('data-lesson'))).toEqual(['203']);
    expect(needs?.querySelector('[data-lesson="203"] .books-lesson-wait')?.textContent).toBe('Test 51 killed, 1 day ago');
    expect(needs?.textContent).not.toContain('Waiting on test');
    expect(ready?.querySelector('[data-lesson="142"] .books-lesson-age')?.textContent).toBe('Open 15 days');
    expect(ready?.textContent).not.toContain('The follow-through is preregistered');
    expect([...waiting.querySelectorAll('[data-lesson]')].map((node) => node.getAttribute('data-lesson'))).toEqual(['134']);
    expect(waiting?.querySelector('.books-lesson-wait')?.textContent).toBe('Waiting on test 41, queued 4 days');
    expect(waiting?.querySelector('.books-lesson-age')?.textContent).toBe('Open 1 day');
    view.unmount();
  });

  test('a closed lot shows its lesson beside the confidence move, and a finished test is ready to decide', async () => {
    const now = '2026-11-04T18:00:00.000Z';
    const payload = desk([], [{
      ...position('ep-rmbs', 'RMBS', EARNINGS),
      status: 'closed',
      quantity: 0,
      closed_at: '2026-11-04T16:06:16.000Z',
    }], [
      lesson(212, 'RMBS: the line was paid in full.', '2026-11-04T16:07:31.000Z'),
      lesson(142, 'An old structure note still needs a decision.', '2026-10-20T16:00:00.000Z'),
      { ...lesson(203, 'Waiting on a test that already finished.', '2026-11-04T00:29:52.000Z'), test_id: 51 },
    ]);
    payload.beliefs = [
      ...payload.beliefs,
      {
        ...belief(),
        id: 'b-rmbs',
        kind: 'trade_close_lesson',
        research_lesson_id: '212',
        lot_id: 'ep-rmbs',
        prior_confidence: 32,
        new_confidence: 30,
        pnl_sign: -1,
        rationale: 'The close taught that the line distance was paid.',
        rules: [],
      },
    ];
    payload.lesson_waits = [{
      lesson_id: 203,
      thesis_id: EARNINGS,
      test_id: 51,
      test_status: 'killed',
      age_days: 1,
    }];
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: now }));
    const closedFold = [...view.host.querySelectorAll('button.books-fold-toggle')]
      .find((node) => node.textContent?.includes('Closed'));
    if (!(closedFold instanceof HTMLButtonElement)) throw new Error('missing closed fold');
    await act(async () => {
      closedFold.click();
    });
    await act(async () => {
      button(view.host, 'button.books-lot[data-lot="eq-closed:ep-rmbs"]').click();
    });
    const detail = view.host.querySelector('.books-detail');
    expect(detail?.textContent).toContain('RMBS: the line was paid in full.');
    expect(detail?.querySelector('.books-close-move')?.textContent).toBe('confidence 32 → 30 · loss');
    expect(detail?.querySelector('.books-close-move')?.textContent).not.toMatch(/\$|18/);
    expect(detail?.textContent).toContain('Needs a disposition · 1');
    expect(detail?.textContent).toContain('Ready to write into the playbook · 1');
    expect(detail?.textContent).toContain('Recorded from a close · 1');
    expect(detail?.textContent).not.toContain('Ready to write into the playbook · 3');
    expect(detail?.querySelector('[data-lesson-lane="waiting"]')).toBeNull();
    expect(detail?.querySelector('[data-lesson="142"] .books-lesson-age')?.textContent).toBe('Open 15 days');
    expect(detail?.querySelector('[data-lesson="142"]')?.getAttribute('data-stale')).toBe('1');
    expect(detail?.querySelector('[data-lesson="203"] .books-lesson-wait')?.textContent)
      .toBe('Test 51 killed, 1 day ago');
    expect(detail?.querySelector('[data-lesson="203"] .books-lesson-wait')?.textContent).not.toContain('Waiting on test');
    expect(detail?.querySelector('[data-lesson="212"]')?.getAttribute('data-scored')).toBe('1');
    view.unmount();
  });

  test('a closed prediction uses a short name; the question is in the detail', async () => {
    const base = desk();
    const withPm: DeskPayload = {
      ...base,
      prediction_markets: {
        ...base.prediction_markets,
        markets: [{
          id: 'm-fed',
          venue: 'prediction',
          slug: 'rdc-usfed-fomc-2026-09-16-hike25',
          question: 'Fed Decision in September — 25 bps Increase',
          status: 'resolved',
          close_time: null,
          last_yes: null,
          last_no: null,
          last_marked_at: null,
          thesis_id: null,
          rules_summary: null,
        }],
        positions: [{
          id: 'p-fed',
          market_id: 'm-fed',
          account_key: 'polymarket-us-primary',
          thesis_id: null,
          outcome: 'yes',
          status: 'closed',
          quantity: 42,
          average_cost: 0.46,
          mark: 1,
          mark_at: AT,
          thesis_text: null,
          untagged: 'historical',
        }],
      },
    };
    const view = await mount(createElement(BookPanel, { desk: withPm, nowIso: AT }));
    const toggle = button(view.host, '[data-steward="oddsborne"] .books-fold-toggle');
    expect(toggle.textContent).toContain('Closed · 1');
    await act(async () => {
      toggle.click();
    });
    const row = button(view.host, 'button.books-lot[data-lot="pm:p-fed"]');
    expect(row.querySelector('b')?.textContent).toBe('Fed, up 25 bps');
    expect(row.textContent).not.toContain('Fed Decision in September');
    expect(row.textContent).not.toContain('rdc-usfed');
    expect(row.querySelector('.books-lot-pnl')?.textContent).toBe('+$22.68 (+117.4%)');
    expect(row.querySelector('.books-lot-why')?.textContent).toBe('Opened before theses were tracked.');
    expect(row.querySelector('.books-lot-rules')).toBeNull();
    await act(async () => {
      row.click();
    });
    const detail = view.host.querySelector('.books-detail');
    expect(detail?.querySelector('h2')?.textContent).toBe('Fed, up 25 bps');
    expect(detail?.querySelector('.books-question')?.textContent).toBe('Fed Decision in September — 25 bps Increase');
    view.unmount();
  });

  test('a closed row waiting on its lesson says so; an open row and a quiet header do not', async () => {
    const base = desk();
    const withGap: DeskPayload = {
      ...base,
      watchdog: {
        ...(base.watchdog ?? emptyLedgerWatchdog()),
        learning_gaps: { quantanamo: 0, oddsborne: 2, bandit: 0 },
        learning_gap_lots: [
          { steward: 'oddsborne', lot_table: 'pm_positions', lot_id: 'p-mia' },
          { steward: 'oddsborne', lot_table: 'pm_positions', lot_id: 'p-ten' },
        ],
      },
      theses: [
        ...(base.theses ?? []),
        {
          id: 'sports_devig_maker_edge',
          name: 'Sports maker bids vs sportsbook no-vig fair (ODDSBORNE)',
          summary: 'Bid the maker side under the no-vig line.',
          status: 'hardening',
          confidence: 50,
          time_horizon: 'days',
          stance: 'neutral',
          variant_perception: null,
          falsifier: 'The no-vig line is wrong.',
          created_at: AT,
          updated_at: AT,
          symbols: [],
          lots: [],
        },
      ],
      prediction_markets: {
        ...base.prediction_markets,
        markets: [{
          id: 'm-mia',
          venue: 'prediction',
          slug: 'aec-nfl-mia-min-2026-10-04',
          question: 'Who will win in the upcoming football event Miami Dolphins vs Minnesota Vikings scheduled for October 4, 2026 at 8:05 PM UTC?',
          status: 'open',
          close_time: null,
          last_yes: 0.075,
          last_no: 0.925,
          last_marked_at: AT,
          thesis_id: 'sports_devig_maker_edge',
          rules_summary: null,
        }],
        positions: [{
          id: 'p-mia',
          market_id: 'm-mia',
          account_key: 'polymarket-us-primary',
          thesis_id: 'sports_devig_maker_edge',
          outcome: 'yes',
          status: 'closed',
          quantity: 13,
          average_cost: 0.158,
          mark: 0.075,
          mark_at: AT,
          opened_at: AT,
          closed_at: AT,
          thesis_text: null,
        }, {
          id: 'p-open',
          market_id: 'm-mia',
          account_key: 'polymarket-us-primary',
          thesis_id: 'sports_devig_maker_edge',
          outcome: 'no',
          status: 'open',
          quantity: 10,
          average_cost: 0.4,
          mark: 0.42,
          mark_at: AT,
          thesis_text: null,
        }],
      },
    };
    const view = await mount(createElement(BookPanel, { desk: withGap, nowIso: AT }));
    expect(view.host.querySelector('[data-steward="oddsborne"] .books-line')?.textContent)
      .toContain('2 closes with no lesson yet');
    expect(view.host.querySelector('[data-steward="quantanamo"] .books-line')?.textContent)
      .not.toContain('no lesson');
    const open = button(view.host, 'button.books-lot[data-lot="pm:p-open"]');
    expect(open.textContent).not.toContain('No lesson written yet');
    const toggle = [...view.host.querySelectorAll('[data-steward="oddsborne"] .books-fold-toggle')]
      .find((node) => node.textContent?.includes('Closed'));
    if (!(toggle instanceof view.host.ownerDocument.defaultView!.HTMLButtonElement) && !(toggle instanceof HTMLButtonElement)) {
      throw new Error('missing closed fold');
    }
    await act(async () => {
      (toggle as HTMLButtonElement).click();
    });
    const closed = button(view.host, 'button.books-lot[data-lot="pm:p-mia"]');
    expect(closed.querySelector('b')?.textContent).toBe('Dolphins');
    expect(closed.querySelector('.books-lot-why')?.textContent).toContain('No lesson written yet.');
    await act(async () => {
      closed.click();
    });
    expect(view.host.querySelector('.books-detail')?.textContent).toContain('No lesson written yet.');
    view.unmount();
  });

  test('a closed equity clip shows lesson owed, the lesson, a covering lesson, or a belief', async () => {
    const burl = 'f7715396-6077-4cac-a33d-37030c0863a2';
    const olli = '7afdd154-0d40-48b9-a36c-49c311bc12f9';
    const urbn = '74b1eafc-05d2-4f30-8a89-87bd8ba49ab4';
    const mrvl = '1bedb1b3-96ef-482b-a51c-95c95c43943f';
    const iren = 'd2c144b0-2535-4c51-bf7f-dc593dca86da';
    const payload = desk([], [
      { ...position(burl, 'BURL', EARNINGS), status: 'closed', closed_at: '2026-12-03T14:36:24.943Z', quantity: 0 },
      { ...position(olli, 'OLLI', EARNINGS), status: 'closed', closed_at: '2026-12-08T14:40:02.075Z', quantity: 0 },
      { ...position(urbn, 'URBN', EARNINGS), status: 'closed', closed_at: '2026-11-25T14:52:12.585Z', quantity: 0 },
      { ...position(mrvl, 'MRVL', EARNINGS), status: 'closed', closed_at: '2026-12-04T16:02:59.516Z', quantity: 0 },
      { ...position(iren, 'IREN', EARNINGS), status: 'closed', closed_at: '2026-08-28T13:46:18.317Z', quantity: 0 },
    ], [{
      id: 42,
      cycle_id: 1,
      test_id: null,
      thesis_id: EARNINGS,
      lesson_type: 'trade_close_lesson',
      summary: 'BURL closed through the line.',
      market_regime: null,
      incorporated: false,
      episode_id: burl,
      created_at: AT,
    }]);
    payload.beliefs = [...payload.beliefs, {
      ...belief({
        id: 'b-urbn',
        kind: 'trade_close_lesson',
        rationale: 'URBN open-bell defers the line.',
        rules: [],
      }),
      lot_id: urbn,
      lot_table: 'position_episodes',
    }];
    payload.clip_dispositions = [{ episode_id: mrvl, reason: 'already_covered', lesson_id: 17 }];
    payload.owed_closed_clips = [{
      episode_id: olli,
      symbol: 'OLLI',
      closed_at: '2026-12-08T14:40:02.075Z',
      due_at: '2026-12-09T21:00:00.000Z',
      overdue: true,
    }];
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    const toggle = [...view.host.querySelectorAll('[data-steward="quantanamo"] .books-fold-toggle')]
      .find((node) => node.textContent?.includes('Closed'));
    if (!(toggle instanceof HTMLButtonElement)) throw new Error('missing closed fold');
    await act(async () => {
      toggle.click();
    });
    expect(button(view.host, `button.books-lot[data-lot="eq-closed:${burl}"]`).textContent).toContain('lesson #42');
    expect(button(view.host, `button.books-lot[data-lot="eq-closed:${olli}"]`).textContent).toContain('lesson owed');
    expect(button(view.host, `button.books-lot[data-lot="eq-closed:${iren}"]`).textContent).toContain('pre-window');
    expect(button(view.host, `button.books-lot[data-lot="eq-closed:${iren}"]`).textContent).not.toContain('lesson owed');
    expect(button(view.host, `button.books-lot[data-lot="eq-closed:${mrvl}"]`).textContent).toContain('covered by #17');
    expect(button(view.host, `button.books-lot[data-lot="eq-closed:${urbn}"]`).textContent).toContain('belief');
    expect(button(view.host, 'button.books-lot[data-lot="eq:CODA"]').textContent).not.toContain('lesson owed');
    await act(async () => {
      button(view.host, `button.books-lot[data-lot="eq-closed:${burl}"]`).click();
    });
    const detail = view.host.querySelector('.thesis-page');
    expect(detail?.textContent).toContain('lesson #42');
    expect(detail?.querySelector(`button.books-lot[data-lot="eq-closed:${olli}"]`)?.textContent).toContain('lesson owed');
    view.unmount();
  });

  test('one watched idea stays its own line when other ideas are not being watched', async () => {
    const payload = desk();
    payload.theses = [...payload.theses, {
      id: 'old_gap',
      name: 'Old gap idea',
      summary: 'Passed on after the print.',
      status: 'rejected',
      confidence: 20,
      time_horizon: 'days',
      stance: 'bullish',
      variant_perception: null,
      falsifier: null,
      created_at: AT,
      updated_at: AT,
      symbols: [],
      lots: [],
      venues: ['equity'],
    }];
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    const section = view.host.querySelector('[data-steward="quantanamo"]');
    const idea = button(view.host, `button.books-idea[data-thesis="${WEATHER}"]`);
    expect(idea.getAttribute('data-watch')).toBe('1');
    expect(idea.textContent).toBe('Watching · Same-day city-high weather');
    const toggle = button(view.host, '[data-steward="quantanamo"] .books-fold-toggle');
    expect(toggle.textContent).toContain('Not watching · 1 idea');
    expect(section?.textContent).not.toContain('set aside');
    expect(section?.textContent).not.toContain('score');
    await act(async () => {
      toggle.click();
    });
    await act(async () => {
      button(view.host, 'button.books-idea[data-thesis="old_gap"]').click();
    });
    expect(view.host.querySelector('.books-detail')?.textContent).toContain('set aside');
    view.unmount();
  });

  test('a football row names the side; the question stays in the detail', async () => {
    const base = desk();
    const sports = 'sports_devig_maker_edge';
    const dolphins = 'Who will win in the upcoming football event Miami Dolphins vs Minnesota Vikings scheduled for October 4, 2026 at 8:05 PM UTC?';
    const titans = 'Who will win in the upcoming football event Tennessee Titans vs Baltimore Ravens scheduled for October 4, 2026 at 5:00 PM UTC?';
    const withPm: DeskPayload = {
      ...base,
      theses: [...base.theses, {
        id: sports,
        name: 'Sports maker bids vs sportsbook no-vig fair',
        summary: 'Bid under the no-vig fair.',
        status: 'forming',
        confidence: 60,
        time_horizon: 'days',
        stance: 'neutral',
        variant_perception: null,
        falsifier: 'The bid is no longer cheap.',
        created_at: AT,
        updated_at: AT,
        symbols: [],
        lots: [],
        venues: ['prediction'],
      }],
      prediction_markets: {
        ...base.prediction_markets,
        markets: [{
          id: 'm-mia',
          venue: 'prediction',
          slug: 'aec-nfl-mia-min-2026-10-04',
          question: dolphins,
          status: 'open',
          close_time: null,
          last_yes: 0.1625,
          last_no: null,
          last_marked_at: AT,
          thesis_id: sports,
          rules_summary: null,
        }, {
          id: 'm-ten',
          venue: 'prediction',
          slug: 'aec-nfl-ten-bal-2026-10-04',
          question: titans,
          status: 'open',
          close_time: null,
          last_yes: 0.1475,
          last_no: null,
          last_marked_at: AT,
          thesis_id: sports,
          rules_summary: null,
        }],
        positions: [{
          id: 'p-mia',
          market_id: 'm-mia',
          account_key: 'polymarket-us-primary',
          thesis_id: sports,
          outcome: 'yes',
          status: 'open',
          quantity: 13,
          average_cost: 0.158,
          mark: 0.1625,
          mark_at: AT,
          thesis_text: null,
          untagged: null,
          invalidation_price: 0.1018,
          invalidation_note: null,
        }, {
          id: 'p-ten',
          market_id: 'm-ten',
          account_key: 'polymarket-us-primary',
          thesis_id: sports,
          outcome: 'yes',
          status: 'open',
          quantity: 14,
          average_cost: 0.146,
          mark: 0.1475,
          mark_at: AT,
          thesis_text: null,
          untagged: null,
          invalidation_price: 0.0858,
          invalidation_note: null,
        }],
      },
    };
    const view = await mount(createElement(BookPanel, { desk: withPm, nowIso: AT }));
    const mia = button(view.host, 'button.books-lot[data-lot="pm:p-mia"]');
    const ten = button(view.host, 'button.books-lot[data-lot="pm:p-ten"]');
    expect(mia.querySelector('b')?.textContent).toBe('Dolphins');
    expect(ten.querySelector('b')?.textContent).toBe('Titans');
    expect(mia.querySelector('.books-lot-why')?.textContent)
      .toBe('Sports maker bids vs sportsbook no-vig fair. Exits below $0.10.');
    expect(ten.querySelector('.books-lot-why')?.textContent)
      .toBe('Sports maker bids vs sportsbook no-vig fair. Exits below $0.09.');
    for (const row of [mia, ten]) {
      expect(row.textContent).not.toContain('Who will win');
      expect(row.textContent).not.toContain('score');
      expect(row.textContent).not.toContain('Rules in force');
      expect(row.textContent).not.toContain('not scored');
    }
    await act(async () => {
      mia.click();
    });
    const detail = view.host.querySelector('.books-detail');
    expect(detail?.querySelector('h2')?.textContent).toBe('Dolphins');
    expect(detail?.querySelector('.books-question')?.textContent).toBe(dolphins);
    view.unmount();
  });

  test('shadow tallies sit on quantanamo and leave the value line first', async () => {
    const view = await mount(createElement(BookPanel, {
      desk: {
        ...desk(),
        shadows: [
          {
            candidate_key: 'ah_open_holds_prior_close',
            lesson_id: 152,
            test_id: 44,
            thesis_id: EARNINGS,
            steward: 'quantanamo',
            kind: 'exit',
            checked: 2,
            flagged: 2,
            n: 2,
            mean_delta_pct: 0,
            lcb_delta_pct: 0,
            clips_to_decide: 8,
            promotable: false,
          },
          {
            candidate_key: 'cohort_down_3pct',
            lesson_id: 151,
            test_id: 41,
            thesis_id: EARNINGS,
            steward: 'quantanamo',
            kind: 'entry_flag',
            checked: 4,
            flagged: 0,
            n: 0,
            mean_delta_pct: null,
            lcb_delta_pct: null,
            clips_to_decide: null,
            promotable: false,
          },
          {
            candidate_key: 'mystery_rule',
            lesson_id: 9,
            test_id: null,
            thesis_id: EARNINGS,
            steward: 'quantanamo',
            kind: 'exit',
            checked: 1,
            flagged: 1,
            n: 1,
            mean_delta_pct: 1,
            lcb_delta_pct: 1,
            clips_to_decide: 9,
            promotable: false,
          },
        ],
      },
      nowIso: AT,
    }));
    const q = view.host.querySelector('[data-steward="quantanamo"]');
    expect(q?.querySelector('.books-line')?.textContent).toBe('$5,157 · +3.1% since start · risk $351 of $550');
    expect(q?.querySelector('[data-shadow="ah_open_holds_prior_close"]')?.textContent)
      .toContain('flat versus the real sale');
    expect(q?.querySelector('[data-shadow="cohort_down_3pct"]')?.textContent)
      .toContain('nothing was skipped');
    expect(q?.querySelector('[data-shadow="mystery_rule"]')).toBeNull();
    expect(view.host.querySelector('[data-steward="oddsborne"] [data-shadow]')).toBeNull();
    view.unmount();
  });

  test('operator desk keeps the review fold; the public desk never renders it', async () => {
    const view = await mount(createElement(BookPanel, {
      desk: desk([], [], [lesson(1, 'Do not chase a printed gap.')]),
      nowIso: AT,
      canReview: true,
      canIncorporate: true,
    }));
    const toggles = [...view.host.querySelectorAll('.books-operator .books-fold-toggle')];
    expect(toggles).toHaveLength(1);
    await act(async () => {
      button(view.host, '.books-operator .books-fold-toggle').click();
    });
    expect(view.host.textContent).toContain('To review');
    expect(view.host.textContent).toContain('Incorporate');
    view.unmount();
  });

  test('a lesson that came back says so, and the chain is a rule not taking', async () => {
    const payload = desk([], [], [
      {
        ...lesson(197, 'Coverage gap. IDXX was on no sheet.', '2026-11-03T00:22:54.000Z'),
        incorporated: true,
        lesson_type: 'coverage',
      },
      {
        ...lesson(241, 'SANM was outside the screened universe. Already lesson 226.', '2026-11-10T00:28:47.000Z'),
        incorporated: true,
        lesson_type: 'coverage',
      },
    ]);
    payload.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      rules_not_taking: [{
        lesson_ids: [197, 223, 226, 241],
        thesis_id: EARNINGS,
        summary: 'SANM was outside the screened universe. Already lesson 226.',
        came_back: 3,
        violations: 3,
        rule_costs: 0,
        cost_summaries: [],
        fix_ref: null,
        shipped_at: null,
        status: 'not_taking' as const,
        failed_lesson_id: null,
      }],
      lesson_came_back: [
        { lesson_id: 197, came_back: 3 },
        { lesson_id: 241, came_back: 0 },
      ],
    };
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: '2026-11-10T18:00:00.000Z' }));
    const home = view.host.querySelector('.books [data-rules-not-taking]');
    expect(home?.textContent).toContain('Rules not taking');
    expect(home?.textContent).toContain('Still not taking: Earnings gap structure, taught 3 times. The rule was broken 3 times. No fix yet.');
    expect(home?.textContent).not.toContain('not_taking');
    expect(home?.textContent).toContain('Lessons 197, 223, 226, 241.');
    expect(home?.textContent).not.toContain('Already lesson 226');
    await act(async () => {
      button(view.host, 'button.books-lot[data-lot="eq:CODA"]').click();
    });
    const detail = view.host.querySelector('.books-detail');
    expect(detail?.querySelector('[data-rule-chain="197, 223, 226, 241"]')?.textContent)
      .toContain('SANM was outside the screened universe. Already lesson 226.');
    expect(detail?.querySelector('[data-lesson="197"] [data-came-back]')?.textContent).toBe('Came back 3 times.');
    expect(detail?.querySelector('[data-lesson="241"] [data-came-back]')).toBeNull();
    expect(detail?.textContent).not.toContain('Incorporate');
    view.unmount();
  });

  test('a shipped fix and a repeat after it are plain sentences, and P/L stays by sign', async () => {
    const payload = desk();
    payload.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      rules_not_taking: [{
        lesson_ids: [197, 223, 226, 241, 245],
        thesis_id: EARNINGS,
        summary: 'AAON was again outside the screened universe.',
        came_back: 4,
        violations: 4,
        rule_costs: 0,
        cost_summaries: [],
        fix_ref: 'PR #204',
        shipped_at: '2026-11-11T18:45:33Z',
        status: 'fix_shipped_watching',
        failed_lesson_id: null,
      }, {
        lesson_ids: [156, 233, 240, 243, 246, 253],
        thesis_id: EARNINGS,
        summary: 'The pass-after-open rule stands.',
        came_back: 5,
        violations: 1,
        rule_costs: 0,
        cost_summaries: [],
        fix_ref: null,
        shipped_at: null,
        status: 'holding',
        failed_lesson_id: null,
      }, {
        lesson_ids: [117, 124, 135],
        thesis_id: EARNINGS,
        summary: 'Beat-fade in a weak tape is sector-specific.',
        came_back: 2,
        violations: 0,
        rule_costs: 0,
        cost_summaries: [],
        fix_ref: null,
        shipped_at: null,
        status: 'refining',
        failed_lesson_id: null,
      }, {
        lesson_ids: [179, 188, 199, 204],
        thesis_id: EARNINGS,
        summary: 'The last earnings-hold slot went to a below-gate name.',
        came_back: 3,
        violations: 1,
        rule_costs: 0,
        cost_summaries: [],
        fix_ref: 'PR #10',
        shipped_at: '2026-10-01T00:00:00Z',
        status: 'fix_failed',
        failed_lesson_id: 204,
      }],
    };
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: '2026-11-12T18:00:00.000Z' }));
    const alarm = view.host.querySelector('.books [data-rules-not-taking]');
    const calm = view.host.querySelector('.books [data-rules-checked]');
    expect(alarm?.textContent).toContain('Rules not taking');
    expect(alarm?.textContent).toContain('Earnings gap structure fix shipped Oct 1 (PR #10). Lesson 204 broke the rule after.');
    expect(alarm?.textContent).not.toContain('fix_failed');
    expect(alarm?.textContent).not.toContain('not_taking');
    expect(alarm?.querySelector('[data-rule-status="fix_failed"][data-rule-alarm="true"]')).not.toBeNull();
    expect(alarm?.querySelector('[data-rule-status="holding"]')).toBeNull();
    expect(alarm?.textContent).not.toContain('later checks say the rule stood');
    expect(calm?.textContent).toContain('Checked again');
    expect(calm?.textContent).toContain('Earnings gap structure fix shipped Nov 11 (PR #204), watching: no repeat since.');
    expect(calm?.textContent).toContain('Earnings gap structure came back 5 times. It broke the rule once, and the later checks say the rule stood.');
    expect(calm?.textContent).toContain('Earnings gap structure came back 2 times. The later lessons narrow the rule.');
    expect(calm?.textContent).not.toContain('holding');
    expect(calm?.textContent).not.toContain('refining');
    expect(calm?.textContent).not.toContain('fix_shipped_watching');
    expect(calm?.querySelector('[data-rule-status="holding"][data-rule-alarm="false"]')).not.toBeNull();
    expect(calm?.querySelector('[data-rule-status="refining"][data-rule-alarm="false"]')).not.toBeNull();
    expect(calm?.querySelector('[data-rule-status="fix_shipped_watching"]')).not.toBeNull();
    const coda = button(view.host, 'button.books-lot[data-lot="eq:CODA"]');
    expect(coda.querySelector('.books-lot-pnl')?.classList.contains('up')).toBe(true);
    expect(coda.querySelector('.books-lot-pnl')?.textContent).toBe('+$10.00 (+10.0%)');
    view.unmount();
  });

  test('a rule that was followed and left winners behind is its own review, and the moves stay in the lesson text', async () => {
    const stn = 'Seat pressure cost the in-lane winners again: STN (+14%) and NU (+11.7%) were QD names on sheet 304. The pass was correct under the rules.';
    const seed = 'Both were correctly passed under lesson 194 (last EH slot). POWL +5.6% on 3.2x, ACM +2.9% on 1.9x.';
    const day0 = 'Seed update (QD PM printer closing green on a red tape with >=1.5x volume): ACM day-0 +11.1% (3.2x), POWL day-0 -0.2%. Both were correctly passed under lesson 194.';
    const payload = desk();
    payload.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      rules_not_taking: [{
        lesson_ids: [194, 204, 257, 261, 267],
        thesis_id: EARNINGS,
        summary: day0,
        came_back: 4,
        violations: 1,
        rule_costs: 3,
        cost_summaries: [stn, seed, day0],
        fix_ref: null,
        shipped_at: null,
        status: 'costing',
        failed_lesson_id: null,
      }, {
        lesson_ids: [197, 223, 226, 241, 245, 260],
        thesis_id: EARNINGS,
        summary: 'Monday AM printers keep falling between sheets.',
        came_back: 5,
        violations: 5,
        rule_costs: 0,
        cost_summaries: [],
        fix_ref: 'PR #208',
        shipped_at: '2026-11-17T18:36:22Z',
        status: 'fix_shipped_watching',
        failed_lesson_id: null,
      }, {
        lesson_ids: [179, 188, 199, 204],
        thesis_id: EARNINGS,
        summary: 'The last earnings-hold slot went to a below-gate name.',
        came_back: 3,
        violations: 1,
        rule_costs: 0,
        cost_summaries: [],
        fix_ref: null,
        shipped_at: null,
        status: 'not_taking',
        failed_lesson_id: null,
      }],
    };
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: '2026-11-18T18:00:00.000Z' }));
    const alarm = view.host.querySelector('.books [data-rules-not-taking]');
    const review = view.host.querySelector('.books [data-rules-costing]');
    const calm = view.host.querySelector('.books [data-rules-checked]');
    expect(alarm?.textContent).toContain('Rules not taking');
    expect(alarm?.textContent).toContain('Still not taking: Earnings gap structure, taught 3 times. The rule was broken once. No fix yet.');
    expect(review?.textContent).toContain('Rules that cost us winners — review');
    expect(review?.textContent).toContain('Earnings gap structure came back 4 times. The rule was followed 3 times, and those passes left winners behind.');
    expect(review?.textContent).toContain('Lessons 194, 204, 257, 261, 267.');
    expect(review?.textContent).toContain('STN (+14%)');
    expect(review?.textContent).toContain('NU (+11.7%)');
    expect(review?.textContent).toContain('ACM day-0 +11.1%');
    expect(review?.textContent).toContain('POWL day-0 -0.2%');
    expect(review?.textContent).not.toContain('costing');
    expect(review?.textContent).not.toContain('rule_cost');
    expect(review?.textContent).not.toContain('↑');
    expect(review?.textContent).not.toContain('▼');
    expect(review?.querySelector('.books-lot-pnl')).toBeNull();
    expect(review?.querySelector('[data-rule-status="costing"][data-rule-alarm="false"]')).not.toBeNull();
    expect(alarm?.textContent).not.toContain('left winners behind');
    expect(calm?.textContent).toContain('Checked again');
    expect(calm?.textContent).toContain('Earnings gap structure fix shipped Nov 17 (PR #208), watching: no repeat since.');
    expect(calm?.textContent).not.toContain('left winners behind');
    const coda = button(view.host, 'button.books-lot[data-lot="eq:CODA"]');
    expect(coda.querySelector('.books-lot-pnl')?.classList.contains('up')).toBe(true);
    expect(coda.querySelector('.books-lot-pnl')?.textContent).toBe('+$10.00 (+10.0%)');
    view.unmount();
  });

  test('a repeat with no verdict is a quiet line, not an alarm', async () => {
    const payload = desk();
    payload.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      unclassified_repeats: 1,
      rules_not_taking: [{
        lesson_ids: [197, 223, 226, 241, 245, 260],
        thesis_id: EARNINGS,
        summary: 'Monday AM printers keep falling between sheets.',
        came_back: 5,
        violations: 4,
        unclassified: 1,
        rule_costs: 0,
        cost_summaries: [],
        fix_ref: 'PR #208',
        shipped_at: '2026-11-17T18:36:22Z',
        status: 'fix_shipped_watching',
        failed_lesson_id: null,
      }],
    };
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: '2026-11-20T18:00:00.000Z' }));
    const line = view.host.querySelector('[data-repeats-need-verdict="1"]');
    expect(line?.textContent).toBe('1 repeat needs a verdict.');
    expect(view.host.querySelector('[data-rules-not-taking]')).toBeNull();
    expect(view.host.querySelector('[data-rule-alarm="true"]')).toBeNull();
    expect(line?.textContent).not.toContain('unclassified');
    view.unmount();
  });

  test('a stale earnings sheet is one line on the book, and a current sheet is quiet', async () => {
    const stale = desk();
    stale.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      earnings_sheet_stale: {
        stale: true,
        last_sheet_at: '2026-11-12T13:16:51.902073+00:00',
        sessions_missed: 3,
        latest_entry_session: '2026-11-17',
      },
    };
    const view = await mount(createElement(BookPanel, { desk: stale, nowIso: AT }));
    const line = view.host.querySelector('[data-earnings-sheet="stale"]');
    expect(line?.textContent).toBe('The earnings sheet is stale. Last sheet 12 Nov 2026. 3 sessions missed.');
    view.unmount();

    const current = desk();
    current.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      earnings_sheet_stale: {
        stale: false,
        last_sheet_at: '2026-11-17T13:00:00+00:00',
        sessions_missed: 0,
        latest_entry_session: '2026-11-17',
      },
    };
    const quiet = await mount(createElement(BookPanel, { desk: current, nowIso: AT }));
    expect(quiet.host.querySelector('[data-earnings-sheet="stale"]')).toBeNull();
    quiet.unmount();
  });

  test('a buy that reversed a pass with no new fact is one line on the book', async () => {
    const payload = desk();
    payload.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      unnamed_pass_reversals: {
        n: 1,
        lines: ['RBRK was bought Mon 11/30 after a pass on Fri 11/27, and no new fact was named.'],
        rows: [],
      },
    };
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    const line = view.host.querySelector('[data-pass-reversal="unnamed"]');
    expect(line?.textContent).toBe('RBRK was bought Mon 11/30 after a pass on Fri 11/27, and no new fact was named.');
    view.unmount();

    const quietPayload = desk();
    quietPayload.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      unnamed_pass_reversals: { n: 0, lines: [], rows: [] },
    };
    const quiet = await mount(createElement(BookPanel, { desk: quietPayload, nowIso: AT }));
    expect(quiet.host.querySelector('[data-pass-reversal="unnamed"]')).toBeNull();
    quiet.unmount();
  });

  test('a lesson that came back twice stays on the book until it is in the playbook', async () => {
    const payload = desk();
    payload.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      lesson_compounding: {
        lessons_7d: 15,
        playbook_rules_7d: 0,
        non_rescore_beliefs_7d: 0,
        open_lessons: 35,
        open_lessons_older_than_7d: 22,
        open_lessons_older_than_14d: null,
        open_lessons_older_than_30d: null,
        open_lessons_older_than_14d_prior_week: null,
        oldest_open_lesson: null,
        needs_disposition_n: null,
        needs_disposition: [],
        days_since_last_incorporation: 4,
        stalled: true,
        reason: '15 lessons this week, none folded into the playbook; 288 came back twice and is still open',
        ready_to_fold: [{
          lesson_id: 288,
          summary: '6/6 streak alone carried no day-0 edge in the AI-drawdown regime (confirms 284/285).',
          created_at: '2026-11-26T00:36:34.411251+00:00',
          open_days: 6,
          confirmations: 2,
          confirmation_ids: [293, 298],
          caveats: [{
            lesson_id: 300,
            role: 'refinement',
            summary: "GTLB miss vs lesson 288's qualifying test.",
          }],
        }],
      },
    };
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    const block = view.host.querySelector('[data-ready-to-fold]');
    expect(block?.textContent).toContain('Learned, not yet in the playbook');
    const line = view.host.querySelector('[data-ready-lesson="288"]');
    expect(line?.getAttribute('data-confirmations')).toBe('2');
    expect(line?.textContent).toContain('288 came back twice');
    expect(line?.textContent).toContain('6/6 streak alone carried no day-0 edge');
    expect(line?.textContent).toContain('Caveat: 300');
    expect(line?.textContent).toContain("GTLB miss vs lesson 288's qualifying test.");
    expect(line?.textContent).not.toContain('inval');
    expect(line?.textContent).not.toContain('stated');
    expect(view.host.querySelector('.books-operator')).toBeNull();
    view.unmount();

    const empty = desk();
    empty.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      lesson_compounding: {
        lessons_7d: 1,
        playbook_rules_7d: 1,
        non_rescore_beliefs_7d: 1,
        open_lessons: 0,
        open_lessons_older_than_7d: 0,
        open_lessons_older_than_14d: 0,
        open_lessons_older_than_30d: 0,
        open_lessons_older_than_14d_prior_week: 0,
        oldest_open_lesson: null,
        needs_disposition_n: 0,
        needs_disposition: [],
        days_since_last_incorporation: 0,
        stalled: false,
        reason: null,
        ready_to_fold: [],
      },
    };
    const quiet = await mount(createElement(BookPanel, { desk: empty, nowIso: AT }));
    expect(quiet.host.querySelector('[data-ready-to-fold]')).toBeNull();
    quiet.unmount();
  });

  test('lessons that sat two weeks with no second case stay on the book', async () => {
    const payload = desk();
    payload.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      lesson_compounding: {
        lessons_7d: 27,
        playbook_rules_7d: 4,
        non_rescore_beliefs_7d: 5,
        open_lessons: 46,
        open_lessons_older_than_7d: 25,
        open_lessons_older_than_14d: 18,
        open_lessons_older_than_30d: 6,
        open_lessons_older_than_14d_prior_week: 9,
        days_since_last_incorporation: 0,
        oldest_open_lesson: {
          lesson_id: 142,
          summary: 'On 10/20 the guide decided every beat.',
          created_at: '2026-10-20T00:00:00.000Z',
          open_days: 47,
        },
        needs_disposition_n: 14,
        needs_disposition: [
          {
            lesson_id: 142,
            summary: 'On 10/20 the guide decided every beat. EPS beats with a guide cut went both ways.',
            created_at: '2026-10-20T00:00:00.000Z',
            open_days: 47,
          },
          {
            lesson_id: 147,
            summary: 'Biggest takeable miss CRL +9.3% (3.1x volume, new high, no own news).',
            created_at: '2026-10-21T00:00:00.000Z',
            open_days: 46,
          },
          {
            lesson_id: 150,
            summary: 'Biggest takeable named-print miss: POOL 10/22 AM +14.5% (2.8x) on a 1% beat.',
            created_at: '2026-10-22T00:00:00.000Z',
            open_days: 45,
          },
          {
            lesson_id: 155,
            summary: 'Biggest miss 10/23: RHI +21.8% (4.0x) on a 10/22 PM 4% beat.',
            created_at: '2026-10-23T00:00:00.000Z',
            open_days: 44,
          },
        ],
        stalled: true,
        reason: '18 lessons are still open after two weeks, 6 of them for more than a month, up from 9 a week ago. The oldest is 142, open 47 days',
        ready_to_fold: [],
      },
    };
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    const block = view.host.querySelector('[data-ready-to-fold]');
    expect(block?.getAttribute('data-open-older-than-14d')).toBe('18');
    expect(block?.textContent).toContain('Learned, not yet in the playbook');
    expect(block?.textContent).toContain('18 lessons are still open after two weeks, 6 of them for more than a month, up from 9 a week ago.');
    expect(block?.textContent).toContain('The oldest is 142, open 47 days.');
    expect(view.host.querySelector('[data-needs-lesson="142"]')?.textContent).toContain('never came back');
    expect(view.host.querySelector('[data-needs-lesson="142"]')?.textContent).toContain('On 10/20 the guide decided every beat');
    expect(view.host.querySelector('[data-needs-lesson="155"]')).toBeNull();
    expect(block?.textContent).toContain('11 more have also had no second case.');
    expect(block?.textContent).not.toContain('lineage');
    expect(block?.textContent).not.toContain('disposition');
    expect(view.host.querySelector('.books-operator')).toBeNull();
    view.unmount();
  });

  test('a survived test that is not bound is named, and a recorded close is a quiet count', async () => {
    const payload = desk();
    payload.lessons = [
      ...(payload.lessons ?? []),
      {
        id: 343,
        cycle_id: 1,
        test_id: null,
        thesis_id: EARNINGS,
        lesson_type: 'trade_close_lesson',
        summary: 'IREN closed-trade lesson',
        market_regime: null,
        incorporated: false,
        created_at: AT,
      },
      {
        id: 358,
        cycle_id: 1,
        test_id: 82,
        thesis_id: EARNINGS,
        lesson_type: 'positive_result',
        summary: 'Test 82 survived',
        market_regime: null,
        incorporated: false,
        seed_kept_at: '2026-12-14T16:57:56.152Z',
        created_at: AT,
      },
    ];
    payload.beliefs = [
      ...(payload.beliefs ?? []),
      {
        id: 'b-iren',
        thesis_id: EARNINGS,
        domain_id: null,
        agent_id: null,
        prior_confidence: 23,
        new_confidence: 23,
        rationale: 'IREN closed-trade lesson',
        observed_at: AT,
        kind: 'trade_close_lesson',
        rules: [],
        steward: 'quantanamo',
        research_lesson_id: '343',
        lot_id: null,
        pnl_sign: 1,
      },
    ];
    payload.watchdog = {
      ...emptyLedgerWatchdog(),
      available: true,
      lesson_compounding: {
        lessons_7d: 36,
        playbook_rules_7d: 2,
        non_rescore_beliefs_7d: 31,
        confidence_moves_7d: 3,
        records_7d: 28,
        open_lessons: 32,
        recorded_lessons: 17,
        kept_seeds: 7,
        open_lessons_older_than_7d: 20,
        open_lessons_older_than_14d: null,
        open_lessons_older_than_30d: null,
        open_lessons_older_than_14d_prior_week: null,
        days_since_last_incorporation: 5,
        oldest_open_lesson: null,
        needs_disposition_n: 0,
        needs_disposition: [],
        ready_to_fold: [],
        stalled: true,
        reason: 'No lesson folded into the playbook in 5 days while 36 arrived',
      },
      survived_test_unbound: {
        n: 1,
        gap: true,
        tests: [{
          test_id: 82,
          variant_label: 'day0_open_chase_large_surprise_gap_v1',
          lesson_id: 358,
          age_hours: 66,
          age_days: 3,
        }],
      },
    };
    const view = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    const gap = view.host.querySelector('[data-fold-gap]');
    expect(gap?.textContent).toBe('No lesson folded into the playbook in 5 days while 36 arrived');
    const recorded = view.host.querySelector('[data-recorded-closes]');
    expect(recorded?.textContent).toBe('1 close recorded');
    expect(view.host.querySelector('[data-survived-unbound]')).toBeNull();
    expect(view.host.textContent).not.toContain('Survived, not yet bound');
    view.unmount();

    payload.watchdog = {
      ...payload.watchdog,
      survived_test_unbound: {
        n: 1,
        gap: true,
        tests: [{
          test_id: 90,
          variant_label: 'still_open_v1',
          lesson_id: 400,
          age_hours: 48,
          age_days: 2,
        }],
      },
    };
    payload.lessons = [
      ...(payload.lessons ?? []),
      {
        id: 400,
        cycle_id: 1,
        test_id: 90,
        thesis_id: EARNINGS,
        lesson_type: 'positive_result',
        summary: 'Still open',
        market_regime: null,
        incorporated: false,
        created_at: AT,
      },
    ];
    const shown = await mount(createElement(BookPanel, { desk: payload, nowIso: AT }));
    const unbound = shown.host.querySelector('[data-survived-unbound]');
    expect(unbound?.textContent).toContain('Survived, not yet bound');
    expect(unbound?.querySelector('[data-unbound-test="90"]')?.textContent).toBe(
      'Test 90, still_open_v1, lesson 400, 2 days ago',
    );
    expect(unbound?.textContent).not.toMatch(/\$/);
    expect(shown.host.querySelector('[data-unbound-test="82"]')).toBeNull();
    shown.unmount();
  });
});
