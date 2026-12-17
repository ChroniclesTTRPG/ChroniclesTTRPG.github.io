import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously, signInWithCustomToken } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, setDoc, onSnapshot, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { getStorage, ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-storage.js";

let firebaseConfig;
if (typeof __firebase_config !== 'undefined') {
    firebaseConfig = JSON.parse(__firebase_config);
} else {
    firebaseConfig = {
        apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
        authDomain: "dndcampaigns-f3d48.firebaseapp.com",
        databaseURL: "https://dndcampaigns-f3d48-default-rtdb.firebaseio.com",
        projectId: "dndcampaigns-f3d48",
        storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
        messagingSenderId: "1074491536795",
        appId: "1:1074491536795:web:56211729489be776d79d3e",
        measurementId: "G-71DW54NTWV"
    };
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app); 

const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (typeof __app_id !== 'undefined') { appId = __app_id; }
    else if (isPreviewEnv) { appId = "demo_campaign"; } 
    else { try { window.location.href='../nexus.html'; } catch(e) {} }
}

let currentUser = null;
let activeRole = 'player';

const cacheDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'backpacks', 'party-cache');

let allMaps = [];
let allPlayerNames = new Set();
let currentMapIndex = null;
let activePinIndex = null;

// Viewport State
let mapScale = 1, mapPosX = 0, mapPosY = 0, isPanning = false, startX = 0, startY = 0;
let dragDist = 0, lastMouseX = 0, lastMouseY = 0;

// Tool State
let currentTool = 'pan'; // pan, ping, pin, shroud, stamp, draw
let pendingPinCoords = null;

// Sub-tool settings
let drawStyle = { type: 'road', color: '#8b5a2b', width: 3, dashed: true };

// Drawing specific state
let isDrawing = false;
let currentPolyline = null;
let currentPathPoints = [];

// Layers State
let layerVis = { pins: true, decor: true, paths: true, shrouds: true, grid: false };
let tokensEnabled = false, dragTok = null, partyChars = [];
let localUndoStack = []; // Stores recent DM actions { type: 'path'|'decor', mapIndex, id }

let activeShroudIndex = null;
let selectedShroudPlayers = new Set();
let selectedPinPlayers = new Set();

// Ensure FontAwesome renders correctly in dynamic selects
document.getElementById('new-pin-color').addEventListener('change', function() { this.style.color = this.value; });
document.getElementById('edit-pin-color').addEventListener('change', function() { this.style.color = this.value; });

window.showToast = (m) => { const t = document.getElementById('toast'); if(t){ t.textContent=m; t.style.opacity=1; setTimeout(()=>t.style.opacity=0, 3000); } };
window.routeTo = (page) => { try { window.location.href = `${page}?id=${appId}`; } catch(e) { window.showToast("Redirects disabled in preview window."); } };

// --- PLAYER PING SYSTEM ---
window.showPing = (x, y, user) => {
    const container = document.getElementById('map-pings-container');
    if (!container) return;

    // Clear previous pings from this user to prevent spam
    Array.from(container.children).forEach(child => {
        if (child.dataset.user === user) child.remove();
    });

    const el = document.createElement('div');
    el.className = 'map-ping-wrapper';
    el.style.left = `${x}%`; el.style.top = `${y}%`;
    el.dataset.user = user;
    
    // Scale inversely so pings don't get massive when zoomed in
    el.innerHTML = `
        <div class="map-ping" style="transform: scale(${1/mapScale})"></div>
        <div class="ping-label" style="transform: translateX(-50%) scale(${1/mapScale})">${user}</div>
    `;
    
    container.appendChild(el);

    // Auto-remove after 4 seconds
    setTimeout(() => {
        if (el.parentNode === container) el.remove();
    }, 4000);
};

const triggerPing = async (clientX, clientY) => {
    if (currentMapIndex === null) return;
    const img = document.getElementById('map-image-display');
    if (!img) return;
    
    const rect = img.getBoundingClientRect();
    const rawX = (clientX - rect.left) / mapScale;
    const rawY = (clientY - rect.top) / mapScale;
    
    const xPct = (rawX / img.offsetWidth) * 100;
    const yPct = (rawY / img.offsetHeight) * 100;
    
    if (xPct < 0 || xPct > 100 || yPct < 0 || yPct > 100) return;

    // Check if the user is the DM; if so, label it "DM". Otherwise, use their username.
    const pingLabel = activeRole === 'dm' ? 'DM' : currentUser.username;

    // Broadcast ping to Firestore
    await updateDoc(cacheDocRef, {
        activePing: { x: xPct, y: yPct, mapIndex: currentMapIndex, user: pingLabel, timestamp: Date.now() }
    });
};

// --- LAYER TOGGLES ---
window.toggleLayer = (layerName) => {
    layerVis[layerName] = !layerVis[layerName];
    const tgl = document.getElementById(`layer-tgl-${layerName}`);
    if (tgl) tgl.classList.toggle('layer-off', !layerVis[layerName]);
    
    // Re-render affected layers
    if (layerName === 'pins') window.renderPins();
    if (layerName === 'decor') window.renderDecorations();
    if (layerName === 'paths') window.renderPaths();
    if (layerName === 'shrouds') window.renderShrouds();
    if (layerName === 'grid') {
        const gridLayer = document.getElementById('map-grid-layer');
        if (gridLayer) gridLayer.classList.toggle('grid-hidden', !layerVis.grid);
    }
};

// --- CORE RENDERING LOGIC ---
window.selectMap = (idx) => {
    const overlay = document.getElementById('map-transition-overlay');
    if (overlay) overlay.classList.add('fade-active');

    setTimeout(() => {
        if (idx === "" || !allMaps[idx]) {
            window.clearMapDisplay();
        } else {
            currentMapIndex = parseInt(idx);
            
            const mapData = allMaps[currentMapIndex];
            document.getElementById('map-image-display').src = mapData.src;
            document.getElementById('map-image-display').classList.remove('hidden');
            document.getElementById('map-empty-view').classList.add('hidden');
            
            document.getElementById('active-map-info').classList.remove('hidden');
            document.getElementById('landmarks-section').classList.remove('hidden');
            
            document.getElementById('legend-map-title').textContent = mapData.name || "Unknown Region";
            document.getElementById('legend-map-desc').textContent = mapData.description || "The edges of the map fade into uncharted territory...";

            const typeBadge = document.getElementById('legend-map-type-badge');
            if (mapData.type) {
                typeBadge.textContent = mapData.type;
                typeBadge.className = `map-type-badge type-${mapData.type.replace(/\s+/g, '')}`;
                typeBadge.classList.remove('hidden');
            } else { typeBadge.classList.add('hidden'); }

            window.resetMap();
            window.renderAllLayers();
            window.renderMapKey();
            window.renderLandmarksList();
            window.closePinDetails();
        }
        
        if (overlay) overlay.classList.remove('fade-active');
    }, 400); 
};

window.renderAllLayers = () => {
    window.renderShrouds();
    window.renderTokens();
    window.renderPins();
    window.renderDecorations();
    window.renderPaths();
};

window.clearMapDisplay = () => {
    currentMapIndex = null;
    document.getElementById('map-image-display').classList.add('hidden');
    document.getElementById('map-empty-view').classList.remove('hidden');
    document.getElementById('active-map-info').classList.add('hidden');
    document.getElementById('map-key-section').classList.add('hidden');
    document.getElementById('landmarks-section').classList.add('hidden');
    
    document.getElementById('map-pins-container').innerHTML = '';
    document.getElementById('map-shrouds-container').innerHTML = '';
    document.getElementById('map-decor-container').innerHTML = '';
    document.getElementById('map-svg-layer').innerHTML = '';
    
    document.getElementById('legend-pins-list').innerHTML = '';
    window.closePinDetails();
};

window.renderMapKey = () => {
    const mapData = allMaps[currentMapIndex];
    if (!mapData) return;

    const scaleEl = document.getElementById('map-scale-display');
    const keySection = document.getElementById('map-key-section');
    const keyList = document.getElementById('map-key-list');
    keyList.innerHTML = '';
    
    if (mapData.scale) {
        scaleEl.innerHTML = `<i class="fa-solid fa-ruler-horizontal mr-2 text-gold"></i> Scale: ${mapData.scale}`;
        scaleEl.classList.remove('hidden');
    } else { scaleEl.classList.add('hidden'); }

    const items = mapData.legendItems || [];
    if (items.length > 0 || mapData.scale) {
        keySection.classList.remove('hidden');
        items.forEach(item => {
            const el = document.createElement('div'); el.className = "map-key-item";
            let visual = '';
            if (item.type === 'icon') visual = `<div class="key-icon"><i class="${item.value} text-gold"></i></div>`;
            else if (item.type === 'color') visual = `<div class="key-swatch" style="background-color: ${item.value}"></div>`;
            else if (item.type === 'line') {
                const style = item.isDashed ? 'dashed' : 'solid';
                visual = `<div class="key-line" style="border-top-color: ${item.value}; border-top-style: ${style};"></div>`;
            }
            el.innerHTML = `${visual} <span class="font-bold text-gray-300 drop-shadow-sm">${item.label}</span>`;
            keyList.appendChild(el);
        });
        if (items.length === 0) keyList.innerHTML = `<p class="text-[9px] text-gray-500 italic font-serif">No symbols defined by DM.</p>`;
    } else { keySection.classList.add('hidden'); }
};

