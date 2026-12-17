import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, doc, setDoc, onSnapshot, getDocs, collection, updateDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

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
let campaignId = urlParams.get('id') || urlParams.get('campaignId') || "demo_campaign";

window.showToast = (msg) => {
    const t = document.getElementById('toast');
    if (t) {
        t.textContent = msg;
        t.style.opacity = '1';
        setTimeout(() => { t.style.opacity = '0'; }, 3000);
    }
};

class EncounterEngine {
    constructor() {
        this.round = 1;
        this.activeTurnIndex = 0;
        this.type = 'combat';
        this.difficulty = 'Medium';
        this.status = 'active';
        this.combatants = [];
        this.fetchedParty = [];
    }

    initSync() {
        onSnapshot(doc(db, 'artifacts', campaignId, 'public', 'data', 'encounters', 'activeEncounter'), (snap) => {
            if (snap.exists()) {
                const data = snap.data();
                this.round = data.round || 1;
                this.activeTurnIndex = data.activeTurnIndex || 0;
                this.type = data.type || 'combat';
                this.difficulty = data.difficulty || 'Medium';
                this.status = data.status || 'active';
                this.combatants = data.combatants || [];
                
                const typeSelect = document.getElementById('encounter-type-select');
                if (typeSelect) typeSelect.value = this.type;

                const diffSelect = document.getElementById('encounter-difficulty-select');
                if (diffSelect) diffSelect.value = this.difficulty;

                this.renderUI();
            }
        });
    }

    addCombatant(name, type = 'MONSTER', hpMax = 10, ac = 10, dexMod = 0) {
        const hp = parseInt(hpMax) || 10;
        const dex = parseInt(dexMod) || 0;
        const init = (Math.floor(Math.random() * 20) + 1) + dex;

        const combatant = {
            id: 'comb_' + Date.now() + Math.random().toString(36).substring(2, 6),
            name: name || 'Unnamed Entity',
            type: type,
            hpCurrent: hp,
            hpMax: hp,
            ac: parseInt(ac) || 10,
            dexMod: dex,
            initiative: init,
            heldAction: null
        };

        this.combatants.push(combatant);
        this.status = 'active';
        this.sortInitiative();
        this.save();
        window.showToast(`Added ${combatant.name}`);
    }

    async openPartySelectionModal() {
        try {
            const snap = await getDocs(collection(db, 'artifacts', campaignId, 'public', 'data', 'characters'));
            this.fetchedParty = [];
            snap.forEach(docSnap => {
                const char = docSnap.data();
                if (char.type === 'PC' && !char.isDeleted) {
                    this.fetchedParty.push({ id: docSnap.id, ...char });
                }
            });

            const listContainer = document.getElementById('party-select-list');
            if (listContainer) {
                listContainer.innerHTML = this.fetchedParty.map(c => `
                    <label class="flex items-center justify-between p-3 bg-black/40 border border-gray-700 rounded cursor-pointer hover:border-gold">
                        <div class="flex items-center gap-3">
                            <input type="checkbox" data-party-id="${c.id}" class="accent-gold w-4 h-4" ${this.combatants.some(x => x.id === c.id) ? 'checked' : ''}>
                            <div>
                                <span class="font-heading font-bold text-sm text-gold block">${c.name}</span>
                                <span class="text-[10px] text-gray-400 font-heading uppercase">${c.class || 'Class'} (Lvl ${c.level || 1})</span>
                            </div>
                        </div>
                        <span class="text-xs text-parchment font-heading">HP: ${c.hpCurrent || c.hpMax}/${c.hpMax}</span>
                    </label>
                `).join('');
            }

            document.getElementById('party-select-modal')?.classList.remove('hidden');
        } catch (err) {
            console.error(err);
            window.showToast("Failed to fetch party.");
        }
    }

    confirmPartySelection() {
        const checkboxes = document.querySelectorAll('[data-party-id]');
        checkboxes.forEach(cb => {
            const charId = cb.dataset.partyId;
            const isChecked = cb.checked;
            const existingIndex = this.combatants.findIndex(c => c.id === charId);

            if (isChecked && existingIndex === -1) {
                const char = this.fetchedParty.find(p => p.id === charId);
                if (char) {
                    const dexMod = Math.floor(((parseInt(char.dex) || 10) - 10) / 2);
                    const init = (Math.floor(Math.random() * 20) + 1) + dexMod;
                    this.combatants.push({
                        id: char.id,
                        name: char.name || 'Hero',
                        type: 'PC',
                        hpCurrent: parseInt(char.hpCurrent) || parseInt(char.hpMax) || 10,
                        hpMax: parseInt(char.hpMax) || 10,
                        ac: parseInt(char.ac) || 10,
                        dexMod: dexMod,
                        initiative: init,
                        heldAction: null
                    });
                }
            } else if (!isChecked && existingIndex !== -1) {
                this.combatants.splice(existingIndex, 1);
            }
        });

        this.status = 'active';
        this.sortInitiative();
        this.save();
        document.getElementById('party-select-modal')?.classList.add('hidden');
        window.showToast("Party Combatants Updated");
    }

