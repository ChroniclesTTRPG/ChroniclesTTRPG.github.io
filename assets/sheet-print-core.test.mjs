import assert from 'node:assert/strict';
import { sheetHtml } from './sheet-print-core.js';
const base = { name: 'Ayla <b>', abilities: [], saves: [], skills: [], attacks: [], coins: [], spells: [{ name: 'Mockery', level: 'Cantrip', desc: 'x\ny' }, { name: 'Bolt', level: '1' }], features: [] };
const h = sheetHtml({ ...base, portrait: 'https://x.test/a.png' });
assert.ok(h.includes('Ayla &lt;b&gt;') && !h.includes('Ayla <b>')); // text is escaped
assert.ok(h.includes('src="https://x.test/a.png"') && h.includes('Cantrip') && h.includes('Level 1') && !h.includes('Level Cantrip'));
assert.ok(!sheetHtml({ ...base, portrait: 'javascript:alert(1)' }).includes('<img')); // only https or data images
assert.equal((h.match(/class="ps-page"/g) || []).length, 3); // sheet, details, spells
assert.equal((sheetHtml({ ...base, spells: [] }).match(/class="ps-page"/g) || []).length, 2); // no spells, no spell page
console.log('sheet-print ok');
