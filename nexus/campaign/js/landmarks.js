import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, onSnapshot, addDoc, deleteDoc, getDoc, getDocs } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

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

const DB_COLLECTION = `landmarks`;

let currentUser = null;
let activeRole = 'player';
let landmarks = [];
let campaignPCs = [];
let currentRegionFilter = 'all';
let targetLinkLandmarkId = null;
let targetDelId = null;

// --- FETCH PCs FROM characters.html / FIRESTORE ---
const loadCampaignPCs = async () => {
    try {
        const pcsSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'characters'));
        campaignPCs = pcsSnap.docs.map(d => ({
            id: d.id,
            name: d.data().name || 'Unnamed PC',
            ownerUsername: (d.data().ownerUsername || d.data().username || d.data().name || '').toLowerCase()
        }));
        populatePCDropdowns();
    } catch(err) {
        console.error("Failed to load campaign PCs:", err);
    }
};

const populatePCDropdowns = () => {
    const editSelect = document.getElementById('edit-linkedUsername');
    const modalSelect = document.getElementById('private-target-user-select');

    let optionsHtml = `<option value="">-- Select Character --</option>`;
    campaignPCs.forEach(pc => {
        optionsHtml += `<option value="${pc.ownerUsername}">${pc.name} (${pc.ownerUsername})</option>`;
    });

    if (editSelect) editSelect.innerHTML = optionsHtml;
    if (modalSelect) modalSelect.innerHTML = optionsHtml;
};

window.setRegionFilter = (region) => {
    currentRegionFilter = region;
    document.querySelectorAll('.region-tab').forEach(t => t.classList.remove('active'));
    const activeTab = document.getElementById(`tab-${region.replace(/\s+/g, '-')}`);
    if (activeTab) activeTab.classList.add('active');
    window.renderLandmarks();
};

window.renderRegionTabs = (visibleLandmarks) => {
    const container = document.getElementById('region-tabs-container');
    if (!container) return;
    const isDM = activeRole === 'dm' || activeRole === 'admin';
    
    const regions = new Set();
    landmarks.forEach(lm => {
        const r = (lm.region || '').trim();
        if (r && r.toLowerCase() !== 'unknown') {
            if (isDM) {
                regions.add(r);
            } else {
                const isVisibleToPlayer = (lm.visibility === 'public') || (lm.visibility === 'private' && currentUser && lm.linkedUsername === currentUser.username);
                if (isVisibleToPlayer) regions.add(r);
            }
        }
    });

    let html = `<button onclick="window.setRegionFilter('all')" class="region-tab ${currentRegionFilter === 'all' ? 'active' : ''}" id="tab-all">All</button>`;
    
    Array.from(regions).sort().forEach(r => {
        const safeId = r.replace(/\s+/g, '-');
        const itemsInRegion = landmarks.filter(lm => (lm.region || '').trim() === r);
        const allSecret = itemsInRegion.every(lm => lm.visibility !== 'public');
        
        let lockControl = '';
        if (allSecret) {
            lockControl = `<i class="fa-solid fa-lock text-[9px] opacity-70" title="Private Region"></i>`;
            if (isDM) {
                lockControl += `<button onclick="event.stopPropagation(); window.toggleRegionVisibility('${r}', true)" class="ml-1 text-gold hover:text-white" title="Publish Region & All Landmarks"><i class="fa-solid fa-eye text-[9px]"></i></button>`;
            }
        }

        html += `<button onclick="window.setRegionFilter('${r}')" class="region-tab ${currentRegionFilter === r ? 'active' : ''}" id="tab-${safeId}">${r} ${lockControl}</button>`;
    });

    if (isDM) {
        html += `<button onclick="window.openAddRegionModal()" class="region-tab border-dashed border-gold/60 hover:border-gold text-gold" title="Add Region">+ Region</button>`;
    }

    container.innerHTML = html;
};

