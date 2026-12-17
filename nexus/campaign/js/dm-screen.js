import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { 
    getFirestore, collection, doc, updateDoc, getDoc, onSnapshot, setDoc, getDocs 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

import { initializeDmShopMonitor } from './merchant-shop.js';
import { initializeDmLootMonitor } from './mine-loot.js';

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
const appId = urlParams.get('id') || urlParams.get('campaignId') || "demo_campaign";

let characters = [];
let currentUser = null;
let activeCharId = null;
let rollMode = 'normal';
let activeMoveLvl = null;
let editingMoveIndex = null;

const STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

window.showToast = (m) => { 
    const t = document.getElementById('toast'); 
    if(t){ 
        t.textContent = m; 
        t.style.opacity = '1'; 
        setTimeout(() => { t.style.opacity = '0'; }, 4000); 
    } 
};

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        document.getElementById('initial-loading').innerHTML = `<h2 class="font-heading text-2xl text-blood">Authentication Required</h2>`;
        return;
    }

    // DM access is per-campaign: only the realm's creator (or a co-DM) may open its DM Screen.
    const isOwnerAdmin = user.email === 'admin@chronicles.com';
    let role = isOwnerAdmin ? 'dm' : 'player';
    if (!isOwnerAdmin && !user.isAnonymous) {
        try {
            const camp = await getDoc(doc(db, 'campaigns', appId));
            if (camp.exists() && (camp.data().dmId === user.uid || (camp.data().coDmIds || []).includes(user.uid))) role = 'dm';
        } catch (e) { console.error('Could not verify DM status', e); }
    }

    if (role !== 'dm') {
        document.getElementById('initial-loading').innerHTML = `
            <i class="fa-solid fa-lock text-6xl text-blood mb-6"></i>
            <h2 class="font-heading text-2xl text-blood">Only this realm's Dungeon Master can open the DM Screen</h2>
            <button onclick="window.location.href='characters.html?id=${appId}'" class="mt-6 fantasy-btn px-6 py-2 rounded">Return</button>
        `;
        return;
    }

    currentUser = user;
    window.isDmAuthenticated = true;
    document.getElementById('initial-loading').classList.add('hidden');

    if (typeof window.applyDiceProfile === 'function') {
        window.applyDiceProfile({
            activeDiceStyle: currentUser.activeDiceStyle || 'ember',
            diceStyles: ['ember', 'frost', 'verdant', 'void', 'gold']
        });
    }

    if (typeof initializeDmShopMonitor === 'function') {
        initializeDmShopMonitor();
    }
    if (typeof initializeDmLootMonitor === 'function') {
        initializeDmLootMonitor();
    }

    loadRoster();
});

function loadRoster() {
    onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), (snap) => {
        characters = snap.docs.map(d => ({ id: d.id, ...d.data() }))
                              .filter(c => !c.isDeleted);
        renderRoster();
        if (activeCharId) window.selectCharacter(activeCharId); 
    });
}

