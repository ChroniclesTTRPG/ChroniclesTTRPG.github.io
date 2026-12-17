import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { 
    getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, 
    onSnapshot, addDoc, getDoc, getDocs, query, where, runTransaction
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

import { getSystem, modOf, defaultScore, skillsFor } from '../../../assets/systems.js';
import { rollSystem } from '../../../assets/dice-systems.js';
import { cardHTML, recordHTML, fromMove, esc as cardEsc } from '../../../assets/codex-card.js';
import { sheetHtml } from '../../../assets/sheet-print-core.js';
import { initializePlayerLootListener } from './mine-loot.js';
import { XP_THRESHOLDS, ASI_LEVELS, SUBCLASS_LEVEL, MAX_LEVEL, profBonusFor, xpProgress } from './leveling-core.js';
import { initializePlayerShopListener } from './merchant-shop.js';


window.getVocationAliases = () => {
    const t = campaignSettings?.terms || {};
    return {
        'vanguard': (t.class_vanguard || 'vanguard').toLowerCase(),
        'warrior': (t.class_warrior || 'warrior').toLowerCase(),
        'peacekeeper': (t.class_peacekeeper || 'peacekeeper').toLowerCase(),
        'scavenger': (t.class_scavenger || 'scavenger').toLowerCase(),
        'heartbound': (t.class_heartbound || 'heartbound').toLowerCase(),
        'nomad': (t.class_nomad || 'nomad').toLowerCase(),
        'warden': (t.class_warden || 'wilderness warden').toLowerCase(),
        'chronicler': (t.class_chronicler || 'chronicler').toLowerCase(),
        'orator': (t.class_orator || 'orator').toLowerCase(),
        'scriptweaver': (t.class_scriptweaver || 'scriptweaver').toLowerCase(),
        'wartouched': (t.class_wartouched || 'war-touched').toLowerCase(),
        'archivist': (t.class_archivist || 'archivist').toLowerCase(),
        'fabricator': (t.class_fabricator || 'fabricator').toLowerCase()
    };
};

window.getHitDie = (className) => {
    if (!className) return 8;
    const c = className.toLowerCase();
    const aliases = window.getVocationAliases();
    if (c.includes(aliases['vanguard'])) return 12;
    if (c.includes(aliases['warrior']) || c.includes(aliases['heartbound']) || c.includes(aliases['nomad'])) return 10;
    if (c.includes(aliases['scriptweaver']) || c.includes(aliases['archivist'])) return 6;
    return 8;
};

window.autoCalcHP = (force = false) => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;
    
    const conMod = Math.floor(((parseInt(document.querySelector('[data-key="con"]')?.value) || 10) - 10) / 2);
    let totalHp = 0;
    let hdParts = [];
    
    let classes = char.classes || [];
    if (classes.length === 0) {
        classes = [{name: document.getElementById('class-input')?.value || '', level: parseInt(document.querySelector('[data-key="level"]')?.value) || 1}];
    }
    
    classes.forEach((cls, idx) => {
        const hd = window.getHitDie(cls.name);
        const lvl = parseInt(cls.level) || 1;
        if (lvl > 0) hdParts.push(`${lvl}d${hd}`);
        
        for (let i = 0; i < lvl; i++) {
            if (idx === 0 && i === 0) {
                totalHp += (hd + conMod);
            } else {
                totalHp += (Math.floor(hd / 2) + 1 + conMod);
            }
        }
    });
    
    const hdString = hdParts.join(' + ') || '1d8';
    const hdInput = document.querySelector('[data-key="hd"]');
    if (hdInput && (force || hdInput.value === '1d8' || hdInput.value === '1d10' || hdInput.value === '')) {
        hdInput.value = hdString;
    }

    const maxHpInput = document.querySelector('[data-key="hpMax"]');
    if (maxHpInput) {
        if (force || parseInt(maxHpInput.value) === 10) {
            maxHpInput.value = totalHp;
            const curHpInput = document.querySelector('[data-key="hpCurrent"]');
            if (curHpInput && (force || parseInt(curHpInput.value) === 10)) {
                curHpInput.value = totalHp;
            }
        }
    }
    
    if (force) {
        window.saveCurrentCharacter();
        window.showToast(`Max HP set to ${totalHp} (Average + CON)`);
    }
};

window.showToast = (m) => { 
    const t = document.getElementById('toast'); 
    if(t){ 
        t.textContent = m; 
        t.style.opacity = '1'; 
        setTimeout(() => { t.style.opacity = '0'; }, 4000); 
    } 
};

window.openBackpackContributionModal = () => {
    ['contribute-scrap', 'contribute-circuit', 'contribute-byte', 'contribute-volt'].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.value = '0';
    });
    document.getElementById('backpack-contribution-modal')?.classList.remove('hidden');
};

window.contributeCurrencyToBackpack = async () => {
    const character = characters.find(item => item.id === activeCharId);
    const canManageCharacter = character && (activeRole === 'dm' || character.owner === currentUser?.username || character.owner === 'DM');
    if (!canManageCharacter) return window.showToast('Only this character’s owner or the DM can contribute its currency.');

    const amounts = {
        currencyCP: Math.max(0, parseInt(document.getElementById('contribute-scrap')?.value) || 0),
        currencySP: Math.max(0, parseInt(document.getElementById('contribute-circuit')?.value) || 0),
        currencyGP: Math.max(0, parseInt(document.getElementById('contribute-byte')?.value) || 0),
        currencyPP: Math.max(0, parseInt(document.getElementById('contribute-volt')?.value) || 0)
    };
    if (!Object.values(amounts).some(amount => amount > 0)) return window.showToast('Enter an amount to contribute.');

    const characterRef = doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId);
    const backpackRef = doc(db, 'artifacts', appId, 'public', 'data', 'backpacks', 'party-cache');
    const backpackFields = {
        currencyCP: ['currencySC', amounts.currencyCP],
        currencySP: ['currencyCR', amounts.currencySP],
        currencyGP: ['currencyBYT', amounts.currencyGP],
        currencyPP: ['currencyVT', amounts.currencyPP]
    };

    try {
        await runTransaction(db, async transaction => {
            const characterSnapshot = await transaction.get(characterRef);
            const backpackSnapshot = await transaction.get(backpackRef);
            if (!characterSnapshot.exists()) throw new Error('Character could not be found.');

            const currentCharacter = characterSnapshot.data();
            const currentBackpack = backpackSnapshot.exists() ? backpackSnapshot.data() : {};
            for (const [field, amount] of Object.entries(amounts)) {
                if ((parseInt(currentCharacter[field]) || 0) < amount) throw new Error('Not enough personal currency.');
            }

            const characterUpdate = {};
            const backpackUpdate = {};
            Object.entries(amounts).forEach(([field, amount]) => {
                characterUpdate[field] = (parseInt(currentCharacter[field]) || 0) - amount;
                const [backpackField, contribution] = backpackFields[field];
                backpackUpdate[backpackField] = (parseInt(currentBackpack[backpackField]) || 0) + contribution;
            });

            const log = [...(currentBackpack.log || [])].slice(-23);
            const username = currentUser?.username || currentUser?.displayName || 'Party member';
            log.push({
                text: `contributed ${amounts.currencyPP} VT, ${amounts.currencyGP} BYT, ${amounts.currencySP} CR, ${amounts.currencyCP} SC from ${character.name || 'PC'}`,
                user: username,
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            });

            transaction.update(characterRef, characterUpdate);
            transaction.set(backpackRef, { ...backpackUpdate, log }, { merge: true });
        });

        document.getElementById('backpack-contribution-modal')?.classList.add('hidden');
        window.showToast('Currency contributed to the party backpack.');
    } catch (error) {
        console.error('Currency contribution failed:', error);
        window.showToast(error.message === 'Not enough personal currency.' ? error.message : 'Could not transfer currency. Check your connection and permissions.');
    }
};

window.persistDiceStyle = async (style) => {
    if (!currentUser || currentUser.uid === 'guest') return;
    currentUser.activeDiceStyle = style;
    try {
        await updateDoc(doc(db, 'users', currentUser.uid), { activeDiceStyle: style });
    } catch (error) {
        console.error('Dice style save failed:', error);
    }
};

window.openDiceAwardModal = () => {
    if (activeRole !== 'dm' || !activeCharId) return window.showToast('Only a DM or Admin can award dice styles.');
    document.getElementById('dice-award-modal')?.classList.remove('hidden');
};

window.awardDiceStyle = async () => {
    if (activeRole !== 'dm' || !activeCharId) return;
    const character = characters.find(item => item.id === activeCharId);
    const style = document.getElementById('dice-style-award-select')?.value;
    if (!character?.ownerId || !style) return window.showToast('This character has no persistent owner account.');
    try {
        const ownerRef = doc(db, 'users', character.ownerId);
        const ownerSnapshot = await getDoc(ownerRef);
        const ownerData = ownerSnapshot.exists() ? ownerSnapshot.data() : {};
        const styles = [...new Set([...(ownerData.diceStyles || ['ember']), style])];
        await setDoc(ownerRef, { diceStyles: styles }, { merge: true });
        document.getElementById('dice-award-modal')?.classList.add('hidden');
        window.showToast('Dice style awarded.');
    } catch (error) {
        console.error('Dice style award failed:', error);
        window.showToast('Could not award dice style.');
    }
};

const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
let openedFromUrl = false;
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) {
        appId = "demo_campaign";
    } else {
        try {
            window.location.href = "../nexus.html";
        } catch(e) {}
    }
}

window.routeTo = (page) => {
    try {
        if (page === 'campaigns.html') {
            window.location.href = '../nexus.html';
            return;
        }
        let targetUrl = page;
        if (appId && appId !== "demo_campaign") {
            targetUrl += `?id=${appId}`;
        }
        window.location.href = targetUrl;
    } catch (e) {
        window.showToast("Navigation blocked in preview.");
    }
};

let characters = [], parties = [], currentUser = null, activeCharId = null, activeRole = 'player', rollMode = 'normal';

// Live read-only view of this module's state for shop.js (a separate module).
window.__chr = {
    get db() { return db; },
    get appId() { return appId; },
    get activeCharId() { return activeCharId; },
    get characters() { return characters; }
};

// 1 VT = 1000 SC, 1 BYT = 100 SC, 1 CR = 10 SC (same rates as the Backpack page)
const formatPersonalInventoryValue = (scrapValue) => {
    let remaining = Math.max(0, parseInt(scrapValue) || 0);
    if (remaining === 0) return '0 SC';
    const parts = [];
    [['VT', 1000], ['BYT', 100], ['CR', 10], ['SC', 1]].forEach(([label, worth]) => {
        const count = Math.floor(remaining / worth);
        if (count > 0) parts.push(`${count} ${label}`);
        remaining %= worth;
    });
    return parts.join(' ');
};
let autoSaveTimer = null, lastGeneratedScores = [], sessionRerollUsed = false;
let activeManagePartyId = null, activeMoveLvl = null, editingMoveIndex = null;
let campaignSettings = { terms: {} };

let currentEncounterData = null;
let stealthRequiredSuccesses = 2;
let stealthCurrentSuccesses = 0;
let stealthCurrentFailures = 0;
let lastKnownEncounterStatus = null;

const SHEET_LABELS = {
    class: 'Class', level: 'Level', party: 'Party', race: 'Race', archetype: 'Archetype', belief: 'Belief',
    insp: 'Insp', abilities: 'Abilities', prof: 'Proficiency', saves: 'Saves', skills: 'Skills', ac: 'AC', init: 'INIT', speed: 'Speed',
    hp: 'Health Points', hd: 'HD', temphp: 'Temporary Hit Points', death: 'Death & Coma', stress: 'Stress', trauma: 'Trauma',
    actions: 'Actions', attacks: 'Attacks & Scriptcasting', defenses: 'Defenses', conditions: 'Conditions & Exhaustion', proficiencies: 'Proficiencies & Training',
    inventory: 'Inventory', currency: 'Currency', equipment: 'Equipment', traits: 'Traits', personality: 'Personality Traits', ideals: 'Ideals', bonds: 'Bonds', flaws: 'Flaws',
    background: 'Background', characteristics: 'Characteristics & Appearance', companion: 'Companion', notes: 'Notes'
};

const STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const DEFAULT_SKILLS = [
    {n:'Acrobatics', s:'dex'},{n:'Animal Handling', s:'wis'},{n:'Arcana', s:'int'},
    {n:'Athletics', s:'str'},{n:'Deception', s:'cha'},{n:'History', s:'int'},
    {n:'Insight', s:'wis'},{n:'Intimidation', s:'cha'},{n:'Investigation', s:'int'},
    {n:'Medicine', s:'wis'},{n:'Nature', s:'int'},{n:'Perception', s:'wis'},
    {n:'Performance', s:'cha'},{n:'Persuasion', s:'cha'},{n:'Belief', s:'int'},
    {n:'Sleight of Hand', s:'dex'},{n:'Stealth', s:'dex'},{n:'Survival', s:'wis'}
];

let SKILLS = DEFAULT_SKILLS, SYS = getSystem('dnd2014');
const safeName = (n) => n.toLowerCase().replace(/ /g, '_').replace(/[()]/g, '');
const numVal = (key) => { const v = parseInt(document.querySelector(`[data-key="${key}"]`)?.value, 10); return Number.isFinite(v) ? v : NaN; };
// Switch the sheet to the campaign's game system (stats, skills, saves, extra card, dice).
function applySystem(key) {
    SYS = getSystem(key);
    SKILLS = skillsFor(SYS) || DEFAULT_SKILLS;
}

const COMA_COMPLICATIONS = [
    "Memory loss (temporary or permanent)",
    "Mutation / Core scarring",
    "Reduced max HP until treated",
    "Visions of the Eternal Heart",
    "Faction interest or unwanted attention",
    "Changed personality trait or belief",
    "Assisted Recovery"
];

const getRoll = (sides) => Math.floor(Math.random() * sides) + 1;

const DEFAULT_MODULES = {
    mod_skills: true, mod_saves: true, mod_insp: true, mod_death: true,
    mod_stress: true, mod_conditions: true, mod_defenses: true,
    mod_currency: true, mod_inventory: true, mod_background: true, mod_companion: true
};

window.switchSheetTab = (tabId) => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.add('hidden'));
    const btn = document.getElementById(`tab-btn-${tabId}`); if(btn) btn.classList.add('active');
    const pane = document.getElementById(`tab-content-${tabId}`); if(pane) pane.classList.remove('hidden');
};

window.openSettingsModal = () => (window.openTerminology ? window.openTerminology('global') : window.showToast('Terminology editor is not available on this page.'));

window.saveTerminology = async () => {
    const terms = {
        nav_party: document.getElementById('term-nav_party').value.trim() || 'Party',
        nav_npcs: document.getElementById('term-nav_npcs').value.trim() || 'NPCs',
        nav_beasts: document.getElementById('term-nav_beasts').value.trim() || 'Bestiary',
        nav_backpack: document.getElementById('term-nav_backpack').value.trim() || 'Backpack',
        nav_handbook: document.getElementById('term-nav_handbook').value.trim() || 'Handbook',
        nav_graveyard: document.getElementById('term-nav_graveyard').value.trim() || 'Graveyard',
        nav_logs: document.getElementById('term-nav_logs').value.trim() || 'Logs',

        book_vocations: document.getElementById('term-book_vocations').value.trim() || 'Vocations',
        book_lineages: document.getElementById('term-book_lineages').value.trim() || 'Lineages',
        book_backgrounds: document.getElementById('term-book_backgrounds').value.trim() || 'Backgrounds',
        book_landmarks: document.getElementById('term-book_landmarks').value.trim() || 'Landmarks',
        book_scriptcodex: document.getElementById('term-book_scriptcodex').value.trim() || 'Script Codex',
        book_artifacts: document.getElementById('term-book_artifacts').value.trim() || 'Gear & Artifacts',
        book_worldlore: document.getElementById('term-book_worldlore').value.trim() || 'World Lore',
        lore_custodians: document.getElementById('term-lore_custodians').value.trim() || "Custodian's Athenaeum",
        lore_archivists: document.getElementById('term-lore_archivists').value.trim() || "Archivist Public Library",

        class_vanguard: document.getElementById('term-class_vanguard').value.trim() || 'Vanguard',
        class_warrior: document.getElementById('term-class_warrior').value.trim() || 'Warrior',
        class_peacekeeper: document.getElementById('term-class_peacekeeper').value.trim() || 'Peacekeeper',
        class_scavenger: document.getElementById('term-class_scavenger').value.trim() || 'Scavenger',
        class_heartbound: document.getElementById('term-class_heartbound').value.trim() || 'Heartbound',
        class_nomad: document.getElementById('term-class_nomad').value.trim() || 'Nomad',
        class_warden: document.getElementById('term-class_warden').value.trim() || 'Wilderness Warden',
        class_chronicler: document.getElementById('term-class_chronicler').value.trim() || 'Chronicler',
        class_orator: document.getElementById('term-class_orator').value.trim() || 'Orator',
        class_scriptweaver: document.getElementById('term-class_scriptweaver').value.trim() || 'Scriptweaver',
        class_wartouched: document.getElementById('term-class_wartouched').value.trim() || 'War-Touched',
        class_archivist: document.getElementById('term-class_archivist').value.trim() || 'Archivist',
        class_fabricator: document.getElementById('term-class_fabricator').value.trim() || 'Fabricator'
    };

    const modules = {};
    Object.keys(DEFAULT_MODULES).forEach(k => {
        const el = document.getElementById(k);
        if (el) modules[k] = el.checked;
    });

    Object.keys(SHEET_LABELS).forEach(k => {
        const el = document.getElementById(`term-sheet_${k}`);
        if(el) terms[`sheet_${k}`] = el.value.trim() || SHEET_LABELS[k];
    });

    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'settings'), { terms, modules }, { merge: true });
        document.getElementById('settings-modal').classList.add('hidden');
        window.showToast("Settings Updated!");
    } catch (err) {
        console.error(err);
        window.showToast("Failed to save settings");
    }
};

const applyCampaignSettings = (settings) => {
    if (!settings) return;
    const terms = settings.terms || {};
    const mods = settings.modules || DEFAULT_MODULES;

    const safeSet = (id, val) => { const el = document.getElementById(id); if (el && val) el.innerText = val; };
    safeSet('nav-party', terms.nav_party);
    
    Object.keys(SHEET_LABELS).forEach(k => {
        safeSet(`label-term-${k}`, terms[`sheet_${k}`] || SHEET_LABELS[k]);
    });
    
    safeSet('class-label', terms.sheet_class || SHEET_LABELS.class);
    safeSet('label-term-hd-inline', (terms.sheet_hd || SHEET_LABELS.hd) + ':');
    safeSet('label-term-stress-header', (terms.sheet_stress || SHEET_LABELS.stress) + ' & ' + (terms.sheet_trauma || SHEET_LABELS.trauma));
    safeSet('death-coma-header', terms.sheet_death || SHEET_LABELS.death);
    
    safeSet('tab-btn-actions', terms.sheet_actions || SHEET_LABELS.actions);
    safeSet('tab-btn-inventory', terms.sheet_inventory || SHEET_LABELS.inventory);
    safeSet('tab-btn-features', terms.sheet_traits || SHEET_LABELS.traits);
    safeSet('tab-btn-background', terms.sheet_background || SHEET_LABELS.background);
    safeSet('tab-btn-companion', terms.sheet_companion || SHEET_LABELS.companion);
    safeSet('tab-btn-notes', terms.sheet_notes || SHEET_LABELS.notes);

    const vt = document.getElementById('view-title');
    if (vt) {
        if (vt.innerText === 'The Party' || vt.innerText === (campaignSettings?.terms?.nav_party || 'Party')) {
            vt.innerText = terms.nav_party || 'The Party';
        }
    }

    const toggleEl = (id, show) => { const el = document.getElementById(id); if (el) el.style.display = show ? '' : 'none'; };
    toggleEl('sheet-card-skills', mods.mod_skills !== false);
    toggleEl('sheet-card-saves', mods.mod_saves !== false);
    toggleEl('vital-insp', mods.mod_insp !== false);
    toggleEl('sheet-card-death', mods.mod_death !== false);
    toggleEl('sheet-card-stress', mods.mod_stress !== false);
    toggleEl('section-conditions', mods.mod_conditions !== false);
    toggleEl('section-defenses', mods.mod_defenses !== false);
    toggleEl('section-currency', mods.mod_currency !== false);
    toggleEl('tab-btn-inventory', mods.mod_inventory !== false);
    toggleEl('tab-btn-background', mods.mod_background !== false);
    toggleEl('tab-btn-companion', mods.mod_companion !== false);
};

window.switchSubFilter = (filterId) => {
    document.querySelectorAll('.sub-btn').forEach(b => b.classList.remove('active'));
    const btn = document.getElementById(`sub-btn-${filterId}`); if(btn) btn.classList.add('active');
    const panes = document.querySelectorAll('.sub-pane');
    panes.forEach(p => { if (filterId === 'all') p.classList.remove('hidden'); else p.classList.toggle('hidden', p.id !== `sub-content-${filterId}`); });
};