window.renderLandmarksList = () => {
    const list = document.getElementById('legend-pins-list');
    list.innerHTML = '';
    if (currentMapIndex === null) return;
    
    const mapData = allMaps[currentMapIndex];
    const pins = mapData.pins || [];
    const decors = mapData.decorations || [];
    
    // Filter pins based on user permissions
    const visiblePins = pins.map((p, i) => ({...p, originalIndex: i, type: 'pin'})).filter(p => {
        if (activeRole === 'dm') return true;
        if (!p.allowedUsers) return true; // public
        if (p.allowedUsers.length === 0) return false; // purely secret
        return p.allowedUsers.includes(currentUser.username);
    });

    // Bring in all stamps (Decorations)
    const visibleDecors = decors.map((d, i) => ({...d, originalIndex: i, type: 'decor'}));

    // Combine both into one list
    const combinedItems = [...visiblePins, ...visibleDecors];

    if (combinedItems.length === 0) {
        list.innerHTML = '<p class="text-[10px] text-gray-500 italic font-serif p-2">No landmarks discovered yet.</p>';
        return;
    }

    combinedItems.forEach((item) => {
        const el = document.createElement('div');
        const isActive = (item.type === 'pin' && activePinIndex === item.originalIndex);
        
        el.className = `legend-item p-3 rounded flex items-center gap-3 ${isActive ? 'active-item' : ''} ${item.allowedUsers ? 'opacity-70' : ''} relative group`;
        
        // --- PIN LOGIC ---
        if (item.type === 'pin') {
            const iconClass = item.icon || 'fa-solid fa-location-dot';
            const pinColor = item.color || '#dc2626';
            const secretBadge = item.allowedUsers ? `<i class="fa-solid fa-eye-slash text-gray-500 ml-2" title="Restricted Visibility"></i>` : '';
            const canEdit = activeRole === 'dm' || item.author === currentUser.username;
            
            let actionsHTML = '';
            if (canEdit) {
                actionsHTML = `
                    <div class="landmark-actions ml-2">
                        <button onclick="event.stopPropagation(); window.openEditPinModal(${item.originalIndex})" class="action-btn" title="Edit Landmark"><i class="fa-solid fa-pencil"></i></button>
                        <button onclick="event.stopPropagation(); window.deletePinFromList(${item.originalIndex})" class="action-btn delete" title="Destroy Landmark"><i class="fa-solid fa-trash-can"></i></button>
                    </div>
                `;
            }

            el.onclick = () => {
                const targetMapIndex = allMaps.findIndex(m => m.name.toLowerCase() === item.name.toLowerCase() && m.name !== allMaps[currentMapIndex].name);
                if (targetMapIndex !== -1) {
                    window.showToast(`Entering ${item.name}...`);
                    window.selectMap(targetMapIndex.toString());
                } else {
                    window.focusPin(item.originalIndex);
                }
            };
            
            el.innerHTML = `
                <div class="text-xl w-6 text-center drop-shadow flex-shrink-0" style="color: ${pinColor};"><i class="${iconClass}"></i></div>
                <div class="flex-grow min-w-0 pr-12">
                    <h4 class="font-heading font-black text-[11px] text-gold uppercase tracking-widest m-0 leading-tight truncate">${item.name} ${secretBadge}</h4>
                    <p class="text-[9px] text-gray-400 font-serif line-clamp-1 italic m-0">${item.desc || 'No notes.'}</p>
                </div>
                <div class="absolute right-3 top-1/2 -translate-y-1/2 bg-[rgba(26,17,11,0.9)] px-2 py-1 rounded shadow">
                    ${actionsHTML}
                </div>
            `;
        } 
        // --- STAMP / DECOR LOGIC ---
        else {
            let name = "Map Stamp";
            if (item.text) name = item.text;
            else if (item.linkedMapId) {
                const linkedMap = allMaps.find(m => m.id === item.linkedMapId);
                if (linkedMap) name = linkedMap.name;
            } else {
                if(item.icon.includes('city')) name = "City";
                else if(item.icon.includes('house')) name = "Village";
                else if(item.icon.includes('dungeon')) name = "Ruins";
                else if(item.icon.includes('tree')) name = "Forest";
                else if(item.icon.includes('mountain')) name = "Mountain";
                else if(item.icon.includes('fly')) name = "Floating Island";
                else if(item.icon.includes('skull')) name = "Danger Area";
                else if(item.icon.includes('question')) name = "Unknown Location";
            }

            const iconClass = item.icon === 'text' ? 'fa-solid fa-font' : item.icon;
            const stampColor = item.color || '#16a34a';
            const canEdit = activeRole === 'dm';
            
            let actionsHTML = '';
            if (canEdit) {
                actionsHTML = `
                    <div class="landmark-actions ml-2">
                        <button onclick="event.stopPropagation(); window.deleteDecoration(${item.originalIndex})" class="action-btn delete" title="Destroy Stamp"><i class="fa-solid fa-trash-can"></i></button>
                    </div>
                `;
            }

            el.onclick = () => {
                if (item.linkedMapId) {
                    const targetIdx = allMaps.findIndex(m => m.id === item.linkedMapId);
                    if (targetIdx !== -1) window.selectMap(targetIdx.toString());
                } else {
                    const container = document.getElementById('map-viewport');
                    const img = document.getElementById('map-image-display');
                    if (img && container) {
                        const targetX = (item.x / 100) * img.offsetWidth;
                        const targetY = (item.y / 100) * img.offsetHeight;
                        mapPosX = (container.offsetWidth / 2) - (targetX * mapScale);
                        mapPosY = (container.offsetHeight / 2) - (targetY * mapScale);
                        window.updateMapTransform();
                    }
                }
            };

            el.innerHTML = `
                <div class="text-xl w-6 text-center drop-shadow flex-shrink-0" style="color: ${stampColor};"><i class="${iconClass}"></i></div>
                <div class="flex-grow min-w-0 pr-12">
                    <h4 class="font-heading font-black text-[11px] text-gold uppercase tracking-widest m-0 leading-tight truncate">${name}</h4>
                    <p class="text-[9px] text-gray-400 font-serif line-clamp-1 italic m-0">Map Stamp</p>
                </div>
                <div class="absolute right-3 top-1/2 -translate-y-1/2 bg-[rgba(26,17,11,0.9)] px-2 py-1 rounded shadow">
                    ${actionsHTML}
                </div>
            `;
        }
        list.appendChild(el);
    });
};

// --- PIN EDIT/DELETE LIST ACTIONS ---
window.deletePinFromList = async (idx) => {
    if (currentMapIndex === null) return;
    if (!confirm("Destroy this landmark record forever?")) return;
    
    const mapsCopy = [...allMaps];
    mapsCopy[currentMapIndex].pins.splice(idx, 1);
    
    await updateDoc(cacheDocRef, { maps: mapsCopy });
    if (activePinIndex === idx) window.closePinDetails();
    else window.renderLandmarksList();
    window.renderPins();
};

let editingPinIndex = null;
window.openEditPinModal = (idx) => {
     if (currentMapIndex === null) return;
     editingPinIndex = idx;
     const pin = allMaps[currentMapIndex].pins[idx];
     
     document.getElementById('edit-pin-name').value = pin.name || '';
     document.getElementById('edit-pin-desc').value = pin.desc || '';
     document.getElementById('edit-pin-icon').value = pin.icon || 'fa-solid fa-location-dot';
     
     const colorSelect = document.getElementById('edit-pin-color');
     colorSelect.value = pin.color || '#dc2626';
     colorSelect.style.color = pin.color || '#dc2626';

     document.getElementById('edit-pin-modal').classList.remove('hidden');
};

window.savePinEdit = async () => {
    if (currentMapIndex === null || editingPinIndex === null) return;
    
    const name = document.getElementById('edit-pin-name').value.trim();
    const desc = document.getElementById('edit-pin-desc').value.trim();
    const icon = document.getElementById('edit-pin-icon').value;
    const color = document.getElementById('edit-pin-color').value;

    if (!name) return window.showToast("Landmark needs a name.");

    const mapsCopy = [...allMaps];
    
    mapsCopy[currentMapIndex].pins[editingPinIndex].name = name;
    mapsCopy[currentMapIndex].pins[editingPinIndex].desc = desc;
    mapsCopy[currentMapIndex].pins[editingPinIndex].icon = icon;
    mapsCopy[currentMapIndex].pins[editingPinIndex].color = color;

    await updateDoc(cacheDocRef, { maps: mapsCopy });
    
    document.getElementById('edit-pin-modal').classList.add('hidden');
    editingPinIndex = null;
    
    if (activePinIndex === editingPinIndex) {
         window.focusPin(activePinIndex);
    } else {
         window.renderPins();
         window.renderLandmarksList();
    }
};