function renderRoster(filterText = "") {
    const rosterList = document.getElementById('roster-list');
    if (!rosterList) return;
    rosterList.innerHTML = '';
    
    const companionIds = characters.map(c => c.companionId).filter(Boolean);

    const filteredChars = characters.filter(c => {
        const name = (c.name || '').toLowerCase();
        const charClass = (c.class || '').toLowerCase();
        const type = (c.type || 'PC').toLowerCase();
        const search = filterText.toLowerCase();

        const matchesSearch = name.includes(search) || charClass.includes(search) || type.includes(search);
        const isNotCompanion = !companionIds.includes(c.id);

        return matchesSearch && isNotCompanion;
    });

    if (filteredChars.length === 0) {
        rosterList.innerHTML = '<p class="text-gray-500 text-xs text-center p-4">No characters found in database.</p>';
        return;
    }

    filteredChars.sort((a, b) => {
        const tA = (a.type || 'PC').toUpperCase();
        const tB = (b.type || 'PC').toUpperCase();
        if (tA === tB) return (a.name || '').localeCompare(b.name || '');
        if (tA === 'PC') return -1;
        if (tB === 'PC') return 1;
        return 0;
    });

    filteredChars.forEach(c => {
        const div = document.createElement('div');
        const isSelected = c.id === activeCharId ? 'selected' : '';
        const hpColor = (c.hpCurrent <= 0) ? 'text-gray-500' : ((c.hpCurrent <= c.hpMax / 2) ? 'text-blood' : 'text-green-500');
        const typeBadge = c.type === 'NPC' ? 'bg-purple-900' : (c.type === 'BEAST' ? 'bg-green-900' : 'bg-blood');

        div.className = `roster-card bg-black border border-gray-600 rounded flex flex-col relative overflow-hidden ${isSelected}`;
        
        const sheetLink = (!c.type || c.type === 'PC') 
            ? `<a href="characters.html?id=${appId}" target="_blank" onclick="event.stopPropagation();" class="absolute top-2 right-12 text-gray-500 hover:text-gold text-xs transition-colors" title="Open Characters Dashboard"><i class="fa-solid fa-up-right-from-square"></i></a>` 
            : '';

        let innerHtml = `
            <div class="p-3 relative flex-grow cursor-pointer" onclick="window.selectCharacter('${c.id}')">
                <span class="absolute top-2 right-2 text-[8px] font-heading font-black text-white px-2 py-0.5 rounded uppercase tracking-widest ${typeBadge}">${c.type || 'PC'}</span>
                ${sheetLink}

                <div class="flex items-center gap-3">
                    <div class="w-10 h-10 rounded bg-gray-800 border border-gold overflow-hidden flex items-center justify-center text-xs shrink-0">
                        ${c.imageSrc ? `<img src="${c.imageSrc}" class="w-full h-full object-cover">` : '👤'}
                    </div>
                    <div class="min-w-0 pr-16">
                        <h4 class="text-parchment font-heading font-bold text-sm truncate">${c.name || 'Unknown'}</h4>
                        <p class="text-gray-400 text-[9px] uppercase tracking-wider font-heading truncate">Lvl ${c.level || 1} ${c.class || ''}</p>
                    </div>
                </div>
                <div class="grid grid-cols-3 gap-1 mt-2">
                    <div class="mini-stat"><span>AC</span><span class="text-parchment">${c.ac || 10}</span></div>
                    <div class="mini-stat"><span>HP</span><span class="${hpColor}">${c.hpCurrent || 0}</span></div>
                    <div class="mini-stat"><span>PP</span><span class="text-parchment">${c.passivePerception || 10}</span></div>
                </div>
            </div>
        `;

        if (c.companionId) {
            const pet = characters.find(p => p.id === c.companionId && !p.isDeleted);
            if (pet) {
                const petHpColor = (pet.hpCurrent <= 0) ? 'text-gray-500' : ((pet.hpCurrent <= pet.hpMax / 2) ? 'text-blood' : 'text-green-500');
                const petMedia = pet.imageSrc ? `<img src="${pet.imageSrc}" class="w-7 h-7 rounded-full object-cover border border-gold">` : `<div class="w-7 h-7 rounded-full bg-gray-900 border border-gold flex items-center justify-center text-[8px]">🐾</div>`;
                
                innerHtml += `
                    <div class="bg-black/90 border-t border-gray-700 p-2 flex items-center gap-3 hover:bg-gray-800 transition-colors cursor-pointer" onclick="event.stopPropagation(); window.selectCharacter('${pet.id}')">
                        ${petMedia}
                        <div class="flex-grow min-w-0">
                            <span class="block text-[7px] font-bold uppercase text-gold tracking-widest leading-none mb-0.5 font-heading">Companion</span>
                            <span class="text-[10px] font-bold text-gray-300 leading-none font-heading truncate block">${pet.name || 'Unknown'}</span>
                        </div>
                        <div class="text-right font-heading shrink-0 flex items-center gap-3">
                            <div><span class="block text-[7px] text-gray-500 font-bold uppercase mb-0.5">AC</span><span class="text-xs text-parchment">${pet.ac || 10}</span></div>
                            <div><span class="block text-[7px] text-gray-500 font-bold uppercase mb-0.5">HP</span><span class="text-xs ${petHpColor}">${pet.hpCurrent || 0}/${pet.hpMax || 10}</span></div>
                        </div>
                    </div>
                `;
            }
        }

        div.innerHTML = innerHtml;
        rosterList.appendChild(div);
    });
}

window.filterRoster = () => {
    const text = document.getElementById('roster-search').value;
    renderRoster(text);
};

window.selectCharacter = (id) => {
    activeCharId = id;
    renderRoster(document.getElementById('roster-search').value);

    const c = characters.find(char => char.id === id);
    if (!c) return;

    document.getElementById('no-selection-view').classList.add('hidden');
    document.getElementById('character-detail-view').classList.remove('hidden');

    const isEditable = c.type === 'NPC' || c.type === 'BEAST';

    const setField = (elemId, value) => {
        const el = document.getElementById(elemId);
        if (el) {
            el.value = value || '';
            el.readOnly = !isEditable;
            if (isEditable) {
                el.classList.add('hover:bg-white/30', 'cursor-text');
                el.classList.remove('cursor-default', 'opacity-80');
            } else {
                el.classList.remove('hover:bg-white/30', 'cursor-text');
                el.classList.add('cursor-default', 'opacity-80');
            }
        }
    };

    setField('detail-name', c.name);
    setField('detail-meta', c.class || `${c.type || 'PC'} Lvl ${c.level || 1}`);
    setField('detail-ac', c.ac);
    setField('detail-hpCurrent', c.hpCurrent);
    setField('detail-hpMax', c.hpMax);
    setField('detail-passivePerception', c.passivePerception);

    const portrait = document.getElementById('detail-portrait');
    portrait.innerHTML = c.imageSrc ? `<img src="${c.imageSrc}" class="w-full h-full object-cover">` : '👤';

    setField('detail-backgroundTitle', c.backgroundTitle);
    setField('detail-backgroundDesc', c.backgroundDesc);
    setField('detail-notes', c.notes);

    setField('detail-traits', c.traits);
    setField('detail-ideals', c.ideals);
    setField('detail-bonds', c.bonds);
    setField('detail-flaws', c.flaws);

    const statsContainer = document.getElementById('detail-stats');
    statsContainer.innerHTML = '';
    STATS.forEach(s => {
        const val = parseInt(c[s]) || 10;
        const mod = Math.floor((val - 10) / 2);
        const saveProf = c[`save_prof_${s}`] ? (parseInt(c.profBonus) || 2) : 0;
        const save = mod + saveProf;

        statsContainer.innerHTML += `
            <div class="stat-box">
                <span class="block text-[10px] font-heading font-black text-blood uppercase">${s}</span>
                <input type="number" onchange="window.saveDmDetail('${s}', parseInt(this.value))" value="${val}" class="w-full text-center text-xl font-bold text-ink bg-transparent outline-none focus:bg-white/50 rounded transition-colors ${isEditable ? 'hover:bg-white/30 cursor-text' : 'cursor-default opacity-80'}" ${isEditable ? '' : 'readonly'}>
                <span class="block text-[9px] text-555 mt-1">Mod: ${mod >= 0 ? '+' : ''}${mod} | Save: ${save >= 0 ? '+' : ''}${save}</span>
            </div>
        `;
    });

    const unlockCheck = document.getElementById('dm-unlock-sheet');
    if (unlockCheck) unlockCheck.checked = !!c.unlockedByDM;

    renderWhispers(c);

    const classInput = document.getElementById('class-input');
    const levelInput = document.querySelector('input[data-key="level"]');
    if (classInput) classInput.value = c.class || '';
    if (levelInput) levelInput.value = c.level || 1;

    if (typeof window.updateClassSpecifics === 'function') {
        window.updateClassSpecifics();
    }
    
    window.dmRenderMovesGrid();
};

