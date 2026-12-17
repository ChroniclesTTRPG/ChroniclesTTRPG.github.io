// The campaign's front door: closed book -> opens -> prologue + table of contents for every tool in the campaign.
import { getApps, getApp, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, collection, writeBatch } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { getSystem } from "../../../assets/systems.js";

const id = new URLSearchParams(location.search).get('id') || new URLSearchParams(location.search).get('campaignId');
const $ = (i) => document.getElementById(i);
const STYLES = { dungeon: 'Dungeon Crawl', epic: "Epic Hero's Quest", hexcrawl: 'Hexcrawl / Sandbox', intrigue: 'Political Intrigue', mystery: 'Mystery / Investigation' };
const SEEN = `chr_book_open_${id}`;

// Every campaign tool, grouped like the chapters of a book. dm:true entries are shown to the DM only.
const CHAPTERS = [
    { n: 'I', t: 'The World', s: 'Write the lore everyone will read.', e: [
        ['worldlore.html', 'fa-globe', 'World Lore', 'Histories, gods, nations and secrets'],
        ['landmarks.html', 'fa-map-location-dot', 'Landmarks', 'Places worth a journey'],
        ['maps.html', 'fa-map', 'Maps', 'Charts of the lands'],
        ['archive.html', 'fa-vault', 'The Library', 'Tomes, journals and found writings']] },
    { n: 'II', t: 'The Peoples', s: 'Your homebrew: who can walk this world.', e: [
        ['lineages.html', 'fa-dna', 'Lineages', 'The peoples of this realm'],
        ['vocations.html', 'fa-user-ninja', 'Vocations', 'Classes, callings and paths'],
        ['backgrounds.html', 'fa-scroll', 'Backgrounds', 'Where a hero came from'],
        ['script_codex.html', 'fa-wand-magic-sparkles', 'Script Codex', 'Share and borrow homebrew packs']] },
    { n: 'III', t: 'The Company', s: 'Everyone in the story.', e: [
        ['characters.html', 'fa-users', 'Party', 'Heroes and their sheets'],
        ['companions.html', 'fa-paw', 'Companions', 'Pets, familiars and hirelings'],
        ['npcs.html', 'fa-masks-theater', 'NPCs', 'Folk met along the road'],
        ['beasts.html', 'fa-dragon', 'Bestiary', 'Creatures of the wild']] },
    { n: 'IV', t: 'The Journey', s: 'What has happened, and what is next.', e: [
        ['sessions.html', 'fa-calendar-check', 'The Table', 'Sessions, RSVPs and handouts'],
        ['sessionlogs.html', 'fa-feather-pointed', 'Session Logs', 'The story so far'],
        ['graveyard.html', 'fa-skull', 'Graveyard', 'The fallen, remembered']] },
    { n: 'V', t: 'The Treasury', s: 'What the party carries and covets.', e: [
        ['backpack.html', 'fa-sack-xmark', 'Backpack', 'Gear, coin and loot'],
        ['gear_artifacts.html', 'fa-shield-halved', 'Artifacts', 'Items of legend']] },
    { n: 'VI', t: 'Guides', s: 'How the table works.', e: [
        ['howtoplay.html', 'fa-book-open', "Player's Handbook", 'House rules and how to play here'],
        ['Dmsguide.html', 'fa-book', "Dungeon Master's Guide", 'Running this campaign', true],
        ['dm-screen.html', 'fa-dice-d20', 'DM Screen', 'Tools behind the screen', true]] },
];

// A short guide for the storyteller; each step opens the page where it happens.
const STEPS = [
    ['Write your world.', 'worldlore.html', 'Start with a page of World Lore: the history, gods and places your players will find.'],
    ['Shape who can be a hero.', 'lineages.html', 'Add your own Lineages, Vocations and Backgrounds, or leave the standard ones.'],
    ['Invite your party.', '', 'Send them the invite code above. They enter it on the Realms page and arrive at their character sheet.'],
    ['Make the words yours.', '', 'Use the Terminology button at the bottom of any page to rename anything, such as Races to Peoples.'],
    ['Run your first session.', 'Dmsguide.html', "Open the Dungeon Master's Guide, then record the night in Session Logs."],
];
function renderSteps() {
    const ol = $('steps-list'); ol.textContent = '';
    STEPS.forEach(([t, page, d]) => {
        const li = el('li'), b = el('b', '', t + ' ');
        li.append(b, page ? Object.assign(el('a', 'story-link', 'Open'), { href: `${page}?id=${encodeURIComponent(id)}` }) : '', el('span', '', d));
        ol.append(li);
    });
    $('pro-steps').hidden = false;
}

