// "Shared World" button logic for campaign pages: bundle this campaign (or just chosen parts) into a pack, public or private.
// Packs are browsed and imported from the Shared Worlds area of the Nexus index (nexus/js/codex.js).
import { getApps, getApp, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, addDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { COLS, DOCS, CHARS, MAPS_DOC, GROUPS, LIMIT, countOf, select, toPackRecord } from "./codex-pack-core.js";

const id = new URLSearchParams(location.search).get('id') || new URLSearchParams(location.search).get('campaignId');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m) => (window.showToast ? window.showToast(m) : alert(m));
const app = getApps().length ? getApp() : initializeApp({
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e"
});
const db = getFirestore(app), auth = getAuth(app);
const base = ['artifacts', id, 'public', 'data'];

async function gather() {
    const all = {};
    const rows = (snap) => snap.docs.map((d) => toPackRecord({ id: d.id, ...d.data() }));
    await Promise.all([
        ...Object.entries(COLS).map(async ([k, name]) => { all[k] = rows(await getDocs(collection(db, ...base, name(id)))); }),
        ...Object.entries(DOCS).map(async ([k, p]) => { const s = await getDoc(doc(db, ...base, ...p)); all[k] = s.exists() ? s.data() : null; }),
        (async () => {
            const chars = rows(await getDocs(collection(db, ...base, 'characters')));
            for (const [k, type] of Object.entries(CHARS)) all[k] = chars.filter((c) => c.type === type);
        })(),
        (async () => { const s = await getDoc(doc(db, ...base, ...MAPS_DOC)); all.maps = s.exists() ? s.data().maps || [] : []; })(),
    ]);
    return all;
}