    async forceSelectedPartyIntoCombat() {
        const checkboxes = document.querySelectorAll('[data-party-id]:checked');
        checkboxes.forEach(cb => {
            const charId = cb.dataset.partyId;
            const char = this.fetchedParty.find(p => p.id === charId);
            if (char && !this.combatants.some(c => c.id === charId)) {
                const dexMod = Math.floor(((parseInt(char.dex) || 10) - 10) / 2);
                const init = (Math.floor(Math.random() * 20) + 1) + dexMod;
                this.combatants.push({
                    id: char.id,
                    name: char.name || 'Hero',
                    type: 'PC',
                    hpCurrent: parseInt(char.hpCurrent) || parseInt(char.hpMax) || 10,
                    hpMax: parseInt(char.hpMax) || 10,
                    ac: parseInt(char.ac) || 10,
                    dexMod: dexMod,
                    initiative: init,
                    heldAction: null
                });
            }
        });

        this.status = 'active';
        this.sortInitiative();
        await this.save();
        document.getElementById('party-select-modal')?.classList.add('hidden');
        window.showToast("Forced Selected Party into Combat!");
    }

    async sendEncounterPromptToParty(requiredStealthRolls = 2, stealthDC = 12) {
        const snap = await getDocs(collection(db, 'artifacts', campaignId, 'public', 'data', 'characters'));
        const pcIds = [];
        snap.forEach(docSnap => {
            const c = docSnap.data();
            if (c.type === 'PC' && !c.isDeleted) {
                pcIds.push(docSnap.id);
            }
        });

        await updateDoc(doc(db, 'artifacts', campaignId, 'public', 'data', 'encounters', 'activeEncounter'), {
            status: 'prompting',
            promptedCharIds: pcIds,
            requiredStealthRolls: parseInt(requiredStealthRolls) || 2,
            stealthDC: parseInt(stealthDC) || 12
        });

        window.showToast(`Sent encounter prompt to ${pcIds.length} player(s).`);
    }

    sortInitiative() {
        this.combatants.sort((a, b) => b.initiative - a.initiative);
    }

    nextTurn() {
        if (this.combatants.length === 0) return;
        this.activeTurnIndex++;
        if (this.activeTurnIndex >= this.combatants.length) {
            this.activeTurnIndex = 0;
            this.round++;
        }
        this.save();
    }

    prevTurn() {
        if (this.combatants.length === 0) return;
        this.activeTurnIndex--;
        if (this.activeTurnIndex < 0) {
            if (this.round > 1) {
                this.round--;
                this.activeTurnIndex = this.combatants.length - 1;
            } else {
                this.activeTurnIndex = 0;
            }
        }
        this.save();
    }

    rollAllInitiative() {
        this.combatants.forEach(c => {
            const roll = Math.floor(Math.random() * 20) + 1;
            c.initiative = roll + (c.dexMod || 0);
        });
        this.sortInitiative();
        this.save();
        window.showToast('Rolled Initiative for All');
    }

    async endEncounter() {
        this.combatants = [];
        this.round = 1;
        this.activeTurnIndex = 0;
        this.status = 'ended';
        
        await setDoc(doc(db, 'artifacts', campaignId, 'public', 'data', 'encounters', 'activeEncounter'), {
            round: 1,
            activeTurnIndex: 0,
            type: this.type,
            difficulty: this.difficulty,
            status: 'ended',
            combatants: [],
            promptedCharIds: []
        });
        window.showToast('Encounter Ended by DM');
    }

    setType(val) {
        this.type = val;
        this.save();
    }

    setDifficulty(val) {
        this.difficulty = val;
        this.save();
    }

    updateHP(id, val) {
        const c = this.combatants.find(x => x.id === id);
        if (c) {
            c.hpCurrent = parseInt(val) || 0;
            this.save();
        }
    }

    updateInitiative(id, val) {
        const c = this.combatants.find(x => x.id === id);
        if (c) {
            c.initiative = parseInt(val) || 0;
            this.sortInitiative();
            this.save();
        }
    }

    removeCombatant(id) {
        this.combatants = this.combatants.filter(c => c.id !== id);
        if (this.activeTurnIndex >= this.combatants.length) {
            this.activeTurnIndex = Math.max(0, this.combatants.length - 1);
        }
        this.save();
    }

