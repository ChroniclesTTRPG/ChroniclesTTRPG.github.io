import { initializeApp, getApp, getApps } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, setDoc, onSnapshot, getDoc, getDocs, runTransaction } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    databaseURL: "https://dndcampaigns-f3d48-default-rtdb.firebaseio.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e",
    measurementId: "G-71DW54NTWV"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) { appId = "demo_campaign"; } 
    else { try { window.location.href='../nexus.html'; } catch(e) {} }
}

let currentUser = null;
let activeRole = 'player';

let backpackData = { 
    items: [], 
    capacity: 30, 
    designatedOwner: null, 
    electionActive: false, 
    votes: {}, 
    log: [], 
    currencyVT: 0, currencyBYT: 0, currencyCR: 0, currencySC: 0, 
    bagType: "satchel" 
};

let allCharacters = [];
let itemToTakeIndex = null;
let selectedDistributionChars = new Set();
let gearCatalog = [];
let renderedGearCatalog = [];

const sameName = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const isKeeper = () => !!currentUser && sameName(backpackData.designatedOwner, currentUser.username);
const el$ = (id) => document.getElementById(id);
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const playerRoster = () => {
    const map = new Map();
    allCharacters.filter(c => c.type === 'PC' && !c.isDeleted && c.owner && c.owner !== 'DM').forEach(c => {
        const k = c.owner.trim().toLowerCase();
        if (!map.has(k)) map.set(k, { name: c.owner.trim(), chars: [] });
        map.get(k).chars.push(c.name || 'Unnamed');
    });
    return [...map.values()];
};

const backpackDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'backpacks', 'party-cache');

const formatGearValue = (scrapValue) => {
    const total = Math.max(0, parseInt(scrapValue) || 0);
    const values = [['VT', 1000], ['BYT', 100], ['CR', 10], ['SC', 1]];
    let remaining = total;
    const parts = [];
    values.forEach(([label, worth]) => {
        const count = Math.floor(remaining / worth);
        if (count > 0) parts.push(`${count} ${label}`);
        remaining %= worth;
    });
    return parts.join(' ') || '0 SC';
};

window.loadBackpackGearCatalog = async () => {
    const list = document.getElementById('gear-market-list');
    if (list) list.innerHTML = '<p class="text-[10px] text-gray-400 italic">Loading Gear & Artifacts...</p>';
    try {
        const snapshot = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'gearArtifacts'));
        gearCatalog = snapshot.docs
            .map(itemDoc => ({ id: itemDoc.id, ...itemDoc.data() }))
            .filter(item => item.name && item.visibility !== 'private')
            .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        window.filterBackpackGear(document.getElementById('gear-market-search')?.value || '');
    } catch (error) {
        console.error('Could not load Gear & Artifacts:', error);
        if (list) list.innerHTML = '<p class="text-[10px] text-red-300">Could not load Gear & Artifacts.</p>';
    }
};

window.filterBackpackGear = (searchText = '') => {
    const list = document.getElementById('gear-market-list');
    if (!list) return;
    const query = searchText.trim().toLowerCase();
    renderedGearCatalog = gearCatalog.filter(item => (item.name || '').toLowerCase().includes(query));
    list.replaceChildren();
    if (!renderedGearCatalog.length) {
        list.innerHTML = '<p class="text-[10px] text-gray-400 italic">No public gear matches that search.</p>';
        return;
    }

    renderedGearCatalog.forEach((item, index) => {
        const card = document.createElement('article');
        card.className = 'backpack-gear-card';
        const image = document.createElement('div');
        image.className = 'backpack-gear-image';
        if (item.artUrl) {
            const img = document.createElement('img');
            img.src = item.artUrl;
            img.alt = item.name;
            img.loading = 'lazy';
            img.onerror = () => { image.innerHTML = '<i class="fa-solid fa-box-open"></i>'; };
            image.appendChild(img);
        } else {
            image.innerHTML = '<i class="fa-solid fa-box-open"></i>';
        }

        const info = document.createElement('div');
        info.className = 'backpack-gear-info';
        const title = document.createElement('h4');
        title.textContent = item.name;
        const details = document.createElement('p');
        details.textContent = `${item.type || 'Artifact'} · ${item.rarity || 'Common'} · ${parseFloat(item.weight) || 0} lb`;
        const price = document.createElement('p');
        price.className = 'backpack-gear-price';
        price.textContent = `Price ${formatGearValue(item.baseValueScrap)}`;
        info.append(title, details, price);

        const buy = document.createElement('button');
        buy.type = 'button';
        buy.className = 'backpack-gear-buy';
        buy.textContent = 'Buy';
        buy.onclick = () => window.buyBackpackGear(index);
        card.append(image, info, buy);
        list.appendChild(card);
    });
};