// --- MAP RENDER: PINS ---
window.renderPins = () => {
    const container = document.getElementById('map-pins-container');
    container.innerHTML = '';
    if (currentMapIndex === null || !layerVis.pins) return;
    
    const pins = allMaps[currentMapIndex].pins || [];
    pins.forEach((pin, idx) => {
        if (activeRole !== 'dm') {
            if (pin.allowedUsers && !pin.allowedUsers.includes(currentUser.username)) return;
        }

        const iconClass = pin.icon || 'fa-solid fa-location-dot';
        const pinColor = pin.color || '#dc2626';
        const secretIndicator = pin.allowedUsers ? `<div class="absolute -top-2 -right-3 text-[8px] text-gray-600 bg-white/90 rounded-full w-4 h-4 flex items-center justify-center shadow"><i class="fa-solid fa-eye-slash"></i></div>` : '';
        const secretStyle = pin.allowedUsers ? 'opacity: 0.8;' : '';

        const pEl = document.createElement('div');
        pEl.className = `map-pin ${activePinIndex === idx ? 'map-pin-active' : ''}`;
        pEl.style.left = `${pin.x}%`; pEl.style.top = `${pin.y}%`;
        pEl.id = `map-pin-${idx}`;
        
        pEl.innerHTML = `
            <div class="map-pin-inner" style="transform: scale(${1/mapScale}); color: ${pinColor}; ${secretStyle}" onclick="event.stopPropagation(); if(dragDist<10) window.focusPin(${idx})">
                <i class="${iconClass}"></i>
                ${activeRole === 'dm' ? secretIndicator : ''}
            </div>
        `;
        container.appendChild(pEl);
    });
};

// ---- Tokens: the DM switches them on; the DM moves any, a player moves only their own hero ----
const isDmRole = () => activeRole === 'dm' || activeRole === 'admin';
const tokMaps = () => JSON.parse(JSON.stringify(allMaps));
const saveToks = (mapsCopy) => updateDoc(cacheDocRef, { maps: mapsCopy });
const tokEsc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KIND_COLOR = { PC: '#2563eb', NPC: '#7a1b1b', MONSTER: '#991b1b', OBJECT: '#6b5b3a' };
window.renderTokens = () => {
    const box = document.getElementById('map-tokens-container'), tp = document.getElementById('token-panel');
    if (!box || dragTok) return; // a drag in progress must not be rebuilt under the pointer
    box.innerHTML = '';
    if (tp) { tp.classList.toggle('hidden', !isDmRole()); document.getElementById('tp-on').checked = tokensEnabled; document.getElementById('tp-body').classList.toggle('hidden', !tokensEnabled); }
    if (!tokensEnabled || currentMapIndex === null) return;
    const toks = allMaps[currentMapIndex].tokens || [], me = currentUser?.username;
    toks.forEach((t, i) => {
        if (t.hidden && !isDmRole()) return;
        const mine = t.owner && t.owner === me, can = isDmRole() || mine;
        const el = document.createElement('div');
        el.className = `map-token ${mine ? 'mine' : ''} ${t.hidden ? 'hidden-tok' : ''}`;
        el.style.left = `${t.x}%`; el.style.top = `${t.y}%`; el.style.setProperty('--sz', t.size || 1);
        const bg = t.img && /^https:\/\//.test(t.img) ? `background-image:url('${tokEsc(t.img)}')` : `background-color:${tokEsc(t.color || KIND_COLOR[t.kind] || '#7a1b1b')}`;
        el.innerHTML = `<div class="map-token-inner" style="transform:scale(${1 / mapScale});${can ? '' : 'cursor:default'}"><div class="map-token-disc" style="${bg}">${t.img ? '' : tokEsc((t.name || '?').slice(0, 2).toUpperCase())}</div><div class="map-token-name">${tokEsc(t.name)}</div></div>`;
        if (can) {
            el.onpointerdown = (e) => { e.stopPropagation(); e.preventDefault(); el.setPointerCapture(e.pointerId); dragTok = { i, el, x: null, y: null }; el.classList.add('drag'); };
            el.onpointermove = (e) => {
                if (!dragTok || dragTok.el !== el) return;
                const r = box.getBoundingClientRect();
                dragTok.x = Math.min(100, Math.max(0, (e.clientX - r.left) / r.width * 100)); dragTok.y = Math.min(100, Math.max(0, (e.clientY - r.top) / r.height * 100));
                el.style.left = dragTok.x + '%'; el.style.top = dragTok.y + '%';
            };
            el.onpointerup = async () => {
                const d = dragTok; dragTok = null; el.classList.remove('drag');
                if (!d || d.x === null) return;
                try { const m = tokMaps(); Object.assign(m[currentMapIndex].tokens[d.i], { x: +d.x.toFixed(2), y: +d.y.toFixed(2) }); await saveToks(m); }
                catch (err) { console.error(err); window.showToast('Could not move the token.'); window.renderTokens(); }
            };
        }
        box.appendChild(el);
    });
    const list = document.getElementById('tp-list');
    if (list && isDmRole()) list.innerHTML = toks.map((t, i) => `<li><span>${tokEsc(t.name)}</span><button onclick="window.toggleTokenHidden(${i})" title="Hide or show to players">${t.hidden ? 'Show' : 'Hide'}</button><button onclick="window.removeToken(${i})" aria-label="Remove ${tokEsc(t.name)}">&times;</button></li>`).join('');
};
window.setTokensEnabled = async (on) => { try { await updateDoc(cacheDocRef, { tokensEnabled: !!on }); } catch (e) { console.error(e); window.showToast('Could not change that.'); } };
const pushTokens = async (list) => {
    if (currentMapIndex === null) return window.showToast('Choose a map first.');
    const m = tokMaps(); (m[currentMapIndex].tokens ||= []).push(...list); await saveToks(m);
};
const newTok = (o) => ({ id: 't' + Date.now() + Math.random().toString(36).slice(2, 6), x: 50, y: 50, size: 1, hidden: false, ...o });
window.addTokenFromForm = async () => {
    const name = document.getElementById('tp-name').value.trim(); if (!name) return window.showToast('Give the token a name.');
    await pushTokens([newTok({ name, kind: document.getElementById('tp-kind').value, color: document.getElementById('tp-color').value, size: +document.getElementById('tp-size').value, img: document.getElementById('tp-img').value.trim() })]);
    document.getElementById('tp-name').value = '';
};
window.addPartyTokens = async () => {
    const have = new Set((allMaps[currentMapIndex]?.tokens || []).map(t => t.charId));
    const add = partyChars.filter(c => !have.has(c.id)).map((c, i) => newTok({ name: c.name, kind: 'PC', charId: c.id, owner: c.owner || null, img: /^https:\/\//.test(c.imageSrc || '') ? c.imageSrc : '', x: 45 + i * 4, y: 50 }));
    if (!add.length) return window.showToast('Every hero already has a token here.');
    await pushTokens(add);
};
window.toggleTokenHidden = async (i) => { const m = tokMaps(); const t = m[currentMapIndex].tokens[i]; t.hidden = !t.hidden; await saveToks(m); };
window.removeToken = async (i) => { const m = tokMaps(); m[currentMapIndex].tokens.splice(i, 1); await saveToks(m); };

window.focusPin = (idx) => {
    if (currentMapIndex === null) return;
    activePinIndex = idx;
    window.renderPins();
    window.renderLandmarksList();
    
    const pin = allMaps[currentMapIndex].pins[idx];
    const iconClass = pin.icon || 'fa-solid fa-location-dot';
    const pinColor = pin.color || '#dc2626';
    
    const container = document.getElementById('map-viewport');
    const img = document.getElementById('map-image-display');
    if (img && container) {
        const targetX = (pin.x / 100) * img.offsetWidth;
        const targetY = (pin.y / 100) * img.offsetHeight;
        mapPosX = (container.offsetWidth / 2) - (targetX * mapScale);
        mapPosY = (container.offsetHeight / 2) - (targetY * mapScale);
        window.updateMapTransform();
    }

    document.getElementById('detail-pin-name').textContent = pin.name;
    document.getElementById('detail-pin-author').textContent = `Discovered by: ${pin.author || 'Unknown'}`;
    document.getElementById('detail-pin-desc').innerHTML = (pin.desc || 'No detailed notes/lore available.').replace(/\n/g, '<br>');
    
    const iconEl = document.getElementById('detail-pin-icon');
    iconEl.className = iconClass;
    document.getElementById('detail-pin-icon-wrapper').style.backgroundColor = pinColor;
    
    const canDelete = activeRole === 'dm' || pin.author === currentUser.username;
    document.getElementById('btn-delete-pin').classList.toggle('hidden', !canDelete);

    // Sub-Map & Visibility Controls
    const enterBtn = document.getElementById('btn-enter-location');
    const dmControls = document.getElementById('dm-pin-controls');
    const linkSelect = document.getElementById('pin-map-link-select');
    const visSelect = document.getElementById('pin-vis-select');

    if (pin.linkedMapId) {
        const linkedIdx = allMaps.findIndex(m => m.id === pin.linkedMapId);
        if (linkedIdx !== -1) {
            enterBtn.classList.remove('hidden');
            enterBtn.onclick = () => { window.closePinDetails(); window.selectMap(linkedIdx.toString()); };
        } else { enterBtn.classList.add('hidden'); }
    } else { enterBtn.classList.add('hidden'); }

    if (activeRole === 'dm') {
        dmControls.classList.remove('hidden');
        
        linkSelect.innerHTML = '<option value="">-- No Linked Map --</option>';
        allMaps.forEach((m, i) => {
            if (i !== currentMapIndex) {
                const selected = m.id === pin.linkedMapId ? 'selected' : '';
                linkSelect.innerHTML += `<option value="${m.id}" ${selected}>[${m.type || 'Map'}] ${m.name}</option>`;
            }
        });

        // Load existing visibility
        selectedPinPlayers.clear();
        if (pin.allowedUsers) {
            visSelect.value = 'restricted';
            pin.allowedUsers.forEach(u => selectedPinPlayers.add(u));
        } else {
            visSelect.value = 'public';
        }
        window.updatePinAccessUI();

    } else { dmControls.classList.add('hidden'); }
    
    document.getElementById('pin-details-panel').classList.remove('translate-y-full');
};

window.closePinDetails = () => {
    activePinIndex = null;
    document.getElementById('pin-details-panel').classList.add('translate-y-full');
    window.renderPins();
    window.renderLandmarksList();
};

// --- MAP RENDER: DECORATIONS ---
window.renderDecorations = () => {
    const container = document.getElementById('map-decor-container');
    container.innerHTML = '';
    if (currentMapIndex === null || !layerVis.decor) return;
    
    const decors = allMaps[currentMapIndex].decorations || [];
    decors.forEach((dec, idx) => {
        const el = document.createElement('div');
        el.className = 'map-decor font-heading font-black drop-shadow-md';
        el.style.left = `${dec.x}%`; el.style.top = `${dec.y}%`;
        el.style.color = dec.color;
        el.style.fontSize = `${dec.size}px`;
        
        // DM Permissions (Delete)
        if(activeRole === 'dm') {
            el.style.pointerEvents = 'auto';
            el.style.cursor = 'pointer';
            el.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); window.deleteDecoration(idx); };
            el.title = dec.linkedMapId ? "Left-click to enter. Right-click to remove." : "Right-click to remove.";
        }
        
        // Enter Location logic for linked stamps (Cities/Villages/Ruins)
        if (dec.linkedMapId) {
            el.style.pointerEvents = 'auto';
            el.style.cursor = 'pointer';
            if(activeRole !== 'dm') el.title = "Click to enter location";
            
            el.onclick = (e) => {
                e.stopPropagation();
                if (dragDist > 10) return; // Prevent triggering while panning
                if (confirm("Do you want to enter this location?")) {
                    const targetIdx = allMaps.findIndex(m => m.id === dec.linkedMapId);
                    if (targetIdx !== -1) window.selectMap(targetIdx.toString());
                }
            };
        }
        
        const innerTransform = `scale(${1/mapScale})`;
        if (dec.icon === 'text') {
            el.innerHTML = `<div style="transform: ${innerTransform}; white-space: nowrap;">${dec.text}</div>`;
        } else {
            el.innerHTML = `<i class="${dec.icon}" style="transform: ${innerTransform};"></i>`;
        }
        container.appendChild(el);
    });
};

// --- MAP RENDER: PATHS & BORDERS ---
window.renderPaths = () => {
    const svg = document.getElementById('map-svg-layer');
    svg.innerHTML = '';
    if (currentMapIndex === null || !layerVis.paths) return;

    const img = document.getElementById('map-image-display');
    if(!img) return;

    const paths = allMaps[currentMapIndex].paths || [];
    paths.forEach((p, idx) => {
        if(!p.points || p.points.length < 2) return;
        
        // Convert percentages back to actual pixel coords based on current image size
        const dPath = p.points.map((pt, i) => {
            const px = (pt.x / 100) * img.offsetWidth;
            const py = (pt.y / 100) * img.offsetHeight;
            return (i === 0 ? 'M' : 'L') + ` ${px},${py}`;
        }).join(' ');

        const pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        pathEl.setAttribute('d', dPath);
        pathEl.setAttribute('stroke', p.color || '#000');
        pathEl.setAttribute('stroke-width', p.width || 3);
        pathEl.setAttribute('fill', 'none');
        pathEl.setAttribute('stroke-linejoin', 'round');
        pathEl.setAttribute('stroke-linecap', 'round');
        if (p.dashed) pathEl.setAttribute('stroke-dasharray', '8,8');
        
        pathEl.classList.add('svg-path');
        
        // If DM, allow deletion
        if(activeRole === 'dm') {
            pathEl.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); window.deletePath(idx); };
        } else {
            pathEl.style.pointerEvents = 'none';
        }

        svg.appendChild(pathEl);
    });
};