function renderMedia(src, className, style = "") {
    if (!src) return ''; 
    const srcLower = src.toLowerCase(); 
    const isVideo = srcLower.endsWith('.mp4') || srcLower.endsWith('.webm') || srcLower.includes('mp4');
    if (isVideo) return `<video src="${src}" class="${className}" style="${style}" autoplay loop muted playsinline></video>`;
    return `<img src="${src}" class="${className}" style="${style}" onerror="this.parentElement.innerHTML='<div class=\\'w-full h-full flex items-center justify-center text-[10px] text-blood font-bold px-1\\'>Broken Media</div>'">`;
}

window.openPartyModal = () => { document.getElementById('party-modal')?.classList.remove('hidden'); };
window.createParty = async () => { 
    const n = document.getElementById('party-name-input'); 
    if (!n || !n.value) return; 
    await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'parties'), { name: n.value, createdAt: Date.now() }); 
    document.getElementById('party-modal').classList.add('hidden'); 
    n.value = ''; 
    window.showToast("Party Formed"); 
};

window.openCompanionSheet = (e, petId) => {
    e.stopPropagation();
    try {
        let targetUrl = `companions.html?openSheet=${petId}`;
        if (appId && appId !== "demo_campaign") targetUrl += `&id=${appId}`;
        window.location.href = targetUrl;
    } catch (err) {
        window.showToast("Redirects disabled in preview window.");
    }
};

window.renderDashboard = () => {
    const pcC = document.getElementById('party-view-container');
    if (!pcC) return; 
    pcC.innerHTML = ''; 
    
    const activePCs = characters.filter(c => {
        const characterType = String(c.type || 'PC').toUpperCase();
        return characterType === 'PC' && c.isDeleted !== true;
    });
    
    parties.forEach(p => {
        const s = document.createElement('div'); 
        s.className = "bg-black/60 p-6 rounded border border-gray-700 shadow-xl mb-8";
        s.innerHTML = `<div class="flex justify-between items-center mb-4"><h3 class="text-gold font-heading font-bold uppercase text-sm">${p.name}</h3><button onclick="window.openManageParty('${p.id}')" class="text-[9px] font-black uppercase text-gray-500 hover:text-gold bg-black/40 border border-gray-700 px-2 py-1 rounded font-heading">Manage</button></div><div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" id="party-grid-${p.id}"></div>`;
        pcC.appendChild(s); 
        const g = s.querySelector(`#party-grid-${p.id}`); 
        activePCs.filter(c => c.partyId === p.id).forEach(c => g.appendChild(createCard(c)));
    });
    
    const unassignedPCs = activePCs.filter(c => !c.partyId);
    if (unassignedPCs.length > 0) {
        const s = document.createElement('div'); 
        s.className = "space-y-4 mb-8";
        s.innerHTML = `<h3 class="text-gray-500 font-heading font-bold uppercase text-sm mb-4">Unassigned Adventurers</h3><div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" id="unassigned-grid"></div>`;
        pcC.appendChild(s); 
        const g = s.querySelector('#unassigned-grid'); 
        unassignedPCs.forEach(c => g.appendChild(createCard(c)));
    }
};

function createCard(c) {
    let statusClass = "border-gold", badgeHtml = "", imgStyle = "";
    if (c.status === 'coma') { 
        statusClass = "border-[#f59e0b] shadow-[0_0_15px_rgba(245,158,11,0.2)]"; 
        badgeHtml += `<span class="status-badge badge-coma" style="right: 8px">Coma</span>`; 
    } else if (c.status === 'dead') { 
        statusClass = "border-[#1a1a1a] opacity-70 grayscale"; 
        badgeHtml += `<span class="status-badge badge-dead" style="right: 8px">Dead</span>`; 
        imgStyle = "filter: grayscale(1)"; 
    }
    
    if (currentUser && c.owner === currentUser.username) badgeHtml += `<span class="status-badge bg-green-900 border border-green-700 text-parchment" style="left: 8px; right: auto;">YOURS</span>`;
    else if (!c.owner && c.type !== 'NPC' && c.type !== 'BEAST') badgeHtml += `<span class="status-badge bg-gray-700 border border-gray-500 text-parchment" style="left: 8px; right: auto;">UNCLAIMED</span>`;
    
    const mediaSrc = c.imageSrc ? renderMedia(c.imageSrc, "w-full h-full object-cover", imgStyle) : `<div class="w-full h-full flex items-center justify-center text-xl" style="${imgStyle}">👤</div>`;
    const d = document.createElement('div'); 
    d.className = `bg-black/70 rounded card border-l-4 flex flex-col overflow-hidden ${statusClass}`;
    
    let innerHtml = `
        <div class="p-4 md:p-5 relative flex-grow hover:bg-gray-800 transition-colors" onclick="window.openSheet('${c.id}')">
            ${badgeHtml}
            <div class="flex items-center gap-4">
                <div class="w-12 h-12 rounded bg-gray-900 border border-gray-700 overflow-hidden relative shrink-0">${mediaSrc}</div>
                <div class="flex-grow min-w-0">
                    <h5 class="text-gold font-heading font-bold text-sm md:text-base leading-tight truncate">${c.name}</h5>
                    <p class="text-[10px] text-gray-400 uppercase tracking-widest mt-0.5 font-heading">${c.class || 'Class'} Lvl ${c.level || 1}</p>
                </div>
            </div>
        </div>
    `;
    
    if (c.companionId) {
        const pet = characters.find(p => p.id === c.companionId && !p.isDeleted);
        if (pet) {
            const petMedia = pet.imageSrc ? `<img src="${pet.imageSrc}" class="w-8 h-8 rounded-full object-cover border-gold">` : `<div class="w-8 h-8 rounded-full bg-gray-900 border border-gold flex items-center justify-center text-[10px]">🐾</div>`;
            innerHtml += `
                <div class="bg-black/90 border-t border-gray-700 p-3 flex items-center gap-3 hover:bg-gray-900 transition-colors cursor-pointer" onclick="window.openCompanionSheet(event, '${pet.id}')">
                    ${petMedia}
                    <div class="flex-grow">
                        <span class="block text-[8px] font-bold uppercase text-gold tracking-widest block leading-none mb-1 font-heading">Companion</span>
                        <span class="text-xs font-bold text-gray-300 leading-none font-heading">${pet.name}</span>
                    </div>
                    <div class="text-right font-heading">
                        <span class="block text-[8px] text-gray-500 font-bold uppercase mb-0.5">HP <span class="${pet.hpCurrent < (pet.hpMax/2) ? 'text-blood' : 'text-green-600'}">${pet.hpCurrent}/${pet.hpMax}</span></span>
                        <span class="text-gray-600 text-xs">➔</span>
                    </div>
                </div>
            `;
        }
    }
    d.innerHTML = innerHtml;
    return d;
}

window.openSheet = (id) => { 
    activeCharId = id; 
    window.activeShopCharacterId = id;
    
    // Always trigger loot and shop listeners for the newly opened sheet
    initializePlayerLootListener(id);
    initializePlayerShopListener(id);

    document.getElementById('dashboard-screen')?.classList.add('hidden-view'); 
    document.getElementById('sheet-screen')?.classList.remove('hidden-view'); 
    document.getElementById('quick-roll-bar')?.classList.remove('hidden-view'); 
    document.getElementById('quick-notes-bar')?.classList.remove('hidden-view'); 
    
    initSheetUI(); 
    syncSheetData(); 
    window.switchSheetTab('actions'); 
    window.switchSubFilter('all'); 
    window.scrollTo(0,0); 

    if (currentEncounterData) {
        window.updateCombatUIForCharacter(currentEncounterData);
    }
};

window.closeSheet = () => { 
    activeCharId = null; notesLoadedFor = null; 
    window.activeShopCharacterId = null;
    document.getElementById('player-loot-modal')?.classList.add('hidden');
    document.getElementById('player-shop-modal')?.classList.add('hidden');
    document.getElementById('shop-currency-action-modal')?.classList.add('hidden');
    document.getElementById('sheet-screen')?.classList.add('hidden-view'); 
    document.getElementById('dashboard-screen')?.classList.remove('hidden-view'); 
    document.getElementById('quick-roll-bar')?.classList.add('hidden-view'); 
    document.getElementById('quick-notes-bar')?.classList.add('hidden-view'); 
    document.getElementById('sheet-turn-banner')?.classList.add('hidden');
    document.getElementById('sheet-held-banner')?.classList.add('hidden');
    document.getElementById('encounter-prompt-modal')?.classList.add('hidden');
    window.scrollTo(0,0);
};

window.createChar = async (type) => { 
    if (!currentUser) return; 
    try { 
        const initialOwner = (activeRole === 'dm' ? null : currentUser.username);
        const ref = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), { 
            type, 
            name: `New Adventurer`, 
            class: "",
            ownerId: currentUser.uid, 
            owner: initialOwner, 
            isDeleted: false, 
            status: 'alive', 
            hpMax: 10, 
            hpCurrent: 10, 
            tempHp: 0,
            level: 1, 
            str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, 
            profBonus: 2, 
            scoresGenerated: false, 
            languages: [], 
            attacks: [], 
            moves: [], 
            dmWhispers: [], 
            dsSucc: 0, dsFail: 0, 
            hdCurrent: 1, hd: "1d8", 
            age: "", gender: "", alignment: "Neutral", faith: "", hair: "", skin: "", size: "Medium", height: "", weight: "", appearance: "", 
            backgroundTitle: "New Background", backgroundDesc: "", 
            profArmor: "", profWeapons: "", profTools: "", 
            imageSrc: "", heroicInspiration: 0, exhaustion: 0, 
            currentStress: 0, stressThreshold: 10,
            passivePerception: 10,
            init: "",
            isInCombat: false
        }); 
        window.openSheet(ref.id); 
    } catch (e) { 
        window.showToast("Create Failed"); 
    } 
};

function initSheetUI() {
    const sC = document.getElementById('stats-container'), svC = document.getElementById('saves-container'), skC = document.getElementById('skills-container');
    if (!sC) return; 
    sC.innerHTML = ''; 
    svC.innerHTML = ''; 
    skC.innerHTML = '';

    const def = defaultScore(SYS);
    SYS.abil.forEach(([s, abbr, full]) => {
        sC.innerHTML += `<div class="flex items-center gap-3"><div title="${full}" class="w-12 h-12 bg-[rgba(255,255,255,0.5)] rounded flex flex-col items-center justify-center border border-[rgba(139,90,43,0.4)] font-black rollable cursor-pointer hover:border-blood hover:bg-[rgba(197,160,89,0.2)] transition-colors" onclick="window.rollStat('${s}')"><span class="text-[8px] uppercase text-555 font-heading">${abbr}</span><span id="mod-${s}" class="text-ink">+0</span></div><input type="number" data-key="${s}" class="w-10 text-center font-bold text-ink" value="${def}" onchange="window.calcMods()"><span class="text-[10px] text-555">${full}</span></div>`;
        if (SYS.saves) svC.innerHTML += `<div class="stat-row"><input type="checkbox" data-key="save_prof_${s}" class="prof-checkbox" onchange="window.calcMods(); window.saveCurrentCharacter();"><span class="stat-attr-tag">${abbr}</span><span class="stat-label-text">Save</span><span class="stat-mod-box" id="save-mod-${s}" onclick="window.rollSave('${s}')">+0</span></div>`;
    });
    document.getElementById('sheet-card-saves')?.classList.toggle('hidden', !SYS.saves);
    const abbrOf = (k) => (SYS.abil.find(a => a[0] === k) || [])[1] || (k ? k.replace('sys_', '').toUpperCase() : '');
    SKILLS.forEach(sk => {
        const safe = safeName(sk.n), input = SYS.skillMode === 'rank'
            ? `<input type="number" min="0" data-key="rank_${safe}" class="w-9 text-center border-b border-dashed border-gray-400 bg-transparent" placeholder="0" aria-label="${sk.n} level" onchange="window.calcMods()">`
            : `<input type="checkbox" data-key="prof_${safe}" class="prof-checkbox" onchange="window.calcMods(); window.saveCurrentCharacter();">`;
        skC.innerHTML += `<div class="stat-row">${input}<span class="stat-attr-tag">${abbrOf(sk.s)}</span><span class="stat-label-text">${sk.n}</span><span class="stat-mod-box" id="skill-mod-${safe}" onclick="window.rollSkill('${sk.n}')">+0</span></div>`;
    });
    document.getElementById('sheet-card-skills')?.classList.toggle('hidden', !SKILLS.length);
}

window.handleComaToggle = async (val) => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;
    const isOwner = (currentUser && char.owner === currentUser.username) || char.owner === 'DM';
    const isDM = activeRole === 'dm';
    if (!isOwner && !isDM) return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { comaActive: val, dsSucc: 0, dsFail: 0 });
};

function renderPersonalInventory(character, canEdit) {
    const container = document.getElementById('personal-inventory-items');
    const empty = document.getElementById('personal-inventory-empty');
    const weightDisplay = document.getElementById('current-weight-display');
    if (!container || !empty) return;
    const items = Array.isArray(character.inventoryItems) ? character.inventoryItems : [];
    container.replaceChildren();
    empty.classList.toggle('hidden', items.length > 0);

    let currentWeight = 0;

    items.forEach((item, index) => {
        const itemQty = Math.max(1, parseInt(item.quantity) || 1);
        const itemWeight = parseFloat(item.weight) || 0;
        currentWeight += (itemWeight * itemQty);

        const card = document.createElement('article');
        card.className = 'bg-[rgba(255,255,255,0.35)] border border-gold/40 rounded p-3 shadow-sm';
        const top = document.createElement('div');
        top.className = 'flex gap-3';
        const media = document.createElement('div');
        media.className = 'w-20 h-20 shrink-0 bg-[#2c1e16] border border-gold/50 rounded flex items-center justify-center overflow-hidden';
        if (item.artUrl) {
            const image = document.createElement('img');
            image.src = item.artUrl;
            image.alt = item.name || 'Inventory item';
            image.loading = 'lazy';
            image.className = 'w-full h-full object-contain';
            image.onerror = () => { media.replaceChildren(); media.innerHTML = '<i class="fa-solid fa-box-open text-2xl text-gold/70"></i>'; };
            media.appendChild(image);
        } else {
            const icon = document.createElement('i');
            icon.className = 'fa-solid fa-box-open text-2xl text-gold/70';
            media.appendChild(icon);
        }

        const details = document.createElement('div');
        details.className = 'min-w-0 flex-grow';
        const titleRow = document.createElement('div');
        titleRow.className = 'flex items-start justify-between gap-2';
        const title = document.createElement('h4');
        title.className = 'font-heading font-black uppercase text-sm text-blood';
        title.textContent = item.name || 'Unnamed Item';
        
        // Exact visual match to the original design
        const quantity = document.createElement('button');
        quantity.className = 'shrink-0 bg-black/10 border border-gold/40 rounded px-2 py-0.5 text-[10px] font-heading font-bold text-ink';
        
        if (canEdit) {
            quantity.classList.add('cursor-pointer', 'hover:bg-black/20', 'transition-colors');
            quantity.title = 'Click to Use one | Right-click to Drop';
            
            // Left Click -> Use Item
            quantity.onclick = (e) => {
                e.preventDefault();
                window.useInventoryItem(index);
            };
            
            // Right Click / Long Press -> Drop Item
            quantity.oncontextmenu = (e) => {
                e.preventDefault();
                window.dropInventoryItem(index);
            };
        }
        
        quantity.textContent = `×${itemQty}`;
        titleRow.append(title, quantity);

        const metadata = document.createElement('p');
        metadata.className = 'text-[9px] text-ink/70 uppercase tracking-wider mt-1';
        metadata.textContent = [item.type || 'Artifact', item.rarity || 'Common', itemWeight ? `${itemWeight} lb` : 'Weight not listed'].join(' · ');
        const baseValue = item.sellValueScrap !== undefined ? item.sellValueScrap : item.baseValueScrap;
        const value = document.createElement('p');
        value.className = 'text-[10px] text-blood font-heading font-bold mt-1';
        value.textContent = `Estimated sale value: ${formatPersonalInventoryValue(baseValue)}`;

        details.append(titleRow, metadata, value);
        top.append(media, details);
        top.classList.add('cursor-pointer');
        top.title = 'Open item card';
        top.tabIndex = 0;
        top.onclick = (ev) => { if (!ev.target.closest('button')) window.openItemView(index); };
        top.onkeydown = (ev) => { if (ev.key === 'Enter' && !ev.target.closest('button')) window.openItemView(index); };
        card.appendChild(top);

        if (item.description) {
            const description = document.createElement('p');
            description.className = 'text-[10px] text-ink/80 font-serif mt-2';
            description.textContent = item.description;
            card.appendChild(description);
        }

        if (canEdit) {
            const actions = document.createElement('div');
            actions.className = 'flex flex-wrap gap-2 mt-3';
            const mk = (label, icon, cls, title, fn) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = `px-3 py-1 rounded border text-[10px] font-heading font-bold uppercase tracking-wider transition-colors ${cls}`;
                b.title = title;
                b.innerHTML = `<i class="fa-solid ${icon} mr-1"></i>`;
                b.append(label);
                b.onclick = fn;
                return b;
            };
            actions.appendChild(mk('Use', 'fa-hand-sparkles', 'border-gold text-ink hover:bg-gold/30', 'Use one (it is consumed)', () => window.useInventoryItem(index)));
            if ((parseInt(baseValue) || 0) > 0) {
                actions.appendChild(mk('Sell', 'fa-coins', 'border-gold text-ink hover:bg-gold/30', 'Sell for its listed value', () => window.sellInventoryItem(index)));
            }
            actions.appendChild(mk('Drop', 'fa-arrow-down-long', 'border-blood text-blood hover:bg-blood hover:text-parchment', 'Drop without using it', () => window.dropInventoryItem(index)));
            card.appendChild(actions);
        }

        const notes = document.createElement('textarea');
        notes.className = 'w-full mt-3 p-2 text-[11px] text-ink bg-white/30 border border-gold/30 rounded resize-y min-h-[48px]';
        notes.placeholder = 'Add personal notes about this item...';
        notes.value = item.notes || '';
        notes.readOnly = !canEdit;
        notes.addEventListener('change', () => window.saveInventoryItemNotes(item.id || item.gearArtifactId || String(index), notes.value));
        card.appendChild(notes);
        container.appendChild(card);
    });

    if (weightDisplay) {
        weightDisplay.textContent = currentWeight.toFixed(1).replace(/\.0$/, '');
        const maxWeight = parseFloat(character.maxWeight);
        if (!isNaN(maxWeight) && currentWeight > maxWeight) {
            weightDisplay.classList.add('text-red-600', 'animate-pulse');
        } else {
            weightDisplay.classList.remove('text-red-600', 'animate-pulse');
        }
    }
}

window.saveInventoryItemNotes = async (itemId, notes) => {
    const character = characters.find(item => item.id === activeCharId);
    if (!character || !(activeRole === 'dm' || character.owner === currentUser?.username || character.owner === 'DM')) return;
    const inventoryItems = [...(character.inventoryItems || [])];
    const index = inventoryItems.findIndex((item, itemIndex) => String(item.id || item.gearArtifactId || itemIndex) === String(itemId));
    if (index < 0) return;
    inventoryItems[index] = { ...inventoryItems[index], notes };
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { inventoryItems });
    window.showToast('Item notes saved.');
};
window.useInventoryItem = async (index) => {
    const character = characters.find(item => item.id === activeCharId);
    if (!character || !(activeRole === 'dm' || character.owner === currentUser?.username || character.owner === 'DM')) return;
    const inventoryItems = [...(character.inventoryItems || [])];
    if (index < 0 || index >= inventoryItems.length) return;
    
    let item = inventoryItems[index];
    let qty = parseInt(item.quantity) || 1;
    
    if (qty > 1) {
        inventoryItems[index].quantity = qty - 1;
        window.showToast(`Used 1x ${item.name || 'Item'}. (${inventoryItems[index].quantity} left)`);
    } else {
        inventoryItems.splice(index, 1);
        window.showToast(`Used last ${item.name || 'Item'}. It has disappeared.`);
    }
    
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { inventoryItems });
};

// Ask how many of a stack to act on (returns null if cancelled)
const askInventoryQty = (verb, item, max) => {
    if (max <= 1) return 1;
    const raw = prompt(`${verb} how many ${item.name || 'items'}? (1-${max})`, String(max));
    if (raw === null) return null;
    const n = parseInt(raw);
    if (isNaN(n) || n < 1 || n > max) { window.showToast(`Enter a number from 1 to ${max}.`); return null; }
    return n;
};

