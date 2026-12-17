// companions.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, deleteDoc, onSnapshot, addDoc, getDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// --- FIREBASE INITIALIZATION ---
const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- GLOBAL VARIABLES & UTILITIES ---
const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');

const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId && isPreviewEnv) {
    appId = "demo_campaign";
}

window.showToast = (m) => { 
    const t = document.getElementById('toast'); 
    if (t) { 
        t.textContent = m; 
        t.style.opacity = 1; 
        setTimeout(() => t.style.opacity = 0, 4000); 
    } 
};

let characters = [], currentUser = null, activeCharId = null, activeRole = 'player';
let autoSaveTimer = null;
let pendingGachaBeast = null;
let pendingAdoptBeastId = null;
let activeGachaPcId = null;

// --- GACHA CREATURE TABLES ---
const COMMON_ANIMALS = [
    {n: 'Dust Fox', d: 'A clever fox-like scavenger adapted to ruined lands.'},
    {n: 'Burrow Hound', d: 'A loyal canine used for tracking, hunting, and exploring ruins.'},
    {n: 'Mossback Tortoise', d: 'A small tortoise with moss and fungi growing naturally on its shell.'},
    {n: 'Glowtail Lemur', d: 'A colorful jungle climber with a bioluminescent tail.'},
    {n: 'Thorn Hare', d: 'A fast rabbit-like creature with protective quills.'},
    {n: 'Sandrunner', d: 'A swift desert lizard often kept as a pet or messenger animal.'},
    {n: 'Echo Bat', d: 'A large bat trained for scouting dark tunnels and ruins.'},
    {n: 'Scrap Beetle', d: 'A metallic-shelled insect that feeds on rust and junk.'},
    {n: 'River Skipper', d: 'An amphibious lizard commonly found around rivers and marshes.'},
    {n: 'Brushtail Grazer', d: 'A goat-sized herbivore often raised by frontier communities.'}
];

const RARE_ANIMALS = [
    {n: 'Skywing Drake', d: 'A cat-sized drake capable of gliding long distances.'},
    {n: 'Pulse Hound', d: 'A canine that can sense Heart energy and hidden relics.'},
    {n: 'Shardwing', d: 'A bird whose crystal feathers refract light into brilliant colors.'},
    {n: 'Bloomcrawler', d: 'A fungal reptile that produces useful medicinal spores.'},
    {n: 'Emberclaw', d: 'A feline predator with naturally warm skin and ember-like eyes.'},
    {n: 'Ironback Raptor', d: 'A small pack-hunting reptile covered in armored scales.'},
    {n: 'Prism Moth', d: 'A giant moth with crystalline wings and natural luminescence.'},
    {n: 'Ghost Stag', d: 'A pale woodland deer known for disappearing into mist.'},
    {n: 'Dunescale', d: 'A large monitor-lizard adapted to desert storms.'},
    {n: 'Storm Crow', d: 'An unusually intelligent bird believed to predict weather changes.'}
];

const LEGENDARY_ANIMALS = [
    {n: 'Sunscale Dragon', d: 'An ancient winged reptile whose scales shimmer like molten gold.'},
    {n: 'The White Pulse Wolf', d: 'A singular Heart-touched wolf that tracks energy across continents.'},
    {n: 'Crownhorn', d: 'A colossal stag whose antlers resemble living crystal.'},
    {n: 'Leviathan Eel', d: 'A gigantic river serpent older than many nations.'},
    {n: 'Verdant Titan', d: 'An enormous wandering beast covered in entire forests.'},
    {n: 'Voidwing', d: 'A massive black bird whose feathers absorb light.'},
    {n: 'The First Hound', d: 'An immortal canine that knows every road in Aeonfall.'},
    {n: 'Heart Phoenix', d: 'A radiant avian creature born from concentrated Heart energy.'},
    {n: 'Deepmother', d: 'An immense fungal intelligence acting through an avatar.'},
    {n: 'Starfang', d: 'A predatory sky-beast that glides on upper-atmosphere currents.'}
];

const BOND_LEVELS = [
    { lvl: 1, title: 'Untamed', xpReq: 0 },
    { lvl: 2, title: 'Tolerant', xpReq: 10 },
    { lvl: 3, title: 'Trusting', xpReq: 30 },
    { lvl: 4, title: 'Loyal', xpReq: 60 },
    { lvl: 5, title: 'Soulbound', xpReq: 100 }
];

// --- REALTIME FIRESTORE LISTENER ---
function setupListeners() {
    if (!currentUser) return;
    onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), (snap) => { 
        characters = snap.docs.map(d => ({id: d.id, ...d.data()})); 
        renderDashboard(); 
        if (activeCharId) syncSheetData(); 
        
        if (!window.initialLoadDone) {
            window.initialLoadDone = true;
            checkOpenSheetUrl();
        }
    });
}

function checkOpenSheetUrl() {
    const requestedSheet = urlParams.get('openSheet');
    if (requestedSheet && characters.length > 0) {
        const found = characters.find(c => c.id === requestedSheet);
        if (found) {
            openSheet(found.id);
            const newUrl = window.location.pathname + `?id=${appId}`;
            window.history.replaceState({}, document.title, newUrl);
        }
    }
}

