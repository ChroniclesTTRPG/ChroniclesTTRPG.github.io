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
const secretShopStorageKey = `chronicles:dm-shop-secrets:${appId}`;
const revealRequestsCollection = () => collection(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'shopRevealRequests', 'requests');
const revealRequestDoc = (characterId) => doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'shopRevealRequests', 'requests', characterId);
const revealedShopDoc = (characterId) => doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'shopReveals', 'players', characterId);
const emptyShopAttemptState = shopId => ({
    shopId,
    active: false,
    approved: false,
    success: false,
    negotiatePersuasionUsed: false,
    secretPersuasionUsed: false,
    sleightAttempts: 0
});

async function getShopAttemptState(characterId, shopId) {
    const snapshot = await getDoc(revealRequestDoc(characterId));
    if (!snapshot.exists() || snapshot.data().shopId !== shopId) return emptyShopAttemptState(shopId);
    return { ...emptyShopAttemptState(shopId), ...snapshot.data() };
}

async function claimShopAttempt(characterId, shopId, action) {
    const ref = revealRequestDoc(characterId);
    return runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        const current = snapshot.exists() && snapshot.data().shopId === shopId
            ? { ...emptyShopAttemptState(shopId), ...snapshot.data() }
            : emptyShopAttemptState(shopId);

        if (action === 'sleight') {
            const priorAttempts = parseInt(current.sleightAttempts) || 0;
            transaction.set(ref, { ...current, shopId, sleightAttempts: priorAttempts + 1 }, { merge: true });
            return { allowed: true, priorAttempts };
        }

        const field = action === 'negotiate' ? 'negotiatePersuasionUsed' : 'secretPersuasionUsed';
        if (current[field]) return { allowed: false, priorAttempts: parseInt(current.sleightAttempts) || 0 };
        transaction.set(ref, { ...current, shopId, [field]: true }, { merge: true });
        return { allowed: true, priorAttempts: parseInt(current.sleightAttempts) || 0 };
    });
}
let activePlayerShop = null;
let activePlayerShopCharacterId = null;
const playerShopListenerCharacterIds = new Set();
const playerShopRenderers = new Map();
let activeDmShopData = null;
let dmShopRevealRequests = [];
let renderedShopInventory = [];
const shopRollModes = { persuasion: 'normal', sleight: 'normal' };

const normalizeShopRollMode = mode => ['normal', 'advantage', 'disadvantage'].includes(mode) ? mode : 'normal';

function updateShopRollModeButtons() {
    document.querySelectorAll('[data-shop-roll-skill]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.shopRollMode === shopRollModes[button.dataset.shopRollSkill]));
    });
}

function applyShopRollModes(modes = {}) {
    shopRollModes.persuasion = normalizeShopRollMode(modes.persuasion);
    shopRollModes.sleight = normalizeShopRollMode(modes.sleight);
    updateShopRollModeButtons();
}

window.setShopRollMode = async (skill, mode) => {
    if (!(skill in shopRollModes) || !['normal', 'advantage', 'disadvantage'].includes(mode)) return;
    const characterId = document.getElementById('dm-shop-character-select')?.value;
    if (!window.isDmAuthenticated || !characterId || !activeDmShopData?.shopId) return;

    const previousModes = activeDmShopData.playerRollModes || {};
    const playerRollModes = {
        ...previousModes,
        [characterId]: { ...(previousModes[characterId] || {}), [skill]: mode }
    };
    activeDmShopData.playerRollModes = playerRollModes;
    shopRollModes[skill] = mode;
    updateShopRollModeButtons();
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShop'), { playerRollModes });
    } catch (error) {
        console.error('Could not save the player shop roll mode:', error);
        activeDmShopData.playerRollModes = previousModes;
        applyShopRollModes(previousModes[characterId] || {});
        window.showToast?.('Could not save the roll mode. Check Firebase permissions.');
    }
};

window.activePurchaseContext = null;

