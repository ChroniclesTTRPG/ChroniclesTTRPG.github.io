// Storybook reader for Lineages, Vocations and Backgrounds: click an entry to open it as a two-page spread,
// then add it to your character (players) or build an NPC with it (DMs). Logic lives in storybook-core.js.
import { getApps, getApp, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, updateDoc, addDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { contentFor, planApply, newNpcBase, strip, pathsFor, planPath } from "./storybook-core.js";

const appId = new URLSearchParams(location.search).get('id') || new URLSearchParams(location.search).get('campaignId');
const LABEL = { species: ['Lineage', 'Species'], background: ['Background', 'Background'], vocation: ['Vocation', 'Class'] };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m) => window.showToast?.(m);
const safeUrl = (u) => (/^(https?:\/\/|\.{0,2}\/|[\w-]+\/)/i.test(u || '') ? u : '');

// Keep only simple formatting from rich-text intros.
function cleanHtml(html) {
    const t = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html').body;
    const ok = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'H3', 'H4']);
    t.querySelectorAll('script,style,iframe,object,embed,link,meta').forEach((el) => el.remove());
    t.querySelectorAll('*').forEach((el) => {
        if (!ok.has(el.tagName)) el.replaceWith(...el.childNodes);
        else [...el.attributes].forEach((a) => el.removeAttribute(a.name));
    });
    return t.innerHTML;
}
const paras = (text) => String(text).split('\n').filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('');

// ---------- who is looking ----------
let db = null, auth = null, who = { username: '', uid: '', isDm: false, anon: true };
if (appId) {
    try {
        const app = getApps().length ? getApp() : initializeApp({
            apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
            storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e"
        });
        db = getFirestore(app); auth = getAuth(app);
        onAuthStateChanged(auth, async (u) => {
            if (!u) return;
            who = { uid: u.uid, username: u.displayName || 'Traveler', isDm: u.email === 'admin@chronicles.com', anon: !!u.isAnonymous };
            try {
                who.username = (await getDoc(doc(db, 'users', u.uid))).data()?.username || who.username;
                const c = (await getDoc(doc(db, 'campaigns', appId))).data();
                if (c && (c.dmId === u.uid || (c.coDmIds || []).includes(u.uid))) who.isDm = true;
            } catch (e) { console.warn('Storybook: could not verify role', e.code || e); }
        });
    } catch (e) { console.warn('Storybook: Firebase unavailable', e); }
}

// ---------- the book ----------
let idx = 0, chars = [], plan = null, view = 'tale';
const records = () => window.__sb?.records || [];
const kind = () => window.__sb?.kind || 'species';
const $ = (id) => document.getElementById(id);

function ensureRoot() {
    let r = $('sb-root');
    if (r) return r;
    r = document.createElement('div');
    r.id = 'sb-root'; r.className = 'sb-overlay'; r.hidden = true; r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('data-no-term-edit', '');
    r.innerHTML = `<div class="sb-book">
        <button class="sb-close" id="sb-close" aria-label="Close book"><i class="fa-solid fa-xmark"></i></button>
        <div class="sb-spread" id="sb-spread"></div>
        <nav class="sb-nav"><button id="sb-prev" aria-label="Previous entry"><i class="fa-solid fa-chevron-left"></i></button><span id="sb-count"></span><button id="sb-next" aria-label="Next entry"><i class="fa-solid fa-chevron-right"></i></button></nav>
        <footer class="sb-foot" id="sb-foot"></footer></div>`;
    document.body.appendChild(r);
    r.addEventListener('click', (e) => { if (e.target === r) close(); });
    $('sb-close').onclick = close;
    $('sb-prev').onclick = () => turn(-1);
    $('sb-next').onclick = () => turn(1);
    document.addEventListener('keydown', (e) => {
        if (r.hidden) return;
        if (e.key === 'Escape') close();
        else if (e.target.closest?.('input,select,textarea')) return;
        else if (e.key === 'ArrowLeft') turn(-1);
        else if (e.key === 'ArrowRight') turn(1);
    });
    r.addEventListener('click', onAction);
    return r;
}

function close() { const r = $('sb-root'); if (r) r.hidden = true; document.body.classList.remove('sb-lock'); plan = null; }

