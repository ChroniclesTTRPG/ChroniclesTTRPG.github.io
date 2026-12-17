import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, getDoc, getDocs, doc, collection, addDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { getSystem, modOf, defaultScore, skillsFor } from "../../../assets/systems.js";

const app = getApps().length ? getApp() : initializeApp({
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e" });
const auth = getAuth(app), db = getFirestore(app);
const id = new URLSearchParams(location.search).get('id');
const $ = (x) => document.getElementById(x);
const q = encodeURIComponent(id || '');
$('back').href = 'characters.html?id=' + q;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plain = (h) => String(h ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const base = (n) => collection(db, 'artifacts', id, 'public', 'data', n);

let SYS, user, username = null, isDM = false, camp = {};
let lists = { peoples: [], callings: [], backgrounds: [] };
const S = { name: '', people: null, calling: null, bg: null, scores: {}, pool: [15, 14, 13, 12, 10, 8], skills: new Set() };
let steps = [], at = 0;

const KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const FULL = { str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' };
const keyOf = (w) => KEYS.find(k => String(w).toLowerCase().trim().startsWith(k));
const hasSix = () => SYS.abil.map(a => a[0]).join() === KEYS.join();
const SIZE = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan' };

// "CON +2" in an explicit field, or in the people's Ability Score Increase text
function bonuses(p) {
    const txt = p.abilityBonus || plain(p.mechTraits).slice(0, 400), out = {};
    for (const m of txt.matchAll(/\b(STR|DEX|CON|INT|WIS|CHA|Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\w*\s*\+\s*(\d)/gi)) out[keyOf(m[1])] = (out[keyOf(m[1])] || 0) + +m[2];
    return out;
}
const DEFAULT_SKILLS = ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Belief', 'Sleight of Hand', 'Stealth', 'Survival'].map(n => ({ n })); // same list the sheet uses
const skillList = () => skillsFor(SYS) || DEFAULT_SKILLS;
const mentions = (txt, n) => txt.toLowerCase().includes(n.toLowerCase()) || (n === 'Belief' && /religion/i.test(txt));
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5 };
function skillRules() {
    const all = skillList().map(s => s.n), txt = plain(S.calling?.skills);
    const opts = all.filter(n => mentions(txt, n));
    const n = WORDS[(txt.match(/choose (\w+)/i) || [])[1]?.toLowerCase()] || 2;
    const fixed = all.filter(n => mentions(plain(S.bg?.skillProf), n));
    return { all, opts: opts.length ? opts : all, n, fixed };
}

const pick = (key, label, items, line) => () => `<h2>${label}</h2>
    ${items.length ? `<div class="bd-grid">${items.map((it, i) => `<button type="button" class="bd-card ${S[key]?.id === it.id ? 'on' : ''}" data-pick="${key}" data-i="${i}"><b>${esc(it.name)}</b><small>${esc(line(it))}</small></button>`).join('')}</div>`
        : `<p class="bd-note">Your Dungeon Master hasn't added any yet. They can create them in the Workshop.</p>`}`;

const STEPDEFS = {
    people: ['People', pick('people', 'Choose your people', lists.peoples, p => plain(p.desc).slice(0, 110)), () => !lists.peoples.length || S.people],
    calling: ['Calling', pick('calling', 'Choose your calling', lists.callings, c => c.tagline || plain(c.intro).slice(0, 110)), () => !lists.callings.length || S.calling],
    bg: ['Background', pick('bg', 'Choose your background', lists.backgrounds, b => b.tagline || plain(b.desc).slice(0, 110)), () => !lists.backgrounds.length || S.bg],
    abil: ['Abilities', () => {
        const b = S.people ? bonuses(S.people) : {};
        return `<h2>Assign your abilities</h2><p class="bd-note">Use each score once, or roll for new ones. Your people's bonuses are added for you.</p>
        <button type="button" class="bd-btn bd-ghost" id="roll">Roll 4d6, drop the lowest</button><div class="bd-abil">${SYS.abil.map(([k, ab, full]) => `<div><b>${ab}</b><small>${full}</small>
        <select data-abil="${k}">${S.pool.map((v, i) => `<option value="${i}" ${S.scores[k] === i ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <small>${b[k] ? `+${b[k]} people = ${S.pool[S.scores[k]] + b[k]}` : ''} (mod ${modOf(SYS, S.pool[S.scores[k]] + (b[k] || 0)) >= 0 ? '+' : ''}${modOf(SYS, S.pool[S.scores[k]] + (b[k] || 0))})</small></div>`).join('')}</div>`;
    }, () => true],
    skills: ['Skills', () => {
        const r = skillRules(); r.fixed.forEach(s => S.skills.add(s));
        return `<h2>Choose your skills</h2><p class="bd-note">Your background gives you ${r.fixed.length ? r.fixed.join(', ') : 'none'}. Pick ${r.n} more${S.calling ? ' for your calling' : ''}.</p>
        <div class="bd-skills">${r.all.map(s => `<label><input type="checkbox" data-skill="${esc(s)}" ${S.skills.has(s) ? 'checked' : ''} ${r.fixed.includes(s) ? 'disabled' : (r.opts.includes(s) ? '' : 'disabled')}> ${esc(s)}</label>`).join('')}</div>`;
    }, () => { const r = skillRules(); return [...S.skills].filter(s => !r.fixed.includes(s)).length <= r.n; }],
    name: ['Name', () => `<h2>Name your hero</h2><input id="nm" class="bd-in" maxlength="60" placeholder="Name" value="${esc(S.name)}"><label class="bd-note" for="pic">Portrait picture link (optional, https://...)</label><input id="pic" class="bd-in" type="url" placeholder="https://..." value="${esc(S.pic || '')}"><p class="bd-err" id="err"></p>${review()}`, () => S.name.trim().length > 0]
};

function stats() {
    const b = S.people ? bonuses(S.people) : {}, sc = {};
    SYS.abil.forEach(([k]) => { sc[k] = hasSix() ? S.pool[S.scores[k]] + (b[k] || 0) : defaultScore(SYS); });
    return sc;
}
function review() {
    const sc = stats(), hd = S.calling?.hitDie || 'd8', die = +(String(hd).match(/\d+/) || [8])[0];
    const hp = Math.max(1, die + (hasSix() ? modOf(SYS, sc.con) : 0));
    return `<dl class="bd-sum"><dt>People</dt><dd>${esc(S.people?.name || '—')}</dd><dt>Calling</dt><dd>${esc(S.calling?.name || '—')}</dd><dt>Background</dt><dd>${esc(S.bg?.name || '—')}</dd>
    ${hasSix() ? `<dt>Abilities</dt><dd>${SYS.abil.map(([k, ab]) => `${ab} ${sc[k]}`).join(' · ')}</dd>` : ''}<dt>Hit points</dt><dd>${hp}</dd><dt>Skills</dt><dd>${esc([...S.skills].join(', ') || 'None chosen')}</dd></dl>`;
}

function draw() {
    $('steps').innerHTML = steps.map((s, i) => `<li class="${i === at ? 'on' : i < at ? 'done' : ''}">${STEPDEFS[s][0]}</li>`).join('');
    $('panel').innerHTML = STEPDEFS[steps[at]][1]();
    $('prev').hidden = at === 0;
    $('next').textContent = at === steps.length - 1 ? 'Create hero' : 'Next';
    $('next').disabled = !STEPDEFS[steps[at]][2]();
    // an ability step with a repeated score is not valid
    if (steps[at] === 'abil') $('next').disabled = new Set(Object.values(S.scores)).size !== SYS.abil.length;
}

$('panel').addEventListener('click', (e) => {
    const c = e.target.closest('[data-pick]');
    if (c) { const k = c.dataset.pick, list = { people: lists.peoples, calling: lists.callings, bg: lists.backgrounds }[k]; S[k] = list[+c.dataset.i]; if (k !== 'bg') S.skills.clear(); draw(); }
    if (e.target.id === 'roll') {
        const r = () => { const d = [1, 2, 3, 4].map(() => 1 + Math.floor(Math.random() * 6)).sort(); return d[1] + d[2] + d[3]; };
        S.pool = SYS.abil.map(r).sort((a, b) => b - a); SYS.abil.forEach(([k], i) => S.scores[k] = i); draw();
    }
});
$('panel').addEventListener('change', (e) => {
    const a = e.target.dataset.abil, sk = e.target.dataset.skill;
    if (a) { const to = +e.target.value, from = S.scores[a], other = Object.keys(S.scores).find(k => S.scores[k] === to); if (other) S.scores[other] = from; S.scores[a] = to; draw(); }
    if (sk) { e.target.checked ? S.skills.add(sk) : S.skills.delete(sk); const r = skillRules(); if ([...S.skills].filter(s => !r.fixed.includes(s)).length > r.n) { S.skills.delete(sk); e.target.checked = false; } draw(); }
});
$('panel').addEventListener('input', (e) => { if (e.target.id === 'nm') { S.name = e.target.value; $('next').disabled = !S.name.trim(); } if (e.target.id === 'pic') S.pic = e.target.value.trim(); });
$('prev').onclick = () => { at--; draw(); };
$('next').onclick = async () => {
    if (at < steps.length - 1) { at++; return draw(); }
    $('next').disabled = true; $('next').textContent = 'Forging...';
    const sc = stats(), die = +(String(S.calling?.hitDie || 'd8').match(/\d+/) || [8])[0], conMod = hasSix() ? modOf(SYS, sc.con) : 0, hp = Math.max(1, die + conMod);
    const saves = {}; plain(S.calling?.saves).split(/[,/ and]+/).map(keyOf).filter(Boolean).forEach(k => saves['save_prof_' + k] = true);
    const prof = {}; S.skills.forEach(s => prof['prof_' + s.toLowerCase().replace(/ /g, '_').replace(/[()]/g, '')] = true);
    try {
        const ref = await addDoc(base('characters'), {
            type: 'PC', name: S.name.trim(), race: S.people?.name || '', class: S.calling?.name || '', ownerId: user.uid, owner: isDM ? null : username,
            isDeleted: false, status: 'alive', hpMax: hp, hpCurrent: hp, tempHp: 0, level: 1, profBonus: 2, scoresGenerated: true, languages: [], attacks: [], moves: [], dmWhispers: [],
            dsSucc: 0, dsFail: 0, hdCurrent: 1, hd: '1' + (S.calling?.hitDie || 'd8'), age: '', gender: '', alignment: 'Neutral', faith: '', hair: '', skin: '',
            size: SIZE[S.people?.size] || S.people?.size || 'Medium', speed: S.people?.speed || '30', height: '', weight: '', appearance: '',
            backgroundTitle: S.bg?.name || '', backgroundDesc: plain(S.bg?.tagline || S.bg?.desc) + (S.bg?.featureName ? `\n${S.bg.featureName}: ${plain(S.bg.featureDesc)}` : ''),
            profArmor: S.calling?.armor || '', profWeapons: S.calling?.weapons || '', profTools: S.calling?.tools && S.calling.tools !== 'None' ? S.calling.tools : '',
            inventory: [S.calling?.equipment, S.bg?.equipment].filter(Boolean).map(plain).join('\n'),
            ac: 10 + (hasSix() ? modOf(SYS, sc.dex) : 0), imageSrc: /^https:\/\//.test(S.pic || '') ? S.pic : '', heroicInspiration: 0, exhaustion: 0, currentStress: 0, stressThreshold: 10, passivePerception: 10, init: '', isInCombat: false,
            ...sc, ...saves, ...prof
        });
        location.href = `characters.html?id=${q}&open=${ref.id}`;
    } catch (e) { console.error(e); $('next').disabled = false; $('next').textContent = 'Create hero'; $('err') && ($('err').textContent = 'Could not create your hero. Try again.'); }
};

async function load() {
    const get = async (n) => (await getDocs(base(n))).docs.filter(d => d.id !== '_lineage_config').map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order ?? a.createdAt ?? 0) - (b.order ?? b.createdAt ?? 0));
    [lists.peoples, lists.callings, lists.backgrounds] = await Promise.all([get(`handbookLineages_${id}`), get(`handbookVocations_${id}`), get(`handbookBackgrounds_${id}`)]);
    STEPDEFS.people[1] = pick('people', 'Choose your people', lists.peoples, p => plain(p.desc).slice(0, 110));
    STEPDEFS.calling[1] = pick('calling', 'Choose your calling', lists.callings, c => c.tagline || plain(c.intro).slice(0, 110));
    STEPDEFS.bg[1] = pick('bg', 'Choose your background', lists.backgrounds, b => b.tagline || plain(b.desc).slice(0, 110));
    SYS.abil.forEach(([k], i) => S.scores[k] = i);
    steps = ['people', 'calling', 'bg', ...(hasSix() ? ['abil'] : []), ...(SYS.skillMode === 'check' && skillList().length ? ['skills'] : []), 'name'];
    draw();
}

onAuthStateChanged(auth, async (u) => {
    if (!id) return $('panel').innerHTML = '<p class="bd-note">Open the builder from inside a campaign.</p>';
    if (!u) return $('panel').innerHTML = '<p class="bd-note">Please sign in first.</p>';
    user = u;
    try {
        camp = (await getDoc(doc(db, 'campaigns', id))).data() || {};
        isDM = camp.dmId === u.uid || (camp.coDmIds || []).includes(u.uid);
        username = (await getDoc(doc(db, 'users', u.uid))).data()?.username || null;
        SYS = getSystem(camp.system || 'dnd2014'); await load();
    } catch (e) { console.error(e); $('panel').innerHTML = '<p class="bd-note">Could not open the forge. Try again.</p>'; }
});