window.renderLandmarks = () => {
    const isDM = activeRole === 'dm' || activeRole === 'admin';
    const grid = document.getElementById('landmarks-grid');
    if (!grid) return;

    let visibleLandmarks = landmarks.filter(lm => {
        const vis = lm.visibility || 'public';
        if (vis === 'public') return true;
        if (isDM) return true;
        if (vis === 'private' && currentUser && lm.linkedUsername === currentUser.username) return true;
        return false;
    });

    window.renderRegionTabs(visibleLandmarks);

    if (currentRegionFilter !== 'all') {
        visibleLandmarks = visibleLandmarks.filter(lm => (lm.region || '').trim() === currentRegionFilter);
    }

    if (visibleLandmarks.length === 0) {
        grid.innerHTML = `<div class="col-span-full py-16 text-center border-2 border-dashed border-gray-800 rounded-lg bg-black bg-opacity-30"><i class="fa-solid fa-map-location-dot text-4xl text-gray-600 mb-4"></i><p class="text-gray-500 text-xs italic font-serif">The map is blank for this territory.</p></div>`;
        return;
    }

    grid.innerHTML = visibleLandmarks.map(lm => {
        const vis = lm.visibility || 'public';
        let cardOpacity = vis === 'unpublished' && isDM ? 'opacity-70 grayscale-[0.3]' : '';
        const isBoundToPlayer = currentUser && lm.linkedUsername === currentUser.username;
        const matchingPC = campaignPCs.find(p => p.ownerUsername === lm.linkedUsername);
        const boundPCName = matchingPC ? matchingPC.name : lm.linkedUsername;

        let dmControlsHtml = '';
        if (isDM) {
            dmControlsHtml = `
                <div class="absolute top-3 right-3 flex items-center gap-1.5 z-50">
                    <button onclick="window.openEditModal('${lm.id}')" class="text-ink hover:text-gold bg-white/80 hover:bg-white rounded px-2 py-1 shadow transition-colors" title="Edit Landmark">
                        <i class="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button onclick="window.triggerDel('${lm.id}')" class="text-blood hover:text-red-500 bg-white/80 hover:bg-white rounded px-2 py-1 shadow transition-colors" title="Delete Landmark">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            `;
        }

        let bindHtml = '';
        if (isDM && vis === 'private') {
            bindHtml = `<button onclick="window.openBindModal('${lm.id}')" class="text-[9px] font-black uppercase text-purple-800 bg-purple-100 hover:bg-purple-200 px-3 py-1 rounded border border-purple-300 transition-colors font-heading whitespace-nowrap ml-2">${lm.linkedUsername ? `Bound: ${boundPCName}` : 'Bind Character'}</button>`;
        } else if (vis === 'private' && lm.linkedUsername) {
            bindHtml = `<span class="text-[9px] font-black uppercase text-purple-800 bg-purple-100 px-3 py-1 rounded border border-purple-300 font-heading whitespace-nowrap ml-2"><i class="fa-solid fa-link mr-1"></i> Bound to ${boundPCName}</span>`;
        }

        let mediaHtml = '';
        if (lm.artUrl) {
            if (lm.artUrl.includes('.mp4')) {
                mediaHtml = `<video src="${lm.artUrl}" autoplay loop muted playsinline class="w-full h-48 object-cover rounded cursor-zoom-in border border-gold/50 shadow-inner" onclick="window.zoomMedia('${lm.artUrl}')"></video>`;
            } else {
                mediaHtml = `<img src="${lm.artUrl}" class="w-full h-48 object-cover rounded cursor-zoom-in border border-gold/50 shadow-inner" onclick="window.zoomMedia('${lm.artUrl}')">`;
            }
        } else {
            mediaHtml = `<div class="w-full h-24 flex items-center justify-center border-2 border-dashed border-gold/40 rounded bg-white/30 text-ink/40 text-[10px] uppercase font-bold tracking-widest font-heading shadow-inner">No Media</div>`;
        }

        // Render Personal Lore Section for Character/Player
        let personalLoreHtml = '';
        if (isBoundToPlayer || isDM) {
            const hasLore = lm.personalLore && lm.personalLore.trim().length > 0;
            personalLoreHtml = `
                <div class="mt-4 pt-3 border-t border-purple-900/30 bg-purple-900/10 p-3 rounded border">
                    <div class="flex justify-between items-center mb-1.5">
                        <h4 class="font-heading font-black text-purple-900 text-[10px] tracking-widest uppercase"><i class="fa-solid fa-book-bookmark mr-1"></i> Character Connection</h4>
                        ${(isBoundToPlayer || isDM) ? `<button onclick="window.openPersonalLoreModal('${lm.id}')" class="text-[9px] font-heading font-bold uppercase text-purple-900 bg-purple-200 hover:bg-purple-300 px-2 py-0.5 rounded border border-purple-400 transition-colors">${hasLore ? 'Edit Lore' : '+ Add Lore'}</button>` : ''}
                    </div>
                    <p class="font-serif text-xs italic text-ink leading-relaxed">${hasLore ? lm.personalLore : 'Your character possesses a unique tie or origin to this place. Click above to record personal lore.'}</p>
                </div>
            `;
        }

        // Render Discoveries / Notes list (Confirmed vs Pending)
        const notesList = lm.discoveries || [];
        let visibleNotes = notesList.filter(n => {
            if (n.status === 'confirmed') return true;
            if (isDM) return true;
            if (currentUser && n.author === currentUser.username) return true;
            return false;
        });

        let discoveriesHtml = visibleNotes.map((n) => {
            const isConfirmed = n.status === 'confirmed';
            const isAuthor = currentUser && n.author === currentUser.username;
            
            let statusBadge = isConfirmed 
                ? `<span class="text-[8px] font-black uppercase text-green-800 bg-green-200 px-1.5 py-0.5 rounded border border-green-400">Confirmed</span>` 
                : `<span class="text-[8px] font-black uppercase text-amber-800 bg-amber-200 px-1.5 py-0.5 rounded border border-amber-400">Pending DM Approval</span>`;

            let actionButtons = '';
            if (isDM && !isConfirmed) {
                actionButtons = `
                    <div class="flex items-center gap-1 mt-1">
                        <button onclick="window.reviewDiscoveryNote('${lm.id}', '${n.id}', true)" class="text-green-700 hover:text-green-900 bg-green-100 hover:bg-green-200 text-[10px] px-2 py-0.5 rounded font-bold uppercase border border-green-400" title="Confirm Discovery"><i class="fa-solid fa-check mr-1"></i>Confirm</button>
                        <button onclick="window.reviewDiscoveryNote('${lm.id}', '${n.id}', false)" class="text-blood hover:text-red-900 bg-red-100 hover:bg-red-200 text-[10px] px-2 py-0.5 rounded font-bold uppercase border border-red-300" title="Deny Discovery"><i class="fa-solid fa-xmark mr-1"></i>Deny</button>
                    </div>
                `;
            } else if (isDM || (isAuthor && !isConfirmed)) {
                actionButtons = `
                    <button onclick="window.deleteDiscoveryNote('${lm.id}', '${n.id}')" class="text-blood/60 hover:text-blood text-[10px] px-1" title="Delete Note"><i class="fa-solid fa-trash-can"></i></button>
                `;
            }

            return `
                <div class="bg-white/40 border-l-2 ${isConfirmed ? 'border-gold' : 'border-amber-600'} p-2 rounded text-xs mb-2 flex justify-between items-start gap-2 shadow-sm">
                    <div class="flex-grow">
                        <div class="flex items-center gap-2 mb-1">
                            <span class="font-heading font-bold text-[10px] text-blood block uppercase tracking-wider">${n.author || 'Adventurer'}</span>
                            ${statusBadge}
                        </div>
                        <p class="font-serif text-ink italic leading-snug">${n.text}</p>
                        ${actionButtons}
                    </div>
                </div>
            `;
        }).join('');

        if (visibleNotes.length === 0) {
            discoveriesHtml = `<p class="text-[11px] font-serif italic text-ink/60">No discoveries or locations confirmed yet.</p>`;
        }

        return `
            <div class="parchment-card p-6 flex flex-col ${cardOpacity}">
                ${dmControlsHtml}
                
                <!-- Header Area -->
                <div class="mb-4 pr-16">
                    <h3 class="text-blood font-heading font-black text-xl tracking-wide uppercase mb-1 border-b border-transparent">${lm.name || 'Unknown Landmark'}</h3>
                    <div class="flex justify-between items-center w-full border-b border-gold pb-2">
                        <span class="italic font-serif text-sm text-ink w-full block">${lm.region || 'Unknown Region'}</span>
                        ${bindHtml}
                    </div>
                </div>

                <!-- Media Area -->
                <div class="mb-4 relative">
                    ${mediaHtml}
                </div>

                <!-- Quote Area -->
                ${lm.quote ? `
                    <div class="mb-5 pl-4 border-l-2 border-gold/60">
                        <p class="italic font-serif text-sm text-ink/90 leading-relaxed">"${lm.quote}"</p>
                    </div>
                ` : ''}

                <!-- Data Area -->
                <div class="flex-grow flex flex-col mb-4">
                    <h4 class="font-heading font-black text-blood text-[10px] tracking-widest uppercase mb-2">Regional Data</h4>
                    <div class="font-serif text-[13px] text-ink leading-relaxed flex-grow">${lm.desc || 'No details recorded for this landmark yet.'}</div>
                </div>

                ${personalLoreHtml}

                <!-- Known Discoveries / Field Notes Section -->
                <div class="mt-4 pt-3 border-t border-gold/40">
                    <div class="flex justify-between items-center mb-2">
                        <h4 class="font-heading font-black text-blood text-[10px] tracking-widest uppercase"><i class="fa-solid fa-map-pin mr-1"></i> Known Discoveries</h4>
                        <button onclick="window.openNoteModal('${lm.id}')" class="text-[9px] font-heading font-bold uppercase text-gold hover:text-ink bg-black/40 hover:bg-gold/30 px-2 py-0.5 rounded border border-gold/50 transition-colors">+ Propose Note</button>
                    </div>
                    <div class="max-h-48 overflow-y-auto pr-1">
                        ${discoveriesHtml}
                    </div>
                </div>

                <!-- Tags Area -->
                <div class="mt-4 pt-3 border-t border-gold/40 flex items-start gap-2">
                    <span class="font-heading font-black text-[10px] text-ink uppercase mt-1">Tags:</span>
                    <span class="text-[11px] font-serif italic text-ink/80 flex-grow pt-0.5">${lm.tags || 'None'}</span>
                </div>
            </div>
        `;
    }).join('');
};

