// Rolls for non-d20 game systems. Pure: pass `rng` (returns 0..1) to make it testable.
// rollSystem(kind, { bonus, stat, rank }) -> { total, text, tag } where tag is 'crit' | 'fumble' | null.
const die = (rng, n) => Math.floor(rng() * n) + 1;
const sgn = (n) => (n >= 0 ? '+' : '') + n;
const SYM = (s) => ({ S: 0, F: 0, A: 0, T: 0, Tri: 0, Des: 0, ...s });
const ABILITY = [{}, { S: 1 }, { S: 1 }, { S: 2 }, { A: 1 }, { A: 1 }, { S: 1, A: 1 }, { A: 2 }];
const PROF = [{}, { S: 1 }, { S: 1 }, { S: 2 }, { S: 2 }, { A: 1 }, { S: 1, A: 1 }, { S: 1, A: 1 }, { S: 1, A: 1 }, { A: 2 }, { A: 2 }, { S: 1, Tri: 1 }];

export function rollSystem(kind, { bonus = 0, stat = 0, rank = 0, rng = Math.random } = {}) {
    if (kind === 'd10x') { // Cyberpunk RED / Witcher: d10, 10 explodes up, 1 explodes down
        const r = die(rng, 10); let extra = 0, note = '';
        if (r === 10) { extra = die(rng, 10); note = ` +${extra} (crit)`; } else if (r === 1) { extra = -die(rng, 10); note = ` ${extra} (fumble)`; }
        return { total: r + extra + bonus, text: `d10 (${r})${note} ${sgn(bonus)}`, tag: r === 10 ? 'crit' : r === 1 ? 'fumble' : null };
    }
    if (kind === '2d6') { // Traveller: 2d6 + DM + skill, target 8+
        const a = die(rng, 6), b = die(rng, 6), total = a + b + bonus;
        return { total, text: `2d6 (${a}+${b}) ${sgn(bonus)} · Effect ${total - 8 >= 0 ? '+' : ''}${total - 8} vs 8`, tag: null };
    }
    if (kind === 'duality') { // Daggerheart: Hope d12 + Fear d12
        const h = die(rng, 12), f = die(rng, 12), total = h + f + bonus;
        const who = h === f ? 'CRITICAL success' : h > f ? 'with Hope' : 'with Fear';
        return { total, text: `Hope ${h} + Fear ${f} ${sgn(bonus)} · ${who}`, tag: h === f ? 'crit' : null };
    }
    if (kind === 'd100') { // WFRP: roll under target; SL = difference of tens digits
        const r = die(rng, 100), t = Math.max(0, bonus), sl = Math.floor(t / 10) - Math.floor(r / 10), dbl = r % 11 === 0;
        const pass = r <= t && r <= 95 || r <= 5;
        return { total: r, text: `d100 (${r}) vs ${t} · ${pass ? 'Success' : 'Failure'} · SL ${sl >= 0 ? '+' : ''}${sl}${dbl ? (pass ? ' · critical' : ' · fumble') : ''}`, tag: dbl ? (pass ? 'crit' : 'fumble') : null };
    }
    if (kind === 'pool6') { // Blades / Candela: pool of d6, highest die counts
        const n = Math.max(0, bonus), zero = n === 0, dice = Array.from({ length: zero ? 2 : n }, () => die(rng, 6));
        const best = zero ? Math.min(...dice) : Math.max(...dice), sixes = dice.filter((d) => d === 6).length;
        const out = best === 6 ? (sixes > 1 && !zero ? 'CRITICAL success' : 'Full success') : best >= 4 ? 'Success with a cost' : 'Failure';
        return { total: best, text: `${dice.length}d6 [${dice.join(', ')}]${zero ? ' (take lowest)' : ''} · ${out}`, tag: sixes > 1 && !zero ? 'crit' : null };
    }
    if (kind === '3d6') { // Dragon Age: 3d6, third die is the Dragon Die; doubles = stunt points
        const d = [die(rng, 6), die(rng, 6), die(rng, 6)], stunt = new Set(d).size < 3;
        return { total: d[0] + d[1] + d[2] + bonus, text: `3d6 [${d[0]}, ${d[1]}, dragon ${d[2]}] ${sgn(bonus)}${stunt ? ` · ${d[2]} Stunt Points` : ''}`, tag: null };
    }
    if (kind === 'genesys') { // Star Wars: Ability d8 + Proficiency d12 from characteristic and skill rank
        const prof = Math.min(stat, rank), ab = Math.max(stat, rank) - prof, tally = SYM({});
        for (let i = 0; i < ab; i++) { const f = SYM(ABILITY[die(rng, 8) - 1]); for (const k in tally) tally[k] += f[k]; }
        for (let i = 0; i < prof; i++) { const f = SYM(PROF[die(rng, 12) - 1]); for (const k in tally) tally[k] += f[k]; }
        const s = tally.S + tally.Tri;
        return { total: s, text: `${ab} Ability + ${prof} Proficiency · ${s} Success, ${tally.A} Advantage${tally.Tri ? `, ${tally.Tri} Triumph` : ''} (subtract the difficulty dice yourself)`, tag: tally.Tri ? 'crit' : null };
    }
    if (kind === 'sum6') { // A Song of Ice and Fire: sum of d6 equal to rank
        const n = Math.max(1, bonus), d = Array.from({ length: n }, () => die(rng, 6));
        return { total: d.reduce((a, b) => a + b, 0), text: `${n}d6 [${d.join(', ')}]`, tag: null };
    }
    throw new Error(`Unknown roll kind: ${kind}`);
}
