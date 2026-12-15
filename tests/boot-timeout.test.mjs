import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withTimeout } from '../src/auth/boot-timeout.ts';

const accountShell = await readFile(new URL('../src/auth/MultiUserApp.tsx', import.meta.url), 'utf8');

test('a stalled boot step rejects instead of waiting forever', async () => {
  const stalled = new Promise(() => {});
  const started = Date.now();
  await assert.rejects(
    () => withTimeout(stalled, 20, 'took too long'),
    /took too long/,
  );
  assert.ok(Date.now() - started < 1000, 'the deadline fired promptly');
});

test('a boot step that answers keeps its value', async () => {
  const value = await withTimeout(Promise.resolve('session'), 50, 'took too long');
  assert.equal(value, 'session');
});

test('a boot step that fails keeps its own error', async () => {
  await assert.rejects(
    () => withTimeout(Promise.reject(new Error('network down')), 50, 'took too long'),
    /network down/,
  );
});

test('both signed-in boot steps are bounded and a failure offers a retry', () => {
  assert.match(accountShell, /withTimeout\(\s*\n?\s*supabase\.auth\.getSession\(\)/);
  assert.match(accountShell, /withTimeout\(\s*\n?\s*supabase\.from\('player_data'\)/);
  assert.match(accountShell, /if \(bootFailed\) return/);
  assert.match(accountShell, /onClick=\{\(\) => void retryBoot\(\)\}/);
  assert.match(accountShell, /Sign out of this device/);
});
