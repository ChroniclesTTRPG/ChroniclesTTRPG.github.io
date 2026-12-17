import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getFirestore, doc, setDoc, onSnapshot, updateDoc, getDoc, getDocs, collection, runTransaction } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(app);
const urlParams = new URLSearchParams(window.location.search);
const appId = urlParams.get('id') || urlParams.get('campaignId') || "demo_campaign";

const RARITY_WEIGHTS = { common: 12, uncommon: 6, rare: 3, epic: 1.5, legendary: 0.6, mythic: 0.25 };
const RARITY_VALUE_FALLBACK = { common: 100, uncommon: 500, rare: 2500, epic: 10000, legendary: 50000, mythic: 100000 };
const RARITY_COLORS = { common: 'text-gray-300', uncommon: 'text-green-400', rare: 'text-blue-400', epic: 'text-purple-400', legendary: 'text-red-400', mythic: 'text-amber-300' };

let activePlayerLoot = null;
let activeDmLootEvent = null;
const playerLootListenerIds = new Set();
const playerLootRenderers = new Map();
let dmLootMonitorUnsubscribe = null;
const backpackDocRef = () => doc(db, 'artifacts', appId, 'public', 'data', 'backpacks', 'party-cache');

function getGearValueScrap(item) {
    const value = parseInt(item.baseValueScrap) || 0;
    if (value > 0) return value;
    return RARITY_VALUE_FALLBACK[(item.rarity || 'common').toLowerCase()] || 100;
}

async function getPublicGearArtifacts() {
    const snapshot = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'gearArtifacts'));
    return snapshot.docs
        .map(itemDoc => ({ id: itemDoc.id, ...itemDoc.data() }))
        .filter(item => item.name && item.visibility !== 'private');
}

function pickBalancedGearLoot(items, count = Math.floor(Math.random() * 3) + 2) {
    const pool = [...items];
    const selected = [];
    const colors = RARITY_COLORS;

    while (pool.length && selected.length < count) {
        const weights = pool.map(item => {
            const rarity = (item.rarity || 'common').toLowerCase();
            const rarityWeight = RARITY_WEIGHTS[rarity] || RARITY_WEIGHTS.common;
            const valueScale = Math.max(1, getGearValueScrap(item) / 100);
            return rarityWeight / Math.sqrt(valueScale);
        });
        const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
        let ticket = Math.random() * totalWeight;
        let selectedIndex = weights.findIndex(weight => (ticket -= weight) < 0);
        if (selectedIndex < 0) selectedIndex = pool.length - 1;

        const [item] = pool.splice(selectedIndex, 1);
        const rarity = (item.rarity || 'Common').toLowerCase();
        selected.push({
            id: item.id,
            name: item.name,
            rarity: item.rarity || 'Common',
            baseValueScrap: getGearValueScrap(item),
            type: item.type || 'Artifact',
            weight: parseFloat(item.weight) || 0,
            description: item.desc || item.description || '',
            color: colors[rarity] || 'text-gold'
        });
    }
    return selected;
}

function lootValueScrap(items) {
    return items.reduce((total, item) => total + getGearValueScrap(item), 0);
}

function getCharacterSkillBonus(character, ability, skill) {
    const score = parseInt(character[ability]) || 10;
    const abilityModifier = Math.floor((score - 10) / 2);
    const proficiencyBonus = character[`prof_${skill}`] ? (parseInt(character.profBonus) || 2) : 0;
    return abilityModifier + proficiencyBonus;
}

window.randomizeLootFromGearArtifacts = async () => {
    try {
        const gear = await getPublicGearArtifacts();
        if (!gear.length) return window.showToast?.('No public Gear & Artifacts available.');

        const randomized = pickBalancedGearLoot(gear);
        window.stagedLootPool = [...(window.stagedLootPool || []), ...randomized];
        const countLabel = document.getElementById('staged-loot-count');
        if (countLabel) countLabel.textContent = window.stagedLootPool.length;
        if (window.showToast) window.showToast(`Added ${randomized.length} artifact(s) to Loot Discoveries.`);
    } catch (error) {
        console.error('Could not randomize loot:', error);
        window.showToast?.('Could not load Gear & Artifacts.');
    }
};

window.openCurrencyCalcModal = () => {
    const modal = document.getElementById('dm-currency-calc-modal');
    if (modal) modal.classList.remove('hidden');
};

