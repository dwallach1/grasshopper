import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

import { buildLetter, letterDates } from '../../../../../components/v2/letter/model';
import { CARD, ShareCard } from '../../../../../components/v2/letter/ShareCard';
import { loadDesk } from '../../../../../components/v2/lot/data';

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams(): { date: string }[] {
  const desk = loadDesk();
  if (desk === null) return [];
  return letterDates(desk.snap).map((date) => ({ date }));
}

const FONT_DIR = join(process.cwd(), 'components/v2/letter/og-fonts');

async function font(name: string): Promise<ArrayBuffer> {
  const bytes = await readFile(join(FONT_DIR, name));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/** The letter's share card, 1200×630, from the same model as the page (next/og). */
export async function GET(_request: Request, { params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  const desk = loadDesk();
  const model = desk === null ? null : buildLetter(desk.bundle, desk.snap, desk.home, date);
  if (model === null) return new Response('no letter stored for this session', { status: 404 });
  const [mono, sans, serif] = await Promise.all([font('geist-mono-open-zero.ttf'), font('geist-sans-450.ttf'), font('instrument-serif.ttf')]);
  return new ImageResponse(<ShareCard model={model} />, {
    width: CARD.width,
    height: CARD.height,
    fonts: [
      { name: 'Geist Mono', data: mono, weight: 500, style: 'normal' },
      { name: 'Geist', data: sans, weight: 400, style: 'normal' },
      { name: 'Instrument Serif', data: serif, weight: 400, style: 'normal' },
    ],
  });
}