window.saveDmDetail = async (field, value) => {
    if (!activeCharId) return;
    const c = characters.find(char => char.id === activeCharId);
    
    if (!c || c.type === 'PC' || !c.type) {
        window.showToast("Players control their own sheets.");
        return;
    }

    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), {
            [field]: value
        });
        window.showToast("Updated " + field);
    } catch (err) {
        console.error(err);
        window.showToast("Error updating character");
    }
};

function renderWhispers(char) {
    const wContainer = document.getElementById('detail-whispers');
    const whispers = char.dmWhispers || [];
    
    if (whispers.length === 0) {
        wContainer.innerHTML = '<p class="text-gray-500">No whispers sent.</p>';
        return;
    }

    wContainer.innerHTML = whispers.map((w, i) => `
        <div class="bg-[rgba(255,255,255,0.4)] border border-[#7c3aed] p-2 rounded relative group text-ink font-bold">
            <button onclick="window.removeDmWhisper(${i})" class="absolute top-1 right-2 text-blood opacity-0 group-hover:opacity-100 font-black transition-opacity">✕</button>
            <p>${w.text}</p>
        </div>
    `).join('');
}

window.addDmWhisper = async () => {
    const input = document.getElementById('dm-whisper-input');
    const text = input.value.trim();
    if (!text || !activeCharId) return;

    const c = characters.find(char => char.id === activeCharId);
    if (!c) return;

    const whispers = [...(c.dmWhispers || []), { text, timestamp: Date.now() }];
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { dmWhispers: whispers });
    
    input.value = '';
    window.showToast("Whisper Added");
};

window.removeDmWhisper = async (idx) => {
    if (!activeCharId) return;
    const c = characters.find(char => char.id === activeCharId);
    if (!c) return;

    const whispers = [...(c.dmWhispers || [])];
    whispers.splice(idx, 1);
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { dmWhispers: whispers });
    window.showToast("Whisper Removed");
};

const getRoll = (sides) => Math.floor(Math.random() * sides) + 1;

window.setRollMode = (m) => { 
    rollMode = m; 
    document.querySelectorAll('.roll-mode').forEach(b => b.classList.remove('active-norm', 'active-adv', 'active-dis')); 
    if (m === 'normal') document.getElementById('mode-norm').classList.add('active-norm'); 
    else if (m === 'adv') document.getElementById('mode-adv').classList.add('active-adv'); 
    else if (m === 'dis') document.getElementById('mode-dis').classList.add('active-dis'); 
};

window.rollDice = (sides) => {
    const count = parseInt(document.getElementById('roll-count').value) || 1; 
    let label, total, breakdown; 

    if (count === 1 && rollMode !== 'normal') { 
        const r1 = getRoll(sides), r2 = getRoll(sides); 
        let final = rollMode === 'adv' ? Math.max(r1, r2) : Math.min(r1, r2);
        total = final; 
        label = `d${sides} Roll`; 
        breakdown = `${rollMode.toUpperCase()}: (${r1}, ${r2})`;
    } else { 
        const rolls = Array.from({length: count}, () => getRoll(sides)); 
        total = rolls.reduce((a, b) => a + b, 0); 
        label = `${count}d${sides} Roll`; 
        breakdown = count > 1 ? `${rolls.join(' + ')} = ${total}` : `(${rolls[0]})`; 
    } 

    document.getElementById('roll-label').textContent = label; 
    document.getElementById('roll-total').textContent = total; 
    document.getElementById('roll-breakdown').textContent = breakdown; 
    document.getElementById('dice-result-overlay').classList.remove('hidden'); 
};

window.openTraumaAssignmentModal = () => {
    if (!activeCharId) return window.showToast('Select a character first.');
    ['trauma-what', 'trauma-why', 'trauma-how', 'trauma-benefit', 'trauma-complication'].forEach(id => { 
        const input = document.getElementById(id); 
        if (input) input.value = ''; 
    });
    document.getElementById('trauma-assignment-modal')?.classList.remove('hidden');
};