window.dropInventoryItem = async (index) => {
    const character = characters.find(item => item.id === activeCharId);
    if (!character || !(activeRole === 'dm' || character.owner === currentUser?.username || character.owner === 'DM')) return;
    const inventoryItems = [...(character.inventoryItems || [])];
    if (index < 0 || index >= inventoryItems.length) return;
    const item = inventoryItems[index];
    const have = Math.max(1, parseInt(item.quantity) || 1);
    const qty = askInventoryQty('Drop', item, have);
    if (qty === null) return;
    if (have <= 1 && !confirm(`Drop ${item.name || 'this item'}? It will be removed from your inventory.`)) return;
    if (qty >= have) inventoryItems.splice(index, 1);
    else inventoryItems[index] = { ...item, quantity: have - qty };
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { inventoryItems });
    window.showToast(`Dropped ${qty}x ${item.name || 'Item'}.`);
};

window.sellInventoryItem = async (index) => {
    const character = characters.find(item => item.id === activeCharId);
    if (!character || !(activeRole === 'dm' || character.owner === currentUser?.username || character.owner === 'DM')) return;
    const inventoryItems = [...(character.inventoryItems || [])];
    if (index < 0 || index >= inventoryItems.length) return;
    const item = inventoryItems[index];
    const unit = parseInt(item.sellValueScrap !== undefined ? item.sellValueScrap : item.baseValueScrap) || 0;
    if (unit <= 0) { window.showToast('This item has no sale value.'); return; }
    const have = Math.max(1, parseInt(item.quantity) || 1);
    const qty = askInventoryQty('Sell', item, have);
    if (qty === null) return;
    const total = unit * qty;
    if (!confirm(`Sell ${qty}x ${item.name || 'item'} for ${formatPersonalInventoryValue(total)}?`)) return;
    // 1 CR = 10 SC, 1 BYT = 100 SC, 1 VT = 1000 SC. Pay out in the largest coins first.
    let left = total;
    const pp = Math.floor(left / 1000); left -= pp * 1000;
    const gp = Math.floor(left / 100);  left -= gp * 100;
    const sp = Math.floor(left / 10);   left -= sp * 10;
    const cp = left;
    if (qty >= have) inventoryItems.splice(index, 1);
    else inventoryItems[index] = { ...item, quantity: have - qty };
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), {
        inventoryItems,
        currencyPP: (parseInt(character.currencyPP) || 0) + pp,
        currencyGP: (parseInt(character.currencyGP) || 0) + gp,
        currencySP: (parseInt(character.currencySP) || 0) + sp,
        currencyCP: (parseInt(character.currencyCP) || 0) + cp
    });
    window.showToast(`Sold ${qty}x ${item.name || 'Item'} for ${formatPersonalInventoryValue(total)}.`);
};

function syncSheetData() {
    const char = characters.find(c => c.id === activeCharId); 
    if (!char) return;
    const ps = document.getElementById('party-select'); 
    if (ps) { 
        ps.innerHTML = '<option value="">Unassigned</option>'; 
        parties.forEach(p => ps.innerHTML += `<option value="${p.id}">${p.name}</option>`); 
    }
    const isOwner = (currentUser && char.owner === currentUser.username) || char.owner === 'DM'; 
    const isDM = activeRole === 'dm'; 
    const canEdit = isOwner || isDM; 

    document.getElementById('btn-level-up-wizard')?.classList.toggle('hidden', !(char.milestonePending && canEdit));
    ensureLevelingMode().then(() => {
        window.renderXpBlock(char);
        const g = document.getElementById('dm-grant-single-lvl');
        if (g) { g.dataset.label = g.dataset.label || g.textContent; g.textContent = levelingMode === 'xp' ? 'Award XP' : g.dataset.label; }
    });
    document.getElementById('dm-grant-single-lvl')?.classList.toggle('hidden', !isDM);
    document.getElementById('dm-reset-roll-btn')?.classList.toggle('hidden', !isDM);

    document.querySelectorAll('#sheet-container input, #sheet-container textarea, #sheet-container select').forEach(el => { 
        if (el.tagName === 'SELECT' || el.type === 'checkbox') el.disabled = !canEdit; 
        else el.readOnly = !canEdit; 
    });
    
    document.getElementById('add-attack-btn').style.display = canEdit ? 'block' : 'none'; 
    document.getElementById('sync-btn').style.display = canEdit ? 'block' : 'none'; 
    document.getElementById('delete-char-btn').style.display = canEdit ? 'block' : 'none';
    document.querySelectorAll('.read-only-hide').forEach(el => el.classList.toggle('hidden', !canEdit));
    document.getElementById('sheet-readonly-badge').classList.toggle('hidden', canEdit);
    
    const canEditNotes = !!((currentUser && char.owner === currentUser.username) || (isDM && char.type !== 'PC'));
    const notesBar = document.getElementById('quick-notes-bar');
    if (notesBar) notesBar.style.display = canEditNotes ? '' : 'none';   // private: only the owner ever sees it
    if (canEditNotes && notesLoadedFor !== char.id) loadPrivateNotes(char.id);

    const dmUnlockCheck = document.getElementById('dm-unlock-sheet');
    if (dmUnlockCheck) dmUnlockCheck.checked = !!char.unlockedByDM;

    const isLockedProgression = !isDM && !char.unlockedByDM;
    const classInput = document.getElementById('class-input');
    const mClassBtn = document.getElementById('btn-multiclass');
    if (classInput) {
        classInput.disabled = !canEdit;
        classInput.readOnly = !canEdit;
        classInput.classList.toggle('opacity-70', !canEdit);
        classInput.classList.toggle('cursor-not-allowed', !canEdit);
        if (mClassBtn) mClassBtn.classList.toggle('hidden', !canEdit);
    }
    const maxWeightInput = document.querySelector('[data-key="maxWeight"]');
    if (maxWeightInput) {
        maxWeightInput.readOnly = !isDM;
        maxWeightInput.classList.toggle('opacity-70', !isDM);
        maxWeightInput.classList.toggle('cursor-not-allowed', !isDM);
    }

    const rollGenBtn = document.getElementById('main-gen-btn');
    if (rollGenBtn) {
        if (char.scoresGenerated && isLockedProgression) {
            rollGenBtn.classList.add('hidden');
            STATS.forEach(s => {
                const el = document.querySelector(`[data-key="${s}"]`);
                if (el) { el.readOnly = true; el.classList.add('opacity-70', 'cursor-not-allowed', 'bg-transparent'); }
            });
        } else {
            if (canEdit) rollGenBtn.classList.remove('hidden');
            STATS.forEach(s => {
                const el = document.querySelector(`[data-key="${s}"]`);
                if (el && canEdit) { 
                    el.readOnly = false;
                    el.classList.remove('opacity-70', 'cursor-not-allowed'); 
                }
            });
        }
    }
    
    const dmPanel = document.getElementById('dm-oversight-panel');
    if (dmPanel) dmPanel.classList.toggle('hidden-view', !isDM);
    document.getElementById('dm-award-dice-style')?.classList.toggle('hidden', !isDM);

    const claimBtn = document.getElementById('claim-char-btn'); 
    if (claimBtn) { 
        if (!char.owner && currentUser && char.type !== 'NPC') claimBtn.classList.remove('hidden'); 
        else claimBtn.classList.add('hidden'); 
    }

    const typeBadge = document.getElementById('sheet-type-badge');
    if (typeBadge) {
        const isCompanion = char.type === 'BEAST' && char.visibility === 'private';
        typeBadge.textContent = isCompanion ? 'COMPANION' : (char.type || 'PC');
        typeBadge.className = char.type === 'NPC' ? 'bg-purple-900 border border-purple-700 text-parchment px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest' : 
                             (isCompanion ? 'bg-green-900 border border-green-700 text-parchment px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest' :
                             'bg-blood border border-gold text-parchment px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest');
    }

    document.querySelectorAll('[data-key]').forEach(el => { 
        if (el.type === 'checkbox') { el.checked = !!char[el.dataset.key]; } 
        else { const rawVal = char[el.dataset.key]; el.value = (rawVal !== undefined && rawVal !== null) ? rawVal : ""; }
    });
    renderPersonalInventory(char, canEdit);
    renderSystemCard(char);
    renderPaths(char);

    const stress = parseInt(char.currentStress) || 0;
    const stressThreshold = parseInt(char.stressThreshold) || 10;
    document.getElementById('stress-threshold-alert')?.classList.toggle('hidden', stress < stressThreshold);
    renderTraumaRecords(char);
    renderExhaustion(char.exhaustion);
    
    const whispers = char.dmWhispers || [];
    const wl = document.getElementById('whispers-list');
    const wdb = document.getElementById('whisper-display-box');
    if (wl && wdb) {
        if (whispers.length > 0 || isDM) {
            wdb.classList.remove('hidden-view');
            wl.innerHTML = whispers.map((w, i) => `
                <div class="dm-whisper-box relative group shadow-sm">
                    <div class="flex justify-between items-start">
                        <span class="whisper-tag">DM SECRET</span>
                        ${isDM ? `<button onclick="window.deleteWhisper(${i})" class="text-blood hover:text-red-600 font-bold text-[12px] leading-none p-1">✕</button>` : ''}
                    </div>
                    <p class="text-sm italic font-serif text-black font-bold mt-1">${w.text}</p>
                </div>
            `).reverse().join('');
        } else { wdb.classList.add('hidden-view'); }
    }

    const dsBtn = document.getElementById('death-save-roll-btn');
    const saveLabel = document.getElementById('save-type-label');
    const comaActive = !!char.comaActive;
    if (dsBtn) dsBtn.textContent = comaActive ? "Roll Coma Save" : "Roll Death Save";
    if (saveLabel) saveLabel.textContent = comaActive ? "Coma Saves" : "Death Saves";

    for (let i = 1; i <= 3; i++) {
        const sDot = document.getElementById(`ds-succ-${i}`);
        const fDot = document.getElementById(`ds-fail-${i}`);
        if (sDot) sDot.className = `ds-dot ${(char.dsSucc || 0) >= i ? 'checked-succ' : ''}`;
        if (fDot) fDot.className = `ds-dot ${(char.dsFail || 0) >= i ? 'checked-fail' : ''}`;
    }

    const log = document.getElementById('dice-log'); 
    if (log) { 
        log.innerHTML = ''; 
        (char.rollHistory || []).forEach(r => { 
            const d = document.createElement('div'); 
            d.className = "flex justify-between border-b border-dashed border-[rgba(139,90,43,0.3)] py-1.5 font-serif"; 
            d.innerHTML = `<span class="text-555 font-bold italic">${r.label}</span><b class="text-blood">${r.total}</b>`; 
            log.appendChild(d); 
        }); 
    }

    const pDisplay = document.getElementById('portrait-media-display');
    if (pDisplay) {
        if (char.imageSrc) { 
            pDisplay.innerHTML = renderMedia(char.imageSrc, "w-full h-full object-cover rounded shadow-inner", char.status === 'dead' ? 'filter: grayscale(1)' : ''); 
            document.getElementById('portrait-placeholder')?.classList.add('hidden'); 
        } else { 
            pDisplay.innerHTML = ''; 
            document.getElementById('portrait-placeholder')?.classList.remove('hidden'); 
        }
    }
    
    const lc = document.getElementById('languages-list'); 
    if (lc) { 
        lc.innerHTML = ''; 
        const langs = (char.languages || []); 
        if (langs.length === 0) lc.innerHTML = '<span class="text-555 font-normal italic font-serif">None</span>'; 
        else langs.forEach((l, idx) => { 
            const d = document.createElement('div'); 
            d.className = "flex items-center gap-1 font-serif text-ink"; 
            const delBtn = canEdit ? `<button onclick="window.removeLanguageItem(${idx})" class="text-blood hover:text-red-800">×</button>` : ''; 
            d.innerHTML = `<span>${l}${idx < langs.length - 1 ? ',' : ''}</span>${delBtn}`; 
            lc.appendChild(d); 
        }); 
    }
    
    const ac = document.getElementById('attacks-list'); 
    if (ac) { 
        ac.innerHTML = ''; 
        (char.attacks || []).forEach(a => { 
            const d = document.createElement('div'); 
            d.className = "equip-row"; 
            const disabledAttr = !canEdit ? 'disabled' : ''; 
            const delBtn = canEdit ? `<button onclick="this.parentElement.remove(); window.saveCurrentCharacter();" class="text-blood hover:text-red-800 font-black">✕</button>` : ''; 
            d.innerHTML = `<input type="text" class="atk-name font-bold bg-transparent" value="${a.name}" ${disabledAttr}><input type="text" class="atk-bonus text-center bg-transparent" value="${a.bonus}" ${disabledAttr}><input type="text" class="atk-dmg text-center bg-transparent" value="${a.dmg}" ${disabledAttr}>${delBtn}`; 
            ac.appendChild(d); 
        }); 
    }

    window.calcMods(); 
    if (typeof window.updateClassSpecifics === 'function') {
        window.updateClassSpecifics();
    }

    if (char && Array.isArray(char.moves)) {
        window.renderMovesToGrid(char.moves);
    }
}

window.updateCombatUIForCharacter = (encounter) => {
    const banner = document.getElementById('sheet-turn-banner');
    const bannerText = document.getElementById('turn-banner-text');
    const heldBanner = document.getElementById('sheet-held-banner');
    const heldText = document.getElementById('held-details-text');

    if (!encounter || encounter.status === 'ended' || !encounter.combatants || encounter.combatants.length === 0) {
        if (banner) banner.classList.add('hidden');
        if (heldBanner) heldBanner.classList.add('hidden');
        return;
    }

    if (!activeCharId) return;

    const combatants = encounter.combatants;
    const currentTurnCombatant = combatants[encounter.activeTurnIndex];
    const myCombatant = combatants.find(c => c.id === activeCharId);

    if (!myCombatant) {
        if (banner) banner.classList.add('hidden');
        if (heldBanner) heldBanner.classList.add('hidden');
        return;
    }

    if (heldBanner) {
        if (myCombatant.heldAction) {
            heldBanner.classList.remove('hidden');
            if (heldText) heldText.textContent = `Trigger: ${myCombatant.heldAction.trigger} ➔ Action: ${myCombatant.heldAction.action}`;
        } else {
            heldBanner.classList.add('hidden');
        }
    }

    if (banner) {
        banner.classList.remove('hidden');
        if (currentTurnCombatant && currentTurnCombatant.id === activeCharId) {
            bannerText.textContent = "⚔️ YOUR TURN ⚔️";
            bannerText.className = "text-xl md:text-2xl font-bold uppercase tracking-widest text-gold drop-shadow-md animate-pulse";
        } else {
            const currentName = currentTurnCombatant ? currentTurnCombatant.name : 'Foe';
            bannerText.textContent = `WAITING FOR ${currentName.toUpperCase()}'S TURN`;
            bannerText.className = "text-sm font-bold uppercase tracking-widest text-gray-400";
        }
    }
};

function openEncounterPromptModal(encounter) {
    stealthRequiredSuccesses = encounter.requiredStealthRolls || 2;
    stealthCurrentSuccesses = 0;
    stealthCurrentFailures = 0;

    const modal = document.getElementById('encounter-prompt-modal');
    const title = document.getElementById('prompt-encounter-title');
    const defaultActions = document.getElementById('prompt-actions-default');
    const stealthArea = document.getElementById('prompt-stealth-area');

    if (title) title.textContent = `${(encounter.type || 'Combat').toUpperCase()} ENCOUNTER!`;
    if (defaultActions) defaultActions.classList.remove('hidden');
    if (stealthArea) stealthArea.classList.add('hidden');
    if (modal) modal.classList.remove('hidden');
}

window.playerJoinEncounter = async () => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;

    const dexMod = Math.floor(((parseInt(char.dex) || 10) - 10) / 2);
    const roll = Math.floor(Math.random() * 20) + 1;
    const initTotal = roll + dexMod;

    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'encounters', 'activeEncounter');
    const snap = await getDoc(ref);

    if (snap.exists()) {
        const encounter = snap.data();
        const combatants = encounter.combatants || [];

        if (!combatants.some(c => c.id === char.id)) {
            combatants.push({
                id: char.id,
                name: char.name || 'Hero',
                type: 'PC',
                hpCurrent: parseInt(char.hpCurrent) || parseInt(char.hpMax) || 10,
                hpMax: parseInt(char.hpMax) || 10,
                ac: parseInt(char.ac) || 10,
                dexMod: dexMod,
                initiative: initTotal,
                heldAction: null
            });

            combatants.sort((a, b) => b.initiative - a.initiative);
        }

        const updatedPrompts = (encounter.promptedCharIds || []).filter(id => id !== activeCharId);
        await updateDoc(ref, { combatants, promptedCharIds: updatedPrompts, status: 'active' });
        window.showToast(`Joined Battle! Initiative: ${initTotal}`);
    }

    document.getElementById('encounter-prompt-modal')?.classList.add('hidden');
};

window.startStealthAttempt = () => {
    document.getElementById('prompt-actions-default')?.classList.add('hidden');
    document.getElementById('prompt-stealth-area')?.classList.remove('hidden');
    document.getElementById('stealth-target-count').textContent = stealthRequiredSuccesses;
    document.getElementById('stealth-succ-count').textContent = '0';
    document.getElementById('stealth-fail-count').textContent = '0';
};

window.rollStealthForEncounter = async () => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;

    const dexMod = Math.floor(((parseInt(char.dex) || 10) - 10) / 2);
    const profBonus = parseInt(char.profBonus) || 2;
    const isProficient = !!char.prof_stealth;
    const bonus = dexMod + (isProficient ? profBonus : 0);

    const roll = Math.floor(Math.random() * 20) + 1;
    const total = roll + bonus;
    const dc = currentEncounterData?.stealthDC || 12;

    if (total >= dc) {
        stealthCurrentSuccesses++;
        window.showToast(`Stealth Passed (${total} vs DC ${dc})`);
    } else {
        stealthCurrentFailures++;
        window.showToast(`Stealth Failed (${total} vs DC ${dc})`);
    }

    document.getElementById('stealth-succ-count').textContent = stealthCurrentSuccesses;
    document.getElementById('stealth-fail-count').textContent = stealthCurrentFailures;

    if (stealthCurrentSuccesses >= stealthRequiredSuccesses) {
        window.showToast("Successfully Hidden! You slipped away unnoticed.");
        window.playerRemoveFromPrompt();
    } else if (stealthCurrentFailures >= 2) {
        window.showToast("Spotted! Entering combat...");
        window.playerJoinEncounter();
    }
};

window.playerFleeEncounter = () => {
    window.showToast("You fled from the encounter.");
    window.playerRemoveFromPrompt();
};

window.playerRemoveFromPrompt = async () => {
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'encounters', 'activeEncounter');
    const snap = await getDoc(ref);
    if (snap.exists()) {
        const encounter = snap.data();
        const updatedPrompts = (encounter.promptedCharIds || []).filter(id => id !== activeCharId);
        await updateDoc(ref, { promptedCharIds: updatedPrompts });
    }
    document.getElementById('encounter-prompt-modal')?.classList.add('hidden');
};

window.openHoldActionModal = () => {
    document.getElementById('hold-action-modal')?.classList.remove('hidden');
};

window.confirmHoldAction = async () => {
    const trigger = document.getElementById('hold-trigger-input')?.value;
    const action = document.getElementById('hold-action-input')?.value;

    if (!trigger || !action) {
        window.showToast("Please enter both a trigger and an action.");
        return;
    }

    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'encounters', 'activeEncounter');
    const snap = await getDoc(ref);
    if (snap.exists()) {
        const encounter = snap.data();
        const combatants = encounter.combatants || [];
        const myIndex = combatants.findIndex(c => c.id === activeCharId);

        if (myIndex !== -1) {
            combatants[myIndex].heldAction = { trigger, action };
            await updateDoc(ref, { combatants });
            window.showToast("Action Held!");
        }
    }

    document.getElementById('hold-action-modal')?.classList.add('hidden');
};

window.cancelHeldAction = async () => {
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'encounters', 'activeEncounter');
    const snap = await getDoc(ref);
    if (snap.exists()) {
        const encounter = snap.data();
        const combatants = encounter.combatants || [];
        const myIndex = combatants.findIndex(c => c.id === activeCharId);

        if (myIndex !== -1) {
            combatants[myIndex].heldAction = null;
            await updateDoc(ref, { combatants });
            window.showToast("Held Action Canceled");
        }
    }
};

window.endCharacterTurn = async () => {
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'encounters', 'activeEncounter');
    const snap = await getDoc(ref);
    if (snap.exists()) {
        const encounter = snap.data();
        let nextIndex = (encounter.activeTurnIndex || 0) + 1;
        let round = encounter.round || 1;

        if (nextIndex >= (encounter.combatants || []).length) {
            nextIndex = 0;
            round++;
        }

        await updateDoc(ref, {
            activeTurnIndex: nextIndex,
            round: round
        });
        window.showToast("Turn Ended");
    }
};

