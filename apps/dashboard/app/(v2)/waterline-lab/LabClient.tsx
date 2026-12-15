'use client';

import { useEffect, useState } from 'react';

import { queryParam, useLocationKey } from '../../../components/v2/live/location';
import { Waterline } from '../../../components/v2/waterline';
import type { WaterlineInput } from '../../../lib/desk-v2/types';

import styles from './lab.module.css';

export type LabClientProps = {
  readonly lots: WaterlineInput;
  readonly generatedAt: string | null;
  readonly reason: string | null;
};

const PT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function ptStamp(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? 'no signal' : PT.format(at) + ' PT';
}

/** ?r=canvas forces the SVG instrument and ?still=1 stops motion; read on the client so the page exports statically. */
export function LabClient({ lots, generatedAt, reason }: LabClientProps) {
  const key = useLocationKey();
  const renderer = queryParam(key, 'r') === 'canvas' ? 'canvas' : 'auto';
  const still = queryParam(key, 'still') === '1';
  const [wide, setWide] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    const query = globalThis.matchMedia('(min-width: 900px)');
    const sync = () => setWide(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <span>WATERLINE</span>
        <span>{generatedAt === null ? 'no signal' : 'snapshot ' + ptStamp(generatedAt)}</span>
      </header>
      {reason !== null ? <p className={styles.note}>fixture: {reason}</p> : null}
      <section className={styles.stage}>
        <Waterline
          lots={lots}
          height={wide ? 480 : 340}
          initialWidth={wide ? 1040 : 393}
          renderer={renderer}
          still={still}
          onSelect={setPicked}
        />
      </section>
      <footer className={styles.foot}>
        <span>{lots.length} open lots · % above each lot&apos;s own line · nearest left</span>
        <span>{picked === null ? '' : 'selected ' + picked}</span>
      </footer>
    </div>
  );
}
