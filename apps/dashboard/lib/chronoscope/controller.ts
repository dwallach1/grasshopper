/**
 * Playback transport for the Chronoscope.
 * No DOM, canvas, clock, or audio. The caller supplies elapsed milliseconds.
 * Play, scrub, and seek land on stored keyframes. Speed only changes how
 * fast the index advances.
 */

import { playbackAt, stepIndex } from './playback';
import { CHRONOSCOPE_PLAY_MS, PLAY_SPEEDS } from './types';
import type { PlaySpeed, PlaybackState, Timeline } from './types';

export type TransportStatus = 'paused' | 'playing';

export type TransportState = PlaybackState & {
  status: TransportStatus;
  speed: PlaySpeed;
  /** Fill keyframes crossed by the latest play, scrub, or seek. */
  detents: string[];
};

export type SeekResult = {
  found: boolean;
  state: TransportState;
};

export type PlaybackController = {
  play: () => TransportState;
  pause: () => TransportState;
  scrub: (unit: number) => TransportState;
  setSpeed: (speed: number) => TransportState;
  seekToEvent: (eventId: string) => SeekResult;
  seekToIndex: (index: number) => TransportState;
  tick: (elapsedMs: number) => TransportState;
  getState: () => TransportState;
};

type Transport = {
  status: TransportStatus;
  speed: PlaySpeed;
  index: number;
  elapsedMs: number;
  finished: boolean;
};

export function isPlaySpeed(speed: number): speed is PlaySpeed {
  for (const allowed of PLAY_SPEEDS) {
    if (allowed === speed) return true;
  }
  return false;
}

function durationMs(speed: PlaySpeed): number {
  return CHRONOSCOPE_PLAY_MS / speed;
}

function elapsedForIndex(index: number, count: number, speed: PlaySpeed): number {
  if (count <= 1) return 0;
  return (index / (count - 1)) * durationMs(speed);
}

function detentsBetween(timeline: Timeline, from: number, to: number): string[] {
  if (from === to) return [];
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  const ids: string[] = [];
  for (let index = start; index <= end; index += 1) {
    if (index === from) continue;
    const event = timeline.events[index];
    if (event && event.kind === 'fill') ids.push(event.id);
  }
  return ids;
}

export function createPlayback(timeline: Timeline): PlaybackController {
  if (timeline.events.length === 0) throw new Error('Chronoscope timeline is empty');
  const transport: Transport = {
    status: 'paused',
    speed: 1,
    index: 0,
    elapsedMs: 0,
    finished: false,
  };

  function publish(detents: string[]): TransportState {
    return {
      ...playbackAt(timeline, transport.index),
      status: transport.status,
      speed: transport.speed,
      detents,
    };
  }

  function moveTo(index: number, status: TransportStatus): TransportState {
    const next = Math.min(timeline.events.length - 1, Math.max(0, index));
    const detents = detentsBetween(timeline, transport.index, next);
    transport.index = next;
    transport.elapsedMs = elapsedForIndex(next, timeline.events.length, transport.speed);
    transport.status = status;
    transport.finished = next === timeline.events.length - 1 && status === 'paused';
    return publish(detents);
  }

  return {
    play() {
      if (transport.finished || transport.index === timeline.events.length - 1) {
        transport.index = 0;
        transport.elapsedMs = 0;
        transport.finished = false;
      }
      transport.status = 'playing';
      return publish([]);
    },
    pause() {
      transport.status = 'paused';
      return publish([]);
    },
    scrub(unit: number) {
      const index = stepIndex(unit, timeline.events.length);
      return moveTo(index, transport.status);
    },
    setSpeed(speed: number) {
      if (!isPlaySpeed(speed)) throw new Error(`Chronoscope speed ${speed} is not supported`);
      transport.speed = speed;
      transport.elapsedMs = elapsedForIndex(transport.index, timeline.events.length, speed);
      return publish([]);
    },
    seekToEvent(eventId: string) {
      const index = timeline.events.findIndex((event) => event.id === eventId);
      if (index < 0) return { found: false, state: publish([]) };
      return { found: true, state: moveTo(index, transport.status) };
    },
    seekToIndex(index: number) {
      if (!Number.isInteger(index)) throw new Error('Chronoscope seek index must be an integer');
      return moveTo(index, transport.status);
    },
    tick(elapsedMs: number) {
      if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
        throw new Error('Chronoscope tick elapsed time must be a non-negative finite number');
      }
      if (transport.status !== 'playing') return publish([]);
      transport.elapsedMs += elapsedMs;
      const span = durationMs(transport.speed);
      const last = timeline.events.length - 1;
      if (transport.elapsedMs >= span) {
        transport.elapsedMs = span;
        const detents = detentsBetween(timeline, transport.index, last);
        transport.index = last;
        transport.status = 'paused';
        transport.finished = true;
        return publish(detents);
      }
      const next = stepIndex(transport.elapsedMs / span, timeline.events.length);
      const detents = detentsBetween(timeline, transport.index, next);
      transport.index = next;
      return publish(detents);
    },
    getState() {
      return publish([]);
    },
  };
}
