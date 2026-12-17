import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, getDocs, collection, query, where, getDoc, doc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const app = getApps().length ? getApp() : initializeApp({
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e" });
const auth = getAuth(app), db = getFirestore(app);
const id = new URLSearchParams(location.search).get('id') || 'demo_campaign';
document.getElementById('back').href = 'story.html?id=' + encodeURIComponent(id);
const $ = (x) => document.getElementById(x);

// [label, collection, page, DM only?]
const SOURCES = [
    ['Spell', `scriptCodex_${id}`, 'script_codex.html'], ['Item', 'gearArtifacts', 'gear_artifacts.html'],
    ['People', `handbookLineages_${id}`, 'lineages.html'], ['Calling', `handbookVocations_${id}`, 'vocations.html'],
    ['Background', `handbookBackgrounds_${id}`, 'backgrounds.html'], ['Landmark', 'landmarks', 'landmarks.html'],
    ["Player's Handbook", 'manualPages_howtoplay', 'howtoplay.html'], ['World Lore', 'lorePages_worldlore', 'worldlore.html'],
    ["DM's Guide", 'manualPages_dmsguide', 'Dmsguide.html', true],
    ['Session', 'sessions', 'sessions.html'], ['Handout', 'handouts', 'sessions.html']
];
const base = (...p) => collection(db, 'artifacts', id, 'public', 'data', ...p);
let all = [], type = '';
const text = (v) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

async function load(isDM) {
    const jobs = SOURCES.filter(s => !s[3] || isDM).map(async ([label, col, page]) => {
        try { (await getDocs(base(col))).forEach(d => { const r = d.data(); if (label === 'Handout' && !isDM && !r.revealed) return; const name = r.name || r.title || r.pageTitle; if (name) all.push({ label, page, name: text(name), hay: text(name).toLowerCase(), sub: text(r.desc || r.description || r.notes || r.body || r.type || r.rarity || r.blocks?.map(b => b.content).join(' ') || '').slice(0, 110), hayAll: text(JSON.stringify(r)).toLowerCase() }); }); }
        catch (e) { console.warn(label, e.code); }
    });
    jobs.push(getDocs(query(base('characters'), where('type', 'in', ['BEAST', 'NPC']))).then(s => s.forEach(d => {
        const r = d.data(); if (r.name && r.visibility !== 'unpublished') all.push({ label: r.type === 'BEAST' ? 'Creature' : 'NPC', page: r.type === 'BEAST' ? 'beasts.html' : 'npcs.html', name: r.name, hay: r.name.toLowerCase(), sub: text(r.creatureType || r.race || r.desc || '').slice(0, 110), hayAll: text(r.name + ' ' + (r.desc || '')).toLowerCase() });
    })).catch(e => console.warn('characters', e.code)));
    await Promise.all(jobs);
    $('status').textContent = `${all.length} entries ready. Start typing.`;
    const labels = [...new Set(all.map(a => a.label))];
    $('filters').innerHTML = ['All', ...labels].map(l => `<button data-l="${l === 'All' ? '' : l}" class="${l === 'All' ? 'on' : ''}">${l}</button>`).join('');
    run();
}

const esc = (t) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function run() {
    const q = $('q').value.trim().toLowerCase();
    if (!q) { $('results').innerHTML = ''; return; }
    const hits = all.filter(a => (!type || a.label === type) && a.hayAll.includes(q))
        .sort((a, b) => (b.hay.startsWith(q) - a.hay.startsWith(q)) || (b.hay.includes(q) - a.hay.includes(q)) || a.name.localeCompare(b.name)).slice(0, 60);
    $('status').textContent = hits.length ? `${hits.length}${hits.length === 60 ? '+' : ''} found` : 'Nothing found. Try another word.';
    $('results').innerHTML = hits.map(h => `<li><a href="${h.page}?id=${encodeURIComponent(id)}"><span><b>${esc(h.name)}</b><small>${esc(h.sub)}</small></span><em>${h.label}</em></a></li>`).join('');
}
$('q').addEventListener('input', run);
$('filters').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; type = b.dataset.l; [...$('filters').children].forEach(x => x.classList.toggle('on', x === b)); run(); });

onAuthStateChanged(auth, async (u) => {
    if (!u) return $('status').textContent = 'Please sign in first.';
    let isDM = false;
    try { const c = (await getDoc(doc(db, 'campaigns', id))).data() || {}; isDM = c.dmId === u.uid || (c.coDmIds || []).includes(u.uid); } catch (e) {}
    load(isDM);
});
