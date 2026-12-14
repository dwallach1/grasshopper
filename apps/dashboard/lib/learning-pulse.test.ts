import { describe, expect, test } from 'bun:test';

import { PLAYBOOK_RULE_KIND } from './beliefs';
import { MARK_NOT_IN_LEDGER } from './book-performance';
import { fallbackTeam } from './desk-team';
import type { BeliefUpdateRow } from './beliefs';
import type { DeskPayload, LessonRow, OntologyCandidateRow } from './ledger-types';
import {
  assembleLearningPulse,
  formatLearningPulse,
  learningPulseParts,
  learningPulseSummary,
  type LearningPulse,
} from './learning-pulse';
import { BANDIT_PRIMARY_ACCOUNT } from './meme-book';

const AT = '2026-09-16T20:00:00.000Z';

function lesson(id: number, extra: Partial<LessonRow> = {}): LessonRow {
  return {
    id,
    cycle_id: extra.cycle_id ?? 1,
    test_id: null,
    thesis_id: extra.thesis_id ?? 'earnings_gap_structure',
    lesson_type: extra.lesson_type ?? 'structure',
    summary: extra.summary ?? `lesson ${id}`,
    market_regime: null,
    incorporated: extra.incorporated ?? false,
    seed_kept_at: extra.seed_kept_at ?? null,
    created_at: extra.created_at ?? AT,
  };
}

function candidate(id: number, extra: Partial<OntologyCandidateRow> = {}): OntologyCandidateRow {
  return {
    id,
    candidate_type: extra.candidate_type ?? 'membership',
    candidate_key: extra.candidate_key ?? `mem:${id}`,
    proposed_theme_id: extra.proposed_theme_id ?? 'photonics',
    proposed_label: extra.proposed_label ?? `SYM${id}`,
    proposed_description: extra.proposed_description ?? '',
    score: extra.score ?? 80,
    evidence_count: extra.evidence_count ?? 1,
    source_count: extra.source_count ?? 1,
    status: extra.status ?? 'pending',
    last_seen_at: extra.last_seen_at ?? AT,
    review_note: extra.review_note ?? null,
  };
}

function belief(extra: Partial<BeliefUpdateRow> = {}): BeliefUpdateRow {
  return {
    id: extra.id ?? 'b-gap',
    thesis_id: extra.thesis_id ?? 'earnings_gap_structure',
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
    lot_id: extra.lot_id ?? null,
  };
}

