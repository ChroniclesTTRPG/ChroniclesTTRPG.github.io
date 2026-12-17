import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, getDoc, doc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { fetchAllPacks, injectPackIntoCampaign, getTotalItems } from "../../js/codex.js";

const app = getApps().length ? getApp() : initializeApp({
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e" });
const auth = getAuth(app), db = getFirestore(app);
const id = new URLSearchParams(location.search).get('id') || 'demo_campaign';
const $ = (x) => document.getElementById(x);
const q = encodeURIComponent(id);
document.getElementById('back').href = 'story.html?id=' + q;
window.showToast = (m) => { const t = $('toast'); t.textContent = m; t.style.opacity = '1'; setTimeout(() => t.style.opacity = '0', 3500); };
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MAKE = [
    ['fa-dragon', 'Creature', 'Stat block, picture and lore', 'beasts.html', 'new-creature'],
    ['fa-user-secret', 'Character (NPC)', 'Allies, villains and townsfolk', 'npcs.html', 'new-npc'],
    ['fa-shield-halved', 'Item or Artifact', 'Weapons, armor and wonders', 'gear_artifacts.html', 'new-item'],
    ['fa-wand-magic-sparkles', 'Spell', 'Spells and special moves', 'script_codex.html', 'new-spell'],
    ['fa-dna', 'People (Race)', 'Traits, speed, size', 'lineages.html', 'new-people'],
    ['fa-user-ninja', 'Calling (Class)', 'Features and subclasses', 'vocations.html', 'new-calling'],
    ['fa-scroll', 'Background', 'Skills and flavour tables', 'backgrounds.html', 'new-background'],
    ['fa-skull-crossbones', 'Encounter', 'Pick creatures, see how hard the fight is', 'encounter-builder.html', ''],
    ['fa-calendar-check', 'Session or Handout', 'Schedule a game, hand the party a letter', 'sessions.html', ''],
    ['fa-map-location-dot', 'Landmark', 'Places in your world', 'landmarks.html', 'new-landmark'],
    ['fa-book-skull', 'World Lore', 'Your own illustrated book', 'worldlore.html', ''],
    ['fa-book', "Player's Handbook", 'Your rules, your way', 'howtoplay.html', ''],
    ['fa-book-bookmark', "DM's Guide", 'Notes only you can open', 'Dmsguide.html', '']
];
$('make').innerHTML = MAKE.map(([ic, t, s, page, d]) => `<a class="ws-card" href="${page}?id=${q}${d ? '&do=' + d : ''}"><i class="fa-solid ${ic}"></i><b>${t}</b><small>${s}</small></a>`).join('');

let packs = [];
function showPacks() {
    const f = $('pq').value.trim().toLowerCase();
    const rows = packs.filter(p => !p.isDeleted && (!f || `${p.name} ${p.description} ${p.authorName}`.toLowerCase().includes(f)));
    $('pstatus').textContent = rows.length ? `${rows.length} pack${rows.length > 1 ? 's' : ''}` : 'No packs found.';
    $('packs').innerHTML = rows.map(p => `<div class="ws-card"><b>${esc(p.name)}</b><small>by ${esc(p.authorName || 'a traveler')} · ${getTotalItems(p)} entries${p.isPrivate ? ' · private' : ''}</small><small>${esc((p.description || '').slice(0, 120))}</small><button data-p="${esc(p.id)}">Add to this campaign</button></div>`).join('');
}
$('pq').addEventListener('input', showPacks);
$('packs').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const p = packs.find(x => x.id === b.dataset.p); if (!p || !confirm(`Add "${p.name}" to this campaign?`)) return;
    b.disabled = true; b.textContent = 'Adding...';
    try { await injectPackIntoCampaign(db, id, p); b.textContent = 'Added'; window.showToast('Pack added. Look for the new entries in your books.'); }
    catch (err) { console.error(err); b.disabled = false; b.textContent = 'Add to this campaign'; window.showToast('Could not add that pack.'); }
});

onAuthStateChanged(auth, async (u) => {
    let isDM = false;
    if (u) try { const c = (await getDoc(doc(db, 'campaigns', id))).data() || {}; isDM = c.dmId === u.uid || (c.coDmIds || []).includes(u.uid); } catch (e) {}
    $('denied').hidden = isDM; $('tools').hidden = !isDM;
    if (!isDM) return;
    packs = await fetchAllPacks(db, u); showPacks();
});
