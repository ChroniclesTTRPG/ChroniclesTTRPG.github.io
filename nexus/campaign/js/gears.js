import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, setDoc, onSnapshot, addDoc, deleteDoc, getDoc, getDocs, query, where } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// --- CORE UI FUNCTIONS ---
window.showToast = (m) => { 
    const t = document.getElementById('toast'); 
    if(t){ t.textContent=m; t.style.opacity=1; setTimeout(()=>t.style.opacity=0, 4000); } 
};

window.routeTo = (page) => {
    const currentId = new URLSearchParams(window.location.search).get('id') || new URLSearchParams(window.location.search).get('campaignId');
    try {
        if (currentId && currentId !== "demo_campaign") {
            window.location.href = `${page}?id=${currentId}`;
        } else {
            window.location.href = page;
        }
    } catch(e) {
        window.showToast("Redirects disabled in preview window.");
    }
};

window.parseAeonfallContent = (text) => {
    if (!text) return '';
    let html = text.replace(/\*\*(.*?)\*\*/g, '<b>$1</b>');
    html = html.replace(/\*(.*?)\*/g, '<i>$1</i>');
    html = html.replace(/\n/g, '<br>');
    return html;
};

// --- FIREBASE SETUP ---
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

// --- CAMPAIGN SCOPING ---
const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) { appId = "demo_campaign"; } 
    else { try { window.location.href='../nexus.html'; } catch(e) {} }
}

const DB_COLLECTION = `gearArtifacts`;

let currentUser = null;
let activeRole = 'player';
let allItems = [];
let myCharacters = [];
let currentFilter = 'public'; 
let targetDelId = null;
let activeItemId = null; 

let currentTypeFilter = 'ALL';

const ITEM_CATEGORIES = [
    { id: 'ALL', label: 'All Items' },
    { id: 'Weapon', label: 'Weapons' },
    { id: 'Armor', label: 'Armor' },
    { id: 'Material Component', label: 'Material Components' },
    { id: 'Adventuring Gear', label: 'Adventuring Gear' },
    { id: 'Transportation', label: 'Transportation' },
    { id: 'Artifact', label: 'Artifacts' },
    { id: 'Consumable', label: 'Recipes & Consumables' }
];

// --- CURRENCY FORMATTING (PRESERVES EXACT INPUT DENOMINATIONS) ---
window.scrapToFormat = (itemOrScrap) => {
    // If an item object is passed directly, display its explicitly stored denomination amounts
    if (typeof itemOrScrap === 'object' && itemOrScrap !== null) {
        let parts = [];
        if (itemOrScrap.priceVt) parts.push(`${itemOrScrap.priceVt} VT`);
        if (itemOrScrap.priceByt) parts.push(`${itemOrScrap.priceByt} BYT`);
        if (itemOrScrap.priceCr) parts.push(`${itemOrScrap.priceCr} CR`);
        if (itemOrScrap.priceSc) parts.push(`${itemOrScrap.priceSc} SC`);
        if (parts.length > 0) return parts.join(' ');
        
        itemOrScrap = itemOrScrap.baseValueScrap || 0;
    }

    const total = parseInt(itemOrScrap || 0);
    if (total <= 0) return '0 SC';

    // Direct single-unit conversion for legacy items lacking explicit denomination fields
    if (total >= 1000 && total % 1000 === 0) return `${total / 1000} VT`;
    if (total >= 100 && total % 100 === 0) return `${total / 100} BYT`;
    if (total >= 10 && total % 10 === 0) return `${total / 10} CR`;
    return `${total} SC`;
};

window.formatToScrap = (vt, byt, cr, sc) => {
    return (parseInt(vt||0) * 1000) + (parseInt(byt||0) * 100) + (parseInt(cr||0) * 10) + parseInt(sc||0);
};

document.getElementById('item-visibility').addEventListener('change', (e) => {
    document.getElementById('private-link-container').classList.toggle('hidden', e.target.value !== 'private');
});

window.renderTypeTabs = () => {
    const container = document.getElementById('type-tabs-container');
    if (!container) return;
    
    let html = '';
    ITEM_CATEGORIES.forEach(cat => {
        const isActive = currentTypeFilter === cat.id ? 'active' : '';
        html += `<button onclick="window.setTypeFilter('${cat.id}')" class="type-tab ${isActive}" id="tab-type-${cat.id.replace(/\s+/g, '-')}">${cat.label}</button>`;
    });
    container.innerHTML = html;
};