function turn(d) {
    const n = records().length;
    if (!n) return;
    idx = (idx + d + n) % n;
    view = 'tale';
    render(d);
}

window.sbOpen = (id) => {
    const i = records().findIndex((r) => r.id === id);
    if (i < 0) return;
    idx = i; view = 'tale';
    ensureRoot().hidden = false;
    document.body.classList.add('sb-lock');
    render(0);
    loadChars();
    $('sb-close').focus();
};

function render(dir) {
    const rec = records()[idx], k = kind();
    if (!rec) return;
    const c = contentFor(k, rec), [noun, rule] = LABEL[k];
    const art = safeUrl(c.art);
    const media = art ? (/\.mp4(\?|$)/i.test(art) ? `<video src="${esc(art)}" autoplay loop muted playsinline></video>` : `<img src="${esc(art)}" alt="">`) : `<div class="sb-initial">${esc(c.title.charAt(0))}</div>`;
    const right = c.sections.map((s, i) => {
        const body = s.list ? `<ul>${s.list.map((x) => `<li><b>${esc(x.h)}</b>${x.h && x.t ? ' — ' : ''}${esc(x.t)}</li>`).join('')}</ul>` : s.html ? cleanHtml(s.html) : paras(s.t);
        return `<h3>${esc(s.h)}</h3><div class="sb-text ${i === 0 ? 'sb-dropcap' : ''}">${body}</div>`;
    }).join('') + c.tables.map((t) => `<h3>${esc(t.title || '')}</h3><table class="sb-table"><thead><tr>${(t.headers || []).map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${(t.rows || []).map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('');
    const paths = k === 'vocation' ? pathsFor(rec) : [];
    const tabs = paths.length ? `<div class="sb-tabs"><button class="${view === 'tale' ? 'on' : ''}" data-sb="view" data-v="tale">The Calling</button><button class="${view === 'paths' ? 'on' : ''}" data-sb="view" data-v="paths"><i class="fa-solid fa-signs-post"></i> Paths (${paths.length})</button></div>` : '';
    const pathPage = paths.map((p, i) => `<article class="sb-path"><h3>${esc(p.name)}</h3>${p.desc ? `<p>${esc(p.desc)}</p>` : ''}${p.features.length ? `<ul>${p.features.map((f) => `<li><b>${f.level ? `Level ${esc(f.level)} · ` : ''}${esc(f.h)}</b>${f.t ? ` — ${esc(f.t)}` : ''}</li>`).join('')}</ul>` : ''}<button class="sb-btn go" data-sb="path" data-i="${i}"><i class="fa-solid fa-route"></i> Choose this path</button></article>`).join('');
    const rightHtml = tabs + (view === 'paths' && paths.length ? pathPage : (right || '<p class="sb-empty">This page is still blank. The DM may add the tale soon.</p>'));
    $('sb-spread').innerHTML = `
        <section class="sb-page sb-left ${dir ? (dir > 0 ? 'sb-turn-r' : 'sb-turn-l') : ''}">
            <p class="sb-chapter">${esc(noun)}</p><h2 class="sb-title">${esc(c.title)}</h2>${c.tagline ? `<p class="sb-tagline">${esc(c.tagline)}</p>` : ''}
            <div class="sb-art">${media}</div>
            <h3 class="sb-parts">Parts of a ${esc(rule)}</h3>
            <div class="sb-plates">${c.plates.map(([a, b]) => `<div class="sb-plate"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('') || '<p class="sb-empty">No details recorded yet.</p>'}</div>
        </section>
        <section class="sb-page sb-right ${dir ? (dir > 0 ? 'sb-turn-r' : 'sb-turn-l') : ''}">${rightHtml}</section>`;
    $('sb-count').textContent = `${idx + 1} / ${records().length}`;
    plan = null;
    renderFoot();
}

// ---------- add to character ----------
async function loadChars() {
    chars = [];
    if (!db || who.anon) return renderFoot();
    try {
        (await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'characters'))).forEach((d) => chars.push({ id: d.id, ...d.data() }));
    } catch (e) { console.warn('Storybook: characters unavailable', e.code); }
    renderFoot();
}

const mine = () => chars.filter((c) => !c.isDeleted && c.type === 'PC' && c.owner === who.username);
const npcs = () => chars.filter((c) => !c.isDeleted && c.type !== 'PC');

function renderFoot() {
    const f = $('sb-foot');
    if (!f) return;
    const rec = records()[idx];
    const edit = who.isDm && rec ? `<button class="sb-btn" data-sb="edit"><i class="fa-solid fa-pen-nib"></i> Edit entry</button>` : '';
    if (plan) {
        f.innerHTML = plan.error ? `<p class="sb-warn">${esc(plan.error)}</p><button class="sb-btn" data-sb="cancel">Back</button>`
            : `<div class="sb-confirm"><b>This will change ${esc(plan.name)}:</b><ul>${plan.summary.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div><button class="sb-btn" data-sb="cancel">Cancel</button><button class="sb-btn go" data-sb="confirm"><i class="fa-solid fa-check"></i> Confirm</button>`;
        return;
    }
    if (!db) { f.innerHTML = `<span class="sb-note">Open this page from a campaign to add entries to characters.</span>${edit}`; return; }
    if (who.anon || !who.uid) { f.innerHTML = `<span class="sb-note">Sign in to add this to a character.</span>${edit}`; return; }
    const pcs = mine(), npc = npcs();
    const opts = (pcs.length ? `<optgroup label="My characters">${pcs.map((c) => `<option value="${esc(c.id)}">${esc(c.name || 'Unnamed')}</option>`).join('')}</optgroup>` : '')
        + (who.isDm ? `<optgroup label="NPCs">${npc.map((c) => `<option value="${esc(c.id)}">${esc(c.name || 'Unnamed')}</option>`).join('')}<option value="__new">+ New NPC from this entry</option></optgroup>` : '');
    if (!opts) { f.innerHTML = `<span class="sb-note">You have no characters in this campaign yet. Create one on the Party page.</span>${edit}`; return; }
    const verb = who.isDm ? 'Use on character / NPC' : 'Add to my character';
    f.innerHTML = `<select id="sb-target" aria-label="Choose character">${opts}</select>
        <select id="sb-mode" class="${kind() === 'vocation' && view !== 'paths' ? '' : 'hidden'}" aria-label="Class mode"><option value="replace">Replace class</option><option value="multi">Add as multiclass</option></select>
        ${view === 'paths' ? '<span class="sb-note">Pick a character, then a path.</span>' : `<button class="sb-btn go" data-sb="add"><i class="fa-solid fa-wand-sparkles"></i> ${verb}</button>`}${edit}`;
}

function onAction(e) {
    const b = e.target.closest('[data-sb]');
    if (!b) return;
    const a = b.dataset.sb;
    if (a === 'edit') { const id = records()[idx].id; close(); window.setView?.('details', id); }
    else if (a === 'view') { view = b.dataset.v; render(0); }
    else if (a === 'path') {
        const rec = records()[idx], target = $('sb-target')?.value, base = chars.find((c) => c.id === target);
        if (!base) { toast(target === '__new' ? 'Choose an existing character first (a new NPC has no class yet).' : 'Sign in and pick a character first.'); return; }
        plan = { ...planPath(rec.name, pathsFor(rec)[+b.dataset.i], base), target, isNew: false, base, name: base.name || 'this character' };
        renderFoot();
    }
    else if (a === 'cancel') { plan = null; renderFoot(); }
    else if (a === 'add') {
        const rec = records()[idx], target = $('sb-target').value, mode = $('sb-mode').value;
        const isNew = target === '__new';
        const base = isNew ? newNpcBase(`${strip(rec.name)} NPC`) : chars.find((c) => c.id === target);
        if (!base) return;
        const p = planApply(kind(), rec, base, mode);
        plan = { ...p, target, isNew, base, name: isNew ? 'a new NPC' : (base.name || 'this character') };
        renderFoot();
    } else if (a === 'confirm') apply();
}

async function apply() {
    const p = plan;
    if (!p || p.error) return;
    try {
        if (p.isNew) await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), { ...p.base, ...p.updates, createdAt: Date.now() });
        else await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', p.target), p.updates);
        toast(p.isNew ? 'New NPC created. Find them on the NPCs page.' : `Added to ${p.name}.`);
        await loadChars();
        plan = null;
        renderFoot();
    } catch (e) { console.error(e); toast('Could not update the character. Check your permissions.'); }
}