function desk(partial: Record<string, unknown> = {}): DeskPayload {
  return {
    generated_at: AT,
    snapshots: [],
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
      names: [
        {
          symbol: 'CODA',
          quantity: 250,
          average_cost: 10.1,
          cost: 2525,
          mark: 11.2,
          pnl: 275,
          note: '',
          venue: 'equity',
        },
        {
          symbol: 'NBIS',
          quantity: 4.65,
          average_cost: 214.91,
          cost: 1000,
          mark: 224.02,
          pnl: 42.4,
          note: '',
          venue: 'equity',
        },
      ],
    },
    positions: [{
      id: 'ep-coda',
      account_key: 'agentic-7638',
      symbol: 'CODA',
      status: 'open',
      quantity: 250,
      average_cost: 10.1,
      opened_at: AT,
      closed_at: null,
      next_review_at: null,
      thesis_id: 'earnings_gap_structure',
    }],
    theses: [{
      id: 'earnings_gap_structure',
      name: 'Earnings gap structure',
      summary: '',
      status: 'hardening',
      confidence: 70,
      time_horizon: 'days_to_weeks',
      stance: 'bullish',
      variant_perception: null,
      falsifier: null,
      created_at: AT,
      updated_at: AT,
      symbols: ['CODA'],
      lots: [],
    }],
    exposures: [],
    fills: [],
    intents: [],
    beliefs: [
      belief(),
      belief({
        id: 'b-weather',
        thesis_id: 'weather_same_day_high',
        domain_id: 'fallback-prediction',
        observed_at: '2026-09-15T20:00:00.000Z',
      }),
      belief({
        id: 'b-older-gap',
        thesis_id: 'earnings_gap_structure',
        observed_at: '2026-09-01T00:00:00.000Z',
        rules: ['quality_drawdown_into_print'],
      }),
      belief({
        id: 'b-trail',
        thesis_id: 'earnings_gap_structure',
        kind: 'confidence',
        rules: [],
        observed_at: '2026-09-16T21:00:00.000Z',
      }),
    ],
    lessons: [
      lesson(37),
      lesson(36, { created_at: '2026-09-10T20:28:50.000Z' }),
      lesson(12, { incorporated: true, created_at: '2026-09-01T00:00:00.000Z' }),
    ],
    ontology_candidates: [
      candidate(4667, { proposed_label: 'DOCN', score: 100 }),
      candidate(351, { proposed_label: 'https', candidate_type: 'term', score: 95 }),
      candidate(9, { status: 'promoted', proposed_label: 'old' }),
    ],
    prediction_markets: {
      desk: 'ODDSBORNE',
      venue: 'prediction',
      markets: [{
        id: 'm-hike',
        slug: 'rdc-usfed-fomc-2026-09-16-hike25',
        question: 'Fed hike 25',
        status: 'open',
        close_time: null,
        last_yes: 0.78,
        last_no: 0.22,
        last_marked_at: AT,
      }],
      positions: [{
        id: 'p-open',
        market_id: 'm-hike',
        account_key: 'polymarket-us-primary',
        thesis_id: null,
        outcome: 'yes',
        status: 'open',
        quantity: 42,
        average_cost: 0.462,
        mark: 0.785,
        mark_at: AT,
        thesis_text: null,
      }],
      orders: [],
      fills: [],
      pnl: [],
      notes: [],
    },
    meme_coins: {
      desk: 'BANDIT',
      venue: 'meme',
      tokens: [{
        id: 'tok-baton',
        venue: 'meme',
        mint: 'batonmint000000000000000000000000000001',
        symbol: 'BATON',
        name: 'Baton',
        status: 'active',
        bonding_curve_status: null,
        graduated_at: null,
        last_price_sol: 0.00011,
        last_mcap_sol: null,
        last_marked_at: AT,
      }],
      positions: [{
        id: 'pos-baton',
        token_id: 'tok-baton',
        account_key: BANDIT_PRIMARY_ACCOUNT,
        thesis_id: null,
        status: 'open',
        quantity: 3446,
        average_cost_sol: 0.00013,
        mark_sol: 0.00011,
        mark_at: AT,
        thesis_text: null,
      }],
      orders: [],
      fills: [],
      pnl: [],
      notes: [],
    },
    team: fallbackTeam(),
    ...partial,
  } as unknown as DeskPayload;
}

function emptyVenueDesk(partial: Record<string, unknown> = {}) {
  return {
    book: {
      account_label: 'robinhood_agentic_7638',
      observed_at: AT,
      last4: '7638',
      buying_power: null,
      starting_nav: 5000,
      current_nav: 5000,
      cash: null,
      deployed: null,
      vs_start: 0,
      vs_start_note: MARK_NOT_IN_LEDGER,
      day_pnl: null,
      day_pnl_note: MARK_NOT_IN_LEDGER,
      vs_cost: null,
      vs_cost_note: MARK_NOT_IN_LEDGER,
      names: [],
    },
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
    ...partial,
  };
}

