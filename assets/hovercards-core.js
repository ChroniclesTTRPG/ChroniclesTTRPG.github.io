const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// One case-sensitive, whole-word regex for all names (longest first so "Fire Giant" beats "Fire").
export function nameRegex(names) {
    const list = [...new Set(names.filter(n => n.length >= 4))].sort((a, b) => b.length - a.length).map(esc);
    return list.length ? new RegExp(`(?<![\\w'’])(?:${list.join('|')})(?![\\w'’])`, 'g') : null;
}
export function matchesIn(re, s) { const out = []; if (!re) return out; re.lastIndex = 0; let m; while ((m = re.exec(s))) out.push([m.index, m.index + m[0].length, m[0]]); return out; }