// --- PERSONAL CHARACTER LORE LOGIC ---
window.openPersonalLoreModal = (landmarkId) => {
    const lm = landmarks.find(item => item.id === landmarkId);
    if (!lm) return;

    document.getElementById('lore-landmark-id').value = landmarkId;
    document.getElementById('lore-text').value = lm.personalLore || '';
    document.getElementById('personal-lore-modal').classList.remove('hidden');
    document.getElementById('lore-text').focus();
};

window.savePersonalLore = async (e) => {
    e.preventDefault();
    const id = document.getElementById('lore-landmark-id').value;
    const text = document.getElementById('lore-text').value.trim();
    if (!id) return;

    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), {
            personalLore: text
        });
        document.getElementById('personal-lore-modal').classList.add('hidden');
        window.showToast("Personal lore saved!");
    } catch (err) {
        console.error(err);
        window.showToast("Failed to save personal lore.");
    }
};

// --- DISCOVERY NOTES WORKFLOW ---
window.openNoteModal = (landmarkId) => {
    document.getElementById('note-landmark-id').value = landmarkId;
    document.getElementById('note-text').value = '';
    document.getElementById('add-note-modal').classList.remove('hidden');
    document.getElementById('note-text').focus();
};

window.saveDiscoveryNote = async (e) => {
    e.preventDefault();
    const id = document.getElementById('note-landmark-id').value;
    const text = document.getElementById('note-text').value.trim();
    if (!id || !text) return;

    const lm = landmarks.find(item => item.id === id);
    if (!lm) return;

    const isDM = activeRole === 'dm' || activeRole === 'admin';
    const currentNotes = lm.discoveries || [];
    
    const newNote = {
        id: "note_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
        author: currentUser ? currentUser.username : "Adventurer",
        text: text,
        status: isDM ? 'confirmed' : 'pending',
        createdAt: Date.now()
    };

    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), {
            discoveries: [...currentNotes, newNote]
        });
        document.getElementById('add-note-modal').classList.add('hidden');
        window.showToast(isDM ? "Discovery confirmed and published!" : "Discovery note submitted for DM review!");
    } catch (err) {
        console.error(err);
        window.showToast("Failed to submit note.");
    }
};