describe('assembleLearningPulse', () => {
  test('counts To-review, lessons, beliefs in force, and tagged open books from desk fields', () => {
    const pulse = assembleLearningPulse(desk());
    expect(pulse).toEqual({
      to_review: 1,
      lessons_open: 2,
      recorded_lessons: 0,
      kept_seeds: 0,
      lessons_incorporated: 1,
      beliefs_in_force: 3,
      open_books: 4,
      open_books_tagged: 1,
      open_books_gate_ok: 1,
      open_books_legacy_untagged: 0,
      open_books_missing_gate: 3,
    });
    expect(formatLearningPulse(pulse)).toBe(
      '1 to review · 2 open / 1 in playbook · 3 beliefs in force · 1 tagged lot · 0 legacy untagged · 3 missing gates',
    );
    expect(learningPulseSummary(pulse)).toEqual(pulse);
  });

  test('a close that already moved confidence is not counted as an open lesson', () => {
    const base = desk();
    const pulse = assembleLearningPulse({
      ...base,
      lessons: [...(base.lessons ?? []), lesson(212, { lesson_type: 'invalidation', summary: 'RMBS close' })],
      beliefs: [...(base.beliefs ?? []), belief({
        id: 'b-rmbs',
        kind: 'trade_close_lesson',
        research_lesson_id: '212',
        prior_confidence: 32,
        new_confidence: 30,
        pnl_sign: -1,
        rules: [],
      })],
    });
    expect(pulse.lessons_open).toBe(2);
    expect(pulse.recorded_lessons).toBe(1);
    expect(pulse.kept_seeds).toBe(0);
    expect(pulse.lessons_incorporated).toBe(1);
  });

  test('a recorded close and a kept seed are not open playbook candidates', () => {
    const base = desk();
    const pulse = assembleLearningPulse({
      ...base,
      lessons: [
        ...(base.lessons ?? []),
        lesson(343, { lesson_type: 'trade_close_lesson', summary: 'IREN closed-trade lesson' }),
        lesson(358, { lesson_type: 'positive_result', summary: 'Test 82 survived', seed_kept_at: '2026-12-14T16:57:56.152Z' }),
      ],
      beliefs: [...(base.beliefs ?? []), belief({
        id: 'b-iren',
        kind: 'trade_close_lesson',
        research_lesson_id: '343',
        prior_confidence: 23,
        new_confidence: 23,
        pnl_sign: 1,
        rules: [],
      })],
    });
    expect(pulse.lessons_open).toBe(2);
    expect(pulse.recorded_lessons).toBe(1);
    expect(pulse.kept_seeds).toBe(1);
    expect(formatLearningPulse(pulse)).toContain('2 open / 1 in playbook · 1 close recorded');
    expect(formatLearningPulse(pulse)).not.toContain('3 open');
  });

  test('an earnings print that already has a belief is not an open lesson', () => {
    const base = desk();
    const lot = '6d2c1c0a-1111-4111-8111-111111111111';
    const pulse = assembleLearningPulse({
      ...base,
      lessons: [
        ...(base.lessons ?? []),
        lesson(196, {
          lesson_type: 'earnings_print',
          cycle_id: 80,
          summary: 'RDDT moved more than the options price.',
          incorporated: false,
        }),
        lesson(229, {
          lesson_type: 'earnings_print',
          cycle_id: 81,
          summary: 'MELI moved more than the options price.',
          incorporated: false,
        }),
      ],
      cycles: [{
        id: 81,
        external_key: `earnings-print:${lot}`,
        thesis_id: 'earnings_gap_structure',
        hypothesis: 'The options price bounds the gap.',
        preregistered_outcome: 'The move stays inside 1.5x.',
        preregistered_at: AT,
        stage: 'research',
        status: 'open',
        iteration: 1,
        market_regime: null,
      }],
      beliefs: [
        ...(base.beliefs ?? []),
        belief({
          id: 'b-196',
          kind: 'earnings_print',
          research_lesson_id: '196',
          prior_confidence: null,
          new_confidence: null,
          rules: [],
          lot_id: lot,
        }),
        belief({
          id: 'b-229',
          kind: 'earnings_print',
          research_lesson_id: null,
          prior_confidence: null,
          new_confidence: null,
          rules: [],
          lot_id: lot,
        }),
      ],
    });
    expect(pulse.lessons_open).toBe(2);
    expect(pulse.lessons_incorporated).toBe(3);
  });

  test('adds the market comparison to the learning sentence when the scorecard has one', () => {
    const pulse = assembleLearningPulse(desk({
      scorecard: {
        stewards: [],
        weekly: [],
        trend: [],
        theses: [],
        forecast: [
          {
            steward: 'oddsborne', decision: 'all', thesis_id: null, all_theses: true,
            n: 75, brier: 0.209, market_brier: 0.215, brier_gap: -0.006, skill: 0.03,
            thin: false, excluded_no_book: 1,
          },
          {
            steward: 'oddsborne', decision: 'skip', thesis_id: null, all_theses: true,
            n: 69, brier: 0.216, market_brier: 0.215, brier_gap: 0.001, skill: -0.005,
            thin: false, excluded_no_book: 0,
          },
          {
            steward: 'oddsborne', decision: 'enter', thesis_id: null, all_theses: true,
            n: 6, brier: 0.12, market_brier: 0.22, brier_gap: -0.1, skill: 0.43,
            thin: true, excluded_no_book: 0,
          },
        ],
      },
    }));
    expect(pulse.forecast).toContain("ODDSBORNE's odds vs the market's: better than the market (75 settled)");
    expect(pulse.forecast).toContain('Worse than the market on bets it passed up (69)');
    expect(pulse.forecast).toContain('Better than the market on bets taken (6, too few to trust)');
    expect(formatLearningPulse(pulse)).toContain(pulse.forecast ?? '');
    expect(learningPulseSummary(pulse).forecast).toBe(pulse.forecast);
  });

  test('forecast names an active steward and omits a retired one', () => {
    const forecast = [
      {
        steward: 'oddsborne', decision: 'all', thesis_id: null, all_theses: true,
        n: 75, brier: 0.209, market_brier: 0.215, brier_gap: -0.006, skill: 0.03,
        thin: false, excluded_no_book: 0,
      },
      {
        steward: 'quantanamo', decision: 'all', thesis_id: null, all_theses: true,
        n: 12, brier: 0.2, market_brier: 0.25, brier_gap: -0.05, skill: 0.2,
        thin: false, excluded_no_book: 0,
      },
    ];
    const team = fallbackTeam();
    const pulse = assembleLearningPulse(desk({
      scorecard: { stewards: [], weekly: [], trend: [], theses: [], forecast, gates: [] },
      team: {
        ...team,
        agents: team.agents.map((row) => (
          row.slug === 'oddsborne' || row.slug === 'bandit' ? { ...row, status: 'retired' } : row
        )),
      },
    }));
    expect(pulse.forecast).toContain("QUANTANAMO's odds vs the market's");
    expect(pulse.forecast).not.toContain('ODDSBORNE');
    const onlyRetired = assembleLearningPulse(desk({
      scorecard: {
        stewards: [], weekly: [], trend: [], theses: [], gates: [],
        forecast: forecast.filter((row) => row.steward === 'oddsborne'),
      },
      team: {
        ...team,
        agents: team.agents.map((row) => (
          row.slug === 'oddsborne' ? { ...row, status: 'retired' } : row
        )),
      },
    }));
    expect(onlyRetired.forecast).toBeUndefined();
  });

  test('kill and negative_result lessons do not retire other playbook beliefs', () => {
    const pulse = assembleLearningPulse(desk({
      beliefs: [
        belief({
          id: 'b-80',
          observed_at: '2026-10-01T18:00:00.000Z',
          prior_confidence: null,
          new_confidence: null,
          rules: ['kill'],
        }),
        belief({
          id: 'b-79',
          observed_at: '2026-10-01T17:00:00.000Z',
          prior_confidence: null,
          new_confidence: null,
          rules: ['negative_result'],
        }),
        belief({
          id: 'b-78',
          observed_at: '2026-10-01T16:00:00.000Z',
          prior_confidence: null,
          new_confidence: null,
          rules: ['negative_result'],
        }),
        belief({
          id: 'b-quality',
          observed_at: '2026-09-18T15:00:00.000Z',
          rules: ['quality_drawdown_into_print'],
        }),
        belief({
          id: 'b-recycle',
          observed_at: '2026-09-17T15:00:00.000Z',
          rules: ['recycle_over_exact_tp'],
        }),
        belief({
          id: 'b-residual',
          observed_at: '2026-09-16T15:00:00.000Z',
          rules: ['residual_bp_watch_only'],
        }),
        belief({
          id: 'b-missed',
          observed_at: '2026-09-15T15:00:00.000Z',
          rules: ['missed_swing'],
        }),
        belief(),
      ],
    }));
    expect(pulse.beliefs_in_force).toBe(8);
  });

  test('To-review matches the ranked queue cap and drops junk, not the grind backlog', () => {
    const rows = Array.from({ length: 45 }, (_, index) => candidate(index + 1, {
      proposed_label: `MEM${index + 1}`,
      score: 100 - index,
    }));
    rows.push(candidate(900, { proposed_label: 'stocks', candidate_type: 'term' }));
    const pulse = assembleLearningPulse(desk({ ontology_candidates: rows }));
    expect(pulse.to_review).toBe(40);
  });

  test('missing pulse arrays stay zero — does not invent coverage', () => {
    const pulse = assembleLearningPulse(desk({
      beliefs: [],
      lessons: [],
      ontology_candidates: [],
      positions: [],
      book: {
        account_label: 'robinhood_agentic_7638',
        observed_at: AT,
        last4: '7638',
        buying_power: null,
        starting_nav: 5000,
        current_nav: 5000,
        cash: null,
        deployed: null,
        vs_start: 0,
        vs_start_note: MARK_NOT_IN_LEDGER,
        day_pnl: null,
        day_pnl_note: MARK_NOT_IN_LEDGER,
        vs_cost: null,
        vs_cost_note: MARK_NOT_IN_LEDGER,
        names: [],
      },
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
    }));
    expect(pulse).toEqual({
      to_review: 0,
      lessons_open: 0,
      recorded_lessons: 0,
      kept_seeds: 0,
      lessons_incorporated: 0,
      beliefs_in_force: 0,
      open_books: 0,
      open_books_tagged: 0,
      open_books_gate_ok: 0,
      open_books_legacy_untagged: 0,
      open_books_missing_gate: 0,
    });
    expect(formatLearningPulse(pulse)).toBe(
      '0 to review · 0 open / 0 in playbook · 0 beliefs in force · no open books',
    );
  });

  test('singular belief copy; closed lots do not count as open-book coverage', () => {
    const pulse = assembleLearningPulse(desk({
      beliefs: [belief()],
      book: {
        account_label: 'robinhood_agentic_7638',
        observed_at: AT,
        last4: '7638',
        buying_power: null,
        starting_nav: 5000,
        current_nav: 5000,
        cash: null,
        deployed: null,
        vs_start: 0,
        vs_start_note: MARK_NOT_IN_LEDGER,
        day_pnl: null,
        day_pnl_note: MARK_NOT_IN_LEDGER,
        vs_cost: null,
        vs_cost_note: MARK_NOT_IN_LEDGER,
        names: [],
      },
      positions: [{
        id: 'ep-cifr',
        account_key: 'agentic-7638',
        symbol: 'CIFR',
        status: 'closed',
        quantity: 10,
        average_cost: 12,
        opened_at: AT,
        closed_at: AT,
        next_review_at: null,
        thesis_id: 'earnings_gap_structure',
      }],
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
    }));
    expect(pulse.beliefs_in_force).toBe(1);
    expect(pulse.open_books).toBe(0);
    expect(pulse.open_books_tagged).toBe(0);
    expect(pulse.open_books_gate_ok).toBe(0);
    expect(pulse.open_books_legacy_untagged).toBe(0);
    expect(pulse.open_books_missing_gate).toBe(0);
    expect(formatLearningPulse(pulse)).toContain('1 belief in force');
    expect(formatLearningPulse(pulse)).toContain('no open books');
  });

  test('CODA tagged + historical-untagged lives are gate-ok — not a broken write habit', () => {
    const pulse = assembleLearningPulse(desk({
      ...emptyVenueDesk({
        book: {
          ...emptyVenueDesk().book,
          current_nav: 5157,
          vs_start: 157,
          names: [
            {
              symbol: 'CODA',
              quantity: 250,
              average_cost: 10.1,
              cost: 2525,
              mark: 11.2,
              pnl: 275,
              note: '',
              venue: 'equity',
            },
            {
              symbol: 'CIFR',
              quantity: 63,
              average_cost: 15.82,
              cost: 1000,
              mark: 16.88,
              pnl: 67,
              note: '',
              venue: 'equity',
            },
            {
              symbol: 'NBIS',
              quantity: 4.65,
              average_cost: 214.91,
              cost: 1000,
              mark: 224.02,
              pnl: 42.4,
              note: '',
              venue: 'equity',
            },
          ],
        },
      }),
      positions: [
        {
          id: 'ep-coda',
          account_key: 'agentic-7638',
          symbol: 'CODA',
          status: 'open',
          quantity: 250,
          average_cost: 10.1,
          opened_at: AT,
          closed_at: null,
          next_review_at: null,
          thesis_id: 'earnings_gap_structure',
        },
        {
          id: 'ep-cifr',
          account_key: 'agentic-7638',
          symbol: 'CIFR',
          status: 'open',
          quantity: 63,
          average_cost: 15.82,
          opened_at: AT,
          closed_at: null,
          next_review_at: null,
          thesis_id: null,
          untagged: 'historical',
        },
        {
          id: 'ep-nbis',
          account_key: 'agentic-7638',
          symbol: 'NBIS',
          status: 'open',
          quantity: 4.65,
          average_cost: 214.91,
          opened_at: AT,
          closed_at: null,
          next_review_at: null,
          thesis_id: null,
          untagged: 'historical',
        },
      ],
    }));
    expect(pulse.open_books).toBe(3);
    expect(pulse.open_books_tagged).toBe(1);
    expect(pulse.open_books_gate_ok).toBe(3);
    expect(pulse.open_books_legacy_untagged).toBe(2);
    expect(pulse.open_books_missing_gate).toBe(0);
    expect(formatLearningPulse(pulse)).toBe(
      '1 to review · 2 open / 1 in playbook · 3 beliefs in force · 1 tagged lot · 2 legacy untagged · 0 missing gates',
    );
    expect(formatLearningPulse(pulse)).not.toContain('open books tagged');
    expect(learningPulseSummary(pulse).open_books_missing_gate).toBe(0);
  });

  test('live lot with neither thesis nor untagged is a true missing gate', () => {
    const pulse = assembleLearningPulse(desk({
      ...emptyVenueDesk({
        book: {
          ...emptyVenueDesk().book,
          names: [{
            symbol: 'CIFR',
            quantity: 63,
            average_cost: 15.82,
            cost: 1000,
            mark: 16.88,
            pnl: 67,
            note: '',
            venue: 'equity',
          }],
        },
      }),
      positions: [{
        id: 'ep-cifr',
        account_key: 'agentic-7638',
        symbol: 'CIFR',
        status: 'open',
        quantity: 63,
        average_cost: 15.82,
        opened_at: AT,
        closed_at: null,
        next_review_at: null,
        thesis_id: null,
      }],
    }));
    expect(pulse.open_books).toBe(1);
    expect(pulse.open_books_tagged).toBe(0);
    expect(pulse.open_books_gate_ok).toBe(0);
    expect(pulse.open_books_legacy_untagged).toBe(0);
    expect(pulse.open_books_missing_gate).toBe(1);
    expect(formatLearningPulse(pulse)).toContain('0 tagged lots · 0 legacy untagged · 1 missing gate');
  });

  test('explicit sync_missing_thesis is legacy untagged, not a missing gate', () => {
    const pulse = assembleLearningPulse(desk({
      ...emptyVenueDesk({
        book: {
          ...emptyVenueDesk().book,
          names: [{
            symbol: 'CIFR',
            quantity: 63,
            average_cost: 15.82,
            cost: 1000,
            mark: 16.88,
            pnl: 67,
            note: '',
            venue: 'equity',
          }],
        },
      }),
      positions: [{
        id: 'ep-cifr',
        account_key: 'agentic-7638',
        symbol: 'CIFR',
        status: 'open',
        quantity: 63,
        average_cost: 15.82,
        opened_at: AT,
        closed_at: null,
        next_review_at: null,
        thesis_id: null,
        untagged: 'sync_missing_thesis',
      }],
    }));
    expect(pulse.open_books).toBe(1);
    expect(pulse.open_books_tagged).toBe(0);
    expect(pulse.open_books_gate_ok).toBe(1);
    expect(pulse.open_books_legacy_untagged).toBe(1);
    expect(pulse.open_books_missing_gate).toBe(0);
    expect(formatLearningPulse(pulse)).toContain('0 tagged lots · 1 legacy untagged · 0 missing gates');
  });
});

