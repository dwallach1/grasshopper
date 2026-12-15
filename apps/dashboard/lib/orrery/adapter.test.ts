import { describe, expect, test } from 'bun:test';

import { fieldPlacement } from '../field-bodies';
import { readOrrery } from './adapter';
import { FIXTURE_NOW, fixtureDesk, fixtureExtras } from './preview-fixture';
import { emptyOrreryExtras } from './types';

describe('orrery adapter', () => {
  test('a marked lot keeps fieldPlacement and an unmarked lot is no signal', () => {
    const world = readOrrery(fixtureDesk(), emptyOrreryExtras(), FIXTURE_NOW);
    const marked = world.planets.find((planet) => planet.symbol === 'FIXQ');
    const blank = world.planets.find((planet) => planet.symbol === 'FIXU');
    expect(marked?.placementRadius).toBe(fieldPlacement(40, 30).radius);
    expect(marked?.kind).toBe(fieldPlacement(40, 30).kind);
    expect(blank?.kind).toBe('unmarked');
    expect(blank?.horizon).toBe('unmarked');
    expect(world.systems.map((system) => system.slug)).toEqual(['quantanamo', 'oddsborne', 'bandit']);
  });

  test('day pulse and ratchet rings stay missing until those feeds are present', () => {
    const bare = readOrrery(fixtureDesk(), emptyOrreryExtras(), FIXTURE_NOW);
    const quiet = bare.planets.find((planet) => planet.symbol === 'FIXQ');
    expect(quiet?.pulse.state).toBe('missing');
    expect(quiet?.rings.state).toBe('missing');
    expect(quiet?.dayTrack.state).toBe('missing');
    expect(quiet?.narration.state).toBe('missing');
    expect(bare.ghosts.feed).toBe('missing');
    expect(bare.ghosts.month.saves).toBeNull();

    const fed = readOrrery(fixtureDesk(), fixtureExtras(), FIXTURE_NOW);
    const live = fed.planets.find((planet) => planet.symbol === 'FIXQ');
    expect(live?.pulse.state).toBe('stored');
    expect(live?.pulse.value).toBe(5.26);
    expect(live?.rings.value).toEqual({ count: 2, split: false });
    expect(live?.dayTrack.value).toHaveLength(2);
    expect(live?.narration.value).toHaveLength(1);
    expect(fed.ghosts.feed).toBe('stored');
    expect(fed.ghosts.ghosts[0]?.verdict).toBe('miss');
    expect(fed.ghosts.ghosts[0]?.placement.state).toBe('stored');
    expect(fed.ghosts.month.misses).toBe(1);
  });

  test('a closed trade with no realized P/L is a memory star without a brightness', () => {
    const world = readOrrery(fixtureDesk(), emptyOrreryExtras(), FIXTURE_NOW);
    const equity = world.memory.find((star) => star.symbol === 'FIXC');
    const coin = world.memory.find((star) => star.id.startsWith('meme:'));
    expect(equity?.brightness.state).toBe('missing');
    expect(coin?.brightness.state).toBe('stored');
    expect(coin?.hue).toBe('down');
  });

  test('the near name sits closer to the horizon than the roomy name', () => {
    const world = readOrrery(fixtureDesk(), emptyOrreryExtras(), FIXTURE_NOW);
    const room = world.planets.find((planet) => planet.symbol === 'FIXQ');
    const near = world.planets.find((planet) => planet.symbol === 'FIXN');
    expect(room && near && room.placementRadius < near.placementRadius).toBe(true);
    expect(near?.horizon === 'pulse' || near?.horizon === 'ember').toBe(true);
  });
});
