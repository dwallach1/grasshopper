import { describe, expect, test } from 'bun:test';

import { endpointsForScope, readVapid } from './push-dispatch';

describe('push dispatch', () => {
  test('a notice only reaches endpoints that stored that scope', () => {
    const rows = [
      { endpoint: 'https://push.example/a', p256dh: 'p', auth: 'a', scopes: ['fills', 'nightfall'] },
      { endpoint: 'https://push.example/b', p256dh: 'p', auth: 'a', scopes: ['breaches'] },
      { endpoint: 'http://push.example/c', p256dh: 'p', auth: 'a', scopes: ['fills'] },
    ];
    expect(endpointsForScope(rows, 'fills').map((row) => row.endpoint)).toEqual(['https://push.example/a']);
    expect(endpointsForScope(rows, 'breaches').map((row) => row.endpoint)).toEqual(['https://push.example/b']);
    expect(endpointsForScope(rows, 'nightfall')).toHaveLength(1);
  });

  test('missing vapid material is not treated as a key', () => {
    const previous = {
      subject: process.env.VAPID_SUBJECT,
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY,
    };
    delete process.env.VAPID_SUBJECT;
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    expect(readVapid()).toBeNull();
    if (previous.subject === undefined) delete process.env.VAPID_SUBJECT;
    else process.env.VAPID_SUBJECT = previous.subject;
    if (previous.publicKey === undefined) delete process.env.VAPID_PUBLIC_KEY;
    else process.env.VAPID_PUBLIC_KEY = previous.publicKey;
    if (previous.privateKey === undefined) delete process.env.VAPID_PRIVATE_KEY;
    else process.env.VAPID_PRIVATE_KEY = previous.privateKey;
  });
});