let all = null, preset = null;
const box = () => {
    let r = document.getElementById('cp-modal');
    if (!r) {
        r = document.createElement('div'); r.id = 'cp-modal'; r.setAttribute('data-no-term', '');
        r.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:16px';
        r.onclick = (e) => { if (e.target === r || e.target.dataset.close) r.remove(); };
        document.body.appendChild(r);
    }
    return r;
};
const CSS = `#cp-modal *{box-sizing:border-box}
#cp-modal .cp{background:#f0e4c4;color:#2a1a0a;max-width:600px;width:100%;max-height:92vh;overflow:auto;border:1px solid #a8894f;border-top:6px solid #7a1b1b;border-radius:2px;padding:28px 30px 22px;box-shadow:0 20px 60px #000c;font:15px/1.5 Lora,Georgia,serif;text-align:left}
#cp-modal h2{font:700 24px/1.1 Cinzel,serif;letter-spacing:.04em;color:#7a1b1b;margin:0}
#cp-modal .cp-x{float:right;font-size:22px;line-height:1;color:#5a4a33;background:none;border:0;cursor:pointer}
#cp-modal .cp-sub{margin:6px 0 18px;padding-bottom:14px;border-bottom:1px solid #a8894f;font-style:italic;color:#5a4a33;font-size:14px}
#cp-modal .cp-l{display:block;margin:14px 0 5px;font:700 10px Cinzel,serif;letter-spacing:.14em;text-transform:uppercase;color:#7a1b1b}
#cp-modal input[type=text],#cp-modal textarea{width:100%;padding:9px 11px;background:#fbf4de;border:1px solid #a8894f;border-radius:2px;color:#2a1a0a;font:15px Lora,serif}
#cp-modal input[type=text]:focus,#cp-modal textarea:focus{outline:2px solid #7a1b1b55;border-color:#7a1b1b}
#cp-modal .cp-vis{display:grid;grid-template-columns:1fr 1fr;gap:10px}
#cp-modal .cp-vis label{position:relative;display:block;margin:0;padding:10px 12px;border:1px solid #a8894f;border-radius:2px;cursor:pointer;background:#fbf4de}
#cp-modal .cp-vis input{position:absolute;opacity:0}
#cp-modal .cp-vis b{display:block;font:700 12px Cinzel,serif;letter-spacing:.06em}
#cp-modal .cp-vis span{font-size:12px;color:#5a4a33}
#cp-modal .cp-vis label:has(input:checked){border-color:#7a1b1b;box-shadow:inset 0 0 0 1px #7a1b1b;background:#f5e3c0}
#cp-modal .cp-vis label:has(input:focus-visible){outline:2px solid #7a1b1b}
#cp-modal .cp-head{display:flex;justify-content:space-between;align-items:baseline;margin:16px 0 6px}
#cp-modal .cp-head .cp-l{margin:0}
#cp-modal .cp-head button{background:none;border:0;padding:0 0 0 12px;font:700 11px Lora,serif;color:#7a1b1b;text-decoration:underline;cursor:pointer}
#cp-modal .cp-list{border:1px solid #a8894f;border-radius:2px;background:#fbf4de}
#cp-modal .cp-row{display:grid;grid-template-columns:20px 1fr auto;align-items:center;gap:10px;margin:0;padding:8px 12px;border-top:1px solid #a8894f55;cursor:pointer;text-align:left}
#cp-modal .cp-row:first-child{border-top:0}
#cp-modal .cp-row input{width:16px;height:16px;margin:0;accent-color:#7a1b1b}
#cp-modal .cp-row span{font-size:14px}
#cp-modal .cp-row em{font:700 12px Lora,serif;font-style:normal;color:#5a4a33;font-variant-numeric:tabular-nums}
#cp-modal .cp-row.off{opacity:.45;cursor:default}
#cp-modal .cp-meter{margin-top:14px;font-size:12px;color:#5a4a33}
#cp-modal .cp-bar{height:5px;margin-top:4px;background:#a8894f55;border-radius:3px;overflow:hidden}
#cp-modal .cp-bar i{display:block;height:100%;background:#7a1b1b}
#cp-modal .cp-bar.over i{background:#b3261e}
#cp-modal .cp-foot{display:flex;justify-content:flex-end;align-items:center;gap:18px;margin-top:20px;padding-top:16px;border-top:1px solid #a8894f}
#cp-modal .cp-cancel{background:none;border:0;font:700 11px Cinzel,serif;letter-spacing:.14em;text-transform:uppercase;color:#5a4a33;cursor:pointer}
#cp-modal .cp-go{background:#7a1b1b;color:#f0e4c4;border:0;border-radius:2px;padding:10px 22px;font:700 11px Cinzel,serif;letter-spacing:.14em;text-transform:uppercase;cursor:pointer}
#cp-modal .cp-go:hover{background:#5a1111} #cp-modal .cp-go:disabled{opacity:.5}
@media(max-width:520px){#cp-modal .cp{padding:22px 18px}#cp-modal .cp-vis{grid-template-columns:1fr}}`;