window.activateShopMode = async () => {
    if (!window.isDmAuthenticated) return window.showToast?.('Only a DM can open the shop.');
    const npcName = document.getElementById('shop-npc-name')?.value || "Mysterious Merchant";
    const targetPlayers = window.eventTargetSelections?.shop || [];
    const inventory = [...(window.stagedShopInventory || [])];
    const shopId = Date.now().toString();
    const secretInventory = (window.stagedSecretShopInventory || []).map(item => ({ ...item, isSecret: true }));
    const merchantPersuasionBonus = parseInt(document.getElementById('merchant-persuasion-bonus')?.value) || 0;
    const merchantSleightBonus = parseInt(document.getElementById('merchant-sleight-bonus')?.value) || 0;
    const buyRate = Math.min(90, Math.max(10, parseInt(document.getElementById('merchant-buy-rate')?.value) || 50));
    const greeting = (document.getElementById('shop-greeting')?.value || '').trim().slice(0, 120) || 'Take a look at my wares. Prices are firm.';
    const discount = parseInt(document.getElementById('dm-global-shop-discount-select')?.value) || 0;
    if (!inventory.length && !secretInventory.length) {
        return window.showToast?.('Choose wares from Gear & Artifacts before opening the shop.');
    }
    const secretState = { shopId, inventory: secretInventory };
    window.dmShopSecretState = secretState;
    try {
        sessionStorage.setItem(secretShopStorageKey, JSON.stringify(secretState));
    } catch (error) {
        console.warn('Could not persist DM-only shop wares for this tab:', error);
    }

    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShop'), {
            active: true,
            shopId,
            npcName: npcName,
            greeting,
            buyRate,
            discount,
            inventory: inventory,
            targetPlayers: targetPlayers,
            playerRollModes: {},
            merchantPersuasionBonus,
            merchantSleightBonus,
            timestamp: Date.now()
        });

        if(window.stagedShopInventory) window.stagedShopInventory = [];
        if(window.stagedSecretShopInventory) window.stagedSecretShopInventory = [];
        const countLabel = document.getElementById('staged-shop-count');
        if(countLabel) countLabel.textContent = '0';
        const secretCountLabel = document.getElementById('staged-secret-shop-count');
        if(secretCountLabel) secretCountLabel.textContent = '0';

        if (window.showToast) window.showToast("Shop opened for chosen players!");
    } catch (error) {
        console.error('Could not open shop:', error);
        if (window.showToast) window.showToast("Could not open shop. Check your connection and permissions.");
    }
};

window.closeShopMode = async () => {
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShop'), { active: false });
    await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShopTransaction'), { active: false });
    window.dmShopSecretState = null;
    try { sessionStorage.removeItem(secretShopStorageKey); } catch (error) { console.warn('Could not clear DM-only shop wares:', error); }
    if (window.showToast) window.showToast("Shop closed.");
};