window.randomizeFoundCurrency = async () => {
    let totalLootValue = lootValueScrap(window.stagedLootPool || []);
    if (totalLootValue <= 0) {
        try {
            const lootSnapshot = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentLoot'));
            if (lootSnapshot.exists()) {
                const lootData = lootSnapshot.data();
                totalLootValue = parseInt(lootData.totalValueScrap) || lootValueScrap(lootData.items || []);
            }
        } catch (error) {
            console.error('Could not read loot value:', error);
        }
    }
    if (totalLootValue <= 0) return window.showToast?.('Stage or push loot before randomizing currency.');

    const share = 0.1 + Math.random() * 0.15;
    const amount = Math.max(1, Math.floor(totalLootValue * share));
    const volt = Math.floor(amount / 1000);
    const remainingAfterVolt = amount % 1000;
    const byte = Math.floor(remainingAfterVolt / 100);
    const remainingAfterByte = remainingAfterVolt % 100;
    const circuit = Math.floor(remainingAfterByte / 10);
    const scrap = remainingAfterByte % 10;

    const elScrap = document.getElementById('calc-found-scrap');
    const elCircuit = document.getElementById('calc-found-circuit');
    const elByte = document.getElementById('calc-found-byte');
    const elVolt = document.getElementById('calc-found-volt');

    if (elScrap) elScrap.value = scrap;
    if (elCircuit) elCircuit.value = circuit;
    if (elByte) elByte.value = byte;
    if (elVolt) elVolt.value = volt;

    if (window.showToast) window.showToast(`Randomized ${Math.round(share * 100)}% of loot value as currency.`);
};

window.calculateAndGrantFoundCurrency = async () => {
    const sc = parseInt(document.getElementById('calc-found-scrap')?.value) || 0;
    const cr = parseInt(document.getElementById('calc-found-circuit')?.value) || 0;
    const byt = parseInt(document.getElementById('calc-found-byte')?.value) || 0;
    const vt = parseInt(document.getElementById('calc-found-volt')?.value) || 0;

    const targetPlayers = window.eventTargetSelections?.loot || [];
    if (!targetPlayers || targetPlayers.length === 0) {
        alert("Please select targeted players first using 'Choose Players for Loot'.");
        return;
    }

    let grantedCount = 0;
    for (const charId of targetPlayers) {
        const charRef = doc(db, 'artifacts', appId, 'public', 'data', 'characters', charId);
        const charSnap = await getDoc(charRef);
        if (charSnap.exists()) {
            const data = charSnap.data();
            const curSc = parseInt(data.currencyCP) || 0;
            const curCr = parseInt(data.currencySP) || 0;
            const curByt = parseInt(data.currencyGP) || 0;
            const curVt = parseInt(data.currencyPP) || 0;

            await updateDoc(charRef, {
                currencyCP: curSc + sc,
                currencySP: curCr + cr,
                currencyGP: curByt + byt,
                currencyPP: curVt + vt
            });
            grantedCount++;
        }
    }

    if (window.showToast) window.showToast(`Granted currency to ${grantedCount} character(s)!`);
    document.getElementById('dm-currency-calc-modal')?.classList.add('hidden');
    
    ['calc-found-scrap', 'calc-found-circuit', 'calc-found-byte', 'calc-found-volt'].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.value = '';
    });
};

window.generateAndSendMineLoot = async () => {
    if (!window.isDmAuthenticated) return window.showToast?.('Only a DM can send Loot Discoveries.');
    let lootPool = window.stagedLootPool && window.stagedLootPool.length > 0 ? [...window.stagedLootPool] : [];
    
    if (lootPool.length === 0) {
        try {
            lootPool = pickBalancedGearLoot(await getPublicGearArtifacts());
        } catch (error) {
            console.error('Could not randomize Gear & Artifacts loot:', error);
            return window.showToast?.('Could not load Gear & Artifacts.');
        }
    }
    if (!lootPool.length) return window.showToast?.('No public Gear & Artifacts available for loot.');

    const totalValueScrap = lootValueScrap(lootPool);
    const eventId = `loot_discovery_${Date.now()}`;
    const perceptionDC = Math.max(1, parseInt(document.getElementById('loot-perception-dc')?.value) || 12);
    const rollMode = document.getElementById('loot-roll-mode')?.value || 'normal';

    const finalLoot = lootPool.map((item, i) => ({
        id: `${eventId}_${i}`,
        name: item.name,
        rarity: item.rarity,
        baseValueScrap: getGearValueScrap(item),
        type: item.type || 'Artifact',
        weight: parseFloat(item.weight) || 0,
        description: item.description || '',
        color: item.color || 'text-gold',
        choices: {}
    }));

    const targetPlayers = window.eventTargetSelections?.loot || [];

    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentLoot'), {
            active: true,
            type: 'loot_discovery',
            eventId,
            items: finalLoot,
            totalValueScrap,
            perceptionDC,
            rollMode,
            playerResults: {},
            targetPlayers,
            timestamp: Date.now()
        });
    } catch (error) {
        console.error('Could not publish Loot Discovery:', error);
        return window.showToast?.('Loot Discovery could not be sent.');
    }
    
    if (window.stagedLootPool) window.stagedLootPool = [];
    const countLabel = document.getElementById('staged-loot-count');
    if (countLabel) countLabel.textContent = '0';

    if (window.showToast) window.showToast("Loot Discovery published! Players can roll on their character sheets.");
};