window.setTypeFilter = (typeId, skipRender = false) => {
    currentTypeFilter = typeId;
    document.querySelectorAll('.type-tab').forEach(t => t.classList.remove('active'));
    const activeTab = document.getElementById(`tab-type-${typeId.replace(/\s+/g, '-')}`);
    if (activeTab) activeTab.classList.add('active');
    
    if (!skipRender) window.renderItems();
};

// --- FILTERING & RENDERING ---
window.setFilter = (filter, skipRender = false) => {
    currentFilter = filter;
    document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
    const activeTab = document.getElementById(`tab-${filter}`);
    if (activeTab) activeTab.classList.add('active');

    const titles = {
        'public': 'Public Codex',
        'private': 'Personal Cache'
    };
    
    const titleEl = document.getElementById('view-title');
    if (titleEl) {
        titleEl.textContent = titles[filter] || 'Artifacts';
    }
    
    if (!skipRender) window.renderItems();
};

const getRarityColor = (rarity) => {
    switch((rarity || '').toLowerCase()) {
        case 'common': return 'rarity-common';
        case 'uncommon': return 'rarity-uncommon';
        case 'rare': return 'rarity-rare';
        case 'epic': return 'rarity-epic';
        case 'legendary': return 'rarity-legendary';
        case 'mythic': return 'rarity-mythic';
        default: return 'text-ink';
    }
};

const getCardBorderColor = (rarity) => {
    switch((rarity || '').toLowerCase()) {
        case 'common': return 'card-common';
        case 'uncommon': return 'card-uncommon';
        case 'rare': return 'card-rare';
        case 'epic': return 'card-epic';
        case 'legendary': return 'card-legendary';
        case 'mythic': return 'card-mythic';
        default: return '';
    }
};

// --- VIEW ITEM MODAL ---
window.viewItem = (id) => {
    const item = allItems.find(i => i.id === id);
    if (!item) return;

    const cardEl = document.getElementById(`item-${id}`);
    if (cardEl) {
        cardEl.classList.remove('target-highlight');
    }
    
    if (window.history.replaceState) {
        const url = new URL(window.location);
        if (url.searchParams.has('targetItem')) {
            url.searchParams.delete('targetItem');
            window.history.replaceState(null, '', url);
        }
    }

    document.getElementById('view-item-name').textContent = item.name;
    document.getElementById('view-item-type').textContent = item.type || 'Item';
    
    const rarityEl = document.getElementById('view-item-rarity');
    rarityEl.textContent = item.rarity || 'Unknown';
    rarityEl.className = `font-black drop-shadow-sm ${getRarityColor(item.rarity)} px-2 py-1`;

    const imgContainer = document.getElementById('view-item-image-container');
if (item.artUrl) {
    imgContainer.innerHTML = `
        <div class="relative group/img overflow-hidden rounded border border-gold/40 shadow-2xl bg-black/20 p-1">
            <img src="${item.artUrl}" 
                 class="w-full max-h-[450px] object-contain rounded cursor-zoom-in transition-transform duration-300 group-hover/img:scale-[1.02]" 
                 style="image-rendering: -webkit-optimize-contrast; image-rendering: crisp-edges;"
                 onclick="event.stopPropagation(); window.zoomMedia('${item.artUrl}')"
                 alt="${item.name}">
            <div class="absolute bottom-2 right-2 bg-black/70 text-gold text-[9px] px-2 py-0.5 rounded font-heading pointer-events-none opacity-0 group-hover/img:opacity-100 transition-opacity">
                <i class="fa-solid fa-magnifying-glass-plus mr-1"></i> Full Size
            </div>
        </div>
    `;
    imgContainer.classList.remove('hidden');
} else {
    imgContainer.innerHTML = '';
    imgContainer.classList.add('hidden');
}

    document.getElementById('view-item-weight').textContent = item.weight || '--';
    document.getElementById('view-item-value').innerHTML = `<i class="fa-solid fa-gem text-gold/70 mr-1.5 text-[10px]"></i> ${window.scrapToFormat(item)}`;

    const propsContainer = document.getElementById('view-item-properties-container');
    if (item.properties) {
        document.getElementById('view-item-properties').textContent = item.properties;
        propsContainer.classList.remove('hidden');
    } else {
        propsContainer.classList.add('hidden');
    }

    document.getElementById('view-item-desc').innerHTML = window.parseAeonfallContent(item.desc) || '<span class="italic text-ink/50">No description scribed...</span>';

    const codexContainer = document.getElementById('view-item-codex-container');
    if (item.type === 'Material Component') {
        codexContainer.classList.remove('hidden');
    } else {
        codexContainer.classList.add('hidden');
    }

    document.getElementById('item-view-modal').classList.remove('hidden');
};

