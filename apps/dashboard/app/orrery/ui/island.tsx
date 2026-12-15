'use client';

import { motion } from 'motion/react';

import { MOTION } from '../../design/tokens';
import type { IslandLine } from './model';

const spring = {
  type: 'spring' as const,
  stiffness: MOTION.spring.stiffness,
  damping: MOTION.spring.damping,
  mass: MOTION.spring.mass,
};

export function Island({ line }: { line: IslandLine }) {
  const inner = (
    <>
      <i aria-hidden="true" />
      <span>{line.text}</span>
    </>
  );
  if (line.href) {
    return (
      <motion.a
        key={line.id}
        href={line.href}
        className="island"
        data-tone={line.tone}
        layout
        transition={spring}
        aria-label={line.text}
      >
        {inner}
      </motion.a>
    );
  }
  return (
    <motion.span
      key={line.id}
      className="island"
      data-tone={line.tone}
      layout
      transition={spring}
    >
      {inner}
    </motion.span>
  );
}