window.rollIndividualInitiative = async () => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;
    const dexMod = Math.floor(((parseInt(char.dex) || 10) - 10) / 2);
    const roll = getRoll(20);
    const total = roll + dexMod;
    
    const initInput = document.querySelector('[data-key="init"]');
    if (initInput) initInput.value = total;

    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { init: total });
    
    const encounterRef = doc(db, 'artifacts', appId, 'public', 'data', 'encounters', 'activeEncounter');
    const encSnap = await getDoc(encounterRef);
    if (encSnap.exists()) {
        const encounter = encSnap.data();
        const combatants = encounter.combatants || [];
        const myEntry = combatants.find(c => c.id === activeCharId);
        if (myEntry) {
            myEntry.initiative = total;
            combatants.sort((a, b) => b.initiative - a.initiative);
            await updateDoc(encounterRef, { combatants });
        }
    }

    addRollToHistory('Initiative Roll', `${total} (d20: ${roll} + DEX: ${dexMod})`);
    window.showToast(`Initiative Rolled: ${total}`);
};

window.sendDmWhisper = async () => {
    const input = document.getElementById('dm-whisper-input');
    if (!input || !input.value.trim() || !activeCharId || activeRole !== 'dm') return;
    const char = characters.find(c => c.id === activeCharId); if (!char) return;
    const whispers = [...(char.dmWhispers || [])]; whispers.push({ text: input.value.trim(), timestamp: Date.now() });
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { dmWhispers: whispers });
    input.value = ''; window.showToast("Whisper Sent");
};

window.deleteWhisper = async (idx) => {
    if (!activeCharId || activeRole !== 'dm') return;
    const char = characters.find(c => c.id === activeCharId); if (!char) return;
    const whispers = [...(char.dmWhispers || [])]; whispers.splice(idx, 1);
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { dmWhispers: whispers });
    window.showToast("Whisper Removed");
};

window.openHpAdjustmentModal = () => { 
    document.getElementById('hp-adjust-amount').value = ''; 
    document.getElementById('hp-adjustment-modal').classList.remove('hidden'); 
    document.getElementById('hp-adjust-amount').focus(); 
};

window.applyHpAdjustment = async (type) => {
    const amtIn = document.getElementById('hp-adjust-amount'); 
    const amount = parseInt(amtIn.value); 
    if (isNaN(amount) || amount <= 0) { amtIn.focus(); return; }
    const char = characters.find(c => c.id === activeCharId); 
    if (!char) return;
    let curHp = parseInt(char.hpCurrent) || 0, maxHp = parseInt(char.hpMax) || 1, tempHp = parseInt(char.tempHp) || 0, updates = {};
    
    if (type === 'dmg') { 
        let remainingDmg = amount; 
        if (tempHp > 0) { 
            const absorbed = Math.min(tempHp, remainingDmg); 
            tempHp -= absorbed; remainingDmg -= absorbed; 
            updates.tempHp = tempHp; 
        } 
        if (remainingDmg > 0) { 
            curHp = Math.max(0, curHp - remainingDmg); 
            updates.hpCurrent = curHp; 
            if (curHp === 0 && (parseInt(char.hpCurrent) || 0) > 0) {
                updates.status = 'coma';
                updates.comaActive = true;
                window.showToast(`Critical Damage! ${char.name} has fallen unconscious!`);
            } else {
                window.showToast(`Took ${amount} Damage`); 
            }
        } else {
            window.showToast(`Took ${amount} Damage (Absorbed by Temp HP)`);
        }
    } else if (type === 'heal') { 
        curHp = Math.min(maxHp, curHp + amount); 
        updates.hpCurrent = curHp; 
        if (curHp > 0 && ((parseInt(char.hpCurrent) || 0) <= 0 || char.status === 'coma')) {
            updates.status = 'alive';
            updates.comaActive = false;
            window.showToast(`Healed ${amount} HP. Awakened!`);
        } else {
            window.showToast(`Healed ${amount} HP`); 
        }
    }
    
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), updates); 
    document.getElementById('hp-adjustment-modal').classList.add('hidden');
};

const renderTraumaRecords = (char) => {
    const records = Array.isArray(char.traumaRecords) ? char.traumaRecords : [];
    const badge = document.getElementById('trauma-count-badge');
    const container = document.getElementById('trauma-records-list');
    if (badge) badge.textContent = `${records.length} ${records.length === 1 ? 'Record' : 'Records'}`;
    if (!container) return;
    container.innerHTML = records.length ? records.map((record, index) => `
        <article class="bg-[rgba(255,255,255,0.35)] border border-[rgba(139,90,43,0.3)] rounded p-3 text-left">
            <div class="flex justify-between gap-3 mb-2"><strong class="text-[10px] text-blood uppercase tracking-widest font-heading">Scar & Trauma ${index + 1}</strong><span class="text-[9px] text-gray-500">${record.createdAt ? new Date(record.createdAt).toLocaleDateString() : ''}</span></div>
            <p class="text-xs text-ink font-serif"><b>What:</b> ${record.what || ''}</p>
            <p class="text-xs text-ink font-serif"><b>Cause:</b> ${record.why || ''}</p>
            <p class="text-xs text-ink font-serif"><b>Reaction:</b> ${record.how || ''}</p>
            <p class="text-xs text-ink font-serif"><b>Strength:</b> ${record.benefit || ''}</p>
            <p class="text-xs text-ink font-serif"><b>Complication:</b> ${record.complication || ''}</p>
        </article>
    `).join('') : '<p class="text-xs text-555 italic font-serif">No scars or trauma recorded.</p>';
};

window.openTraumaAssignmentModal = () => {
    if (activeRole !== 'dm') return window.showToast('Only a DM or Admin can assign trauma.');
    ['trauma-what', 'trauma-why', 'trauma-how', 'trauma-benefit', 'trauma-complication'].forEach(id => { const input = document.getElementById(id); if (input) input.value = ''; });
    document.getElementById('trauma-assignment-modal')?.classList.remove('hidden');
};

window.assignTraumaRecord = async () => {
    if (activeRole !== 'dm' || !activeCharId) return;
    const value = id => document.getElementById(id)?.value.trim() || '';
    const record = { what: value('trauma-what'), why: value('trauma-why'), how: value('trauma-how'), benefit: value('trauma-benefit'), complication: value('trauma-complication'), createdAt: Date.now(), assignedBy: currentUser?.uid || '' };
    if (!record.what || !record.why) return window.showToast('What happened and the cause are required.');
    const char = characters.find(item => item.id === activeCharId);
    if (!char) return;
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { traumaRecords: [...(char.traumaRecords || []), record], currentStress: 0 });
        document.getElementById('trauma-assignment-modal')?.classList.add('hidden');
        window.showToast('Trauma recorded. Stress reset to 0.');
    } catch (error) {
        console.error(error);
        window.showToast('Could not record trauma.');
    }
};

const exhaustionStatuses = [
    'Disadvantage on ability checks',
    'Speed halved',
    'Disadvantage on attack rolls & saving throws',
    'Hit point maximum halved',
    'Speed reduced to 0',
    'Death'
];

const renderExhaustion = (level) => {
    const safeLevel = Math.max(0, Math.min(6, parseInt(level) || 0));
    const display = document.getElementById('exhaustion-level-display');
    const list = document.getElementById('exhaustion-status-list');
    if (display) display.textContent = safeLevel;
    if (list) list.innerHTML = exhaustionStatuses.map((status, index) => `<div class="flex items-center justify-between p-1.5 rounded border ${index < safeLevel ? 'border-blood bg-[rgba(122,27,27,0.12)] text-blood' : 'border-gray-400/30 text-gray-500'}"><span class="text-[10px] font-heading font-bold">Level ${index + 1}: ${status}</span><span class="text-[9px] font-black uppercase">${index < safeLevel ? 'Active' : 'Inactive'}</span></div>`).join('');
};

window.adjustExhaustion = async (delta, reset = false) => {
    const char = characters.find(item => item.id === activeCharId);
    if (!char) return;
    const canEdit = activeRole === 'dm' || char.owner === currentUser?.username || char.owner === 'DM';
    if (!canEdit) return window.showToast('Only the owner or DM can change exhaustion.');
    const level = reset ? 0 : Math.max(0, Math.min(6, (parseInt(char.exhaustion) || 0) + delta));
    const updates = { exhaustion: level };
    if (level === 6) {
        updates.status = 'dead';
        updates.hpCurrent = 0;
    }
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), updates);
    renderExhaustion(level);
};

window.openScoreGenModal = () => { 
    sessionRerollUsed = false; 
    document.getElementById('score-gen-modal')?.classList.remove('hidden'); 
    document.getElementById('gen-results-area')?.classList.add('hidden'); 
    document.getElementById('gen-apply-area')?.classList.add('hidden'); 
    document.getElementById('gen-controls')?.classList.remove('hidden'); 
};

window.generateScores = (method, isReroll = false) => { 
    if (method === 'standard') lastGeneratedScores = [15, 14, 13, 12, 10, 8]; 
    else { 
        if (isReroll) sessionRerollUsed = true; 
        lastGeneratedScores = Array.from({length: 6}, () => { 
            const r = [getRoll(6), getRoll(6), getRoll(6), getRoll(6)]; 
            r.sort((a,b)=>b-a); 
            return r[0]+r[1]+r[2]; 
        }).sort((a,b)=>b-a); 
    } 
    document.getElementById('gen-numbers-display').innerHTML = lastGeneratedScores.map(n => `<span class="score-line-val font-black mx-2 text-2xl text-ink font-serif">${n}</span>`).join(''); 
    document.getElementById('assign-grid').innerHTML = STATS.map(s => `<div class="bg-[rgba(255,255,255,0.4)] p-2 px-3 rounded flex justify-between items-center border border-gold"><span class="font-bold text-[10px] uppercase text-555 font-heading">${s}</span><select data-assign-stat="${s}" class="text-xs font-bold border-none bg-transparent focus:ring-0 text-ink"><option value="">-</option>${lastGeneratedScores.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select></div>`).join(''); 
    document.getElementById('gen-results-area')?.classList.remove('hidden'); 
    document.getElementById('gen-apply-area')?.classList.remove('hidden'); 
    document.getElementById('gen-controls')?.classList.add('hidden'); 
    document.getElementById('heroic-reroll-area')?.classList.toggle('hidden', method !== 'heroic' || sessionRerollUsed); 
};

window.randomizeAssignment = () => { 
    const p = [0,1,2,3,4,5].sort(()=>Math.random()-0.5); 
    Array.from(document.querySelectorAll('[data-assign-stat]')).forEach((s,i)=>s.value=p[i]); 
};

window.applyScores = async () => { 
    const selects = Array.from(document.querySelectorAll('[data-assign-stat]')); 
    const chosen = selects.map(s => s.value).filter(v => v !== ""); 
    if (chosen.length < 6 || new Set(chosen).size < 6) return window.showToast("Assign unique values to all stats"); 
    const updates = { scoresGenerated: true }; 
    selects.forEach(s => updates[s.dataset.assignStat] = lastGeneratedScores[parseInt(s.value)]); 
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), updates); 
    document.getElementById('score-gen-modal')?.classList.add('hidden'); 
    window.calcMods(); 
};

const addRollToHistory = async (label, total) => {
    if (!activeCharId) return; 
    const char = characters.find(c => c.id === activeCharId); 
    if (!char) return;
    const log = document.getElementById('dice-log'); 
    if (log) { 
        const d = document.createElement('div'); 
        d.className = "flex justify-between border-b border-dashed border-[rgba(139,90,43,0.3)] py-1.5 font-serif"; 
        d.innerHTML = `<span class="text-555 font-bold italic">${label}</span><b class="text-blood">${total}</b>`; 
        log.prepend(d); 
        if (log.children.length > 20) log.lastElementChild.remove(); 
    }
    const history = [{ label, total, timestamp: Date.now() }, ...(char.rollHistory || [])].slice(0, 20); 
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { rollHistory: history });
};

function systemRoll(label, bonus, extra) {
    const r = rollSystem(SYS.roll, { bonus, ...extra });
    document.getElementById('roll-label').textContent = label;
    document.getElementById('roll-total').textContent = String(r.total);
    document.getElementById('roll-breakdown').textContent = r.text;
    document.getElementById('dice-result-overlay').classList.remove('hidden');
    window.celebrateRoll?.(r.tag);
    addRollToHistory(label, `${r.total} · ${r.text}`);
}

function execRoll(label, bonus, extra) { 
    if (SYS.roll) return systemRoll(label, bonus, extra);
    const mode = rollMode === 'adv' ? 'advantage' : rollMode === 'dis' ? 'disadvantage' : 'normal';
    const check = window.rollD20SkillCheck?.(label, bonus, null, mode);
    if (check) {
        addRollToHistory(label, `${check.total} (Natural ${check.roll})`);
        return;
    }

    const roll = getRoll(20);
    const total = roll + bonus;
    const displayTotal = (total >= 0 ? '+' : '') + total;
    document.getElementById('roll-label').textContent = label;
    document.getElementById('roll-total').textContent = displayTotal;
    document.getElementById('roll-breakdown').textContent = `d20 (${roll}) + ${bonus}`;
    document.getElementById('dice-result-overlay').classList.remove('hidden');
    window.playDiceAnimation?.(20, String(roll));
    window.celebrateRoll?.(roll === 20 ? 'crit' : roll === 1 ? 'fumble' : null);
    addRollToHistory(label, displayTotal + ` (Natural ${roll})`);
}

window.rollStat = (s) => execRoll(`${(SYS.abil.find(a => a[0] === s) || [s, s])[1]} Check`, parseInt(document.getElementById(`mod-${s}`)?.textContent) || 0, { stat: numVal(s) || 0, rank: 0 });
window.rollSave = (s) => execRoll(`${(SYS.abil.find(a => a[0] === s) || [s, s])[1]} Save`, parseInt(document.getElementById(`save-mod-${s}`)?.textContent) || 0);
window.rollSkill = (n) => {
    const sk = SKILLS.find(x => x.n === n), safe = safeName(n);
    execRoll(`${n} Check`, parseInt(document.getElementById(`skill-mod-${safe}`)?.textContent) || 0, { stat: (sk?.s && numVal(sk.s)) || 0, rank: parseInt(document.querySelector(`[data-key="rank_${safe}"]`)?.value, 10) || 0 });
};

window.rollDice = (s) => { 
    const count = parseInt(document.getElementById('roll-count').value) || 1; 
    let label, total, breakdown; 
    if (count === 1 && rollMode !== 'normal') { 
        const r1 = getRoll(s), r2 = getRoll(s); 
        let final = rollMode === 'adv' ? Math.max(r1, r2) : Math.min(r1, r2);
        total = final; 
        label = `d${s} Roll`; 
        breakdown = `${rollMode.toUpperCase()}: (${r1}, ${r2})`;
    } else { 
        const rolls = Array.from({length: count}, () => getRoll(s)); 
        total = rolls.reduce((a, b) => a + b, 0); 
        label = `${count}d${s} Roll`; 
        breakdown = count > 1 ? `${rolls.join(' + ')} = ${total}` : `(${rolls[0]})`; 
    } 
    document.getElementById('roll-label').textContent = label; 
    document.getElementById('roll-total').textContent = total; 
    document.getElementById('roll-breakdown').textContent = breakdown; 
    document.getElementById('dice-result-overlay').classList.remove('hidden'); 
    addRollToHistory(label, total); 
    if (Number(s) === 20 && count === 1) window.celebrateRoll?.(total === 20 ? 'crit' : total === 1 ? 'fumble' : null);
};

window.setRollMode = (m) => { 
    rollMode = m; 
    document.querySelectorAll('.roll-mode').forEach(b => b.classList.remove('active-norm', 'active-adv', 'active-dis')); 
    if (m === 'normal') document.getElementById('mode-norm').classList.add('active-norm'); 
    else if (m === 'adv') document.getElementById('mode-adv').classList.add('active-adv'); 
    else if (m === 'dis') document.getElementById('mode-dis').classList.add('active-dis'); 
};


// ---------- Private character notes (stored under the player's own account) ----------
let notesLoadedFor = null, notesTimer = null, notesLoadToken = 0;
const notesKey = (id) => `chronicles:notes:${appId}:${id}`;
const notesRef = (id) => doc(db, 'users', currentUser.uid, 'private', `notes_${appId}_${id}`);
const setNotesStatus = (t) => { const el = document.getElementById('private-notes-status'); if (el) el.textContent = t; };

async function loadPrivateNotes(id) {
    const box = document.getElementById('private-notes-text');
    if (!box || !currentUser?.uid) return;
    notesLoadedFor = id;
    const token = ++notesLoadToken;
    let text = '';
    try { text = localStorage.getItem(notesKey(id)) || ''; } catch (e) { /* storage blocked */ }
    try {
        const snap = await getDoc(notesRef(id));
        if (snap.exists()) text = snap.data().content || '';
    } catch (e) { console.warn('Private notes: using this device only', e); }
    if (token !== notesLoadToken || activeCharId !== id) return;
    box.value = text;
    setNotesStatus('');
}
window.savePrivateNotes = () => {
    clearTimeout(notesTimer);
    const id = activeCharId, box = document.getElementById('private-notes-text');
    if (!id || !box || !currentUser?.uid) return;
    setNotesStatus('Saving…');
    notesTimer = setTimeout(async () => {
        const text = box.value;
        try { localStorage.setItem(notesKey(id), text); } catch (e) { /* storage blocked */ }
        try {
            await setDoc(notesRef(id), { content: text, updatedAt: Date.now() }, { merge: true });
            setNotesStatus('Saved');
        } catch (e) { console.warn('Private notes save failed', e); setNotesStatus('Saved on this device only'); }
    }, 700);
};

window.toggleNotes = (minimize) => {
    const notesBar = document.getElementById('quick-notes-bar');
    const exp = document.getElementById('notes-expanded-view');
    const min = document.getElementById('notes-minimized-view');
    if (minimize) {
        notesBar.classList.add('minimized');
        exp.classList.add('hidden');
        min.classList.remove('hidden');
    } else {
        notesBar.classList.remove('minimized');
        exp.classList.remove('hidden');
        min.classList.add('hidden');
    }
};

window.toggleRoller = (minimize) => {
    const roller = document.getElementById('quick-roll-bar');
    const exp = document.getElementById('roller-expanded-view');
    const min = document.getElementById('roller-minimized-view');
    if (minimize) {
        roller.classList.add('minimized');
        exp.classList.add('hidden');
        min.classList.remove('hidden');
    } else {
        roller.classList.remove('minimized');
        exp.classList.remove('hidden');
        min.classList.add('hidden');
    }
};

window.openMoveModal = (lvl, idx = null) => { 
    activeMoveLvl = lvl; 
    editingMoveIndex = idx; 
    const char = characters.find(c => c.id === activeCharId); 
    const moves = char?.moves || [];
    const moveType = document.getElementById('moves-selector')?.value || 'scriptcasting';
    const isScript = moveType === 'scriptcasting';
    
    document.getElementById('move-import-btn').classList.remove('hidden');
    document.getElementById('script-extra-fields').classList.toggle('hidden', !isScript);
    document.getElementById('script-scaling-field').classList.toggle('hidden', !isScript);
    document.getElementById('move-desc-label').textContent = isScript ? "Effect" : "Description";
    document.getElementById('import-view').classList.add('hidden');
    document.getElementById('modal-standard-view').classList.remove('hidden');
    
    const hint = isScript ? "Paste Script Data (NAME, SCHOOL, EFFECT, etc):" : "Paste Move/Feature Data (NAME, DESCRIPTION):";
    document.getElementById('import-hint-text').textContent = hint;
    
    if (idx !== null) { 
        const m = moves[idx]; 
        document.getElementById('move-name-in').value = m.name || ''; 
        document.getElementById('move-roll-in').value = m.roll || ''; 
        document.getElementById('move-desc-in').value = m.desc || ''; 
        document.getElementById('script-lvl-in').value = lvl;
        document.getElementById('script-school-in').value = m.school || '';
        document.getElementById('script-type-in').value = m.sType || '';
        document.getElementById('script-activation-in').value = m.activation || '';
        document.getElementById('script-range-in').value = m.range || '';
        document.getElementById('script-comp-in').value = m.comp || '';
        document.getElementById('script-duration-in').value = m.duration || '';
        document.getElementById('script-scaling-in').value = m.scaling || '';
        document.getElementById('move-modal-title').textContent = "Edit " + (isScript ? "Script" : "Move"); 
        document.getElementById('move-delete-btn').classList.remove('hidden'); 
    } else { 
        document.getElementById('move-name-in').value = ''; 
        document.getElementById('move-roll-in').value = ''; 
        document.getElementById('move-desc-in').value = ''; 
        document.getElementById('script-lvl-in').value = lvl;
        document.getElementById('script-school-in').value = '';
        document.getElementById('script-type-in').value = '';
        document.getElementById('script-activation-in').value = '';
        document.getElementById('script-range-in').value = '';
        document.getElementById('script-comp-in').value = '';
        document.getElementById('script-duration-in').value = '';
        document.getElementById('script-scaling-in').value = '';
        document.getElementById('move-modal-title').textContent = "Add " + (isScript ? "Script" : "Move") + " - " + lvl; 
        document.getElementById('move-delete-btn').classList.add('hidden'); 
    }
    document.getElementById('move-modal').classList.remove('hidden'); 
};

