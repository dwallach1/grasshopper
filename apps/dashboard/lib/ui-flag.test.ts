import { describe, expect, test } from 'bun:test';

import { v2HomeTarget } from './ui-flag';

const at = (path: string) => new URL(path, 'https://desk.example');

describe('v2 switch', () => {
  test('only /?ui=v2 rewrites to /v2', () => {
    expect(v2HomeTarget(at('/?ui=v2'))?.pathname).toBe('/v2');
    expect(v2HomeTarget(at('/?ui=v2'))?.search).toBe('?ui=v2');
  });

  test('the default home and every other route are untouched', () => {
    for (const path of ['/', '/?ui=v1', '/?ui=V2', '/?x=1', '/book?ui=v2', '/v2', '/api/desk?ui=v2', '/tide?ui=v2']) {
      expect(v2HomeTarget(at(path))).toBeNull();
    }
  });
});
