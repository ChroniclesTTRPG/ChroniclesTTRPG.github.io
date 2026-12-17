import assert from 'node:assert/strict';
import { select, planInject, toPackRecord, countOf, GROUPS, LIMIT } from './codex-pack-core.js';

const all = { scripts: [{ name: 'Fire' }], gearArtifacts: [{ name: 'Sulfur' }], vocations: [toPackRecord({ id: 'class_warrior', name: 'W' }), toPackRecord({ id: 'x1', name: 'Other' })],
    npcs: [{ name: 'Bob', linkedUsername: 'kim' }], worldloreConfig: { title: 'Lore' }, maps: [{ n: 1 }] };

// select keeps only ticked groups, empties the rest
const s = select(all, ['scripts', 'worldlore']);
assert.equal(s.scripts.length, 1); assert.equal(s.gearArtifacts.length, 0); assert.equal(s.npcs.length, 0);
assert.deepEqual(s.worldloreConfig, { title: 'Lore' }); assert.equal(s.howtoplayConfig, null);
assert.equal(countOf(select(all, ['gear']), GROUPS.find((g) => g.id === 'gear')), 1);

// injection: fixed ids stay, others get new ids, no _originalId leaks, NPC link cleared, config set, maps merged
const ops = planInject(select(all, GROUPS.map((g) => g.id)), 'C9');
const voc = ops.filter((o) => o.path.includes('handbookVocations_C9'));
assert.deepEqual(voc.map((o) => o.kind), ['set', 'add']);
assert.equal(voc[0].path.at(-1), 'class_warrior');
assert.ok(ops.every((o) => o.path.slice(0, 2).join('/') === 'artifacts/C9' && !('_originalId' in o.data)));
assert.equal(ops.find((o) => o.path.includes('characters')).data.linkedUsername, null);
assert.ok(ops.find((o) => o.path.join('/').endsWith('manualConfig/header_howtoplay')) === undefined); // null config writes nothing
assert.ok(ops.find((o) => o.path.join('/').endsWith('loreConfig/loreHeader_worldlore')));
assert.equal(ops.find((o) => o.kind === 'maps').data.maps.length, 1);
assert.equal(planInject({}, 'C9').length, 0);
assert.ok(LIMIT < 1048576);
console.log('codex-pack-core ok');