const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
const go = (u) => { location.href = u; };

function renderContents(isDm, magic) {
    const root = $('contents'); root.textContent = '';
    CHAPTERS.forEach((c) => {
        const rows = c.e.filter((r) => (!r[4] || isDm) && !(magic === 'none' && r[0] === 'script_codex.html'));
        if (!rows.length) return;
        const sec = el('section', 'chapter');
        const h = el('h3'); h.append(el('small', '', c.n), c.t);
        sec.append(h, el('p', 'chapter-sub', c.s));
        const ul = el('ul', 'entries');
        rows.forEach(([page, icon, label, blurb]) => {
            const li = el('li'), a = el('a');
            a.href = `${page}?id=${encodeURIComponent(id)}`;
            const i = el('i', `fa-solid ${icon}`);
            const box = el('div'); box.append(el('b', '', label), el('span', '', blurb));
            a.append(i, box); li.append(a); ul.append(li);
        });
        sec.append(ul); root.append(sec);
    });
}

function showBook(open) {
    $('cover-stage').hidden = open; $('spread-stage').hidden = !open;
    if (open) { try { sessionStorage.setItem(SEEN, '1'); } catch (e) { /* optional */ } }
    else { try { sessionStorage.removeItem(SEEN); } catch (e) { /* optional */ } $('cover').classList.remove('opening'); }
}

function fill(c, name, isDm) {
    const title = c.name || 'Untitled Campaign';
    document.title = `${title} - Chronicles`;
    $('cover-title').textContent = title;
    $('pro-title').textContent = title;
    $('cover-by').textContent = c.dmName ? `Told by ${c.dmName}` : '';
    $('cover-epigraph').textContent = c.description || '';
    $('pro-desc').textContent = c.description || 'This tale has not been written yet. Its first page waits for the Storyteller.';
    $('pro-welcome').textContent = isDm ? `Welcome back, Storyteller ${name}. Your book awaits.` : `Welcome, ${name}. Your story begins here.`;
    const facts = $('pro-facts'); facts.textContent = '';
    [['Storyteller', c.dmName], ['Magic', { common: 'Common', rare: 'Rare', none: 'None' }[c.magic]], ['System', getSystem(c.system).name], ['Style', STYLES[c.style]], ['Codex', c.packName && c.packName !== 'Blank Slate' ? c.packName : '']]
        .filter(([, v]) => v).forEach(([k, v]) => facts.append(el('dt', '', k), el('dd', '', v)));
    if (isDm && c.inviteCode) {
        $('pro-share').hidden = false; $('share-code').textContent = c.inviteCode;
        $('copy-code').onclick = () => navigator.clipboard?.writeText(c.inviteCode).then(() => window.showToast?.('Invite code copied.'), () => window.showToast?.('Copy failed. Select the code instead.'));
    }
    renderContents(isDm, c.magic);
    if (/^dnd20(14|24)$/.test(c.system || 'dnd2014')) $('colophon').hidden = false;
    if (isDm) renderSteps();
    $('open-label').textContent = isDm ? 'Open Your Book' : 'Begin the Story';
}

