import assert from 'node:assert/strict';
import { rollSystem } from './dice-systems.js';
const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; }; // values in [0,1): die = floor(r*n)+1
// d10x: roll 10 then 4 -> 10+4+bonus
let r = rollSystem('d10x', { bonus: 5, rng: seq(0.95, 0.3) }); assert.equal(r.total, 10 + 4 + 5); assert.equal(r.tag, 'crit');
r = rollSystem('d10x', { bonus: 5, rng: seq(0.0, 0.3) }); assert.equal(r.total, 1 - 4 + 5); assert.equal(r.tag, 'fumble');
r = rollSystem('2d6', { bonus: 3, rng: seq(0.5, 0.99) }); assert.equal(r.total, 4 + 6 + 3);
r = rollSystem('duality', { bonus: 2, rng: seq(0.99, 0.5) }); assert.equal(r.total, 12 + 7 + 2); assert.match(r.text, /Hope/);
r = rollSystem('duality', { bonus: 0, rng: seq(0.5, 0.5) }); assert.equal(r.tag, 'crit');
r = rollSystem('d100', { bonus: 45, rng: seq(0.3) }); assert.match(r.text, /Success/); assert.match(r.text, /SL \+1/);
r = rollSystem('d100', { bonus: 45, rng: seq(0.65) }); assert.match(r.text, /Failure/);
r = rollSystem('d100', { bonus: 45, rng: seq(0.32) }); assert.equal(r.tag, 'crit'); // 33 is doubles and under 45
r = rollSystem('pool6', { bonus: 3, rng: seq(0.99, 0.99, 0.1) }); assert.equal(r.tag, 'crit'); assert.equal(r.total, 6);
r = rollSystem('pool6', { bonus: 0, rng: seq(0.99, 0.1) }); assert.equal(r.total, 1); assert.match(r.text, /Failure/);
r = rollSystem('pool6', { bonus: 2, rng: seq(0.7, 0.5) }); assert.match(r.text, /cost/);
r = rollSystem('3d6', { bonus: 2, rng: seq(0.0, 0.0, 0.5) }); assert.equal(r.total, 1 + 1 + 4 + 2); assert.match(r.text, /4 Stunt/);
r = rollSystem('genesys', { stat: 3, rank: 1, rng: seq(0.1) }); assert.match(r.text, /2 Ability \+ 1 Proficiency/);
r = rollSystem('sum6', { bonus: 3, rng: seq(0.99, 0.5, 0.0) }); assert.equal(r.total, 6 + 4 + 1);
assert.throws(() => rollSystem('nope'));
console.log('dice-systems ok');