window.closeLootEvent = async () => {
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentLoot'), { active: false });
    if (window.showToast) window.showToast("Loot event closed.");
};

export function initializePlayerLootListener(characterId) {
    playerLootListenerIds.add(characterId);

    onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentLoot'), (snap) => {
        activePlayerLoot = snap.exists() ? snap.data() : null;
        render();
    }, error => {
        console.error(`Loot listener error for PC ${characterId}:`, error);
    });

    function render() {
        const lootHeaderBtn = document.getElementById('btn-open-loot-discovery');
        const modal = document.getElementById('player-loot-modal');
        
        const isTargeted = !activePlayerLoot?.targetPlayers?.length || activePlayerLoot.targetPlayers.includes(characterId);
        const isActive = !!(activePlayerLoot?.active && isTargeted);

        if (lootHeaderBtn && (characterId === window.activeShopCharacterId || !window.activeShopCharacterId)) {
            lootHeaderBtn.classList.toggle('hidden', !isActive);
        }

        if (window.activeShopCharacterId === characterId) {
            if (modal && !isActive) modal.classList.add('hidden');
            renderPlayerLootUI(isActive ? activePlayerLoot : null, characterId);
        }
    }

    playerLootRenderers.set(characterId, render);
    render();
}

function renderPlayerLootUI(data, characterId) {
    const rollPanel = document.getElementById('loot-perception-panel');
    const rollButton = document.getElementById('btn-roll-loot-perception');
    const status = document.getElementById('loot-discovery-roll-status');
    const container = document.getElementById('loot-items-container');
    if (!rollPanel) return;

    if (!data || !data.active) {
        if (rollButton) {
            rollButton.disabled = true;
            rollButton.className = "bg-black/40 border border-gray-700 text-gray-500 w-full py-2.5 text-xs font-heading uppercase cursor-not-allowed";
            rollButton.textContent = "WAITING FOR LOOT DISCOVERY";
        }
        if (status) status.textContent = "No active Loot Discovery. The DM will open the chest when loot is found.";
        if (container) { container.classList.add('hidden'); container.replaceChildren(); }
        return;
    }

    const result = data.playerResults?.[characterId];
    const dc = parseInt(data.perceptionDC) || 12;
    const mode = (data.rollMode || 'normal').toUpperCase();

    if (!result) {
        rollPanel.classList.remove('hidden');
        if (container) container.classList.add('hidden');
        if (status) status.textContent = `Perception DC ${dc} (${mode}). Wisdom bonus applies.`;
        if (rollButton) {
            rollButton.disabled = false;
            rollButton.className = "fantasy-btn w-full py-3 rounded text-xs font-bold uppercase tracking-widest shadow-lg transition-transform active:scale-95 cursor-pointer animate-pulse";
            rollButton.textContent = `🎲 ROLL PERCEPTION (${mode})`;
        }
        return;
    }

    rollPanel.classList.remove('hidden');
    if (rollButton) {
        rollButton.disabled = true;
        rollButton.className = "bg-black/50 border border-[#c5a059]/40 text-[#c5a059] w-full py-2 text-xs font-heading uppercase opacity-90 cursor-default";
        rollButton.textContent = `Perception Check: ${result.total} vs DC ${result.dc}`;
    }
    if (status) {
        status.textContent = result.discoveredCount > 0
            ? `Success! You discovered ${result.discoveredCount} of ${result.itemCount} item(s).`
            : `Unsuccessful check. You did not spot any hidden loot.`;
    }

    if (!container) return;
    container.replaceChildren();
    container.classList.remove('hidden');

    const discoveredItems = (data.items || []).slice(0, result.discoveredCount || 0);
    if (discoveredItems.length === 0) {
        const emptyText = document.createElement('p');
        emptyText.className = 'text-center text-xs font-serif italic text-gray-400 py-2';
        emptyText.textContent = 'No items were spotted.';
        container.appendChild(emptyText);
        return;
    }

    discoveredItems.forEach((item, idx) => {
        const row = document.createElement('article');
        row.className = 'loot-card p-3 mb-2 rounded shadow-sm';
        row.dataset.rarity = String(item.rarity || 'Common').toLowerCase().replace(/[^a-z]/g, '');
        row.style.animationDelay = `${idx * 140}ms`;
        
        const header = document.createElement('div');
        header.className = 'flex justify-between items-start gap-3';
        const details = document.createElement('div');
        const name = document.createElement('strong');
        name.className = `font-heading font-bold ${item.color || 'text-[#c5a059]'}`;
        name.textContent = item.name;
        const metadata = document.createElement('span');
        metadata.className = 'block text-[10px] text-gray-400 uppercase';
        const itemValueBytes = Math.floor((parseInt(item.baseValueScrap) || 0) / 100);
        metadata.textContent = `${item.rarity || 'Common'} · ${itemValueBytes} Bytes · ${item.weight || 0} lbs`;
        details.append(name, metadata);
        header.appendChild(details);
        row.appendChild(header);

        if (item.description) {
            const desc = document.createElement('p');
            desc.className = 'text-[10px] text-gray-300 font-serif italic mt-1';
            desc.textContent = item.description;
            row.appendChild(desc);
        }

        const choice = item.choices?.[characterId];
        if (choice) {
            const statusLabel = document.createElement('p');
            statusLabel.className = 'text-[10px] font-heading font-bold uppercase mt-2 ' + 
                (choice === 'keep' ? 'text-green-400' : choice === 'backpack' ? 'text-amber-300' : 'text-gray-400');
            statusLabel.textContent = choice === 'keep' ? '✓ Kept on Character Sheet' : choice === 'backpack' ? '📦 Sent to Backpack' : '✕ Passed';
            row.appendChild(statusLabel);
        } else {
            const actions = document.createElement('div');
            actions.className = 'grid grid-cols-3 gap-2 mt-3 font-heading';
            
            const btnKeep = document.createElement('button');
            btnKeep.type = 'button';
            btnKeep.className = 'bg-green-800 hover:bg-green-700 text-parchment py-1.5 px-2 rounded text-[10px] font-bold uppercase border border-green-500';
            btnKeep.textContent = 'Keep';
            btnKeep.onclick = () => window.chooseLootDisposition(item.id, 'keep');

            const btnBackpack = document.createElement('button');
            btnBackpack.type = 'button';
            btnBackpack.className = 'bg-amber-800 hover:bg-amber-700 text-parchment py-1.5 px-2 rounded text-[10px] font-bold uppercase border border-amber-500';
            btnBackpack.textContent = 'Backpack';
            btnBackpack.onclick = () => window.chooseLootDisposition(item.id, 'backpack');

            const btnPass = document.createElement('button');
            btnPass.type = 'button';
            btnPass.className = 'bg-gray-800 hover:bg-gray-700 text-gray-300 py-1.5 px-2 rounded text-[10px] font-bold uppercase border border-gray-600';
            btnPass.textContent = 'Pass';
            btnPass.onclick = () => window.chooseLootDisposition(item.id, 'declined');

            actions.append(btnKeep, btnBackpack, btnPass);
            row.appendChild(actions);
        }
        container.appendChild(row);
    });
}