// --- AUTHENTICATION FLOW ---
onAuthStateChanged(auth, async (u) => {
    if (!u) {
        try { window.location.href = "index.html"; } catch(e) {
            document.getElementById('initial-loading').innerHTML = `<div class="flex flex-col items-center"><i class="fa-solid fa-triangle-exclamation text-6xl text-blood mb-6"></i><h2 class="font-heading text-2xl text-blood mb-4">Authentication Required</h2><button id="btn-goto-login" class="fantasy-btn px-6 py-2 rounded text-xs shadow-lg mt-2">Return to Login</button></div>`;
            document.getElementById('btn-goto-login')?.addEventListener('click', () => window.location.href = 'index.html');
        }
        return;
    }
    
    try {
        if (u.isAnonymous) {
            currentUser = { uid: u.uid, username: "Guest Traveler", role: 'player' };
        } else {
            const userDoc = await getDoc(doc(db, 'users', u.uid));
            if (userDoc.exists()) {
                currentUser = { uid: u.uid, ...userDoc.data() };
                if (!currentUser.username) {
                    currentUser.username = u.displayName || 'Traveler';
                }
            } else {
                currentUser = { uid: u.uid, username: u.displayName || 'Traveler', role: 'player' };
            }
        }

        activeRole = await (async () => { try { if (currentUser.__admin) return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })(); // DM is per-campaign: the realm's creator (or co-DM)

        if (appId !== "demo_campaign") {
            try {
                const campDoc = await getDoc(doc(db, 'campaigns', appId));
                if (campDoc.exists() && campDoc.data().name) {
                    const titleEl = document.getElementById('main-campaign-title');
                    if (titleEl) titleEl.innerText = campDoc.data().name;
                    document.title = `${campDoc.data().name} - Companions`;
                }
            } catch (err) {
                console.warn("Could not read campaign info:", err);
            }
        }

        const nameDisplay = document.getElementById('user-display-name');
        if (nameDisplay) nameDisplay.innerText = currentUser.username;
        
        document.getElementById('btn-dm-bestiary')?.classList.toggle('hidden', activeRole !== 'dm');
        document.getElementById('create-actions')?.classList.remove('hidden');
        document.getElementById('initial-loading')?.classList.add('hidden');
        
        const dashboard = document.getElementById('dashboard-screen');
        if (dashboard) dashboard.classList.remove('hidden', 'hidden-view');

        setupListeners();

    } catch (error) {
        console.error(error);
        const initLoading = document.getElementById('initial-loading');
        if (initLoading) initLoading.innerHTML = `<h2 class="font-heading text-2xl text-blood">Database Access Denied</h2>`;
    }
});

// --- DASHBOARD RENDERING ---
function renderDashboard() {
    const compC = document.getElementById('companions-view-container');
    if (!compC) return; 
    compC.innerHTML = '';
    
    const activeBeasts = characters.filter(c => !c.isDeleted && (c.type === 'BEAST' || (c.class || '').toLowerCase() === 'beast'));
    const isDM = activeRole === 'dm';
    
    let displayCompanions = [];
    
    if (isDM) {
        displayCompanions = activeBeasts.filter(b => characters.some(pc => pc.type === 'PC' && pc.companionId === b.id));
    } else {
        const myPCs = characters.filter(c => c.type === 'PC' && c.owner === currentUser.username);
        displayCompanions = activeBeasts.filter(b => myPCs.some(pc => pc.companionId === b.id));
    }
    
    if (displayCompanions.length > 0) {
        const title = isDM ? 'Active Companions in Party' : 'Your Companions';
        const s = document.createElement('div'); 
        s.className = "bg-black/60 p-6 rounded border border-gray-700 shadow-xl mb-8";
        s.innerHTML = `<h3 class="text-green-500 font-heading font-bold uppercase text-sm mb-4 border-b border-gray-700 pb-2">${title}</h3><div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"></div>`;
        const g = s.querySelector('.grid'); 
        displayCompanions.forEach(c => g.appendChild(createCard(c))); 
        compC.appendChild(s);
    } else {
        compC.innerHTML = `
            <div class="text-center py-16 border border-dashed border-gray-700 rounded bg-[rgba(0,0,0,0.4)] max-w-lg mx-auto">
                <div class="text-5xl mb-4 grayscale opacity-50">🐾</div>
                <h4 class="text-sm font-bold text-gray-400 uppercase tracking-[0.2em] mb-2 font-heading">No Companions Found</h4>
                <p class="text-xs text-gray-500 mb-6 font-serif italic">Use "Spawn Wild Beast" to discover an animal, or "Adopt from Bestiary".</p>
            </div>`;
    }
}

function createCard(c) {
    const ownerPC = characters.find(pc => pc.type === 'PC' && pc.companionId === c.id);
    const d = document.createElement('div'); 
    const isMine = currentUser && (c.owner === currentUser.username || (ownerPC && ownerPC.owner === currentUser.username));
    d.className = `bg-black/70 rounded card border-l-4 flex flex-col overflow-hidden border-green-600`;
    
    let badgeHtml = '';
    if (isMine) badgeHtml = `<span class="status-badge bg-green-900 border border-green-700 text-parchment" style="left: 8px; right: auto;">YOURS</span>`;

    let mediaSrc = `<div class="w-12 h-12 rounded bg-gray-900 border border-gray-700 flex justify-center items-center text-xl">🐾</div>`;
    if (c.imageSrc) {
        const srcLower = c.imageSrc.toLowerCase();
        const isVideo = srcLower.endsWith('.mp4') || srcLower.endsWith('.webm') || srcLower.includes('mp4');
        mediaSrc = isVideo 
            ? `<video src="${c.imageSrc}" class="w-12 h-12 rounded object-cover border border-gray-600" autoplay loop muted playsinline></video>`
            : `<img src="${c.imageSrc}" class="w-12 h-12 rounded object-cover border border-gray-600">`;
    }

    d.innerHTML = `
        <div class="p-4 md:p-5 relative flex-grow hover:bg-gray-800 transition-colors">
            ${badgeHtml}
            <div class="flex items-center gap-4 mt-2">
                <div class="shrink-0 relative overflow-hidden">${mediaSrc}</div>
                <div class="flex-grow min-w-0">
                    <h5 class="text-gold font-heading font-bold text-sm leading-tight truncate">${c.name}</h5>
                    <p class="text-[9px] text-green-500 uppercase tracking-widest mt-0.5 font-heading">Bonded to ${ownerPC ? ownerPC.name : 'Unknown'}</p>
                </div>
            </div>
        </div>
    `;

    d.addEventListener('click', () => openSheet(c.id));
    return d;
}

// --- SHEET CONTROLS ---
function openSheet(id) { 
    activeCharId = id; 
    document.getElementById('dashboard-screen')?.classList.add('hidden-view'); 
    document.getElementById('sheet-screen')?.classList.remove('hidden-view'); 
    syncSheetData(); 
    window.scrollTo(0,0); 
}

function closeSheet() { 
    activeCharId = null; 
    document.getElementById('sheet-screen')?.classList.add('hidden-view'); 
    document.getElementById('dashboard-screen')?.classList.remove('hidden-view'); 
    window.scrollTo(0,0);
}

function syncSheetData() {
    const char = characters.find(c => c.id === activeCharId); if (!char) return;
    const ownerPC = characters.find(pc => pc.type === 'PC' && pc.companionId === char.id);
    
    const isOwner = currentUser && char.owner === currentUser.username;
    const isDM = activeRole === 'dm';
    const canEdit = isOwner || isDM;

    document.getElementById('sheet-readonly-badge')?.classList.toggle('hidden', canEdit);
    document.getElementById('sync-btn')?.classList.toggle('hidden', !canEdit);
    document.getElementById('btn-manage-companion')?.classList.toggle('hidden', !canEdit);
    document.getElementById('btn-add-attack')?.classList.toggle('hidden', !canEdit);
    document.getElementById('btn-build-bond')?.classList.toggle('hidden', !canEdit);

    document.querySelectorAll('#companion-sheet input, #companion-sheet textarea').forEach(el => {
        if (el.dataset.key === 'owner') {
            el.value = ownerPC ? ownerPC.name : 'Unclaimed';
            return;
        }
        
        el.readOnly = !canEdit;
        if (el.type === 'checkbox') el.disabled = !canEdit;

        if (el.type === 'checkbox') el.checked = !!char[el.dataset.key];
        else el.value = char[el.dataset.key] !== undefined ? char[el.dataset.key] : '';
    });

    ['str', 'dex', 'con', 'int', 'wis', 'cha'].forEach(s => {
        const val = parseInt(char[s]) || 10;
        const mod = Math.floor((val - 10) / 2);
        const modEl = document.getElementById(`mod-${s}`);
        const saveEl = document.getElementById(`save-mod-${s}`);
        if (modEl) modEl.innerText = (mod >= 0 ? '+' : '') + mod;
        if (saveEl) saveEl.value = (mod >= 0 ? '+' : '') + mod;
    });
    
    [
        {n:'acrobatics', s:'dex'},{n:'animal_handling', s:'wis'},{n:'arcana', s:'int'},{n:'athletics', s:'str'},
        {n:'deception', s:'cha'},{n:'history', s:'int'},{n:'insight', s:'wis'},{n:'intimidation', s:'cha'},
        {n:'investigation', s:'int'},{n:'medicine', s:'wis'},{n:'nature', s:'int'},{n:'perception', s:'wis'},
        {n:'performance', s:'cha'},{n:'persuasion', s:'cha'},{n:'sleight_of_hand', s:'dex'},{n:'stealth', s:'dex'},
        {n:'survival', s:'wis'}
    ].forEach(sk => {
        const val = parseInt(char[sk.s]) || 10;
        const mod = Math.floor((val - 10) / 2);
        const skEl = document.getElementById(`skill-mod-${sk.n}`);
        if (skEl) skEl.value = (mod >= 0 ? '+' : '') + mod;
    });

    const pDisplay = document.getElementById('portrait-media-display');
    const pPlaceholder = document.getElementById('portrait-placeholder');
    if (pDisplay) {
        if (char.imageSrc) { 
            const srcLower = char.imageSrc.toLowerCase(); 
            const isVideo = srcLower.endsWith('.mp4') || srcLower.endsWith('.webm') || srcLower.includes('mp4');
            if (isVideo) {
                pDisplay.innerHTML = `<video src="${char.imageSrc}" class="w-full h-full object-cover" autoplay loop muted playsinline></video>`;
            } else {
                pDisplay.innerHTML = `<img src="${char.imageSrc}" class="w-full h-full object-cover" onerror="this.parentElement.innerHTML='<div class=\\'w-full h-full flex items-center justify-center text-[10px] text-blood font-bold px-1\\'>Broken Media</div>'">`;
            }
            if (pPlaceholder) pPlaceholder.classList.add('hidden'); 
        } else { 
            pDisplay.innerHTML = ''; 
            if (pPlaceholder) pPlaceholder.classList.remove('hidden'); 
        }
    }

    const ac = document.getElementById('attacks-list'); 
    if (ac) {
        ac.innerHTML = ''; 
        (char.attacks || []).forEach(a => { 
            const d = document.createElement('div'); d.className = "flex gap-2 mb-1"; 
            d.innerHTML = `<input type="text" class="atk-name w-1/2 bg-[rgba(255,255,255,0.4)] border border-[rgba(44,30,22,0.3)] rounded px-1 text-[10px]" value="${a.name}" ${!canEdit ? 'readonly' : ''}>
                           <input type="text" class="atk-bonus w-1/4 bg-[rgba(255,255,255,0.4)] border border-[rgba(44,30,22,0.3)] rounded px-1 text-[10px] text-center" value="${a.bonus}" ${!canEdit ? 'readonly' : ''}>
                           <input type="text" class="atk-dmg w-1/4 bg-[rgba(255,255,255,0.4)] border border-[rgba(44,30,22,0.3)] rounded px-1 text-[10px] text-center" value="${a.dmg}" ${!canEdit ? 'readonly' : ''}>
                           ${canEdit ? `<button class="btn-remove-atk text-blood font-black">✕</button>` : ''}`; 
            
            d.querySelector('.btn-remove-atk')?.addEventListener('click', () => {
                d.remove();
                saveCurrentCharacter();
            });
            ac.appendChild(d); 
        });
    }
}

function saveCurrentCharacter() {
    if (!activeCharId) return;
    const char = characters.find(c => c.id === activeCharId); if (!char) return;
    const canEdit = activeRole === 'dm' || (currentUser && char.owner === currentUser.username);
    if (!canEdit) return;

    const data = {};
    document.querySelectorAll('#companion-sheet [data-key]').forEach(el => {
        if (el.dataset.key === 'owner') return;
        data[el.dataset.key] = el.type === 'checkbox' ? el.checked : el.value;
    });
    
    data.attacks = Array.from(document.querySelectorAll('#attacks-list > div')).map(r => ({ 
        name: r.querySelector('.atk-name')?.value || "", 
        bonus: r.querySelector('.atk-bonus')?.value || "", 
        dmg: r.querySelector('.atk-dmg')?.value || "" 
    }));

    updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), data);
}