window.assignTraumaRecord = async () => {
    if (!activeCharId) return;
    const value = id => document.getElementById(id)?.value.trim() || '';
    const record = { 
        what: value('trauma-what'), 
        why: value('trauma-why'), 
        how: value('trauma-how'), 
        benefit: value('trauma-benefit'), 
        complication: value('trauma-complication'), 
        createdAt: Date.now(), 
        assignedBy: currentUser?.uid || 'DM' 
    };
    if (!record.what || !record.why) return window.showToast('What happened and the cause are required.');
    
    const char = characters.find(item => item.id === activeCharId);
    if (!char) return;
    
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { 
            traumaRecords: [...(char.traumaRecords || []), record], 
            currentStress: 0 
        });
        document.getElementById('trauma-assignment-modal')?.classList.add('hidden');
        window.showToast('Trauma recorded. Stress reset to 0.');
    } catch (error) {
        console.error(error);
        window.showToast('Could not record trauma.');
    }
};

window.openDiceAwardModal = () => {
    if (!activeCharId) return window.showToast('Select a character first.');
    document.getElementById('dice-award-modal')?.classList.remove('hidden');
};

window.awardDiceStyle = async () => {
    if (!activeCharId) return;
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

window.updateCharStatus = async (status) => {
    if (!activeCharId) return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { status });
    window.showToast("Status updated to: " + status.toUpperCase());
};

window.toggleSheetUnlock = async (val) => {
    if (!activeCharId) return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { unlockedByDM: val });
    window.showToast(val ? "Progression Unlocked for Player" : "Progression Locked");
};

const XP_AT = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];
const isXpCampaign = async () => { try { const s = await getDoc(doc(db, 'campaigns', appId)); return s.exists() && s.data().levelingMode === 'xp'; } catch (e) { return false; } };
const awardXpTo = async (chars) => {
    const raw = prompt(`Award how much XP to ${chars.length === 1 ? 'this character' : 'each of ' + chars.length + ' characters'}?`, '');
    const amt = parseInt(raw);
    if (raw === null) return;
    if (isNaN(amt) || amt === 0) { window.showToast("Enter an amount of XP."); return; }
    await Promise.all(chars.map(c => {
        const xp = Math.max(0, (parseInt(c.xp) || 0) + amt);
        const lvl = parseInt(c.level) || 1;
        return updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', c.id), { xp, milestonePending: !!c.milestonePending || (lvl < 20 && xp >= XP_AT[lvl]) });
    }));
    window.showToast(`${amt > 0 ? '+' : ''}${amt} XP awarded.`);
};

window.grantSingleMilestone = async () => {
    if (!activeCharId) return;
    if (await isXpCampaign()) {
        const c = characters.find(x => x.id === activeCharId);
        if (c) await awardXpTo([c]);
        return;
    }
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { milestonePending: true });
    window.showToast("Milestone granted.");
};

window.grantPartyMilestone = async () => {
    const pcs = characters.filter(c => c.type === 'PC' && !c.isDeleted && c.status !== 'dead');
    if (!pcs.length) { window.showToast("No player characters to reward."); return; }
    if (await isXpCampaign()) return awardXpTo(pcs);
    await Promise.all(pcs.map(c => updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', c.id), { milestonePending: true })));
    window.showToast(`Milestone granted to ${pcs.length} character${pcs.length === 1 ? '' : 's'}.`);
};

window.dmResetAbilityScores = async () => {
    if (!activeCharId) return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { scoresGenerated: false });
    window.showToast("Ability scores reset.");
};

window.toggleDmRoller = (minimize) => {
    const roller = document.getElementById('dm-roller-panel');
    const exp = document.getElementById('dm-roller-expanded');
    const min = document.getElementById('dm-roller-minimized');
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

window.toggleDmNotes = (minimize) => {
    const bar = document.getElementById('dm-notes-bar');
    const exp = document.getElementById('dm-notes-expanded');
    const min = document.getElementById('dm-notes-minimized');
    if (minimize) {
        bar.classList.add('minimized');
        exp.classList.add('hidden');
        min.classList.remove('hidden');
    } else {
        bar.classList.remove('minimized');
        exp.classList.remove('hidden');
        min.classList.add('hidden');
    }
};

let dmNotesTimer = null;
window.saveDmNotes = () => {
    if (dmNotesTimer) clearTimeout(dmNotesTimer);
    dmNotesTimer = setTimeout(async () => {
        const text = document.getElementById('dm-global-notes').value;
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'dmNotes'), { content: text }, { merge: true });
        window.showToast("Campaign Notes Saved");
    }, 1000);
};

onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'dmNotes'), (docSnap) => {
    if (docSnap.exists()) {
        const text = docSnap.data().content || '';
        const textarea = document.getElementById('dm-global-notes');
        if (textarea && document.activeElement !== textarea) {
            textarea.value = text;
        }
    }
});