// Homebrew ("other") campaigns start blank; the storyteller answers a few questions once. Answers become real settings.
function setupRules(v) {
    const g = [], pages = {};
    const word = (f, t) => t && t !== f && g.push({ f, t });
    word('Lineage', v.peoples); word('Lineages', v.peoples && v.peoples + 's'); word('Vocation', v.calling); word('Vocations', v.calling && v.calling + 's');
    // The site's coins are VT / BYT / CR / SC. CR is also "Challenge Rating" on the bestiary, so it is renamed only on pages that show money.
    [['VT', v.coins[0]], ['BYT', v.coins[1]], ['SC', v.coins[3]]].forEach(([f, t]) => t && g.push({ f, t, cs: true }));
    if (v.coins[2]) ['backpack', 'characters', 'gear_artifacts', 'dm-screen'].forEach((pg) => { pages[pg] = [{ f: 'CR', t: v.coins[2], cs: true }]; });
    return { global: g, pages };
}
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rows = (t) => String(t || '').split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((r) => r[0]);
// Peoples, callings and backgrounds typed in the setup form become real records the Handbook pages and the character builder read.
async function writeStarterRecords(db, v) {
    const now = Date.now(), batch = writeBatch(db), col = (n) => collection(db, 'artifacts', id, 'public', 'data', `${n}_${id}`);
    const tables = JSON.stringify([{ title: 'PERSONALITY TRAITS', headers: ['d8', 'Trait'], rows: [['1', 'I am...']] }]);
    rows(v.pl).forEach(([name, desc, bonus], i) => batch.set(doc(col('handbookLineages')), { name, custodianId: String(i + 1).padStart(3, '0'), category: 'Core Races', speed: '30', size: 'M', desc: desc || '', traits: '', intros: [], mechTraits: bonus ? `<p><strong>Ability Score Increase.</strong> ${esc(bonus)}</p>` : '', abilityBonus: bonus || '', mechDescription: '', mechBackgrounds: '', mechLanguages: '', mechFeats: '', mechEquipment: '', mechTables: '[]', createdAt: now + i, order: now + i }));
    rows(v.cl).forEach(([name, desc, hitDie, saves], i) => batch.set(doc(col('handbookVocations'), 'voc_' + now + '_' + i), { name, source: 'Homebrew', tagline: desc || '', primaryAbility: 'Any', hitDie: /^d\d+$/i.test(hitDie || '') ? hitDie.toLowerCase() : 'd8', saves: saves || '', skills: '', weapons: '', armor: '', tools: 'None', equipment: '', intro: `<p>${esc(desc || '')}</p>`, artUrl: '', detailArtUrl: '', subclasses: '[]', subclassDecisionGuide: '[]', subclassComparisonTable: '{"headers":["TRAIT"],"rows":[]}', loreBlocks: '[]', createdAt: now + i, order: now + i }));
    rows(v.bl).forEach(([name, desc, skills], i) => batch.set(doc(col('handbookBackgrounds')), { name, custodianId: String(i + 1).padStart(3, '0'), artUrl: '', detailArtUrl: '', tagline: desc || '', desc: desc || '', intro: '', skillProf: skills || '', toolProf: 'None', languages: '', equipment: '', abilityScores: '', profOrder: '["skillProf","toolProf","languages","equipment"]', featureName: '', featureDesc: '', tables, createdAt: now + i, order: now + i }));
    await batch.commit();
}
function runSetup(db, c, onDone) {
    $('setup-stage').hidden = false; $('su-name').value = c.name || '';
    $('setup-form').onsubmit = async (ev) => {
        ev.preventDefault();
        const val = (i) => $(i).value.trim();
        const v = { name: val('su-name'), peoples: val('su-peoples'), calling: val('su-calling'), magic: $('su-magic').value, coins: [1, 2, 3, 4].map((n) => val('su-c' + n)), pl: $('su-pl').value, cl: $('su-cl').value, bl: $('su-bl').value };
        if (!v.name) return;
        try {
            await writeStarterRecords(db, v);
            await updateDoc(doc(db, 'campaigns', id), { name: v.name, magic: v.magic, currencyNames: v.coins, setupDone: true });
            await setDoc(doc(db, 'artifacts', id, 'public', 'data', 'campaignConfig', 'terminology'), setupRules(v), { merge: true });
            $('setup-stage').hidden = true; onDone({ ...c, name: v.name, magic: v.magic });
        } catch (e) { console.warn('Story: setup not saved', e.code || e); window.showToast?.('Could not save your answers. Try again.'); }
    };
}

if (!id) go('../nexus.html');
else {
    const app = getApps().length ? getApp() : initializeApp({
        apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
        storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e"
    });
    const db = getFirestore(app);
    onAuthStateChanged(getAuth(app), async (u) => {
        if (!u) return go('../../home/index.html');
        try {
            const snap = await getDoc(doc(db, 'campaigns', id));
            if (!snap.exists()) return go('../nexus.html');
            const c = snap.data();
            let name = u.displayName || 'Traveler';
            try { name = (await getDoc(doc(db, 'users', u.uid))).data()?.username || name; } catch (e) { /* profile is optional */ }
            const isDm = c.dmId === u.uid || (c.coDmIds || []).includes(u.uid);
            const open = (cc) => {
                fill(cc, name, isDm);
                $('story-loading').hidden = true;
                let seen = false; try { seen = sessionStorage.getItem(SEEN) === '1'; } catch (e) { /* optional */ }
                showBook(seen);
            };
            $('story-loading').hidden = true;
            if (isDm && c.system === 'other' && !c.setupDone) runSetup(db, c, open); else open(c);
        } catch (e) {
            console.warn('Story: could not open book', e.code || e);
            $('story-loading').textContent = 'This book could not be opened. You may need to rejoin the realm.';
        }
    });
    $('open-book').onclick = () => {
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        $('cover').classList.add('opening');
        setTimeout(() => showBook(true), reduce ? 0 : 1000);
    };
    $('close-book').onclick = () => showBook(false);
}