window.closeItemViewModal = () => {
    document.getElementById('item-view-modal').classList.add('hidden');
    if (window.history.replaceState) {
        const url = new URL(window.location);
        url.searchParams.delete('targetItem');
        window.history.replaceState(null, '', url);
    }
};

window.zoomMedia = (url) => { 
    if (!url || url.trim() === 'undefined' || url.trim() === 'null') return; 
    const lb = document.getElementById('lightbox');
    const content = document.getElementById('lightbox-content');
    
    if (url.includes('.mp4') || url.includes('.webm')) {
        content.innerHTML = `<video src="${url}" autoplay controls loop class="max-w-full max-h-full object-contain rounded border-2 border-gold shadow-2xl pointer-events-auto"></video>`;
    } else {
        content.innerHTML = `<img src="${url}" class="max-w-full max-h-full object-contain rounded border-2 border-gold shadow-2xl pointer-events-auto">`;
    }
    
    lb.classList.remove('hidden');
    lb.classList.add('flex');
    requestAnimationFrame(() => lb.classList.remove('opacity-0'));
};

window.closeLightbox = () => {
    const lb = document.getElementById('lightbox');
    lb.classList.add('opacity-0');
    setTimeout(() => {
        lb.classList.add('hidden');
        lb.classList.remove('flex');
        document.getElementById('lightbox-content').innerHTML = '';
    }, 300); 
};