// --- FOG OF WAR (SHROUD) LOGIC ---
window.renderShrouds = () => {
    const container = document.getElementById('map-shrouds-container');
    container.innerHTML = '';
    if (currentMapIndex === null || !layerVis.shrouds) return;
    
    const shrouds = allMaps[currentMapIndex].shrouds || [];
    shrouds.forEach((s, idx) => {
        const hasAccess = activeRole === 'dm' || (s.allowedUsers && s.allowedUsers.includes(currentUser.username));
        
        if (!hasAccess) {
            const el = document.createElement('div');
            el.className = 'fog-shroud active-shroud';
            el.style.left = `${s.x}%`; el.style.top = `${s.y}%`;
            el.style.width = `${s.radius}vw`; el.style.height = `${s.radius}vw`; 
            container.appendChild(el);
        } else if (activeRole === 'dm') {
            const el = document.createElement('div');
            el.className = 'fog-shroud dm-shroud';
            el.style.left = `${s.x}%`; el.style.top = `${s.y}%`;
            el.style.width = `${s.radius}vw`; el.style.height = `${s.radius}vw`;
            el.onclick = (e) => { e.stopPropagation(); window.openShroudEditor(idx); };
            container.appendChild(el);
        }
    });
};

window.openShroudEditor = (idx) => {
    if (currentMapIndex === null) return;
    activeShroudIndex = idx;
    const shroud = allMaps[currentMapIndex].shrouds[idx];
    
    document.getElementById('shroud-radius-slider').value = shroud.radius;
    document.getElementById('shroud-radius-val').innerText = `${shroud.radius}% Scale`;
    
    selectedShroudPlayers.clear();
    (shroud.allowedUsers || []).forEach(u => selectedShroudPlayers.add(u));
    window.renderShroudPlayerTags();

    document.getElementById('shroud-manager-modal').classList.remove('hidden');
};

window.previewShroudRadius = () => {
    const val = document.getElementById('shroud-radius-slider').value;
    document.getElementById('shroud-radius-val').innerText = `${val}% Scale`;
    
    // Live Visual Update without saving to database yet
    if (activeShroudIndex !== null && currentMapIndex !== null) {
        const container = document.getElementById('map-shrouds-container');
        const shroudEl = container.children[activeShroudIndex];
        if (shroudEl) {
            shroudEl.style.width = `${val}vw`;
            shroudEl.style.height = `${val}vw`;
        }
    }
};

window.renderShroudPlayerTags = () => {
    const container = document.getElementById('shroud-vis-players');
    container.innerHTML = '';
    
    if (allPlayerNames.size === 0) {
        container.innerHTML = '<span class="text-[9px] text-gray-500 italic">No party members found.</span>';
        return;
    }

    allPlayerNames.forEach(player => {
        const el = document.createElement('div');
        el.className = `player-tag ${selectedShroudPlayers.has(player) ? 'selected' : ''}`;
        el.innerText = player;
        el.onclick = () => {
            if (selectedShroudPlayers.has(player)) selectedShroudPlayers.delete(player);
            else selectedShroudPlayers.add(player);
            el.classList.toggle('selected');
        };
        container.appendChild(el);
    });
};

window.saveActiveShroud = async () => {
    if (activeShroudIndex === null || currentMapIndex === null) return;
    
    const radius = parseInt(document.getElementById('shroud-radius-slider').value);
    const mapsCopy = [...allMaps];
    
    mapsCopy[currentMapIndex].shrouds[activeShroudIndex].radius = radius;
    mapsCopy[currentMapIndex].shrouds[activeShroudIndex].allowedUsers = Array.from(selectedShroudPlayers);
    
    try {
        await updateDoc(cacheDocRef, { maps: mapsCopy });
    } catch (err) {
        console.error("Sync error:", err);
        window.showToast("Failed to save shroud visibility.");
    } finally {
        window.closeShroudModal();
    }
};

window.deleteActiveShroud = async () => {
    if (activeShroudIndex === null || currentMapIndex === null) return;
    const mapsCopy = [...allMaps];
    mapsCopy[currentMapIndex].shrouds.splice(activeShroudIndex, 1);
    
    try {
        await updateDoc(cacheDocRef, { maps: mapsCopy });
    } catch (err) {
        console.error("Sync error:", err);
    } finally {
        window.closeShroudModal();
    }
};

window.closeShroudModal = () => {
    activeShroudIndex = null;
    document.getElementById('shroud-manager-modal').classList.add('hidden');
    window.renderShrouds();
};

// --- MAP ZOOMING & PANNING ---
window.resetMap = () => { mapScale = 1; mapPosX = 0; mapPosY = 0; window.updateMapTransform(); };

window.zoomMap = (factor) => { 
    const newScale = Math.min(10, Math.max(0.3, mapScale * factor)); 
    const viewport = document.getElementById('map-viewport');
    if(!viewport) return;

    // Zoom towards the center of the viewport
    const cx = viewport.offsetWidth / 2;
    const cy = viewport.offsetHeight / 2;
    
    mapPosX = cx - (cx - mapPosX) * (newScale / mapScale);
    mapPosY = cy - (cy - mapPosY) * (newScale / mapScale);
    mapScale = newScale;
    
    window.updateMapTransform(); 
};

window.updateMapTransform = () => { 
    const container = document.getElementById('map-canvas-container');
    if (container) container.style.transform = `translate(${mapPosX}px, ${mapPosY}px) scale(${mapScale})`; 
    
    // Inverse scale pins and decor to keep them legible
    document.querySelectorAll('.map-pin-inner, .map-token-inner, .map-decor > div, .map-decor > i').forEach(p => { p.style.transform = `scale(${1/mapScale})`; });
    
    // Adjust SVG stroke widths based on zoom
    document.querySelectorAll('.svg-path').forEach(p => {
        const originalW = parseFloat(p.getAttribute('data-orig-w') || p.getAttribute('stroke-width') || 3);
        p.setAttribute('data-orig-w', originalW);
        p.setAttribute('stroke-width', originalW / mapScale);
    });
};

