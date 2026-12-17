// class.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, setDoc, deleteDoc, writeBatch, onSnapshot, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// ---------- Helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stripHtml = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const parseJSON = (str, fallback) => { try { return JSON.parse(str); } catch (e) { return fallback; } };

// Allow-list sanitizer for rich-text fields (intro, lore text, guide intro) that are
// written by the DM but rendered for every player. Prevents stored XSS.
const ALLOWED_TAGS = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'SPAN', 'DIV', 'A', 'HR']);
const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META']);
const sanitizeHtml = (html) => {
    const parsed = new DOMParser().parseFromString(String(html ?? ''), 'text/html');
    const walk = (node) => {
        [...node.childNodes].forEach(child => {
            if (child.nodeType === 3) return;
            if (child.nodeType !== 1) { child.remove(); return; }
            if (DROP_TAGS.has(child.tagName)) { child.remove(); return; }
            walk(child);
            if (!ALLOWED_TAGS.has(child.tagName)) { child.replaceWith(...child.childNodes); return; }
            [...child.attributes].forEach(a => {
                const keepHref = child.tagName === 'A' && a.name.toLowerCase() === 'href' && /^(https?:|mailto:)/i.test(a.value.trim());
                if (!keepHref) child.removeAttribute(a.name);
            });
            if (child.tagName === 'A') { child.setAttribute('target', '_blank'); child.setAttribute('rel', 'noopener noreferrer'); }
        });
    };
    walk(parsed.body);
    return parsed.body.innerHTML;
};

// Global Handlers
window.showToast = (m) => {
    const t = document.getElementById('toast');
    if (t) {
        t.textContent = m;
        t.style.opacity = 1;
        clearTimeout(window._toastTimer);
        window._toastTimer = setTimeout(() => t.style.opacity = 0, 4000);
    }
};

window.routeTo = (page) => {
    const params = new URLSearchParams(window.location.search);
    const currentId = params.get('id') || params.get('campaignId');
    try {
        if (currentId && currentId !== "demo_campaign") {
            const separator = page.includes('?') ? '&' : '?';
            window.location.href = `${page}${separator}id=${encodeURIComponent(currentId)}`;
        } else {
            window.location.href = page;
        }
    } catch (e) {
        window.showToast("Redirects disabled in preview.");
    }
};

// Firebase Setup
const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// State vars
const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
if (!appId && (window.location.hostname === 'localhost' || window.location.href.startsWith('blob:'))) appId = "demo_campaign";
const DB_COLLECTION = `handbookVocations_${appId}`;

let vocations = [
    {
        id: 'demo_vocation_1',
        name: 'Fighter',
        source: 'Core Rules',
        tagline: 'A master of martial combat, skilled with a variety of weapons and armor.',
        primaryAbility: 'Strength or Dexterity',
        hitDie: 'd10',
        saves: 'Strength & Constitution',
        skills: 'Acrobatics, Animal Handling, Athletics, History, Insight, Intimidation, Perception, Survival',
        weapons: 'Simple weapons, martial weapons',
        armor: 'All armor, shields',
        tools: 'One type of artisan\'s tools or musical instrument',
        equipment: 'Chain mail or leather armor, longbow and 20 arrows, a martial weapon and shield',
        intro: '<p>Fighters share a mastery of weapon and shield combat that few can match, and they get to partake in battles that would overwhelm lesser warriors.</p>',
        artUrl: '',
        detailArtUrl: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&q=80&w=800',
        subclasses: JSON.stringify([
            {
                name: 'Champion',
                desc: 'The Champion focuses on the development of raw physical power honed to deadly perfection.',
                imgUrl: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&q=80&w=600',
                features: [
                    { level: '3', title: 'Improved Critical', desc: 'Your weapon attacks score a critical hit on a roll of 19 or 20.' },
                    { level: '7', title: 'Remarkable Athlete', desc: 'You can add half your proficiency bonus to any Strength, Dexterity, or Constitution check you make.' }
                ]
            },
            {
                name: 'Battle Master',
                desc: 'Battle Master trains in martial techniques, giving them tactical maneuvers in combat.',
                imgUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&q=80&w=600',
                features: [
                    { level: '3', title: 'Combat Superiority', desc: 'You learn maneuvers that are fueled by special dice called superiority dice.' }
                ]
            }
        ]),
        subclassDecisionGuide: JSON.stringify([
            { want: 'Raw critical hits & passive buffs', pick: 'Champion', color: '#7a1b1b' },
            { want: 'Tactical maneuvers & versatility', pick: 'Battle Master', color: '#c5a059' }
        ]),
        subclassComparisonTable: JSON.stringify({
            headers: ['TRAIT', 'Champion', 'Battle Master'],
            rows: [
                ['Level 3 Bonus', 'Expanded Crit', 'Superiority Dice'],
                ['Playstyle', 'Direct Striker', 'Tactical Controller']
            ]
        }),
        loreBlocks: JSON.stringify([
            { title: 'The Call of Battle', text: 'Whether as a mercenary, soldier, or knight, fighters are defined by their unyielding discipline.' }
        ])
    }
];

let currentUser = null;
let activeRole = 'player';
let currentView = 'grid'; // grid | details | subclasses
window.activeVocId = 'demo_vocation_1';
window.isPurgeMode = false;
let isUserTyping = false;
let campaignName = "Chronicles";
let campaignSettings = { terms: {} };
let unsubscribers = [];
let viewToken = 0;

const libraryPages = [
    { id: 'handbook', title: 'Introduction' }, 
    { id: 'library', title: 'Library' }, 
    { id: 'lineages', title: 'Lineages' },
    { id: 'backgrounds', title: 'Backgrounds' }, 
    { id: 'vocations', title: 'Vocations' }, 
    { id: 'landmarks', title: 'Landmarks' },
    { id: 'script_codex', title: 'Script Codex' }, 
    { id: 'gear_artifacts', title: 'Gear & Artifacts' }, 
];

function renderSidebar() {
    const nav = document.getElementById('library-nav');
    if (nav) {
        nav.innerHTML = libraryPages.map(page =>
            // This strips out the hardcoded inline tailwind classes and relies purely on class.css
            `<a href="javascript:void(0)" onclick="window.routeTo('${page.id}.html')" class="sidebar-link ${page.id === 'vocations' ? 'active-page' : ''}">${page.title}</a>`
        ).join('');
    }
}