// --- PLAYER & DM LIVE SHOP LISTENERS ---
export function initializePlayerShopListener(characterId) {
    if (window.marketStall) { window.marketStall.attach(characterId); return; }   // new Merchant Stall owns the player UI
    activePlayerShopCharacterId = characterId;
    if (playerShopListenerCharacterIds.has(characterId)) {
        playerShopRenderers.get(characterId)?.();
        return;
    }
    playerShopListenerCharacterIds.add(characterId);
    let shopData = null;
    let characterData = null;
    let revealData = null;
    let revealRequest = null;
    onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShop'), async (snap) => {
        shopData = snap.exists() ? snap.data() : null;
        activePlayerShop = shopData?.active ? shopData : null;
        if (activePlayerShop) {
            const charSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', characterId));
            characterData = charSnap.exists() ? charSnap.data() : null;
        } else {
            characterData = null;
        }
        renderPlayerShop();
    });

    onSnapshot(revealedShopDoc(characterId), (snap) => {
        revealData = snap.exists() ? snap.data() : null;
        renderPlayerShop();
    });

    onSnapshot(revealRequestDoc(characterId), (snap) => {
        revealRequest = snap.exists() ? snap.data() : null;
        renderPlayerShop();
    });

    onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShopTransaction'), (snap) => {
        if (!snap.exists()) return;
        const tx = snap.data();
        if (tx.active && tx.characterId === characterId && tx.lastAction) {
            const feed = document.getElementById('shop-player-live-feedback');
            if (feed) {
                feed.textContent = `[DM Action]: ${tx.lastAction}`;
                feed.classList.remove('hidden');
            }
        }
    });

    function renderPlayerShop() {
        const modal = document.getElementById('player-shop-modal');
        if (!modal) return;
        if (characterId !== activePlayerShopCharacterId || window.activeShopCharacterId !== characterId) {
            modal.classList.add('hidden');
            return;
        }
        const targeted = !activePlayerShop?.targetPlayers?.length || activePlayerShop.targetPlayers.includes(characterId);
        if (!activePlayerShop || !targeted) {
            modal.classList.add('hidden');
            return;
        }

        const title = document.getElementById('shop-npc-title');
        const greeting = document.getElementById('shop-npc-greeting');
        const balance = document.getElementById('player-shop-gold-display');
        if (title) title.textContent = activePlayerShop.npcName || 'Merchant';
        if (greeting) greeting.textContent = `"${activePlayerShop.greeting || 'Take a look at my wares.'}"`;
        if (balance) balance.textContent = parseInt(characterData?.currencyGP) || 0;

        const revealedInventory = revealData?.active && revealData.shopId === activePlayerShop.shopId
            ? revealData.inventory || []
            : [];
        const inventory = [...(activePlayerShop.inventory || []), ...revealedInventory];
        renderPlayerShopWares(inventory, characterId);

        const status = document.getElementById('shop-secret-request-status');
        const button = document.getElementById('shop-secret-request-button');
        const playerModes = activePlayerShop.playerRollModes?.[characterId] || {};
        applyShopRollModes(playerModes);
        const persuasionModeDisplay = document.getElementById('shop-persuasion-roll-mode-display');
        const sleightModeDisplay = document.getElementById('shop-sleight-roll-mode-display');
        if (persuasionModeDisplay) persuasionModeDisplay.textContent = normalizeShopRollMode(playerModes.persuasion);
        if (sleightModeDisplay) sleightModeDisplay.textContent = normalizeShopRollMode(playerModes.sleight);
        const currentRequest = revealRequest?.active && revealRequest.shopId === activePlayerShop.shopId ? revealRequest : null;
        const revealDc = Math.max(1, 15 + (parseInt(activePlayerShop.merchantPersuasionBonus) || 0));
        if (button) button.textContent = `Ask about rare wares (Persuasion DC ${revealDc})`;
        if (status) {
            if (revealedInventory.length) status.textContent = 'The merchant has revealed additional wares.';
            else if (currentRequest?.approved) status.textContent = 'Your rare-wares request was approved.';
            else if (currentRequest) status.textContent = `Persuasion ${currentRequest.total} vs DC ${currentRequest.dc}: ${currentRequest.success ? 'passed; awaiting the DM' : 'not passed'}.`;
            else status.textContent = '';
        }
        if (button) button.disabled = !!currentRequest;
        modal.classList.remove('hidden');
    }

    playerShopRenderers.set(characterId, renderPlayerShop);
}

window.requestSecretShopReveal = async () => {
    const shop = activePlayerShop;
    if (!shop?.active || !shop.shopId || !activePlayerShopCharacterId) return;
    const button = document.getElementById('shop-secret-request-button');
    const status = document.getElementById('shop-secret-request-status');
    if (button) button.disabled = true;

    try {
        const charSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activePlayerShopCharacterId));
        const character = charSnap.exists() ? charSnap.data() : null;
        if (!character) throw new Error('Character data is unavailable.');

        const attempt = await claimShopAttempt(activePlayerShopCharacterId, shop.shopId, 'secret');
        if (!attempt.allowed) {
            if (button) button.disabled = true;
            if (status) status.textContent = 'Your rare-wares Persuasion attempt has already been used for this shop.';
            return;
        }

        const bonus = getCharacterSkillBonus(character, 'cha', 'persuasion');
        const dc = Math.max(1, 15 + (parseInt(shop.merchantPersuasionBonus) || 0));
        const check = window.rollD20SkillCheck?.('Persuasion - Rare Wares', bonus, dc, shopRollModes.persuasion);
        if (!check) throw new Error('Shared dice roller is unavailable.');
        await setDoc(revealRequestDoc(activePlayerShopCharacterId), {
            active: true,
            shopId: shop.shopId,
            characterId: activePlayerShopCharacterId,
            playerName: character.name || 'Player',
            roll: check.roll,
            bonus: check.bonus,
            total: check.total,
            dc,
            success: check.passed,
            mode: check.mode,
            approved: false,
            createdAt: Date.now()
        }, { merge: true });
        if (status) status.textContent = `Persuasion ${check.total} vs DC ${dc}: ${check.passed ? 'passed; awaiting the DM' : 'not passed'}.`;
    } catch (error) {
        console.error('Could not request rare wares:', error);
        if (button) button.disabled = false;
        if (status) status.textContent = 'Could not make the Persuasion check. Please try again.';
    }
};