window.rollForLootDiscovery = async () => {
    const characterId = window.activeShopCharacterId;
    const data = activePlayerLoot;
    if (!characterId || !data?.active) return;
    if (data.playerResults?.[characterId]) return window.showToast?.('You already rolled for this discovery.');

    const button = document.getElementById('btn-roll-loot-perception');
    if (button) button.disabled = true;

    try {
        const characterSnapshot = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', characterId));
        if (!characterSnapshot.exists()) throw new Error('Character data is unavailable.');
        const character = characterSnapshot.data();

        const totalBonus = getCharacterSkillBonus(character, 'wis', 'perception');
        const mode = data.rollMode || 'normal';
        const dc = Math.max(1, parseInt(data.perceptionDC) || 12);

        let roll1 = Math.floor(Math.random() * 20) + 1;
        let roll2 = Math.floor(Math.random() * 20) + 1;
        let finalRoll = roll1;
        if (mode === 'adv' || mode === 'advantage') finalRoll = Math.max(roll1, roll2);
        if (mode === 'dis' || mode === 'disadvantage') finalRoll = Math.min(roll1, roll2);

        const total = finalRoll + totalBonus;
        const passed = total >= dc;

        const rollLabelEl = document.getElementById('roll-label');
        const rollTotalEl = document.getElementById('roll-total');
        const rollBreakdownEl = document.getElementById('roll-breakdown');
        const overlayEl = document.getElementById('dice-result-overlay');

        if (rollLabelEl) rollLabelEl.textContent = `PERCEPTION CHECK (${mode.toUpperCase()})`;
        if (rollTotalEl) rollTotalEl.textContent = (total >= 0 ? '+' : '') + total;
        if (rollBreakdownEl) {
            rollBreakdownEl.textContent = (mode !== 'normal') 
                ? `${mode.toUpperCase()}: (${roll1}, ${roll2}) ➔ d20 (${finalRoll}) + Bonus (${totalBonus})`
                : `d20 (${finalRoll}) + Bonus (${totalBonus})`;
        }
        if (overlayEl) overlayEl.classList.remove('hidden');
        if (typeof window.playDiceAnimation === 'function') {
            window.playDiceAnimation(20, String(finalRoll));
        }

        window.playLootChestAnimation?.();

        const itemCount = (data.items || []).length;
        const discoveredCount = passed ? Math.min(itemCount, 1 + Math.floor((total - dc) / 4)) : 0;

        const result = {
            roll: finalRoll,
            bonus: totalBonus,
            total,
            dc,
            success: passed,
            discoveredCount,
            itemCount,
            rolledAt: Date.now()
        };

        const eventRef = doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentLoot');
        await runTransaction(db, async transaction => {
            const eventSnapshot = await transaction.get(eventRef);
            if (!eventSnapshot.exists()) return;
            const current = eventSnapshot.data();
            transaction.update(eventRef, { playerResults: { ...(current.playerResults || {}), [characterId]: result } });
        });

        activePlayerLoot = { ...data, playerResults: { ...(data.playerResults || {}), [characterId]: result } };
        renderPlayerLootUI(activePlayerLoot, characterId);
        if (window.showToast) window.showToast(`Rolled Perception: ${total} (Natural ${finalRoll})`);
    } catch (error) {
        console.error('Could not execute Perception roll:', error);
        if (button) button.disabled = false;
    }
};