const viewportElement = document.getElementById('map-viewport');
if (viewportElement) {
    // Desktop Double Click (Optional fallback for Ping)
    viewportElement.ondblclick = (e) => {
        if (currentTool === 'pan' || currentTool === 'ping') triggerPing(e.clientX, e.clientY);
    };

    // Safely reset dragDist strictly on every interaction start
    viewportElement.onmousedown = (e) => { 
        dragDist = 0; // Essential reset
        if (currentTool !== 'pan' && currentTool !== 'shroud') return;
        if (e.target.closest('.map-controls') || e.target.closest('.map-pin') || e.target.closest('.map-token') || e.target.closest('.dm-shroud') || e.target.closest('.dm-builder-toolbar')) return;
        
        isPanning = true; 
        startX = e.clientX - mapPosX; startY = e.clientY - mapPosY; 
        lastMouseX = e.clientX; lastMouseY = e.clientY;
    };
    
    viewportElement.addEventListener('touchstart', (e) => { 
        dragDist = 0; // Essential reset
        if (currentTool !== 'pan' && currentTool !== 'shroud') return;
        if (e.target.closest('.map-controls') || e.target.closest('.map-pin') || e.target.closest('.map-token') || e.target.closest('.dm-shroud') || e.target.closest('.dm-builder-toolbar')) return;
        
        isPanning = true; 
        const t = e.touches[0]; startX = t.clientX - mapPosX; startY = t.clientY - mapPosY; 
        lastMouseX = t.clientX; lastMouseY = t.clientY;
    });

    // Safely attach global move/up handlers
    window.addEventListener('mousemove', (e) => { 
        if (!isPanning) return; 
        dragDist += Math.abs(e.clientX - lastMouseX) + Math.abs(e.clientY - lastMouseY);
        lastMouseX = e.clientX; lastMouseY = e.clientY;
        mapPosX = e.clientX - startX; mapPosY = e.clientY - startY; 
        window.updateMapTransform(); 
    });

    window.addEventListener('touchmove', (e) => { 
        if (!isPanning) return; 
        const t = e.touches[0]; 
        dragDist += Math.abs(t.clientX - lastMouseX) + Math.abs(t.clientY - lastMouseY);
        lastMouseX = t.clientX; lastMouseY = t.clientY;
        mapPosX = t.clientX - startX; mapPosY = t.clientY - startY; 
        window.updateMapTransform(); 
    });

    window.addEventListener('mouseup', () => isPanning = false);
    window.addEventListener('touchend', () => isPanning = false);

    viewportElement.onwheel = (e) => {
        if(e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.1 : 0.9;
            const newScale = Math.min(10, Math.max(0.3, mapScale * factor));
            
            // Zoom towards the mouse pointer
            const rect = viewportElement.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            
            mapPosX = mx - (mx - mapPosX) * (newScale / mapScale);
            mapPosY = my - (my - mapPosY) * (newScale / mapScale);
            mapScale = newScale;
            
            window.updateMapTransform();
        }
    };
    
    // Drawing Live Preview
    viewportElement.addEventListener('mousemove', (e) => {
        if(currentTool === 'draw' && isDrawing && currentPathPoints.length > 0) {
            const img = document.getElementById('map-image-display');
            if(!img) return;
            
            const rect = img.getBoundingClientRect();
            const rawX = (e.clientX - rect.left) / mapScale;
            const rawY = (e.clientY - rect.top) / mapScale;

            let tempLine = document.getElementById('drawing-temp-line');
            if(!tempLine) {
                tempLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                tempLine.id = 'drawing-temp-line';
                tempLine.classList.add('pending-line');
                document.getElementById('map-svg-layer').appendChild(tempLine);
            }
            
            const lastPt = currentPathPoints[currentPathPoints.length - 1];
            const lastPx = (lastPt.x / 100) * img.offsetWidth;
            const lastPy = (lastPt.y / 100) * img.offsetHeight;

            tempLine.setAttribute('x1', lastPx);
            tempLine.setAttribute('y1', lastPy);
            tempLine.setAttribute('x2', rawX);
            tempLine.setAttribute('y2', rawY);
            
            // Fix line bloating when zoomed
            tempLine.setAttribute('stroke-width', (drawStyle.width || 3) / mapScale);
        }
    });

    // Right-click to finish drawing
    viewportElement.oncontextmenu = async (e) => {
        if (currentTool === 'draw' && isDrawing) {
            e.preventDefault();
            await window.finishDrawing();
        }
    };

    // Handle Map Clicks based on Current Tool
    viewportElement.onclick = async (e) => {
        if (dragDist > 10 || currentMapIndex === null) return;
        
        // Ignore clicks on toolbars
        if (e.target.closest('.dm-builder-toolbar') || e.target.closest('.map-controls')) return;

        // Intercept Ping tool immediately
        if (currentTool === 'ping') {
            triggerPing(e.clientX, e.clientY);
            return;
        }

        const img = document.getElementById('map-image-display');
        if(e.target !== img && e.target.tagName !== 'svg' && e.target.tagName !== 'path' && e.target.id !== 'map-viewport') return;
        
        const rect = img.getBoundingClientRect();
        const rawX = (e.clientX - rect.left) / mapScale;
        const rawY = (e.clientY - rect.top) / mapScale;
        
        const xPct = (rawX / img.offsetWidth) * 100;
        const yPct = (rawY / img.offsetHeight) * 100;
        
        if (xPct < 0 || xPct > 100 || yPct < 0 || yPct > 100) return;

        const mapsCopy = [...allMaps];

        if (currentTool === 'pin') {
            pendingPinCoords = { x: xPct, y: yPct };
            document.getElementById('new-pin-name').value = '';
            document.getElementById('new-pin-desc').value = '';
            document.getElementById('new-pin-icon').value = 'fa-solid fa-location-dot';
            document.getElementById('new-pin-color').value = '#dc2626';
            document.getElementById('new-pin-color').style.color = '#dc2626';
            document.getElementById('new-pin-modal').classList.remove('hidden');
            window.setTool('pan'); 
        } 
        else if (currentTool === 'stamp') {
            // INSTANT STAMP PLACEMENT (No Modal Interrupt)
            const iconType = document.getElementById('panel-stamp-icon').value;
            const color = document.getElementById('panel-stamp-color').value;
            const size = parseInt(document.getElementById('panel-stamp-size').value);
            const text = document.getElementById('panel-stamp-custom').value.trim();

            if (iconType === 'text' && !text) return window.showToast("Custom text cannot be empty.");

            if (!mapsCopy[currentMapIndex].decorations) mapsCopy[currentMapIndex].decorations = [];
            
            const newId = crypto.randomUUID();
            let linkedMapId = null;

            // Auto-generate a linked map for Cities, Villages, and Ruins
            if (['fa-solid fa-house', 'fa-solid fa-city', 'fa-solid fa-dungeon'].includes(iconType)) {
                linkedMapId = crypto.randomUUID();
                let mapTypeName = "Village";
                if (iconType === 'fa-solid fa-city') mapTypeName = "City";
                if (iconType === 'fa-solid fa-dungeon') mapTypeName = "Dungeon";
                
                // Push a new empty placeholder map into the database
                mapsCopy.push({
                    id: linkedMapId,
                    name: `New ${mapTypeName}`,
                    description: `An unexplored ${mapTypeName.toLowerCase()} location...`,
                    type: mapTypeName,
                    src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1200' height='800'%3E%3Crect width='100%25' height='100%25' fill='%23d8cba7'/%3E%3Ctext x='50%25' y='50%25' font-family='serif' font-size='32' fill='%237a1b1b' text-anchor='middle'%3EUncharted Territory (Edit Metadata to Upload Image)%3C/text%3E%3C/svg%3E",
                    pins: [], shrouds: [], decorations: [], paths: [], legendItems: [], scale: ""
                });
            }

            mapsCopy[currentMapIndex].decorations.push({
                id: newId, x: xPct, y: yPct, icon: iconType, color: color, size: size,
                text: iconType === 'text' ? text : null,
                linkedMapId: linkedMapId // Store the link
            });

            localUndoStack.push({ type: 'decor', mapIndex: currentMapIndex, id: newId });

            await updateDoc(cacheDocRef, { maps: mapsCopy });
            window.renderDecorations();
            window.renderLandmarksList(); // <--- Added to refresh list
        }
        else if (currentTool === 'shroud') {
            // INSTANT SHROUD PLACEMENT
            if (!mapsCopy[currentMapIndex].shrouds) mapsCopy[currentMapIndex].shrouds = [];
            mapsCopy[currentMapIndex].shrouds.push({ id: crypto.randomUUID(), x: xPct, y: yPct, radius: 15, allowedUsers: [] });
            await updateDoc(cacheDocRef, { maps: mapsCopy });
            window.renderShrouds();
        }
        else if (currentTool === 'draw') {
            isDrawing = true;
            currentPathPoints.push({ x: xPct, y: yPct });
            
            // Draw intermediate point to give feedback
            if (currentPathPoints.length === 1) {
                window.showToast("Point placed. Click again to continue line. Right-click to finish.");
            }
        }
    };
}