window.reviewDiscoveryNote = async (landmarkId, noteId, isApproved) => {
    const isDM = activeRole === 'dm' || activeRole === 'admin';
    if (!isDM) return;

    const lm = landmarks.find(item => item.id === landmarkId);
    if (!lm || !lm.discoveries) return;

    let updatedNotes = [...lm.discoveries];
    
    if (isApproved) {
        updatedNotes = updatedNotes.map(n => n.id === noteId ? { ...n, status: 'confirmed' } : n);
    } else {
        updatedNotes = updatedNotes.filter(n => n.id !== noteId);
    }

    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, landmarkId), {
            discoveries: updatedNotes
        });
        window.showToast(isApproved ? "Discovery confirmed!" : "Discovery denied and removed.");
    } catch (err) {
        console.error(err);
        window.showToast("Failed to update discovery status.");
    }
};

window.deleteDiscoveryNote = async (landmarkId, noteId) => {
    const lm = landmarks.find(item => item.id === landmarkId);
    if (!lm || !lm.discoveries) return;

    const updatedNotes = lm.discoveries.filter(n => n.id !== noteId);

    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, landmarkId), {
            discoveries: updatedNotes
        });
        window.showToast("Discovery note removed.");
    } catch(err) {
        console.error(err);
        window.showToast("Failed to delete note.");
    }
};

