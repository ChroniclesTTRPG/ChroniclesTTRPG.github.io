import assert from 'node:assert/strict';
import { evaluate, multiplier, crXp } from './encounter-core.js';
assert.equal(crXp('1/4'), 50); assert.equal(crXp(15), 13000); assert.equal(crXp('0.25'), 50); assert.equal(crXp('0.125'), 25); assert.equal(crXp('0.5'), 100);
assert.equal(multiplier(1, 4), 1); assert.equal(multiplier(2, 4), 1.5); assert.equal(multiplier(3, 2), 2.5); assert.equal(multiplier(8, 6), 2);
const party = [3, 3, 3, 3];
assert.equal(evaluate(party, []).label, 'Trivial');
assert.equal(evaluate(party, ['1/4', '1/4']).label, 'Trivial');   // 100 xp x1.5 = 150 < easy 300
assert.equal(evaluate(party, ['1', '1']).label, 'Medium');        // 400 x1.5 = 600 = medium 600
assert.equal(evaluate(party, ['3', '3', '3']).label, 'Deadly');   // 2100 x2 = 4200 >= deadly 1600
assert.equal(evaluate(party, ['1'], 2).label, 'Trivial');         // gentler/harder scale shifts the tiers
console.log('encounter-core ok');