// DM LIVE TRANSACTION MONITOR (ATTACHED TO WINDOW FOR DM SCREEN)
export function initializeDmShopMonitor() {
    onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShopTransaction'), (snap) => {
        const liveCard = document.getElementById('dm-live-trade-card');
        if (!liveCard) return;

        if (!snap.exists() || !snap.data().active) {
            liveCard.classList.add('hidden');
            document.getElementById('we-live-dot')?.classList.add('hidden');
            return;
        }

        const tx = snap.data();
        liveCard.classList.remove('hidden');

        const pName = document.getElementById('dm-trade-player-name');
        const iName = document.getElementById('dm-trade-item-name');
        const iPrice = document.getElementById('dm-trade-item-price');
        const pBytes = document.getElementById('dm-trade-player-bytes');
        const status = document.getElementById('dm-trade-status');

        if (pName) pName.textContent = tx.playerName || 'Player';
        if (status) status.textContent = tx.status || 'Browsing';
        document.getElementById('we-live-dot')?.classList.remove('hidden');
        const esc = (v) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
        const historyList = document.getElementById('dm-trade-history');
        if (historyList) {
            historyList.innerHTML = (tx.log || []).slice().reverse().map(entry =>
                `<div class="we-feed-row"><b>${esc(entry.time)}</b> ${esc(entry.msg)}</div>`).join('');
        }
    });
    watchDmShop();
}

window.initializeDmShopMonitor = initializeDmShopMonitor;

function renderPlayerShopWares(inventory, characterId, actionLabel = 'Transact') {
    const container = document.getElementById('shop-items-container');
    if (!container) return;
    renderedShopInventory = inventory;
    container.innerHTML = inventory.map((item, index) => `
        <div class="market-stall-item flex justify-between items-center p-2 mb-2">
            <div>
                <span class="text-sm font-bold text-parchment block">${item.name}</span>
                <span class="text-yellow-500 text-xs font-black">${item.price} Bytes</span>${item.isSecret ? '<span class="ml-2 text-[9px] text-amber-300 uppercase">Rare Wares</span>' : ''}
            </div>
            <button onclick="window.beginShopPurchase(${index}, '${characterId}')" class="market-stall-buy px-4 py-1.5 shadow">${actionLabel}</button>
        </div>
    `).join('');
}

window.beginShopPurchase = (itemIndex, characterId) => {
    const item = renderedShopInventory[parseInt(itemIndex)];
    if (!item) return;
    window.initiateShopTransaction(item.name, item.price, characterId, item);
};

function createPersonalInventoryItem(itemName, price, itemData = {}) {
    const baseValueScrap = parseInt(itemData.baseValueScrap) || (parseInt(price) || 0) * 100;
    return {
        gearArtifactId: itemData.gearArtifactId || '',
        name: itemData.name || itemName,
        type: itemData.type || 'Artifact',
        rarity: itemData.rarity || 'Common',
        weight: parseFloat(itemData.weight) || 0,
        baseValueScrap,
        sellValueScrap: parseInt(itemData.sellValueScrap) || baseValueScrap,
        artUrl: itemData.artUrl || '',
        description: itemData.description || itemData.desc || '',
        notes: '',
        quantity: 1
    };
}

function addPersonalInventoryItem(inventory, itemData) {
    const items = [...(inventory || [])];
    const existingIndex = items.findIndex(item => itemData.gearArtifactId
        ? item.gearArtifactId === itemData.gearArtifactId
        : item.name?.toLowerCase() === itemData.name.toLowerCase() && item.type === itemData.type);
    if (existingIndex >= 0) {
        items[existingIndex] = { ...items[existingIndex], quantity: (parseInt(items[existingIndex].quantity) || 1) + 1 };
    } else {
        items.push({ ...itemData, id: `inventory_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` });
    }
    return items;
}

async function settlePersonalShopPurchase(ctx, balance) {
    const inventoryItems = addPersonalInventoryItem(ctx.charData.inventoryItems, ctx.inventoryItem);
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', ctx.characterId), {
        currencyGP: balance,
        inventoryItems
    });
    ctx.charData.inventoryItems = inventoryItems;
}

function getCharacterSkillBonus(character, ability, skill) {
    const score = parseInt(character[ability]) || 10;
    const abilityModifier = Math.floor((score - 10) / 2);
    const proficiencyBonus = character[`prof_${skill}`] ? parseInt(character.profBonus) || 2 : 0;
    return abilityModifier + proficiencyBonus;
}