window.toggleImportView = () => {
    const importView = document.getElementById('import-view');
    const standardView = document.getElementById('modal-standard-view');
    const isImportHidden = importView.classList.contains('hidden');
    importView.classList.toggle('hidden', !isImportHidden);
    standardView.classList.toggle('hidden', isImportHidden);
    if (isImportHidden) {
        document.getElementById('import-paste-area').value = '';
        document.getElementById('import-paste-area').focus();
    }
};

window.executeMoveImport = () => {
    const rawText = document.getElementById('import-paste-area').value;
    if (!rawText.trim()) return;
    const moveType = document.getElementById('moves-selector')?.value || 'scriptcasting';
    const isScript = moveType === 'scriptcasting';
    const extract = (regex) => {
        const match = rawText.match(regex);
        return match ? match[1].trim() : "";
    };
    const extractBlock = (startKey, endKeys) => {
        const startIdx = rawText.indexOf(startKey);
        if (startIdx === -1) return "";
        const afterStart = rawText.substring(startIdx + startKey.length);
        let firstEndIdx = afterStart.length;
        endKeys.forEach(ek => {
            const idx = afterStart.indexOf(ek);
            if (idx !== -1 && idx < firstEndIdx) firstEndIdx = idx;
        });
        return afterStart.substring(0, firstEndIdx).trim();
    };
    
    const name = extract(/NAME:\s*(.*)/i) || extract(/\(The Name\)\s*(.*)/i);
    const roll = extract(/DICE\/EFFECT ROLL:\s*(.*)/i) || extract(/ROLL:\s*(.*)/i);
    
    if (isScript) {
        const school = extract(/SCHOOL:\s*(.*)/i);
        const type = extract(/TYPE:\s*(.*)/i);
        const activation = extract(/ACTIVATION:\s*(.*)/i);
        const range = extract(/RANGE:\s*(.*)/i);
        const comp = extract(/COMPONENTS:\s*(.*)/i);
        const duration = extract(/DURATION:\s*(.*)/i);
        const effect = extractBlock("EFFECT:", ["SCALING:", "AUTHORIZED USERS:"]);
        const scaling = extractBlock("SCALING:", ["AUTHORIZED USERS:"]);
        if (name) document.getElementById('move-name-in').value = name;
        if (roll) document.getElementById('move-roll-in').value = roll;
        if (school) document.getElementById('script-school-in').value = school;
        if (type) document.getElementById('script-type-in').value = type;
        if (activation) document.getElementById('script-activation-in').value = activation;
        if (range) document.getElementById('script-range-in').value = range;
        if (comp) document.getElementById('script-comp-in').value = comp;
        if (duration) document.getElementById('script-duration-in').value = duration;
        if (effect) document.getElementById('move-desc-in').value = effect;
        if (scaling) document.getElementById('script-scaling-in').value = scaling;
    } else {
        const desc = extractBlock("DESCRIPTION:", []) || extractBlock("(The Description)", []);
        if (name) document.getElementById('move-name-in').value = name;
        if (roll) document.getElementById('move-roll-in').value = roll;
        if (desc) document.getElementById('move-desc-in').value = desc;
    }
    window.toggleImportView();
    window.showToast("Move Parsed Successfully");
};


// ---------- Detail cards (abilities / scripts / inventory) ----------
const _evOpen = ({ kicker, title, meta, art, stats, body, extra, actions }) => {
    const $ = (id) => document.getElementById(id);
    $('ev-kicker').textContent = kicker || '';
    $('ev-title').textContent = title || '';
    $('ev-meta').textContent = meta || '';
    const artBox = $('ev-art');
    artBox.replaceChildren();
    artBox.classList.toggle('hidden', !art);
    if (art) {
        if (art.url) { const im = document.createElement('img'); im.src = art.url; im.alt = title || ''; im.onerror = () => { artBox.innerHTML = `<i class="fa-solid ${art.icon || 'fa-box-open'}"></i>`; }; artBox.appendChild(im); }
        else artBox.innerHTML = `<i class="fa-solid ${art.icon || 'fa-box-open'}"></i>`;
    }
    $('ev-stats').innerHTML = (stats || []).filter(([, v]) => v).map(([k, v]) => `<div><dt>${_esc(k)}</dt><dd>${_esc(v)}</dd></div>`).join('');
    $('ev-stats').classList.toggle('hidden', !(stats || []).some(([, v]) => v));
    $('ev-body').textContent = body || 'No description recorded.';
    $('ev-extra').innerHTML = (extra || []).filter(([, v]) => v).map(([k, v]) => `<section><h4>${_esc(k)}</h4><p>${_esc(v)}</p></section>`).join('');
    const act = $('ev-actions');
    act.replaceChildren();
    (actions || []).forEach(({ label, icon, cls, fn }) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = cls || 'fantasy-btn-alt';
        b.innerHTML = `<i class="fa-solid ${icon} mr-1"></i>`;
        b.append(label);
        b.onclick = fn;
        act.appendChild(b);
    });
    $('entry-view-modal').classList.remove('hidden');
};
window.closeEntryView = () => document.getElementById('entry-view-modal')?.classList.add('hidden');

// Gear & Artifacts materials, so spell components that name one become links (same as in the Records Codex).
let materialCache = null;
const materialNames = () => {
    if (!materialCache) {
        materialCache = [];
        getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'gearArtifacts')).then((s) => {
            materialCache = s.docs.map((d) => d.data()).filter((i) => i.visibility === 'public' && i.type === 'Material Component').map((i) => i.name);
            const c = characters.find((x) => x.id === activeCharId);
            if (materialCache.length && c?.moves) window.renderMovesToGrid(c.moves); // redraw so the links appear
        }).catch((e) => console.warn('Materials unavailable', e.code));
    }
    return materialCache;
};
document.addEventListener('click', (e) => { // capture: a material link must not also open the card
    const m = e.target.closest?.('[data-mat]');
    if (!m) return;
    e.preventDefault(); e.stopPropagation();
    location.href = `gear_artifacts.html?targetItem=${encodeURIComponent(m.dataset.mat)}&id=${encodeURIComponent(appId)}`;
}, true);

window.openMoveView = (idx) => {
    const char = characters.find(c => c.id === activeCharId);
    const m = char?.moves?.[idx];
    if (!m) return;
    const canEdit = activeRole === 'dm' || char.owner === currentUser?.username || char.owner === 'DM';
    const e = fromMove(m);
    let r = document.getElementById('sc-record');
    if (!r) {
        r = document.createElement('div'); r.id = 'sc-record'; r.className = 'modal-overlay'; r.style.zIndex = 860;
        r.onclick = (ev) => { if (ev.target === r || ev.target.closest('[data-close]')) r.classList.add('hidden'); };
        document.body.appendChild(r);
    }
    r.innerHTML = `<div class="sc-sheet modal-container max-w-3xl max-h-[90vh] overflow-y-auto relative ${e.entryType === 'features' ? 'sc-move' : ''}" role="dialog" aria-label="${cardEsc(e.name)}">
        <button type="button" data-close aria-label="Close" class="sc-close"><i class="fa-solid fa-xmark"></i></button>
        ${recordHTML(e, { names: materialNames() })}
        ${m.roll ? `<div class="sc-sheet-lists"><b>Roll</b><span>${cardEsc(m.roll)}</span></div>` : ''}
        ${canEdit ? '<div class="sc-foot"><button type="button" data-do="edit" class="fantasy-btn-alt px-4 py-2 rounded text-[10px] font-black uppercase tracking-widest"><i class="fa-solid fa-pen mr-1"></i>Edit</button><button type="button" data-do="remove" class="fantasy-btn px-4 py-2 rounded text-[10px] font-black uppercase tracking-widest"><i class="fa-solid fa-trash mr-1"></i>Remove</button></div>' : ''}
    </div>`;
    r.querySelector('[data-do="edit"]')?.addEventListener('click', () => { r.classList.add('hidden'); window.openMoveModal(m.lvl, idx); });
    r.querySelector('[data-do="remove"]')?.addEventListener('click', async () => { await window.removeMoveAt(idx); r.classList.add('hidden'); });
    r.classList.remove('hidden');
};

window.openItemView = (index) => {
    const char = characters.find(c => c.id === activeCharId);
    const item = char?.inventoryItems?.[index];
    if (!item) return;
    const canEdit = activeRole === 'dm' || char.owner === currentUser?.username || char.owner === 'DM';
    const qty = Math.max(1, parseInt(item.quantity) || 1);
    const unit = parseInt(item.sellValueScrap !== undefined ? item.sellValueScrap : item.baseValueScrap) || 0;
    const actions = [];
    if (canEdit) {
        actions.push({ label: 'Use', icon: 'fa-hand-sparkles', fn: async () => { await window.useInventoryItem(index); window.closeEntryView(); } });
        if (unit > 0) actions.push({ label: 'Sell', icon: 'fa-coins', fn: async () => { await window.sellInventoryItem(index); window.closeEntryView(); } });
        actions.push({ label: 'Drop', icon: 'fa-arrow-down-long', cls: 'ev-danger', fn: async () => { await window.dropInventoryItem(index); window.closeEntryView(); } });
    }
    _evOpen({
        kicker: item.type || 'Item',
        title: item.name || 'Unnamed Item',
        meta: [item.rarity || 'Common', `×${qty}`].join(' · '),
        art: { url: item.artUrl, icon: 'fa-box-open' },
        stats: [['Weight', item.weight ? `${item.weight} lb${qty > 1 ? ' each' : ''}` : ''], ['Sale value', unit ? formatPersonalInventoryValue(unit) + (qty > 1 ? ' each' : '') : ''], ['Quantity', String(qty)]],
        body: item.description,
        extra: [['Your Notes', item.notes]],
        actions
    });
};

// ---------- Script Codex -> Character transfer ----------
let codexEntries = [];
const _esc = (v) => (window.chrSecurity && window.chrSecurity.esc) ? window.chrSecurity.esc(v) : String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const codexLvlLabel = (lvl) => { const n = parseInt(lvl); return (!isNaN(n) && n > 0) ? `Level ${n}` : 'Tricks (0)'; };

window.openCodexPicker = async () => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;
    const isScript = (document.getElementById('moves-selector')?.value || 'scriptcasting') === 'scriptcasting';
    document.getElementById('codex-picker-title').textContent = isScript ? 'Script Codex' : 'Feature Codex';
    const sel = document.getElementById('codex-level-filter');
    sel.innerHTML = '<option value="">All levels</option>' + Array.from({length: 10}, (_, i) => `<option value="${i}">${i === 0 ? 'Tricks (0)' : 'Level ' + i}</option>`).join('');
    document.getElementById('codex-search').value = '';
    const list = document.getElementById('codex-picker-list');
    list.innerHTML = '<p class="text-center text-xs italic text-ink/70 py-8">Opening the codex...</p>';
    document.getElementById('codex-picker-modal').classList.remove('hidden');
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', `scriptCodex_${appId}`));
        codexEntries = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
        console.error(e);
        list.innerHTML = '<p class="text-center text-xs text-blood py-8">Could not load the Script Codex. Check your connection and try again.</p>';
        return;
    }
    window.renderCodexPicker();
};

window.renderCodexPicker = () => {
    const char = characters.find(c => c.id === activeCharId);
    const isScript = (document.getElementById('moves-selector')?.value || 'scriptcasting') === 'scriptcasting';
    const q = (document.getElementById('codex-search')?.value || '').toLowerCase().trim();
    const lv = document.getElementById('codex-level-filter')?.value;
    const owned = new Set((char?.moves || []).map(m => `${(m.name || '').toLowerCase()}|${codexLvlLabel(String(m.lvl).replace(/\D/g, '') || 0)}`));
    const rows = codexEntries
        .filter(e => ((e.entryType || 'scriptcasting') === 'scriptcasting') === isScript)
        .filter(e => lv === '' || lv === undefined || String(parseInt(e.level) || 0) === lv)
        .filter(e => !q || [e.name, e.school, e.lists, e.desc].some(v => String(v || '').toLowerCase().includes(q)))
        .sort((a, b) => (parseInt(a.level) || 0) - (parseInt(b.level) || 0) || String(a.name).localeCompare(String(b.name)));
    const list = document.getElementById('codex-picker-list');
    if (!rows.length) { list.innerHTML = '<p class="text-center text-xs italic text-ink/70 py-8">Nothing matches. The DM may not have published any entries here yet.</p>'; return; }
    list.innerHTML = rows.map(e => {
        const label = codexLvlLabel(e.level);
        const have = owned.has(`${(e.name || '').toLowerCase()}|${label}`);
        const meta = [label, e.school, e.activation, e.range].filter(Boolean).map(_esc).join(' • ');
        return `<div class="p-3 border border-gold/40 rounded bg-white/30 flex gap-3 items-start">
            <div class="min-w-0 flex-grow">
                <div class="font-heading font-bold uppercase text-sm text-blood">${_esc(e.name || 'Unnamed')}</div>
                <div class="text-[10px] italic text-ink/70 mt-0.5">${meta}</div>
                ${e.lists ? `<div class="text-[10px] text-ink/60 mt-0.5">Vocations: ${_esc(e.lists)}</div>` : ''}
                <div class="text-[11px] font-serif text-ink/80 mt-1 line-clamp-2">${_esc(e.desc || '')}</div>
            </div>
            <button type="button" ${have ? 'disabled' : ''} onclick="window.addFromCodex('${_esc(e.id)}')" class="fantasy-btn shrink-0 px-3 py-1 rounded text-[10px] font-bold uppercase ${have ? 'opacity-50 cursor-not-allowed' : ''}">${have ? 'Added' : 'Add'}</button>
        </div>`;
    }).join('');
};

window.addFromCodex = async (entryId) => {
    const char = characters.find(c => c.id === activeCharId);
    const e = codexEntries.find(x => x.id === entryId);
    if (!char || !e) return;
    const canEdit = activeRole === 'dm' || char.owner === currentUser?.username || char.owner === 'DM';
    if (!canEdit) { window.showToast('You can only edit your own character.'); return; }
    const isScript = (e.entryType || 'scriptcasting') === 'scriptcasting';
    const moves = [...(char.moves || [])];
    moves.push({
        name: e.name || '', roll: '', desc: e.desc || '',
        lvl: codexLvlLabel(e.level),
        type: isScript ? 'scriptcasting' : 'features',
        school: e.school || '', sType: e.sType || '', activation: e.activation || '',
        range: e.range || '', comp: e.comp || '', duration: e.duration || '',
        scaling: e.scaling || '', codexId: e.id
    });
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { moves });
        window.showToast(`${e.name || 'Entry'} added to your sheet.`);
        document.getElementById('move-modal')?.classList.add('hidden');
        window.renderCodexPicker();
    } catch (err) { console.error(err); window.showToast('Could not add that entry.'); }
};

window.removeMoveAt = async (idx) => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;
    const canEdit = activeRole === 'dm' || char.owner === currentUser?.username || char.owner === 'DM';
    if (!canEdit) return;
    const moves = [...(char.moves || [])];
    const m = moves[idx];
    if (!m || !confirm(`Remove "${m.name || 'this entry'}" from your sheet? It stays in the Codex.`)) return;
    moves.splice(idx, 1);
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { moves });
    window.showToast('Removed from your sheet.');
};

window.saveMove = async () => { 
    const char = characters.find(c => c.id === activeCharId); 
    const moves = [...(char.moves || [])]; 
    const newMove = { 
        name: document.getElementById('move-name-in').value, 
        roll: document.getElementById('move-roll-in').value, 
        desc: document.getElementById('move-desc-in').value, 
        lvl: activeMoveLvl, 
        type: document.getElementById('moves-selector')?.value || 'scriptcasting',
        school: document.getElementById('script-school-in').value,
        sType: document.getElementById('script-type-in').value,
        activation: document.getElementById('script-activation-in').value,
        range: document.getElementById('script-range-in').value,
        comp: document.getElementById('script-comp-in').value,
        duration: document.getElementById('script-duration-in').value,
        scaling: document.getElementById('script-scaling-in').value
    }; 
    if (editingMoveIndex !== null) moves[editingMoveIndex] = newMove; 
    else moves.push(newMove); 
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { moves }); 
    document.getElementById('move-modal').classList.add('hidden'); 
};

window.deleteMove = async () => { 
    const char = characters.find(c => c.id === activeCharId); 
    const moves = [...(char.moves || [])]; 
    moves.splice(editingMoveIndex, 1); 
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { moves }); 
    document.getElementById('move-modal').classList.add('hidden'); 
};

window.openMulticlassModal = () => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return window.showToast('Open a character first.');
    const classes = char.classes?.length ? char.classes : [{ name: char.class || '', level: parseInt(char.level) || 1 }];
    document.getElementById('multiclass-list').innerHTML = '';
    classes.forEach(c => window.appendMulticlassRow(c.name, c.level));
    window.mcRecalc();
    document.getElementById('multiclass-modal').classList.remove('hidden');
};

window.appendMulticlassRow = (name = '', level = 1) => {
    const div = document.createElement('div');
    div.className = 'mc-row';
    div.innerHTML = `
        <span class="mc-tag"></span>
        <input type="text" class="mc-name" placeholder="Class (e.g. Wizard)" list="mc-class-list" value="${_esc(name)}" oninput="window.mcRecalc()">
        <div class="mc-step">
            <button type="button" aria-label="Lower level" onclick="window.mcStep(this,-1)">&minus;</button>
            <input type="number" class="mc-level" value="${_esc(level)}" min="1" max="20" oninput="window.mcRecalc()">
            <button type="button" aria-label="Raise level" onclick="window.mcStep(this,1)">+</button>
        </div>
        <button type="button" class="mc-del" aria-label="Remove class" onclick="this.closest('.mc-row').remove(); window.mcRecalc()"><i class="fa-solid fa-xmark"></i></button>`;
    document.getElementById('multiclass-list').appendChild(div);
};

window.addMulticlassRow = () => { window.appendMulticlassRow('', 1); window.mcRecalc(); };
window.mcStep = (btn, d) => { const i = btn.parentElement.querySelector('.mc-level'); i.value = Math.min(20, Math.max(1, (parseInt(i.value) || 1) + d)); window.mcRecalc(); };

// Reads the rows once; used by the live counter and by Save.
function mcRead() {
    const classes = [...document.querySelectorAll('#multiclass-list .mc-row')].map(r => ({
        name: r.querySelector('.mc-name').value.trim(),
        level: Math.min(20, Math.max(1, parseInt(r.querySelector('.mc-level').value) || 1))
    })).filter(c => c.name);
    return { classes, total: classes.reduce((s, c) => s + c.level, 0) };
}

window.mcRecalc = () => {
    const rows = document.querySelectorAll('#multiclass-list .mc-row');
    rows.forEach((r, i) => {
        r.querySelector('.mc-tag').textContent = i === 0 ? 'Primary' : 'Multi';
        r.querySelector('.mc-del').disabled = rows.length === 1;
    });
    const { total } = mcRead();
    const el = document.getElementById('mc-total');
    el.textContent = `Total level ${total} / 20`;
    el.classList.toggle('over', total > 20);
};

window.saveMulticlass = async () => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;
    const { classes, total } = mcRead();
    if (!classes.length) return window.showToast('Choose at least one class.');
    if (new Set(classes.map(c => c.name.toLowerCase())).size !== classes.length) return window.showToast('Each class can only be listed once.');
    if (total > 20) return window.showToast('Total level cannot exceed 20.');
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), {
            classes, class: classes.map(c => `${c.name} ${c.level}`).join(' / '), level: total
        });
        document.getElementById('multiclass-modal').classList.add('hidden');
        window.updateLevelDependencies(total);
        window.showToast('Classes updated.');
    } catch (err) {
        console.error(err);
        window.showToast('Could not save classes. Check your connection and permissions.');
    }
};

window.saveCurrentCharacter = (m) => { 
    if (!activeCharId || !currentUser) return; 
    const char = characters.find(c => c.id === activeCharId); 
    if (!((currentUser && char.owner === currentUser.username) || char.owner === 'DM' || activeRole === 'dm')) return; 
    
    const data = {}; 
    document.querySelectorAll('[data-key]').forEach(el => data[el.dataset.key] = el.type === 'checkbox' ? el.checked : el.value); 
    
    const newHp = parseInt(data.hpCurrent) || 0;
    const oldHp = parseInt(char.hpCurrent) || 0;
    
    if (newHp <= 0 && oldHp > 0) {
        data.hpCurrent = 0; 
        data.status = 'coma';
        data.comaActive = true;
        window.showToast("Health depleted. Coma saves initiated.");
    } else if (newHp > 0 && (oldHp <= 0 || char.status === 'coma')) {
        data.status = 'alive';
        data.comaActive = false;
        window.showToast("Vitality restored. Awakened from coma.");
    }

    data.languages = char.languages || []; 
    data.attacks = Array.from(document.querySelectorAll('#attacks-list > div')).map(r => ({ name: r.querySelector('.atk-name')?.value || "", bonus: r.querySelector('.atk-bonus')?.value || "", dmg: r.querySelector('.atk-dmg')?.value || "" })); 
    data.moves = char.moves || []; 
    
    updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), data); 
    
    if (m) window.showToast("Synced"); 
    const si = document.getElementById('sync-indicator'); 
    if (si) { si.style.opacity = '1'; setTimeout(()=>si.style.opacity = '0', 1000); } 
};