// --- DM: UNDO ACTION (Ctrl+Z) ---
window.undoLastAction = async () => {
    if (activeRole !== 'dm' || localUndoStack.length === 0 || currentMapIndex === null) {
        return window.showToast("Nothing to undo.");
    }
    const action = localUndoStack.pop();
    const mapsCopy = [...allMaps];
    
    if (action.type === 'decor' && mapsCopy[action.mapIndex].decorations) {
        mapsCopy[action.mapIndex].decorations = mapsCopy[action.mapIndex].decorations.filter(d => d.id !== action.id);
        window.showToast("Stamp Undone.");
    } else if (action.type === 'path' && mapsCopy[action.mapIndex].paths) {
        mapsCopy[action.mapIndex].paths = mapsCopy[action.mapIndex].paths.filter(p => p.id !== action.id);
        window.showToast("Drawing Undone.");
    }
    
    await updateDoc(cacheDocRef, { maps: mapsCopy });
    window.renderDecorations(); 
    window.renderPaths();
    window.renderLandmarksList(); // <--- Added to refresh list
};

document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        // Prevent triggering while typing in inputs
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        e.preventDefault();
        window.undoLastAction();
    }
});

// --- DM BUILDER TOOLS LOGIC ---
window.setTool = (toolName) => {
    currentTool = toolName;
    
    // Reset UI
    document.querySelectorAll('.dm-tool-btn').forEach(b => b.classList.remove('active-tool'));
    document.getElementById(`tool-${toolName}`)?.classList.add('active-tool');
    document.getElementById('map-viewport').classList.toggle('tool-mode-active', toolName !== 'pan');
    
    // Close sub-panels if changing main tool
    if (toolName !== 'draw') document.getElementById('draw-panel').classList.add('hidden');
    if (toolName !== 'stamp') document.getElementById('stamp-panel').classList.add('hidden');

    // Handle drawing cancellation
    if (toolName !== 'draw' && isDrawing) window.finishDrawing();

    // Toast feedback
    if (toolName === 'pan') window.showToast("Pan & Zoom Mode");
    if (toolName === 'ping') window.showToast("Click map to Ping.");
    if (toolName === 'pin') window.showToast("Click map to drop a Lore Pin.");
    if (toolName === 'shroud') window.showToast("Click map to drop a Fog Shroud.");
    if (toolName === 'stamp') window.showToast("Click map to place a decoration stamp.");
    if (toolName === 'draw') window.showToast("Click map to start drawing. Right-click to finish.");
};

window.toggleSubTools = (panelId) => {
    const panel = document.getElementById(panelId);
    const isHidden = panel.classList.contains('hidden');
    
    // Close all
    document.getElementById('draw-panel').classList.add('hidden');
    document.getElementById('stamp-panel').classList.add('hidden');
    
    if (isHidden) {
        panel.classList.remove('hidden');
        if(panelId === 'draw-panel') window.setTool('draw');
        if(panelId === 'stamp-panel') window.setTool('stamp');
    }
};

window.setDrawStyle = (preset) => {
    if (preset === 'road') drawStyle = { type: 'road', color: '#8b5a2b', width: 4, dashed: true };
    if (preset === 'river') drawStyle = { type: 'river', color: '#3b82f6', width: 3, dashed: false };
    if (preset === 'border') drawStyle = { type: 'border', color: '#dc2626', width: 5, dashed: true };
    window.showToast(`Draw Style: ${preset.toUpperCase()}`);
    document.getElementById('draw-panel').classList.add('hidden');
};

window.finishDrawing = async () => {
    isDrawing = false;
    const temp = document.getElementById('drawing-temp-line');
    if (temp) temp.remove();

    if (currentPathPoints.length > 1) {
        const mapsCopy = [...allMaps];
        if (!mapsCopy[currentMapIndex].paths) mapsCopy[currentMapIndex].paths = [];
        
        const newId = crypto.randomUUID();
        mapsCopy[currentMapIndex].paths.push({
            id: newId,
            points: currentPathPoints,
            type: drawStyle.type,
            color: drawStyle.color,
            width: drawStyle.width,
            dashed: drawStyle.dashed
        });

        localUndoStack.push({ type: 'path', mapIndex: currentMapIndex, id: newId });

        await updateDoc(cacheDocRef, { maps: mapsCopy });
        window.renderPaths();
    }
    currentPathPoints = [];
};

// Deletion functions for Stamps and Paths
window.deleteDecoration = async (idx) => {
    if (currentMapIndex === null || activeRole !== 'dm') return;
    const mapsCopy = [...allMaps];
    mapsCopy[currentMapIndex].decorations.splice(idx, 1);
    await updateDoc(cacheDocRef, { maps: mapsCopy });
    window.renderDecorations();
    window.renderLandmarksList(); // <--- Added to refresh list
};

window.deletePath = async (idx) => {
    if (currentMapIndex === null || activeRole !== 'dm') return;
    const mapsCopy = [...allMaps];
    mapsCopy[currentMapIndex].paths.splice(idx, 1);
    await updateDoc(cacheDocRef, { maps: mapsCopy });
    window.renderPaths();
};

// --- PIN CREATION (Lore/Landmark) ---
window.cancelPin = () => { pendingPinCoords = null; document.getElementById('new-pin-modal').classList.add('hidden'); };

window.savePin = async () => {
    const name = document.getElementById('new-pin-name').value.trim();
    const desc = document.getElementById('new-pin-desc').value.trim();
    const icon = document.getElementById('new-pin-icon').value;
    const color = document.getElementById('new-pin-color').value;

    if (!name || !pendingPinCoords) return window.showToast("Landmark needs a name.");

    const mapsCopy = [...allMaps];
    if (!mapsCopy[currentMapIndex].pins) mapsCopy[currentMapIndex].pins = [];
    
    mapsCopy[currentMapIndex].pins.push({
        x: pendingPinCoords.x, y: pendingPinCoords.y,
        name: name, desc: desc, icon: icon, color: color,
        author: currentUser.username, id: crypto.randomUUID(),
        allowedUsers: null // public
    });

    await updateDoc(cacheDocRef, { maps: mapsCopy });
    document.getElementById('new-pin-modal').classList.add('hidden');
    pendingPinCoords = null;
};

// --- DM: PIN VISIBILITY MANAGER ---
window.updatePinAccessUI = () => {
    const mode = document.getElementById('pin-vis-select').value;
    const container = document.getElementById('pin-vis-players');
    
    if (mode === 'public') {
        container.classList.add('hidden');
    } else {
        container.classList.remove('hidden');
        container.innerHTML = '';
        if (allPlayerNames.size === 0) container.innerHTML = '<span class="text-[8px] text-gray-500 italic">No party members.</span>';
        
        allPlayerNames.forEach(player => {
            const el = document.createElement('div');
            el.className = `player-tag ${selectedPinPlayers.has(player) ? 'selected' : ''}`;
            el.innerText = player;
            el.onclick = () => {
                if (selectedPinPlayers.has(player)) selectedPinPlayers.delete(player);
                else selectedPinPlayers.add(player);
                el.classList.toggle('selected');
            };
            container.appendChild(el);
        });
    }
};

window.savePinVisibility = async () => {
    if (activePinIndex === null || currentMapIndex === null) return;
    const mode = document.getElementById('pin-vis-select').value;
    const mapsCopy = [...allMaps];
    
    if (mode === 'public') { mapsCopy[currentMapIndex].pins[activePinIndex].allowedUsers = null; } 
    else { mapsCopy[currentMapIndex].pins[activePinIndex].allowedUsers = Array.from(selectedPinPlayers); }
    
    await updateDoc(cacheDocRef, { maps: mapsCopy });
    window.showToast("Pin Visibility Updated.");
    window.focusPin(activePinIndex); // Refresh view
};

window.linkMapToPin = async (mapId) => {
    if (activePinIndex === null || currentMapIndex === null) return;
    const mapsCopy = [...allMaps];
    mapsCopy[currentMapIndex].pins[activePinIndex].linkedMapId = mapId;
    await updateDoc(cacheDocRef, { maps: mapsCopy });
    window.showToast("Sub-map linked to landmark.");
    window.focusPin(activePinIndex);
};

// --- DM: MAP KEY & LEGEND MANAGER ---
window.openLegendManager = () => {
    if (currentMapIndex === null) return window.showToast("Select a map first.");
    const mapData = allMaps[currentMapIndex];
    
    document.getElementById('dm-map-scale').value = mapData.scale || '';
    window.toggleLegendInputs();
    window.renderDMLegendList();
    
    document.getElementById('legend-manager-modal').classList.remove('hidden');
};

window.toggleLegendInputs = () => {
    const type = document.getElementById('legend-add-type').value;
    document.getElementById('legend-input-icon').classList.toggle('hidden', type !== 'icon');
    document.getElementById('legend-input-color').classList.toggle('hidden', type !== 'color');
    document.getElementById('legend-input-line').classList.toggle('hidden', type !== 'line');
};

