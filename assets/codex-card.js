// One look for a Codex record (spell or physical move): the card, and the opened page.
// Used by the Records Codex and by the character sheet, so a transferred record looks the same in both places.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const md = (t) => (t ? esc(t).replace(/\*\*(.*?)\*\*/g, '<b>$1</b>').replace(/\*(.*?)\*/g, '<i>$1</i>').replace(/\n/g, '<br>') : '');

// A character's saved move ({type, lvl:'Level 2'|'Tricks (0)'}) as a Codex entry ({entryType, level}).
// Older transfers pasted the stat lines into the description; drop them since the fields are shown separately.
export function fromMove(m) {
    const desc = String(m.desc || '').replace(/^(\*\*(Action Cost|Cast Time|Range|Duration|Components):\*\*[^\n]*\n?)+\n*/, '');
    const scaling = m.scaling || '';
    return { ...m, entryType: m.type === 'features' ? 'features' : 'scripts', level: String(m.lvl || '').replace(/\D/g, '') || '0',
        desc: scaling ? desc.replace(`**At Higher Levels:**\n${scaling}`, '').trim() : desc.trim() };
}

const isMove = (e) => e.entryType === 'features';
export const kindText = (e) => {
    const lvl = isMove(e) ? `Level ${e.level || '1'}` : (e.level || '0') === '0' ? 'Trick' : `Level ${e.level}`;
    return `${esc(lvl)} · ${esc(e.school || (isMove(e) ? 'Combat maneuver' : 'Universal'))}${e.sType ? ` (${esc(e.sType)})` : ''}`;
};

// Component text with every listed material that exists in Gear & Artifacts turned into a link (data-mat). names: material names.
export function compParts(text, names = []) {
    const mats = names.map((n) => String(n || '').trim()).filter(Boolean).sort((a, b) => b.length - a.length);
    const find = (t) => mats.find((n) => new RegExp(`(^|[^\\w])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\w])`, 'i').test(t));
    // A name written in (brackets) is always a link; elsewhere only names found in Gear & Artifacts are.
    const plain = (piece, always = false) => {
        const t = piece.trim(), n = t && (find(t) || (always && t)), i = piece.indexOf(t);
        return n ? `${esc(piece.slice(0, i))}<a href="#" class="sc-mat" data-mat="${esc(n)}" title="Open in Gear & Artifacts">${esc(t)}</a>${esc(piece.slice(i + t.length))}` : esc(piece);
    };
    return String(text || '--').split(/(\([^)]*\))/).map((seg) => (/^\(.*\)$/.test(seg) ? `(${plain(seg.slice(1, -1), true)})` : seg.split(/([,;])/).map((p) => plain(p)).join(''))).join('');
}

// actions: raw HTML for small buttons in the card corner (the caller builds them; keep them to numeric/escaped ids).
export function cardHTML(e, { names = [], actions = '', attrs = '' } = {}) {
    const line = (k, v) => `<p class="sc-line"><b>${k}</b>${esc(v || '--')}</p>`;
    return `<article class="sc-card ${isMove(e) ? 'sc-move' : 'sc-spell'}" ${attrs} tabindex="0" role="button" aria-label="Open ${esc(e.name || 'entry')}">
        ${actions ? `<span class="sc-actions">${actions}</span>` : ''}
        <h3 class="sc-name">${esc(e.name || 'Unnamed Entry')}</h3>
        <p class="sc-kind">${kindText(e)}</p>
        ${line(isMove(e) ? 'Action cost' : 'Activation', e.activation)}${line('Range', e.range)}${line('Duration', e.duration)}
        ${isMove(e) ? '' : `<p class="sc-line"><b>Components</b>${compParts(e.comp, names)}</p>`}
        <div class="sc-desc">${md(e.desc)}</div>
        <footer class="sc-open">Open record &rarr;</footer>
    </article>`;
}

// The opened record, without a footer (each page adds its own buttons).
export function recordHTML(e, { names = [] } = {}) {
    const cell = (k, v) => `<div><b>${k}</b><span>${v}</span></div>`;
    return `<div class="sc-sheet-head"><h2 class="sc-sheet-title">${esc(e.name || 'Unnamed Entry')}</h2><p class="sc-sheet-meta">${kindText(e)}</p></div>
        <div class="sc-sheet-grid">${cell(isMove(e) ? 'Action cost' : 'Activation', esc(e.activation || '--'))}${cell('Range / area', esc(e.range || '--'))}${isMove(e) ? '' : cell('Components', compParts(e.comp, names))}${cell('Duration', esc(e.duration || '--'))}</div>
        <div class="sc-sheet-desc sc-first">${md(e.desc) || '<i>No description recorded.</i>'}</div>
        ${e.scaling ? `<div class="sc-sheet-higher"><h3>At Higher Levels</h3><div class="sc-sheet-desc">${md(e.scaling)}</div></div>` : ''}
        ${e.lists ? `<div class="sc-sheet-lists"><b>Authorized vocations / lists</b><span>${esc(e.lists)}</span></div>` : ''}`;
}
