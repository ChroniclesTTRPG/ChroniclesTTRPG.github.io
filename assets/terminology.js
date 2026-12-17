// Campaign terminology: DMs rename any wording, per page or everywhere. Display-only; saved data is never changed.
// Rules live in artifacts/{campaignId}/public/data/campaignConfig/terminology as { global:[{f,t}], pages:{page:[{f,t}]} }.
import { getApps, getApp, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, doc, getDoc, onSnapshot, setDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const campaignId = new URLSearchParams(location.search).get('id') || new URLSearchParams(location.search).get('campaignId');
const PAGE = (location.pathname.split('/').pop() || 'index').replace(/\.html$/, '');
if (campaignId) boot();

function boot() {
    const app = getApps().length ? getApp() : initializeApp({
        apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
        storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e"
    });
    const db = getFirestore(app), auth = getAuth(app);
    const ref = doc(db, 'artifacts', campaignId, 'public', 'data', 'campaignConfig', 'terminology');
    const CACHE = `chronicles:terms:${campaignId}`;
    let rules = { global: [], pages: {} };
    try { rules = { ...rules, ...JSON.parse(localStorage.getItem(CACHE) || '{}') }; } catch (e) { /* cache is optional */ }

    // ---------- text engine ----------
    const SKIP = 'script,style,textarea,input,select,noscript,pre,[data-no-term],#tm-root,[contenteditable="true"]';
    const ATTRS = ['placeholder', 'title', 'aria-label'];
    const textRec = new WeakMap();   // text node -> { src, out }
    const attrRec = new WeakMap();   // element -> { attr: { src, out } }
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const clean = (list) => (Array.isArray(list) ? list : []).filter(r => r && r.f && r.t);
    const dmRules = () => [...clean(rules.pages?.[PAGE]), ...clean(rules.global)];
    const matchCase = (m, f, t) => m === f ? t : (m === m.toUpperCase() && /[A-Z]{2}/.test(m)) ? t.toUpperCase() : (m[0] === m[0].toLowerCase() && f[0] !== f[0].toLowerCase()) ? t[0].toLowerCase() + t.slice(1) : t;
    const apply = (src, list) => { let out = src; for (const r of list) out = out.replace(new RegExp(`(?<![\\w])${esc(r.f)}(?![\\w])`, r.cs ? 'g' : 'gi'), (m) => matchCase(m, r.f, r.t)); return out; };
    // Game-system wording (5e by default) only touches short labels, never long lore text.
    const sysWords = (src) => (src.length <= 80 ? apply(src, clean(window.__sysRules)) : src);
    // DM renames run on the 5e wording (so a DM renames "Races"), and once before it so older saved renames of the site's own words still work.
    function rewrite(src) { const dm = dmRules(); return apply(sysWords(apply(src, dm)), dm); }
    function applyText(n) {
        let rec = textRec.get(n);
        if (!rec || rec.out !== n.data) { rec = { src: n.data, out: n.data }; textRec.set(n, rec); } // page code rewrote it: new original
        const out = rewrite(rec.src);
        if (out !== n.data) n.data = out;
        rec.out = out;
    }
    function applyAttrs(el) {
        let rec = attrRec.get(el);
        if (!rec) attrRec.set(el, rec = {});
        for (const a of ATTRS) {
            const cur = el.getAttribute?.(a);
            if (cur == null) continue;
            if (!rec[a] || rec[a].out !== cur) rec[a] = { src: cur, out: cur };
            const out = rewrite(rec[a].src);
            if (out !== cur) el.setAttribute(a, out);
            rec[a].out = out;
        }
    }
    function walk(root, fn) {
        if (root.nodeType === 3) { if (!root.parentElement?.closest(SKIP) && root.data.trim()) fn(root); return; }
        if (root.nodeType !== 1 || root.closest(SKIP)) return;
        const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) if (n.data.trim() && !n.parentElement?.closest(SKIP)) fn(n);
    }
    const applyAll = (root = document.body) => {
        if (!root) return;
        walk(root, applyText);
        if (root.nodeType === 1) [root, ...root.querySelectorAll(ATTRS.map(a => `[${a}]`).join(','))].forEach(el => !el.closest(SKIP) && applyAttrs(el));
    };

    window.__termRefresh = () => applyAll();
    const pending = new Set();
    let queued = false;
    const flush = () => { queued = false; const items = [...pending]; pending.clear(); items.forEach(n => n.isConnected && applyAll(n)); };
    const obs = new MutationObserver((muts) => {
        for (const m of muts) {
            if (m.type === 'characterData') pending.add(m.target);
            else if (m.type === 'attributes') pending.add(m.target);
            else m.addedNodes.forEach(n => pending.add(n));
        }
        if (!queued) { queued = true; requestAnimationFrame(flush); }
    });
    const start = () => { applyAll(); obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS }); };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

    const setRules = (r) => { rules = { global: clean(r.global), pages: r.pages || {} }; try { localStorage.setItem(CACHE, JSON.stringify(rules)); } catch (e) { /* ignore */ } applyAll(); };
    onAuthStateChanged(auth, async (user) => {
        if (!user) return;
        onSnapshot(ref, (s) => setRules(s.exists() ? s.data() : {}), (e) => console.warn('Terminology unavailable:', e.code));
        // The site admin and the DM Screen's own DM check count as DM too.
        if (user.email === 'admin@chronicles.com' || PAGE === 'dm-screen') return enableEditor(); // DM Screen already blocks non-DMs
        try {
            const c = (await getDoc(doc(db, 'campaigns', campaignId))).data();
            if (c && (c.dmId === user.uid || (c.coDmIds || []).includes(user.uid))) enableEditor();
        } catch (e) { console.warn('Terminology: could not verify DM status', e.code || e); }
    });

    // ---------- editor (DM only) ----------
    function collectTexts() {
        const seen = new Map();
        walk(document.body, (n) => {
            const src = sysWords((textRec.get(n)?.src ?? n.data).trim().replace(/\s+/g, ' '));
            if (src.length >= 2 && src.length <= 60 && /[A-Za-z]/.test(src) && !seen.has(src)) seen.set(src, true);
        });
        return [...seen.keys()];
    }
    const h = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const toast = (m) => (window.showToast ? window.showToast(m) : console.log(m));
    const save = async (next) => {
        await setDoc(ref, { global: clean(next.global), pages: next.pages || {} });
        toast('Terminology saved.');
    };

    function style() {
        if (document.getElementById('tm-style')) return;
        const s = document.createElement('style'); s.id = 'tm-style';
        s.textContent = `
#tm-fab{position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:90;padding:6px 14px;border:1px solid #c5a059;border-radius:99px;background:rgba(20,12,8,.92);color:#e0c27a;font:800 10px/1 Cinzel,serif;letter-spacing:.14em;text-transform:uppercase;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.6)}
#tm-fab:hover{background:#8b5a2b;color:#fff}
#tm-root{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(8,5,3,.78);backdrop-filter:blur(4px)}
#tm-root[hidden]{display:none}
#tm-root *{box-sizing:border-box}
.tm-box{width:100%;max-width:680px;max-height:92vh;display:flex;flex-direction:column;border:2px solid #c5a059;border-radius:10px;background:linear-gradient(180deg,#3a2718,#24170e);color:#ecdcb8;font-family:serif;box-shadow:0 20px 60px rgba(0,0,0,.7)}
.tm-head{padding:16px 18px 10px;border-bottom:1px solid #8b5a2b}
.tm-head h2{margin:0;font:900 1.1rem Cinzel,serif;letter-spacing:.14em;text-transform:uppercase;color:#e0c27a}
.tm-head p{margin:4px 0 0;font-size:.8rem;font-style:italic;color:#bfa77a}
.tm-tools{display:flex;gap:8px;padding:10px 18px}
.tm-tools input{flex:1;padding:8px;border:1px solid #8b5a2b;border-radius:6px;background:rgba(0,0,0,.45);color:#ecdcb8}
.tm-body{flex:1;overflow-y:auto;padding:0 18px 10px}
.tm-row{display:grid;grid-template-columns:1fr 1fr 96px;gap:8px;align-items:center;padding:6px 0;border-bottom:1px dashed rgba(139,90,43,.4)}
.tm-row.head{font:800 .58rem Cinzel,serif;letter-spacing:.1em;text-transform:uppercase;color:#bfa77a;position:sticky;top:0;background:#2b1c11;z-index:1}
.tm-row .o{font-size:.85rem;overflow-wrap:anywhere}
.tm-row input[type=text]{width:100%;padding:6px 8px;border:1px solid #8b5a2b;border-radius:5px;background:rgba(0,0,0,.45);color:#ecdcb8;font-size:.85rem}
.tm-row input[type=text]:focus{outline:none;border-color:#e0c27a}
.tm-row label{display:flex;align-items:center;gap:5px;font-size:.7rem;color:#bfa77a;white-space:nowrap}
.tm-sec{margin:14px 0 4px;font:900 .68rem Cinzel,serif;letter-spacing:.14em;text-transform:uppercase;color:#e0c27a}
.tm-x{border:0;background:none;color:#d9695a;cursor:pointer;font-size:1rem}
.tm-foot{display:flex;justify-content:space-between;gap:8px;padding:12px 18px;border-top:1px solid #8b5a2b}
.tm-btn{padding:9px 16px;border:1px solid #c5a059;border-radius:6px;background:rgba(0,0,0,.4);color:#e0c27a;font:800 .66rem Cinzel,serif;letter-spacing:.1em;text-transform:uppercase;cursor:pointer}
.tm-btn:hover{background:#8b5a2b;color:#fff}
.tm-btn.go{background:linear-gradient(180deg,#9a6a2e,#5e3b1b);color:#fff}
.tm-btn.bad{border-color:#b3261e;color:#e88}
.tm-empty{padding:18px 0;text-align:center;font-style:italic;color:#bfa77a;font-size:.85rem}
@media(max-width:560px){.tm-row{grid-template-columns:1fr 96px}.tm-row .o{grid-column:1/-1}}`;
        document.head.appendChild(s);
    }
    function root() {
        let r = document.getElementById('tm-root');
        if (!r) { r = document.createElement('div'); r.id = 'tm-root'; r.hidden = true; r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); document.body.appendChild(r); r.addEventListener('click', (e) => { if (e.target === r) r.hidden = true; }); }
        return r;
    }

    // Page mode: every visible phrase on this page, optionally promoted to all pages.
    function openPage() {
        style(); const r = root();
        const texts = collectTexts();
        const pageRules = clean(rules.pages?.[PAGE]), glob = clean(rules.global);
        const cur = (f) => pageRules.find(x => x.f === f)?.t || glob.find(x => x.f === f)?.t || '';
        r.innerHTML = `<div class="tm-box"><div class="tm-head"><h2>Terminology: this page</h2><p>Rename any wording on this page. Tick "Everywhere" to apply a rename on every page. Saved data is not changed.</p></div>
            <div class="tm-tools"><input id="tm-q" type="search" placeholder="Filter wording..." aria-label="Filter wording"></div>
            <div class="tm-body"><div class="tm-row head"><span>Original</span><span>Rename to</span><span>Everywhere</span></div><div id="tm-rows">${texts.map((t, i) => `
                <div class="tm-row" data-i="${i}"><span class="o">${h(t)}</span><input type="text" maxlength="80" value="${h(cur(t))}" placeholder="(unchanged)" aria-label="Rename ${h(t)}"><label><input type="checkbox" ${glob.some(x => x.f === t) ? 'checked' : ''}> all pages</label></div>`).join('') || '<div class="tm-empty">No editable wording found on this page.</div>'}</div></div>
            <div class="tm-foot"><button class="tm-btn bad" id="tm-reset">Reset this page</button><span><button class="tm-btn" id="tm-cancel">Cancel</button> <button class="tm-btn go" id="tm-save">Save</button></span></div></div>`;
        r.hidden = false;
        r.querySelector('#tm-q').oninput = (e) => { const q = e.target.value.toLowerCase(); r.querySelectorAll('#tm-rows .tm-row').forEach(row => row.style.display = row.querySelector('.o').textContent.toLowerCase().includes(q) ? '' : 'none'); };
        r.querySelector('#tm-cancel').onclick = () => { r.hidden = true; };
        r.querySelector('#tm-reset').onclick = async () => { await save({ global: rules.global, pages: { ...rules.pages, [PAGE]: [] } }); r.hidden = true; };
        r.querySelector('#tm-save').onclick = async () => {
            const keep = (list) => clean(list).filter(x => !texts.includes(x.f));  // rules for text not on screen stay
            const page = keep(rules.pages?.[PAGE]), glob = keep(rules.global);
            r.querySelectorAll('#tm-rows .tm-row').forEach(row => {
                const f = texts[row.dataset.i], t = row.querySelector('input[type=text]').value.trim();
                if (!t || t === f) return;
                (row.querySelector('input[type=checkbox]').checked ? glob : page).push({ f, t: t.slice(0, 80) });
            });
            try { await save({ global: glob, pages: { ...rules.pages, [PAGE]: page } }); r.hidden = true; }
            catch (e) { console.error(e); toast('Could not save terminology.'); }
        };
    }

    // Global mode: edit find -> replace rules for the whole campaign, and review per-page ones.
    function openGlobal() {
        style(); const r = root();
        const draft = { global: clean(rules.global).map(x => ({ ...x })), pages: JSON.parse(JSON.stringify(rules.pages || {})) };
        const paint = () => {
            const pageRows = Object.entries(draft.pages).flatMap(([p, list]) => clean(list).map((x, i) => ({ p, i, x })));
            r.innerHTML = `<div class="tm-box"><div class="tm-head"><h2>Terminology: whole campaign</h2><p>Every word or phrase below is swapped on every page, for everyone. Matches whole words, ignores capitals.</p></div>
                <div class="tm-body"><div class="tm-sec">Everywhere</div>
                ${draft.global.map((x, i) => `<div class="tm-row" data-g="${i}" style="grid-template-columns:1fr 1fr auto"><input type="text" class="gf" maxlength="80" value="${h(x.f)}" placeholder="Find (e.g. Party)"><input type="text" class="gt" maxlength="80" value="${h(x.t)}" placeholder="Replace with (e.g. Crew)"><button class="tm-x" data-delg="${i}" aria-label="Remove rule">&times;</button></div>`).join('') || '<div class="tm-empty">No campaign-wide rules yet.</div>'}
                <div style="margin-top:8px"><button class="tm-btn" id="tm-add">+ Add rename</button></div>
                <div class="tm-sec">Page-only renames</div>
                ${pageRows.map(({ p, i, x }) => `<div class="tm-row" style="grid-template-columns:90px 1fr auto"><span class="o">${h(p)}</span><span class="o">${h(x.f)} &rarr; ${h(x.t)}</span><button class="tm-x" data-delp="${h(p)}|${i}" aria-label="Remove rule">&times;</button></div>`).join('') || '<div class="tm-empty">None. Use the Terminology button on any page to rename wording there.</div>'}</div>
                <div class="tm-foot"><button class="tm-btn bad" id="tm-clear">Reset all</button><span><button class="tm-btn" id="tm-cancel">Cancel</button> <button class="tm-btn go" id="tm-save">Save</button></span></div></div>`;
            r.hidden = false;
            r.querySelector('#tm-cancel').onclick = () => { r.hidden = true; };
            r.querySelector('#tm-add').onclick = () => { read(); draft.global.push({ f: '', t: '' }); paint(); };
            r.querySelectorAll('[data-delg]').forEach(b => b.onclick = () => { read(); draft.global.splice(+b.dataset.delg, 1); paint(); });
            r.querySelectorAll('[data-delp]').forEach(b => b.onclick = () => { read(); const [p, i] = b.dataset.delp.split('|'); draft.pages[p].splice(+i, 1); paint(); });
            r.querySelector('#tm-clear').onclick = () => { if (confirm('Remove every terminology rename for this campaign?')) { draft.global = []; draft.pages = {}; paint(); } };
            r.querySelector('#tm-save').onclick = async () => { read(); try { await save(draft); r.hidden = true; } catch (e) { console.error(e); toast('Could not save terminology.'); } };
        };
        const read = () => r.querySelectorAll('[data-g]').forEach(row => { const x = draft.global[+row.dataset.g]; x.f = row.querySelector('.gf').value.trim(); x.t = row.querySelector('.gt').value.trim(); });
        paint();
    }

    function enableEditor() {
        style();
        window.openTerminology = (mode) => (mode === 'global' ? openGlobal() : openPage());
        const add = () => {
            if (document.getElementById('tm-fab')) return;
            const b = document.createElement('button'); b.id = 'tm-fab'; b.type = 'button'; b.setAttribute('data-no-term', ''); b.textContent = 'Terminology';
            b.onclick = () => window.openTerminology('page'); document.body.appendChild(b);
        };
        if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
    }
}
