import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, getDoc, getDocs, setDoc, doc, collection } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { evaluate, crXp } from "../../../assets/encounter-core.js";

const app = getApps().length ? getApp() : initializeApp({
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e" });
const auth = getAuth(app), db = getFirestore(app);
const id = new URLSearchParams(location.search).get('id');
const $ = (x) => document.getElementById(x);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
$('back').href = 'dm-screen.html?id=' + encodeURIComponent(id || '');
const base = (...p) => collection(db, 'artifacts', id, 'public', 'data', ...p);

let heroes = [], pool = [], picked = new Map(); // name -> {m, n}
const crOf = (m) => String(m.cr ?? '0').trim();
const dexMod = (m) => Math.floor(((parseInt(m.dex) || 10) - 10) / 2);

const party = () => heroes.filter(h => h.on).map(h => h.level);
function drawParty() {
    $('party').innerHTML = `<div class="eb-party">${heroes.map((h, i) => `<label><input type="checkbox" data-i="${i}" ${h.on ? 'checked' : ''}> ${esc(h.name)} lvl <input type="number" min="1" max="20" data-l="${i}" value="${h.level}"></label>`).join('') || '<p class="eb-note">No heroes yet. Add one below.</p>'}</div>`;
}
function drawPool() {
    const f = $('q').value.trim().toLowerCase();
    $('pool').innerHTML = pool.filter(m => !f || String(m.name).toLowerCase().includes(f)).slice(0, 60)
        .map(m => `<li><span>${esc(m.name)}<br><small>CR ${esc(crOf(m))} · HP ${esc(m.hpMax ?? '?')} · AC ${esc(m.ac ?? '?')}</small></span><button class="eb-mini" data-add="${esc(m.name)}" aria-label="Add ${esc(m.name)}">+</button></li>`).join('') || '<li><small>No creatures found.</small></li>';
}
function drawEncounter() {
    const list = [...picked.values()], crs = list.flatMap(({ m, n }) => Array(n).fill(crOf(m)));
    $('picked').innerHTML = list.map(({ m, n }) => `<li><span>${esc(m.name)}<small> CR ${esc(crOf(m))}</small></span><button class="eb-mini" data-dec="${esc(m.name)}" aria-label="Fewer">&minus;</button><b>${n}</b><button class="eb-mini" data-add="${esc(m.name)}" aria-label="More">+</button></li>`).join('') || '<li><small>Add creatures from the list.</small></li>';
    const sc = +$('scale').value; $('scale-l').textContent = sc === 1 ? 'Standard' : sc < 1 ? 'Gentler' : 'Harsher';
    const r = evaluate(party(), crs, 1 / sc);
    $('verdict').className = 'eb-verdict t' + r.tier;
    $('verdict').innerHTML = `<b>${r.label}</b><small>${r.xp} XP raw · ${r.adjusted} adjusted · ${r.award} XP each</small><br><small>Easy ${r.thresholds[0]} · Medium ${r.thresholds[1]} · Hard ${r.thresholds[2]} · Deadly ${r.thresholds[3]}</small>`;
    $('send').disabled = !list.length;
    return r;
}
const add = (name) => { const m = pool.find(x => x.name === name) || picked.get(name)?.m; if (!m) return; const e = picked.get(name) || { m, n: 0 }; e.n++; picked.set(name, e); drawEncounter(); };

$('party').addEventListener('change', (e) => { const d = e.target.dataset; if (d.i !== undefined) heroes[+d.i].on = e.target.checked; if (d.l !== undefined) heroes[+d.l].level = Math.min(20, Math.max(1, +e.target.value || 1)); drawEncounter(); });
$('add-member').onclick = () => { heroes.push({ name: 'Hero ' + (heroes.length + 1), level: Math.round(party().reduce((a, b) => a + b, 0) / (party().length || 1)) || 1, on: true }); drawParty(); drawEncounter(); };
$('q').addEventListener('input', drawPool);
document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-add]'), d = e.target.closest('[data-dec]');
    if (a) add(a.dataset.add);
    if (d) { const x = picked.get(d.dataset.dec); if (x && --x.n <= 0) picked.delete(d.dataset.dec); drawEncounter(); }
});
$('scale').addEventListener('input', drawEncounter);
$('c-add').onclick = () => {
    const name = $('c-name').value.trim(), cr = $('c-cr').value.trim();
    if (!name || !crXp(cr) && cr !== '0') return $('msg').textContent = 'Give the creature a name and a valid CR (0, 1/8, 1/4, 1/2, 1 to 30).';
    $('msg').textContent = ''; pool.unshift({ name, cr, hpMax: +$('c-hp').value || 10, ac: +$('c-ac').value || 10, dex: 10 }); add(name); drawPool();
};
$('send').onclick = async () => {
    const r = drawEncounter(); $('send').disabled = true;
    try {
        const ref = doc(db, 'artifacts', id, 'public', 'data', 'encounters', 'activeEncounter'), cur = (await getDoc(ref)).data() || {};
        const fresh = [...picked.values()].flatMap(({ m, n }) => Array.from({ length: n }, (_, i) => ({
            id: 'comb_' + Date.now() + Math.random().toString(36).slice(2, 6), name: n > 1 ? `${m.name} ${i + 1}` : m.name, type: 'MONSTER',
            hpCurrent: parseInt(m.hpMax) || 10, hpMax: parseInt(m.hpMax) || 10, ac: parseInt(m.ac) || 10, dexMod: dexMod(m), initiative: 1 + Math.floor(Math.random() * 20) + dexMod(m), heldAction: null })));
        const all = [...(cur.status === 'ended' ? [] : cur.combatants || []), ...fresh].sort((a, b) => b.initiative - a.initiative);
        await setDoc(ref, { round: cur.status === 'ended' ? 1 : cur.round || 1, activeTurnIndex: 0, type: cur.type || 'combat', difficulty: r.label === 'Trivial' ? 'Easy' : r.label, status: 'active', combatants: all });
        $('msg').innerHTML = `Sent ${fresh.length} creature${fresh.length > 1 ? 's' : ''}. <a class="eb-link" href="dm-screen.html?id=${encodeURIComponent(id)}">Open the DM Screen</a>`;
    } catch (e) { console.error(e); $('msg').textContent = 'Could not send. Try again.'; }
    $('send').disabled = false;
};

onAuthStateChanged(auth, async (u) => {
    let isDM = false;
    if (u && id) try { const c = (await getDoc(doc(db, 'campaigns', id))).data() || {}; isDM = c.dmId === u.uid || (c.coDmIds || []).includes(u.uid); } catch (e) {}
    $('denied').hidden = isDM; $('tool').hidden = !isDM; if (!isDM) return;
    const chars = (await getDocs(base('characters'))).docs.map(d => d.data());
    heroes = chars.filter(c => c.type === 'PC' && !c.isDeleted && c.status !== 'dead').map(c => ({ name: c.name || 'Hero', level: c.level || 1, on: true }));
    pool = chars.filter(c => c.type === 'BEAST' && !c.isDeleted && c.name).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    drawParty(); drawPool(); drawEncounter();
});