window.renderItems = () => {
    const isDM = activeRole === 'dm';
    const grid = document.getElementById('items-grid');
    if (!grid) return;

    let visibleItems = allItems.filter(item => {
        let visibilityMatch = false;
        if (currentFilter === 'public') visibilityMatch = item.visibility === 'public';
        else if (currentFilter === 'private') {
            if (isDM) visibilityMatch = item.visibility === 'private';
            else visibilityMatch = item.visibility === 'private' && currentUser && item.linkedUsername === currentUser.username;
        }
        
        if (!visibilityMatch) return false;

        if (currentTypeFilter !== 'ALL') {
            if ((item.type || '') !== currentTypeFilter) return false;
        }
        
        return true;
    });

    if (visibleItems.length === 0) {
        let emptyMsg = 'No artifacts documented in this cache.';
        grid.innerHTML = `<div class="col-span-full py-24 text-center border border-dashed border-white/10 rounded-xl bg-black/40 backdrop-blur-sm"><i class="fa-solid fa-spider text-5xl text-white/10 mb-6"></i><p class="text-gray-400 text-sm tracking-widest uppercase font-heading">${emptyMsg}</p></div>`;
        return;
    }

    grid.innerHTML = visibleItems.map(item => {
        let dmControlsHtml = '';
        if (isDM) {
            dmControlsHtml = `
                <div class="absolute top-2 right-2 flex items-center gap-1 z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                    <button onclick="event.stopPropagation(); window.openItemModal('${item.id}')" class="text-gold bg-black/60 hover:bg-gold hover:text-ink backdrop-blur-sm rounded px-2 py-1.5 shadow-sm transition-all border border-gold/30 text-[10px]" title="Edit"><i class="fa-solid fa-pen"></i></button>
                    <button onclick="event.stopPropagation(); window.triggerDel('${item.id}')" class="text-blood bg-black/60 hover:bg-blood hover:text-parchment backdrop-blur-sm rounded px-2 py-1.5 shadow-sm transition-all border border-blood/50 text-[10px]" title="Delete"><i class="fa-solid fa-trash"></i></button>
                </div>
            `;
        }

        let costFormatted = window.scrapToFormat(item);
        const rColor = getRarityColor(item.rarity);
        const borderGlow = getCardBorderColor(item.rarity);
        
        let imageHtml = '';
if (item.artUrl) {
    imageHtml = `
    <div class="mb-5 rounded overflow-hidden border border-gold/30 shadow-lg relative bg-black/20">
        <img src="${item.artUrl}" 
             class="w-full h-48 object-cover transition-transform duration-500 hover:scale-105" 
             style="image-rendering: -webkit-optimize-contrast;" 
             alt="${item.name}">
    </div>`;
}

        let codexLinkHtml = '';
        if (item.type === 'Material Component') {
            codexLinkHtml = `
            <div class="mt-4 border-t border-gold/20 pt-3">
                <button onclick="event.stopPropagation(); window.routeTo('script_codex.html')" class="w-full bg-black/10 hover:bg-black/20 text-gold/80 hover:text-gold border border-gold/30 py-2 rounded text-[9px] font-black uppercase tracking-[0.2em] transition-all shadow-inner"><i class="fa-solid fa-scroll mr-2"></i> Script Codex</button>
            </div>`;
        }

        const urlParamsLocal = new URLSearchParams(window.location.search);
        const targetItemName = urlParamsLocal.get('targetItem');
        let highlightClass = '';
        if (targetItemName && item.name.toLowerCase() === targetItemName.toLowerCase()) {
            highlightClass = 'target-highlight';
        }

        return `
            <div class="group parchment-card cursor-pointer flex flex-col transition-all duration-300 hover:-translate-y-1.5 hover:shadow-2xl hover:shadow-gold/10 ${borderGlow} ${highlightClass} relative overflow-hidden" id="item-${item.id}" onclick="window.viewItem('${item.id}')">
                
                <!-- Inner Decorative Border -->
                <div class="absolute inset-[3px] border border-gold/20 rounded-[2px] pointer-events-none"></div>

                ${dmControlsHtml}
                
                <div class="p-6 md:p-7 flex-grow flex flex-col relative z-10">
                    <div class="mb-5 border-b border-gold/30 pb-4 pr-12">
                        <h3 class="font-heading font-black text-xl text-ink leading-tight mb-2 drop-shadow-sm truncate" title="${item.name}">${item.name}</h3>
                        <div class="flex items-center gap-2 text-[8px] font-bold uppercase tracking-[0.2em] font-heading">
                            <span class="text-ink/70 bg-black/5 border border-ink/10 px-2 py-0.5 rounded shadow-inner">${item.type || 'Item'}</span>
                            <span class="text-gold/50">•</span>
                            <span class="${rColor} font-black drop-shadow-sm">${item.rarity || 'Unknown'}</span>
                        </div>
                    </div>

                    ${imageHtml}

                    <div class="flex justify-between items-center bg-gradient-to-r from-[rgba(139,90,43,0.02)] via-[rgba(139,90,43,0.08)] to-[rgba(139,90,43,0.02)] border-y border-gold/20 py-2.5 px-3 mb-5 font-heading text-xs font-bold">
                        <span class="text-ink/80 flex items-center tracking-widest"><i class="fa-solid fa-weight-hanging text-gray-500/80 mr-2 text-[10px]"></i> ${item.weight || '--'}</span>
                        <span class="text-blood tracking-wider font-black drop-shadow-sm flex items-center"><i class="fa-solid fa-gem text-gold/70 mr-1.5 text-[10px]"></i> ${costFormatted}</span>
                    </div>

                    <div class="flex-grow text-xs font-serif text-ink/80 leading-relaxed mb-4 line-clamp-3">
                        ${item.desc ? item.desc : '<span class="italic opacity-60">No description scribed...</span>'}
                    </div>
                    
                    <div class="mt-auto">
                        <div class="text-[8px] text-gray-400/80 uppercase tracking-[0.2em] text-center mb-1 font-heading opacity-0 group-hover:opacity-100 transition-opacity">(Click to inspect artifact)</div>
                        ${codexLinkHtml}
                    </div>
                </div>
            </div>
        `;
    }).join('');

    const urlParamsLocal = new URLSearchParams(window.location.search);
    const targetItemName = urlParamsLocal.get('targetItem');
    if (targetItemName && !window.hasScrolledToTarget) {
         const targetObj = visibleItems.find(i => i.name.toLowerCase() === targetItemName.toLowerCase());
         if (targetObj) {
             setTimeout(() => {
                 const element = document.getElementById(`item-${targetObj.id}`);
                 if (element) {
                     element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                     window.viewItem(targetObj.id);
                     window.hasScrolledToTarget = true;
                 }
             }, 500); 
         }
    }
};