    inspectCombatant(id) {
        const c = this.combatants.find(x => x.id === id);
        if (!c) return;

        const inspector = document.getElementById('stat-block-inspector');
        const nameEl = document.getElementById('inspector-name');
        const contentEl = document.getElementById('inspector-content');

        if (inspector) inspector.classList.remove('hidden');
        if (nameEl) nameEl.innerText = c.name;
        if (contentEl) {
            contentEl.innerHTML = `
                <p><strong>Entity Type:</strong> ${c.type}</p>
                <p><strong>Hit Points:</strong> ${c.hpCurrent} / ${c.hpMax}</p>
                <p><strong>Armor Class:</strong> ${c.ac}</p>
                <p><strong>DEX Modifier:</strong> ${c.dexMod >= 0 ? '+' : ''}${c.dexMod}</p>
                <p><strong>Initiative Roll:</strong> ${c.initiative}</p>
                ${c.heldAction ? `<p class="text-yellow-400 mt-2"><strong>Held Action:</strong> ${c.heldAction.trigger} ➔${c.heldAction.action}</p>` : ''}
            `;
        }
    }

    async save() {
        try {
            await setDoc(doc(db, 'artifacts', campaignId, 'public', 'data', 'encounters', 'activeEncounter'), {
                round: this.round,
                activeTurnIndex: this.activeTurnIndex,
                type: this.type,
                difficulty: this.difficulty,
                status: this.status,
                combatants: this.combatants
            });
        } catch (err) {
            console.error('Save failed:', err);
        }
    }

    renderUI() {
        const deck = document.getElementById('initiative-deck');
        const roundDisplay = document.getElementById('encounter-round');

        if (roundDisplay) roundDisplay.innerText = this.round;
        if (!deck) return;

        deck.innerHTML = '';

        if (this.status === 'ended' || this.combatants.length === 0) {
            deck.innerHTML = `<p class="text-xs text-gray-500 italic text-center py-6">No active encounter. Click "+ Select Active Party Members" or "Prompt Party" to begin.</p>`;
            return;
        }

        this.combatants.forEach((c, index) => {
            const isActive = index === this.activeTurnIndex;
            const card = document.createElement('div');
            
            card.className = `p-3 rounded border transition-all flex items-center justify-between ${
                isActive 
                    ? 'bg-blood/30 border-gold shadow-[0_0_15px_rgba(197,160,89,0.4)] ring-1 ring-gold' 
                    : 'bg-black/60 border-gray-700'
            }`;

            card.innerHTML = `
                <div class="flex items-center gap-3">
                    <div class="text-center font-heading">
                        <span class="text-[8px] text-gray-500 block uppercase">Init</span>
                        <input type="number" class="w-10 text-center font-bold text-gold text-xs bg-black/40 border border-gray-700 rounded" 
                               value="${c.initiative}" 
                               onchange="window.encounterEngine.updateInitiative('${c.id}', this.value)">
                    </div>
                    <div>
                        <div class="flex items-center gap-2">
                            <h5 class="font-heading font-bold text-xs md:text-sm ${c.type === 'PC' ? 'text-gold' : 'text-blood'}">${c.name}</h5>
                            ${c.heldAction ? `<span class="bg-blue-900 border border-blue-500 text-blue-200 text-[8px] px-1.5 py-0.5 rounded font-heading uppercase">Held Action</span>` : ''}
                        </div>
                        <span class="text-[9px] text-gray-400 font-heading uppercase">${c.type} • AC ${c.ac}</span>
                    </div>
                </div>

                <div class="flex items-center gap-3 font-heading">
                    <div class="text-right">
                        <span class="text-[8px] text-gray-500 block uppercase">HP</span>
                        <div class="flex items-center gap-1 text-xs font-bold">
                            <input type="number" class="w-10 text-center bg-transparent border-b border-dashed border-gray-500 text-parchment" 
                                   value="${c.hpCurrent}" 
                                   onchange="window.encounterEngine.updateHP('${c.id}', this.value)">
                            <span class="text-gray-500 text-[10px]">/ ${c.hpMax}</span>
                        </div>
                    </div>
                    <button onclick="window.encounterEngine.inspectCombatant('${c.id}')" class="text-gray-400 hover:text-gold text-xs px-1" title="Inspect">
                        <i class="fa-solid fa-eye"></i>
                    </button>
                    <button onclick="window.encounterEngine.removeCombatant('${c.id}')" class="text-blood hover:text-red-500 text-xs px-1" title="Remove">
                        ✕
                    </button>
                </div>
            `;
            deck.appendChild(card);
        });
    }
}

window.encounterEngine = new EncounterEngine();

onAuthStateChanged(auth, async (user) => {
    const loadingScreen = document.getElementById('initial-loading');
    const dashboard = document.getElementById('dashboard-screen');

    if (!user) {
        window.location.href = 'index.html';
        return;
    }

    if (loadingScreen) loadingScreen.classList.add('hidden');
    if (dashboard) dashboard.classList.remove('hidden');

    window.encounterEngine.initSync();
});