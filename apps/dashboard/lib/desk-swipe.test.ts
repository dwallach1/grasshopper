import { describe, expect, test } from 'bun:test';

import { DESK_SWIPE_SURFACES, DESK_SWIPE_TABS, DESK_TABS, PUBLIC_DESK_TABS } from './desk-nav';
import {
  DESK_PAGER_SLOTS,
  followPagerScroll,
  horizontalPageSwipeSuppressed,
  isCardDraggerTarget,
  teamGestureKind,
  touchBlocksNativePan,
  isDominantHorizontal,
  isHorizontalLock,
  isSwipeSurface,
  isSwipeWrap,
  isVerticalLock,
  lockSwipeAxis,
  pageSwipeConsumesTarget,
  pageSwipeFromDrag,
  gestureSpring,
  notePointerSample,
  releaseVelocity,
  springSettled,
  springStep,
  swipeRelease,
  PAGE_FLICK_PX_S,
  PAGE_SWIPE_PX,
  VELOCITY_WINDOW_MS,
  instantPagerLeft,
  pagerScrollBehavior,
  pagerScrollToBehavior,
  pagerSlotKey,
  settledPagerSlot,
  shouldCapturePagerPointer,
  swipeAxis,
  swipeHitFromEvent,
  swipeSurfaceAt,
  swipeSurfaceIndex,
  swipeTabLabel,
  wrapFromEdgeDrag,
  wrapSwipeIndex,
  wrapSwipeSurface,
  compatMouseUntil,
  isCompatMouseSuppressed,
  type SwipeHitTarget,
} from './desk-swipe';