function addAttackItem() { 
    const c = document.getElementById('attacks-list'); 
    if (!c) return;
    const d = document.createElement('div'); d.className = "flex gap-2 mb-1"; 
    d.innerHTML = `<input type="text" class="atk-name w-1/2 bg-[rgba(255,255,255,0.4)] border border-[rgba(44,30,22,0.3)] rounded px-1 text-[10px]" placeholder="Bite">
                   <input type="text" class="atk-bonus w-1/4 bg-[rgba(255,255,255,0.4)] border border-[rgba(44,30,22,0.3)] rounded px-1 text-[10px] text-center" placeholder="+4">
                   <input type="text" class="atk-dmg w-1/4 bg-[rgba(255,255,255,0.4)] border border-[rgba(44,30,22,0.3)] rounded px-1 text-[10px] text-center" placeholder="1d6+2">
                   <button class="btn-remove-atk text-blood font-black">✕</button>`; 

    d.querySelector('.btn-remove-atk')?.addEventListener('click', () => {
        d.remove();
        saveCurrentCharacter();
    });
    c.appendChild(d); 
}

// --- GACHA & ADOPT MODALS ---
function triggerGachaProcess() {
    const myPCs = characters.filter(c => c.type === 'PC' && (c.owner === currentUser.username || activeRole === 'dm'));
    if (myPCs.length === 0) {
        showToast("You need a Player Character to use a Lure.");
        return;
    }
    
    const listEl = document.getElementById('pc-select-list');
    if (listEl) {
        listEl.innerHTML = '';
        myPCs.forEach(pc => {
            const item = document.createElement('div');
            item.className = "bg-black/60 p-4 border border-green-700 rounded hover:bg-green-900/40 cursor-pointer transition-colors flex justify-between items-center group";
            item.innerHTML = `
                <div>
                    <div class="text-white font-bold font-heading uppercase tracking-widest">${pc.name}</div>
                    <div class="text-[10px] text-gray-400 font-serif italic">Check ${pc.name}'s Bag</div>
                </div>
                <button class="bg-transparent border border-green-500 text-green-400 px-4 py-1 rounded text-[10px] font-black uppercase tracking-widest group-hover:bg-green-500 group-hover:text-black transition-colors">Select</button>
            `;
            item.addEventListener('click', () => {
                document.getElementById('pc-select-modal').classList.add('hidden');
                activeGachaPcId = pc.id;
                openGachaModal();
            });
            listEl.appendChild(item);
        });
    }
    document.getElementById('pc-select-modal').classList.remove('hidden');
}