window.switchDmView = (view) => {
    const rosterView = document.getElementById('dm-roster-view');
    const encView = document.getElementById('dm-encounters-view');
    const btnRoster = document.getElementById('btn-view-roster');
    const btnEnc = document.getElementById('btn-view-encounters');
    const title = document.getElementById('dm-screen-title');
    const subtitle = document.getElementById('dm-screen-subtitle');

    if (view === 'encounters') {
        rosterView.classList.add('hidden');
        encView.classList.remove('hidden');
        btnRoster.classList.remove('hidden');
        btnEnc.classList.add('hidden');
        if (title) title.textContent = 'Encounter Suite';
        if (subtitle) subtitle.textContent = 'Combat & Scene Manager';
    } else {
        rosterView.classList.remove('hidden');
        encView.classList.add('hidden');
        btnRoster.classList.add('hidden');
        btnEnc.classList.remove('hidden');
        if (title) title.textContent = 'DM Screen';
        if (subtitle) subtitle.textContent = 'Oversight & Roster';
    }
};

window.getVocationAliases = () => {
    return {
        'vanguard': 'vanguard', 'warrior': 'warrior', 'peacekeeper': 'peacekeeper',
        'scavenger': 'scavenger', 'heartbound': 'heartbound', 'nomad': 'nomad',
        'warden': 'wilderness warden', 'chronicler': 'chronicler', 'orator': 'orator',
        'scriptweaver': 'scriptweaver', 'wartouched': 'war-touched',
        'archivist': 'archivist', 'fabricator': 'fabricator'
    };
};
window.calcMods = () => {};

window.currentEditingMoveType = 'features';

window.openMoveModal = (lvl, idx = null, forcedType = 'features') => { 
    activeMoveLvl = lvl; 
    editingMoveIndex = idx; 
    const char = characters.find(c => c.id === activeCharId); 
    const moves = char?.moves || [];
    
    let moveType = forcedType;
    if (idx !== null && moves[idx]) {
        moveType = moves[idx].type || 'scriptcasting';
    }
    window.currentEditingMoveType = moveType;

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
        document.getElementById('move-modal-title').textContent = "Edit " + (isScript ? "Script" : "Feature"); 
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
        document.getElementById('move-modal-title').textContent = "Add " + (isScript ? "Script" : "Feature") + " - " + lvl; 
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
    const isScript = window.currentEditingMoveType === 'scriptcasting';
    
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
    window.showToast("Record Parsed Successfully");
};

window.saveMove = async () => { 
    if (!activeCharId) return;
    const char = characters.find(c => c.id === activeCharId); 
    const moves = char.moves || []; 
    const newMove = { 
        name: document.getElementById('move-name-in').value, 
        roll: document.getElementById('move-roll-in').value, 
        desc: document.getElementById('move-desc-in').value, 
        lvl: activeMoveLvl, 
        type: window.currentEditingMoveType,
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
    window.showToast("Record Saved");
};

window.deleteMove = async () => { 
    if (!activeCharId) return;
    const char = characters.find(c => c.id === activeCharId); 
    const moves = char.moves || []; 
    moves.splice(editingMoveIndex, 1); 
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { moves }); 
    document.getElementById('move-modal').classList.add('hidden'); 
    window.showToast("Record Deleted");
};

window.viewMoveDetails = (idx) => {
    const c = activeCharId ? characters.find(char => char.id === activeCharId) : null;
    if (!c || !c.moves || !c.moves[idx]) return;

    const move = c.moves[idx];
    const isFeature = move.type === 'features';

    document.getElementById('view-move-title').textContent = move.name || 'Unnamed Record';
    
    let metaTxt = `${move.lvl} — ${move.school || (isFeature ? 'Combat Maneuver' : 'Universal')} ${move.sType ? `[${move.sType}]` : ''}`;
    document.getElementById('view-move-meta').textContent = metaTxt;
    
    document.getElementById('view-move-time').textContent = move.activation || '--';
    document.getElementById('view-move-range').textContent = move.range || '--';
    document.getElementById('view-move-duration').textContent = move.duration || '--';
    
    const compContainer = document.getElementById('view-move-comp-container');
    const grid = document.getElementById('view-move-grid');
    if (isFeature) {
        compContainer.classList.add('hidden');
        grid.classList.remove('md:grid-cols-4');
        grid.classList.add('md:grid-cols-3');
    } else {
        compContainer.classList.remove('hidden');
        grid.classList.remove('md:grid-cols-3');
        grid.classList.add('md:grid-cols-4');
        document.getElementById('view-move-comp').textContent = move.comp || '--';
    }

    document.getElementById('view-move-desc').innerHTML = window.parseAeonfallContent ? window.parseAeonfallContent(move.desc) : move.desc;

    const higherContainer = document.getElementById('view-move-higher-container');
    if (move.scaling && move.scaling.trim() !== '') {
        higherContainer.classList.remove('hidden');
        document.getElementById('view-move-higher').innerHTML = window.parseAeonfallContent ? window.parseAeonfallContent(move.scaling) : move.scaling;
    } else {
        higherContainer.classList.add('hidden');
    }

    const editBtnContainer = document.getElementById('view-move-edit-container');
    if (c.type === 'NPC' || c.type === 'BEAST') {
        editBtnContainer.classList.remove('hidden');
        document.getElementById('view-move-edit-btn').onclick = () => {
            document.getElementById('move-view-modal').classList.add('hidden');
            window.openMoveModal(move.lvl.replace(/\D/g, "") || '1', idx, move.type);
        };
    } else {
        editBtnContainer.classList.add('hidden'); 
    }

    document.getElementById('move-view-modal').classList.remove('hidden');
};