async function renderDmShop(data) {
    const modal = document.getElementById('player-shop-modal');
    const select = document.getElementById('dm-shop-character-select');
    if (!modal || !select) return;

    const previousId = select.value;
    const targetIds = data.targetPlayers || [];
    const snapshot = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'characters'));
    const targets = snapshot.docs
        .map(characterDoc => ({ id: characterDoc.id, ...characterDoc.data() }))
        .filter(character => (!character.type || character.type === 'PC') && !character.isDeleted)
        .filter(character => targetIds.length === 0 || targetIds.includes(character.id));

    if (targets.length === 0) {
        modal.classList.add('hidden');
        if (window.showToast) window.showToast('No eligible players are selected for this shop.');
        return;
    }

    select.replaceChildren(...targets.map(character => {
        const option = document.createElement('option');
        option.value = character.id;
        option.textContent = character.name || 'Unknown Player';
        return option;
    }));
    select.value = targets.some(character => character.id === previousId) ? previousId : targets[0].id;

    const title = document.getElementById('shop-npc-title');
    const greeting = document.getElementById('shop-npc-greeting');
    const persuasionBonusInput = document.getElementById('merchant-persuasion-bonus');
    const sleightBonusInput = document.getElementById('merchant-sleight-bonus');
    if (title) title.textContent = data.npcName || 'Merchant';
    if (greeting) greeting.textContent = `"${data.greeting || 'Take a look at my wares.'}"`;
    if (persuasionBonusInput) persuasionBonusInput.value = parseInt(data.merchantPersuasionBonus) || 0;
    if (sleightBonusInput) sleightBonusInput.value = parseInt(data.merchantSleightBonus) || 0;

    const renderSelectedPlayer = () => {
        const character = targets.find(item => item.id === select.value);
        if (!character) return;
        applyShopRollModes(data.playerRollModes?.[character.id] || {});
        const balance = document.getElementById('player-shop-gold-display');
        if (balance) balance.textContent = parseInt(character.currencyGP) || 0;
        renderPlayerShopWares(data.inventory || [], character.id, 'Currency');
    };

    select.onchange = renderSelectedPlayer;
    renderSelectedPlayer();
    modal.classList.remove('hidden');
}

function watchDmShop() {
    onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShop'), async (snap) => {
        const modal = document.getElementById('player-shop-modal');
        if (!modal) return;
        if (!snap.exists() || !snap.data().active) {
            activeDmShopData = null;
            modal.classList.add('hidden');
            document.getElementById('shop-currency-action-modal')?.classList.add('hidden');
            document.getElementById('dm-secret-shop-panel')?.classList.add('hidden');
            return;
        }
        activeDmShopData = snap.data();
        renderDmSecretShop();
        renderDmSecretRevealRequests();
    });

    onSnapshot(revealRequestsCollection(), (snapshot) => {
        dmShopRevealRequests = snapshot.docs.map(requestDoc => ({ id: requestDoc.id, ...requestDoc.data() }));
        renderDmSecretRevealRequests();
    });
}

function getDmSecretShopInventory() {
    if (!activeDmShopData?.shopId) return [];
    let state = window.dmShopSecretState;
    if (!state || state.shopId !== activeDmShopData.shopId) {
        try {
            state = JSON.parse(sessionStorage.getItem(secretShopStorageKey) || 'null');
        } catch (error) {
            state = null;
        }
    }
    return state?.shopId === activeDmShopData.shopId ? state.inventory || [] : [];
}

function renderDmSecretShop() {
    const panel = document.getElementById('dm-secret-shop-panel');
    const list = document.getElementById('dm-secret-shop-list');
    if (!panel || !list || !activeDmShopData) return;

    const inventory = getDmSecretShopInventory();
    list.replaceChildren();
    if (!inventory.length) {
        list.textContent = 'No DM-only wares staged for this shop.';
    } else {
        inventory.forEach(item => {
            const row = document.createElement('div');
            row.className = 'flex justify-between border-b border-amber-800/40 py-1';
            const name = document.createElement('span');
            name.textContent = `${item.name} (${item.rarity || 'Rare'})`;
            const price = document.createElement('span');
            price.className = 'text-amber-300';
            price.textContent = `${item.price} Bytes`;
            row.append(name, price);
            list.appendChild(row);
        });
    }
    panel.classList.remove('hidden');
}