window.renderDMLegendList = () => {
    const list = document.getElementById('dm-legend-list');
    list.innerHTML = '';
    
    const items = allMaps[currentMapIndex].legendItems || [];
    if (items.length === 0) {
        list.innerHTML = `<p class="text-xs text-gray-500 italic p-2 font-serif">No legend items configured.</p>`;
        return;
    }

    items.forEach((item, idx) => {
        const el = document.createElement('div');
        el.className = "flex justify-between items-center bg-black/40 p-2 rounded border border-gray-600";
        
        let visual = '';
        if (item.type === 'icon') visual = `<i class="${item.value} text-gold w-6 text-center"></i>`;
        if (item.type === 'color') visual = `<div class="w-4 h-4 rounded-sm border border-gray-400" style="background-color: ${item.value}"></div>`;
        if (item.type === 'line') {
            const style = item.isDashed ? 'dashed' : 'solid';
            visual = `<div class="w-6 h-0 border-t-[3px]" style="border-top-color: ${item.value}; border-top-style: ${style};"></div>`;
        }

        el.innerHTML = `
            <div class="flex items-center gap-3">
                ${visual}
                <span class="text-xs font-bold text-gray-200">${item.label}</span>
            </div>
            <button onclick="window.deleteLegendItem(${idx})" class="text-blood hover:text-red-400 p-1"><i class="fa-solid fa-trash-can"></i></button>
        `;
        list.appendChild(el);
    });
};

window.saveMapScale = async () => {
    if (currentMapIndex === null) return;
    const scale = document.getElementById('dm-map-scale').value.trim();
    const mapsCopy = [...allMaps];
    mapsCopy[currentMapIndex].scale = scale;
    
    await updateDoc(cacheDocRef, { maps: mapsCopy });
    window.showToast("Map scale saved.");
};

window.addLegendItem = async () => {
    if (currentMapIndex === null) return;
    const label = document.getElementById('legend-add-label').value.trim();
    if (!label) return window.showToast("Legend entry requires a label.");

    const type = document.getElementById('legend-add-type').value;
    let value = '';
    let isDashed = false;

    if (type === 'icon') value = document.getElementById('legend-add-icon-val').value;
    if (type === 'color') value = document.getElementById('legend-add-color-val').value;
    if (type === 'line') {
        value = document.getElementById('legend-add-line-color').value;
        isDashed = document.getElementById('legend-add-line-dashed').checked;
    }

    const newItem = { id: crypto.randomUUID(), type, value, label, isDashed };
    
    const mapsCopy = [...allMaps];
    if (!mapsCopy[currentMapIndex].legendItems) mapsCopy[currentMapIndex].legendItems = [];
    mapsCopy[currentMapIndex].legendItems.push(newItem);

    await updateDoc(cacheDocRef, { maps: mapsCopy });
    document.getElementById('legend-add-label').value = ''; // Reset
    window.renderDMLegendList(); // Update UI in modal instantly
};

window.deleteLegendItem = async (idx) => {
    if (currentMapIndex === null) return;
    const mapsCopy = [...allMaps];
    mapsCopy[currentMapIndex].legendItems.splice(idx, 1);
    
    await updateDoc(cacheDocRef, { maps: mapsCopy });
    window.renderDMLegendList();
};

// --- MAP CREATION & METADATA (DM) WITH FIREBASE STORAGE ---
window.openNewMapModal = () => {
    document.getElementById('new-map-name').value = '';
    document.getElementById('new-map-desc').value = '';
    document.getElementById('new-map-type').value = 'Region';
    document.getElementById('new-map-url').value = '';
    document.getElementById('new-map-file').value = '';
    document.getElementById('new-map-modal').classList.remove('hidden');
};

window.saveNewMap = async () => {
    const btn = document.getElementById('btn-save-new-map');
    const name = document.getElementById('new-map-name').value.trim();
    const desc = document.getElementById('new-map-desc').value.trim();
    const type = document.getElementById('new-map-type').value;
    const url = document.getElementById('new-map-url').value.trim();
    const fileInput = document.getElementById('new-map-file');
    
    if (!name) return window.showToast("Map Name is required.");

    const finalizeSave = async (imgSrc) => {
        btn.innerText = "Saving..."; btn.disabled = true;
        const newMap = {
            id: crypto.randomUUID(), name: name, description: desc, type: type,
            src: imgSrc, pins: [], shrouds: [], decorations: [], paths: [], legendItems: [], scale: ""
        };
        try {
            await updateDoc(cacheDocRef, { maps: [...allMaps, newMap] }); 
            window.showToast("Map Successfully Charted!");
            document.getElementById('new-map-modal').classList.add('hidden');
        } catch (e) { 
            console.error(e);
            window.showToast("Failed to save map data."); 
        } 
        finally { btn.innerText = "Create Map"; btn.disabled = false; }
    };

    if (fileInput.files && fileInput.files[0]) {
        btn.innerText = "Processing..."; btn.disabled = true;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const img = new Image();
            img.onload = () => {
                // Downsize the image for performance
                const canvas = document.createElement('canvas'); const maxDim = 2000;
                let w = img.width, h = img.height;
                if (w > maxDim || h > maxDim) { const r = maxDim / Math.max(w, h); w *= r; h *= r; }
                canvas.width = w; canvas.height = h;
                canvas.getContext('2d').drawImage(img, 0, 0, w, h);
                
                // Convert canvas to a lightweight Blob instead of heavy Base64
                canvas.toBlob(async (blob) => {
                    if (!blob) {
                        btn.innerText = "Create Map"; btn.disabled = false;
                        return window.showToast("Error processing image.");
                    }
                    try {
                        btn.innerText = "Uploading...";
                        // Upload blob to Firebase Storage Bucket
                        const fileName = `maps/${appId}/${crypto.randomUUID()}.jpg`;
                        const storageRef = ref(storage, fileName);
                        await uploadBytes(storageRef, blob);
                        
                        // Grab secure URL to save in Firestore
                        const downloadUrl = await getDownloadURL(storageRef);
                        finalizeSave(downloadUrl);
                    } catch (uploadError) {
                        console.error("Storage upload error:", uploadError);
                        window.showToast("Failed to upload image. Check Firebase Storage rules.");
                        btn.innerText = "Create Map"; btn.disabled = false;
                    }
                }, 'image/jpeg', 0.8);
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(fileInput.files[0]);
    } else if (url) { finalizeSave(url); } 
    else { window.showToast("You must provide an Image Link or Local File."); }
};

window.openEditMapModal = () => {
    if(currentMapIndex === null) return window.showToast("Select a map first.");
    const m = allMaps[currentMapIndex];
    document.getElementById('edit-map-name').value = m.name || '';
    document.getElementById('edit-map-desc').value = m.description || '';
    document.getElementById('edit-map-type').value = m.type || 'Region';
    document.getElementById('edit-map-modal').classList.remove('hidden');
};

window.saveMapDetails = async () => {
    if(currentMapIndex === null) return;
    const btn = document.querySelector('#edit-map-modal .fantasy-btn');
    btn.innerText = "Saving..."; btn.disabled = true;

    const finalizeEditSave = async (imgSrc) => {
        const mapsCopy = [...allMaps];
        mapsCopy[currentMapIndex].name = document.getElementById('edit-map-name').value.trim();
        mapsCopy[currentMapIndex].description = document.getElementById('edit-map-desc').value.trim();
        mapsCopy[currentMapIndex].type = document.getElementById('edit-map-type').value;
        if (imgSrc) mapsCopy[currentMapIndex].src = imgSrc;
        
        await updateDoc(cacheDocRef, { maps: mapsCopy });
        document.getElementById('edit-map-modal').classList.add('hidden');
        btn.innerText = "Save Details"; btn.disabled = false;
        
        document.getElementById('edit-map-url').value = '';
        document.getElementById('edit-map-file').value = '';
    };

    const url = document.getElementById('edit-map-url').value.trim();
    const fileInput = document.getElementById('edit-map-file');
    
    if (fileInput.files && fileInput.files[0]) {
        btn.innerText = "Uploading...";
        const reader = new FileReader();
        reader.onload = (ev) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas'); const maxDim = 2000;
                let w = img.width, h = img.height;
                if (w > maxDim || h > maxDim) { const r = maxDim / Math.max(w, h); w *= r; h *= r; }
                canvas.width = w; canvas.height = h;
                canvas.getContext('2d').drawImage(img, 0, 0, w, h);
                canvas.toBlob(async (blob) => {
                    if (!blob) {
                        btn.innerText = "Save Details"; btn.disabled = false;
                        return window.showToast("Error processing image.");
                    }
                    try {
                        const fileName = `maps/${appId}/${crypto.randomUUID()}.jpg`;
                        const storageRef = ref(storage, fileName);
                        await uploadBytes(storageRef, blob);
                        const downloadUrl = await getDownloadURL(storageRef);
                        finalizeEditSave(downloadUrl);
                    } catch (err) {
                        console.error(err);
                        window.showToast("Failed to upload image.");
                        btn.innerText = "Save Details"; btn.disabled = false;
                    }
                }, 'image/jpeg', 0.8);
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(fileInput.files[0]);
    } else if (url) {
        finalizeEditSave(url);
    } else {
        finalizeEditSave(null);
    }
};

window.deleteCurrentMap = async () => {
    if(currentMapIndex === null) return;
    if (!confirm(`Burn the map "${allMaps[currentMapIndex].name}" to ashes? This cannot be undone.`)) return;
    
    document.getElementById('edit-map-modal').classList.add('hidden');

    const canvasContainer = document.getElementById('map-canvas-container');
    const burnOverlay = document.getElementById('burn-overlay');
    
    // Trigger Map Burning Animation
    if (canvasContainer && burnOverlay) {
        canvasContainer.classList.add('burn-animation');
        burnOverlay.classList.add('burn-overlay-active');
        
        // Wait 1.5s for the CSS animation to complete
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        // Reset classes
        canvasContainer.classList.remove('burn-animation');
        burnOverlay.classList.remove('burn-overlay-active');
    }

    const mapsCopy = [...allMaps]; mapsCopy.splice(currentMapIndex, 1);
    await updateDoc(cacheDocRef, { maps: mapsCopy });
    window.clearMapDisplay();
};

// --- DM: DRAG AND DROP FILE UPLOAD ---
let dragCounter = 0;
document.addEventListener('dragenter', (e) => {
    if (activeRole !== 'dm') return;
    e.preventDefault();
    dragCounter++;
    const overlay = document.getElementById('drag-drop-overlay');
    if (overlay) overlay.classList.add('drag-active');
});
document.addEventListener('dragleave', (e) => {
    if (activeRole !== 'dm') return;
    e.preventDefault();
    dragCounter--;
    const overlay = document.getElementById('drag-drop-overlay');
    if (dragCounter === 0 && overlay) overlay.classList.remove('drag-active');
});
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
    if (activeRole !== 'dm') return;
    e.preventDefault();
    dragCounter = 0;
    const overlay = document.getElementById('drag-drop-overlay');
    if (overlay) overlay.classList.remove('drag-active');
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        const file = e.dataTransfer.files[0];
        if (file.type.startsWith('image/')) {
            window.openNewMapModal();
            // Assign file to the input manually
            const fileInput = document.getElementById('new-map-file');
            if (fileInput) {
                const dataTransfer = new DataTransfer();
                dataTransfer.items.add(file);
                fileInput.files = dataTransfer.files;
                
                // Auto-fill map name using the filename (minus the extension)
                const defaultName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");
                document.getElementById('new-map-name').value = defaultName.charAt(0).toUpperCase() + defaultName.slice(1);
                window.showToast("Map image recognized! Set classification to save.");
            }
        }
    }
});