window.chooseLootDisposition = async (itemId, choice) => {
    const characterId = window.activeShopCharacterId;
    const allowedChoices = ['keep', 'backpack', 'declined'];
    if (!characterId || !allowedChoices.includes(choice)) return;

    const eventRef = doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentLoot');
    const charRef = doc(db, 'artifacts', appId, 'public', 'data', 'characters', characterId);
    const backpackRef = backpackDocRef();

    try {
        const outcome = await runTransaction(db, async transaction => {
            const eventSnapshot = await transaction.get(eventRef);
            if (!eventSnapshot.exists()) return 'event-ended';
            
            const event = eventSnapshot.data();
            const result = event.playerResults?.[characterId];
            if (!result) return 'roll-first';

            const items = [...(event.items || [])];
            const itemIndex = items.findIndex(item => item.id === itemId);
            if (itemIndex < 0 || itemIndex >= result.discoveredCount) return 'not-discovered';

            const item = items[itemIndex];
            if (item.choices?.[characterId]) return 'already-chosen';

            let characterSnapshot = await transaction.get(charRef);
            if (!characterSnapshot.exists()) return 'character-missing';

            const updatedItem = { ...item, choices: { ...(item.choices || {}), [characterId]: choice } };
            items[itemIndex] = updatedItem;

            if (choice === 'keep') {
                const character = characterSnapshot.data();
                const currentInventory = character.inventory || '';
                const inventory = currentInventory ? `${currentInventory}\n- ${item.name}` : `- ${item.name}`;
                transaction.update(charRef, { inventory });
            } else if (choice === 'backpack') {
                const backpackSnapshot = await transaction.get(backpackRef);
                const backpack = backpackSnapshot.exists() ? backpackSnapshot.data() : {};
                const backpackItem = {
                    id: `${event.eventId}_${item.id}`,
                    name: item.name,
                    slots: Math.max(0, parseFloat(item.weight) || 0),
                    description: item.description || `${item.rarity || 'Common'} loot discovery`,
                    baseValueScrap: parseInt(item.baseValueScrap) || 0
                };
                const logs = [...(backpack.log || [])].slice(-23);
                logs.push({
                    text: `stowed [${item.name}] from Loot Discoveries`,
                    user: characterSnapshot.data().name || 'Adventurer',
                    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                });
                transaction.set(backpackRef, { items: [...(backpack.items || []), backpackItem], log: logs }, { merge: true });
            }

            transaction.update(eventRef, { items });
            return 'saved';
        });

        if (outcome === 'saved') {
            const msg = choice === 'keep' 
                ? 'Item kept on character sheet!' 
                : choice === 'backpack' 
                ? 'Item stowed in party backpack!' 
                : 'Item passed.';
            window.showToast?.(msg);
        } else {
            window.showToast?.("Could not complete loot action.");
        }
    } catch (error) {
        console.error('Could not save loot choice:', error);
        window.showToast?.('Could not save loot choice.');
    }
};