function rerenderCurrent() {
    if (currentView === 'grid') window.renderGrid();
    else if (currentView === 'details') window.renderDetails();
    else window.renderSubclasses();
}

window.setRole = (role) => {
    activeRole = role;
    window.updateRoleUI();
    window.showToast(`Switched to ${role.toUpperCase()} mode`);
};

window.togglePurgeMode = () => {
    window.isPurgeMode = !window.isPurgeMode;
    window.renderGrid();
};

window.zoomMedia = (url) => {
    if (!url) return;
    const modal = document.getElementById('media-modal');
    if (modal) {
        const img = document.getElementById('modal-img');
        if (img) img.src = url;
        modal.classList.remove('hidden');
    }
};

window.switchDetailTab = (tab) => {
    const descSec = document.getElementById('tab-content-description');
    const traitsSec = document.getElementById('tab-content-traits');
    const btnDesc = document.getElementById('tab-btn-description');
    const btnTraits = document.getElementById('tab-btn-traits');

    if (descSec && traitsSec && btnDesc && btnTraits) {
        if (tab === 'description') {
            descSec.classList.add('active');
            traitsSec.classList.remove('active');
            btnDesc.classList.add('active');
            btnTraits.classList.remove('active');
        } else {
            traitsSec.classList.add('active');
            descSec.classList.remove('active');
            btnTraits.classList.add('active');
            btnDesc.classList.remove('active');
        }
    }
};

window.scrollToSection = (tab, targetId) => {
    // If clicking from the Subclasses view, switch back to Details view first
    if (currentView !== 'details') {
        window.setView('details', window.activeVocId);
        // Wait for the setView animation (150ms) before switching tabs and scrolling
        setTimeout(() => {
            window.switchDetailTab(tab);
            setTimeout(() => {
                const el = document.getElementById(targetId);
                if (el) el.scrollIntoView({ behavior: 'smooth' });
            }, 100);
        }, 200); 
    } else {
        window.switchDetailTab(tab);
        setTimeout(() => {
            const el = document.getElementById(targetId);
            if (el) el.scrollIntoView({ behavior: 'smooth' });
        }, 100);
    }
};

// Focus Management
document.addEventListener('focusin', (e) => {
    if (e.target?.classList?.contains('dm-editable')) isUserTyping = true;
});
document.addEventListener('focusout', (e) => {
    if (!e.target?.classList?.contains('dm-editable')) return;
    // Defer so we can see where focus is going. Re-rendering immediately would destroy
    // the next editable field the user just clicked into.
    setTimeout(() => {
        if (document.activeElement?.classList?.contains('dm-editable')) return;
        isUserTyping = false;
        if (currentView === 'details') window.renderDetails();
        if (currentView === 'subclasses') window.renderSubclasses();
    }, 0);
});

// View Navigation Logic
const showEl = (el) => { el.classList.remove('view-hidden'); el.classList.add('view-active'); };
const hideEl = (el) => { el.classList.remove('view-active'); el.classList.add('view-hidden'); };

window.setView = (v, id = null) => {
    const gridView = document.getElementById('view-grid');
    const detailsView = document.getElementById('view-details');
    const subclassesView = document.getElementById('view-subclasses');
    const libNav = document.getElementById('library-nav-wrapper');
    const tocNav = document.getElementById('vocation-toc-wrapper');
    const topControls = document.getElementById('header-controls');

    [gridView, detailsView, subclassesView].forEach(el => { if (el) hideEl(el); });

    currentView = v;
    if (id) window.activeVocId = id;
    const myToken = ++viewToken;

    setTimeout(() => {
        if (myToken !== viewToken) return; // a newer navigation superseded this one
        if (v === 'grid' && gridView) {
            libNav?.classList.remove('hidden');
            tocNav?.classList.add('hidden');
            topControls?.classList.remove('hidden');
            window.renderGrid();
            window.scrollTo({ top: 0, behavior: 'smooth' });
            showEl(gridView);
        } else if (v === 'details' && detailsView) {
            libNav?.classList.add('hidden');
            tocNav?.classList.remove('hidden');
            topControls?.classList.add('hidden');
            window.switchDetailTab('description');
            window.renderDetails();
            window.scrollTo({ top: 0, behavior: 'smooth' });
            showEl(detailsView);
        } else if (v === 'subclasses' && subclassesView) {
            libNav?.classList.add('hidden');
            tocNav?.classList.remove('hidden'); // <-- Change this to remove('hidden')
            topControls?.classList.add('hidden');
            window.renderSubclasses();
            window.scrollTo({ top: 0, behavior: 'smooth' });
            showEl(subclassesView);
        }
    }, 150);
};

window.updateRoleUI = () => {
    const isDM = activeRole === 'dm';
    document.body.classList.toggle('dm-active-edit', isDM);
    document.getElementById('dm-top-controls')?.classList.toggle('hidden', !isDM);
    if (!isUserTyping) rerenderCurrent();
};

// ---------- Database Writes ----------
const docRef = (id) => doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id);

const applyLocal = (id, payload) => {
    const v = vocations.find(x => x.id === id);
    if (v) Object.assign(v, payload);
};

const persist = async (id, payload) => {
    if (!currentUser || activeRole !== 'dm') return;
    try {
        await updateDoc(docRef(id), payload);
    } catch (e) {
        console.error("Update failed:", e);
        window.showToast("Local Sync Active (Preview)");
    }
};

const performUpdate = async (id, payload) => {
    applyLocal(id, payload);
    await persist(id, payload);
};

const pendingWrites = {};
const debouncedUpdate = (id, payload) => {
    applyLocal(id, payload);
    const entry = pendingWrites[id] || (pendingWrites[id] = { payload: {}, timer: null });
    Object.assign(entry.payload, payload);
    clearTimeout(entry.timer);
    entry.timer = setTimeout(() => {
        const toWrite = entry.payload;
        delete pendingWrites[id];
        persist(id, toWrite);
    }, 800);
};

