import test from 'node:test';
import assert from 'node:assert/strict';
import { clearTeam, TEAM_KEY, OLD_TEAM_KEY } from '../js/settings.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('以前の版で保存したチームの色は消す（色は次回に引き継がない）。保存できない端末でも例外にしない', () => {
  const s = mem();
  s.setItem(TEAM_KEY, '{"picks":[],"rule":"same"}');
  s.setItem(OLD_TEAM_KEY, '[]');
  clearTeam(s);
  assert.equal(s.getItem(TEAM_KEY), null);
  assert.equal(s.getItem(OLD_TEAM_KEY), null);
  clearTeam(null);
  clearTeam({ removeItem: () => { throw new Error('SecurityError'); } });
});