function openGachaModal() {
    document.getElementById('gacha-modal')?.classList.remove('hidden');
    document.getElementById('gacha-cages')?.classList.remove('hidden');
    document.getElementById('gacha-result')?.classList.add('hidden');
    
    // Reset lures to default un-rolled state
    document.querySelectorAll('.cage-btn').forEach(c => {
        c.classList.remove('shaking', 'gacha-glow-common', 'gacha-glow-rare', 'gacha-glow-legendary', 'opacity-50', 'pointer-events-none', 'scale-95');
    });
}

async function rollGacha(cageEl) {
    const pc = characters.find(c => c.id === activeGachaPcId);
    if (!pc) return;

    const lureType = cageEl.getAttribute('data-lure'); // e.g., "Common Lure"
    const invStr = pc.inventory || "";
    const equipStr = pc.equipment || "";
    
    // Map the Gacha tiers to the specific Aeonfall lore items
    const lureCatalogs = {
        "Common Lure": ['Dustfruit Bait', 'Trail-Scent Rag', 'Mosscake', 'Glowfruit Cluster', 'Sweetroot Bundle', 'Warmstone Bait', 'Resonance Chime', 'Rustcake', 'Marshworm Bait', 'Frontier Feedcake'],
        "Rare Lure": ['Cliffwing Ration', 'Heartstone Shavings', 'Prismseed', 'Sporefruit', 'Warmblood Strip', 'Bone-Rattle Bait', 'Moon Resin', 'Mistroot Bouquet', 'Stormgrub Cache', 'Silverleaf Bundle'],
        "Legendary Lure": ['Sunheart Shard', 'Pure Heart Fragment', 'Crownseed', 'Deepwater Core', 'Worldroot Heart', 'Lightless Feather', 'The First Collar', 'Rekindled Ember', 'Motherspore', 'Fallen Star Shard']
    };

    const validLures = lureCatalogs[lureType] || [lureType];
    let foundLure = null;
    let foundIn = null;

    // Scan inventory and equipment for any matching lure
    for (const lure of validLures) {
        const regex = new RegExp(lure, "i");
        if (regex.test(invStr)) {
            foundLure = lure;
            foundIn = 'inventory';
            break;
        } else if (regex.test(equipStr)) {
            foundLure = lure;
            foundIn = 'equipment';
            break;
        }
    }

    if (!foundLure && activeRole !== 'dm') {
        window.showToast(`You do not have a valid ${lureType} item in your bags!`);
        return;
    }

    // Consume the specific item found
    if (activeRole !== 'dm') {
        let updates = {};
        const regex = new RegExp(foundLure, "i");
        if (foundIn === 'equipment') {
            updates.equipment = equipStr.replace(regex, "").replace(/\n\s*\n/g, '\n').trim();
        } else {
            updates.inventory = invStr.replace(regex, "").replace(/\n\s*\n/g, '\n').trim();
        }
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeGachaPcId), updates);
        window.showToast(`Placed 1x ${foundLure}`);
    }

    document.querySelectorAll('.cage-btn').forEach(c => {
        c.classList.add('opacity-50', 'pointer-events-none');
    });
    
    cageEl.classList.remove('opacity-50');
    cageEl.classList.add('shaking', 'scale-105', 'z-20');

    setTimeout(() => {
        cageEl.classList.remove('shaking', 'scale-105');
        const roll = Math.floor(Math.random() * 100) + 1;
        let tier, list, colorClass, borderClass, gradientClass;
        
        let isCommon = false, isRare = false, isLegend = false;
        
        if (lureType === "Legendary Lure") {
            isLegend = true; 
        } else if (lureType === "Rare Lure") {
            isLegend = (roll <= 20); 
            isRare = !isLegend;
        } else {
            if (roll <= 70) isCommon = true;
            else if (roll <= 95) isRare = true;
            else isLegend = true;
        }
        
        if (isCommon) { 
            tier = 'Common'; list = COMMON_ANIMALS; 
            colorClass = 'text-gray-300'; borderClass = 'border-gray-400'; gradientClass = 'from-gray-400 to-transparent';
            cageEl.classList.add('gacha-glow-common'); 
        } else if (isRare) { 
            tier = 'Rare'; list = RARE_ANIMALS; 
            colorClass = 'text-blue-400'; borderClass = 'border-blue-500'; gradientClass = 'from-blue-500 to-transparent';
            cageEl.classList.add('gacha-glow-rare'); 
        } else { 
            tier = 'Legendary'; list = LEGENDARY_ANIMALS; 
            colorClass = 'text-gold'; borderClass = 'border-gold'; gradientClass = 'from-yellow-500 to-transparent';
            cageEl.classList.add('gacha-glow-legendary'); 
        }
        
        const beast = list[Math.floor(Math.random() * list.length)];
        pendingGachaBeast = { ...beast, tier };
        pendingAdoptBeastId = null;

        const resultContainer = document.getElementById('gacha-result');
        if (resultContainer) resultContainer.className = `hidden text-center bg-black/90 p-8 md:p-12 rounded-xl border-4 mb-6 relative transition-all duration-500 shadow-[0_0_40px_rgba(0,0,0,0.8)] z-10 animate-in fade-in zoom-in slide-in-from-bottom-4 ${borderClass}`;
        
        const tierGlow = document.getElementById('gacha-tier-glow');
        if (tierGlow) tierGlow.className = `absolute inset-0 opacity-20 bg-gradient-to-b pointer-events-none ${gradientClass}`;
        
        const tierEl = document.getElementById('gacha-tier');
        if (tierEl) { tierEl.innerText = tier; tierEl.className = `text-xs font-black uppercase tracking-[0.4em] mb-2 font-heading drop-shadow-md ${colorClass}`; }
        
        const nameEl = document.getElementById('gacha-name');
        if (nameEl) nameEl.innerText = beast.n;

        const descEl = document.getElementById('gacha-desc');
        if (descEl) descEl.innerText = beast.d;
        
        document.getElementById('gacha-cages')?.classList.add('hidden');
        document.getElementById('gacha-result')?.classList.remove('hidden');
    }, 1200); 
}