window.buyBackpackGear = async (catalogIndex) => {
    const catalogItem = renderedGearCatalog[parseInt(catalogIndex)];
    if (!catalogItem) return;
    const costScrap = Math.max(0, parseInt(catalogItem.baseValueScrap) || 0);

    try {
        const result = await runTransaction(db, async transaction => {
            const snapshot = await transaction.get(backpackDocRef);
            const current = snapshot.exists() ? snapshot.data() : backpackData;
            const currentFunds = unitsToSC(current.currencyVT, current.currencyBYT, current.currencyCR, current.currencySC);
            if (currentFunds < costScrap) return 'insufficient-funds';

            const weight = Math.max(0, parseFloat(catalogItem.weight) || 0);
            const items = [...(current.items || [])];
            const existingWeight = items.reduce((total, item) => total + (parseFloat(item.slots) || 0) * Math.max(1, parseInt(item.quantity) || 1), 0);
            const capacity = parseFloat(current.capacity) || 30;
            if (existingWeight + weight > capacity) return 'over-capacity';

            const gearId = catalogItem.id;
            const existingIndex = items.findIndex(item => item.gearArtifactId === gearId || (!item.gearArtifactId && item.name?.trim().toLowerCase() === catalogItem.name.trim().toLowerCase()));
            const existing = existingIndex >= 0 ? items[existingIndex] : null;
            const storedItem = {
                ...(existing || {}),
                id: existing?.id || `cache_${gearId}`,
                gearArtifactId: gearId,
                name: catalogItem.name,
                type: catalogItem.type || 'Artifact',
                rarity: catalogItem.rarity || 'Common',
                slots: weight,
                weight,
                description: catalogItem.desc || catalogItem.description || '',
                artUrl: catalogItem.artUrl || '',
                baseValueScrap: costScrap,
                sellValueScrap: parseInt(catalogItem.sellValueScrap) || costScrap,
                quantity: (parseInt(existing?.quantity) || 0) + 1,
                notes: existing?.notes || ''
            };
            if (existingIndex >= 0) items[existingIndex] = storedItem;
            else items.push(storedItem);

            const remaining = scToUnits(currentFunds - costScrap);
            const log = [...(current.log || [])].slice(-23);
            log.push({
                text: `purchased [${catalogItem.name}] from Gear & Artifacts for ${formatGearValue(costScrap)}`,
                user: currentUser?.username || 'Party member',
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            });

            transaction.set(backpackDocRef, {
                items,
                currencyVT: remaining.VT,
                currencyBYT: remaining.BYT,
                currencyCR: remaining.CR,
                currencySC: remaining.SC,
                log
            }, { merge: true });
            return 'purchased';
        });

        if (result === 'insufficient-funds') return window.showToast('The party backpack does not have enough pooled currency.');
        if (result === 'over-capacity') return window.showToast('The party backpack does not have enough capacity.');
        window.showToast(`${catalogItem.name} added to the party backpack.`);
    } catch (error) {
        console.error('Backpack Gear purchase failed:', error);
        window.showToast('Could not purchase this item. Check connection and backpack permissions.');
    }
};

const bagLore = {
    satchel: {
        name: "Standard Backpack",
        desc: "Non-magical storage.",
        content: "A sturdy leather backpack. It can hold up to 30 pounds of gear comfortably."
    },
    haversack: {
        name: "Handy Haversack",
        desc: "Wondrous item, uncommon.",
        content: "This backpack has a central pouch and two side pouches, each of which is an extradimensional space. The backpack can hold up to 120 pounds, but always weighs 5 pounds.<br><br>Retrieving an item from the haversack requires an action. When you reach into it for a specific item, the item is always magically on top."
    },
    holding: {
        name: "Bag of Holding",
        desc: "Wondrous item, uncommon.",
        content: "This bag has an interior space considerably larger than its outside dimensions, roughly 2 feet in diameter at the mouth and 4 feet deep. The bag can hold up to 500 pounds, not exceeding a volume of 64 cubic feet. The bag weighs 15 pounds, regardless of its contents. Retrieving an item from the bag requires an action.<br><br>If the bag is overloaded, pierced, or torn, it ruptures and is destroyed, and its contents are scattered in a Fractured Plane. If the bag is turned inside out, its contents spill forth, unharmed, but the bag must be put right before it can be used again. Breathing creatures inside the bag can survive up to a number of minutes equal to 10 divided by the number of creatures (minimum 1 minute), after which time they begin to suffocate.<br><br>Placing a bag of holding inside an extradimensional space created by a handy haversack, portable hole, or similar item instantly destroys both items and opens a gate to the Astral Plane. The gate originates where the one item was placed inside the other. Any creature within 10 feet of the gate is sucked through it to a random location on a Fractured Plane. The gate then closes. The gate is one-way only and can't be reopened."
    }
};

window.showToast = (m) => { 
    const t = document.getElementById('toast'); 
    if(t){ 
        t.textContent = m; 
        t.style.opacity = 1; 
        setTimeout(() => t.style.opacity = 0, 3000); 
    } 
};

window.routeTo = (page) => {
    try {
        if (appId && appId !== "demo_campaign") {
            window.location.href = `${page}?id=${appId}`;
        } else {
            window.location.href = page;
        }
    } catch(e) {
        window.showToast("Redirects disabled in preview window.");
    }
};

