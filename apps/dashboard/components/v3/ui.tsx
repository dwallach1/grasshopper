'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { NO_SIGNAL, tone as toneOf } from '../../lib/desk-v3/format';
import type { Lamp as LampKind } from '../../lib/desk-v3/derive';
import { onLink } from './router';

export function Go({ href, className, children, title, ariaLabel }: { href: string; className?: string; children: ReactNode; title?: string; ariaLabel?: string }) {
  return (
    <a href={href} className={className} onClick={onLink(href)} title={title} aria-label={ariaLabel}>
      {children}
    </a>
  );
}

/** A figure. "no signal" renders dim and italic so it is never read as a zero. */
export function Fig({ value, toneOf: t, className, big }: { value: string; toneOf?: number | null; className?: string; big?: boolean }) {
  const none = value === NO_SIGNAL;
  const tone = none ? 'none' : t === undefined ? '' : toneOf(t);
  return <span className={'fig' + (big ? ' fig-big' : '') + (tone ? ' t-' + tone : '') + (none ? ' nosig' : '') + (className ? ' ' + className : '')}>{value}</span>;
}

export function Lamp({ kind }: { kind: LampKind }) {
  return <span className={'lamp lamp-' + kind} aria-hidden="true" />;
}

export function Card({ title, aside, children, className, id }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={'card' + (className ? ' ' + className : '')} id={id}>
      {title || aside ? (
        <header className="card-h">
          {title ? <h2>{title}</h2> : <span />}
          {aside ? <div className="card-aside">{aside}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function Chip({ children, kind }: { children: ReactNode; kind?: 'lumen' | 'ember' | 'signal' | 'gold' | 'mute' }) {
  return <span className={'chip' + (kind ? ' chip-' + kind : '')}>{children}</span>;
}

export function Stat({ label, value, sub, toneOf: t, children }: { label: string; value: string; sub?: ReactNode; toneOf?: number | null; children?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-l">{label}</div>
      <Fig value={value} toneOf={t} className="stat-v" />
      {sub ? <div className="stat-s">{sub}</div> : null}
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

/** Element width, measured before paint (no flash, no shift: callers reserve height). */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      setW((prev) => (Math.abs(prev - width) > 0.5 ? width : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export function Skeleton({ h, w }: { h: number; w?: number | string }) {
  return <span className="skel" style={{ height: h, width: w ?? '100%' }} aria-hidden="true" />;
}


/** Long stored prose: clamped to a few lines, expandable in place (no layout jump above it). */
export function Clamp({ text, lines = 4, className = '' }: { text: string; lines?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > lines * 110;
  return (
    <div className={'clamp ' + className}>
      <p className={'clamp-t' + (open || !long ? '' : ' is-clamped')} style={{ WebkitLineClamp: open || !long ? 'unset' : lines }}>{text}</p>
      {long ? <button type="button" className="clamp-b" onClick={() => setOpen((v) => !v)}>{open ? 'Show less' : 'Show all'}</button> : null}
    </div>
  );
}