window.claimCharacter = async () => { 
    const char = characters.find(c => c.id === activeCharId); 
    if (!char || char.owner) return; 
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { owner: currentUser.username }); 
    window.showToast("Character Claimed"); 
};

// Print the open character on a real, paper-style sheet (with portrait). The browser's print dialog can save it as a PDF.
window.printSheet = async () => {
    const c = characters.find(x => x.id === activeCharId); if (!c) return window.print();
    const txt = (id) => document.getElementById(id)?.textContent.trim() || '';
    const val = (k) => { const e = document.querySelector(`[data-key="${k}"]`); return e ? e.value : (c[k] ?? ''); };
    const chk = (k) => { const e = document.querySelector(`[data-key="${k}"]`); return e ? e.checked : !!c[k]; };
    const abbrOf = (k) => (SYS.abil.find(a => a[0] === k) || [])[1] || '';
    const moves = c.moves || [], isSpell = (m) => (m.type || 'scriptcasting') !== 'features';
    const vid = /\.(mp4|webm)(\?|$)/i.test(c.imageSrc || '');
    const d = {
        name: val('name'), cls: val('class'), level: val('level'), race: val('race'), bg: val('backgroundTitle'), alignment: c.alignment || '', xp: c.xp || '',
        abilities: SYS.abil.map(([k, abbr, full]) => ({ abbr, full, score: val(k), mod: txt('mod-' + k) })),
        saves: SYS.saves ? SYS.abil.map(([k, abbr]) => ({ abbr, mod: txt('save-mod-' + k), prof: chk('save_prof_' + k) })) : [],
        skills: SKILLS.map(sk => { const f = safeName(sk.n); return { name: sk.n, abbr: abbrOf(sk.s), mod: txt('skill-mod-' + f), prof: SYS.skillMode === 'rank' ? (parseInt(val('rank_' + f)) || 0) > 0 : chk('prof_' + f) }; }),
        insp: c.heroicInspiration ? '★' : '', profBonus: val('profBonus'), passive: val('passivePerception'),
        armor: val('profArmor'), weapons: val('profWeapons'), tools: val('profTools'), languages: (c.languages || []).join(', '),
        ac: val('ac'), init: val('init') || txt('mod-dex'), speed: val('speed'), hpMax: val('hpMax'), hpCur: val('hpCurrent'), hd: val('hd'),
        attacks: c.attacks || [], inventory: val('inventory'),
        coins: [['PP', 'currencyPP'], ['GP', 'currencyGP'], ['SP', 'currencySP'], ['CP', 'currencyCP']].map(([k, f]) => [k, val(f) || 0]),
        traits: val('traits'), ideals: val('ideals'), bonds: val('bonds'), flaws: val('flaws'),
        spells: moves.filter(isSpell).map(m => ({ ...m, level: m.lvl })), features: moves.filter(m => !isSpell(m)),
        age: val('age'), height: val('height'), weight: val('weight'), eyes: val('eyes'), skin: val('skin'), hair: val('hair'), appearance: val('appearance'),
        bgTitle: val('backgroundTitle'), bgDesc: val('backgroundDesc'), portrait: vid ? '' : c.imageSrc, system: SYS.name || ''
    };
    let el = document.getElementById('print-sheet');
    if (!el) { el = document.createElement('div'); el.id = 'print-sheet'; document.body.appendChild(el); }
    el.innerHTML = sheetHtml(d);
    const im = el.querySelector('img');
    if (im && !im.complete) await new Promise(r => { im.onload = im.onerror = r; setTimeout(r, 4000); }); // print only once the portrait has arrived
    document.body.classList.add('printing-sheet');
    window.addEventListener('afterprint', () => document.body.classList.remove('printing-sheet'), { once: true });
    window.print();
};

window.calcMods = () => { 
    const p = parseInt(document.querySelector('[data-key="profBonus"]')?.value) || 2; 
    let stats = {};
    STATS.forEach(s => { 
        const v = numVal(s); 
        const m = modOf(SYS, v); 
        stats[s] = {val: v, mod: m};
        const el = document.getElementById(`mod-${s}`); if(el) el.textContent = (m >= 0 ? '+' : '') + m; 
        const sp = document.querySelector(`[data-key="save_prof_${s}"]`)?.checked; 
        const sel = document.getElementById(`save-mod-${s}`); if(sel) sel.textContent = (m + (sp ? p : 0) >= 0 ? '+' : '') + (m + (sp ? p : 0)); 
    }); 
    
    const ppInput = document.querySelector('[data-key="passivePerception"]'); 
    if (ppInput && SYS.mod === 'dnd') ppInput.value = 10 + stats.wis.mod + p;
    
    SKILLS.forEach(sk => { 
        const m = sk.s ? modOf(SYS, numVal(sk.s)) : 0; 
        const safe = safeName(sk.n); 
        const add = SYS.skillMode === 'rank' ? (parseInt(document.querySelector(`[data-key="rank_${safe}"]`)?.value, 10) || 0) : (document.querySelector(`[data-key="prof_${safe}"]`)?.checked ? p : 0); 
        const sel = document.getElementById(`skill-mod-${safe}`); 
        if(sel) sel.textContent = (m + add >= 0 ? '+' : '') + (m + add); 
    });

    const armorText = (document.querySelector('[data-key="profArmor"]')?.value || "").toLowerCase();
    const classText = (document.querySelector('[data-key="class"]')?.value || "").toLowerCase();
    const aliases = window.getVocationAliases();
    const acInput = document.querySelector('[data-key="ac"]');
    if (acInput) {
        let baseAC = 10;
        let dexBonus = stats.dex.mod;
        let shieldBonus = armorText.includes('shield') ? 2 : 0;
        let wearingArmor = false;
        if (armorText.includes('light armor')) { baseAC = 11; dexBonus = stats.dex.mod; wearingArmor = true; }
        else if (armorText.includes('medium armor')) { baseAC = 14; dexBonus = Math.min(stats.dex.mod, 2); wearingArmor = true; }
        else if (armorText.includes('heavy armor')) { baseAC = 16; dexBonus = 0; wearingArmor = true; }
        if (!wearingArmor) {
            if (classText.includes(aliases['vanguard'])) { baseAC = 10 + stats.con.mod; dexBonus = stats.dex.mod; }
            else if (classText.includes(aliases['peacekeeper'])) { baseAC = 10 + stats.wis.mod; dexBonus = stats.dex.mod; }
            else { baseAC = 10; dexBonus = stats.dex.mod; }
        }
        acInput.value = baseAC + dexBonus + shieldBonus;
    }

    if (activeCharId) {
        window.autoCalcHP(false); 
    }
};

window.updateCharStatus = async (s) => { if (!activeCharId) return; await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { status: s }); };
window.toggleSheetUnlock = async (val) => { if (!activeCharId || activeRole !== 'dm') return; await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { unlockedByDM: val }); window.showToast(val ? "Progression Unlocked for Player" : "Progression Locked"); };
window.addAttackItem = () => { const c = document.getElementById('attacks-list'); const d = document.createElement('div'); d.className = "equip-row"; d.innerHTML = `<input type="text" class="atk-name font-bold bg-transparent" placeholder="Weapon"><input type="text" class="atk-bonus text-center bg-transparent" placeholder="+0"><input type="text" class="atk-dmg text-center bg-transparent" placeholder="1d8"><button onclick="this.parentElement.remove(); window.saveCurrentCharacter();" class="text-blood hover:text-red-800 font-black">✕</button>`; c.appendChild(d); };
window.addLanguageItem = async () => { const i = document.getElementById('lang-input'); if (!i.value) return; const char = characters.find(c => c.id === activeCharId); const langs = [...(char.languages || []), i.value]; await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { languages: langs }); i.value = ''; };
window.removeLanguageItem = async (idx) => { const char = characters.find(c => c.id === activeCharId); const langs = [...(char.languages || [])]; langs.splice(idx, 1); await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { languages: langs }); };

window.updateLevelDependencies = (v) => { 
    const l = parseInt(v) || 1; 
    const b = l >= 17 ? 6 : l >= 13 ? 5 : l >= 9 ? 4 : l >= 5 ? 3 : 2; 
    const pi = document.querySelector('[data-key="profBonus"]'); 
    if (pi) pi.value = b; 
    window.calcMods(); 
    window.saveCurrentCharacter(); 
};

// ======================= LEVELING (milestone or XP) =======================
let levelingMode = 'milestone', levelingLoaded = false;
const ensureLevelingMode = async () => {
    if (levelingLoaded) return levelingMode;
    try {
        const snap = await getDoc(doc(db, 'campaigns', appId));
        if (snap.exists()) levelingMode = snap.data().levelingMode === 'xp' ? 'xp' : 'milestone';
    } catch (e) { console.warn('Leveling mode unavailable, defaulting to milestone', e); }
    levelingLoaded = true;
    return levelingMode;
};
const charRef = (id) => doc(db, 'artifacts', appId, 'public', 'data', 'characters', id);
const abilMod = (score) => Math.floor(((parseInt(score) || 10) - 10) / 2);
const fmtSigned = (n) => (n >= 0 ? '+' : '') + n;

// Sheet XP bar (XP campaigns only)
window.renderXpBlock = (char) => {
    const box = document.getElementById('xp-progress');
    if (!box) return;
    box.classList.toggle('hidden', levelingMode !== 'xp');
    if (levelingMode !== 'xp') return;
    const lvl = parseInt(char.level) || 1;
    const p = xpProgress(char.xp, lvl);
    document.getElementById('xp-progress-text').textContent = p.next === null ? `${p.cur.toLocaleString()} XP · Max level` : `${p.cur.toLocaleString()} / ${p.next.toLocaleString()} XP`;
    const bar = document.getElementById('xp-progress-bar');
    bar.style.width = p.pct + '%';
    bar.classList.toggle('is-ready', p.ready);
};

const needsLevelUp = (char, xpOverride) => levelingMode === 'xp' && (parseInt(char.level) || 1) < MAX_LEVEL && (xpOverride ?? (parseInt(char.xp) || 0)) >= XP_THRESHOLDS[parseInt(char.level) || 1];

// ----- DM: award XP / grant milestone -----
let xpAwardTarget = 'party';
window.openAwardXp = (target) => {
    xpAwardTarget = target;
    document.getElementById('xp-award-amount').value = '';
    document.getElementById('xp-award-title').textContent = target === 'party' ? 'Award XP to the Party' : 'Award XP to this Character';
    document.getElementById('xp-award-hint').textContent = target === 'party' ? 'Every living player character receives this amount.' : 'Only the open character receives this amount.';
    document.getElementById('xp-award-modal').classList.remove('hidden');
    document.getElementById('xp-award-amount').focus();
};
window.confirmAwardXp = async () => {
    const amt = parseInt(document.getElementById('xp-award-amount').value);
    if (isNaN(amt) || amt === 0) { window.showToast('Enter an amount of XP.'); return; }
    const targets = xpAwardTarget === 'party' ? characters.filter(c => c.type === 'PC' && !c.isDeleted && c.status !== 'dead') : characters.filter(c => c.id === activeCharId);
    await Promise.all(targets.map(c => {
        const xp = Math.max(0, (parseInt(c.xp) || 0) + amt);
        return updateDoc(charRef(c.id), { xp, milestonePending: needsLevelUp(c, xp) || !!c.milestonePending });
    }));
    document.getElementById('xp-award-modal').classList.add('hidden');
    window.showToast(`${amt > 0 ? '+' : ''}${amt} XP → ${targets.length} character${targets.length === 1 ? '' : 's'}.`);
};
window.grantPartyMilestone = async () => {
    if (activeRole !== 'dm') return;
    if (await ensureLevelingMode() === 'xp') return window.openAwardXp('party');
    const targets = characters.filter(char => char.type === 'PC' && !char.isDeleted);
    await Promise.all(targets.map(char => updateDoc(charRef(char.id), { milestonePending: true })));
    window.showToast(`${targets.length} character${targets.length === 1 ? '' : 's'} marked for level-up.`);
};
window.grantSingleMilestone = async () => {
    if (activeRole !== 'dm' || !activeCharId) return;
    if (await ensureLevelingMode() === 'xp') return window.openAwardXp('single');
    await updateDoc(charRef(activeCharId), { milestonePending: true });
    window.showToast('Milestone granted.');
};

window.dmResetAbilityScores = async () => {
    if (activeRole !== 'dm' || !activeCharId) return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { scoresGenerated: false });
    window.showToast('Ability scores unlocked for reroll.');
};


// ----- Player: level-up wizard -----
const LU = { step: 0, steps: [], char: null, vocIdx: 0, hpGain: null, hpMethod: '', hpRoll: null, mode: 'two', a: 'str', b: 'dex', feat: '', featNotes: '', subclass: '', features: [], picks: new Set() };
const ABIL_NAMES = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
const luVocation = () => { const cl = LU.char.classes?.length ? LU.char.classes : [{ name: LU.char.class || 'warrior', level: LU.char.level || 1 }]; return { list: cl, cur: cl[Math.min(LU.vocIdx, cl.length - 1)] }; };
const luNewLevel = () => (parseInt(LU.char.level) || 1) + 1;
const luNewClassLevel = () => (parseInt(luVocation().cur.level) || 1) + 1;
const luDie = () => window.getHitDie(luVocation().cur.name);
const luIsAsi = () => ASI_LEVELS.includes(luNewClassLevel());
const luNeedsSubclass = () => luNewClassLevel() === SUBCLASS_LEVEL && !(LU.char.archetype || LU.char.subclass);
const luAbilityChanges = () => {
    const out = {};
    if (!luIsAsi()) return out;
    if (LU.mode === 'two') out[LU.a] = (out[LU.a] || 0) + 2;
    else if (LU.mode === 'split') { out[LU.a] = (out[LU.a] || 0) + 1; out[LU.b] = (out[LU.b] || 0) + 1; }
    return out;
};
const luAsiValid = () => {
    if (!luIsAsi()) return true;
    if (LU.mode === 'feat') return LU.feat.trim().length > 0;
    if (LU.mode === 'split' && LU.a === LU.b) return false;
    return Object.entries(luAbilityChanges()).every(([k, v]) => (parseInt(LU.char[k]) || 10) + v <= 20);
};

window.openLevelUpWizard = async () => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char || !char.milestonePending) return;
    if ((parseInt(char.level) || 1) >= MAX_LEVEL) { window.showToast('This character is already at the maximum level.'); return; }
    Object.assign(LU, { char, step: 0, vocIdx: 0, hpGain: null, hpMethod: '', hpRoll: null, mode: 'two', a: 'str', b: 'dex', feat: '', featNotes: '', subclass: '', features: [], picks: new Set() });
    document.getElementById('level-up-modal').classList.remove('hidden');
    await luLoadFeatures();
    luRender();
};

const luLoadFeatures = async () => {
    LU.features = []; LU.picks = new Set();
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', `scriptCodex_${appId}`));
        const voc = String(luVocation().cur.name || '').toLowerCase();
        const lvl = luNewClassLevel();
        LU.features = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => (e.entryType || 'scriptcasting') !== 'scriptcasting' && (parseInt(e.level) || 0) === lvl && (!String(e.lists || '').trim() || String(e.lists).toLowerCase().includes(voc)));
        LU.features.forEach(f => LU.picks.add(f.id));
    } catch (e) { console.warn('Codex features unavailable', e); }
};

const luBuildSteps = () => {
    LU.steps = ['ascend', 'hp'];
    if (luIsAsi() || luNeedsSubclass()) LU.steps.push('choices');
    LU.steps.push('review');
};
const STEP_TITLES = { ascend: 'What\'s New', hp: 'Hit Points', choices: 'Your Choices', review: 'Confirm' };

