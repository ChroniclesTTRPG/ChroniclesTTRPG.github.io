// Shared leveling rules (5e-style). Pure functions, no Firebase.
export const MAX_LEVEL = 20;
// Total XP needed to REACH level N is XP_THRESHOLDS[N-1]
export const XP_THRESHOLDS = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];
export const ASI_LEVELS = [4, 8, 12, 16, 19];
export const SUBCLASS_LEVEL = 3;
export const profBonusFor = (lvl) => { const l = parseInt(lvl) || 1; return l >= 17 ? 6 : l >= 13 ? 5 : l >= 9 ? 4 : l >= 5 ? 3 : 2; };
export const xpToReach = (lvl) => XP_THRESHOLDS[Math.min(MAX_LEVEL, Math.max(1, parseInt(lvl) || 1)) - 1];
export const levelForXp = (xp) => { let lv = 1; XP_THRESHOLDS.forEach((t, i) => { if ((parseInt(xp) || 0) >= t) lv = i + 1; }); return lv; };
export const xpProgress = (xp, lvl) => {
    const cur = parseInt(xp) || 0, l = parseInt(lvl) || 1;
    if (l >= MAX_LEVEL) return { cur, floor: xpToReach(l), next: null, pct: 100, ready: false };
    const floor = xpToReach(l), next = xpToReach(l + 1);
    return { cur, floor, next, pct: Math.max(0, Math.min(100, ((cur - floor) / (next - floor)) * 100)), ready: cur >= next };
};