function claimGachaBeast() {
    if (!activeGachaPcId) {
        showToast("No PC selected for bonding.");
        return;
    }
    document.getElementById('gacha-modal')?.classList.add('hidden');
    finalizeClaim(activeGachaPcId);
}

function openAdoptModal() {
    const listContainer = document.getElementById('adopt-list-container');
    const availableBeasts = characters.filter(c => !c.isDeleted && c.type === 'BEAST' && (!c.owner || c.owner === 'DM' || c.owner === ''));

    if (!listContainer) return;

    if (availableBeasts.length === 0) {
        listContainer.innerHTML = `
            <div class="text-center py-12 text-gray-500 text-xs uppercase font-bold tracking-widest font-heading">
                No wild beasts available in the compendium.
            </div>`;
    } else {
        listContainer.innerHTML = '';
        availableBeasts.forEach(b => {
            let mediaSrc = `<div class="w-12 h-12 rounded bg-gray-900 border border-gray-700 flex justify-center items-center text-xl">🐾</div>`;
            if (b.imageSrc) {
                const srcLower = b.imageSrc.toLowerCase();
                mediaSrc = (srcLower.endsWith('.mp4') || srcLower.endsWith('.webm') || srcLower.includes('mp4'))
                    ? `<video src="${b.imageSrc}" class="w-12 h-12 rounded object-cover border border-gray-600" autoplay loop muted playsinline></video>`
                    : `<img src="${b.imageSrc}" class="w-12 h-12 rounded object-cover border border-gray-600">`;
            }

            const item = document.createElement('div');
            item.className = "bg-black/60 p-4 border border-blue-800 rounded hover:border-blue-400 transition-colors cursor-pointer flex justify-between items-center group";
            item.innerHTML = `
                <div class="flex items-center gap-4">
                    <div class="shrink-0 relative overflow-hidden">${mediaSrc}</div>
                    <div>
                        <div class="text-blue-100 font-bold uppercase tracking-widest text-sm font-heading">${b.name || 'Unnamed Beast'}</div>
                        <div class="text-[10px] text-gray-400">HP: ${b.hpMax || '?'} | AC: ${b.ac || '?'}</div>
                    </div>
                </div>
                <button class="bg-transparent border border-blue-500 text-blue-400 px-4 py-1 rounded text-[10px] font-black uppercase tracking-widest group-hover:bg-blue-500 group-hover:text-black transition-colors">Adopt</button>
            `;
            item.addEventListener('click', () => selectAdoptBeast(b.id));
            listContainer.appendChild(item);
        });
    }
    document.getElementById('adopt-modal')?.classList.remove('hidden');
}