window.buildDmGrids = () => {
    const container = document.getElementById('dm-abilities-container');
    if (!container) return;
    
    const c = activeCharId ? characters.find(char => char.id === activeCharId) : null;
    const isEditable = c && (c.type === 'NPC' || c.type === 'BEAST');
    
    let html = `
        <div class="w-full">
            <h2 class="font-heading font-black text-blood text-2xl md:text-3xl uppercase tracking-widest border-b-2 border-gold pb-3 mb-8 text-center drop-shadow-sm w-full">Abilities & Scripts</h2>
            
            <h3 class="font-heading font-bold text-blood text-lg uppercase tracking-widest border-b border-gold/30 pb-2 mb-4 mt-6">Features (Levels 1-20)</h3>
            <div class="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 mb-10 w-full">
    `;
    
    for(let i=1; i<=20; i++) {
        const addBtn = isEditable ? `<button onclick="window.openMoveModal('${i}', null, 'features')" class="mt-auto w-full text-center text-blood font-heading font-bold text-[10px] uppercase tracking-widest hover:text-red-700 transition-colors">+ Add Feature</button>` : '';
        html += `
            <div class="bg-[rgba(255,255,255,0.4)] border border-gold/40 rounded shadow-sm p-4 flex flex-col min-h-[130px] relative group w-full">
                <div class="flex justify-between items-end border-b border-[rgba(139,90,43,0.3)] pb-2 mb-3">
                    <span class="font-heading font-bold text-blood text-xs uppercase tracking-widest">Level ${i} Feature</span>
                </div>
                <div id="dm-feature-list-lvl-${i}" class="flex-grow flex flex-col gap-2 mb-3 w-full"></div>
                ${addBtn}
            </div>
        `;
    }
    
    html += `
            </div>
            <h3 class="font-heading font-bold text-ink text-lg uppercase tracking-widest border-b border-gold/30 pb-2 mb-4 mt-8">Scriptcasting (Levels 1-9)</h3>
            <div class="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 w-full">
    `;
    
    const trickBtn = isEditable ? `<button onclick="window.openMoveModal('Trick', null, 'scriptcasting')" class="mt-auto w-full text-center text-ink font-heading font-bold text-[10px] uppercase tracking-widest hover:text-gray-700 transition-colors">+ Add Script Trick</button>` : '';
    html += `
        <div class="bg-[rgba(255,255,255,0.4)] border border-gold/40 rounded shadow-sm p-4 flex flex-col min-h-[130px] relative group w-full">
            <div class="flex justify-between items-end border-b border-[rgba(139,90,43,0.3)] pb-2 mb-3">
                <span class="font-heading font-bold text-ink text-xs uppercase tracking-widest">Script Tricks (0)</span>
                <span class="font-heading text-gray-500 text-[8px] uppercase tracking-widest">At Will</span>
            </div>
            <div id="dm-script-list-trick" class="flex-grow flex flex-col gap-2 mb-3 w-full"></div>
            ${trickBtn}
        </div>
    `;
    
    for(let i=1; i<=9; i++) {
        const scriptBtn = isEditable ? `<button onclick="window.openMoveModal('${i}', null, 'scriptcasting')" class="mt-auto w-full text-center text-ink font-heading font-bold text-[10px] uppercase tracking-widest hover:text-gray-700 transition-colors">+ Add Level ${i} Script</button>` : '';
        html += `
            <div class="bg-[rgba(255,255,255,0.4)] border border-gold/40 rounded shadow-sm p-4 flex flex-col min-h-[130px] relative group w-full">
                <div class="flex justify-between items-end border-b border-[rgba(139,90,43,0.3)] pb-2 mb-3">
                    <span class="font-heading font-bold text-ink text-xs uppercase tracking-widest">Script Level ${i}</span>
                </div>
                <div id="dm-script-list-tier-${i}" class="flex-grow flex flex-col gap-2 mb-3 w-full"></div>
                ${scriptBtn}
            </div>
        `;
    }
    
    html += `
            </div>
        </div>
    `;
    container.innerHTML = html;
};

window.dmRenderMovesGrid = () => {
    if (!activeCharId) return;
    const c = characters.find(char => char.id === activeCharId);
    
    window.buildDmGrids();

    if (c && Array.isArray(c.moves)) {
        window.dmRenderMovesToGrid(c.moves);
    }
};