function luRender() {
    luBuildSteps();
    const el = (id) => document.getElementById(id);
    const step = LU.steps[LU.step];
    const { list, cur } = luVocation();
    const newLvl = luNewLevel(), newCls = luNewClassLevel();
    el('lu-dots').innerHTML = LU.steps.map((s, i) => `<li class="${i === LU.step ? 'on' : i < LU.step ? 'done' : ''}"><span>${i < LU.step ? '<i class="fa-solid fa-check"></i>' : i + 1}</span>${STEP_TITLES[s]}</li>`).join('');
    el('lu-from').textContent = parseInt(LU.char.level) || 1;
    el('lu-to').textContent = newLvl;
    el('lu-name').textContent = LU.char.name || 'Adventurer';
    const body = el('lu-body');
    const die = luDie(), con = abilMod(LU.char.con);
    const asiChg = luAbilityChanges();
    const conBonusFromAsi = (asiChg.con || 0);
    let html = '';

    if (step === 'ascend') {
        const oldPb = profBonusFor(LU.char.level), newPb = profBonusFor(newLvl);
        const cat = typeof window.getVocationCategory === 'function' ? window.getVocationCategory(cur.name) : null;
        const rows = [
            `<li><i class="fa-solid fa-heart-pulse"></i><div><b>Hit points</b><span>Roll or take the average of a d${die}, plus your Constitution modifier (${fmtSigned(con)}).</span></div></li>`,
            `<li><i class="fa-solid fa-dice-d20"></i><div><b>+1 Hit Die</b><span>You gain another d${die} to spend on short rests.</span></div></li>`,
            newPb > oldPb ? `<li class="hot"><i class="fa-solid fa-star"></i><div><b>Proficiency bonus ${fmtSigned(oldPb)} → ${fmtSigned(newPb)}</b><span>Applies to every save, skill and attack you are proficient in.</span></div></li>` : `<li><i class="fa-solid fa-star"></i><div><b>Proficiency bonus stays ${fmtSigned(newPb)}</b><span>It next increases at level ${[5, 9, 13, 17].find(l => l > newLvl) || '—'}.</span></div></li>`,
            luIsAsi() ? `<li class="hot"><i class="fa-solid fa-arrow-up-right-dots"></i><div><b>Ability Score Improvement</b><span>Raise one score by 2, two scores by 1, or take a feat. No score may exceed 20.</span></div></li>` : '',
            luNeedsSubclass() ? `<li class="hot"><i class="fa-solid fa-code-branch"></i><div><b>Choose your subclass / archetype</b><span>Level ${SUBCLASS_LEVEL} is when your path specialises.</span></div></li>` : '',
            cat && cat.tierKey !== 'none' ? `<li><i class="fa-solid fa-book-open"></i><div><b>Scripts &amp; spells</b><span>Check your class table for new slots and known scripts, then use <em>Add from Codex</em> to learn them.</span></div></li>` : ''
        ].join('');
        const feats = LU.features.length ? `<h4 class="lu-h">New ${_esc(cur.name)} features at level ${newCls}</h4><ul class="lu-feats">${LU.features.map(f => `<li><label><input type="checkbox" ${LU.picks.has(f.id) ? 'checked' : ''} onchange="window.luTogglePick('${_esc(f.id)}', this.checked)"><span><b>${_esc(f.name)}</b><em>${_esc((f.desc || '').slice(0, 140))}${(f.desc || '').length > 140 ? '…' : ''}</em></span></label></li>`).join('')}</ul><p class="lu-note">Ticked features are added to your Abilities &amp; Scripts when you confirm.</p>` : `<p class="lu-note">No ${_esc(cur.name)} features for level ${newCls} are in your Script Codex yet. Ask your DM, or add them by hand afterwards.</p>`;
        html = (list.length > 1 ? `<label class="lu-field">Level up which vocation?<select onchange="window.luSetVoc(this.value)">${list.map((c, i) => `<option value="${i}" ${i === LU.vocIdx ? 'selected' : ''}>${_esc(c.name)} (level ${c.level || 1} → ${(parseInt(c.level) || 1) + 1})</option>`).join('')}</select></label>` : '')
            + `<ul class="lu-gains">${rows}</ul>${feats}`;
    }

    if (step === 'hp') {
        const avg = Math.floor(die / 2) + 1;
        const total = LU.hpGain;
        html = `<p class="lu-lead">Your hit die is a <b>d${die}</b>. Your Constitution modifier (<b>${fmtSigned(con)}</b>) is added to the result.</p>
        <div class="lu-hp">
            <button type="button" class="lu-card ${LU.hpMethod === 'roll' ? 'sel' : ''}" onclick="window.luRollHp()"><i class="fa-solid fa-dice-d20"></i><b>Roll the die</b><span>d${die} ${con >= 0 ? '+' : '−'} ${Math.abs(con)}<br>Risky, but you might roll big.</span></button>
            <button type="button" class="lu-card ${LU.hpMethod === 'avg' ? 'sel' : ''}" onclick="window.luAvgHp()"><i class="fa-solid fa-scale-balanced"></i><b>Take the average</b><span>${avg} ${con >= 0 ? '+' : '−'} ${Math.abs(con)} = ${Math.max(1, avg + con)}<br>Safe and steady.</span></button>
        </div>
        <div class="lu-hp-result ${total === null ? 'empty' : ''}" id="lu-hp-result">${total === null ? 'Choose a method' : `<small>${LU.hpMethod === 'roll' ? `Rolled ${LU.hpRoll} on the d${die}` : 'Average'} ${fmtSigned(con)}</small><strong>+${total} HP</strong>`}</div>`;
    }

    if (step === 'choices') {
        let h = '';
        if (luNeedsSubclass()) h += `<label class="lu-field">Subclass / archetype<input type="text" value="${_esc(LU.subclass)}" placeholder="e.g. Path of the Ember" oninput="window.luSet('subclass', this.value)"></label>`;
        if (luIsAsi()) {
            const opt = (sel) => Object.entries(ABIL_NAMES).map(([k, n]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${n} (${parseInt(LU.char[k]) || 10})</option>`).join('');
            h += `<h4 class="lu-h">Ability Score Improvement</h4>
            <div class="lu-tabs">
              <button type="button" class="${LU.mode === 'two' ? 'on' : ''}" onclick="window.luSetMode('two')">+2 to one</button>
              <button type="button" class="${LU.mode === 'split' ? 'on' : ''}" onclick="window.luSetMode('split')">+1 to two</button>
              <button type="button" class="${LU.mode === 'feat' ? 'on' : ''}" onclick="window.luSetMode('feat')">Take a feat</button>
            </div>`;
            if (LU.mode !== 'feat') {
                h += `<div class="lu-asi"><label class="lu-field">${LU.mode === 'two' ? 'Raise (+2)' : 'First (+1)'}<select onchange="window.luSet('a', this.value)">${opt(LU.a)}</select></label>`
                    + (LU.mode === 'split' ? `<label class="lu-field">Second (+1)<select onchange="window.luSet('b', this.value)">${opt(LU.b)}</select></label>` : '') + `</div>`;
                if (!luAsiValid()) h += `<p class="lu-warn">${LU.mode === 'split' && LU.a === LU.b ? 'Pick two different abilities.' : 'No ability score can go above 20.'}</p>`;
            } else {
                h += `<label class="lu-field">Feat name<input type="text" value="${_esc(LU.feat)}" placeholder="e.g. Tough" oninput="window.luSet('feat', this.value)"></label>
                      <label class="lu-field">What it does (optional)<textarea rows="3" oninput="window.luSet('featNotes', this.value)">${_esc(LU.featNotes)}</textarea></label>
                      <p class="lu-note">Feats are an optional rule; check that your DM allows them.</p>`;
            }
        }
        html = h;
    }

    if (step === 'review') {
        const oldHpMax = parseInt(LU.char.hpMax) || 0;
        const conGain = conBonusFromAsi ? Math.floor(((parseInt(LU.char.con) || 10) + conBonusFromAsi - 10) / 2) - con : 0;
        const retro = conGain * newLvl;
        const rows = [
            ['Level', `${parseInt(LU.char.level) || 1} → ${newLvl}`],
            ['Vocation', `${cur.name}: ${cur.level || 1} → ${newCls}`],
            ['Hit points', `${oldHpMax} → ${oldHpMax + (LU.hpGain || 0) + retro}  (+${(LU.hpGain || 0) + retro})`],
            ['Hit dice', `${(parseInt(LU.char.hdCurrent) || 0)} → ${(parseInt(LU.char.hdCurrent) || 0) + 1} available`],
            ['Proficiency', `${fmtSigned(profBonusFor(LU.char.level))} → ${fmtSigned(profBonusFor(newLvl))}`]
        ];
        if (luNeedsSubclass() && LU.subclass.trim()) rows.push(['Subclass', LU.subclass.trim()]);
        if (luIsAsi()) rows.push(['Improvement', LU.mode === 'feat' ? `Feat: ${LU.feat}` : Object.entries(asiChg).map(([k, v]) => `${ABIL_NAMES[k]} ${parseInt(LU.char[k]) || 10} → ${(parseInt(LU.char[k]) || 10) + v}`).join(', ')]);
        const picked = LU.features.filter(f => LU.picks.has(f.id));
        if (picked.length) rows.push(['New features', picked.map(f => f.name).join(', ')]);
        html = `<dl class="lu-review">${rows.map(([k, v]) => `<div><dt>${_esc(k)}</dt><dd>${_esc(v)}</dd></div>`).join('')}</dl>${retro ? '<p class="lu-note">Your Constitution modifier rises, so your maximum HP is also adjusted for earlier levels.</p>' : ''}`;
    }

    body.innerHTML = html;
    const last = LU.step === LU.steps.length - 1;
    const canNext = step === 'hp' ? LU.hpGain !== null : step === 'choices' ? (luAsiValid() && (!luNeedsSubclass() || true)) : true;
    el('lu-back').classList.toggle('invisible', LU.step === 0);
    const nxt = el('lu-next');
    nxt.classList.toggle('hidden', last);
    nxt.disabled = !canNext;
    nxt.classList.toggle('opacity-50', !canNext);
    el('lu-confirm').classList.toggle('hidden', !last);
}

window.luNext = () => { if (LU.step < LU.steps.length - 1) { LU.step++; luRender(); } };
window.luBack = () => { if (LU.step > 0) { LU.step--; luRender(); } };
window.luSet = (k, v) => { LU[k] = v; if (k === 'a' || k === 'b' || k === 'feat') luRender(); };
window.luSetMode = (m) => { LU.mode = m; luRender(); };
window.luSetVoc = async (i) => { LU.vocIdx = parseInt(i) || 0; LU.hpGain = null; LU.hpMethod = ''; await luLoadFeatures(); luRender(); };
window.luTogglePick = (id, on) => { on ? LU.picks.add(id) : LU.picks.delete(id); };
window.luRollHp = () => {
    const die = luDie(), con = abilMod(LU.char.con);
    LU.hpMethod = 'roll';
    const box = document.getElementById('lu-hp-result');
    let ticks = 0;
    const timer = setInterval(() => {
        if (box) box.innerHTML = `<small>Rolling d${die}…</small><strong class="tumbling">${1 + Math.floor(Math.random() * die)}</strong>`;
        if (++ticks >= 12) {
            clearInterval(timer);
            LU.hpRoll = getRoll(die);
            LU.hpGain = Math.max(1, LU.hpRoll + con);
            luRender();
            if (LU.hpRoll === die) window.showToast(`Maximum roll! ${die}!`);
        }
    }, 70);
};
window.luAvgHp = () => { const die = luDie(); LU.hpMethod = 'avg'; LU.hpRoll = null; LU.hpGain = Math.max(1, Math.floor(die / 2) + 1 + abilMod(LU.char.con)); luRender(); };
window.closeLevelUp = () => document.getElementById('level-up-modal')?.classList.add('hidden');

window.confirmLevelUp = async () => {
    const char = characters.find(c => c.id === LU.char?.id);
    if (!char || LU.hpGain === null || !luAsiValid()) return;
    const btn = document.getElementById('lu-confirm');
    btn.disabled = true;
    try {
        const { list, cur } = luVocation();
        const classes = list.map(c => ({ ...c }));
        const sel = classes[Math.min(LU.vocIdx, classes.length - 1)];
        sel.level = (parseInt(sel.level) || 1) + 1;
        const newLevel = (parseInt(char.level) || 1) + 1;
        const chg = luAbilityChanges();
        const updates = {};
        Object.entries(chg).forEach(([k, v]) => { updates[k] = (parseInt(char[k]) || 10) + v; });
        const oldCon = abilMod(char.con), newCon = abilMod(updates.con ?? char.con);
        const retro = (newCon - oldCon) * newLevel;   // CON bonus applies to every level
        const gain = LU.hpGain + retro;
        updates.level = newLevel;
        updates.classes = classes;
        updates.hpMax = (parseInt(char.hpMax) || 0) + gain;
        updates.hpCurrent = (parseInt(char.hpCurrent) || 0) + gain;
        updates.hdCurrent = (parseInt(char.hdCurrent) || 0) + 1;
        updates.hd = classes.map(c => `${parseInt(c.level) || 1}d${window.getHitDie(c.name)}`).join(' + ');
        updates.profBonus = profBonusFor(newLevel);
        if (luNeedsSubclass() && LU.subclass.trim()) updates.archetype = LU.subclass.trim();
        if (luIsAsi() && LU.mode === 'feat' && LU.feat.trim()) updates.feats = [...(char.feats || []), { name: LU.feat.trim(), notes: LU.featNotes.trim(), level: newLevel }];
        const picked = LU.features.filter(f => LU.picks.has(f.id));
        if (picked.length) {
            updates.moves = [...(char.moves || []), ...picked.map(f => ({ name: f.name || '', roll: '', desc: f.desc || '', lvl: codexLvlLabel(f.level), type: 'features', school: '', sType: '', activation: f.activation || '', range: f.range || '', comp: '', duration: f.duration || '', scaling: f.scaling || '', codexId: f.id }))];
        }
        updates.levelHistory = [...(char.levelHistory || []), { level: newLevel, vocation: cur.name, hp: gain, at: Date.now() }].slice(-40);
        updates.milestonePending = levelingMode === 'xp' ? needsLevelUp({ ...char, level: newLevel }) : false;
        await updateDoc(charRef(char.id), updates);
        window.closeLevelUp();
        window.celebrateLevelUp?.(newLevel);
        window.showToast(`Level ${newLevel} reached!`);
    } catch (e) {
        console.error(e);
        window.showToast('Could not complete the level-up. Try again.');
    } finally { btn.disabled = false; }
};


window.rest = async (t) => { 
    const char = characters.find(x => x.id === activeCharId); 
    if (!char) return window.showToast('Open a character sheet first.');
    if (t === 'long') { 
        const maxHd = parseInt(char.level) || 1;
        const currentHd = parseInt(char.hdCurrent) || 0;
        const regain = Math.max(1, Math.floor(maxHd / 2));
        const newHd = Math.min(maxHd, currentHd + regain);
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { hpCurrent: char.hpMax, tempHp: 0, dsSucc: 0, dsFail: 0, hdCurrent: newHd }); 
        window.showToast("Long Rest: Recovered HP & " + regain + " HD"); 
    } 
    else { 
        const conMod = Math.floor(((char.con || 10) - 10) / 2); 
        const hdText = char.hd || "1d8";
        const dieMatch = hdText.match(/d(\d+)/);
        const dieType = dieMatch ? dieMatch[1] : "8";
        document.getElementById('sr-con-mod-display').textContent = (conMod >= 0 ? '+' : '') + conMod; 
        document.getElementById('sr-con-mod-display').dataset.mod = conMod; 
        document.getElementById('sr-hd-available').textContent = (char.hdCurrent || 0) + " / " + (char.level || 1);
        document.getElementById('sr-die-type-label').textContent = "d" + dieType;
        document.getElementById('sr-roll-result-area').classList.add('hidden');
        const spendBtn = document.getElementById('sr-spend-btn');
        if ((char.hdCurrent || 0) <= 0) { 
            spendBtn.disabled = true; 
            spendBtn.classList.add('opacity-50', 'cursor-not-allowed'); 
            spendBtn.textContent = "No Hit Dice Left"; 
        } else { 
            spendBtn.disabled = false; 
            spendBtn.classList.remove('opacity-50', 'cursor-not-allowed'); 
            spendBtn.textContent = "Roll 1 Hit Die (d" + dieType + ")"; 
        }
        document.getElementById('short-rest-modal').classList.remove('hidden'); 
    }
};

window.confirmShortRest = async () => { 
    const char = characters.find(x => x.id === activeCharId);
    if (!char || (char.hdCurrent || 0) <= 0) return;
    const hdText = char.hd || "1d8";
    const dieMatch = hdText.match(/d(\d+)/);
    const dieSize = dieMatch ? parseInt(dieMatch[1]) : 8;
    const conMod = parseInt(document.getElementById('sr-con-mod-display').dataset.mod) || 0; 
    const roll = getRoll(dieSize);
    const gain = Math.max(0, roll + conMod);
    const newHp = Math.min(parseInt(char.hpMax) || gain, (parseInt(char.hpCurrent) || 0) + gain);
    const newHdCount = (char.hdCurrent || 0) - 1;
    
    document.getElementById('sr-roll-result-area').classList.remove('hidden');
    document.getElementById('sr-last-roll-total').textContent = "+" + gain + " HP";
    document.getElementById('sr-last-roll-breakdown').textContent = "(" + roll + " + " + conMod + ")";
    document.getElementById('sr-hd-available').textContent = newHdCount + " / " + (char.level || 1);
    
    const spendBtn = document.getElementById('sr-spend-btn');
    if (newHdCount <= 0) { 
        spendBtn.disabled = true; 
        spendBtn.classList.add('opacity-50', 'cursor-not-allowed'); 
        spendBtn.textContent = "No Hit Dice Left"; 
    }
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { hpCurrent: newHp, hdCurrent: newHdCount });
    addRollToHistory(`Spent Hit Die (d${dieSize})`, `+${gain} HP`);
};

window.toggleDS = async (type, num) => {
    const char = characters.find(c => c.id === activeCharId); 
    if (!char) return;
    const isOwner = (currentUser && char.owner === currentUser.username) || char.owner === 'DM';
    const isDM = activeRole === 'dm'; 
    if (!isOwner && !isDM) return;
    const key = type === 'succ' ? 'dsSucc' : 'dsFail';
    const newVal = (char[key] || 0) === num ? num - 1 : num;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { [key]: newVal });
};

window.rollDeathSave = async () => {
    const char = characters.find(c => c.id === activeCharId); 
    if (!char || char.status === 'dead' || (char.status === 'coma' && !char.comaActive) || char.hpCurrent > 0) return;
    const roll = getRoll(20);
    let s = char.dsSucc || 0, f = char.dsFail || 0, updates = {}, msg = "";
    const isComa = !!char.comaActive;
    
    if (isComa) {
        if (roll === 20) { 
            updates = { hpCurrent: 1, dsSucc: 0, dsFail: 0, comaActive: false, status: 'alive', exhaustion: (parseInt(char.exhaustion) || 0) + 1 }; 
            msg = "NATURAL 20! Awakening (HP 1, Exhaustion +1)."; 
        } else if (roll === 1) { 
            f += 2; 
            updates.currentStress = (parseInt(char.currentStress) || 0) + 1; 
            const comp = COMA_COMPLICATIONS[Math.floor(Math.random() * COMA_COMPLICATIONS.length)]; 
            msg = "NATURAL 1! +1 Stress, 2 Failures & Complication: " + comp; 
        } else if (roll >= 12) { 
            s += 1; msg = "Coma Success (" + roll + ")"; 
        } else { 
            f += 1; msg = "Coma Failure (" + roll + ")"; 
        }
        
        if (s >= 3) { updates = { hpCurrent: 1, dsSucc: 0, dsFail: 0, comaActive: false, status: 'alive', exhaustion: (parseInt(char.exhaustion) || 0) + 1 }; msg += " — Awakened!"; } 
        else if (f >= 3) { updates.status = 'dead'; msg += " — Deceased."; }
    } else {
        if (roll === 20) { 
            updates = { hpCurrent: 1, dsSucc: 0, dsFail: 0, status: 'alive' }; 
            msg = "NATURAL 20! Back on your feet with 1 HP."; 
        } else if (roll === 1) { 
            f += 2; 
            updates.currentStress = (parseInt(char.currentStress) || 0) + 1; 
            msg = "NATURAL 1! +1 Stress & 2 Failures marked."; 
        } else if (roll >= 10) { 
            s += 1; msg = "Success (" + roll + ")"; 
        } else { 
            f += 1; msg = "Failure (" + roll + ")"; 
        }
        
        if (s >= 3) { updates = { status: 'alive', dsSucc: 0, dsFail: 0 }; msg += " — Stabilized!"; } 
        else if (f >= 3) { updates.status = 'dead'; msg += " — Deceased."; }
    }
    
    if (updates.status !== 'alive' && updates.status !== 'dead') { updates.dsSucc = s; updates.dsFail = f; }
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), updates);
    addRollToHistory(isComa ? "Coma Save" : "Death Save", msg); 
    window.showToast(msg);
};

window.triggerDeleteModal = () => {
    const char = characters.find(c => c.id === activeCharId); if (!char) return;
    window.resetDeleteModal(); const isA = !!char.isDeleted;
    document.getElementById('archive-btn')?.classList.toggle('hidden', isA);
    document.getElementById('restore-btn')?.classList.toggle('hidden', !isA);
    document.getElementById('delete-modal')?.classList.remove('hidden');
};

window.showPermDeleteConfirm = () => { document.getElementById('delete-stage-1')?.classList.add('hidden'); document.getElementById('delete-stage-confirm')?.classList.remove('hidden'); };
window.resetDeleteModal = () => { document.getElementById('delete-stage-1')?.classList.remove('hidden'); document.getElementById('delete-stage-confirm')?.classList.add('hidden'); };
const activeCharRef = () => doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId);
// ----- The story ends: heroes can be retired as NPCs, kept in this world for the next campaign -----
let campaignEnded = null;
const npcPatch = (why) => ({ type: 'NPC', visibility: 'unpublished', linkedUsername: null, retiredFrom: 'PC', retiredBecause: why, retiredAt: Date.now(), isDeleted: false });
const escH = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
window.renderEndedBanner = () => {
    const el = document.getElementById('ended-banner'); if (!el) return;
    const isDM = activeRole === 'dm', mine = characters.filter(c => c.type === 'PC' && c.owner === currentUser?.username);
    document.getElementById('btn-end-story')?.classList.toggle('hidden', !isDM || !!campaignEnded);
    el.classList.toggle('hidden', !campaignEnded);
    if (!campaignEnded) return;
    el.innerHTML = `<b class="font-heading uppercase tracking-widest text-gold">${campaignEnded === 'tpk' ? 'The party has fallen.' : 'The story is complete.'}</b>
        <p class="my-2">${isDM ? 'Retire heroes as NPCs so you can use them in a new campaign in this world.' : 'Your Dungeon Master can keep your hero in this world as an NPC. Would you like that?'}</p>
        ${isDM ? `<button class="fantasy-btn px-3 py-1 rounded text-xs mr-2" onclick="window.openEndModal(true)">Choose heroes to retire</button><button class="fantasy-btn-alt px-3 py-1 rounded text-xs" onclick="window.reopenStory()">Reopen the story</button>`
        : mine.map(c => `<button class="fantasy-btn px-3 py-1 rounded text-xs mr-2 mb-1" onclick="window.retireOne('${escH(c.id)}')">Retire ${escH(c.name)} as an NPC</button>`).join('') || '<i>You have no heroes here.</i>'}`;
};
window.retireOne = async (cid) => { try { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', cid), npcPatch(campaignEnded || 'retired')); window.showToast('Retired as an NPC. Your DM can find them in the NPC section.'); } catch (e) { console.error(e); window.showToast('That did not work.'); } };
window.openEndModal = (already) => {
    const pcs = characters.filter(c => c.type === 'PC');
    document.getElementById('end-list').innerHTML = pcs.map(c => `<label class="block"><input type="checkbox" data-end="${escH(c.id)}" checked> ${escH(c.name)} <small>${escH(c.owner || '')}${c.status === 'dead' || c.isDeleted ? ' · fallen' : ''}</small></label>`).join('') || '<i>No heroes to retire.</i>';
    document.getElementById('end-modal').classList.remove('hidden');
};
window.confirmEnd = async () => {
    const kind = document.querySelector('input[name=end-kind]:checked').value, ids = [...document.querySelectorAll('[data-end]:checked')].map(i => i.dataset.end);
    try {
        for (const cid of ids) await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', cid), npcPatch(kind));
        if (!campaignEnded) await updateDoc(doc(db, 'campaigns', appId), { ended: kind, endedAt: Date.now() });
        campaignEnded = campaignEnded || kind; document.getElementById('end-modal').classList.add('hidden'); window.renderEndedBanner(); window.showToast(ids.length ? `${ids.length} hero${ids.length > 1 ? 'es' : ''} retired as NPCs.` : 'The story has ended.');
    } catch (e) { console.error(e); window.showToast('That did not work. Check your connection and permissions.'); }
};
window.reopenStory = async () => { try { await updateDoc(doc(db, 'campaigns', appId), { ended: null, endedAt: null }); campaignEnded = null; window.renderEndedBanner(); } catch (e) { window.showToast('That did not work.'); } };
window.retireAsNpc = () => manageAction(async () => { await updateDoc(activeCharRef(), npcPatch('retired')); window.closeSheet(); }, 'Retired as an NPC. Your DM can find them in the NPC section.');

async function manageAction(fn, okMsg) {
    if (!activeCharId) return;
    try { await fn(); document.getElementById('delete-modal')?.classList.add('hidden'); window.showToast(okMsg); }
    catch (err) { console.error(err); window.showToast('That did not work. Check your connection and permissions.'); }
}
window.archiveCharacter = () => manageAction(async () => { await updateDoc(activeCharRef(), { isDeleted: true, status: 'dead' }); window.closeSheet(); }, 'Moved to the Graveyard.');
window.restoreCharacter = () => manageAction(async () => { await updateDoc(activeCharRef(), { isDeleted: false, status: 'alive', comaActive: false }); }, 'Recovered from the Graveyard.');
window.executePermDelete = () => manageAction(async () => { await deleteDoc(activeCharRef()); window.closeSheet(); }, 'Character deleted.');
window.openManageParty = (id) => { const p = parties.find(x => x.id === id); if (!p) return; activeManagePartyId = id; document.getElementById('manage-party-name').value = p.name; window.resetPartyManageState(); document.getElementById('manage-party-modal').classList.remove('hidden'); };
window.resetPartyManageState = () => { document.getElementById('party-manage-main').classList.remove('hidden'); document.getElementById('party-manage-delete').classList.add('hidden'); };
window.confirmDeletePartyState = () => { document.getElementById('party-manage-main').classList.add('hidden'); document.getElementById('party-manage-delete').classList.remove('hidden'); };
window.savePartyRename = async () => { if (!activeManagePartyId) return; const n = document.getElementById('manage-party-name').value; if (!n) return window.showToast("Name required"); await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'parties', activeManagePartyId), { name: n }); document.getElementById('manage-party-modal').classList.add('hidden'); window.showToast("Party Renamed"); };
window.executeDeleteParty = async () => { if (!activeManagePartyId) return; const af = characters.filter(c => c.partyId === activeManagePartyId); for (const char of af) { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', char.id), { partyId: "" }); } await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'parties', activeManagePartyId)); document.getElementById('manage-party-modal').classList.add('hidden'); window.showToast("Party Disbanded"); };

const setupListeners = () => {
    if (!currentUser) return;
    onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), (snap) => { 
        characters = snap.docs.map(d => ({id: d.id, ...d.data()})); 
        window.renderDashboard(); 
        if (activeCharId) syncSheetData(); 
        window.renderEndedBanner?.();
        const openId = urlParams.get('open'); // set by the guided builder
        if (openId && !openedFromUrl && characters.some(c => c.id === openId)) { openedFromUrl = true; window.openSheet(openId); }
    });
    
    onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'parties'), (snap) => { 
        parties = snap.docs.map(d => ({id: d.id, ...d.data()})); 
        window.renderDashboard(); 
        if (activeCharId) syncSheetData(); 
    });

    onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'encounters', 'activeEncounter'), (docSnap) => {
        if (!docSnap.exists()) {
            if (lastKnownEncounterStatus && lastKnownEncounterStatus !== 'ended') {
                window.showToast("The Encounter has concluded.");
            }
            lastKnownEncounterStatus = 'ended';
            currentEncounterData = null;
            document.getElementById('sheet-turn-banner')?.classList.add('hidden');
            document.getElementById('sheet-held-banner')?.classList.add('hidden');
            document.getElementById('encounter-prompt-modal')?.classList.add('hidden');
            return;
        }

        const encounter = docSnap.data();
        currentEncounterData = encounter;

        if (encounter.status === 'ended') {
            if (lastKnownEncounterStatus !== 'ended') {
                window.showToast("The Dungeon Master has ended the encounter.");
                lastKnownEncounterStatus = 'ended';
            }
            document.getElementById('sheet-turn-banner')?.classList.add('hidden');
            document.getElementById('sheet-held-banner')?.classList.add('hidden');
            document.getElementById('encounter-prompt-modal')?.classList.add('hidden');
            return;
        }

        lastKnownEncounterStatus = encounter.status || 'active';

        if (activeCharId && encounter.promptedCharIds && encounter.promptedCharIds.includes(activeCharId)) {
            const isAlreadyCombatant = (encounter.combatants || []).some(c => c.id === activeCharId);
            if (!isAlreadyCombatant && encounter.status === 'prompting') {
                openEncounterPromptModal(encounter);
            } else {
                document.getElementById('encounter-prompt-modal')?.classList.add('hidden');
            }
        } else {
            document.getElementById('encounter-prompt-modal')?.classList.add('hidden');
        }

        window.updateCombatUIForCharacter(encounter);
    });
};

onAuthStateChanged(auth, async (u) => {
    if (!u) {
        try { window.location.href = "../../home/index.html"; } catch(e) {
            document.getElementById('initial-loading').innerHTML = `<i class="fa-solid fa-triangle-exclamation text-6xl text-blood mb-6"></i><h2 class="font-heading text-2xl text-blood">Authentication Required</h2>`;
        }
        return;
    }
    
    try {
        if (u.isAnonymous) {
            currentUser = { uid: u.uid, email: null, username: "Guest Traveler", role: 'player' };
        } else {
            const userDoc = await getDoc(doc(db, 'users', u.uid));
            if (userDoc.exists()) {
                currentUser = { uid: u.uid, email: u.email, ...userDoc.data() };
            } else {
                currentUser = { uid: u.uid, email: u.email, username: u.displayName || 'Traveler', role: 'player' };
            }
        }

        if (u.email === 'admin@chronicles.com') {
            currentUser.__admin = true;   // site owner override
        }
        activeRole = await (async () => { try { if (currentUser.__admin) return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })(); // DM is per-campaign: the realm's creator (or co-DM)
        currentUser.diceStyles = currentUser.diceStyles?.length ? currentUser.diceStyles : ['ember'];
        window.applyDiceProfile?.(currentUser);

        if (appId !== "demo_campaign") {
            const campDoc = await getDoc(doc(db, 'campaigns', appId));
            if (campDoc.exists()) {
                document.getElementById('main-campaign-title').innerText = campDoc.data().name;
                document.title = `${campDoc.data().name} - Manager`;
                applySystem(campDoc.data().system);
                campaignEnded = campDoc.data().ended || null;
            }
        }

        document.getElementById('user-display-name').innerText = currentUser.username;
        
        const isDM = activeRole === 'dm';
        document.getElementById('btn-create-npc')?.classList.toggle('hidden', !isDM);
        document.getElementById('nav-encounters')?.classList.toggle('hidden', !isDM);
        document.getElementById('create-actions')?.classList.toggle('hidden', !!u.isAnonymous);
        document.getElementById('dm-party-levelup-bar')?.classList.toggle('hidden', !isDM);
        document.getElementById('btn-campaign-settings')?.classList.toggle('hidden', !isDM);
        document.getElementById('btn-dm-screen')?.classList.toggle('hidden', !isDM);
        window.renderEndedBanner?.();
        
        // NEW: Unhide DM shop controls inside the modal
        document.getElementById('shop-dm-controls')?.classList.toggle('hidden', !isDM);

        document.getElementById('initial-loading').classList.add('hidden');
        document.getElementById('dashboard-screen').classList.remove('hidden');
        
        setupListeners();

        if (!isDM) {
            const ownedCharactersQuery = query(
                collection(db, 'artifacts', appId, 'public', 'data', 'characters'),
                where('ownerId', '==', u.uid)
            );
            onSnapshot(ownedCharactersQuery, snapshot => {
                snapshot.docs.forEach(characterDoc => {
                    const character = characterDoc.data();
                    if (!character.isDeleted && (!character.type || character.type === 'PC')) {
                        initializePlayerLootListener(characterDoc.id);
                    }
                });
            }, error => {
                console.error('Could not subscribe to player Loot Discoveries:', error);
                window.showToast('Could not connect to Loot Discoveries. Check Firebase permissions.');
            });
        }

        onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'settings'), (docSnap) => {
            if (docSnap.exists()) {
                campaignSettings = docSnap.data();
                applyCampaignSettings(campaignSettings);
                if (activeCharId) {
                    window.calcMods();
                    if (typeof window.updateClassSpecifics === 'function') {
                        window.updateClassSpecifics();
                    }
                    syncSheetData();
                }
            }
        }, (err) => console.error("Terminology Sync Error:", err));

    } catch (error) {
        console.error(error);
        document.getElementById('initial-loading').innerHTML = `<h2 class="font-heading text-2xl text-blood">Database Access Denied</h2>`;
    }
});

window.renderMovesToGrid = function(movesArr) {
    if (!movesArr || !Array.isArray(movesArr)) return;

    if (typeof window.updateClassSpecifics === 'function') {
        window.updateClassSpecifics();
    }

    const currentViewMode = document.getElementById('moves-selector')?.value || 'scriptcasting';
    const isDM = activeRole === 'dm';
    const char = characters.find(c => c.id === activeCharId);
    const canEdit = char && ((currentUser && char.owner === currentUser.username) || char.owner === 'DM' || isDM);

    movesArr.forEach((move, idx) => {
        const moveType = move.type || 'scriptcasting';
        if (moveType !== currentViewMode) return;

        let containerId = "";
        const lvlStr = String(move.lvl || "").toLowerCase();

        if (moveType === "scriptcasting") {
            if (lvlStr.includes("trick") || lvlStr.includes("0")) {
                containerId = "script-list-trick";
            } else {
                const lvlNum = lvlStr.replace(/\D/g, "");
                containerId = `script-list-tier-${lvlNum || 1}`;
            }
        } else {
            const lvlNum = lvlStr.replace(/\D/g, "");
            containerId = `feature-list-lvl-${lvlNum || 1}`;
        }

        const targetElem = document.getElementById(containerId);
        if (targetElem) {
            const wrap = document.createElement("div");
            const btn = (act, icon, label) => `<button type="button" class="sc-edit" data-act="${act}" title="${label}" aria-label="${label}"><i class="fa-solid ${icon}"></i></button>`;
            wrap.innerHTML = cardHTML(fromMove(move), { names: materialNames(), actions: canEdit ? btn('edit', 'fa-pen', 'Edit') + btn('remove', 'fa-trash', 'Remove from sheet') : '' });
            const moveBadge = wrap.firstElementChild;
            const open = () => window.openMoveView(idx);
            moveBadge.onclick = (ev) => {
                const b = ev.target.closest("[data-act]");
                if (!b) return open();
                ev.stopPropagation();
                if (b.dataset.act === "edit") window.openMoveModal(move.lvl, idx); else window.removeMoveAt(idx);
            };
            moveBadge.onkeydown = (ev) => { if (ev.target === moveBadge && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); open(); } };

            targetElem.appendChild(moveBadge);
        }
    });
};

// ---- Game-system card: the stats/resources this system adds beyond the standard sheet ----
function renderSystemCard(char) {
    const sec = document.getElementById('system-section'), box = document.getElementById('system-fields');
    if (!sec) return;
    const card = SYS.card || [];
    sec.classList.toggle('hidden', !card.length);
    document.getElementById('system-card-title').textContent = SYS.cardTitle || SYS.name;
    document.getElementById('system-card-note').textContent = SYS.cardNote || `Extra fields for ${SYS.name}. Open the System Guide (bottom left) for how it plays.`;
    const ro = !!document.querySelector('[data-key="name"]')?.readOnly;
    const cls = 'w-full bg-transparent border-b border-dashed border-gray-400 text-ink';
    box.innerHTML = card.map(f => {
        const v = escapeHtml(char['sys_' + f.k] ?? ''), key = `data-key="sys_${f.k}"`, r = ro ? ' readonly' : '';
        const field = f.t === 'a' ? `<textarea ${key} rows="3" class="${cls}"${r}>${v}</textarea>` : `<input ${key} type="${f.t === 'n' ? 'number' : 'text'}" value="${v}" class="${cls}"${r}>`;
        return `<div class="${f.t === 'a' ? 'col-span-2 md:col-span-4' : ''}">${field}<label class="tiny-label">${escapeHtml(f.l)}</label></div>`;
    }).join('');
    window.calcMods?.();
}

// ---- Paths (sub-classes), read from the Handbook vocation that matches the character's class ----
const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch]));
let vocationCache = null;
async function loadVocations() {
    if (vocationCache) return vocationCache;
    try { vocationCache = (await getDocs(collection(db, 'artifacts', appId, 'public', 'data', `handbookVocations_${appId}`))).docs.map(d => ({ id: d.id, ...d.data() })); }
    catch (e) { console.warn('Paths: handbook unavailable', e.code); vocationCache = []; }
    return vocationCache;
}
async function pathsForChar(char) {
    const { pathsFor, strip } = await import('../../../assets/storybook-core.js');
    const names = (Array.isArray(char.classes) && char.classes.length ? char.classes.map(c => c.name) : [char.class]).map(n => strip(n).toLowerCase()).filter(Boolean);
    const out = [];
    (await loadVocations()).filter(v => names.includes(strip(v.name).toLowerCase())).forEach(v => pathsFor(v).forEach(p => out.push({ ...p, voc: strip(v.name) })));
    return out;
}
async function renderPaths(char) {
    const pick = document.getElementById('path-pick');
    if (!pick) return;
    let paths = [];
    try { paths = await pathsForChar(char); } catch (e) { console.warn('Paths unavailable', e); }
    if (activeCharId !== char.id) return; // user switched sheets while loading
    window.__paths = paths;
    pick.innerHTML = paths.length ? paths.map((p, i) => `<option value="${i}">${escapeHtml(p.name)} (${escapeHtml(p.voc)})</option>`).join('') : '<option value="">No paths in the Handbook for this class yet</option>';
    document.getElementById('path-pick-btn').disabled = !paths.length;
    document.getElementById('path-current').textContent = char.archetype || 'None yet';
    const cur = paths.find(p => p.name.toLowerCase() === String(char.archetype || '').trim().toLowerCase());
    document.getElementById('path-features').innerHTML = cur ? `${cur.desc ? `<p>${escapeHtml(cur.desc)}</p>` : ''}<ul class="list-disc ml-5">${cur.features.map(f => `<li><b>${f.level ? 'Level ' + escapeHtml(f.level) + ' · ' : ''}${escapeHtml(f.h)}</b>${f.t ? ' — ' + escapeHtml(f.t) : ''}</li>`).join('')}</ul>` : '';
}
window.choosePath = async () => {
    const char = characters.find(c => c.id === activeCharId), p = (window.__paths || [])[+document.getElementById('path-pick').value];
    if (!char || !p) return;
    const { planPath } = await import('../../../assets/storybook-core.js');
    const { updates } = planPath(p.voc, p, { ...char, ...Object.fromEntries([...document.querySelectorAll('[data-key]')].map(el => [el.dataset.key, el.value])) });
    Object.entries(updates).forEach(([k, v]) => { const el = document.querySelector(`[data-key="${k}"]`); if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } });
    document.getElementById('path-current').textContent = p.name;
    renderPaths({ ...char, ...updates });
    window.showToast?.(`Path chosen: ${p.name}`);
};

document.addEventListener('input', (e) => { 
    if (e.target.dataset.key) { 
        if (autoSaveTimer) clearTimeout(autoSaveTimer); 
        autoSaveTimer = setTimeout(() => window.saveCurrentCharacter(), 1000); 
    } 
});

window.openPlayerShopModal = async () => {
    try {
        const shopRef = doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'activeShop');
        const shopSnap = await getDoc(shopRef);
        
        if (shopSnap.exists() && shopSnap.data().isOpen) {
            const data = shopSnap.data();
            
            // Reset modifiers upon entering
            shopDiscountMultiplier = 1.0;
            shopSecretsUnlocked = false;
            stealModeActive = false;
            currentShopItems = data.items || [];
            
            // NEW: Dynamically update the merchant's name
            const merchantName = data.merchantName || 'Wandering Merchant';
            const nameEl = document.getElementById('shop-merchant-name');
            if (nameEl) nameEl.textContent = merchantName;
            
            document.getElementById('player-shop-modal').classList.remove('hidden');
            window.updateShopWalletDisplay();
            window.renderShopItems();
        } else {
            document.getElementById('shop-closed-modal').classList.remove('hidden');
        }
    } catch (e) {
        console.error("Failed to verify shop status:", e);
        document.getElementById('shop-closed-modal').classList.remove('hidden');
    }
};

window.updateShopWalletDisplay = async () => {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;

    // 1. Get Personal Currency (Coin Pouch)
    const pp = parseInt(char.currencyPP) || 0; // Volt
    const gp = parseInt(char.currencyGP) || 0; // Byte
    const sp = parseInt(char.currencySP) || 0; // Circuit
    const cp = parseInt(char.currencyCP) || 0; // Scrap

    // 2. Get Party Currency (Backpack)
    let partyPP = 0, partyGP = 0, partySP = 0, partyCP = 0;
    try {
        const backpackRef = doc(db, 'artifacts', appId, 'public', 'data', 'backpacks', 'party-cache');
        const backpackSnap = await getDoc(backpackRef);
        if (backpackSnap.exists()) {
            const data = backpackSnap.data();
            partyPP = parseInt(data.currencyVT) || 0;
            partyGP = parseInt(data.currencyBYT) || 0;
            partySP = parseInt(data.currencyCR) || 0;
            partyCP = parseInt(data.currencySC) || 0;
        }
    } catch(e) {
        console.warn("Could not fetch party backpack for shop display.", e);
    }

    // 3. Inject the data into the UI, overwriting "Calculating Purchasing Power..."
    const walletContainer = document.getElementById('player-wallet-display');
    if (walletContainer) {
        walletContainer.innerHTML = `
            <div class="w-full flex flex-col items-start md:items-end border-b border-gold/30 pb-2 mb-2">
                <span class="text-[9px] text-gray-400 font-heading uppercase mb-1">Personal Coin Pouch</span>
                <div class="flex gap-2 text-[11px]">
                    <span class="text-blue-300" title="Volt">${pp} VT</span>
                    <span class="text-yellow-500" title="Byte">${gp} BYT</span>
                    <span class="text-gray-300" title="Circuit">${sp} CR</span>
                    <span class="text-[#b87333]" title="Scrap">${cp} SC</span>
                </div>
            </div>
            <div class="w-full flex flex-col items-start md:items-end">
                <span class="text-[9px] text-gray-400 font-heading uppercase mb-1">Party Backpack</span>
                <div class="flex gap-2 text-[11px]">
                    <span class="text-blue-300" title="Volt">${partyPP} VT</span>
                    <span class="text-yellow-500" title="Byte">${partyGP} BYT</span>
                    <span class="text-gray-300" title="Circuit">${partySP} CR</span>
                    <span class="text-[#b87333]" title="Scrap">${partyCP} SC</span>
                </div>
            </div>
        `;
    }
};

window.openPlayerShopModal = async () => {
    try {
        const shopRef = doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'activeShop');
        const shopSnap = await getDoc(shopRef);
        
        if (shopSnap.exists() && shopSnap.data().isOpen) {
            document.getElementById('player-shop-modal').classList.remove('hidden');
            window.updateShopWalletDisplay();
        } else {
            document.getElementById('shop-closed-modal').classList.remove('hidden');
        }
    } catch (e) {
        console.error("Failed to verify shop status:", e);
        document.getElementById('shop-closed-modal').classList.remove('hidden');
    }
};

// ADD: Skill Roll Action Logic[cite: 2]
window.rollShopSkill = (skillName) => {
    if (!activeCharId) return;
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;
    
    // Find the skill bonus dynamically based on existing logic
    const safeName = skillName.toLowerCase().replace(/ /g, '_');
    const skillElement = document.getElementById(`skill-mod-${safeName}`);
    const bonus = skillElement ? parseInt(skillElement.textContent) : 0;
    
    window.rollD20SkillCheck ? window.rollD20SkillCheck(`${skillName} (Shop)`, bonus) : window.rollSkill(skillName);
};

// UPDATE: Two-Step Transaction Initialization[cite: 2]
window.initiateShopPurchase = (itemId, itemName, costStr) => {
    document.getElementById('shop-action-desc').innerHTML = `You are about to purchase <b>${itemName}</b> for <b>${costStr}</b>.`;
    
    // Populate dropdown to select fund source
    const controls = document.getElementById('shop-action-controls');
    controls.innerHTML = `
        <label class="block text-[10px] text-gray-400 font-heading uppercase mb-1">Fund Source</label>
        <select id="shop-fund-source" class="w-full bg-[#0a0a0a] border border-gold rounded p-2 text-white font-serif text-sm">
            <option value="personal">Personal Coin Pouch</option>
            <option value="party">Party Backpack</option>
        </select>
    `;
    
    const confirmBtn = document.getElementById('btn-confirm-shop-action');
    confirmBtn.textContent = "Deal";
    confirmBtn.onclick = () => window.executeShopPurchase(itemId, document.getElementById('shop-fund-source').value);
    
    document.getElementById('shop-currency-action-modal').classList.remove('hidden');
};

window.executeShopPurchase = async (itemId, fundSource) => {
    // Add logic here to deduct from appropriate wallet (char.currency vs party.currency)
    // and append item to char.inventoryItems.
    
    document.getElementById('shop-currency-action-modal').classList.add('hidden');
    window.showToast("Transaction Complete!");
};