function selectAdoptBeast(beastId) {
    document.getElementById('adopt-modal')?.classList.add('hidden');
    pendingAdoptBeastId = beastId;
    pendingGachaBeast = null;

    const myPCs = characters.filter(c => c.type === 'PC' && (c.owner === currentUser.username || activeRole === 'dm'));
    if (myPCs.length === 0) {
        showToast("You need a Player Character to adopt a companion.");
        return;
    }

    const listEl = document.getElementById('pc-select-list');
    if (listEl) {
        listEl.innerHTML = '';
        myPCs.forEach(pc => {
            const item = document.createElement('div');
            item.className = "bg-black/60 p-4 border border-green-700 rounded hover:bg-green-900/40 cursor-pointer transition-colors flex justify-between items-center group";
            item.innerHTML = `
                <div>
                    <div class="text-white font-bold font-heading uppercase tracking-widest">${pc.name}</div>
                    <div class="text-[10px] text-gray-400 font-serif italic">${pc.class || 'Unknown Class'} Lvl ${pc.level || 1}</div>
                </div>
                <button class="bg-transparent border border-green-500 text-green-400 px-4 py-1 rounded text-[10px] font-black uppercase tracking-widest group-hover:bg-green-500 group-hover:text-black transition-colors">Select</button>
            `;
            item.addEventListener('click', () => finalizeClaim(pc.id));
            listEl.appendChild(item);
        });
    }
    
    document.getElementById('pc-select-modal')?.classList.remove('hidden');
}