function renderDmSecretRevealRequests() {
    const panel = document.getElementById('dm-secret-reveal-requests');
    const list = document.getElementById('dm-secret-reveal-request-list');
    if (!panel || !list || !activeDmShopData) return;

    const targets = activeDmShopData.targetPlayers || [];
    const requests = dmShopRevealRequests.filter(request => request.active && request.shopId === activeDmShopData.shopId && (!targets.length || targets.includes(request.characterId)));
    list.replaceChildren();
    panel.classList.toggle('hidden', requests.length === 0);

    requests.forEach(request => {
        const row = document.createElement('div');
        row.className = 'flex items-center justify-between gap-3 bg-black/40 rounded p-2';
        const result = document.createElement('span');
        result.className = 'text-[10px] text-gray-200';
        result.textContent = `${request.playerName || 'Player'}: Persuasion ${request.total} vs DC ${request.dc} (${request.success ? 'passed' : 'failed'})`;
        row.appendChild(result);

        const action = document.createElement('button');
        action.className = 'shrink-0 bg-amber-800 hover:bg-amber-700 text-parchment px-2 py-1 rounded text-[9px] font-bold uppercase';
        if (request.approved) {
            action.textContent = 'Revealed';
            action.disabled = true;
        } else if (request.success && getDmSecretShopInventory().length) {
            action.textContent = 'Reveal wares';
            action.onclick = () => window.approveSecretShopReveal(request.characterId);
        } else {
            action.textContent = request.success ? 'No secret stock' : 'No reveal';
            action.disabled = true;
        }
        row.appendChild(action);
        list.appendChild(row);
    });
}

window.approveSecretShopReveal = async (characterId) => {
    if (!window.isDmAuthenticated || !activeDmShopData?.shopId) return;
    const requestRef = revealRequestDoc(characterId);
    try {
        const requestSnap = await getDoc(requestRef);
        if (!requestSnap.exists()) return;
        const request = requestSnap.data();
        if (!request.active || !request.success || request.shopId !== activeDmShopData.shopId) return;

        const targets = activeDmShopData.targetPlayers || [];
        if (targets.length && !targets.includes(characterId)) return;
        const secretInventory = getDmSecretShopInventory();
        if (!secretInventory.length) return window.showToast?.('No DM-only wares are available to reveal.');

        const revealRef = revealedShopDoc(characterId);
        const previousSnap = await getDoc(revealRef);
        const previous = previousSnap.exists() && previousSnap.data().shopId === activeDmShopData.shopId
            ? previousSnap.data().inventory || []
            : [];
        const inventory = [...new Map([...previous, ...secretInventory].map(item => [item.id || `${item.name}:${item.price}`, item])).values()];

        await setDoc(revealRef, {
            active: true,
            shopId: activeDmShopData.shopId,
            inventory,
            revealedAt: Date.now()
        });
        await updateDoc(requestRef, { approved: true, approvedAt: Date.now() });
        if (window.showToast) window.showToast(`Secret wares revealed to ${request.playerName || 'the player'}.`);
    } catch (error) {
        console.error('Could not reveal secret shop wares:', error);
        if (window.showToast) window.showToast('Could not reveal secret wares. Check Firebase permissions.');
    }
};