// --- DM ACTIONS: FORGE & EDIT ---
window.openItemModal = (id = null) => {
    if (activeRole !== 'dm') return;
    
    activeItemId = id;
    const titleEl = document.getElementById('item-modal-title');
    
    if (id) {
        const item = allItems.find(i => i.id === id);
        titleEl.textContent = "Reforge Artifact";
        document.getElementById('item-name').value = item.name || '';
        document.getElementById('item-type').value = item.type || 'Weapon';
        document.getElementById('item-rarity').value = item.rarity || 'Common';
        document.getElementById('item-weight').value = item.weight || '';
        
        // Load exact denomination values preserved on the item
        document.getElementById('price-vt').value = item.priceVt ?? '';
        document.getElementById('price-byt').value = item.priceByt ?? '';
        document.getElementById('price-cr').value = item.priceCr ?? '';
        document.getElementById('price-sc').value = item.priceSc ?? '';

        document.getElementById('item-visibility').value = item.visibility || 'public';
        document.getElementById('item-linked-user').value = item.linkedUsername || '';
        document.getElementById('item-artUrl').value = item.artUrl || '';
        document.getElementById('item-properties').value = item.properties || '';
        document.getElementById('item-desc').value = item.desc || '';
        
        document.getElementById('private-link-container').classList.toggle('hidden', item.visibility !== 'private');
    } else {
        titleEl.textContent = "Forge Artifact";
        document.querySelectorAll('#item-modal input[type="text"], #item-modal input[type="number"], #item-modal textarea').forEach(el => el.value = '');
        document.getElementById('item-rarity').value = 'Common';
        document.getElementById('item-visibility').value = 'public';
        document.getElementById('private-link-container').classList.add('hidden');
    }

    document.getElementById('item-modal').classList.remove('hidden');
};

window.saveItem = async () => {
    if (activeRole !== 'dm') return;

    const name = document.getElementById('item-name').value.trim();
    if (!name) return window.showToast("Artifact must have a name.");

    const vt = parseInt(document.getElementById('price-vt').value) || 0;
    const byt = parseInt(document.getElementById('price-byt').value) || 0;
    const cr = parseInt(document.getElementById('price-cr').value) || 0;
    const sc = parseInt(document.getElementById('price-sc').value) || 0;
    
    const totalScrap = window.formatToScrap(vt, byt, cr, sc);

    const payload = {
        name,
        type: document.getElementById('item-type').value.trim(),
        rarity: document.getElementById('item-rarity').value,
        weight: document.getElementById('item-weight').value.trim(),
        baseValueScrap: totalScrap,
        // Preserve exact input denomination values without auto-rolling up
        priceVt: vt,
        priceByt: byt,
        priceCr: cr,
        priceSc: sc,
        visibility: document.getElementById('item-visibility').value,
        linkedUsername: document.getElementById('item-linked-user').value.trim().toLowerCase(),
        artUrl: document.getElementById('item-artUrl').value.trim(),
        properties: document.getElementById('item-properties').value.trim(),
        desc: document.getElementById('item-desc').value.trim(),
        updatedAt: Date.now()
    };

    try {
        if (activeItemId) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, activeItemId), payload);
            window.showToast("Artifact Reforged.");
        } else {
            payload.createdAt = Date.now();
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), payload);
            window.showToast("New Artifact Forged.");
        }
        document.getElementById('item-modal').classList.add('hidden');
    } catch (err) {
        console.error(err);
        window.showToast("Forge process failed.");
    }
};

window.triggerDel = (id) => {
    if (activeRole !== 'dm') return;
    targetDelId = id;
    document.getElementById('del-modal').classList.remove('hidden');
};

window.executeDelete = async () => {
    if (!targetDelId || activeRole !== 'dm') return;
    try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, targetDelId));
        document.getElementById('del-modal').classList.add('hidden');
        window.showToast("Artifact Disenchanted.");
        targetDelId = null;
    } catch(e) {
        window.showToast("Failed to delete.");
    }
};