// --- REGION CREATION & VISIBILITY ---
window.openAddRegionModal = () => {
    document.getElementById('new-region-name').value = '';
    document.getElementById('new-region-visibility').value = 'public';
    document.getElementById('add-region-modal').classList.remove('hidden');
    document.getElementById('new-region-name').focus();
};

window.confirmAddRegion = async () => {
    const regionName = document.getElementById('new-region-name').value.trim();
    const visibility = document.getElementById('new-region-visibility').value;
    if (!regionName) return;

    const maxOrder = landmarks.length > 0 ? Math.max(...landmarks.map(l => l.order || 0)) : 0;

    try {
        window.showToast(`Creating ${visibility} region "${regionName}"...`);
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), {
            name: `${regionName} Entrance`,
            region: regionName,
            quote: "",
            desc: `Welcome to ${regionName}.`,
            artUrl: "",
            tags: regionName,
            visibility: visibility === 'private' ? 'unpublished' : 'public',
            linkedUsername: "",
            discoveries: [],
            personalLore: "",
            order: maxOrder + 1,
            createdAt: Date.now()
        });
        document.getElementById('add-region-modal').classList.add('hidden');
        window.setRegionFilter(regionName);
        window.showToast(`Region "${regionName}" created!`);
    } catch(err) {
        console.error(err);
        window.showToast("Failed to create region.");
    }
};

window.toggleRegionVisibility = async (regionName, makePublic) => {
    const isDM = activeRole === 'dm' || activeRole === 'admin';
    if (!isDM) return;

    const itemsInRegion = landmarks.filter(lm => (lm.region || '').trim() === regionName);
    const newVis = makePublic ? 'public' : 'unpublished';

    try {
        window.showToast(`Publishing region "${regionName}"...`);
        for (const item of itemsInRegion) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, item.id), {
                visibility: newVis
            });
        }
        window.showToast(`Region "${regionName}" is now public to players!`);
    } catch(err) {
        console.error(err);
        window.showToast("Failed to update region visibility.");
    }
};

// --- EDIT MODAL & DM ACTIONS ---
window.openEditModal = (id) => {
    const lm = landmarks.find(item => item.id === id);
    if (!lm) return;

    document.getElementById('edit-id').value = lm.id;
    document.getElementById('edit-name').value = lm.name || '';
    document.getElementById('edit-region').value = lm.region || '';
    document.getElementById('edit-artUrl').value = lm.artUrl || '';
    document.getElementById('edit-quote').value = lm.quote || '';
    document.getElementById('edit-desc').value = lm.desc || '';
    document.getElementById('edit-tags').value = lm.tags || '';
    document.getElementById('edit-visibility').value = lm.visibility || 'public';
    document.getElementById('edit-linkedUsername').value = lm.linkedUsername || '';

    document.getElementById('edit-landmark-modal').classList.remove('hidden');
};

window.saveLandmarkEdit = async (e) => {
    e.preventDefault();
    const id = document.getElementById('edit-id').value;
    if (!id) return;

    const updatedData = {
        name: document.getElementById('edit-name').value.trim(),
        region: document.getElementById('edit-region').value.trim(),
        artUrl: document.getElementById('edit-artUrl').value.trim(),
        quote: document.getElementById('edit-quote').value.trim(),
        desc: document.getElementById('edit-desc').value.trim(),
        tags: document.getElementById('edit-tags').value.trim(),
        visibility: document.getElementById('edit-visibility').value,
        linkedUsername: document.getElementById('edit-linkedUsername').value
    };

    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), updatedData);
        document.getElementById('edit-landmark-modal').classList.add('hidden');
        window.showToast("Landmark updated successfully!");
    } catch (err) {
        console.error(err);
        window.showToast("Failed to save landmark changes.");
    }
};