describe('desk swipe deck', () => {
  test('Board / Book / Team stay one rail in that order', () => {
    expect([...DESK_SWIPE_SURFACES]).toEqual(['leaderboard', 'book', 'team']);
    expect(DESK_SWIPE_TABS.map((tab) => tab.label)).toEqual(['Board', 'Book', 'Team']);
    expect(DESK_SWIPE_TABS.map((tab) => tab.href)).toEqual(['/', '/book', '/team']);
    expect(swipeSurfaceIndex('leaderboard')).toBe(0);
    expect(swipeSurfaceIndex('book')).toBe(1);
    expect(swipeSurfaceIndex('team')).toBe(2);
    expect(swipeSurfaceAt(1)).toBe('book');
    expect(swipeSurfaceAt(-1)).toBeNull();
    expect(swipeSurfaceAt(3)).toBeNull();
    expect(swipeTabLabel('team')).toBe('Team');
    expect(swipeTabLabel('book')).toBe('Book');
  });

  test('operator Events / Tests stay off the phone deck', () => {
    expect(isSwipeSurface('leaderboard')).toBe(true);
    expect(isSwipeSurface('book')).toBe(true);
    expect(isSwipeSurface('theses')).toBe(false);
    expect(isSwipeSurface('team')).toBe(true);
    expect(isSwipeSurface('events')).toBe(false);
    expect(isSwipeSurface('backtests')).toBe(false);
    expect(DESK_TABS.map((tab) => tab.id)).toEqual([
      'leaderboard', 'book', 'research', 'earnings', 'events', 'backtests', 'team',
    ]);
    expect(PUBLIC_DESK_TABS.map((tab) => tab.label)).toEqual(['Board', 'Book', 'Research', 'Earnings', 'Team']);
    expect(PUBLIC_DESK_TABS.map((tab) => tab.href)).toEqual(['/', '/book', '/research', '/earnings', '/team']);
  });

  test('reduced motion snaps with no travel animation', () => {
    expect(pagerScrollBehavior(true)).toBe('auto');
    expect(pagerScrollBehavior(false)).toBe('smooth');
  });

  test('the rail is circular both ways', () => {
    expect(wrapSwipeIndex(0, -1)).toBe(2);
    expect(wrapSwipeIndex(2, 1)).toBe(0);
    expect(wrapSwipeIndex(1, 1)).toBe(2);
    expect(wrapSwipeIndex(1, -1)).toBe(0);
    expect(wrapSwipeSurface('leaderboard', -1)).toBe('team');
    expect(wrapSwipeSurface('team', 1)).toBe('leaderboard');
    expect(wrapSwipeSurface('leaderboard', 1)).toBe('book');
    expect(wrapSwipeSurface('book', 1)).toBe('team');
    expect(wrapSwipeSurface('book', -1)).toBe('leaderboard');
    expect(wrapSwipeSurface('team', -1)).toBe('book');
    expect(wrapFromEdgeDrag('leaderboard', 80, 8)).toBe('team');
    expect(wrapFromEdgeDrag('team', -80, 8)).toBe('leaderboard');
    expect(wrapFromEdgeDrag('book', 80, 8)).toBeNull();
    expect(wrapFromEdgeDrag('book', -80, 8)).toBeNull();
    expect(wrapFromEdgeDrag('leaderboard', 20, 4)).toBeNull();
    expect(wrapFromEdgeDrag('leaderboard', 80, 90)).toBeNull();
    expect(pageSwipeFromDrag('leaderboard', 80, 8)).toBe('team');
    expect(pageSwipeFromDrag('team', -80, 8)).toBe('leaderboard');
    expect(pageSwipeFromDrag('leaderboard', -80, 10)).toBe('book');
    expect(pageSwipeFromDrag('book', -80, 10)).toBe('team');
    expect(pageSwipeFromDrag('book', 80, 10)).toBe('leaderboard');
    expect(pageSwipeFromDrag('team', 80, 10)).toBe('book');
    expect(pageSwipeFromDrag('leaderboard', -300, 12)).toBe('book');
    expect(pageSwipeFromDrag('leaderboard', 12, 140)).toBeNull();
    expect(DESK_PAGER_SLOTS.map((slot) => pagerSlotKey(slot.id, slot.clone))).toEqual([
      'team-clone', 'leaderboard', 'book', 'team', 'leaderboard-clone',
    ]);
    expect(isSwipeWrap('leaderboard', 'team')).toBe(true);
    expect(isSwipeWrap('team', 'leaderboard')).toBe(true);
    expect(isSwipeWrap('leaderboard', 'book')).toBe(false);
    expect(isSwipeWrap('book', 'team')).toBe(false);
    expect(isSwipeWrap('team', 'book')).toBe(false);
  });

  test('wrap edges settle on the circular neighbor, not the Book they used to cross', () => {
    const width = 390;
    expect(pageSwipeFromDrag('team', -80, 4)).toBe('leaderboard');
    expect(pageSwipeFromDrag('leaderboard', 80, 4)).toBe('team');
    expect(pageSwipeFromDrag('team', 80, 4)).toBe('book');
    expect(pageSwipeFromDrag('leaderboard', -80, 4)).toBe('book');
    // Samples from a smooth Board↔Team assignment while it was still crossing Book.
    for (const left of [625, 680, 752, 850, 968]) {
      expect(settledPagerSlot(left, width, DESK_PAGER_SLOTS.length)).toBeNull();
    }
    expect(settledPagerSlot(width, width, DESK_PAGER_SLOTS.length)).toBe(1);
    expect(DESK_PAGER_SLOTS[1]).toEqual({ id: 'leaderboard', clone: false });
    expect(settledPagerSlot(width * 3, width, DESK_PAGER_SLOTS.length)).toBe(3);
    expect(DESK_PAGER_SLOTS[3]).toEqual({ id: 'team', clone: false });
    expect(DESK_PAGER_SLOTS[settledPagerSlot(0, width, DESK_PAGER_SLOTS.length) ?? -1]).toEqual({
      id: 'team', clone: true,
    });
    expect(DESK_PAGER_SLOTS[settledPagerSlot(width * 4, width, DESK_PAGER_SLOTS.length) ?? -1]).toEqual({
      id: 'leaderboard', clone: true,
    });
    expect(DESK_PAGER_SLOTS[settledPagerSlot(width * 2, width, DESK_PAGER_SLOTS.length) ?? -1]).toEqual({
      id: 'book', clone: false,
    });
    expect(settledPagerSlot(width + 40, width, DESK_PAGER_SLOTS.length)).toBeNull();
    expect(settledPagerSlot(0, 0, DESK_PAGER_SLOTS.length)).toBeNull();
    expect(settledPagerSlot(Number.NaN, width, DESK_PAGER_SLOTS.length)).toBeNull();

    let behaviorAtWrite = '';
    const node = {
      style: { scrollBehavior: 'smooth', scrollSnapType: 'x mandatory' },
      left: width * 3,
      get scrollLeft() {
        return this.left;
      },
      set scrollLeft(value: number) {
        behaviorAtWrite = this.style.scrollBehavior;
        this.left = value;
      },
    };
    instantPagerLeft(node, width);
    expect(behaviorAtWrite).toBe('auto');
    expect(node.scrollLeft).toBe(width);
    expect(node.style.scrollBehavior).toBe('smooth');
    expect(node.style.scrollSnapType).toBe('x mandatory');
    instantPagerLeft(node, width);
    expect(node.scrollLeft).toBe(width);
  });

  test('wrap jumps without travel; adjacent keeps the motion preference', () => {
    expect(pagerScrollToBehavior(true, false, false)).toBe('auto');
    expect(pagerScrollToBehavior(false, true, false)).toBe('auto');
    expect(pagerScrollToBehavior(false, false, true)).toBe('auto');
    expect(pagerScrollToBehavior(false, false, false)).toBe('smooth');
  });

  test('page swipe is horizontal-only; Team/Board card draggers do not arm the rail', () => {
    expect(isDominantHorizontal(-80, 10)).toBe(true);
    expect(isDominantHorizontal(-80, 90)).toBe(false);
    expect(swipeAxis(-80, 10)).toBe(1);
    expect(swipeAxis(80, 8)).toBe(-1);
    expect(swipeAxis(-80, 90)).toBe(0);
    expect(swipeAxis(40, 140)).toBe(0);
    expect(swipeAxis(-20, 0)).toBe(0);
    expect(swipeAxis(-30, 4, PAGE_SWIPE_PX, -900)).toBe(1);
    expect(swipeAxis(30, 4, PAGE_SWIPE_PX, 900)).toBe(-1);
    expect(swipeAxis(-30, 90, PAGE_SWIPE_PX, -2000)).toBe(0);
    expect(swipeRelease(-30, -900)).toBe(1);
    expect(swipeRelease(80, -900)).toBe(1);
    expect(swipeRelease(-20, -40)).toBe(0);
    expect(swipeRelease(-90, -40)).toBe(1);
    expect(swipeRelease(Number.NaN, -900)).toBe(0);
    expect(isHorizontalLock(24, 8)).toBe(true);
    expect(isHorizontalLock(16, 30)).toBe(false);
    expect(isHorizontalLock(4, 16)).toBe(false);
    expect(isVerticalLock(12, 140)).toBe(true);
    expect(isVerticalLock(80, 8)).toBe(false);
    expect(lockSwipeAxis(8, 40)).toBe('y');
    expect(lockSwipeAxis(40, 8)).toBe('x');
    expect(lockSwipeAxis(4, 4)).toBeNull();
    expect(followPagerScroll(100, 40, 400)).toBe(60);
    expect(followPagerScroll(0, 40, 400)).toBe(0);
    expect(followPagerScroll(400, -40, 400)).toBe(400);
    const thumb: SwipeHitTarget = {
      closest(selector) {
        return selector === '[data-card-dragger]' ? thumb : null;
      },
    };
    const pane: SwipeHitTarget = {
      closest() {
        return null;
      },
    };
    const card: SwipeHitTarget = {
      closest(selector) {
        return selector === '[data-team-card]' ? card : null;
      },
    };
    expect(isCardDraggerTarget(thumb)).toBe(true);
    expect(pageSwipeConsumesTarget(thumb)).toBe(false);
    expect(horizontalPageSwipeSuppressed(thumb)).toBe(false);
    expect(pageSwipeConsumesTarget(pane)).toBe(true);
    expect(horizontalPageSwipeSuppressed(pane)).toBe(false);
    expect(pageSwipeConsumesTarget(card)).toBe(true);
    expect(horizontalPageSwipeSuppressed(card)).toBe(true);
    expect(pageSwipeConsumesTarget(null)).toBe(true);
    expect(horizontalPageSwipeSuppressed(null)).toBe(false);
    expect(teamGestureKind(thumb)).toBe('handle');
    expect(teamGestureKind(card)).toBe('card');
    expect(teamGestureKind(pane)).toBe('page');
    expect(teamGestureKind(null)).toBe('page');
    expect(touchBlocksNativePan('handle', 0, 0)).toBe(true);
    expect(touchBlocksNativePan('handle', 4, 40)).toBe(true);
    expect(touchBlocksNativePan('card', -20, 4)).toBe(true);
    expect(touchBlocksNativePan('card', 4, 28)).toBe(false);
    expect(touchBlocksNativePan('card', 2, 0)).toBe(false);
    expect(touchBlocksNativePan('page', -80, 4)).toBe(false);
    expect(touchBlocksNativePan('card', Number.NaN, 4)).toBe(false);
    expect(swipeHitFromEvent(null)).toBeNull();
    expect(shouldCapturePagerPointer(null, false)).toBe(false);
    expect(shouldCapturePagerPointer('y', false)).toBe(false);
    expect(shouldCapturePagerPointer('y', true)).toBe(true);
    expect(shouldCapturePagerPointer('x', false)).toBe(true);
  });

  test('a fast short flick flips, a slow short drag stays, a slow long drag flips', () => {
    const flick = [
      { t: 1_000, x: 180 },
      { t: 1_020, x: 168 },
      { t: 1_040, x: 156 },
      { t: 1_060, x: 144 },
    ];
    const flickSpeed = releaseVelocity(flick, 1_060);
    expect(flickSpeed).toBeCloseTo(-600, 5);
    expect(flickSpeed).toBeLessThan(-PAGE_FLICK_PX_S);
    expect(Math.abs(144 - 180)).toBeLessThan(PAGE_SWIPE_PX);
    expect(swipeRelease(144 - 180, flickSpeed)).toBe(1);
    expect(pageSwipeFromDrag('book', 144 - 180, 3, flickSpeed)).toBe('team');
    expect(pageSwipeFromDrag('leaderboard', 36, 4, 600)).toBe('team');

    const slowShort = releaseVelocity([
      { t: 0, x: 40 },
      { t: 220, x: 24 },
      { t: 320, x: 18 },
    ], 320);
    expect(Math.abs(slowShort)).toBeLessThan(PAGE_FLICK_PX_S);
    expect(Math.abs(18 - 40)).toBeLessThan(PAGE_SWIPE_PX);
    expect(swipeRelease(18 - 40, slowShort)).toBe(0);
    expect(pageSwipeFromDrag('book', 18 - 40, 2, slowShort)).toBeNull();

    const slowLong = releaseVelocity([
      { t: 0, x: 200 },
      { t: 500, x: 120 },
      { t: 700, x: 112 },
      { t: 800, x: 104 },
    ], 800);
    expect(slowLong).toBeCloseTo(-80, 5);
    expect(Math.abs(slowLong)).toBeLessThan(PAGE_FLICK_PX_S);
    expect(swipeRelease(104 - 200, slowLong)).toBe(1);
    expect(pageSwipeFromDrag('book', 104 - 200, 6, slowLong)).toBe('team');

    const paused = releaseVelocity([
      { t: 0, x: 0 },
      { t: 40, x: -48 },
      { t: 400, x: -48 },
    ], 400);
    expect(paused).toBe(0);
    expect(swipeRelease(-48, paused)).toBe(0);
    expect(notePointerSample([{ t: 0, x: 0 }, { t: 40, x: -10 }], 400, -12, VELOCITY_WINDOW_MS)).toEqual([
      { t: 400, x: -12 },
    ]);
  });

  test('the release spring takes the finger velocity and reduced motion does not cross the target', () => {
    const kicked = springStep(
      { position: 24, velocity: 720, target: 0 },
      1 / 60,
      gestureSpring(false),
    );
    expect(kicked.position).toBeGreaterThan(24);

    let state = { position: 72, velocity: -2400, target: 0 };
    const calm = gestureSpring(true);
    expect(calm.overshoot).toBe(false);
    for (let frame = 0; frame < 180; frame += 1) {
      state = springStep(state, 1 / 60, calm);
      expect(state.position).toBeGreaterThanOrEqual(0);
    }
    expect(springSettled(state, 1, 80)).toBe(true);
    expect(springStep(state, 0, calm)).toBe(state);
  });

  test('a touch swipe does not re-arm on the compatibility mouse down', () => {
    expect(compatMouseUntil('touch', 1000)).toBe(1700);
    expect(compatMouseUntil('pen', 1000)).toBe(1700);
    expect(compatMouseUntil('mouse', 1000)).toBe(0);
    expect(isCompatMouseSuppressed('mouse', 1200, 1700)).toBe(true);
    expect(isCompatMouseSuppressed('mouse', 1800, 1700)).toBe(false);
    expect(isCompatMouseSuppressed('touch', 1200, 1700)).toBe(false);
  });
});