// Flush any debounced edits if the user leaves/hides the page before the timer fires
const flushPendingWrites = () => {
    Object.keys(pendingWrites).forEach(id => {
        const entry = pendingWrites[id];
        clearTimeout(entry.timer);
        delete pendingWrites[id];
        persist(id, entry.payload);
    });
};
window.addEventListener('pagehide', flushPendingWrites);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPendingWrites(); });

window.dbUp = (id, field, val) => debouncedUpdate(id, { [field]: val });

window.toggleFlag = (id, field) => {
    const v = vocations.find(x => x.id === id);
    if (!v) return;
    performUpdate(id, { [field]: !(v[field] === true) });
    rerenderCurrent();
};

window.updateCollectionField = (idx, collField, field, val) => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const items = parseJSON(v[collField], []);
    if (items[idx]) {
        items[idx][field] = val;
        debouncedUpdate(v.id, { [collField]: JSON.stringify(items) });
    }
};

window.removeCollectionItem = (idx, collField) => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const items = parseJSON(v[collField], []);
    items.splice(idx, 1);
    const payload = { [collField]: JSON.stringify(items) };

    if (collField === 'subclasses') {
        const comp = parseJSON(v.subclassComparisonTable, { headers: ['TRAIT'], rows: [] });
        (comp.rows || []).forEach(r => { if (r.length > idx + 1) r.splice(idx + 1, 1); });
        payload.subclassComparisonTable = JSON.stringify(comp);
    }

    performUpdate(v.id, payload);
    if (currentView === 'details') window.renderDetails();
    else window.renderSubclasses();
};

window.addLoreBlock = () => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const items = parseJSON(v.loreBlocks, []);
    items.push({ title: 'New Lore Section', text: 'Add text here...' });
    performUpdate(v.id, { loreBlocks: JSON.stringify(items) });
    window.renderDetails();
};

window.addDeepItem = (subIdx, field) => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const subs = parseJSON(v.subclasses, []);
    if (subs[subIdx]) {
        if (!subs[subIdx][field]) subs[subIdx][field] = [];
        subs[subIdx][field].push({ level: '5', title: 'New Feature', desc: 'Feature details...' });
        performUpdate(v.id, { subclasses: JSON.stringify(subs) });
        window.renderSubclasses();
    }
};

window.removeDeepItem = (subIdx, field, fIdx) => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const subs = parseJSON(v.subclasses, []);
    if (subs[subIdx]?.[field]) {
        subs[subIdx][field].splice(fIdx, 1);
        performUpdate(v.id, { subclasses: JSON.stringify(subs) });
        window.renderSubclasses();
    }
};

window.updateSubclassDeepData = (subIdx, field, fIdx, subField, val) => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const subs = parseJSON(v.subclasses, []);
    if (subs[subIdx]?.[field]?.[fIdx]) {
        subs[subIdx][field][fIdx][subField] = val;
        debouncedUpdate(v.id, { subclasses: JSON.stringify(subs) });
    }
};

window.updateCompareRow = (rIdx, cIdx, val) => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const compData = parseJSON(v.subclassComparisonTable, { headers: ['TRAIT'], rows: [] });
    if (!compData.rows || !compData.rows[rIdx]) return;
    while (compData.rows[rIdx].length <= cIdx) compData.rows[rIdx].push('--');
    compData.rows[rIdx][cIdx] = val;
    debouncedUpdate(v.id, { subclassComparisonTable: JSON.stringify(compData) });
};

window.addCompareRow = () => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const compData = parseJSON(v.subclassComparisonTable, { headers: ['TRAIT'], rows: [] });
    if (!compData.rows) compData.rows = [];
    const newRow = ['New Trait'];
    const subsCount = parseJSON(v.subclasses, []).length;
    for (let i = 0; i < subsCount; i++) newRow.push('--');
    compData.rows.push(newRow);
    performUpdate(v.id, { subclassComparisonTable: JSON.stringify(compData) });
    window.renderSubclasses();
};

window.addDecisionRow = () => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const items = parseJSON(v.subclassDecisionGuide, []);
    items.push({ want: 'New playstyle...', pick: 'PATH', color: '#7a1b1b' });
    performUpdate(v.id, { subclassDecisionGuide: JSON.stringify(items) });
    window.renderSubclasses();
};

window.addSubclassBlock = () => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const subs = parseJSON(v.subclasses, []);
    subs.push({ name: 'New Path', desc: 'Description...', features: [] });
    performUpdate(v.id, { subclasses: JSON.stringify(subs) });
    window.renderSubclasses();
};

window.removeCompareRow = (rIdx) => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const compData = parseJSON(v.subclassComparisonTable, { headers: ['TRAIT'], rows: [] });
    if (compData.rows && compData.rows[rIdx]) {
        compData.rows.splice(rIdx, 1);
        performUpdate(v.id, { subclassComparisonTable: JSON.stringify(compData) });
        if (currentView === 'subclasses') window.renderSubclasses();
    }
};

window.addNewVocation = async () => {
    const now = Date.now();
    const newId = 'voc_' + now;
    const newVoc = {
        id: newId,
        name: 'New Vocation',
        source: 'Homebrew',
        tagline: 'Define your new class concept...',
        primaryAbility: 'Any',
        hitDie: 'd8',
        saves: 'Constitution',
        skills: 'Athletics',
        weapons: 'Simple',
        armor: 'Light',
        tools: 'None',
        equipment: 'Standard gear',
        intro: '<p>Describe your vocation here.</p>',
        artUrl: '',
        detailArtUrl: '',
        subclasses: JSON.stringify([]),
        subclassDecisionGuide: JSON.stringify([]),
        subclassComparisonTable: JSON.stringify({ headers: ['TRAIT'], rows: [] }),
        loreBlocks: JSON.stringify([]),
        createdAt: now,
        order: now
    };
    vocations.push(newVoc);
    window.renderGrid();
    window.showToast("New Vocation initiated.");

    if (currentUser && activeRole === 'dm') {
        try {
            const { id, ...data } = newVoc;
            await setDoc(docRef(id), data);
        } catch (e) {
            console.error("Create failed:", e);
            window.showToast("Local Sync Active (Preview)");
        }
    }
};

window.triggerDel = async (id) => {
    vocations = vocations.filter(x => x.id !== id);
    window.renderGrid();
    window.showToast("Vocation purged.");

    if (currentUser && activeRole === 'dm') {
        try { await deleteDoc(docRef(id)); }
        catch (e) { console.error("Delete failed:", e); window.showToast("Local Sync Active (Preview)"); }
    }
};