window.initiateShopTransaction = async (itemName, price, characterId, itemData = {}) => {
    const charRef = doc(db, 'artifacts', appId, 'public', 'data', 'characters', characterId);
    const charSnap = await getDoc(charRef);
    if (!charSnap.exists()) return;

    const charData = charSnap.data();
    const currentBytes = parseInt(charData.currencyGP) || 0;

    const shopData = activeDmShopData?.shopId ? activeDmShopData : activePlayerShop;
    const shopId = shopData?.shopId || '';
    const attempts = shopId ? await getShopAttemptState(characterId, shopId) : emptyShopAttemptState(shopId);
    const merchantPersuasionBonus = parseInt(shopData?.merchantPersuasionBonus) || 0;
    const merchantSleightBonus = parseInt(shopData?.merchantSleightBonus) || 0;
    const inventoryItem = createPersonalInventoryItem(itemName, price, itemData);
    window.activePurchaseContext = { itemName, price, characterId, currentBytes, charData, shopId, attempts, merchantPersuasionBonus, merchantSleightBonus, inventoryItem };

    await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShopTransaction'), {
        active: true,
        characterId: characterId,
        playerName: charData.name || 'Hero',
        itemName: itemName,
        inventoryItem,
        price: price,
        currentBytes: currentBytes,
        status: 'Initiated Transaction',
        log: [{ time: new Date().toLocaleTimeString(), msg: `Opened transaction for ${itemName}` }],
        timestamp: Date.now()
    });

    const modal = document.getElementById('shop-currency-action-modal');
    const header = document.getElementById('shop-action-item-name');
    const info = document.getElementById('shop-action-item-info');
    const underOptions = document.getElementById('shop-under-options');
    const overOptions = document.getElementById('shop-over-options');
    const persuasionDc = Math.max(1, 12 + merchantPersuasionBonus);
    const baseSleightDc = currentBytes < price ? 14 : 12;
    const sleightDc = Math.max(1, baseSleightDc + merchantSleightBonus + (parseInt(attempts.sleightAttempts) || 0));

    const setLabel = (id, text, disabled = false) => {
        const button = document.getElementById(id);
        if (button) {
            button.textContent = text;
            button.disabled = disabled;
            button.classList.toggle('opacity-50', disabled);
            button.classList.toggle('cursor-not-allowed', disabled);
        }
    };
    const persuasionUsed = !!attempts.negotiatePersuasionUsed;
    setLabel('shop-under-negotiate-label', persuasionUsed ? 'Persuasion attempt used this shop' : `Negotiate Price (Persuasion DC ${persuasionDc})`, persuasionUsed);
    setLabel('shop-over-negotiate-label', persuasionUsed ? 'Persuasion attempt used this shop' : `Haggle Discount (Persuasion DC ${persuasionDc})`, persuasionUsed);
    setLabel('shop-under-sleight-label', `Underpay / Sneak (Sleight of Hand DC ${sleightDc})`);
    setLabel('shop-over-sleight-label', `Shortchange Merchant (Sleight of Hand DC ${sleightDc})`);

    if (header) header.textContent = itemName;
    if (info) info.textContent = `Price: ${price} Bytes | Your Balance: ${currentBytes} Bytes`;

    if (currentBytes < price) {
        if (underOptions) underOptions.classList.remove('hidden');
        if (overOptions) overOptions.classList.add('hidden');
    } else {
        if (underOptions) underOptions.classList.add('hidden');
        if (overOptions) overOptions.classList.remove('hidden');
    }

    if (modal) modal.classList.remove('hidden');
};

const updateTxLog = async (msg, status) => {
    const txRef = doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShopTransaction');
    const snap = await getDoc(txRef);
    if (snap.exists()) {
        const tx = snap.data();
        const log = tx.log || [];
        log.push({ time: new Date().toLocaleTimeString(), msg });
        await updateDoc(txRef, { log, status: status || tx.status, lastAction: msg });
    }
};

window.executeStandardPurchase = async () => {
    const ctx = window.activePurchaseContext;
    if (!ctx) return;

    if (ctx.currentBytes < ctx.price) {
        alert("Insufficient Bytes for full purchase!");
        return;
    }

    const newBytes = ctx.currentBytes - ctx.price;
    await settlePersonalShopPurchase(ctx, newBytes);

    await updateTxLog(`Paid ${ctx.price} Bytes. Item purchased cleanly.`, "Completed");

    const display = document.getElementById('player-shop-gold-display');
    if (display) display.textContent = newBytes;

    alert(`Purchased ${ctx.itemName} for ${ctx.price} Bytes!`);
    document.getElementById('shop-currency-action-modal')?.classList.add('hidden');
};

window.attemptShopNegotiate = async () => {
    const ctx = window.activePurchaseContext;
    if (!ctx) return;

    const markNegotiationUsed = () => {
        ['shop-under-negotiate-label', 'shop-over-negotiate-label'].forEach(id => {
            const button = document.getElementById(id);
            if (!button) return;
            button.disabled = true;
            button.textContent = 'Persuasion attempt used this shop';
        });
    };
    const attempt = await claimShopAttempt(ctx.characterId, ctx.shopId, 'negotiate');
    if (!attempt.allowed) {
        markNegotiationUsed();
        window.showToast?.('Persuasion for negotiating has already been used for this shop.');
        return;
    }
    markNegotiationUsed();

    const c = ctx.charData;
    const totalMod = getCharacterSkillBonus(c, 'cha', 'persuasion');
    const dc = Math.max(1, 12 + (parseInt(ctx.merchantPersuasionBonus) || 0));
    const check = window.rollD20SkillCheck?.('Persuasion', totalMod, dc, shopRollModes.persuasion);
    if (!check) return window.showToast?.('The skill-check dice roller is unavailable.');
    const { total, passed } = check;
    const discountedPrice = Math.floor(ctx.price * 0.8);

    if (passed) {
        await updateTxLog(`Persuasion Check PASSED (${total} vs DC ${dc}). Requested 20% discount (${discountedPrice} Bytes).`, "Haggle Success");
        
        if (ctx.currentBytes < discountedPrice) {
            window.showToast?.(`The merchant agrees to ${discountedPrice} Bytes, but the balance is still short.`);
            return;
        }

        const newBytes = ctx.currentBytes - discountedPrice;
        await settlePersonalShopPurchase(ctx, newBytes);

        const display = document.getElementById('player-shop-gold-display');
        if (display) display.textContent = newBytes;

        window.showToast?.(`Negotiation succeeded. ${ctx.itemName} purchased for ${discountedPrice} Bytes.`);
    } else {
        await updateTxLog(`Persuasion Check FAILED (${total} vs DC ${dc}). Merchant refused discount.`, "Haggle Failed");
        window.showToast?.('Negotiation failed. The merchant refuses the discount.');
    }

    document.getElementById('shop-currency-action-modal')?.classList.add('hidden');
};

