// Communications: The Tavern (everyone), Halls (one channel per campaign: players + DM) and Whispers (private 1:1).
// Safety: every message goes through chat-safety.js, minors can only whisper campaign-supervised contacts,
// anyone can report or block, and the site admin reviews reports (which carry a text snapshot, so private chats stay private).
import { getApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, doc, onSnapshot, addDoc, setDoc, updateDoc, getDoc, getDocs, deleteDoc, query, where, orderBy, limit, arrayUnion } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { screen, contactAllowed } from "./chat-safety.js";

const ADMIN = 'admin@chronicles.com';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m) => window.showToast?.(m);
const hhmm = (t) => new Date(t || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

let db, auth, me = null;
let tavern = [], convs = [], halls = [], hallMsgs = [], dmMsgs = [];
const view = { hall: null, conv: null };
const unsubs = {};
const sub = (key, fn) => { unsubs[key]?.(); unsubs[key] = fn; };
const isAdmin = () => auth?.currentUser?.email === ADMIN;
const kid = () => me?.ageCategory !== '17_plus';
const blocked = (uid) => (me?.blockedUsers || []).includes(uid);
const seenKey = () => `chronicles:dmseen:${me?.uid}`;
const seen = () => { try { return JSON.parse(localStorage.getItem(seenKey()) || '{}'); } catch (e) { return {}; } };
const markSeen = (id, t) => { try { localStorage.setItem(seenKey(), JSON.stringify({ ...seen(), [id]: t })); } catch (e) { /* optional */ } };

function setup() {
    if (db) return true;
    try { const app = getApp(); db = getFirestore(app); auth = getAuth(app); } catch (e) { return false; }
    return true;
}

// ---------- posting (shared): filter, rate limit, write ----------
const sent = [];
function mayPost(text) {
    const now = Date.now();
    while (sent.length && now - sent[0].t > 10000) sent.shift();
    if (me.isBanned) return toast('You are banished. Action denied.'), false;
    if (me.mutedUntil > now) return toast(`You are silenced for ${Math.ceil((me.mutedUntil - now) / 60000)} more minutes.`), false;
    if (sent.length >= 5) return toast('You are speaking too quickly. Please wait a moment.'), false;
    if (sent.at(-1)?.text === text) return toast('Do not repeat yourself, traveler.'), false;
    sent.push({ t: now, text });
    return true;
}

async function post(pathParts, input, extra = {}, rewrite) {
    if (!window.requirePersistentIdentity?.() || !me) return null;
    const r = screen(input.value);
    if (!r.ok) return toast(r.reason), null;
    const out = rewrite ? rewrite(r.text) : { text: r.text };
    if (!mayPost(out.text)) return null;
    const msg = { authorId: me.uid, authorName: me.username || 'Traveler', text: out.text, timestamp: Date.now(), ...extra, ...(out.extra || {}) };
    try {
        await addDoc(collection(db, ...pathParts), msg);
        input.value = '';
        if (r.masked) toast('Some words were hidden to keep chat friendly.');
        return msg;
    } catch (e) { console.error('Message failed:', e); toast('Message failed to send.'); return null; }
}

// ---------- rendering ----------
function msgHtml(m, { canMod, hall }) {
    const mine = m.authorId === me.uid;
    const name = esc(m.authorName || 'Traveler');
    const mention = new RegExp(`@${esc(me.username || '\u0000').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    const body = esc(m.text).replace(mention, (x) => `<mark class="cm-mention">${x}</mark>`);
    const acts = [
        !mine && `<button data-act="report" title="Report"><i class="fa-solid fa-flag"></i></button>`,
        !mine && `<button data-act="block" title="Block ${name}"><i class="fa-solid fa-ban"></i></button>`,
        hall && canMod && `<button data-act="pin" title="${m.pinned ? 'Unpin' : 'Pin'}"><i class="fa-solid fa-thumbtack"></i></button>`,
        (mine || canMod) && `<button data-act="delete" title="Delete"><i class="fa-solid fa-trash"></i></button>`
    ].filter(Boolean).join('');
    return `<div class="cm ${mine ? 'mine' : ''} ${esc(m.kind || '')}" data-id="${esc(m.id)}" data-uid="${esc(m.authorId)}" data-name="${name}">
        <div class="cm-head"><strong>${name}</strong>${m.role === 'dm' ? '<span class="cm-tag">DM</span>' : ''}${m.pinned ? '<i class="fa-solid fa-thumbtack cm-pin"></i>' : ''}<span class="cm-time">${hhmm(m.timestamp)}</span><span class="cm-acts">${acts}</span></div>
        <p class="cm-body">${body}</p></div>`;
}

function paint(el, msgs, opts, empty) {
    if (!el) return;
    const stick = el.scrollTop + el.clientHeight >= el.scrollHeight - 80;
    let day = '';
    const html = msgs.map((m) => {
        const d = new Date(m.timestamp || 0).toDateString();
        const sep = d !== day ? `<div class="cm-day">${d === new Date().toDateString() ? 'Today' : esc(d)}</div>` : '';
        day = d;
        return sep + msgHtml(m, opts);
    }).join('');
    el.innerHTML = html || `<p class="text-center text-gray-500 text-xs italic">${empty}</p>`;
    if (stick) el.scrollTop = el.scrollHeight;
}

const visible = (msgs) => msgs.filter((m) => !blocked(m.authorId));

// ---------- tabs ----------
const VIEWS = ['global', 'halls', 'hall', 'dms', 'active-dm', 'reports'];
window.switchChatTab = (tab) => {
    const show = tab === 'halls' ? (view.hall ? 'hall' : 'halls') : tab === 'dms' ? (view.conv ? 'active-dm' : 'dms') : tab;
    VIEWS.forEach((v) => $(`chat-view-${v}`)?.classList.toggle('hidden', v !== show));
    ['global', 'halls', 'dms', 'reports'].forEach((t) => $(`chat-tab-${t}`)?.classList.toggle('active', t === tab));
    if (tab === 'halls' && !view.hall) renderHalls();
    if (show === 'active-dm') markSeen(view.conv.id, Date.now()), renderConvs();
};

// ---------- The Tavern ----------
window.renderGlobalChat = () => {
    const q = $('global-search-input')?.value.trim().toLowerCase() || '';
    const list = visible(tavern).filter((m) => !q || `${m.authorName} ${m.text}`.toLowerCase().includes(q));
    const note = $('chat-safe-note');
    if (note && me) note.textContent = kid() ? 'Safe mode: language is filtered, links are blocked, and you can only whisper people from your campaigns.' : 'Keep it friendly. Language is filtered and links are blocked. Use the flag to report anything wrong.';
    paint($('global-chat-messages'), list, { canMod: isAdmin() }, 'No messages yet. Say hello!');
};

window.initGlobalChat = () => {
    if (!setup() || !auth.currentUser || auth.currentUser.isAnonymous) return;
    const uid = auth.currentUser.uid;
    sub('me', onSnapshot(doc(db, 'users', uid), (s) => {
        me = { uid, ...s.data() };
        window.renderGlobalChat(); renderConvs(); renderHalls();
        if (!unsubs.tavern) startTavern();
    }, (e) => console.warn('Chat profile unavailable:', e.code)));
    ['global-chat-input', 'active-dm-input', 'hall-input'].forEach((id) => {
        const el = $(id);
        if (el && !el.dataset.bound) { el.dataset.bound = 1; el.maxLength = 500; el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ({ 'global-chat-input': window.sendGlobalMessage, 'active-dm-input': window.sendDirectMessage, 'hall-input': window.sendHallMessage })[id](); } }); }
    });
    $('dm-search-input')?.addEventListener('input', renderConvs);
};

function startTavern() {
    sub('tavern', onSnapshot(query(collection(db, 'global_chat'), orderBy('timestamp', 'desc'), limit(100)), (s) => {
        tavern = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.timestamp - b.timestamp);
        window.globalMessages = tavern;
        window.renderGlobalChat();
    }, (e) => { console.warn('Tavern unavailable:', e.code); if (e.code === 'permission-denied' && !window.__chatWarned) { window.__chatWarned = true; toast('Community chat is unavailable. The site owner may need to redeploy firestore.rules.'); } }));
}

window.sendGlobalMessage = () => post(['global_chat'], $('global-chat-input'));

window.clearGlobalChat = async () => {
    if (!isAdmin() || !confirm('Delete the loaded Tavern messages for everyone?')) return;
    await Promise.all(tavern.map((m) => deleteDoc(doc(db, 'global_chat', m.id)))).catch((e) => toast('Could not clear chat.'));
};

// ---------- Halls (campaign channels) ----------
async function loadHalls() {
    if (!me) return;
    const ids = new Set(me.joinedCampaigns || []);
    const found = new Map();
    try {
        (await getDocs(query(collection(db, 'campaigns'), where('dmId', '==', me.uid)))).forEach((d) => found.set(d.id, d.data()));
        await Promise.all([...ids].filter((id) => !found.has(id)).map(async (id) => { const d = await getDoc(doc(db, 'campaigns', id)); if (d.exists()) found.set(id, d.data()); }));
    } catch (e) { console.warn('Halls unavailable:', e.code); }
    halls = [...found].map(([id, c]) => ({ id, name: c.name || 'Realm', dmId: c.dmId, coDmIds: c.coDmIds || [] }));
    renderHalls();
}
const isHallDm = (h) => h && (h.dmId === me.uid || h.coDmIds.includes(me.uid));

function renderHalls() {
    const el = $('halls-list');
    if (!el || !me) return;
    if (!halls.length && !el.dataset.loaded) { el.dataset.loaded = 1; loadHalls(); }
    el.innerHTML = halls.map((h) => `<button class="cm-row" data-hall="${esc(h.id)}"><i class="fa-solid fa-dungeon"></i><span><b>${esc(h.name)}</b><small>${isHallDm(h) ? 'You are the DM' : 'Party channel'}</small></span></button>`).join('')
        || '<p class="text-center text-gray-500 text-xs italic p-6">Join or create a realm to chat with your party here.</p>';
}

window.openHall = (id) => {
    const h = halls.find((x) => x.id === id);
    if (!h) return;
    view.hall = h;
    $('hall-title').textContent = h.name;
    $('hall-announce-wrap').classList.toggle('hidden', !isHallDm(h));
    hallMsgs = [];
    window.switchChatTab('halls');
    sub('hall', onSnapshot(query(collection(db, 'campaigns', id, 'chat'), orderBy('timestamp', 'desc'), limit(100)), (s) => {
        hallMsgs = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.timestamp - b.timestamp);
        renderHall();
    }, (e) => { console.warn('Hall unavailable:', e.code); toast('You cannot open this hall.'); }));
};
window.closeHall = () => { unsubs.hall?.(); delete unsubs.hall; view.hall = null; window.switchChatTab('halls'); };

function renderHall() {
    if (!view.hall) return;
    const list = visible(hallMsgs);
    const pin = [...list].reverse().find((m) => m.pinned);
    const pinEl = $('hall-pin');
    pinEl.classList.toggle('hidden', !pin);
    if (pin) pinEl.innerHTML = `<i class="fa-solid fa-thumbtack"></i> <b>${esc(pin.authorName)}:</b> ${esc(pin.text)}`;
    paint($('hall-messages'), list, { canMod: isHallDm(view.hall) || isAdmin(), hall: true }, 'Quiet in here. Start the conversation!');
}

// "/roll 2d6+3" posts a dice result; "/me waves" posts an emote.
function command(text) {
    const roll = text.match(/^\/r(?:oll)?\s+(\d{0,2})d(\d{1,4})\s*([+-]\s*\d{1,3})?$/i);
    if (roll) {
        const n = Math.min(20, parseInt(roll[1] || '1', 10) || 1), sides = Math.max(2, parseInt(roll[2], 10)), mod = parseInt((roll[3] || '0').replace(/\s/g, ''), 10);
        const dice = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * sides));
        const total = dice.reduce((a, b) => a + b, 0) + mod;
        return { text: `rolled ${n}d${sides}${mod ? (mod > 0 ? '+' : '') + mod : ''}: [${dice.join(', ')}] = ${total}`, extra: { kind: 'roll' } };
    }
    return null;
}

window.sendHallMessage = () => {
    const h = view.hall, input = $('hall-input');
    if (!h) return;
    const announce = isHallDm(h) && $('hall-announce').checked;
    const extra = { role: isHallDm(h) ? 'dm' : 'player', ...(announce ? { kind: 'announce' } : {}) };
    return post(['campaigns', h.id, 'chat'], input, extra, (t) => command(t) || { text: t });
};

// ---------- Whispers (private 1:1) ----------
const convId = (a, b) => [a, b].sort().join('_');
const otherOf = (c) => c.members.find((u) => u !== me.uid);

function renderConvs() {
    const el = $('dm-contacts-list');
    if (!el || !me) return;
    const q = $('dm-search-input')?.value.trim().toLowerCase() || '';
    const sn = seen();
    const mine = convs.filter((c) => c.lastAt && !blocked(otherOf(c)));
    const unread = mine.filter((c) => c.lastSender !== me.uid && c.lastAt > (sn[c.id] || 0));
    $('dm-tab-badge')?.classList.toggle('hidden', !unread.length);
    $('global-unread-badge')?.classList.toggle('hidden', !unread.length);
    el.innerHTML = mine.filter((c) => !q || (c.names?.[otherOf(c)] || '').toLowerCase().includes(q)).map((c) => {
        const o = otherOf(c), dot = unread.includes(c) ? '<span class="cm-dot"></span>' : '';
        return `<button class="cm-row" data-conv="${esc(c.id)}" data-uid="${esc(o)}" data-name="${esc(c.names?.[o] || 'Traveler')}"><i class="fa-solid fa-user"></i><span><b>${esc(c.names?.[o] || 'Traveler')}</b><small>${esc(c.lastText || '')}</small></span>${dot}</button>`;
    }).join('') || '<p class="text-center text-gray-500 text-xs italic p-6">No whispers yet. Tap <b>New Whisper</b> to message someone from your campaigns.</p>';
}

window.initDirectMessaging = () => {
    if (!setup() || !auth.currentUser || auth.currentUser.isAnonymous) return;
    sub('convs', onSnapshot(query(collection(db, 'dms'), where('members', 'array-contains', auth.currentUser.uid)), (s) => {
        convs = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
        renderConvs();
    }, (e) => console.warn('Whispers unavailable:', e.code)));
};

// Looks the other person up and applies the kid-safety contact rules.
async function checkContact(uid) {
    const o = (await getDoc(doc(db, 'users', uid))).data();
    if (!o) return { ok: false, reason: 'That traveler could not be found.' };
    const other = { uid, ...o };
    const mineIds = new Set(me.joinedCampaigns || []), theirs = new Set(o.joinedCampaigns || []);
    if (!halls.length) await loadHalls();
    const dmLink = halls.some((h) => (h.dmId === uid || h.coDmIds.includes(uid))) || halls.some((h) => isHallDm(h) && theirs.has(h.id));
    const sharedCampaign = [...mineIds].some((id) => theirs.has(id));
    return contactAllowed(me, other, { dmLink, sharedCampaign })
        ? { ok: true, name: o.username || 'Traveler' }
        : { ok: false, reason: kid() || other.ageCategory !== '17_plus' ? 'For safety, you can only whisper people in your campaigns.' : 'You cannot message this person.' };
}

window.openWhisper = async (uid, name) => {
    if (!window.requirePersistentIdentity?.() || !me || uid === me.uid) return;
    const c = await checkContact(uid).catch(() => ({ ok: false, reason: 'Could not check this contact.' }));
    if (!c.ok) return toast(c.reason);
    const id = convId(me.uid, uid), title = name || c.name;
    try {
        await setDoc(doc(db, 'dms', id), { members: [me.uid, uid], names: { [me.uid]: me.username || 'Traveler', [uid]: title } }, { merge: true });
    } catch (e) { console.error(e); return toast('Could not open this whisper.'); }
    view.conv = { id, uid, name: title };
    window.activeChatTargetId = uid; window.activeChatTargetName = title;
    $('chat-contact-modal')?.classList.add('hidden');
    $('global-chat-panel').classList.add('open');
    $('active-dm-name').textContent = title;
    $('active-dm-tools').innerHTML = `<button data-act="addfriend" title="Add friend" class="text-gray-500 hover:text-gold"><i class="fa-solid fa-user-plus"></i></button><button data-act="blockconv" title="Block" class="text-gray-500 hover:text-blood"><i class="fa-solid fa-ban"></i></button>`;
    dmMsgs = [];
    window.switchChatTab('dms');
    sub('dm', onSnapshot(query(collection(db, 'dms', id, 'messages'), orderBy('timestamp', 'desc'), limit(100)), (s) => {
        dmMsgs = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.timestamp - b.timestamp);
        window.renderActiveDM();
        markSeen(id, Date.now());
    }, (e) => console.warn('Whisper unavailable:', e.code)));
};
window.openDirectMessage = (uid, name) => window.openWhisper(uid, name);

window.closeActiveDM = () => { unsubs.dm?.(); delete unsubs.dm; view.conv = null; window.activeChatTargetId = null; window.switchChatTab('dms'); };

window.renderActiveDM = () => {
    if (!view.conv) return;
    const q = $('dm-search-message-input')?.value.trim().toLowerCase() || '';
    paint($('active-dm-messages'), visible(dmMsgs).filter((m) => !q || m.text.toLowerCase().includes(q)), { canMod: false }, 'Say something kind to start the conversation.');
};

window.sendDirectMessage = async () => {
    const c = view.conv;
    if (!c) return;
    if (blocked(c.uid)) return toast('You have blocked this traveler.');
    const m = await post(['dms', c.id, 'messages'], $('active-dm-input'));
    if (m) updateDoc(doc(db, 'dms', c.id), { lastAt: m.timestamp, lastText: m.text.slice(0, 60), lastSender: me.uid }).catch((e) => console.warn(e));
};

// "New Whisper" picker: friends and people from your campaigns, filtered by the contact rules.
window.openCreateGroupModal = window.openNewWhisper = async () => {
    if (!window.requirePersistentIdentity?.() || !me) return;
    let modal = $('chat-contact-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'chat-contact-modal';
        modal.className = 'modal-overlay hidden';
        modal.style.zIndex = 1100;
        modal.innerHTML = `<div class="parchment-bg rounded-lg max-w-sm w-full p-6 shadow-2xl border-2 border-gold relative"><button class="absolute top-2 right-3 text-gray-500 hover:text-blood text-xl" aria-label="Close" onclick="this.closest('.modal-overlay').classList.add('hidden')"><i class="fa-solid fa-xmark"></i></button>
            <h2 class="font-heading text-xl font-bold text-ink mb-1">New Whisper</h2><p class="text-[10px] text-gray-600 font-serif italic mb-3" id="chat-contact-note"></p><div id="chat-contact-list" class="max-h-64 overflow-y-auto space-y-1"></div></div>`;
        document.body.appendChild(modal);
        modal.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) window.openWhisper(b.dataset.pick, b.dataset.name); });
    }
    $('chat-contact-note').textContent = kid() ? 'For your safety, you can whisper your DMs and party members.' : 'Friends and people from your campaigns.';
    const list = $('chat-contact-list');
    list.innerHTML = '<p class="text-xs italic text-gray-600">Looking for people...</p>';
    modal.classList.remove('hidden');
    await loadHalls();
    const cand = new Map();
    (me.friends || []).forEach((f) => { const u = typeof f === 'string' ? f : f?.uid; if (u) cand.set(u, typeof f === 'string' ? 'Traveler' : f.username); });
    try {
        for (const h of halls) {
            [h.dmId, ...h.coDmIds].forEach((u) => cand.set(u, cand.get(u) || ''));
            (await getDocs(query(collection(db, 'users'), where('joinedCampaigns', 'array-contains', h.id), limit(40)))).forEach((d) => cand.set(d.id, d.data().username || cand.get(d.id)));
        }
    } catch (e) { console.warn('Contact lookup failed:', e.code); }
    cand.delete(me.uid);
    const rows = [];
    for (const [uid, nm] of cand) { const c = await checkContact(uid).catch(() => ({ ok: false })); if (c.ok) rows.push(`<button class="cm-row" data-pick="${esc(uid)}" data-name="${esc(nm || c.name)}"><i class="fa-solid fa-user"></i><span><b>${esc(nm || c.name)}</b></span></button>`); }
    list.innerHTML = rows.join('') || '<p class="text-xs italic text-gray-600">No one you can whisper yet. Join a campaign first.</p>';
};

// ---------- reports, blocking, deleting, pinning ----------
function msgContext(btn) {
    const row = btn.closest('.cm'), box = row?.parentElement;
    const src = box?.id === 'global-chat-messages' ? 'tavern' : box?.id === 'hall-messages' ? 'hall' : 'dm';
    const list = src === 'tavern' ? tavern : src === 'hall' ? hallMsgs : dmMsgs;
    const m = list.find((x) => x.id === row?.dataset.id);
    const path = src === 'tavern' ? ['global_chat', row?.dataset.id] : src === 'hall' ? ['campaigns', view.hall?.id, 'chat', row?.dataset.id] : ['dms', view.conv?.id, 'messages', row?.dataset.id];
    return { src, m, path };
}

async function blockUser(uid, name) {
    if (!confirm(`Block ${name}? You will no longer see their messages or be able to whisper each other.`)) return;
    try { await updateDoc(doc(db, 'users', me.uid), { blockedUsers: arrayUnion(uid) }); toast(`${name} is blocked.`); if (view.conv?.uid === uid) window.closeActiveDM(); }
    catch (e) { toast('Could not block this traveler.'); }
}

function reportDialog(ctx) {
    document.getElementById('chat-report-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'chat-report-modal'; modal.className = 'modal-overlay'; modal.style.zIndex = 1200;
    modal.innerHTML = `<div class="parchment-bg rounded-lg max-w-sm w-full p-6 shadow-2xl border-2 border-blood relative">
        <h2 class="font-heading text-xl font-bold text-blood mb-1">Report Message</h2><p class="text-xs font-serif italic text-ink mb-3">"${esc((ctx.m?.text || '').slice(0, 120))}"</p>
        <select id="rp-reason" class="w-full mb-2 p-2 rounded border border-gray-400 bg-white/60 text-ink text-sm"><option>Bad language</option><option>Bullying or harassment</option><option>Asking for personal information</option><option>Unsafe or adult content</option><option>Spam</option><option>Something else</option></select>
        <input id="rp-note" maxlength="200" class="w-full mb-2 p-2 rounded border border-gray-400 bg-white/60 text-ink text-sm" placeholder="Anything else we should know? (optional)">
        <label class="flex items-center gap-2 text-xs text-ink mb-4"><input type="checkbox" id="rp-block" checked> Also block this person</label>
        <div class="flex gap-2"><button class="fantasy-btn-alt flex-1 py-2 rounded text-xs" id="rp-cancel">Cancel</button><button class="fantasy-btn flex-1 py-2 rounded text-xs" id="rp-send">Send Report</button></div></div>`;
    document.body.appendChild(modal);
    $('rp-cancel').onclick = () => modal.remove();
    $('rp-send').onclick = async () => {
        try {
            await addDoc(collection(db, 'reports'), { reporterId: me.uid, reporterName: me.username || 'Traveler', targetId: ctx.m.authorId, targetName: ctx.m.authorName || 'Traveler', text: ctx.m.text.slice(0, 500), source: ctx.src, ref: ctx.path.join('/'), reason: $('rp-reason').value, note: $('rp-note').value.slice(0, 200), timestamp: Date.now(), status: 'open' });
            if ($('rp-block').checked) await updateDoc(doc(db, 'users', me.uid), { blockedUsers: arrayUnion(ctx.m.authorId) });
            toast('Report sent. Thank you for keeping the realm safe.');
        } catch (e) { console.error(e); toast('Could not send the report.'); }
        modal.remove();
    };
}

$('global-chat-panel')?.addEventListener('click', async (e) => {
    const hall = e.target.closest('[data-hall]'), conv = e.target.closest('[data-conv]'), act = e.target.closest('[data-act]');
    if (hall) return window.openHall(hall.dataset.hall);
    if (conv) return window.openWhisper(conv.dataset.uid, conv.dataset.name);
    if (!act) return;
    if (act.dataset.act === 'addfriend') return window.sendFriendRequestFromModal?.();
    if (act.dataset.act === 'blockconv') return blockUser(view.conv.uid, view.conv.name);
    const ctx = msgContext(act);
    if (!ctx.m) return;
    const a = act.dataset.act;
    if (a === 'report') reportDialog(ctx);
    else if (a === 'block') blockUser(ctx.m.authorId, ctx.m.authorName || 'Traveler');
    else if (a === 'delete' && confirm('Delete this message?')) deleteDoc(doc(db, ...ctx.path)).catch(() => toast('Could not delete that message.'));
    else if (a === 'pin') updateDoc(doc(db, ...ctx.path), { pinned: !ctx.m.pinned }).catch(() => toast('Could not pin that message.'));
});

// Used by the Shared World discussion: report a message by author + text snapshot + document path.
window.promptReportUser = (authorId, authorName, text, ref = '') => {
    if (!setup() || !me) return;
    if (authorId === me.uid) return;
    reportDialog({ src: 'codex', m: { authorId, authorName, text }, path: ref ? ref.split('/') : [] });
};

// ---------- admin report queue ----------
window.initAdminReports = () => {
    if (!setup() || !isAdmin()) return;
    sub('reports', onSnapshot(query(collection(db, 'reports'), orderBy('timestamp', 'desc'), limit(50)), (s) => {
        const open = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => r.status === 'open');
        $('report-tab-badge')?.classList.toggle('hidden', !open.length);
        $('reports-list-container').innerHTML = open.map((r) => `<div class="cm" data-report="${esc(r.id)}"><div class="cm-head"><strong>${esc(r.reason)}</strong><span class="cm-time">${esc(r.source)} · ${hhmm(r.timestamp)}</span></div>
            <p class="cm-body"><b>${esc(r.reporterName)}</b> reported <b>${esc(r.targetName)}</b>:<br>"${esc(r.text)}"${r.note ? `<br><i>${esc(r.note)}</i>` : ''}</p>
            <div class="cm-admin"><button data-ra="dismiss">Dismiss</button><button data-ra="delete">Delete message</button><button data-ra="mute">Mute 1h</button><button data-ra="ban" class="bad">Ban</button></div></div>`).join('') || '<p class="text-center text-gray-500 text-xs italic">No open reports.</p>';
        $('reports-list-container').onclick = async (ev) => {
            const b = ev.target.closest('[data-ra]'), card = b?.closest('[data-report]');
            const r = open.find((x) => x.id === card?.dataset.report);
            if (!r) return;
            try {
                if (b.dataset.ra === 'delete') await deleteDoc(doc(db, ...r.ref.split('/')));
                if (b.dataset.ra === 'mute') await updateDoc(doc(db, 'users', r.targetId), { mutedUntil: Date.now() + 3600000 });
                if (b.dataset.ra === 'ban') { if (!confirm(`Ban ${r.targetName}?`)) return; await updateDoc(doc(db, 'users', r.targetId), { isBanned: true }); }
                await updateDoc(doc(db, 'reports', r.id), { status: 'resolved', action: b.dataset.ra });
            } catch (err) { console.error(err); toast('Action failed (the message may already be gone).'); if (b.dataset.ra === 'delete') await updateDoc(doc(db, 'reports', r.id), { status: 'resolved' }).catch(() => {}); }
        };
    }, (e) => console.warn('Reports unavailable:', e.code)));
};
