// Hover cards: underline names of spells, items, peoples, creatures... inside books and show a small card on hover/tap.
// Never edits the page's DOM (books save their own innerHTML): highlights use CSS.highlights, the card floats on top.
import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, getDocs, collection, query, where } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

import { nameRegex, matchesIn } from "./hovercards-core.js";
const text = (v) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
init();

function init() {
    const id = new URLSearchParams(location.search).get('id');
    const roots = [...document.querySelectorAll('[data-hovercards], #book-canvas')];
    if (!id || !roots.length) return;
    const app = getApps().length ? getApp() : initializeApp({
        apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
        storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e" });
    const db = getFirestore(app);
    const base = (...p) => collection(db, 'artifacts', id, 'public', 'data', ...p);
    const SOURCES = [['Spell', `scriptCodex_${id}`, 'script_codex.html'], ['Item', 'gearArtifacts', 'gear_artifacts.html'],
        ['People', `handbookLineages_${id}`, 'lineages.html'], ['Calling', `handbookVocations_${id}`, 'vocations.html'],
        ['Background', `handbookBackgrounds_${id}`, 'backgrounds.html'], ['Place', 'landmarks', 'landmarks.html']];
    const byName = new Map();
    let re = null;
    const title = (n) => n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : n; // stored in capitals: match how books write them
    const add = (name, e) => { name = title(text(name)); if (name.length >= 4 && !byName.has(name)) byName.set(name, e); };

    onAuthStateChanged(getAuth(app), async (u) => {
        if (!u) return;
        const jobs = SOURCES.map(async ([kind, col, page]) => {
            try { (await getDocs(base(col))).forEach(d => { const r = d.data(); if (r.isDeleted) return;
                add(r.name || r.title, { kind, page, meta: text([r.level != null && 'Level ' + r.level, r.school, r.type, r.rarity].filter(Boolean).join(' · ')), desc: text(r.desc || r.description || r.lore || '').slice(0, 240) }); }); }
            catch (e) { console.warn('hovercards', kind, e.code); }
        });
        jobs.push(getDocs(query(base('characters'), where('type', 'in', ['BEAST', 'NPC']))).then(s => s.forEach(d => {
            const r = d.data(); if (r.visibility === 'unpublished' || r.isDeleted) return;
            add(r.name, { kind: r.type === 'BEAST' ? 'Creature' : 'NPC', page: r.type === 'BEAST' ? 'beasts.html' : 'npcs.html', meta: text(r.summary || r.creatureType || r.race || ''), desc: r.type === 'BEAST' ? [r.cr != null && 'CR ' + r.cr, r.ac && 'AC ' + r.ac, r.hpMax && 'HP ' + r.hpMax].filter(Boolean).join(' · ') : text(r.desc || r.description || '').slice(0, 240) });
        })).catch(e => console.warn('hovercards chars', e.code)));
        await Promise.all(jobs);
        re = nameRegex([...byName.keys()]);
        roots.forEach(watch);
    });

    const textNodes = (root) => {
        const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement && !n.parentElement.closest('script,style,textarea,input,button,select,.hc-card') && n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
        const out = []; for (let n; (n = w.nextNode());) out.push(n); return out;
    };
    function paint(root) {
        if (!window.CSS?.highlights || typeof Highlight === 'undefined') return;
        const ranges = [];
        textNodes(root).forEach(n => matchesIn(re, n.data).forEach(([a, b]) => { const r = new Range(); r.setStart(n, a); r.setEnd(n, b); ranges.push(r); }));
        const old = CSS.highlights.get('hc'); // each root paints only its own ranges; merge them
        const keep = old ? [...old].filter(r => !root.contains(r.startContainer) && r.startContainer.isConnected) : [];
        CSS.highlights.set('hc', new Highlight(...keep, ...ranges));
    }
    function watch(root) {
        let t; const go = () => { clearTimeout(t); t = setTimeout(() => paint(root), 300); };
        new MutationObserver(go).observe(root, { childList: true, subtree: true, characterData: true }); go();
        const probe = (e) => {
            if (!re) return;
            const p = document.caretPositionFromPoint?.(e.clientX, e.clientY) || (() => { const r = document.caretRangeFromPoint?.(e.clientX, e.clientY); return r && { offsetNode: r.startContainer, offset: r.startOffset }; })();
            const n = p?.offsetNode; if (!n || n.nodeType !== 3 || !root.contains(n) || n.parentElement.closest('.hc-card,input,textarea,button')) return hide();
            const hit = matchesIn(re, n.data).find(([a, b]) => p.offset >= a && p.offset <= b);
            if (!hit) return hide();
            const r = new Range(); r.setStart(n, hit[0]); r.setEnd(n, hit[1]);
            const box = r.getBoundingClientRect();
            if (e.clientX < box.left - 2 || e.clientX > box.right + 2 || e.clientY < box.top - 2 || e.clientY > box.bottom + 2) return hide();
            show(byName.get(hit[2]), hit[2], box);
        };
        let raf = 0;
        root.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch' || raf) return; raf = requestAnimationFrame(() => { raf = 0; probe(e); }); });
        root.addEventListener('click', probe);
        root.addEventListener('pointerleave', () => hideSoon());
    }

    let card, timer;
    function ensure() {
        if (card) return card;
        card = document.createElement('div'); card.className = 'hc-card'; card.hidden = true;
        card.addEventListener('pointerenter', () => clearTimeout(timer)); card.addEventListener('pointerleave', hideSoon);
        document.body.appendChild(card); return card;
    }
    function show(e, name, box) {
        if (!e) return; clearTimeout(timer);
        const c = ensure(); c.textContent = '';
        const mk = (tag, cls, txt) => { const x = document.createElement(tag); x.className = cls; x.textContent = txt; c.appendChild(x); return x; };
        mk('b', 'hc-name', name); mk('em', 'hc-kind', [e.kind, e.meta].filter(Boolean).join(' · '));
        if (e.desc) mk('p', 'hc-desc', e.desc + (e.desc.length >= 240 ? '…' : ''));
        const a = mk('a', 'hc-open', 'Open entry →'); a.href = `${e.page}?id=${encodeURIComponent(id)}`;
        c.hidden = false;
        const w = c.offsetWidth, h = c.offsetHeight;
        c.style.left = Math.max(8, Math.min(innerWidth - w - 8, box.left)) + 'px';
        c.style.top = (box.bottom + h + 12 > innerHeight ? Math.max(8, box.top - h - 6) : box.bottom + 6) + 'px';
    }
    function hide() { if (card) card.hidden = true; }
    function hideSoon() { clearTimeout(timer); timer = setTimeout(hide, 250); }
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
}
