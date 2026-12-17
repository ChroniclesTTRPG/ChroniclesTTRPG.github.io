import assert from 'node:assert/strict';
import { SYSTEMS, getSystem, modOf, defaultScore, skillsFor, termsFor } from './systems.js';
const keys = ['dnd2014','dnd2024','pf2e','13thage','daggerheart','candela','blades','dragonage','swerpg','starfinder','masseffect','traveller','asoiaf','wfrp','cyberpunk','witcher','other'];
// every system the Nexus offers has a profile with guide + valid slot keys
for (const k of keys) {
  const s = SYSTEMS[k]; assert.ok(s, k); assert.ok(s.guide.core && s.guide.make.length && s.guide.sheet.length && s.guide.bring.length, k);
  assert.ok(s.abil.length <= 6 && s.abil.every((a) => ['str','dex','con','int','wis','cha'].includes(a[0])), k);
  assert.equal(new Set(s.abil.map((a) => a[0])).size, s.abil.length, k + ' duplicate slot');
  const ck = (s.card || []).map((c) => c.k); assert.equal(new Set(ck).size, ck.length, k + ' duplicate card key');
  const sk = skillsFor(s);
  if (sk) for (const x of sk) { assert.ok(x.n, k); if (x.s) assert.ok(s.abil.some((a) => a[0] === x.s) || ck.includes(x.s.slice(4)), `${k}: ${x.n} -> ${x.s}`); }
  if (s.skills && s.skills.length && s.abil.length) assert.ok(sk.every((x) => x.s), `${k}: skill without stat`);
  for (const t of termsFor(s)) assert.ok(t.f && t.t);
}
assert.equal(getSystem('nope'), SYSTEMS.dnd2014);
assert.equal(modOf(SYSTEMS.dnd2014, 15), 2); assert.equal(modOf(SYSTEMS.dnd2014, NaN), 0);
assert.equal(modOf(SYSTEMS.traveller, 8), 0); assert.equal(modOf(SYSTEMS.traveller, 12), 2); assert.equal(modOf(SYSTEMS.traveller, 0), -3);
assert.equal(modOf(SYSTEMS.cyberpunk, 6), 6); assert.equal(defaultScore(SYSTEMS.daggerheart), 0);
assert.equal(skillsFor(SYSTEMS.dnd2014), null);
console.log('systems ok');