window.moveRecord = async (id, dir) => {
    const idx = vocations.findIndex(x => x.id === id);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= vocations.length) return;
    [vocations[idx], vocations[target]] = [vocations[target], vocations[idx]];
    vocations.forEach((voc, i) => { voc.order = i; });
    window.renderGrid();

    if (currentUser && activeRole === 'dm') {
        try {
            const batch = writeBatch(db);
            vocations.forEach(voc => batch.update(docRef(voc.id), { order: voc.order }));
            await batch.commit();
        } catch (e) {
            console.error("Reorder failed:", e);
            window.showToast("Local Sync Active (Preview)");
        }
    }
};

// --- GRID RENDER ---
window.renderGrid = () => {
    const isDM = activeRole === 'dm';
    window.__sb = { kind: 'vocation', records: vocations };
    const grid = document.getElementById('vocation-grid');
    if (!grid) return;

    if (vocations.length === 0) {
        grid.innerHTML = `<div class="col-span-full py-16 text-center text-ink italic opacity-60">No vocation stacks initiated.</div>`;
        return;
    }

    grid.innerHTML = vocations.map((v) => `
        <div class="sb-vocation-card bg-[rgba(255,255,255,0.6)] border border-[#c5a059]/50 rounded overflow-hidden flex flex-col group relative transition-transform hover:-translate-y-1 hover:shadow-[0_10px_20px_rgba(0,0,0,0.2)] cursor-pointer min-h-[320px] ${window.isPurgeMode ? 'border-blood' : ''}" onclick="!window.isPurgeMode && window.sbOpen('${esc(v.id)}')">
            <div class="h-48 bg-[#e8cd87] border-b border-[#c5a059]/50 relative overflow-hidden" data-url="${esc(v.artUrl)}" onclick="event.stopPropagation(); window.zoomMedia(this.dataset.url)">
                ${v.artUrl ? (v.artUrl.includes('.mp4') ? `<video src="${esc(v.artUrl)}" autoplay loop muted class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"></video>` : `<img src="${esc(v.artUrl)}" class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105">`) : '<div class="w-full h-full bg-[rgba(139,90,43,0.1)] flex items-center justify-center italic text-xs text-ink opacity-50 font-serif">Awaiting Visuals</div>'}
            </div>
            <div class="p-5 flex flex-col flex-grow bg-gradient-to-b from-[rgba(255,255,255,0.4)] to-[rgba(241,229,197,0.6)]">
                <h3 class="font-heading font-black text-2xl text-ink leading-tight mb-1 line-clamp-1">${esc(v.name)}</h3>
                <p class="font-serif italic text-[11px] text-blood mb-3 line-clamp-1">${esc(v.tagline || 'Entry Summary')}</p>
                <p class="font-serif text-[12px] text-ink line-clamp-3 mb-4 leading-snug flex-grow">${esc(v.desc || stripHtml(v.intro))}</p>
                <div class="flex justify-between items-center border-t border-gold/30 pt-3 mb-4">
                    <div class="text-[10px] leading-tight"><b class="font-heading text-blood tracking-wide uppercase mr-1">Ability:</b><span class="text-ink">${esc(v.primaryAbility || 'None')}</span></div>
                    <div class="text-[10px] leading-tight"><b class="font-heading text-blood tracking-wide uppercase mr-1">Hit Die:</b><span class="text-ink">${esc(v.hitDie || 'd8')}</span></div>
                </div>
                ${window.isPurgeMode
                    ? `<button onclick="event.stopPropagation(); window.triggerDel('${esc(v.id)}')" class="bg-blood hover:bg-red-800 text-parchment w-full py-2.5 text-[10px] font-black tracking-widest uppercase rounded shadow-md mt-auto">Purge</button>`
                    : `<button class="w-full bg-[#2c1e16] hover:bg-[#7a1b1b] text-[#c5a059] hover:text-[#f1e5c5] font-heading font-black text-[10px] uppercase py-2.5 rounded transition-colors border border-[#c5a059] tracking-widest mt-auto shadow-sm">Open the Tale <i class="fa-solid fa-arrow-right ml-1"></i></button>`}
            </div>
            ${isDM && !window.isPurgeMode ? `
                <div class="absolute top-2 left-2 flex flex-col gap-1 z-20 opacity-0 group-hover:opacity-100 transition-opacity bg-black/80 p-1 rounded border border-gold/50">
                    <button onclick="event.stopPropagation(); window.moveRecord('${esc(v.id)}', -1)" class="w-6 h-6 text-gold hover:text-white"><i class="fa-solid fa-caret-up"></i></button>
                    <button onclick="event.stopPropagation(); window.moveRecord('${esc(v.id)}', 1)" class="w-6 h-6 text-gold hover:text-white"><i class="fa-solid fa-caret-down"></i></button>
                </div>` : ''}
        </div>
    `).join('');
};