async function finalizeClaim(pcId) {
    document.getElementById('pc-select-modal')?.classList.add('hidden');

    try {
        if (pendingGachaBeast) {
            const b = pendingGachaBeast;
            const newBeastRef = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), {
                type: 'BEAST',
                name: b.n,
                class: "Beast",
                ownerId: currentUser.uid,
                owner: currentUser.username,
                isDeleted: false, status: 'alive',
                hpMax: b.tier === 'Legendary' ? 40 : (b.tier === 'Rare' ? 25 : 10),
                hpCurrent: b.tier === 'Legendary' ? 40 : (b.tier === 'Rare' ? 25 : 10),
                ac: b.tier === 'Legendary' ? 16 : (b.tier === 'Rare' ? 14 : 11),
                traits: b.d,
                bondLevel: 1, bondXp: 0,
                str: 10, dex: 14, con: 12, int: 4, wis: 12, cha: 8
            });
            
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', pcId), { companionId: newBeastRef.id });
            
            pendingGachaBeast = null;
            showToast("Beast Claimed & Bonded!");
            openSheet(newBeastRef.id);
        } 
        else if (pendingAdoptBeastId) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', pendingAdoptBeastId), {
                ownerId: currentUser.uid,
                owner: currentUser.username,
                bondLevel: 1, bondXp: 0
            });
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', pcId), { companionId: pendingAdoptBeastId });

            const adoptingId = pendingAdoptBeastId;
            pendingAdoptBeastId = null;
            showToast("Bestiary Companion Adopted!");
            openSheet(adoptingId);
        }
    } catch (e) {
        showToast("Error linking companion.");
        console.error(e);
    }
}

// --- BOND MECHANICS ---
function openBondModal() {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;
    
    const xp = char.bondXp || 0;
    let currentLvlObj = BOND_LEVELS[0];
    let nextLvlObj = BOND_LEVELS[1];
    
    for (let i = 0; i < BOND_LEVELS.length; i++) {
        if (xp >= BOND_LEVELS[i].xpReq) {
            currentLvlObj = BOND_LEVELS[i];
            nextLvlObj = BOND_LEVELS[i+1] || null;
        }
    }

    const lvlEl = document.getElementById('bond-lvl-display');
    if (lvlEl) lvlEl.innerText = `Lvl ${currentLvlObj.lvl}`;

    const titleEl = document.getElementById('bond-title-display');
    if (titleEl) titleEl.innerText = currentLvlObj.title;

    const currXpEl = document.getElementById('bond-xp-current');
    if (currXpEl) currXpEl.innerText = xp;
    
    const nextXpEl = document.getElementById('bond-xp-next');
    const fillEl = document.getElementById('bond-bar-fill');

    if (nextLvlObj) {
        if (nextXpEl) nextXpEl.innerText = `Next Lvl: ${nextLvlObj.xpReq}`;
        const prevReq = currentLvlObj.xpReq;
        const nextReq = nextLvlObj.xpReq;
        const pct = ((xp - prevReq) / (nextReq - prevReq)) * 100;
        if (fillEl) fillEl.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    } else {
        if (nextXpEl) nextXpEl.innerText = `MAX LEVEL`;
        if (fillEl) fillEl.style.width = `100%`;
    }

    document.getElementById('bond-modal')?.classList.remove('hidden');
}

async function rollBondProgress() {
    const char = characters.find(c => c.id === activeCharId);
    if (!char) return;
    
    const roll = Math.floor(Math.random() * 20) + 1;
    let xpGain = 0;
    if (roll === 1) { showToast("Critical Fail! No bond progress made."); }
    else if (roll === 20) { xpGain = 5; showToast("Critical Success! Animal deeply trusts you (+5 XP)"); }
    else if (roll >= 10) { xpGain = 2; showToast(`Success (${roll}). Bond strengthened (+2 XP)`); }
    else { xpGain = 1; showToast(`Struggled (${roll}), but learned something (+1 XP)`); }

    if (xpGain > 0) {
        const newXp = (char.bondXp || 0) + xpGain;
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { bondXp: newXp });
        setTimeout(openBondModal, 500);
    }
}

// --- DELETION / UNLINKING MODAL ---
function triggerDeleteModal() {
    resetDeleteModal();
    document.getElementById('delete-modal')?.classList.remove('hidden');
}

