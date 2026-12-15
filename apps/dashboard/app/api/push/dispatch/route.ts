import { NextResponse } from 'next/server';
import { z } from 'zod';

import { dispatchPush } from '../../../../lib/push-dispatch';
import { isOperatorSession, operatorOrError } from '../../../../lib/operator-session';
import { PUSH_SCOPES } from '../../../../lib/sense/push';

const NoticeSchema = z.object({
  scope: z.enum(PUSH_SCOPES),
  title: z.string().min(1),
  body: z.string(),
  navigate: z.string().min(1),
  badge: z.number().int().nonnegative().nullable(),
});

async function readNotice(request: Request) {
  try {
    const parsed = NoticeSchema.safeParse(await request.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const gate = await operatorOrError();
  if (!isOperatorSession(gate)) return gate;
  const parsed = await readNotice(request);
  if (!parsed) return NextResponse.json({ error: 'Invalid notice' }, { status: 400 });
  const result = await dispatchPush(parsed);
  if (result.missing && result.missing !== null && result.sent === 0 && result.failed === 0) {
    return NextResponse.json(result, { status: result.missing === 'notice_refused' ? 400 : 503 });
  }
  return NextResponse.json(result);
}