// --- DETAILS RENDER ---
window.renderDetails = () => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const isDM = activeRole === 'dm';
    const vid = esc(v.id);

    const headerTitle = esc(`${campaignName.toUpperCase()} · ${campaignSettings?.terms?.nav_vocations || 'CLASS'} GUIDE`);
    const detailArt = v.detailArtUrl || v.artUrl || '';
    const headerArea = document.getElementById('vocation-header-area');

    if (headerArea) {
        headerArea.innerHTML = `
            <div class="flex flex-col md:flex-row gap-10 items-start mb-6">
                <div class="flex-grow w-full">
                    <p class="font-heading text-[11px] text-gold font-black uppercase tracking-[0.25em] mb-3 flex items-center justify-start"><i class="fa-solid fa-star text-[9px] mr-3 opacity-70"></i> ${headerTitle} <i class="fa-solid fa-star text-[9px] ml-3 opacity-70"></i></p>
                    <div class="border border-gold/30 rounded-lg p-4 md:p-6 mb-5 bg-white/30 flex items-baseline flex-wrap gap-x-4 shadow-sm">
                        <span class="font-heading text-4xl md:text-6xl font-bold text-ink/70">The</span>
                        <h1 class="font-heading text-5xl md:text-7xl font-bold text-blood italic uppercase dm-editable break-words drop-shadow-sm" contenteditable="${isDM}" oninput="window.dbUp('${vid}', 'name', this.innerText)">${esc(v.name)}</h1>
                    </div>
                    <div class="mb-6 flex flex-wrap gap-2 items-center justify-start">
                        <span class="border border-gold/50 px-3 py-1.5 text-[11px] font-heading font-black text-ink uppercase tracking-widest bg-[#e8cd87] rounded-sm dm-editable shadow-sm" contenteditable="${isDM}" oninput="window.dbUp('${vid}', 'source', this.innerText)">${esc(v.source || 'Core Rules')}</span>
                    </div>
                    <div class="font-serif text-[15px] leading-relaxed text-ink/80 max-w-2xl dm-editable mt-4" contenteditable="${isDM}" oninput="window.dbUp('${vid}', 'tagline', this.innerText)">${esc(v.tagline || 'Add summary...')}</div>
                </div>
                <div class="flex-shrink-0 w-full md:w-64 lg:w-72 relative group cursor-zoom-in" data-url="${esc(detailArt)}" onclick="window.zoomMedia(this.dataset.url)">
                    <div class="bg-[#e8cd87] p-2 rounded shadow-xl border border-gold/50 transform rotate-1 transition-transform group-hover:rotate-0 group-hover:scale-105 z-10 relative">
                        ${detailArt ? `<img src="${esc(detailArt)}" class="w-full aspect-[4/5] object-cover rounded-sm shadow-inner">` : '<div class="w-full aspect-[4/5] bg-[rgba(139,90,43,0.2)] flex items-center justify-center italic text-xs opacity-50">No Art</div>'}
                    </div>
                </div>
            </div>
            ${isDM ? `<div class="bg-[rgba(139,90,43,0.1)] p-4 mt-6 grid grid-cols-1 md:grid-cols-2 gap-4 border border-gold/50 rounded">
                <div><label class="text-[10px] font-black text-blood uppercase tracking-widest font-heading">Portrait Image URL</label><input type="text" class="w-full p-2 text-xs bg-white/50 border border-gold mt-1 rounded text-ink" value="${esc(v.artUrl || '')}" oninput="window.dbUp('${vid}', 'artUrl', this.value)"></div>
                <div><label class="text-[10px] font-black text-blood uppercase tracking-widest font-heading">Header Background URL</label><input type="text" class="w-full p-2 text-xs bg-white/50 border border-gold mt-1 rounded text-ink" value="${esc(v.detailArtUrl || '')}" oninput="window.dbUp('${vid}', 'detailArtUrl', this.value)"></div>
            </div>` : ''}
        `;
    }

    const tocSource = document.getElementById('toc-source');
    if (tocSource) tocSource.innerText = v.source || 'Core';
    const tocName = document.getElementById('toc-name');
    if (tocName) tocName.innerText = v.name || 'Unknown';
    const lore = parseJSON(v.loreBlocks, []);
    let tocHtml = `<a href="javascript:void(0)" onclick="window.scrollToSection('description', 'content-intro')" class="toc-link active">Overview</a>`;
    lore.forEach((block, idx) => tocHtml += `<a href="javascript:void(0)" onclick="window.scrollToSection('description', 'lore-block-${idx}')" class="toc-link">${esc(block.title || 'Section')}</a>`);
    if (isDM) tocHtml += `<button onclick="window.addLoreBlock()" class="w-full text-left toc-link text-blood hover:text-red-700 italic border-t border-[#c5a059]/20 mt-2 pt-3">+ Add Lore</button>`;
    tocHtml += `<a href="javascript:void(0)" onclick="window.scrollToSection('description', 'subclasses-section')" class="toc-link">${esc(v.subclassHeaderSubtitle || 'The Paths')}</a>`;
    tocHtml += `<div class="mt-4 pt-4 border-t border-gold/10"></div><a href="javascript:void(0)" onclick="window.scrollToSection('traits', 'header-core')" class="toc-link">${esc(v.headerCore || 'Class Traits')}</a>`;
    const tocLinks = document.getElementById('vocation-toc-links');
    if (tocLinks) tocLinks.innerHTML = tocHtml;

    const contentIntro = document.getElementById('content-intro');
    if (contentIntro) contentIntro.innerHTML = `<div class="font-serif text-[15px] text-ink leading-relaxed break-words dm-editable" contenteditable="${isDM}" oninput="window.dbUp('${vid}', 'intro', this.innerHTML)">${sanitizeHtml(v.intro) || '<p>Add detailed description...</p>'}</div>`;

    const additionalLore = document.getElementById('additional-lore');
    if (additionalLore) {
        additionalLore.innerHTML = lore.map((block, idx) => `
            <div id="lore-block-${idx}" class="mb-10 relative group scroll-mt-6 border-l-2 border-gold/30 pl-5 py-2">
                <h3 class="font-heading font-black text-xl text-ink uppercase tracking-widest mb-3 dm-editable" contenteditable="${isDM}" oninput="window.updateCollectionField(${idx}, 'loreBlocks', 'title', this.innerText)">${esc(block.title)}</h3>
                <div class="dm-editable font-serif text-[15px] text-ink min-h-[40px] leading-relaxed" contenteditable="${isDM}" oninput="window.updateCollectionField(${idx}, 'loreBlocks', 'text', this.innerHTML)">${sanitizeHtml(block.text)}</div>
                ${isDM ? `<button onclick="window.removeCollectionItem(${idx}, 'loreBlocks')" class="absolute top-0 right-0 text-blood hover:text-red-600 px-2 py-1 text-[10px] opacity-0 group-hover:opacity-100"><i class="fa-solid fa-trash"></i></button>` : ''}
            </div>
        `).join('');
    }

    const subclasses = parseJSON(v.subclasses, []);
    const subclassesContainer = document.getElementById('subclasses-container');
    if (subclassesContainer) {
        subclassesContainer.innerHTML = `
            <div id="subclasses-section" class="mt-16 mb-8 scroll-mt-6 pt-12 border-t border-gold/30">
                <div class="text-center mb-10">
                    <h2 class="font-heading text-3xl font-black text-ink mb-4"><span class="dm-editable" contenteditable="${isDM}" oninput="window.dbUp('${vid}', 'subclassHeaderTitle', this.innerText)">${esc(v.subclassHeaderTitle || 'SUBCLASSES')}</span></h2>
                    <div class="font-serif text-sm text-ink opacity-90 mx-auto dm-editable" contenteditable="${isDM}" oninput="window.dbUp('${vid}', 'subclassIntro', this.innerText)">${esc(v.subclassIntro || "At level 3 you pick a Path.")}</div>
                </div>
                <div class="flex justify-center mb-10">
                    <button onclick="window.setView('subclasses')" class="fantasy-btn px-6 py-2 text-[11px] rounded shadow-sm">See All Paths &rarr;</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    ${subclasses.map((sub, idx) => `
                        <div class="bg-[#1a110b] border border-[#c5a059]/50 rounded overflow-hidden flex flex-col group cursor-pointer hover:-translate-y-1 transition-transform shadow-md" onclick="window.setView('subclasses'); setTimeout(() => { const el = document.getElementById('subclass-section-${idx}'); if(el) el.scrollIntoView({behavior:'smooth'}); }, 400)">
                            <div class="h-48 bg-[#e8e0cd] border-b border-[#c5a059]/50 relative">
                                ${sub.imgUrl ? `<img src="${esc(sub.imgUrl)}" class="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity">` : `<div class="w-full h-full flex items-center justify-center text-[#2c1e16]/40 text-xs italic font-serif">No Image</div>`}
                            </div>
                            <div class="p-4 flex flex-col flex-grow bg-gradient-to-b from-[#1a110b] to-[#150f0a]">
                                <h3 class="font-heading font-black text-[#c5a059] text-sm mb-2">${esc(sub.name || 'Path')}</h3>
                                <div class="font-serif text-[12px] text-[#e8e0cd] opacity-80 mb-6 flex-grow line-clamp-3 leading-snug">${esc(sub.desc || '...')}</div>
                                <div class="mt-auto pt-3 border-t border-[#c5a059]/30 text-[9px] font-heading font-black text-[#888] uppercase text-left flex justify-between">View Path <i class="fa-solid fa-arrow-right"></i></div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    const stTraits = [{ id: 'primaryAbility', l: 'Primary Ability' }, { id: 'hitDie', l: 'Hit Die' }, { id: 'saves', l: 'Saves' }, { id: 'skills', l: 'Skills' }, { id: 'weapons', l: 'Weapons' }, { id: 'armor', l: 'Armor' }, { id: 'tools', l: 'Tools' }, { id: 'equipment', l: 'Equipment' }];
    const tHtml = stTraits.map(t => `<tr><td class="trait-label">${t.l}</td><td class="trait-value"><div class="dm-editable" contenteditable="${isDM}" oninput="window.dbUp('${vid}', '${t.id}', this.innerText)">${esc(v[t.id] || 'None')}</div></td></tr>`).join('');
    const tabContentTraits = document.getElementById('tab-content-traits');
    if (tabContentTraits) {
        tabContentTraits.innerHTML = `
            <h2 class="font-heading text-3xl font-black text-ink mb-6" id="header-core">${esc(v.headerTraitsTitle || 'Class')} Traits</h2>
            <table class="traits-table mb-8"><tbody>${tHtml}</tbody></table>
            <h3 class="font-heading font-black text-xl text-ink uppercase tracking-widest mb-4">Trait Details & Examples</h3>
            <div class="font-serif text-[15px] text-ink leading-relaxed break-words dm-editable min-h-[100px]" contenteditable="${isDM}" oninput="window.dbUp('${vid}', 'traitsDescription', this.innerHTML)">
                ${sanitizeHtml(v.traitsDescription) || '<p>Add class trait descriptions, examples, and level progression abilities here...</p>'}
            </div>
        `;
    }
}; // <-- Make sure this closing bracket and semicolon are present to close window.renderDetails