export function initializeDmLootMonitor() {
    if (dmLootMonitorUnsubscribe) return;
    dmLootMonitorUnsubscribe = onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentLoot'), async (snap) => {
        const panel = document.getElementById('loot-discovery-monitor');
        const list = document.getElementById('loot-discovery-player-results');
        if (!panel || !list) return;
        if (!snap.exists() || !snap.data().active) {
            activeDmLootEvent = null;
            panel.classList.add('hidden');
            list.replaceChildren();
            return;
        }

        const data = snap.data();
        activeDmLootEvent = data;
        let charactersSnapshot = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'characters'));
        const pcs = charactersSnapshot.docs
            .map(characterDoc => ({ id: characterDoc.id, ...characterDoc.data() }))
            .filter(character => (!character.type || character.type === 'PC') && !character.isDeleted);
        const targetIds = data.targetPlayers?.length ? data.targetPlayers : pcs.map(character => character.id);
        const targets = pcs.filter(character => targetIds.includes(character.id));
        list.replaceChildren();

        targets.forEach(character => {
            const result = data.playerResults?.[character.id];
            const row = document.createElement('article');
            row.className = 'bg-black/60 border border-indigo-900/50 rounded p-2 mb-2';
            
            const title = document.createElement('strong');
            title.className = 'block text-parchment font-heading uppercase text-xs';
            title.textContent = character.name || 'Player';

            const detail = document.createElement('p');
            detail.className = 'text-gray-300 text-[11px] mt-0.5';
            detail.textContent = result
                ? `Rolled Perception: ${result.total} vs DC ${result.dc} → Discovered ${result.discoveredCount}/${result.itemCount} item(s).`
                : `Awaiting player roll (DC ${data.perceptionDC || 12}).`;

            row.append(title, detail);

            const choices = (data.items || [])
                .map(item => ({ item, choice: item.choices?.[character.id] }))
                .filter(entry => entry.choice);
            if (choices.length) {
                const activity = document.createElement('p');
                activity.className = 'text-[10px] text-amber-300 uppercase mt-1 font-heading font-bold';
                activity.textContent = choices.map(({ item, choice }) => `${item.name}: ${choice === 'keep' ? 'Kept' : choice === 'backpack' ? 'Moved to Backpack' : 'Passed'}`).join(' · ');
                row.appendChild(activity);
            }
            list.appendChild(row);
        });
        panel.classList.remove('hidden');
    });
}

window.playLootChestAnimation = () => {
    const chest = document.getElementById('loot-chest-animation');
    if (!chest) return;
    chest.classList.remove('is-opening', 'is-open');
    void chest.offsetWidth;
    chest.classList.add('is-opening');
    window.setTimeout(() => chest.classList.add('is-open'), 700);
};

window.openLootDiscoveryModal = () => {
    const modal = document.getElementById('player-loot-modal');
    if (!modal || !window.activeShopCharacterId) return;
    modal.classList.remove('hidden');
    window.playLootChestAnimation?.();
};