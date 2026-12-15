/**
 * Web Audio graph. Nodes are created only after unlockFromGesture, which is
 * the operator's tap. Sound off, no gesture, or a suspended opt-out stays silent.
 * At most 12 oscillators: 3 pad partials, 1 noise voice, and the rest lots,
 * with short cues borrowing from the lot pool.
 */

import { bellImpulse, pinkNoiseSamples } from './noise';
import { breachCue, bootCues, fillCue, hissDb, lockOnCue, NEAR_LINE_GAP_SECONDS } from './cues';
import {
  claimOnce,
  fillTick,
  lineCue,
  nearCue,
  openCue,
  tideDrone,
} from './waterline';
import { mayBoot, mayPlay, type Audible } from './gate';
import { dbToGain, equalPowerDb, limiterSettings } from './gain';
import { padPartials } from './harmony';
import {
  planHaptic,
  type HapticCue,
  type HapticPlatform,
} from './haptics';
import {
  DRONE_FAR_HZ,
  FILL_VOICES,
  MAX_VOICES,
  droneGain,
  lotVoiceLimit,
  loudestProximity,
  nightfallEnvelope,
  nightfallSeconds,
  selectLotVoices,
  selectNightfall,
  type LotSense,
  type SoundedLot,
} from './voices';
import { readSenseChoices, writeSenseChoices, type KeyValueStore, type SenseChoices } from './preferences';
import { applyAudioSession, sessionForSound, type SessionKind } from './session';

export type SenseHost = {
  createContext(): AudioContext | null;
  setSession(kind: SessionKind): boolean;
  vibrate(pattern: readonly number[]): boolean;
};

type ToneNodes = {
  osc: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode;
};

type NoiseNodes = {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
};

export class SenseDesk {
  private readonly store: KeyValueStore;
  private readonly host: SenseHost;
  private choices: SenseChoices;
  private reducedMotion: boolean;
  private gestured = false;
  private resumed = false;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private bellGain: GainNode | null = null;
  private pad: ToneNodes[] = [];
  private lots = new Map<string, ToneNodes>();
  private noise: NoiseNodes | null = null;
  private heard = new Set<string>();
  private nearHeard: readonly string[] = [];
  private tide: ToneNodes[] = [];
  private hiss = false;
  private cueVoices = 0;
  private cueToken = 0;
  private nightfallUntil = 0;
  private pendingDrawdown: number | null = null;
  private pendingLots: readonly LotSense[] = [];

  constructor(store: KeyValueStore, reducedMotion: boolean, host: SenseHost) {
    this.store = store;
    this.reducedMotion = reducedMotion;
    this.host = host;
    this.choices = readSenseChoices(store);
  }

  soundEnabled(): boolean {
    return this.choices.sound;
  }

  hapticsEnabled(): boolean {
    return this.choices.haptics;
  }

  setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
  }

  setHaptics(on: boolean): void {
    this.choices = writeSenseChoices(this.store, { sound: this.choices.sound, haptics: on });
  }

  /** Call from the switch's change handler. Turning sound on unlocks in that same gesture. */
  setSound(on: boolean): boolean {
    this.choices = writeSenseChoices(this.store, { sound: on, haptics: this.choices.haptics });
    if (!on) {
      this.gestured = false;
      this.resumed = false;
      this.stopAll();
      if (this.master) this.master.gain.setValueAtTime(0, this.context?.currentTime ?? 0);
      this.host.setSession(sessionForSound(false));
      if (this.context && this.context.state === 'running') void this.context.suspend();
      return false;
    }
    return this.unlockFromGesture();
  }

  /**
   * Resume the context, set the playback session (so the iOS silent switch
   * does not mute an opted-in desk), and start a silent buffer. Must run
   * inside the tap. Returns false when sound is off or the context is missing.
   */
  unlockFromGesture(): boolean {
    if (!this.choices.sound) return false;
    this.gestured = true;
    this.host.setSession(sessionForSound(true));
    const ctx = this.ensureContext();
    if (!ctx) return false;
    void ctx.resume();
    this.resumed = true;
    if (this.master) this.master.gain.setValueAtTime(1, ctx.currentTime);
    this.blipSilence(ctx);
    this.renderHeartbeat();
    return true;
  }

  setHeartbeat(drawdown: number | null, lots: readonly LotSense[]): void {
    this.pendingDrawdown = drawdown;
    this.pendingLots = lots.slice();
    this.renderHeartbeat();
  }

  playBoot(): void {
    if (!mayBoot(this.audible(), this.reducedMotion)) return;
    const cues = bootCues(false);
    if (cues === null) return;
    for (const cue of cues) this.playSine(cue.hz, cue.db, cue.seconds, 0, true);
  }

  playFill(side: 'buy' | 'sell'): void {
    if (!mayPlay(this.audible())) return;
    const cue = fillCue(side);
    this.holdCue(FILL_VOICES, cue.seconds);
    this.playBell(cue.fromHz, cue.toHz, cue.fmRatio, cue.fmIndex, cue.seconds, cue.db);
  }

  /** Sounds once per breach id for this page. An empty id is not an event. */
  playBreach(eventId: string | null): void {
    if (eventId === null || eventId.trim() === '') return;
    if (this.heard.has(eventId)) return;
    if (!mayPlay(this.audible())) return;
    const cue = breachCue();
    const each = equalPowerDb(cue.db, 2);
    if (each === null) return;
    this.heard.add(eventId);
    this.holdCue(2, cue.seconds);
    this.playSine(cue.lowHz, each, cue.seconds, 0, false);
    this.playSine(cue.highHz, each, cue.seconds, 0, false);
  }

  /** True while a missing value is focused. The hiss is −40 dB pink noise. */
  setNoSignal(active: boolean): void {
    this.hiss = active;
    this.renderHeartbeat();
  }

  /** First open of a session. Reduced motion and a locked context stay silent. */
  playOpen(): void {
    if (!mayPlay(this.audible())) return;
    const cue = openCue(this.reducedMotion);
    if (cue === null) return;
    this.playSweep(cue.fromHz, cue.toHz, cue.lowpassHz, cue.seconds, cue.db);
  }

  /** Stored fill, live or in the Tide. Eighty-millisecond tick, pitch by side. */
  playFillTick(side: 'buy' | 'sell'): void {
    if (!mayPlay(this.audible())) return;
    const cue = fillTick(side);
    this.holdCue(FILL_VOICES, cue.seconds);
    this.playBell(cue.fromHz, cue.toHz, cue.fmRatio, cue.fmIndex, cue.seconds, cue.db);
  }

  /** A stop that ratcheted up. Two notes, a rising fifth. */
  playLine(): void {
    if (!mayPlay(this.audible())) return;
    const cue = lineCue();
    this.playSine(cue.lowHz, cue.db, cue.noteSeconds, 0, false);
    this.playSine(cue.highHz, cue.db, cue.noteSeconds, cue.noteSeconds, false);
  }

  /**
   * A lot crossed inside 1%. Once per symbol for this page, even if sound
   * was off when it crossed — unmuting does not replay the backlog.
   * Returns true only when the pulse was actually started.
   */
  playNear(symbol: string): boolean {
    const claim = claimOnce(this.nearHeard, symbol);
    if (claim === null || !claim.fresh) return false;
    this.nearHeard = claim.heard;
    if (!mayPlay(this.audible())) return false;
    const cue = nearCue();
    this.holdCue(1, cue.seconds);
    this.playSine(cue.hz, cue.db, cue.seconds, 0, false);
    return true;
  }

  /** Tide bed at −24 dB from drawdown. A null fraction stops it. */
  playTideBed(drawdownFraction: number | null): void {
    if (!mayPlay(this.audible())) return;
    const partials = tideDrone(drawdownFraction);
    if (partials === null) {
      this.stopTide();
      return;
    }
    this.syncTide(partials.map((partial) => ({ hz: partial.hz, db: partial.db })));
  }

  playNightfall(lots: readonly LotSense[]): void {
    if (!mayPlay(this.audible())) return;
    const ctx = this.context;
    if (!ctx) return;
    const notes = selectNightfall(lots, MAX_VOICES);
    if (notes.length === 0) return;
    const envelope = nightfallEnvelope(this.reducedMotion);
    const seconds = nightfallSeconds(envelope);
    this.stopPad();
    this.stopLots();
    this.nightfallUntil = ctx.currentTime + seconds;
    for (const note of notes) {
      this.playHeldNote(note.hz, note.gain, envelope.attack, envelope.hold, envelope.release);
    }
    globalThis.setTimeout(() => {
      this.nightfallUntil = 0;
      this.renderHeartbeat();
    }, seconds * 1000 + 30);
  }

  feel(cue: HapticCue, platform: HapticPlatform, directTap: boolean, eventId: string | null): void {
    const plan = planHaptic(cue, platform, directTap);
    if (this.choices.haptics && plan.vibrateMs.length > 0) {
      this.host.vibrate(plan.vibrateMs);
    }
    if (!mayPlay(this.audible())) return;
    if (plan.sound === 'tick') {
      const tick = lockOnCue();
      this.holdCue(1, tick.seconds);
      this.playSine(tick.hz, tick.db, tick.seconds, 0, false);
    }
    if (plan.sound === 'double-tick') {
      const tick = lockOnCue();
      this.holdCue(1, tick.seconds + NEAR_LINE_GAP_SECONDS);
      this.playSine(tick.hz, tick.db, tick.seconds, 0, false);
      this.playSine(tick.hz, tick.db, tick.seconds, NEAR_LINE_GAP_SECONDS, false);
    }
    if (plan.sound === 'breach') this.playBreach(eventId);
  }

  private audible(): Audible {
    return {
      sound: this.choices.sound,
      gestured: this.gestured,
      running: this.resumed && this.context !== null && this.context.state !== 'closed',
    };
  }

  private ensureContext(): AudioContext | null {
    if (this.context && this.context.state !== 'closed') return this.context;
    const ctx = this.host.createContext();
    if (!ctx) return null;
    const master = ctx.createGain();
    master.gain.value = 1;
    const limiter = ctx.createDynamicsCompressor();
    const settings = limiterSettings();
    limiter.threshold.value = settings.thresholdDb;
    limiter.knee.value = settings.kneeDb;
    limiter.ratio.value = settings.ratio;
    limiter.attack.value = settings.attackSec;
    limiter.release.value = settings.releaseSec;
    master.connect(limiter);
    limiter.connect(ctx.destination);
    this.context = ctx;
    this.master = master;
    return ctx;
  }

  private blipSilence(ctx: AudioContext): void {
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start();
  }

  private renderHeartbeat(): void {
    if (!mayPlay(this.audible())) return;
    const ctx = this.context;
    if (!ctx) return;
    if (ctx.currentTime < this.nightfallUntil) return;
    const partials = padPartials(this.pendingDrawdown);
    if (partials === null) this.stopPad();
    else this.syncPad(partials.map((partial) => ({ hz: partial.hz, db: partial.db })));
    const sounded = selectLotVoices(this.pendingLots, lotVoiceLimit(this.cueVoices));
    this.syncLots(sounded);
    this.renderNoise(sounded);
  }

  private syncPad(partials: readonly { hz: number; db: number }[]): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    for (let index = 0; index < partials.length; index += 1) {
      const partial = partials[index];
      if (partial === undefined) continue;
      const gain = dbToGain(partial.db);
      if (gain === null) continue;
      let tone = this.pad[index];
      if (tone === undefined) {
        tone = this.makeTone(ctx, master, 'sine', partial.hz, gain);
        this.pad.push(tone);
        continue;
      }
      tone.osc.frequency.setTargetAtTime(partial.hz, ctx.currentTime, 0.05);
      tone.gain.gain.setTargetAtTime(gain, ctx.currentTime, 0.05);
    }
  }

  private syncLots(sounded: readonly SoundedLot[]): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    const keep = new Set(sounded.map((lot) => lot.id));
    for (const [id, tone] of this.lots) {
      if (keep.has(id)) continue;
      this.stopTone(tone);
      this.lots.delete(id);
    }
    for (const lot of sounded) {
      let tone = this.lots.get(lot.id);
      if (tone === undefined) {
        tone = this.makeTone(ctx, master, 'sawtooth', lot.hz, lot.gain);
        tone.filter.frequency.value = lot.cutoffHz;
        tone.pan.pan.value = lot.pan;
        this.lots.set(lot.id, tone);
        continue;
      }
      tone.osc.frequency.setTargetAtTime(lot.hz, ctx.currentTime, 0.03);
      tone.gain.gain.setTargetAtTime(lot.gain, ctx.currentTime, 0.03);
      tone.filter.frequency.setTargetAtTime(lot.cutoffHz, ctx.currentTime, 0.03);
      tone.pan.pan.setTargetAtTime(lot.pan, ctx.currentTime, 0.03);
    }
  }

  private renderNoise(sounded: readonly SoundedLot[]): void {
    if (this.hiss) {
      const gain = dbToGain(hissDb());
      this.setNoise(gain ?? 0, 20000);
      return;
    }
    const proximity = loudestProximity(sounded);
    if (proximity === null) {
      this.setNoise(0, DRONE_FAR_HZ);
      return;
    }
    const gain = droneGain(proximity);
    const cutoff = sounded.reduce((best, lot) => (lot.proximity === proximity ? lot.cutoffHz : best), DRONE_FAR_HZ);
    this.setNoise(gain ?? 0, cutoff);
  }

  private setNoise(gain: number, cutoff: number): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    if (gain <= 0) {
      if (this.noise) this.noise.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      return;
    }
    if (!this.noise) {
      const samples = pinkNoiseSamples(ctx.sampleRate, 1, 1);
      if (samples === null) return;
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.getChannelData(0).set(samples);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const node = ctx.createGain();
      node.gain.value = 0;
      source.connect(filter);
      filter.connect(node);
      node.connect(master);
      source.start();
      this.noise = { source, filter, gain: node };
    }
    this.noise.filter.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.05);
    this.noise.gain.gain.setTargetAtTime(gain, ctx.currentTime, 0.05);
  }

  private makeTone(
    ctx: AudioContext,
    master: GainNode,
    type: OscillatorType,
    hz: number,
    gainValue: number,
  ): ToneNodes {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 20000;
    const gain = ctx.createGain();
    gain.gain.value = gainValue;
    const pan = ctx.createStereoPanner();
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(pan);
    pan.connect(master);
    osc.start();
    return { osc, filter, gain, pan };
  }

  private playSine(hz: number, db: number, seconds: number, delay: number, swell: boolean): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    const gainValue = dbToGain(db);
    if (gainValue === null) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const start = ctx.currentTime + delay;
    const end = start + seconds;
    osc.frequency.setValueAtTime(hz, start);
    if (swell) {
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(gainValue, end);
    } else {
      gain.gain.setValueAtTime(gainValue, start);
      gain.gain.linearRampToValueAtTime(0, end);
    }
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(end + 0.02);
  }

  private playHeldNote(hz: number, gainValue: number, attack: number, hold: number, release: number): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const start = ctx.currentTime;
    const peak = start + attack;
    const fall = peak + hold;
    const end = fall + release;
    osc.frequency.setValueAtTime(hz, start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(gainValue, peak);
    gain.gain.setValueAtTime(gainValue, fall);
    gain.gain.linearRampToValueAtTime(0, end);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(end + 0.02);
  }

  private playBell(
    fromHz: number,
    toHz: number,
    fmRatio: number,
    fmIndex: number,
    seconds: number,
    db: number,
  ): void {
    const ctx = this.context;
    if (!ctx) return;
    const destination = this.ensureBell() ?? this.master;
    if (!destination) return;
    const gainValue = dbToGain(db);
    if (gainValue === null) return;
    const carrier = ctx.createOscillator();
    const modulator = ctx.createOscillator();
    const deviation = ctx.createGain();
    const gain = ctx.createGain();
    carrier.type = 'sine';
    modulator.type = 'sine';
    const start = ctx.currentTime;
    const end = start + seconds;
    carrier.frequency.setValueAtTime(fromHz, start);
    carrier.frequency.linearRampToValueAtTime(toHz, end);
    modulator.frequency.setValueAtTime(fromHz * fmRatio, start);
    modulator.frequency.linearRampToValueAtTime(toHz * fmRatio, end);
    deviation.gain.setValueAtTime(fromHz * fmIndex, start);
    deviation.gain.linearRampToValueAtTime(0, end);
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.linearRampToValueAtTime(0, end);
    modulator.connect(deviation);
    deviation.connect(carrier.frequency);
    carrier.connect(gain);
    gain.connect(destination);
    modulator.start(start);
    carrier.start(start);
    modulator.stop(end + 0.02);
    carrier.stop(end + 0.02);
  }

  private ensureBell(): GainNode | null {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return null;
    if (this.bellGain) return this.bellGain;
    const impulse = bellImpulse(ctx.sampleRate, 1);
    if (impulse === null) return master;
    const buffer = ctx.createBuffer(1, impulse.length, ctx.sampleRate);
    buffer.getChannelData(0).set(impulse);
    const convolver = ctx.createConvolver();
    convolver.buffer = buffer;
    const gain = ctx.createGain();
    gain.connect(convolver);
    convolver.connect(master);
    this.bellGain = gain;
    return gain;
  }

  private holdCue(voices: number, seconds: number): void {
    this.cueVoices = voices;
    this.cueToken += 1;
    const token = this.cueToken;
    this.renderHeartbeat();
    globalThis.setTimeout(() => {
      if (this.cueToken !== token) return;
      this.cueVoices = 0;
      this.renderHeartbeat();
    }, seconds * 1000 + 20);
  }

  private stopTone(tone: ToneNodes): void {
    try {
      tone.osc.stop();
    } catch {
      // Already stopped.
    }
    tone.osc.disconnect();
    tone.filter.disconnect();
    tone.gain.disconnect();
    tone.pan.disconnect();
  }

  private stopPad(): void {
    for (const tone of this.pad) this.stopTone(tone);
    this.pad = [];
  }

  private stopLots(): void {
    for (const tone of this.lots.values()) this.stopTone(tone);
    this.lots.clear();
  }

  private syncTide(partials: readonly { hz: number; db: number }[]): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    for (let index = 0; index < partials.length; index += 1) {
      const partial = partials[index];
      if (partial === undefined) continue;
      const gain = dbToGain(partial.db);
      if (gain === null) continue;
      let tone = this.tide[index];
      if (tone === undefined) {
        tone = this.makeTone(ctx, master, 'sine', partial.hz, gain);
        this.tide.push(tone);
        continue;
      }
      tone.osc.frequency.setTargetAtTime(partial.hz, ctx.currentTime, 0.08);
      tone.gain.gain.setTargetAtTime(gain, ctx.currentTime, 0.08);
    }
  }

  private stopTide(): void {
    for (const tone of this.tide) this.stopTone(tone);
    this.tide = [];
  }

  private playSweep(fromHz: number, toHz: number, lowpassHz: number, seconds: number, db: number): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    const gainValue = dbToGain(db);
    if (gainValue === null || !(fromHz > 0) || !(toHz > 0)) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sine';
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lowpassHz, ctx.currentTime);
    const start = ctx.currentTime;
    const end = start + seconds;
    osc.frequency.setValueAtTime(fromHz, start);
    osc.frequency.exponentialRampToValueAtTime(toHz, end);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(gainValue, start + seconds * 0.45);
    gain.gain.linearRampToValueAtTime(0, end);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(end + 0.02);
  }

  private stopAll(): void {
    this.stopPad();
    this.stopLots();
    this.stopTide();
    if (this.noise) {
      try {
        this.noise.source.stop();
      } catch {
        // Already stopped.
      }
      this.noise.source.disconnect();
      this.noise.filter.disconnect();
      this.noise.gain.disconnect();
      this.noise = null;
    }
  }
}

export function browserSenseHost(): SenseHost {
  return {
    createContext() {
      if (!('AudioContext' in window)) return null;
      return new window.AudioContext();
    },
    setSession(kind: SessionKind) {
      return applyAudioSession(navigator, kind);
    },
    vibrate(pattern: readonly number[]) {
      if (!('vibrate' in navigator)) return false;
      return navigator.vibrate([...pattern]);
    },
  };
}