// --- SUBCLASSES DEEP DIVE RENDER ---
window.renderSubclasses = () => {
    const v = vocations.find(x => x.id === window.activeVocId);
    if (!v) return;
    const isDM = activeRole === 'dm';
    const vid = esc(v.id);

    const subs = parseJSON(v.subclasses, []);
    const hideDecision = v.hideDecision === true;
    const hideCompare = v.hideCompare === true;

    const inPageNav = document.getElementById('in-page-nav');
    if (inPageNav) {
        inPageNav.classList.remove('hidden');
        let navHtml = '';
        if (!hideDecision || isDM) navHtml += `<a href="#decision-section" class="ribbon-link"><i class="fa-solid fa-map-signs mr-1"></i> Guide</a>`;
        subs.forEach((s, idx) => navHtml += `<a href="#subclass-section-${idx}" class="ribbon-link"><i class="fa-solid fa-bookmark mr-1"></i> ${esc(s.name || 'Path')}</a>`);
        if (!hideCompare || isDM) navHtml += `<a href="#compare-section" class="ribbon-link"><i class="fa-solid fa-scale-balanced mr-1"></i> Compare</a>`;
        inPageNav.innerHTML = navHtml;
    }

    const decSec = document.getElementById('decision-section');
    const compSec = document.getElementById('compare-section');

    if (decSec) {
        if (hideDecision) decSec.className = isDM ? "mb-16 scroll-mt-24 transition-all duration-300 relative section-hidden-dm" : "section-hidden-player";
        else decSec.className = "mb-16 scroll-mt-24 transition-all duration-300 relative";
    }

    if (compSec) {
        if (hideCompare) compSec.className = isDM ? "mb-8 scroll-mt-24 transition-all duration-300 relative section-hidden-dm" : "section-hidden-player";
        else compSec.className = "mb-8 scroll-mt-24 transition-all duration-300 relative";
    }

    if (isDM) {
        const dmDecisionToggle = document.getElementById('dm-decision-toggle-container');
        if (dmDecisionToggle) {
            dmDecisionToggle.classList.remove('hidden');
            dmDecisionToggle.innerHTML = `<button onclick="window.toggleFlag('${vid}', 'hideDecision')" class="dm-toggle-btn ${hideDecision ? 'is-hidden' : ''}"><i class="fa-solid ${hideDecision ? 'fa-eye-slash' : 'fa-eye'}"></i> ${hideDecision ? 'Guide Hidden' : 'Hide Guide'}</button>`;
        }
        const dmCompareToggle = document.getElementById('dm-compare-toggle-container');
        if (dmCompareToggle) {
            dmCompareToggle.classList.remove('hidden');
            dmCompareToggle.innerHTML = `<button onclick="window.toggleFlag('${vid}', 'hideCompare')" class="dm-toggle-btn ${hideCompare ? 'is-hidden' : ''}"><i class="fa-solid ${hideCompare ? 'fa-eye-slash' : 'fa-eye'}"></i> ${hideCompare ? 'Table Hidden' : 'Hide Table'}</button>`;
        }
    }

    const heroTextSection = document.getElementById('hero-text-section');
    if (heroTextSection) {
        heroTextSection.innerHTML = `
            <h1 class="font-heading text-5xl md:text-7xl font-bold text-ink tracking-tight flex items-baseline gap-3"><span class="text-ink">The</span><span class="dm-editable text-blood drop-shadow-sm" contenteditable="false">${esc(v.name || 'Vocation')}</span></h1>
            <div class="font-serif text-[16px] text-ink/80 leading-relaxed max-w-3xl dm-editable drop-cap mt-6" contenteditable="${isDM}" oninput="window.dbUp('${vid}', 'subclassGuideIntro', this.innerHTML)">${sanitizeHtml(v.subclassGuideIntro) || 'These are the deep dives into each path.'}</div>
        `;
    }

    const decisionTitle = document.getElementById('decision-title');
    if (decisionTitle) decisionTitle.innerText = v.decisionTitle || "Which Subclass is Right for You?";
    const guideIntro = document.getElementById('guide-intro');
    if (guideIntro) guideIntro.innerText = v.subclassGuideDecisionIntro || "Skim the table to find your playstyle.";

    const decGuide = parseJSON(v.subclassDecisionGuide, []);
    const decisionTableBody = document.getElementById('decision-table-body');
    if (decisionTableBody) {
        decisionTableBody.innerHTML = decGuide.map((dg, idx) => {
            const color = /^#[0-9a-fA-F]{3,8}$/.test(dg.color || '') ? dg.color : '#7a1b1b';
            return `
            <tr class="border-b border-gold/20 hover:bg-gold/5 group">
                <td class="py-3 px-4 font-bold text-ink dm-editable text-[14px]" contenteditable="${isDM}" oninput="window.updateCollectionField(${idx}, 'subclassDecisionGuide', 'want', this.innerText)">${esc(dg.want || 'Max damage')}</td>
                <td class="py-3 px-4"><span class="text-[10px] uppercase font-black px-3 py-1 rounded border dm-editable shadow-sm" style="color:${color}; border-color:${color};" contenteditable="${isDM}" oninput="window.updateCollectionField(${idx}, 'subclassDecisionGuide', 'pick', this.innerText)">${esc(dg.pick || 'PATH')}</span></td>
                ${isDM ? `<td class="py-3 px-4 text-center"><button onclick="window.removeCollectionItem(${idx}, 'subclassDecisionGuide')" class="text-blood opacity-0 group-hover:opacity-100"><i class="fa-solid fa-trash"></i></button></td>` : '<td></td>'}
            </tr>`;
        }).join('');
    }

    const decisionCardsContainer = document.getElementById('decision-cards-container');
    if (decisionCardsContainer) {
        decisionCardsContainer.innerHTML = subs.map((s, idx) => `
            <div class="border-l-4 border-gold/40 pl-4 py-2 hover:border-blood cursor-pointer flex flex-col h-full bg-white/10 rounded-r shadow-sm transition-all hover:bg-white/30" onclick="const el = document.getElementById('subclass-section-${idx}'); if(el) el.scrollIntoView({behavior:'smooth', block:'start'});">
                <h4 class="font-heading font-black text-ink text-sm mb-2">${esc(s.name || 'Path')}</h4>
                <p class="font-serif text-[12px] text-ink/70 mb-4 flex-grow line-clamp-4 leading-relaxed">${esc(s.desc || '...')}</p>
            </div>
        `).join('');
    }

    const subclassesDeepDives = document.getElementById('subclasses-deep-dives');
    if (subclassesDeepDives) {
        subclassesDeepDives.innerHTML = subs.map((s, idx) => {
            const feats = s.features || [];
            return `
            <div class="subclass-chapter scroll-mt-24 mb-24 pb-8 border-b-2 border-gold/20 border-dashed" id="subclass-section-${idx}">
                <div class="flex flex-col md:flex-row gap-8 items-start relative group/header mb-12">
                    <div class="w-28 h-28 shrink-0 rounded-full border-[3px] border-gold bg-white/50 overflow-hidden shadow-md">
                        ${s.imgUrl ? `<img src="${esc(s.imgUrl)}" class="w-full h-full object-cover">` : `<div class="w-full h-full flex items-center justify-center text-[10px] text-ink/50 italic font-serif">No Art</div>`}
                    </div>
                    <div class="flex-grow pt-2">
                        <h3 class="font-heading text-4xl font-black text-ink dm-editable drop-shadow-sm" contenteditable="${isDM}" oninput="window.updateCollectionField(${idx}, 'subclasses', 'name', this.innerText)">${esc(s.name || 'Subclass Name')}</h3>
                        <div class="font-serif text-[16px] text-ink/80 mt-3 dm-editable leading-relaxed max-w-4xl" contenteditable="${isDM}" oninput="window.updateCollectionField(${idx}, 'subclasses', 'desc', this.innerText)">${esc(s.desc || 'Detailed intro...')}</div>
                    </div>
                    ${isDM ? `
                        <div class="absolute top-0 right-0 flex gap-2 opacity-0 group-hover/header:opacity-100">
                            <button onclick="window.addDeepItem(${idx}, 'features')" class="bg-indigo-900 text-white px-3 py-1.5 text-[10px] rounded uppercase font-bold tracking-wider">+ Feat</button>
                            <button onclick="window.removeCollectionItem(${idx}, 'subclasses')" class="bg-red-800 text-white px-3 py-1.5 text-[10px] rounded"><i class="fa-solid fa-trash"></i></button>
                        </div>
                    ` : ''}
                </div>

                <div class="relative before:absolute before:left-[1.6rem] before:top-2 before:bottom-2 before:w-px before:bg-gradient-to-b before:from-gold/80 before:to-transparent ml-2 md:ml-4">
                    ${feats.map((f, fIdx) => `
                        <div class="relative pl-14 md:pl-20 mb-12 group/feat">
                            <div class="absolute left-0 top-0 w-12 h-12 rounded-full border-[3px] border-gold flex items-center justify-center font-heading text-blood font-bold text-[18px] shadow-sm dm-editable bg-parchment z-10" contenteditable="${isDM}" oninput="window.updateSubclassDeepData(${idx}, 'features', ${fIdx}, 'level', this.innerText)">${esc(f.level || '?')}</div>
                            <h4 class="font-heading text-xl font-bold text-ink mb-2 dm-editable" contenteditable="${isDM}" oninput="window.updateSubclassDeepData(${idx}, 'features', ${fIdx}, 'title', this.innerText)">${esc(f.title || 'Feature Title')}</h4>
                            <div class="font-serif text-[15px] text-ink/80 leading-relaxed dm-editable max-w-3xl" contenteditable="${isDM}" oninput="window.updateSubclassDeepData(${idx}, 'features', ${fIdx}, 'desc', this.innerText)">${esc(f.desc || 'Effect details...')}</div>${isDM ? `<button onclick="window.removeDeepItem(${idx}, 'features', ${fIdx})" class="absolute right-0 top-2 text-blood opacity-0 group-hover/feat:opacity-100 text-xs bg-white/50 px-2 py-1 rounded"><i class="fa-solid fa-trash"></i></button>` : ''}
                        </div>
                    `).join('')}
                </div>
            </div>
            `;
        }).join('');
    }

    const compData = parseJSON(v.subclassComparisonTable, { headers: ['TRAIT'], rows: [] });
    const headers = compData.headers || ['TRAIT'];
    const compRows = compData.rows || [];
    let headersHtml = `<tr><th class="w-48 text-blood">${esc(headers[0] || 'TRAIT')}</th>`;
    subs.forEach(s => headersHtml += `<th class="text-blood">${esc(s.name || 'Path')}</th>`);
    headersHtml += `</tr>`;

    const rowsHtml = compRows.map((r, rIdx) => {
        let cellsHtml = `<td class="font-heading text-[11px] text-ink uppercase tracking-[0.15em] font-black dm-editable" contenteditable="${isDM}" oninput="window.updateCompareRow(${rIdx}, 0, this.innerText)">${esc(r[0] || 'Trait')}</td>`;
        subs.forEach((s, cIdx) => cellsHtml += `<td class="dm-editable text-ink/80 leading-relaxed" contenteditable="${isDM}" oninput="window.updateCompareRow(${rIdx}, ${cIdx + 1}, this.innerText)">${esc(r[cIdx + 1] || '--')}</td>`);
        return `<tr class="group relative">${cellsHtml} ${isDM ? `<td class="w-8 text-center"><button onclick="window.removeCompareRow(${rIdx})" class="text-blood opacity-0 group-hover:opacity-100"><i class="fa-solid fa-trash"></i></button></td>` : ''}</tr>`;
    }).join('');

    const compareTable = document.getElementById('compare-table');
    if (compareTable) compareTable.innerHTML = `<thead>${headersHtml}</thead><tbody>${rowsHtml}</tbody>`;
    document.getElementById('dm-compare-controls')?.classList.toggle('hidden', !isDM);

    document.getElementById('dm-add-subclass-container')?.classList.toggle('hidden', !isDM);
    document.getElementById('btn-add-decision')?.classList.toggle('hidden', !isDM);
};