function showPermDeleteConfirm() {
    document.getElementById('delete-stage-1')?.classList.add('hidden');
    document.getElementById('delete-stage-confirm')?.classList.remove('hidden');
}

function resetDeleteModal() {
    document.getElementById('delete-stage-1')?.classList.remove('hidden');
    document.getElementById('delete-stage-confirm')?.classList.add('hidden');
}

async function releaseCompanion() {
    if (!activeCharId) return;
    const ownerPC = characters.find(pc => pc.type === 'PC' && pc.companionId === activeCharId);
    
    try {
        if (ownerPC) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', ownerPC.id), { companionId: null });
        }
        
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { 
            owner: 'DM', 
            ownerId: null, 
            bondLevel: 1, 
            bondXp: 0 
        });
        
        document.getElementById('delete-modal')?.classList.add('hidden');
        closeSheet();
        showToast("Companion released to the Bestiary.");
    } catch(e) {
        console.error(e);
        showToast("Failed to release companion.");
    }
}

async function executePermDelete() {
    if (!activeCharId) return;
    const ownerPC = characters.find(pc => pc.type === 'PC' && pc.companionId === activeCharId);
    
    try {
        if (ownerPC) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', ownerPC.id), { companionId: null });
        }
        
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId));
        
        document.getElementById('delete-modal')?.classList.add('hidden');
        closeSheet();
        showToast("Companion permanently deleted.");
    } catch (e) {
        console.error(e);
        showToast("Failed to delete companion.");
    }
}

// --- DOM EVENT LISTENERS BINDING ---
document.addEventListener("DOMContentLoaded", () => {
    // Navigation link handling
    document.querySelectorAll('[data-route]').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            if (window.routeTo) {
                window.routeTo(link.dataset.route);
            }
        });
    });

    // Nexus Button
    document.getElementById('btn-nexus')?.addEventListener('click', () => {
        window.location.href='../nexus.html';
    });

    // Header Actions
    document.getElementById('btn-open-adopt')?.addEventListener('click', openAdoptModal);
    document.getElementById('btn-open-gacha')?.addEventListener('click', triggerGachaProcess);
    document.getElementById('btn-dm-bestiary')?.addEventListener('click', () => {
        if (window.routeTo) window.routeTo('beasts.html');
    });

    // Sheet Nav
    document.getElementById('btn-close-sheet')?.addEventListener('click', closeSheet);
    document.getElementById('sync-btn')?.addEventListener('click', saveCurrentCharacter);
    document.getElementById('btn-manage-companion')?.addEventListener('click', triggerDeleteModal);
    document.getElementById('btn-build-bond')?.addEventListener('click', openBondModal);
    document.getElementById('btn-add-attack')?.addEventListener('click', addAttackItem);

    // Gacha Modal Buttons
    document.getElementById('btn-claim-gacha')?.addEventListener('click', claimGachaBeast);
    document.getElementById('btn-discard-gacha')?.addEventListener('click', () => {
        document.getElementById('gacha-modal')?.classList.add('hidden');
    });
    document.getElementById('btn-close-gacha')?.addEventListener('click', () => {
        document.getElementById('gacha-modal')?.classList.add('hidden');
    });

    // Bulletproof cage click listeners via Event Delegation
    const gachaContainer = document.getElementById('gacha-cages');
    if (gachaContainer) {
        gachaContainer.addEventListener('click', (e) => {
            const cage = e.target.closest('.cage-btn');
            if (cage && !cage.classList.contains('pointer-events-none')) {
                rollGacha(cage);
            }
        });
    }

    // Adopt Modal Buttons
    document.getElementById('btn-close-adopt')?.addEventListener('click', () => {
        document.getElementById('adopt-modal')?.classList.add('hidden');
    });

    // PC Select Modal Cancel
    document.getElementById('btn-cancel-pc-select')?.addEventListener('click', () => {
        document.getElementById('pc-select-modal')?.classList.add('hidden');
    });

    // Bond Modal Buttons
    document.getElementById('btn-roll-bond')?.addEventListener('click', rollBondProgress);
    document.getElementById('btn-close-bond')?.addEventListener('click', () => {
        document.getElementById('bond-modal')?.classList.add('hidden');
    });

    // Delete Modal Buttons
    document.getElementById('btn-release-wild')?.addEventListener('click', releaseCompanion);
    document.getElementById('btn-perm-delete-step')?.addEventListener('click', showPermDeleteConfirm);
    document.getElementById('btn-cancel-delete')?.addEventListener('click', resetDeleteModal);
    document.getElementById('btn-exec-delete')?.addEventListener('click', executePermDelete);
    document.getElementById('btn-close-delete-modal')?.addEventListener('click', () => {
        document.getElementById('delete-modal')?.classList.add('hidden');
    });

    // Input Auto Save
    document.addEventListener('input', (e) => { 
        if (e.target.dataset && e.target.dataset.key) { 
            if (autoSaveTimer) clearTimeout(autoSaveTimer); 
            autoSaveTimer = setTimeout(saveCurrentCharacter, 1000); 
        } 
    });
});