// --- AUTH & INIT ---
const initAuth = async () => {
    if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
        try {
            await signInWithCustomToken(auth, __initial_auth_token);
        } catch (tokenErr) {
            console.warn("Custom token failed:", tokenErr);
        }
    }
};
initAuth();

// --- GLOBAL AUTHENTICATION SYNC --- 
onAuthStateChanged(auth, async (u) => { 
    if (!u) { 
        try { window.location.href = "index.html"; } catch(e) { 
            const intro = document.getElementById('intro-animation');
            if(intro) {
                intro.innerHTML = `<div class="flex flex-col items-center"><i class="fa-solid fa-triangle-exclamation text-6xl text-blood mb-6"></i><h2 class="font-heading text-2xl text-blood mb-4">Authentication Required</h2><button onclick="window.location.href='index.html'" class="fantasy-btn px-6 py-2 rounded text-xs shadow-lg mt-2">Return to Login</button></div>`; 
            }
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
                    const titleEls = [document.getElementById('main-campaign-title')]; 
                    titleEls.forEach(el => { if(el) el.innerText = campDoc.data().name; }); 
                    document.title = `${campDoc.data().name} - Cartography`; 
                } 
            } catch (err) { 
                console.warn("Could not read campaign info:", err); 
            } 
        } 

        document.getElementById('user-display-name').innerText = currentUser.username; 
        
        // DM UI Features specific to MAPS
        if (activeRole === 'dm' || activeRole === 'admin') {
            const dmMapControls = document.getElementById('dm-map-controls');
            if (dmMapControls) dmMapControls.classList.remove('hidden');

            const dmBuilderTools = document.getElementById('dm-builder-tools');
            if (dmBuilderTools) dmBuilderTools.classList.remove('hidden');

            const mapForgeBtn = document.getElementById('nav-map-forge');
            if (mapForgeBtn) mapForgeBtn.classList.remove('hidden');
        } 

        // --- Trigger Cinematic Unroll Intro ---
        const introAnimation = document.getElementById('intro-animation');
        const unrollingMap = document.getElementById('unrolling-map');
        if (introAnimation && unrollingMap) {
            unrollingMap.classList.add('animate-unroll');
            
            // Wait for the 1.5s unroll animation + slight delay, then fade out the wrapper
            setTimeout(() => {
                introAnimation.classList.add('fade-out-intro');
                
                // Remove entirely from DOM so it doesn't block clicks
                setTimeout(() => introAnimation.remove(), 800); 
            }, 2000); 
        } else {
            // fallback if someone removed the intro block
            const initialLoading = document.getElementById('initial-loading');
            if (initialLoading) initialLoading.classList.add('hidden');
        }
         
        const dashboard = document.getElementById('dashboard-screen'); 
        if(dashboard) { 
            dashboard.classList.remove('hidden', 'hidden-view'); 
        } 

        // Pull Party Member names for permission checkboxes
        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), (s) => {
            allPlayerNames.clear();
            s.docs.forEach(d => { const owner = d.data().owner; if (owner) allPlayerNames.add(owner); });
            partyChars = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.type === 'PC' && !c.isDeleted && c.status !== 'dead');
        });

        // Initialize Database Connections 
        try { 
            const snap = await getDoc(cacheDocRef); 
            if (!snap.exists()) await setDoc(cacheDocRef, { maps: [], items: [], capacity: 30, log: [], bagType: "satchel" }); 
        } catch (err) { 
            console.warn("Initialization error for maps:", err); 
        } 
         
        // Data listener for MAPS
        onSnapshot(cacheDocRef, (d) => {  
            if (d.exists()) {  
                const data = d.data();
                
                // --- Ping Listener ---
                if (data.activePing && currentMapIndex !== null) {
                    if (data.activePing.mapIndex === currentMapIndex && (Date.now() - data.activePing.timestamp < 10000)) {
                        window.showPing(data.activePing.x, data.activePing.y, data.activePing.user);
                    }
                }

                tokensEnabled = !!data.tokensEnabled;
                // Handle legacy Map format if present
                if(data.mapSrc && (!data.maps || data.maps.length === 0)) {
                    allMaps = [{ name: 'World Map', src: data.mapSrc, pins: data.pins || [], decorations: [], paths: [], shrouds: [], legendItems: [], scale: "", id: 'legacy' }];
                } else {
                    allMaps = data.maps || [];
                }

                // Populate selector with grouped <optgroup> tags
                const selector = document.getElementById('map-selector');
                if (selector) {
                    const currentSelection = selector.value; // Store current value
                    selector.innerHTML = allMaps.length > 0 ? '' : '<option value="">-- No Maps Found --</option>';
                    
                    if (allMaps.length > 0) {
                        const groupedMaps = {};
                        allMaps.forEach((m, idx) => {
                            const typeName = m.type || 'Uncharted Regions';
                            if (!groupedMaps[typeName]) groupedMaps[typeName] = [];
                            groupedMaps[typeName].push({ ...m, originalIndex: idx });
                        });

                        for (const [groupName, maps] of Object.entries(groupedMaps)) {
                            const optgroup = document.createElement('optgroup');
                            optgroup.label = `${groupName}s`;
                            maps.forEach(m => {
                                const opt = document.createElement('option');
                                opt.value = m.originalIndex;
                                opt.textContent = m.name;
                                optgroup.appendChild(opt);
                            });
                            selector.appendChild(optgroup);
                        }
                        
                        // Restore selection to prevent flickering if nothing changed fundamentally
                        if (currentSelection && currentMapIndex !== null) {
                            selector.value = currentSelection;
                        }
                    }
                }

                // Maintain active map state
                if (allMaps.length > 0) {
                    if (currentMapIndex === null || currentMapIndex >= allMaps.length) {
                        if (selector) selector.value = "0";
                        window.selectMap("0");
                    } else {
                        if (selector && selector.value !== currentMapIndex.toString()) {
                           selector.value = currentMapIndex.toString();
                        }
                        // Refresh visual data
                        document.getElementById('legend-map-title').textContent = allMaps[currentMapIndex].name || "Unknown Region";
                        document.getElementById('legend-map-desc').textContent = allMaps[currentMapIndex].description || "The edges of the map fade into uncharted territory...";
                        
                        const typeBadge = document.getElementById('legend-map-type-badge');
                        if (allMaps[currentMapIndex].type) {
                            typeBadge.textContent = allMaps[currentMapIndex].type;
                            typeBadge.className = `map-type-badge type-${allMaps[currentMapIndex].type.replace(/\s+/g, '')}`;
                            typeBadge.classList.remove('hidden');
                        } else { typeBadge.classList.add('hidden'); }

                        window.renderAllLayers();
                        window.renderMapKey();
                        window.renderLandmarksList();
                        if (activePinIndex !== null && (!allMaps[currentMapIndex].pins || !allMaps[currentMapIndex].pins[activePinIndex])) {
                            window.closePinDetails();
                        }
                    }
                } else {
                    window.clearMapDisplay();
                }
            }  
        }, (error) => { 
            console.error("Map sync error:", error); 
            const intro = document.getElementById('intro-animation');
            if (intro) {
                intro.innerHTML = `
                    <div class="flex flex-col items-center text-center px-4 bg-wood p-8 rounded-lg border-2 border-blood shadow-2xl max-w-md mx-auto relative z-[9999]">
                        <i class="fa-solid fa-lock text-6xl text-blood mb-6"></i>
                        <h2 class="font-heading text-2xl text-blood mb-2">Database Locked</h2>
                        <p class="text-parchment font-serif text-sm mb-4">Firebase is blocking access. Please update your Firestore Security Rules.</p>
                    </div>
                `;
                intro.classList.remove('hidden'); 
            }
        }); 
         
    } catch (error) { 
        console.error(error); 
        const intro = document.getElementById('intro-animation');
        if (intro) intro.innerHTML = `<h2 class="font-heading text-2xl text-blood">Database Access Denied</h2>`; 
    } 
});