// --- AUTH & INITIALIZATION ---
onAuthStateChanged(auth, async (u) => {
    if (!u) {
        try { window.location.href = "index.html"; } catch(e) {
            document.getElementById('initial-loading').innerHTML = `<h2 class="font-heading text-2xl text-blood">Authentication Required</h2>`;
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
            } else {
                currentUser = { uid: u.uid, username: u.displayName || 'Traveler', role: 'player' };
            }
        }

        activeRole = await (async () => { try { if (currentUser.__admin) return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })(); // DM is per-campaign: the realm's creator (or co-DM)

        if (appId !== "demo_campaign") {
            const campDoc = await getDoc(doc(db, 'campaigns', appId));
            if (campDoc.exists() && campDoc.data().name) {
                const titleEl = document.getElementById('main-campaign-title');
                if (titleEl) titleEl.innerText = campDoc.data().name;
                document.title = `${campDoc.data().name} - Artifacts`;
            }
        }

        document.getElementById('user-display-name').innerText = currentUser.username;
        
        if (activeRole === 'dm') {
            document.getElementById('add-item-btn').classList.remove('hidden');
        }

        document.getElementById('initial-loading').classList.add('hidden');
        document.getElementById('dashboard-screen').classList.remove('hidden');
        
        window.renderTypeTabs();
        window.setFilter('public', true); 
        
        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), (snap) => {
            allItems = snap.docs.map(d => ({id: d.id, ...d.data()})).sort((a,b) => (a.name > b.name ? 1 : -1));
            
            const targetItemName = new URLSearchParams(window.location.search).get('targetItem');
            if (targetItemName && !window.targetItemFocused) {
                const targetObj = allItems.find(i => i.name.toLowerCase() === targetItemName.toLowerCase());
                if (targetObj) {
                    if (targetObj.visibility === 'public') {
                        window.setFilter('public', true);
                    } else if (targetObj.visibility === 'private') {
                        window.setFilter('private', true);
                    }
                    
                    if (targetObj.type) {
                        window.setTypeFilter(targetObj.type, true);
                    }
                    
                    window.targetItemFocused = true;
                }
            }
            
            window.renderItems();
        }, (err) => {
            console.error("Archive failure:", err);
            window.showToast("Archival Stream Error");
        });

        if (activeRole !== 'dm') {
            onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), (snap) => {
                myCharacters = snap.docs.map(d => ({id: d.id, ...d.data()}));
            });
        }

    } catch (error) {
        console.error("Initialization Error:", error);
        const initLoad = document.getElementById('initial-loading');
        if (initLoad) {
            initLoad.innerHTML = `<h2 class="font-heading text-2xl text-blood">Connection Failed</h2><p class="text-xs text-gray-400 mt-2">${error.message}</p>`;
        }
    }
});

// Default terminology map
const DEFAULT_TERMINOLOGY = {
    handbook: 'Main Index',
    artifacts: 'Artifacts',
    archive: 'Library',
    lineages: 'Lineages',
    backgrounds: 'Backgrounds',
    vocations: 'Vocations',
    landmarks: 'Landmarks',
    script_codex: 'Script Codex'
};

// Apply custom terminology updates from DM settings
window.applyCustomTerminology = (customTerms = {}) => {
    const terms = { ...DEFAULT_TERMINOLOGY, ...customTerms };
    if (window.chrNav) window.chrNav.applyTerms(customTerms);   // share with every page's menu
    
    Object.keys(terms).forEach(key => {
        const el = document.getElementById(`nav-term-${key}`);
        if (el) el.textContent = terms[key] || DEFAULT_TERMINOLOGY[key];
    });
};

// Firestore Snapshot Listener for Campaign Settings
window.initTerminologyListener = (appId, db) => {
    if (!appId || appId === "demo_campaign") return;
    
    import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js").then(({ doc, onSnapshot }) => {
        onSnapshot(doc(db, 'campaigns', appId), (docSnap) => {
            if (docSnap.exists() && docSnap.data().terminology) {
                window.applyCustomTerminology(docSnap.data().terminology);
            }
        });
    });
};

// Handbook drop-down behaviour now lives in assets/handbook-nav.js (shared by every page).


window.toggleCurrencyModal = () => {
    const modal = document.getElementById('currency-modal');
    if (modal) {
        modal.classList.toggle('hidden');
    }
};