window.dmRenderMovesToGrid = function(movesArr) {
    if (!Array.isArray(movesArr)) return;
    
    const c = activeCharId ? characters.find(char => char.id === activeCharId) : null;
    const isEditable = c && (c.type === 'NPC' || c.type === 'BEAST');

    movesArr.forEach((move, idx) => {
        const moveType = move.type || 'scriptcasting';
        let containerId = "";
        const lvlStr = String(move.lvl || "").toLowerCase();

        if (moveType === "scriptcasting") {
            if (lvlStr.includes("trick") || lvlStr.includes("0")) {
                containerId = "dm-script-list-trick";
            } else {
                const lvlNum = lvlStr.replace(/\D/g, "");
                containerId = `dm-script-list-tier-${lvlNum || 1}`;
            }
        } else {
            const lvlNum = lvlStr.replace(/\D/g, "");
            containerId = `dm-feature-list-lvl-${lvlNum || 1}`;
        }

        const targetElem = document.getElementById(containerId);
        if (targetElem) {
            const badge = document.createElement("div");
            badge.className = "p-3 bg-[rgba(255,255,255,0.8)] border border-gold/70 rounded shadow-md group relative hover:border-blood transition-colors w-full cursor-pointer";
            badge.setAttribute("onclick", `window.viewMoveDetails(${idx})`);

            const editBtn = isEditable ? `<button onclick="event.stopPropagation(); window.openMoveModal('${move.lvl.replace(/\D/g, "") || '1'}', ${idx}, '${moveType}')" class="absolute top-2 right-2 text-gray-500 hover:text-blood transition-colors opacity-0 group-hover:opacity-100 z-10" title="Edit Entry"><i class="fa-solid fa-pen"></i></button>` : '';
            
            const nameHtml = `<span class="font-heading font-bold text-blood uppercase tracking-wide block pr-6 text-sm">${move.name || 'Unnamed Record'}</span>`;
            
            let metaParts = [];
            if (move.school) metaParts.push(move.school);
            if (move.activation) metaParts.push(move.activation);
            if (move.range) metaParts.push(move.range);
            if (move.duration) metaParts.push(move.duration);
            const metaHtml = metaParts.length > 0 
                ? `<span class="text-[10px] text-gray-700 font-serif italic block mt-1 font-bold">${metaParts.join(' • ')}</span>` 
                : '';

            const descHtml = move.desc 
                ? `<p class="text-xs text-ink font-serif mt-2 pt-2 border-t border-[rgba(139,90,43,0.3)] leading-relaxed line-clamp-2 italic">${window.parseAeonfallContent ? window.parseAeonfallContent(move.desc) : move.desc}</p>` 
                : '';

            const clickPrompt = `<div class="text-[9px] text-gold/60 font-heading font-bold uppercase tracking-widest mt-2 pt-2 border-t border-gold/20 text-center w-full transition-colors group-hover:text-blood">Click to read details</div>`;

            badge.innerHTML = editBtn + nameHtml + metaHtml + descHtml + clickPrompt;
            targetElem.appendChild(badge);
        }
    });
};

window.eventTargetSelections = { loot: [], shop: [] };

window.openEventTargetModal = (eventType) => {
    const typeInput = document.getElementById('current-event-type');
    const titleObj = document.getElementById('event-target-title');
    const listDiv = document.getElementById('event-target-list');
    
    if (typeInput) typeInput.value = eventType;
    if (titleObj) titleObj.textContent = `Select Players for ${eventType === 'loot' ? 'Loot' : 'Shop'}`;
    
    if (!listDiv) {
        alert("Error: 'event-target-modal' HTML is missing!");
        return;
    }
    
    listDiv.innerHTML = '';
    let found = false;

    characters.filter(c => (!c.type || c.type === 'PC') && !c.isDeleted).forEach(c => {
        found = true;
        const charId = c.id;
        const name = c.name || 'Unknown PC';
        const selections = window.eventTargetSelections[eventType];
        const isChecked = (!selections || selections.length === 0 || selections.includes(charId)) ? 'checked' : '';
        
        listDiv.innerHTML += `
            <label class="flex items-center gap-3 p-2 bg-black/40 border border-gray-700 rounded cursor-pointer hover:bg-black/60 transition-colors">
                <input type="checkbox" value="${charId}" class="event-target-cb w-4 h-4 accent-gold" ${isChecked}>
                <span class="text-sm font-bold text-parchment font-heading">${name}</span>
            </label>
        `;
    });

    if (!found) listDiv.innerHTML = '<p class="text-gray-500 text-xs text-center">No PCs found in campaign.</p>';
    
    const modal = document.getElementById('event-target-modal');
    if (modal) modal.classList.remove('hidden');
};

window.confirmEventTargets = () => {
    const typeInput = document.getElementById('current-event-type');
    const eventType = typeInput ? typeInput.value : 'loot';
    const checkboxes = document.querySelectorAll('.event-target-cb');
    const selectedIds = [];
    
    checkboxes.forEach(cb => { 
        if (cb.checked) selectedIds.push(cb.value); 
    });
    
    window.eventTargetSelections[eventType] = selectedIds;
    
    const modal = document.getElementById('event-target-modal');
    if (modal) modal.classList.add('hidden');
    
    if (window.showToast) window.showToast(`Targeted players saved for ${eventType}.`);
};

window.dbArtifactsCache = [];
window.stagedLootPool = [];
window.stagedShopInventory = [];
window.stagedSecretShopInventory = [];

window.openDbItemPicker = async (targetMode) => {
    document.getElementById('db-item-picker-target').value = targetMode;
    document.getElementById('db-item-picker-modal').classList.remove('hidden');
    
    document.getElementById('db-item-list').innerHTML = '<p class="text-center text-gray-500 font-serif italic">Loading artifacts...</p>';
    window.dbArtifactsCache = [];
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'gearArtifacts'));
        window.dbArtifactsCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
        console.error("Failed to fetch artifacts", e);
        document.getElementById('db-item-list').innerHTML = '<p class="text-center text-blood font-serif italic">Failed to load artifacts.</p>';
        return;
    }
    window.filterDbItems('');
};