window.attemptShopSteal = async () => {
    const ctx = window.activePurchaseContext;
    if (!ctx) return;

    const attempt = await claimShopAttempt(ctx.characterId, ctx.shopId, 'sleight');

    const c = ctx.charData;
    const totalMod = getCharacterSkillBonus(c, 'dex', 'sleight_of_hand');

    const isUnder = ctx.currentBytes < ctx.price;
    const dc = Math.max(1, (isUnder ? 14 : 12) + (parseInt(ctx.merchantSleightBonus) || 0) + attempt.priorAttempts);
    const check = window.rollD20SkillCheck?.('Sleight of Hand', totalMod, dc, shopRollModes.sleight);
    if (!check) return window.showToast?.('The skill-check dice roller is unavailable.');
    const { total, passed } = check;
    const stolenPrice = Math.floor(ctx.price * 0.5);

    if (passed) {
        const payAmount = Math.min(ctx.currentBytes, stolenPrice);
        const newBytes = ctx.currentBytes - payAmount;
        await settlePersonalShopPurchase(ctx, newBytes);

        await updateTxLog(`Sleight of Hand PASSED (${total} vs DC ${dc}). Stole/Underpaid for ${ctx.itemName} (Paid ${payAmount} Bytes).`, "Stealth Success");

        const display = document.getElementById('player-shop-gold-display');
        if (display) display.textContent = newBytes;

        window.showToast?.(`Sleight of Hand succeeded. ${ctx.itemName} purchased at the reduced amount.`);
    } else {
        await updateTxLog(`⚠️ CAUGHT STEALING! Sleight of Hand FAILED (${total} vs DC ${dc}).`, "CAUGHT STEALING");
        window.showToast?.('Sleight of Hand failed. The merchant caught the attempt.');
    }

    document.getElementById('shop-currency-action-modal')?.classList.add('hidden');
};

// --- DM INTERACTIVE CONTROL ACTIONS (honored by the Merchant Stall) ---
async function dmSetPlayerStallState(patch, okMsg, logMsg, status) {
    if (!window.isDmAuthenticated) return;
    try {
        const txRef = doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', 'currentShopTransaction');
        const snap = await getDoc(txRef);
        const tx = snap.exists() ? snap.data() : null;
        if (!tx?.characterId) return window.showToast?.('No player is at the stall right now.');
        if (!activeDmShopData?.shopId) return window.showToast?.('The shop is not open.');
        await setDoc(revealRequestDoc(tx.characterId), { ...patch, shopId: activeDmShopData.shopId, characterId: tx.characterId }, { merge: true });
        await setDoc(txRef, { ...tx, status, log: [...(tx.log || []), { time: new Date().toLocaleTimeString(), msg: logMsg }].slice(-30) });
        window.showToast?.(okMsg);
    } catch (error) {
        console.error('DM stall action failed:', error);
        window.showToast?.('Could not update the player. Check Firebase permissions.');
    }
}
window.dmBanPlayer = () => dmSetPlayerStallState({ banned: true }, 'Player thrown out of the shop.', 'DM: thrown out of the shop.', 'Thrown out');
window.dmForgivePlayer = () => dmSetPlayerStallState({ banned: false, caught: 0, hike: 0 }, 'Player forgiven and prices reset.', 'DM: forgave the player; prices reset.', 'Forgiven');
