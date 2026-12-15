'use client';

/* eslint-disable react-hooks/immutability -- the emissive specimen writes three.js uniforms each frame. */

import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { OrreryPost } from '../../post/orrery-post';
import { HorizonLensing } from '../../post/horizon-lens';
import { AtmosphereShell, StarBody } from '../bodies/star-body';
import { applyStarLook, createStarMaterial } from '../materials/star';
import { BackdropPoints } from '../bodies/backdrop-points';
import { CometBody } from '../bodies/comet-body';
import { GlassBody } from '../bodies/glass-body';
import { EventHorizon } from '../bodies/event-horizon';
import { NoSignalPlate } from '../bodies/no-signal-plate';
import { ReactorDial } from '../bodies/reactor-dial';
import { FrameStats } from '../frame-stats';
import { HorizonBus } from '../horizon-bus';
import { EmberTrails } from '../particles/ember-trails';
import { MemorySky } from '../particles/memory-sky';
import { NavDust } from '../particles/nav-dust';
import { NebulaDust } from '../particles/nebula-dust';
import { outcomeDirection, outcomeFill } from '../signals';
import { ORRERY_MOTION, type OrreryRendererKind } from '../tokens';
import { TruthLayer } from '../truth';
import { WebGpuDustMount } from '../webgpu/dust-mount';
import {
  EXAMPLE_EMBERS,
  EXAMPLE_MEMORY,
  EXAMPLE_POST,
  GALLERY_BADGE_FONT,
  GALLERY_FONT,
  PALETTE,
  exampleDisk,
  exampleShell,
} from './fixtures';
import styles from './gallery.module.css';

interface PropRow {
  name: string;
  value: string;
}