window.filterDbItems = (query) => {
    const list = document.getElementById('db-item-list');
    const filtered = window.dbArtifactsCache.filter(i => (i.name||'').toLowerCase().includes(query.toLowerCase()));
    const targetMode = document.getElementById('db-item-picker-target').value;
    
    list.innerHTML = filtered.map(item => {
        const scrapVal = parseInt(item.baseValueScrap) || 0;
        const displayBytes = Math.floor(scrapVal / 100);
        const cacheIndex = window.dbArtifactsCache.findIndex(cachedItem => cachedItem.id === item.id);
        const shopButtons = targetMode === 'shop'
            ? `<div class="flex gap-1"><button onclick="window.addDbItemToStaging(${cacheIndex}, false)" class="bg-green-900 hover:bg-green-800 text-white px-2 py-1 rounded text-[10px] font-bold uppercase">Add Public</button><button onclick="window.addDbItemToStaging(${cacheIndex}, true)" class="bg-amber-900 hover:bg-amber-800 text-white px-2 py-1 rounded text-[10px] font-bold uppercase">DM Secret</button></div>`
            : `<button onclick="window.addDbItemToStaging(${cacheIndex})" class="bg-indigo-900 hover:bg-indigo-800 text-white px-3 py-1 rounded text-xs font-bold shadow uppercase font-heading border border-indigo-500">Add</button>`;

        return `
        <div class="flex justify-between items-center bg-black/40 border border-gray-700 p-2 rounded hover:border-gold transition-colors">
            <div>
                <div class="text-sm font-bold text-gold font-heading">${item.name}</div>
                <div class="text-[10px] text-gray-400 uppercase tracking-widest">${item.rarity || 'Common'} • ${displayBytes} BYTES</div>
            </div>
            ${shopButtons}
        </div>
        `;
    }).join('') || '<p class="text-xs text-gray-500 text-center font-serif italic mt-4">No items found.</p>';
};

window.addDbItemToStaging = (itemIndex, isSecret = false) => {
    const item = window.dbArtifactsCache[parseInt(itemIndex)];
    if (!item) return;
    const baseValueScrap = parseInt(item.baseValueScrap) || 0;
    const gearMetadata = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        gearArtifactId: item.id,
        name: item.name || 'Unnamed Artifact',
        type: item.type || 'Artifact',
        rarity: item.rarity || 'Common',
        baseValueScrap,
        weight: parseFloat(item.weight) || 0,
        artUrl: item.artUrl || '',
        description: item.desc || item.description || ''
    };
    const priceInBytes = Math.floor(baseValueScrap / 100);
    const mode = document.getElementById('db-item-picker-target').value;
    
    if (mode === 'loot') {
        window.stagedLootPool.push({ ...gearMetadata, color: 'text-gold' });
        if (window.showToast) window.showToast(gearMetadata.name + " added to Loot Pool");
        document.getElementById('staged-loot-count').textContent = window.stagedLootPool.length;
    } else if (isSecret) {
        window.stagedSecretShopInventory.push({ ...gearMetadata, price: priceInBytes });
        if (window.showToast) window.showToast(gearMetadata.name + " added to DM-only wares");
        document.getElementById('staged-secret-shop-count').textContent = window.stagedSecretShopInventory.length;
    } else {
        window.stagedShopInventory.push({ ...gearMetadata, price: priceInBytes });
        if (window.showToast) window.showToast(gearMetadata.name + " added to Shop Inventory");
        document.getElementById('staged-shop-count').textContent = window.stagedShopInventory.length;
    }
};

window.weTab = (name) => {
    document.querySelectorAll('[data-we-tab]').forEach(b => b.classList.toggle('active', b.dataset.weTab === name));
    document.querySelectorAll('[data-we-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.wePane !== name));
};

window.applyShopDiscount = (discountVal) => {
    const val = parseInt(discountVal) || 0;
    window.showToast(val > 0 ? `Applied ${val}% discount to shop.` : "Removed discount.");
    if(appId) {
        updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShop'), { discount: val }).catch(e => console.warn(e));
    }
};

// Add function to update the merchant's name dynamically
window.updateMerchantName = async (nameInputId) => {
    const nameEl = document.getElementById(nameInputId);
    if (!nameEl) return;
    
    const merchantName = nameEl.value.trim() || 'Wandering Merchant';
    
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'activeShop'), { 
            merchantName: merchantName 
        });
        if (window.showToast) window.showToast(`Merchant name updated to "${merchantName}"`);
    } catch (e) {
        console.warn("Could not update merchant name", e);
    }
};

// Also ensure if you have a "Open Shop" function in your UI, it grabs this name and includes it in the payload. 
// For example, if you push the staged inventory, you would do:
window.publishStagedShop = async (nameInputId) => {
    const nameEl = document.getElementById(nameInputId);
    const merchantName = nameEl ? (nameEl.value.trim() || 'Wandering Merchant') : 'Wandering Merchant';
    
    const allItems = [
        ...window.stagedShopInventory.map(i => ({ ...i, isSecret: false })),
        ...window.stagedSecretShopInventory.map(i => ({ ...i, isSecret: true }))
    ];

    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'activeShop'), {
            isOpen: true,
            merchantName: merchantName,
            items: allItems
        }, { merge: true });
        
        if (window.showToast) window.showToast(`Shop opened as ${merchantName}!`);
    } catch (e) {
        console.error("Error opening shop", e);
    }
};