window.addLandmark = async () => {
    const isDM = activeRole === 'dm' || activeRole === 'admin';
    if (!isDM) return;
    
    const maxOrder = landmarks.length > 0 ? Math.max(...landmarks.map(l => l.order || 0)) : 0;
    
    try {
        window.showToast("Inscribing new map marker...");
        const docRef = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), {
            name: "New Landmark",
            region: currentRegionFilter !== 'all' ? currentRegionFilter : "Unknown",
            quote: "",
            desc: "",
            artUrl: "",
            tags: "",
            visibility: "unpublished",
            linkedUsername: "",
            discoveries: [],
            personalLore: "",
            order: maxOrder + 1,
            createdAt: Date.now()
        });
        window.openEditModal(docRef.id);
    } catch (err) {
        console.error(err);
        window.showToast("Failed to ink map.");
    }
};

window.openBindModal = (id) => {
    targetLinkLandmarkId = id;
    document.getElementById('private-target-user-select').value = '';
    document.getElementById('private-link-modal').classList.remove('hidden');
};

window.confirmPrivateBind = async () => {
    const selectedUsername = document.getElementById('private-target-user-select').value;
    if (!targetLinkLandmarkId) return;

    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, targetLinkLandmarkId), { 
            linkedUsername: selectedUsername 
        });
        document.getElementById('private-link-modal').classList.add('hidden');
        window.showToast(`Bound to character owner: ${selectedUsername || 'Unbound'}`);
        targetLinkLandmarkId = null;
    } catch(e) {
        window.showToast("Failed to bind character.");
    }
};

window.triggerDel = (id) => {
    targetDelId = id;
    document.getElementById('del-modal').classList.remove('hidden');
};

window.executeDelete = async () => {
    const isDM = activeRole === 'dm' || activeRole === 'admin';
    if (!targetDelId || !isDM) return;
    try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, targetDelId));
        document.getElementById('del-modal').classList.add('hidden');
        window.showToast("Marker obliterated.");
        targetDelId = null;
    } catch(e) {
        window.showToast("Failed to delete.");
    }
};

// --- MEDIA LIGHTBOX ---
window.zoomMedia = (url) => { 
    if (!url || url.trim() === 'undefined' || url.trim() === 'null') return; 
    
    const lb = document.getElementById('lightbox-modal');
    const content = document.getElementById('lightbox-content');
    
    const commonClasses = "max-w-full max-h-full object-contain rounded border-2 border-gold shadow-[0_0_40px_rgba(0,0,0,0.9)] bg-black/80";

    if (url.includes('.mp4') || url.includes('.webm')) {
        content.innerHTML = `<video src="${url}" autoplay controls loop class="${commonClasses}"></video>`;
    } else {
        content.innerHTML = `<img src="${url}" class="${commonClasses}">`;
    }
    
    lb.classList.remove('hidden');
    lb.classList.add('flex');
    
    requestAnimationFrame(() => lb.classList.remove('opacity-0'));
};

window.closeLightbox = () => {
    const lb = document.getElementById('lightbox-modal');
    lb.classList.add('opacity-0');
    setTimeout(() => {
        lb.classList.add('hidden');
        lb.classList.remove('flex');
        document.getElementById('lightbox-content').innerHTML = '';
    }, 300); 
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
                document.title = `${campDoc.data().name} - Landmarks`;
            }
        }

        document.getElementById('user-display-name').innerText = currentUser.username;
        
        // DM / Admin Features
        if (activeRole === 'dm' || activeRole === 'admin') {
            document.getElementById('add-landmark-btn').classList.remove('hidden');
        }

        await loadCampaignPCs();

        document.getElementById('initial-loading').classList.add('hidden');
        document.getElementById('dashboard-screen').classList.remove('hidden');
        
        // Setup Database Listener
        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), (snap) => {
            landmarks = snap.docs.map(d => ({id: d.id, ...d.data()})).sort((a,b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
            window.renderLandmarks();
        }, (err) => {
            console.error("Archive failure:", err);
            window.showToast("Archival Stream Error");
        });

    } catch (error) {
        console.error("Initialization Error:", error);
        const initLoad = document.getElementById('initial-loading');
        if (initLoad) {
            initLoad.innerHTML = `<h2 class="font-heading text-2xl text-blood">Connection Failed</h2><p class="text-xs text-gray-400 mt-2">${error.message}</p>`;
        }
    }
});