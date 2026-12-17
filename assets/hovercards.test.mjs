import assert from 'node:assert/strict';
import { nameRegex, matchesIn } from './hovercards-core.js';
const re = nameRegex(['Fire', 'Fire Giant', 'Fireball', 'Elf', 'Moonblade']);
assert.deepEqual(matchesIn(re, 'The Fire Giant cast Fireball; Moonblade, fire, Moonbladed.').map(m => m[2]), ['Fire Giant', 'Fireball', 'Moonblade']);
assert.equal(nameRegex(['Elf', 'Orc']), null); // under 4 letters: too noisy
assert.deepEqual(matchesIn(nameRegex(['A.B+C']), 'see A.B+C now').map(m => m[2]), ['A.B+C']); // regex chars are escaped
console.log('hovercards ok');
