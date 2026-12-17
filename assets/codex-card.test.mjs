import assert from 'node:assert/strict';
import { fromMove, compParts, cardHTML, recordHTML, md } from './codex-card.js';

// legacy transfer: stat lines pasted into desc are removed, fields stay
const old = { name: 'Ember', type: 'scriptcasting', lvl: 'Level 2', desc: '**Cast Time:** 1 Action\n**Range:** 60 ft\n**Duration:** Instant\n**Components:** V, S\n\n**At Higher Levels:**\n+1d6\n\nA bolt of fire.', scaling: '+1d6', activation: '1 Action' };
const e = fromMove(old);
assert.equal(e.desc, 'A bolt of fire.'); assert.equal(e.level, '2'); assert.equal(e.entryType, 'scripts');
assert.equal(fromMove({ type: 'features', lvl: 'Tricks (0)', desc: 'x' }).level, '0');
assert.equal(fromMove({ type: 'features', lvl: 'Level 3', desc: 'plain' }).entryType, 'features');

// materials: linked only when they exist, inside or outside brackets, never injecting markup
const h = compParts('V, S, M (a pinch of Sulfur), Silver Wire, <b>x</b>', ['Sulfur', 'Silver Wire']);
assert.equal((h.match(/data-mat="Sulfur"/g) || []).length, 1); assert.ok(h.includes('data-mat="Silver Wire"'));
assert.ok(!h.includes('<b>x') && h.includes('&lt;b&gt;'));
assert.ok(!compParts('V, S', ['Sulfur']).includes('data-mat'));

// card + record escape names and render both kinds
assert.ok(!cardHTML({ name: '<img onerror=1>' }).includes('<img'));
assert.ok(cardHTML({ name: 'Bash', entryType: 'features', level: '1' }).includes('sc-move'));
assert.ok(!recordHTML({ name: 'Bash', entryType: 'features', level: '1' }).includes('Components'));
assert.ok(recordHTML({ name: 'A', scaling: 'more' }).includes('At Higher Levels'));
assert.equal(md('**a**\nb'), '<b>a</b><br>b');
console.log('codex-card ok');