// --- GLOBAL INITIALIZATION ---
onAuthStateChanged(auth, async (u) => {
    const initialLoading = document.getElementById('initial-loading');

    // Clean up listeners from any previous auth event so they don't stack up
    unsubscribers.forEach(fn => fn());
    unsubscribers = [];

    if (!u) {
        if (initialLoading) initialLoading.innerHTML = `<h2 class="font-heading text-2xl text-blood">Authentication Required</h2>`;
        return;
    }

    if (!appId) {
        if (initialLoading) initialLoading.innerHTML = `<h2 class="font-heading text-2xl text-blood">No campaign selected</h2>`;
        return;
    }

    if (u.isAnonymous) {
        currentUser = { uid: u.uid, username: "Guest Traveler", role: 'player' };
    } else {
        try {
            const userDoc = await getDoc(doc(db, 'users', u.uid));
            currentUser = userDoc.exists() ? { uid: u.uid, ...userDoc.data() } : { uid: u.uid, username: u.displayName || 'Traveler', role: 'player' };
        } catch (e) {
            console.error("Failed to fetch user:", e);
            currentUser = { uid: u.uid, username: u.displayName || 'Traveler', role: 'player' };
        }
    }

    activeRole = await (async () => { try { if (currentUser.__admin) return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })(); // DM is per-campaign: the realm's creator (or co-DM)

    if (appId !== "demo_campaign") {
        try {
            const campDoc = await getDoc(doc(db, 'campaigns', appId));
            if (campDoc.exists() && campDoc.data()?.name) {
                campaignName = campDoc.data().name;
                const mainCampaignTitle = document.getElementById('main-campaign-title');
                if (mainCampaignTitle) mainCampaignTitle.innerText = campaignName;
            }
        } catch (e) {
            console.error("Failed to fetch campaign:", e);
        }
    }

    const userDisplayName = document.getElementById('user-display-name');
    if (userDisplayName) userDisplayName.innerText = currentUser.username;
    window.updateRoleUI();
    renderSidebar();

    if (initialLoading) initialLoading.classList.add('hidden');
    document.getElementById('dashboard-screen')?.classList.remove('hidden');

    unsubscribers.push(onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'settings'), (docSnap) => {
        if (docSnap.exists()) campaignSettings = docSnap.data();
    }, (error) => console.error("Snapshot error (Settings):", error)));

    unsubscribers.push(onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), (snap) => {
        vocations = snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (a.order ?? a.createdAt ?? 0) - (b.order ?? b.createdAt ?? 0));
        if (!isUserTyping) rerenderCurrent();
    }, (error) => console.error("Snapshot error (Vocations):", error)));
});