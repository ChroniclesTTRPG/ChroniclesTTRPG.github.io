import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { sessionIcs } from "../../../assets/sessions-core.js";
import { getFirestore, getDoc, doc, collection, addDoc, updateDoc, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const app = getApps().length ? getApp() : initializeApp({
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e" });
const auth = getAuth(app), db = getFirestore(app);
const id = new URLSearchParams(location.search).get('id') || 'demo_campaign';
const $ = (x) => document.getElementById(x);
$('back').href = 'story.html?id=' + encodeURIComponent(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m) => { const t = $('toast'); t.textContent = m; t.style.opacity = '1'; setTimeout(() => t.style.opacity = '0', 3000); };
const col = (n) => collection(db, 'artifacts', id, 'public', 'data', n);
const ref = (n, d) => doc(db, 'artifacts', id, 'public', 'data', n, d);
const ANSWERS = [['yes', 'Going'], ['maybe', 'Maybe'], ['no', "Can't make it"]];
let campaignName = '', me = null, myName = 'A traveler', isDM = false, sessions = [], handouts = [];

const fmt = (w) => { const d = new Date(w); return isNaN(d) ? w : d.toLocaleString([], { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
const nowLocal = () => { const d = new Date(Date.now() - 6 * 36e5); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }; // a session stays "upcoming" for 6 hours

function sessionCard(s) {
    const r = s.rsvps || {}, mine = r[me.uid]?.answer;
    const who = (a) => Object.values(r).filter(x => x.answer === a).map(x => esc(x.name)).join(', ') || '—';
    return `<div class="card" data-id="${esc(s.id)}"><h3>${esc(s.title)}</h3><div class="meta">${esc(fmt(s.when))}${s.where ? ' · ' + esc(s.where) : ''}</div>
        ${s.notes ? `<div class="body">${esc(s.notes)}</div>` : ''}
        <div class="rsvp" role="group" aria-label="Will you come?">${ANSWERS.map(([k, l]) => `<button data-rsvp="${k}" class="${mine === k ? 'on' : ''}" aria-pressed="${mine === k}">${l}</button>`).join('')}</div>
        <div class="tally">${ANSWERS.map(([k, l]) => `<div><b>${l}:</b> ${who(k)}</div>`).join('')}</div>
        <div class="dm"><button data-ics>Add to calendar</button>${isDM ? '<button data-del-s>Cancel session</button>' : ''}</div></div>`;
}
function handoutCard(h) {
    const img = /^https:\/\//.test(h.img || '') ? `<img src="${esc(h.img)}" alt="${esc(h.title)}">` : '';
    return `<div class="card" data-id="${esc(h.id)}"><h3>${esc(h.title)}${isDM && !h.revealed ? '<span class="tag">hidden</span>' : ''}</h3>${img}${h.body ? `<div class="body">${esc(h.body)}</div>` : ''}
        ${isDM ? `<div class="dm"><button data-toggle-h>${h.revealed ? 'Hide from players' : 'Reveal to players'}</button><button data-del-h>Delete</button></div>` : ''}</div>`;
}
function render() {
    const cut = nowLocal(), up = sessions.filter(s => s.when >= cut).sort((a, b) => a.when.localeCompare(b.when)), past = sessions.filter(s => s.when < cut).sort((a, b) => b.when.localeCompare(a.when));
    $('s-list').innerHTML = up.map(sessionCard).join(''); $('s-empty').textContent = up.length ? '' : 'No session is scheduled yet.';
    $('s-past').innerHTML = past.map(sessionCard).join(''); $('s-past-box').hidden = !past.length;
    const hs = handouts.filter(h => isDM || h.revealed).sort((a, b) => (b.at || 0) - (a.at || 0));
    $('h-list').innerHTML = hs.map(handoutCard).join(''); $('h-empty').textContent = hs.length ? '' : 'Nothing has been handed across yet.';
}
const wrap = (fn) => async (e) => { try { await fn(e); } catch (err) { console.error(err); toast('That did not save. Try again.'); } };

document.addEventListener('click', wrap(async (e) => {
    const card = e.target.closest('.card[data-id]'); if (!card) return; const cid = card.dataset.id;
    const rs = e.target.closest('[data-rsvp]');
    if (rs) return updateDoc(ref('sessions', cid), { ['rsvps.' + me.uid]: { name: myName, answer: rs.dataset.rsvp } });
    if (e.target.closest('[data-ics]')) {
        const s = sessions.find(x => x.id === cid), a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([sessionIcs(s, campaignName)], { type: 'text/calendar' }));
        a.download = (s.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'session') + '.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); return;
    }
    if (!isDM) return;
    if (e.target.closest('[data-del-s]') && confirm('Cancel this session?')) return deleteDoc(ref('sessions', cid));
    if (e.target.closest('[data-del-h]') && confirm('Delete this handout?')) return deleteDoc(ref('handouts', cid));
    if (e.target.closest('[data-toggle-h]')) return updateDoc(ref('handouts', cid), { revealed: !handouts.find(h => h.id === cid)?.revealed });
}));
$('s-form').addEventListener('submit', wrap(async (e) => {
    e.preventDefault();
    await addDoc(col('sessions'), { title: $('s-title').value.trim(), when: $('s-when').value, where: $('s-where').value.trim(), notes: $('s-notes').value.trim(), rsvps: {}, createdBy: me.uid });
    e.target.reset(); toast('Session scheduled.');
}));
$('h-form').addEventListener('submit', wrap(async (e) => {
    e.preventDefault();
    const img = $('h-img').value.trim(); if (img && !/^https:\/\//.test(img)) return toast('Picture links must start with https://');
    await addDoc(col('handouts'), { title: $('h-title').value.trim(), body: $('h-body').value.trim(), img, revealed: $('h-show').checked, at: Date.now() });
    e.target.reset(); toast('Handout added.');
}));

onAuthStateChanged(auth, async (u) => {
    if (!u) return $('s-empty').textContent = 'Please sign in first.';
    me = u; myName = u.displayName || 'A traveler';
    try { myName = (await getDoc(doc(db, 'users', u.uid))).data()?.username || myName; } catch (e) {}
    try { const c = (await getDoc(doc(db, 'campaigns', id))).data() || {}; campaignName = c.name || ''; isDM = c.dmId === u.uid || (c.coDmIds || []).includes(u.uid); } catch (e) {}
    $('s-form').hidden = $('h-form').hidden = !isDM;
    const watch = (n, set) => onSnapshot(col(n), (snap) => { set(snap.docs.map(d => ({ ...d.data(), id: d.id }))); render(); }, (err) => { console.warn(n, err.code); $('s-empty').textContent = 'Could not load this page.'; });
    watch('sessions', (r) => sessions = r); watch('handouts', (r) => handouts = r);
});
