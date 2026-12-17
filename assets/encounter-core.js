// Encounter difficulty for d20 (5e-style) play: XP per challenge rating, a crowd multiplier, and per-level party budgets.
export const CR_XP = { '0': 10, '1/8': 25, '1/4': 50, '1/2': 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 7: 2900, 8: 3900, 9: 5000, 10: 5900, 11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000, 16: 15000, 17: 18000, 18: 20000, 19: 22000, 20: 25000, 21: 33000, 22: 41000, 23: 50000, 24: 62000, 25: 75000, 26: 90000, 27: 105000, 28: 120000, 29: 135000, 30: 155000 };
// [easy, medium, hard, deadly] XP per character at levels 1..20
export const BUDGET = [[25, 50, 75, 100], [50, 100, 150, 200], [75, 150, 225, 400], [125, 250, 375, 500], [250, 500, 750, 1100], [300, 600, 900, 1400], [350, 750, 1100, 1700], [450, 900, 1400, 2100], [550, 1100, 1600, 2400], [600, 1200, 1900, 2800],
    [800, 1600, 2400, 3600], [1000, 2000, 3000, 4500], [1100, 2200, 3400, 5100], [1250, 2500, 3800, 5700], [1400, 2800, 4300, 6400], [1600, 3200, 4800, 7200], [2000, 3900, 5900, 8800], [2100, 4200, 6300, 9500], [2400, 4900, 7300, 10900], [2800, 5700, 8500, 12700]];
export const LEVELS = ['Trivial', 'Easy', 'Medium', 'Hard', 'Deadly'];
const STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];

const FRAC = { '0.125': '1/8', '0.25': '1/4', '0.5': '1/2' }; // the Bestiary stores fractions as decimals
export const crXp = (cr) => { const k = String(cr).trim(); return CR_XP[FRAC[k] || k] ?? 0; };
// Bigger crowds hit harder; a small party feels it more, a large one less.
export function multiplier(monsters, partySize) {
    let i = monsters <= 1 ? 1 : monsters === 2 ? 2 : monsters <= 6 ? 3 : monsters <= 10 ? 4 : monsters <= 14 ? 5 : 6;
    if (partySize < 3) i++; else if (partySize >= 6) i--;
    return STEPS[Math.min(STEPS.length - 1, Math.max(0, i))];
}
// party: [level,...]; monsters: [cr,...]; scale: DM tuning (1 = standard, 0.8 = a gentler table)
export function evaluate(party, monsters, scale = 1) {
    const xp = monsters.reduce((t, cr) => t + crXp(cr), 0), adjusted = Math.round(xp * multiplier(monsters.length, party.length));
    const th = [0, 1, 2, 3].map(k => Math.round(party.reduce((t, l) => t + BUDGET[Math.min(20, Math.max(1, l)) - 1][k], 0) * scale));
    const tier = !monsters.length ? 0 : adjusted >= th[3] ? 4 : adjusted >= th[2] ? 3 : adjusted >= th[1] ? 2 : adjusted >= th[0] ? 1 : 0;
    return { xp, adjusted, thresholds: th, tier, label: LEVELS[tier], award: party.length ? Math.round(xp / party.length) : 0 };
}