function revealDashboard() {
    const loadingEl = document.getElementById('initial-loading');
    const dashboardEl = document.getElementById('dashboard-screen');
    if (loadingEl) loadingEl.classList.add('hidden');
    if (dashboardEl) dashboardEl.classList.remove('hidden-view');
}

window.updateRoleUI = () => {
    const isDM = activeRole === 'dm';
    document.getElementById('dm-designation-panel')?.classList.toggle('hidden', !isDM);
    document.getElementById('dm-upgrade-panel')?.classList.toggle('hidden', !isDM);
    window.renderBackpack();
};

// --- BACKPACK CURRENCY LOGIC ---
const unitsToSC = (vt, byt, cr, sc) => (parseInt(vt) || 0) * 1000 + (parseInt(byt) || 0) * 100 + (parseInt(cr) || 0) * 10 + (parseInt(sc) || 0);
const scToUnits = (total) => ({ VT: Math.floor(total / 1000), BYT: Math.floor((total % 1000) / 100), CR: Math.floor((total % 100) / 10), SC: total % 10 });

window.renderBackpack = () => {
    if (!currentUser) return;
    
    const bType = backpackData.bagType || 'satchel';
    const bCont = document.getElementById('backpack-main-container');
    const visuals = document.getElementById('bag-visuals');
    
    if (bCont && visuals) {
        bCont.classList.remove('bag-theme-satchel', 'bag-theme-haversack', 'bag-theme-holding');
        bCont.classList.add(`bag-theme-${bType}`);
        
        visuals.querySelector('.bag-decor')?.classList.toggle('hidden', bType === 'holding');
        visuals.querySelectorAll('.bag-pocket').forEach(el => el.classList.toggle('hidden', bType !== 'haversack'));
        visuals.querySelector('.bag-portal')?.classList.toggle('hidden', bType !== 'holding');
        
        const titleEl = document.getElementById('bag-title');
        const iconEl = document.getElementById('bag-icon');
        if (titleEl && iconEl) {
            if (bType === 'haversack') { titleEl.innerText = "Handy Haversack"; iconEl.innerHTML = '<i class="fa-solid fa-sack-xmark"></i>'; }
            else if (bType === 'holding') { titleEl.innerText = "Bag of Holding"; iconEl.innerHTML = '<i class="fa-solid fa-meteor"></i>'; }
            else { titleEl.innerText = "The Cache"; iconEl.innerHTML = '<i class="fa-solid fa-briefcase"></i>'; }
        }
    }

    const infoName = document.getElementById('info-bag-name');
    const infoDesc = document.getElementById('info-bag-desc');
    const loreTitle = document.getElementById('lore-modal-title');
    const loreContent = document.getElementById('lore-modal-content');
    if (infoName && bagLore[bType]) {
        infoName.innerText = bagLore[bType].name;
        infoDesc.innerText = bagLore[bType].desc;
        if (loreTitle) loreTitle.innerText = bagLore[bType].name;
        if (loreContent) loreContent.innerHTML = bagLore[bType].content;
    }

    if (activeRole === 'dm') {
        const selector = document.getElementById('bag-type-selector');
        if (selector) selector.value = bType;
    }

    const canEdit = activeRole === 'dm' || isKeeper();
    const labelEl = document.getElementById('designated-user-label');
    if (labelEl) labelEl.textContent = backpackData.designatedOwner ? `Manager: ${backpackData.designatedOwner.toUpperCase()}` : "UNASSIGNED";
    renderKeeperPlate();
    
    document.getElementById('add-item-panel')?.classList.toggle('hidden', !canEdit);
    document.getElementById('election-info-panel')?.classList.toggle('hidden', !backpackData.electionActive);
    document.getElementById('btn-distribute-funds')?.classList.toggle('hidden', !canEdit);

    ['VT', 'BYT', 'CR', 'SC'].forEach(cur => {
        const el = document.getElementById(`cur-${cur}`);
        if (el) { el.value = backpackData[`currency${cur}`] || 0; el.disabled = !canEdit; }
    });

    const grid = document.getElementById('item-grid'); 
    if (grid) {
        grid.innerHTML = '';
        let usedAmount = 0, totalWorth = 0;
        (backpackData.items || []).forEach((item, i) => {
            const quantity = Math.max(1, parseInt(item.quantity) || 1);
            const itemWeight = parseFloat(item.slots ?? item.weight) || 0;
            usedAmount += itemWeight * quantity;
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'bp-item';
            card.title = 'Open item card';
            card.onclick = () => window.openItemView(i);
            const art = document.createElement('span');
            art.className = 'bp-item-art';
            if (item.artUrl) {
                const image = document.createElement('img');
                image.src = item.artUrl; image.alt = ''; image.loading = 'lazy';
                image.onerror = () => { art.innerHTML = '<i class="fa-solid fa-box-open"></i>'; };
                art.appendChild(image);
            } else art.innerHTML = '<i class="fa-solid fa-box-open"></i>';
            const body = document.createElement('span');
            body.className = 'bp-item-body';
            const name = document.createElement('span'); name.className = 'bp-item-name'; name.textContent = item.name || 'Unnamed Item';
            const meta = document.createElement('span'); meta.className = 'bp-item-meta'; meta.textContent = [item.type || 'Custom item', item.rarity].filter(Boolean).join(' · ');
            const foot = document.createElement('span'); foot.className = 'bp-item-foot';
            foot.textContent = `${itemWeight * quantity} lb · ${formatGearValue(item.sellValueScrap !== undefined ? item.sellValueScrap : item.baseValueScrap)}`;
            body.append(name, meta, foot);
            card.append(art, body);
            if (quantity > 1) { const q = document.createElement('span'); q.className = 'bp-item-qty'; q.textContent = `×${quantity}`; card.appendChild(q); }
            grid.appendChild(card);
            totalWorth += (parseInt(item.sellValueScrap !== undefined ? item.sellValueScrap : item.baseValueScrap) || 0) * quantity;
        });
        const countEl = el$('item-count');
        if (countEl) countEl.textContent = (backpackData.items || []).length ? `${(backpackData.items || []).length} stack${(backpackData.items || []).length === 1 ? '' : 's'}` : '';
        const worthEl = el$('treasury-total');
        if (worthEl) worthEl.textContent = `Coins worth ${formatGearValue(unitsToSC(backpackData.currencyVT, backpackData.currencyBYT, backpackData.currencyCR, backpackData.currencySC))}`;

        const fillEl = document.getElementById('capacity-fill');
        if (fillEl) {
            const pct = Math.min(100, (usedAmount / (backpackData.capacity || 30)) * 100);
            fillEl.style.width = `${pct}%`;
            fillEl.classList.toggle('is-full', pct >= 90);
        }
        
        const textEl = document.getElementById('capacity-text');
        if (textEl) textEl.textContent = `${Math.round(usedAmount * 10) / 10} / ${backpackData.capacity || 30} lbs`;
        
        document.getElementById('empty-state')?.classList.toggle('hidden', (backpackData.items || []).length > 0);
    }
    
    const logCont = document.getElementById('log-container');
    if (logCont) {
        logCont.innerHTML = (backpackData.log || []).slice().reverse().map(l => `<div class="log-entry"><span class="log-time">${escHtml(l.time)}</span> <span class="log-user">${escHtml(String(l.user || '').toUpperCase())}</span> <span class="log-action text-gray-400 font-serif italic ml-1">${l.text}</span></div>`).join('');
    }
};