describe('learningPulseParts', () => {
  test('joined parts stay the count sentence', () => {
    const pulse = assembleLearningPulse(desk());
    const parts = learningPulseParts(pulse, {
      taggedThesisIds: ['earnings_gap_structure'],
      thesisOnRoster: (id) => id === 'earnings_gap_structure',
      lessonsOnParchment: true,
    });
    expect(parts.map((part) => part.text).join(' · ')).toBe(formatLearningPulse(pulse));
    expect(parts.map((part) => [part.key, part.control, part.thesisId])).toEqual([
      ['to_review', 'count', null],
      ['lessons', 'focus_lessons', null],
      ['beliefs', 'reveal_beliefs', null],
      ['tagged', 'open_thesis', 'earnings_gap_structure'],
      ['legacy', 'count', null],
      ['missing', 'count', null],
    ]);
  });

  test('two tagged theses focus the lot cards instead of inventing one thesis', () => {
    const pulse: LearningPulse = {
      to_review: 0,
      lessons_open: 2,
      lessons_incorporated: 1,
      beliefs_in_force: 0,
      open_books: 2,
      open_books_tagged: 2,
      open_books_gate_ok: 2,
      open_books_legacy_untagged: 0,
      open_books_missing_gate: 0,
    };
    const parts = learningPulseParts(pulse, {
      taggedThesisIds: ['earnings_gap_structure', 'weather_same_day_high'],
      thesisOnRoster: () => true,
      lessonsOnParchment: false,
    });
    expect(parts.map((part) => part.text).join(' · ')).toBe(formatLearningPulse(pulse));
    expect(parts.find((part) => part.key === 'tagged')).toEqual({
      key: 'tagged',
      text: '2 tagged lots',
      control: 'focus_lots',
      thesisId: null,
    });
    expect(parts.find((part) => part.key === 'beliefs')?.control).toBe('count');
    expect(parts.find((part) => part.key === 'lessons')?.control).toBe('count');
  });

  test('two lots on one roster thesis still open that thesis', () => {
    const pulse: LearningPulse = {
      to_review: 1,
      lessons_open: 0,
      lessons_incorporated: 0,
      beliefs_in_force: 1,
      open_books: 2,
      open_books_tagged: 2,
      open_books_gate_ok: 2,
      open_books_legacy_untagged: 0,
      open_books_missing_gate: 0,
    };
    const tagged = learningPulseParts(pulse, {
      taggedThesisIds: ['earnings_gap_structure', 'earnings_gap_structure'],
      thesisOnRoster: () => true,
      lessonsOnParchment: false,
    }).find((part) => part.key === 'tagged');
    expect(tagged).toMatchObject({
      control: 'open_thesis',
      thesisId: 'earnings_gap_structure',
      text: '2 tagged lots',
    });
  });

  test('a tagged thesis missing from the roster focuses the lot cards', () => {
    const pulse: LearningPulse = {
      to_review: 0,
      lessons_open: 0,
      lessons_incorporated: 0,
      beliefs_in_force: 4,
      open_books: 1,
      open_books_tagged: 1,
      open_books_gate_ok: 1,
      open_books_legacy_untagged: 0,
      open_books_missing_gate: 0,
    };
    const tagged = learningPulseParts(pulse, {
      taggedThesisIds: ['earnings_gap_structure'],
      thesisOnRoster: () => false,
    }).find((part) => part.key === 'tagged');
    expect(tagged).toMatchObject({ control: 'focus_lots', thesisId: null, text: '1 tagged lot' });
  });

  test('no open books and no beliefs stay non-interactive counts', () => {
    const pulse: LearningPulse = {
      to_review: 0,
      lessons_open: 0,
      lessons_incorporated: 0,
      beliefs_in_force: 0,
      open_books: 0,
      open_books_tagged: 0,
      open_books_gate_ok: 0,
      open_books_legacy_untagged: 0,
      open_books_missing_gate: 0,
    };
    const parts = learningPulseParts(pulse);
    expect(parts.map((part) => part.text).join(' · ')).toBe(formatLearningPulse(pulse));
    expect(parts.map((part) => part.control)).toEqual(['count', 'count', 'count', 'count']);
    expect(parts.map((part) => part.key)).toEqual(['to_review', 'lessons', 'beliefs', 'open_books']);
  });
});
