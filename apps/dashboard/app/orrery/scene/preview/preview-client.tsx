'use client';

import { useMemo, useState } from 'react';

import { emptyOrreryExtras, type LadderLevel, type OrreryRenderer, type OrreryView } from '../../../../lib/orrery';
import { FIXTURE_LABEL, FIXTURE_NOW, fixtureDesk, fixtureExtras } from '../../../../lib/orrery/preview-fixture';
import { OrreryScene } from '../OrreryScene';

const LEVELS: readonly LadderLevel[] = ['galaxy', 'system', 'planet', 'day', 'fill', 'row'];

/** Dev preview. Every body on this page comes from preview-fixture.ts, not the ledger. */
export function PreviewClient() {
  const [renderer, setRenderer] = useState<OrreryRenderer>('webgl2');
  const [view, setView] = useState<OrreryView>('sky');
  const [level, setLevel] = useState<LadderLevel>('galaxy');
  const [ghosts, setGhosts] = useState(true);
  const [feeds, setFeeds] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const desk = useMemo(() => fixtureDesk(), []);
  const fed = useMemo(() => fixtureExtras(), []);
  const bare = useMemo(() => emptyOrreryExtras(), []);
  return (
    <div className="orrery-preview">
      <p className="orrery-stamp">{FIXTURE_LABEL}</p>
      <div className="orrery-preview-bar">
        {(['webgl2', 'webgpu', 'flat'] as const).map((id) => (
          <button key={id} type="button" className={renderer === id ? 'is-on' : ''} onClick={() => setRenderer(id)}>{id}</button>
        ))}
        {(['sky', 'mind', 'compare'] as const).map((id) => (
          <button key={id} type="button" className={view === id ? 'is-on' : ''} onClick={() => setView(id)}>{id}</button>
        ))}
        {LEVELS.map((id) => (
          <button key={id} type="button" className={level === id ? 'is-on' : ''} onClick={() => setLevel(id)}>{id}</button>
        ))}
        <button type="button" className={ghosts ? 'is-on' : ''} onClick={() => setGhosts((value) => !value)}>ghosts</button>
        <button type="button" className={feeds ? 'is-on' : ''} onClick={() => setFeeds((value) => !value)}>{feeds ? 'feeds on' : 'feeds absent'}</button>
      </div>
      <OrreryScene
        desk={desk}
        extras={feeds ? fed : bare}
        renderer={renderer}
        level={level}
        onLevelChange={setLevel}
        view={view}
        onViewChange={setView}
        showGhosts={ghosts}
        selectedId={selected}
        onSelect={setSelected}
        nowMs={FIXTURE_NOW}
      />
    </div>
  );
}