window.updateBackpackItemNotes = async (index, notes) => {
    const items = [...(backpackData.items || [])];
    if (!items[index]) return;
    items[index] = { ...items[index], notes };
    await updateDoc(backpackDocRef, { items });
    await addLog(`updated notes for [${items[index].name}]`);
};

const addLog = async (text) => {
    const currentLogs = [...(backpackData.log || [])].slice(-24);
    currentLogs.push({ text, user: currentUser.username, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
    await updateDoc(backpackDocRef, { log: currentLogs });
};

window.attemptSteal = async (idx) => {
    if (!currentUser) return;
    const item = backpackData.items[idx];
    
    let roll = Math.floor(Math.random() * 20) + 1;
    let success = roll >= 15 || activeRole === 'dm';

    if (success) {
        const items = [...backpackData.items];
        items.splice(idx, 1);
        await updateDoc(backpackDocRef, { items });
        await addLog(`A shadow passed over the cache... something is missing.`);
        window.showToast("Sleight of Hand Success! Item removed.");
    } else {
        await addLog(`was caught attempting to steal [${item.name}] from the cache!`);
        window.showToast(`Caught! (Rolled ${roll} vs DC 15)`);
    }
};

window.openDistributionModal = () => {
    const list = document.getElementById('dist-char-list'); 
    if (!list) return;
    list.innerHTML = ''; 
    selectedDistributionChars.clear();
    
    allCharacters.filter(c => c.type === 'PC' && !c.isDeleted).forEach(pc => {
        const btn = document.createElement('div'); 
        btn.className = "char-select-btn"; 
        btn.id = `dist-pc-${pc.id}`; 
        btn.textContent = pc.name; 
        btn.onclick = () => window.toggleDistChar(pc.id); 
        list.appendChild(btn);
    });
    document.getElementById('distribute-modal')?.classList.remove('hidden');
};

window.toggleDistChar = (id) => { 
    const el = document.getElementById(`dist-pc-${id}`); 
    if (selectedDistributionChars.has(id)) { 
        selectedDistributionChars.delete(id); el.classList.remove('selected'); 
    } else { 
        selectedDistributionChars.add(id); el.classList.add('selected'); 
    } 
    window.calcDistribution(); 
};

window.calcDistribution = () => {
    const count = selectedDistributionChars.size; 
    const summary = document.getElementById('dist-share-preview');
    if (!summary) return;
    const shareSC = count > 0 ? Math.floor(unitsToSC(document.getElementById('dist-VT').value, document.getElementById('dist-BYT').value, document.getElementById('dist-CR').value, document.getElementById('dist-SC').value) / count) : 0;
    const units = scToUnits(shareSC); 
    summary.innerHTML = `${units.VT} VT, ${units.BYT} BYT, ${units.CR} CR, ${units.SC} SC <span class="block text-[8px] text-gray-400 mt-1 uppercase tracking-widest font-heading font-normal">Per selected member</span>`;
};

window.confirmDistribution = async () => {
    const count = selectedDistributionChars.size; 
    if (count <= 0) return window.showToast("Select recipients");
    const inputSC = unitsToSC(document.getElementById('dist-VT').value, document.getElementById('dist-BYT').value, document.getElementById('dist-CR').value, document.getElementById('dist-SC').value);
    const backpackSC = unitsToSC(backpackData.currencyVT, backpackData.currencyBYT, backpackData.currencyCR, backpackData.currencySC);
    if (inputSC > backpackSC) return window.showToast("Insufficient Cache funds");
    const shareSC = Math.floor(inputSC / count); 
    const shareUnits = scToUnits(shareSC);
    
    for (let charId of selectedDistributionChars) {
        const char = allCharacters.find(c => c.id === charId); 
        const updates = {};
        ['VT', 'BYT', 'CR', 'SC'].forEach(c => updates[`currency${c}`] = (parseInt(char[`currency${c}`]) || 0) + (shareUnits[c] || 0));
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', charId), updates);
    }
    
    const deductUnits = scToUnits(shareSC * count);
    const backpackUpdates = {}; 
    ['VT', 'BYT', 'CR', 'SC'].forEach(c => backpackUpdates[`currency${c}`] = Math.max(0, (backpackData[`currency${c}`] || 0) - deductUnits[c]));
    await updateDoc(backpackDocRef, backpackUpdates);
    await addLog(`distributed funds to ${count} PC(s)`);
    document.getElementById('distribute-modal')?.classList.add('hidden');
};

window.updateCurrency = async (cur, val) => {
    const v = Math.max(0, parseInt(val) || 0);
    if (v !== backpackData[`currency${cur}`]) { 
        await updateDoc(backpackDocRef, { [`currency${cur}`]: v }); 
        await addLog(`adjusted cache ${cur}`); 
    }
};


// ---------------- Keeper plate ----------------
function renderKeeperPlate() {
    const keeper = backpackData.designatedOwner;
    const nameEl = el$('keeper-name'), subEl = el$('keeper-sub'), avatar = el$('keeper-avatar'), btn = el$('btn-open-vote'), lbl = el$('vote-btn-label');
    if (nameEl) nameEl.textContent = keeper || (backpackData.electionActive ? 'Election in progress' : 'No keeper chosen');
    if (avatar) { avatar.textContent = ''; if (keeper) avatar.textContent = keeper.trim().charAt(0).toUpperCase(); else avatar.innerHTML = '<i class="fa-solid fa-user-shield"></i>'; avatar.classList.toggle('has-keeper', !!keeper); }
    if (subEl) {
        if (backpackData.electionActive) subEl.textContent = `${Object.keys(backpackData.votes || {}).length} of ${Math.max(1, playerRoster().length)} votes cast. Make yours count.`;
        else if (keeper) subEl.textContent = isKeeper() ? 'You carry the cache. Only you and the DM can stow, spend or divide.' : 'Carries the cache and tracks what goes in and out.';
        else subEl.textContent = 'The party votes on who carries and tracks the cache.';
    }
    if (lbl) lbl.textContent = backpackData.electionActive ? 'Cast Your Vote' : (keeper ? 'Call a New Vote' : 'Hold a Vote');
    btn?.classList.toggle('is-live', !!backpackData.electionActive);
    // once a keeper exists only the DM may call a fresh vote
    btn?.classList.toggle('hidden', !backpackData.electionActive && !!keeper && activeRole !== 'dm');
    const list = el$('target-owner-datalist');
    if (list) list.innerHTML = playerRoster().map(r => `<option value="${escHtml(r.name)}">`).join('');
}

// ---------------- Item card ----------------
window.closeItemView = () => el$('bp-view-modal')?.classList.add('hidden');
window.openItemView = (idx) => {
    const item = (backpackData.items || [])[idx];
    if (!item) return;
    const canEdit = activeRole === 'dm' || isKeeper();
    const qty = Math.max(1, parseInt(item.quantity) || 1);
    const w = parseFloat(item.slots ?? item.weight) || 0;
    const unit = parseInt(item.sellValueScrap !== undefined ? item.sellValueScrap : item.baseValueScrap) || 0;
    el$('bpv-kicker').textContent = item.type || 'Party item';
    el$('bpv-title').textContent = item.name || 'Unnamed Item';
    el$('bpv-meta').textContent = [item.rarity || 'Common', `×${qty}`].join(' · ');
    const art = el$('bpv-art'); art.replaceChildren();
    if (item.artUrl) { const im = document.createElement('img'); im.src = item.artUrl; im.alt = ''; im.onerror = () => { art.innerHTML = '<i class="fa-solid fa-box-open"></i>'; }; art.appendChild(im); } else art.innerHTML = '<i class="fa-solid fa-box-open"></i>';
    el$('bpv-stats').innerHTML = [['Weight', `${w} lb${qty > 1 ? ' each' : ''}`], ['Total weight', `${Math.round(w * qty * 10) / 10} lb`], ['Sale value', unit ? formatGearValue(unit) + (qty > 1 ? ' each' : '') : '']].filter(([, v]) => v).map(([k, v]) => `<div><dt>${escHtml(k)}</dt><dd>${escHtml(v)}</dd></div>`).join('');
    el$('bpv-body').textContent = item.description || 'No description recorded.';
    const wrap = el$('bpv-notes-wrap'); const notesBox = el$('bpv-notes');
    wrap.classList.toggle('hidden', !canEdit && !item.notes);
    notesBox.replaceChildren();
    if (canEdit) {
        const ta = document.createElement('textarea'); ta.className = 'bpv-notes-input'; ta.rows = 3; ta.placeholder = 'Who has it, what it is for, anything the party should remember...'; ta.value = item.notes || '';
        ta.addEventListener('change', () => window.updateBackpackItemNotes(idx, ta.value));
        notesBox.appendChild(ta);
    } else notesBox.textContent = item.notes || '';
    const act = el$('bpv-actions'); act.replaceChildren();
    const add = (label, icon, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls || ''; b.innerHTML = `<i class="fa-solid ${icon} mr-1"></i>`; b.append(label); b.onclick = fn; act.appendChild(b); };
    add('Take to a character', 'fa-hand-holding-hand', '', () => { window.closeItemView(); window.openTakeModal(idx); });
    if (!canEdit) add('Sleight of hand', 'fa-mask', 'bpv-danger', () => { window.closeItemView(); window.attemptSteal(idx); });
    if (canEdit) add('Discard', 'fa-trash', 'bpv-danger', async () => { if (confirm(`Discard ${item.name || 'this item'} from the cache?`)) { await window.removeItem(idx); window.closeItemView(); } });
    el$('bp-view-modal').classList.remove('hidden');
};

// ---------------- Party election ----------------
const tally = () => {
    const counts = {};
    Object.values(backpackData.votes || {}).forEach(v => { const k = String(v).trim().toLowerCase(); counts[k] = (counts[k] || 0) + 1; });
    return counts;
};
const leaderOf = (counts) => {
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    if (!entries.length) return { key: null, tie: false, n: 0 };
    return { key: entries[0][0], n: entries[0][1], tie: entries.length > 1 && entries[1][1] === entries[0][1] };
};
const concludeElection = async (key) => {
    const roster = playerRoster();
    const keeperName = roster.find(r => r.name.toLowerCase() === key)?.name || key;
    await updateDoc(backpackDocRef, { electionActive: false, designatedOwner: keeperName });
    await addLog(`election concluded: ${keeperName} now keeps the cache`);
    window.showToast(`${keeperName} is the new Keeper!`);
};

window.handleVoteClick = () => {
    if (backpackData.electionActive) return window.openElectionModal();
    if (backpackData.designatedOwner && activeRole !== 'dm') return;
    window.startNewElection();
};
window.startNewElection = async () => {
    if (!currentUser) return;
    if (backpackData.designatedOwner && activeRole !== 'dm') return window.showToast('Only the DM can call a new vote while a keeper is chosen.');
    await updateDoc(backpackDocRef, { electionActive: true, votes: {}, designatedOwner: null });
    await addLog('called a vote for the keeper of the cache');
    window.openElectionModal();
};
window.openElectionModal = () => {
    if (!backpackData.electionActive) return;
    renderElection();
    el$('election-modal')?.classList.remove('hidden');
};
function renderElection() {
    const box = el$('vote-candidates'); if (!box) return;
    const roster = playerRoster();
    const counts = tally();
    const eligible = Math.max(1, roster.length);
    const cast = Object.keys(backpackData.votes || {}).length;
    const mine = String((backpackData.votes || {})[currentUser?.uid] || '').toLowerCase();
    const top = leaderOf(counts);
    el$('vote-status-display').textContent = `${cast} of ${eligible} vote${eligible === 1 ? '' : 's'} cast · ${Math.floor(eligible / 2) + 1} needed for a majority${top.tie && cast >= eligible ? ' · Tied, revote or ask the DM' : ''}`;
    if (!roster.length) { box.innerHTML = '<p class="bp-empty">No player characters yet. Create characters first so the party can vote.</p>'; }
    else box.innerHTML = roster.map(r => {
        const k = r.name.toLowerCase(), n = counts[k] || 0;
        return `<button type="button" class="bp-cand ${mine === k ? 'mine' : ''}" data-name="${escHtml(r.name)}">
            <span class="bp-cand-av">${escHtml(r.name.charAt(0).toUpperCase())}</span>
            <span class="bp-cand-main"><b>${escHtml(r.name)}</b><small>${escHtml(r.chars.join(', '))}</small>
              <span class="bp-cand-bar"><i style="width:${Math.min(100, (n / eligible) * 100)}%"></i></span></span>
            <span class="bp-cand-n">${n}<small>${mine === k ? 'your vote' : 'vote' + (n === 1 ? '' : 's')}</small></span></button>`;
    }).join('');
    box.querySelectorAll('.bp-cand').forEach(b => b.onclick = () => window.castVote(b.dataset.name));
    const dm = activeRole === 'dm';
    el$('vote-cancel-election')?.classList.toggle('hidden', !dm);
    el$('vote-close-now')?.classList.toggle('hidden', !dm);
}
window.castVote = async (nominee) => {
    if (!currentUser || !backpackData.electionActive) return;
    if (activeRole !== 'dm' && !playerRoster().some(r => sameName(r.name, currentUser.username))) return window.showToast('Only players with a character in this party can vote.');
    if (activeRole === 'dm' && !playerRoster().some(r => sameName(r.name, currentUser.username))) return window.showToast('The DM does not vote. Use "Close vote now" to settle it.');
    const votes = { ...(backpackData.votes || {}), [currentUser.uid]: nominee };
    backpackData.votes = votes;
    await updateDoc(backpackDocRef, { votes });
    const counts = tally(), top = leaderOf(counts), eligible = Math.max(1, playerRoster().length), cast = Object.keys(votes).length;
    if (top.key && (top.n >= Math.floor(eligible / 2) + 1 || (cast >= eligible && !top.tie))) {
        await concludeElection(top.key);
        el$('election-modal')?.classList.add('hidden');
    } else { renderElection(); window.showToast('Vote recorded.'); }
};
window.closeElectionNow = async () => {
    const top = leaderOf(tally());
    if (!top.key) return window.showToast('No votes yet.');
    if (top.tie) return window.showToast('The vote is tied. Assign a keeper manually or let players revote.');
    await concludeElection(top.key);
    el$('election-modal')?.classList.add('hidden');
};
window.cancelElection = async () => {
    await updateDoc(backpackDocRef, { electionActive: false, votes: {} });
    await addLog('the vote was called off');
    el$('election-modal')?.classList.add('hidden');
};

window.addItemToBackpack = async () => {
    const nameEl = document.getElementById('new-item-name');
    const name = nameEl?.value.trim(); 
    if (!name) return;
    const slots = Math.max(0, parseInt(document.getElementById('new-item-slots')?.value) || 0);
    const items = [...(backpackData.items || []), { name, slots, description: document.getElementById('new-item-desc')?.value.trim(), id: crypto.randomUUID() }];
    await updateDoc(backpackDocRef, { items }); 
    await addLog(`stowed [${name}] (${slots} lbs)`);
    if (nameEl) nameEl.value = ''; 
    const descEl = document.getElementById('new-item-desc');
    if (descEl) descEl.value = '';
};

window.removeItem = async (idx) => {
    const items = [...backpackData.items]; 
    const item = items[idx]; 
    items.splice(idx, 1);
    await updateDoc(backpackDocRef, { items }); 
    await addLog(`discarded [${item.name}]`);
};

window.assignBackpackOwner = async () => {
    const t = document.getElementById('target-owner-in')?.value.trim();
    if (t) { 
        await updateDoc(backpackDocRef, { designatedOwner: t, electionActive: false }); 
        await addLog(`DM assigned manager: ${t}`); 
    }
};

window.updateBagType = async (type) => {
    let cap = 30;
    if (type === 'haversack') cap = 120;
    if (type === 'holding') cap = 500;
    await updateDoc(backpackDocRef, { bagType: type, capacity: cap });
    await addLog(`DM transmuted cache into a ${bagLore[type].name}`);
};

window.openTakeModal = (idx) => {
    itemToTakeIndex = idx; 
    const item = backpackData.items[idx];
    const titleEl = document.getElementById('take-item-name');
    if (titleEl) titleEl.textContent = `Transfer: ${item.name}`;
    
    const pcSelect = document.getElementById('target-pc-select'); 
    if (!pcSelect) return;
    pcSelect.innerHTML = '';
    
    let validChars = allCharacters.filter(c => c.type === 'PC' && !c.isDeleted);
    if (activeRole !== 'dm') {
        validChars = validChars.filter(c => c.owner === currentUser.username);
    }
    
    validChars.forEach(c => pcSelect.innerHTML += `<option value="${c.id}">${c.name}</option>`);
    
    if (pcSelect.innerHTML === '') {
        window.showToast("No valid characters found");
        return;
    }
    document.getElementById('transfer-modal')?.classList.remove('hidden');
};

window.confirmTakeItem = async () => {
    const charId = document.getElementById('target-pc-select')?.value; 
    if (!charId || itemToTakeIndex === null) return;
    try {
        await runTransaction(db, async transaction => {
            const backpackSnapshot = await transaction.get(backpackDocRef);
            const characterRef = doc(db, 'artifacts', appId, 'public', 'data', 'characters', charId);
            const characterSnapshot = await transaction.get(characterRef);
            if (!backpackSnapshot.exists() || !characterSnapshot.exists()) throw new Error('Item or character could not be found.');

            const currentBackpack = backpackSnapshot.data();
            const items = [...(currentBackpack.items || [])];
            const storedItem = items[itemToTakeIndex];
            if (!storedItem) throw new Error('Item is no longer in the backpack.');

            const character = characterSnapshot.data();
            const inventoryItems = [...(character.inventoryItems || [])];
            const gearId = storedItem.gearArtifactId || '';
            const existingIndex = inventoryItems.findIndex(item => gearId
                ? item.gearArtifactId === gearId
                : item.name?.trim().toLowerCase() === storedItem.name?.trim().toLowerCase() && item.type === (storedItem.type || 'Custom Item'));
            const personalItem = {
                gearArtifactId: gearId,
                name: storedItem.name,
                type: storedItem.type || 'Custom Item',
                rarity: storedItem.rarity || 'Common',
                weight: parseFloat(storedItem.weight ?? storedItem.slots) || 0,
                baseValueScrap: parseInt(storedItem.baseValueScrap) || 0,
                sellValueScrap: parseInt(storedItem.sellValueScrap) || parseInt(storedItem.baseValueScrap) || 0,
                artUrl: storedItem.artUrl || '',
                description: storedItem.description || '',
                notes: storedItem.notes || '',
                quantity: 1
            };
            if (existingIndex >= 0) {
                inventoryItems[existingIndex] = { ...inventoryItems[existingIndex], quantity: (parseInt(inventoryItems[existingIndex].quantity) || 1) + 1 };
            } else {
                inventoryItems.push({ ...personalItem, id: `inventory_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` });
            }

            if ((parseInt(storedItem.quantity) || 1) > 1) {
                items[itemToTakeIndex] = { ...storedItem, quantity: (parseInt(storedItem.quantity) || 1) - 1 };
            } else {
                items.splice(itemToTakeIndex, 1);
            }
            const log = [...(currentBackpack.log || [])].slice(-23);
            log.push({ text: `transferred [${storedItem.name}] to ${character.name || 'PC'}'s inventory`, user: currentUser.username, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
            transaction.update(characterRef, { inventoryItems });
            transaction.update(backpackDocRef, { items, log });
        });
        itemToTakeIndex = null;
        document.getElementById('transfer-modal')?.classList.add('hidden');
        window.showToast('Item transferred to character inventory.');
    } catch (error) {
        console.error('Backpack item transfer failed:', error);
        window.showToast(error.message || 'Could not transfer this item.');
    }
};

// Locate onAuthStateChanged inside app.js / backpack.js
onAuthStateChanged(auth, async (u) => {
    try {
        // Safe check so it doesn't crash if image uploads aren't used on this page
        if (typeof setupImageUploads === 'function') {
            setupImageUploads();
        }

        const forceAdmin = urlParams.get('admin') === 'true' || localStorage.getItem('force_dm') === 'true';

        if (!u) {
            currentUser = { uid: "local_dm", username: "Dungeon Master", role: 'dm' };
        } else if (u.isAnonymous || forceAdmin) {
            currentUser = { 
                uid: u.uid, 
                username: u.displayName || "Dungeon Master", 
                role: 'dm' 
            };
        } else {
            try {
                const userDoc = await getDoc(doc(db, 'users', u.uid));
                currentUser = userDoc.exists() ? { uid: u.uid, ...userDoc.data() } : { uid: u.uid, username: u.displayName || 'DM', role: 'dm' };
            } catch (err) {
                currentUser = { uid: u.uid, username: u.displayName || 'DM', role: 'dm' };
            }
        }

        activeRole = await (async () => { try { if (currentUser.__admin || currentUser.uid === 'local_dm') return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })(); // DM is per-campaign: the realm's creator (or co-DM)

        const userDisplay = document.getElementById('user-display-name');
        if (userDisplay) userDisplay.innerText = currentUser.username;

        if (typeof window.updateRoleUI === 'function') {
            window.updateRoleUI();
        }

        revealDashboard();
        window.loadBackpackGearCatalog?.();

        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), (snap) => {
            allCharacters = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            if (currentUser) window.renderBackpack();
        }, (e) => console.warn('Could not load characters', e));

        // Connect real-time database listener
        onSnapshot(backpackDocRef, (d) => { 
            if (d.exists()) { 
                backpackData = d.data(); 
                window.renderBackpack(); 
                if (!el$('election-modal')?.classList.contains('hidden')) { if (backpackData.electionActive) renderElection(); else el$('election-modal').classList.add('hidden'); }
            } 
        });

    } catch (error) {
        console.error("Auth flow error:", error);
        revealDashboard();
    }
});