window.openCodexPack = async (only) => {
    preset = Array.isArray(only) ? only : null;
    if (!document.getElementById('cp-style')) { const s = document.createElement('style'); s.id = 'cp-style'; s.textContent = CSS; document.head.appendChild(s); }
    const r = box();
    r.innerHTML = '<div style="color:#f0e4c4;font:700 14px Cinzel,serif">Gathering the campaign records…</div>';
    try { all = await gather(); } catch (e) { console.error(e); r.remove(); return toast('Could not read this campaign. Are you its DM?'); }
    const full = select(all, GROUPS.map((g) => g.id));
    r.innerHTML = `<div class="cp" role="dialog" aria-label="Create Shared World">
        <button class="cp-x" data-close="1" aria-label="Close">&times;</button>
        <h2>Create Shared World</h2>
        <p class="cp-sub">Saves a copy of this campaign's records. Anyone who imports the pack gets a copy; your campaign is not changed.</p>
        <label class="cp-l" for="cp-name" style="margin-top:0">Pack name</label><input id="cp-name" type="text" maxlength="80" autocomplete="off">
        <label class="cp-l" for="cp-desc">Description</label><textarea id="cp-desc" rows="2" maxlength="400"></textarea>
        <span class="cp-l">Who can use it</span>
        <div class="cp-vis">
            <label><input type="radio" name="cp-vis" value="private" checked><b>Private</b><span>Only you. Keep it to reuse later.</span></label>
            <label><input type="radio" name="cp-vis" value="public"><b>Public</b><span>Shared in Shared Worlds for everyone.</span></label>
        </div>
        <div class="cp-head"><span class="cp-l">Include</span><span><button type="button" data-all="1">All</button><button type="button" data-all="0">None</button></span></div>
        <div class="cp-list">${GROUPS.map((g) => {
            const n = countOf(full, g);
            return `<label class="cp-row ${n ? '' : 'off'}"><input type="checkbox" data-g="${g.id}" ${n && (!preset || preset.includes(g.id)) ? 'checked' : ''} ${n ? '' : 'disabled'}><span>${esc(g.label)}</span><em>${n}</em></label>`;
        }).join('')}</div>
        <div class="cp-meter"><span id="cp-size"></span><div class="cp-bar" id="cp-bar"><i></i></div></div>
        <div class="cp-foot"><button type="button" class="cp-cancel" data-close="1">Cancel</button><button type="button" id="cp-go" class="cp-go">Publish pack</button></div></div>`;
    const ticked = () => [...r.querySelectorAll('[data-g]:checked')].map((c) => c.dataset.g);
    const meter = () => {
        const kb = Math.round(JSON.stringify(select(all, ticked())).length / 1024), pct = Math.min(100, Math.round((kb * 1024 / LIMIT) * 100));
        r.querySelector('#cp-size').textContent = `Pack size about ${kb} KB of ${Math.round(LIMIT / 1024)} KB allowed`;
        r.querySelector('#cp-bar').className = `cp-bar ${pct >= 100 ? 'over' : ''}`;
        r.querySelector('#cp-bar i').style.width = `${pct}%`;
    };
    r.addEventListener('change', (e) => { if (e.target.matches('[data-g]')) meter(); });
    r.querySelectorAll('[data-all]').forEach((b) => { b.onclick = () => { r.querySelectorAll('[data-g]:not(:disabled)').forEach((c) => { c.checked = b.dataset.all === '1'; }); meter(); }; });
    meter();
    r.querySelector('#cp-go').onclick = publish;
};

async function publish() {
    const r = box(), name = r.querySelector('#cp-name').value.trim();
    if (!name) return toast('Give the pack a name.');
    const groups = [...r.querySelectorAll('[data-g]:checked')].map((c) => c.dataset.g);
    if (!groups.length) return toast('Tick at least one section.');
    const pack = select(all, groups);
    if (JSON.stringify(pack).length > LIMIT) return toast('This pack is too big for one document. Untick image-heavy sections (Bestiary, NPCs, Maps) and publish them as separate packs.');
    const user = auth.currentUser;
    if (!user || user.isAnonymous) return toast('Sign in with a full account to publish packs.');
    const vis = r.querySelector('input[name="cp-vis"]:checked').value;
    const go = r.querySelector('#cp-go'); go.disabled = true;
    try {
        const pubNames = (await getDocs(collection(db, 'artifacts', 'global_codex', 'public', 'data', 'scriptPacks'))).docs.map((d) => String(d.data().name || '').toLowerCase());
        const mine = (await getDocs(collection(db, 'artifacts', 'global_codex', 'users', user.uid, 'scriptPacks'))).docs.map((d) => String(d.data().name || '').toLowerCase());
        if ([...pubNames, ...mine].includes(name.toLowerCase())) { go.disabled = false; return toast('A pack with this name already exists. Choose a unique name.'); }
        const me = (await getDoc(doc(db, 'users', user.uid))).data() || {};
        const path = vis === 'public' ? ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks'] : ['artifacts', 'global_codex', 'users', user.uid, 'scriptPacks'];
        await addDoc(collection(db, ...path), {
            name, description: r.querySelector('#cp-desc').value.trim(), visibility: vis, icon: 'fa-solid fa-book-journal-whills', version: 1, downloads: 0,
            updateNotes: 'Initial publication.', authorId: user.uid, authorEmail: user.email || '', authorName: me.username || user.displayName || 'Unknown DM',
            isDeleted: false, createdAt: Date.now(), ...pack,
        });
        r.remove();
        toast(vis === 'public' ? 'Pack published. Find it under Shared Worlds on the Nexus.' : 'Pack saved privately. Find it under Shared Worlds on the Nexus.');
    } catch (e) { console.error(e); go.disabled = false; toast('Could not publish the pack.'); }
}