function Props({ rows }: { rows: readonly PropRow[] }) {
  return (
    <dl className={styles.props}>
      {rows.map((row) => (
        <div key={row.name}>
          <dt>{row.name}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function LookAt({ at }: { at: readonly [number, number, number] }) {
  useFrame(({ camera }) => {
    camera.lookAt(at[0], at[1], at[2]);
  });
  return null;
}

function Stage({
  children,
  camera,
  aim,
  background,
  calls,
}: {
  children: ReactNode;
  camera: readonly [number, number, number];
  aim: readonly [number, number, number];
  background: string;
  calls: { current: HTMLElement | null } | null;
}) {
  return (
    <div className={styles.stage}>
      <Canvas
        dpr={1}
        camera={{ position: [camera[0], camera[1], camera[2]], fov: 42, near: 0.05, far: 40 }}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      >
        <color attach="background" args={[background]} />
        <LookAt at={aim} />
        {calls ? <FrameStats target={calls} /> : null}
        {children}
      </Canvas>
    </div>
  );
}

function useCalls() {
  return useRef<HTMLDivElement>(null);
}

export function GalleryView() {
  const [renderer, setRenderer] = useState<OrreryRendererKind>('webgl2');
  const horizonCalls = useCalls();
  const navCalls = useCalls();
  const nebulaCalls = useCalls();
  const postCalls = useCalls();
  const shell = useMemo(() => exampleShell(11, 420, 3.1), []);
  const disk = useMemo(() => exampleDisk(29, 900, 0.35, 1.85), []);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>ORRERY · workstream 3 · dev gallery</p>
          <h1 className={styles.title}>Shaders, particles, post</h1>
          <p className={styles.budget}>
            WebGL2 default · 60fps target · ≤120 draw calls · ≤80MB textures · DPR ≤2 · bloom at half res
          </p>
        </div>
        <div className={styles.controls}>
          <button type="button" data-on={renderer === 'webgl2'} onClick={() => setRenderer('webgl2')}>
            renderer=webgl2
          </button>
          <button type="button" data-on={renderer === 'webgpu'} onClick={() => setRenderer('webgpu')}>
            renderer=webgpu
          </button>
        </div>
      </header>
      <div className={styles.grid}>
        <section className={`${styles.card} ${styles.hero}`}>
          <h2>Event horizon</h2>
          <Stage camera={[0, 0.15, 3.35]} aim={[0, 0, 0]} background={PALETTE.void} calls={horizonCalls}>
            <HorizonBus slots={1}>
              <BackdropPoints
                positions={shell.positions}
                brightness={shell.brightness}
                color={PALETTE.starlight}
                size={0.42}
                attenuation={64}
                emissive={0.9}
              />
              <BackdropPoints
                positions={disk.positions}
                brightness={disk.brightness}
                color={PALETTE.starlight}
                size={0.55}
                attenuation={72}
                emissive={1.05}
              />
              <EventHorizon
                slot={0}
                radius={0.92}
                tube={0.0022}
                halo={0.028}
                horizonColor={PALETTE.horizon}
                emberColor={PALETTE.ember}
                emissive={1.05}
                alertGap={0.01}
                alerts={[{ angle: 0.7, gapToStop: 0.003 }, { angle: 2.5, gapToStop: 0.08 }]}
                scars={[{ angle: -2.2, depth: 0.75 }]}
                rippleAgeSeconds={null}
                rippleDurationSeconds={1.4}
                rippleAngle={-2.2}
                lensStrength={0.16}
                lensBand={0.05}
                lensGlow
                rotation={[0, 0, 0]}
                reducedMotion={false}
              />
              <OrreryPost {...EXAMPLE_POST} nightfallMix={0} bloomIntensity={0.22} grainOpacity={0.045} aoIntensity={0.15}>
                <HorizonLensing horizonColor={PALETTE.horizon} emberColor={PALETTE.ember} emissive={0.85} />
              </OrreryPost>
            </HorizonBus>
          </Stage>
          <div className={styles.calls} ref={horizonCalls}>draw calls …</div>
          <Props
            rows={[
              { name: 'radius', value: '0.92' },
              { name: 'tube', value: '0.0022 core' },
              { name: 'halo', value: '0.028 SDF falloff' },
              { name: 'lensStrength', value: '0.16 gravitational, zero on the ring' },
              { name: 'lensBand', value: '0.05' },
              { name: 'lensGlow', value: 'true — photon ring drawn after the bend' },
              { name: 'toneMapping', value: 'AgX' },
              { name: 'bloom', value: 'mipmap blur · threshold 1 · half res · intensity 0.22' },
              { name: 'grainOpacity', value: '0.045' },
              { name: 'aoIntensity', value: '0.15 · N8AO half res' },
              { name: 'alertGap', value: '0.01 — reddens inside 1%' },
              { name: 'alerts', value: 'angle 0.7 gap 0.003 · angle 2.5 gap 0.08 (no redden)' },
              { name: 'scars', value: 'angle -2.2 depth 0.75' },
              { name: 'disk', value: 'seed 29 · 900 stars · radii 0.35–1.85' },
              { name: 'shell', value: 'seed 11 · 420 stars · radius 3.1' },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>Ember trails</h2>
          <Stage camera={[0, 0.7, 3.4]} aim={[0, 0, 0]} background={PALETTE.void} calls={null}>
            <EventHorizon
              slot={0}
              radius={1.2}
              tube={0.004}
              halo={0.04}
              lensGlow={false}
              horizonColor={PALETTE.horizon}
              emberColor={PALETTE.ember}
              emissive={0.55}
              alertGap={0.01}
              alerts={[{ angle: 0.2, gapToStop: 0.004 }]}
              scars={[]}
              rippleAgeSeconds={null}
              rippleDurationSeconds={1}
              rippleAngle={0}
              lensStrength={0}
              lensBand={0.03}
              rotation={[-1.15, 0.15, 0]}
              reducedMotion={false}
            />
            <EmberTrails
              sources={EXAMPLE_EMBERS}
              emberGap={0.02}
              perSource={42}
              color={PALETTE.ember}
              emissive={0.55}
              spread={0.04}
              speed={0.22}
              size={3.2}
              reducedMotion={false}
            />
          </Stage>
          <Props
            rows={[
              { name: 'emberGap', value: '0.02 — trails only within 2% of the stop' },
              { name: 'MCO.gapToStop', value: '0.004 · trail on' },
              { name: 'ORCL.gapToStop', value: '0.018 · trail on' },
              { name: 'VEEV.gapToStop', value: '0.11 · no trail' },
              { name: 'AVAV.gapToStop', value: 'null · missing, no trail' },
              { name: 'perSource', value: '42 (cap 4000 total)' },
              { name: 'color', value: PALETTE.ember },
              { name: 'speed', value: '0.35 cycles/s' },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>NAV dust</h2>
          <Stage camera={[0, 0, 2.4]} aim={[0, 0, 0]} background={PALETTE.void} calls={navCalls}>
            <NavDust
              label="$128,440.18"
              font={GALLERY_FONT}
              textColor={PALETTE.starlight}
              assemble={0.9}
              particleCount={1400}
              color={PALETTE.starlight}
              emissive={0.28}
              pointSize={0.62}
              attenuation={24}
              width={1.35}
              height={0.32}
              spread={0.22}
              follow={3.2}
              driftSpeed={0.35}
              seed={4}
              inkThreshold={0.4}
              reducedMotion={false}
              missingVoid={PALETTE.void}
              missingInk={PALETTE.nosignal}
              missingLabel="NO SIGNAL"
              hatchAngle={Math.PI / 4}
              hatchSpacing={0.07}
              noise={0.06}
            />
          </Stage>
          <div className={styles.calls} ref={navCalls}>draw calls …</div>
          <Props
            rows={[
              { name: 'label', value: '$128,440.18' },
              { name: 'assemble', value: '0.9 on the gather' },
              { name: 'particleCount', value: '1400 (WebGL2 cap 30000)' },
              { name: 'follow', value: '3.2 /s' },
              { name: 'spread', value: '0.22' },
              { name: 'seed', value: '4' },
              { name: 'inkThreshold', value: '0.4' },
              { name: 'backend', value: 'FBO ping-pong' },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>Stars</h2>
          <Stage camera={[0, 0.4, 4.2]} aim={[0, 0, 0]} background={PALETTE.void} calls={null}>
            <group position={[-1.35, 0, 0]}>
              <StarBody
                coreColor={PALETTE.quantanamo}
                rimColor={PALETTE.starlight}
                tintColor={PALETTE.aurora}
                saturation={0.72}
                fill={outcomeFill('gain')}
                direction={outcomeDirection('gain')}
                dayChange={0.021}
                changeScale={8}
                restPeriodSeconds={ORRERY_MOTION.breathePeriodSeconds}
                emissive={1.25}
                radius={0.42}
                reducedMotion={false}
              />
              <AtmosphereShell
                rimColor={PALETTE.quantanamo}
                dayChange={0.021}
                changeScale={8}
                restPeriodSeconds={ORRERY_MOTION.breathePeriodSeconds}
                emissive={1.1}
                power={2.4}
                radius={0.56}
                reducedMotion={false}
              />
            </group>
            <group position={[0, -0.05, 0]}>
              <StarBody
                coreColor={PALETTE.oddsborne}
                rimColor={PALETTE.ember}
                tintColor={PALETTE.ember}
                saturation={0.8}
                fill={outcomeFill('loss')}
                direction={outcomeDirection('loss')}
                dayChange={-0.034}
                changeScale={8}
                restPeriodSeconds={ORRERY_MOTION.breathePeriodSeconds}
                emissive={1.15}
                radius={0.38}
                reducedMotion={false}
              />
            </group>
            <group position={[1.35, 0.1, 0]}>
              <StarBody
                coreColor={PALETTE.bandit}
                rimColor={PALETTE.starlight}
                tintColor={PALETTE.starlight}
                saturation={0}
                fill={outcomeFill('flat')}
                direction={outcomeDirection('flat')}
                dayChange={null}
                changeScale={8}
                restPeriodSeconds={ORRERY_MOTION.breathePeriodSeconds}
                emissive={0.9}
                radius={0.34}
                reducedMotion={false}
              />
            </group>
          </Stage>
          <Props
            rows={[
              { name: 'QUANTANAMO', value: `${PALETTE.quantanamo} · gain · solid · up · dayChange 0.021` },
              { name: 'atmosphere', value: 'separate shell · power 2.4 · radius 0.56' },
              { name: 'ODDSBORNE', value: `${PALETTE.oddsborne} · loss · hollow · down · dayChange -0.034` },
              { name: 'BANDIT', value: `${PALETTE.bandit} · flat · dayChange null · no pulse` },
              { name: 'breathe', value: `${ORRERY_MOTION.breathePeriodSeconds}s at rest, / (1 + |dayChange| × 8)` },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>Comets</h2>
          <Stage camera={[0, 0.35, 4.4]} aim={[0, 0, 0]} background={PALETTE.void} calls={null}>
            <group position={[-0.9, 0.1, 0]}>
              <CometBody
                bodyColor={PALETTE.bandit}
                tailColor={PALETTE.bandit}
                rimColor={PALETTE.starlight}
                tailLength={1.6}
                spread={0.16}
                flicker={0.45}
                emissive={1.3}
                headRadius={0.22}
                segments={48}
                seed={2}
                reducedMotion={false}
              />
            </group>
            <group position={[0.95, -0.15, 0]}>
              <CometBody
                bodyColor={PALETTE.bandit}
                tailColor="#FFB3E8"
                rimColor={PALETTE.starlight}
                tailLength={0.45}
                spread={0.08}
                flicker={0.15}
                emissive={1.05}
                headRadius={0.18}
                segments={32}
                seed={9}
                reducedMotion={false}
              />
            </group>
          </Stage>
          <Props
            rows={[
              { name: 'left.tailLength', value: '1.6 — example 24h vol mapped by the scene' },
              { name: 'left.flicker', value: '0.45' },
              { name: 'left.segments', value: '48' },
              { name: 'right.tailLength', value: '0.45' },
              { name: 'right.tailColor', value: '#FFB3E8' },
              { name: 'bodyColor', value: PALETTE.bandit },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>Memory sky</h2>
          <Stage camera={[0, 0.2, 2.8]} aim={[0, 0, 0]} background={PALETTE.void} calls={null}>
            <MemorySky
              stars={EXAMPLE_MEMORY}
              floor={0.35}
              perUnit={3}
              cap={2.4}
              gainColor={PALETTE.aurora}
              lossColor={PALETTE.ember}
              flatColor={PALETTE.starlight}
              missingColor={PALETTE.nosignal}
              size={4.2}
              attenuation={90}
            />
          </Stage>
          <Props
            rows={[
              { name: 'floor', value: '0.35 brightness at a 0 return' },
              { name: 'perUnit', value: '3 per |return|' },
              { name: 'cap', value: '2.4' },
              { name: 'win', value: 'realizedReturn 0.42 · gain · solid · bright' },
              { name: 'loss', value: 'realizedReturn -0.11 · loss · hollow' },
              { name: 'flat', value: 'realizedReturn 0 · flat' },
              { name: 'missing', value: 'realizedReturn null · outcome null · hatched' },
              { name: 'gainColor', value: PALETTE.aurora },
              { name: 'lossColor', value: PALETTE.ember },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>NO SIGNAL</h2>
          <Stage camera={[0, 0, 1.8]} aim={[0, 0, 0]} background={PALETTE.void} calls={null}>
            <NoSignalPlate
              label="NO SIGNAL"
              font={GALLERY_BADGE_FONT}
              voidColor={PALETTE.void}
              inkColor={PALETTE.nosignal}
              angle={Math.PI / 4}
              spacing={0.055}
              noise={0.12}
              width={2.2}
              height={1.25}
              reducedMotion={false}
            />
          </Stage>
          <Props
            rows={[
              { name: 'label', value: 'NO SIGNAL' },
              { name: 'voidColor', value: PALETTE.void },
              { name: 'inkColor', value: PALETTE.nosignal },
              { name: 'angle', value: 'π/4' },
              { name: 'spacing', value: '0.055' },
              { name: 'noise', value: '0.12 static' },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>Reactor</h2>
          <Stage camera={[0, 0, 2.2]} aim={[0, 0, 0]} background={PALETTE.void} calls={null}>
            <ReactorDial
              deployedPct={0.72}
              targetLow={0.6}
              targetHigh={0.8}
              noGoPct={0.9}
              socketCount={8}
              socketsFilled={5}
              goldSocketCount={2}
              goldSocketsFilled={1}
              riskUsed={0.044}
              riskCap={0.1}
              trackColor={PALETTE.hairline}
              deployedColor={PALETTE.ion}
              targetColor={PALETTE.aurora}
              noGoColor={PALETTE.ember}
              goldColor={PALETTE.horizon}
              socketColor={PALETTE.dust}
              voidColor={PALETTE.deep}
              inkColor={PALETTE.nosignal}
              size={1.8}
            />
          </Stage>
          <Props
            rows={[
              { name: 'deployedPct', value: '0.72' },
              { name: 'target', value: '0.60–0.80 aurora band' },
              { name: 'noGoPct', value: '0.90 hatched' },
              { name: 'sockets', value: '5 / 8 filled' },
              { name: 'gold', value: '1 / 2 filled' },
              { name: 'riskUsed / riskCap', value: '0.044 / 0.10' },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>Nebula</h2>
          <Stage camera={[0, 0.2, 3.2]} aim={[0, 0, 0]} background={PALETTE.void} calls={nebulaCalls}>
            <NebulaDust
              particleCount={2400}
              color={PALETTE.oddsborne}
              emissive={0.42}
              pointSize={1.15}
              attenuation={38}
              speed={0.18}
              frequency={0.85}
              radius={1.15}
              seed={19}
              reducedMotion={false}
            />
          </Stage>
          <div className={styles.calls} ref={nebulaCalls}>draw calls …</div>
          <Props
            rows={[
              { name: 'particleCount', value: '2400 (WebGL2 nebula ceiling 8000)' },
              { name: 'color', value: PALETTE.oddsborne },
              { name: 'speed', value: '0.18' },
              { name: 'frequency', value: '0.85' },
              { name: 'radius', value: '1.15' },
              { name: 'seed', value: '19' },
              { name: 'backend', value: 'FBO curl ping-pong' },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>Post stack</h2>
          <Stage camera={[0, 0.2, 4.6]} aim={[0, 0, 0]} background={PALETTE.void} calls={postCalls}>
            <mesh position={[-1.2, 0, 0]}>
              <sphereGeometry args={[0.38, 24, 18]} />
              <EmissiveSphere color={PALETTE.ion} emissive={0.35} />
            </mesh>
            <mesh position={[0, 0.1, 0]}>
              <sphereGeometry args={[0.38, 24, 18]} />
              <EmissiveSphere color={PALETTE.horizon} emissive={1.05} />
            </mesh>
            <mesh position={[1.2, 0, 0]}>
              <sphereGeometry args={[0.42, 24, 18]} />
              <EmissiveSphere color={PALETTE.aurora} emissive={2.6} />
            </mesh>
            <OrreryPost {...EXAMPLE_POST} nightfallMix={0.42} bloomIntensity={0.4} />
          </Stage>
          <div className={styles.calls} ref={postCalls}>draw calls …</div>
          <Props
            rows={[
              { name: 'spheres.emissive', value: '0.35 · 1.05 · 2.6' },
              { name: 'bloomLuminanceThreshold', value: '1' },
              { name: 'bloomResolutionScale', value: '0.5' },
              { name: 'exposure', value: String(EXAMPLE_POST.exposure) },
              { name: 'toneMapping', value: 'AgX' },
              { name: 'nightfallMix', value: '0.42' },
              { name: 'nightfallShadow', value: EXAMPLE_POST.nightfallShadow },
              { name: 'nightfallLift', value: EXAMPLE_POST.nightfallLift },
              { name: 'nightfallDim', value: String(EXAMPLE_POST.nightfallDim) },
              { name: 'chromaticOffset', value: `${EXAMPLE_POST.chromaticOffset} radial` },
              { name: 'vignetteDarkness', value: String(EXAMPLE_POST.vignetteDarkness) },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>Truth layer</h2>
          <Stage camera={[0, 0.3, 3.2]} aim={[0, 0, 0]} background={PALETTE.void} calls={null}>
            <TruthLayer active desaturation={1}>
              <StarBody
                coreColor={PALETTE.quantanamo}
                rimColor={PALETTE.starlight}
                tintColor={PALETTE.aurora}
                saturation={0.7}
                fill="solid"
                direction="up"
                dayChange={0.02}
                changeScale={8}
                restPeriodSeconds={4}
                emissive={1.4}
                radius={0.55}
                reducedMotion={false}
              />
              <OrreryPost {...EXAMPLE_POST} nightfallMix={0} bloomIntensity={0.2} />
            </TruthLayer>
          </Stage>
          <Props
            rows={[
              { name: 'active', value: 'true' },
              { name: 'desaturation', value: '1' },
              { name: 'wireframe', value: 'material override while the layer is on' },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>Reduced motion</h2>
          <Stage camera={[0, 0, 2.4]} aim={[0, 0, 0]} background={PALETTE.void} calls={null}>
            <NavDust
              label="$128,440.18"
              font={GALLERY_FONT}
              textColor={PALETTE.starlight}
              assemble={0.62}
              particleCount={4096}
              color={PALETTE.starlight}
              emissive={1.35}
              pointSize={4.5}
              attenuation={48}
              width={2.4}
              height={0.7}
              spread={1.6}
              follow={2.4}
              driftSpeed={0.35}
              seed={4}
              inkThreshold={0.4}
              reducedMotion
              missingVoid={PALETTE.void}
              missingInk={PALETTE.nosignal}
              missingLabel="NO SIGNAL"
              hatchAngle={Math.PI / 4}
              hatchSpacing={0.07}
              noise={0}
              />
          </Stage>
          <Props
            rows={[
              { name: 'reducedMotion', value: 'true — formed plate, no particles, grain frozen' },
              { name: 'label', value: '$128,440.18' },
              { name: 'prefers-reduced-motion', value: 'also forces this path when the OS asks' },
            ]}
          />
        </section>

        <section className={styles.card}>
          <h2>Glass</h2>
          <Stage camera={[0, 0.1, 3.1]} aim={[0, 0, 0]} background={PALETTE.void} calls={null}>
            <ambientLight intensity={0.35} />
            <directionalLight position={[3, 2, 4]} intensity={2.2} color={PALETTE.starlight} />
            <BackdropPoints
              positions={shell.positions}
              brightness={shell.brightness}
              color={PALETTE.starlight}
              size={1.6}
              attenuation={200}
              emissive={0.7}
            />
            <GlassBody
              color={PALETTE.starlight}
              attenuationColor={PALETTE.quantanamo}
              attenuationDistance={0.6}
              transmission={1}
              thickness={0.7}
              roughness={0.08}
              ior={1.18}
              chromaticAberration={0.04}
              anisotropy={0.15}
              distortion={0.12}
              distortionScale={0.25}
              temporalDistortion={0.08}
              resolution={256}
              samples={6}
              backside
              radius={0.46}
              reducedMotion={false}
            />
            <OrreryPost {...EXAMPLE_POST} nightfallMix={0} bloomIntensity={0.22} aoIntensity={0.7} />
          </Stage>
          <Props
            rows={[
              { name: 'transmission', value: '1' },
              { name: 'thickness', value: '0.7' },
              { name: 'roughness', value: '0.08' },
              { name: 'ior', value: '1.18' },
              { name: 'chromaticAberration', value: '0.04' },
              { name: 'samples', value: '6' },
              { name: 'resolution', value: '256' },
              { name: 'attenuationColor', value: PALETTE.quantanamo },
            ]}
          />
        </section>

        <section className={`${styles.card} ${styles.wide}`}>
          <h2>WebGPU / TSL</h2>
          <div className={styles.webgpu}>
            <WebGpuDustMount
              active={renderer === 'webgpu'}
              mode="drift"
              count={8000}
              color={PALETTE.ion}
              emissive={1.4}
              size={0.035}
              spread={1.4}
              speed={0.08}
              assemble={0}
              background={PALETTE.void}
              targets={null}
              reducedMotion={false}
            />
          </div>
          <Props
            rows={[
              { name: 'renderer', value: renderer },
              { name: 'mode', value: 'drift' },
              { name: 'count', value: '8000 (WebGPU cap 150000)' },
              { name: 'color', value: PALETTE.ion },
              { name: 'size', value: '0.035 sprite scale' },
              { name: 'speed', value: '0.08' },
              { name: 'spread', value: '1.4' },
              { name: 'note', value: 'module loads only while renderer=webgpu' },
            ]}
          />
        </section>
      </div>
    </main>
  );
}

function EmissiveSphere({ color, emissive }: { color: string; emissive: number }) {
  const handles = useMemo(() => createStarMaterial(), []);
  useEffect(() => () => {
    handles.material.dispose();
  }, [handles.material]);
  useFrame(() => {
    applyStarLook(handles, color, color, color, 0, false, emissive, 0);
    handles.inputs.pulse.value = 0.15;
    handles.inputs.scroll.value = 0;
  });
  return <primitive object={handles.material} attach="material" />;
}
