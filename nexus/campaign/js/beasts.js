import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, deleteDoc, onSnapshot, addDoc, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

tailwind.config = {
    theme: {
        extend: {
            colors: {
                'parchment': '#f1e5c5',
                'ink': '#2c1e16',
                'blood': '#7a1b1b',
                'gold': '#c5a059',
                'wood': '#1a110b'
            },
            fontFamily: {
                'serif': ['Lora', 'serif'],
                'heading': ['Cinzel', 'serif'],
            }
        }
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

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) { appId = "demo_campaign"; } 
    else { try { window.location.href='../nexus.html'; } catch(e) {} }
}

let characters = [], activeCharId = null, activeRole = 'player', currentUser = null; 
let autoSaveTimer = null;
const STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

window.showToast = (m) => { const t = document.getElementById('toast'); if(t){ t.textContent=m; t.style.opacity=1; setTimeout(()=>t.style.opacity=0, 4000); } };

window.routeTo = (page) => {
    const currentId = new URLSearchParams(window.location.search).get('id');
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

window.openLightbox = (src) => {
    if (!src) return;
    const modal = document.getElementById('lightbox-modal');
    const content = document.getElementById('lightbox-content');
    const isVideo = src.toLowerCase().endsWith('.mp4');
    content.innerHTML = isVideo 
        ? `<video src="${src}" class="lightbox-media" autoplay loop controls playsinline></video>`
        : `<img src="${src}" class="lightbox-media">`;
    modal.classList.remove('hidden');
};

window.closeLightbox = () => {
    document.getElementById('lightbox-modal').classList.add('hidden');
    document.getElementById('lightbox-content').innerHTML = '';
};

// --- SEARCH & FILTER SYSTEM ---
window.renderDashboard = () => {
    const grids = { public: document.getElementById('grid-public'), unpublished: document.getElementById('grid-unpublished'), private: document.getElementById('grid-private') };
    Object.values(grids).forEach(g => g.innerHTML = '');
    let countMap = { public: 0, unpublished: 0, private: 0 };
    const isDM = activeRole === 'dm';

    const searchVal = (document.getElementById('search-input')?.value || '').toLowerCase().trim();
    const crFilter = document.getElementById('filter-cr')?.value || '';

    characters.filter(c => c.type === 'BEAST' && !c.isDeleted).forEach(b => {
        let vis = b.visibility || 'public';
        const matchesSearch = !searchVal || 
            (b.name || '').toLowerCase().includes(searchVal) || 
            (b.summary || '').toLowerCase().includes(searchVal) ||
            (b.description || '').toLowerCase().includes(searchVal);

        const crVal = String(b.cr || '');
        const matchesCr = !crFilter || (crFilter === '4+' ? parseInt(crVal) >= 4 : crVal === crFilter);

        if (matchesSearch && matchesCr) {
            if (vis === 'public' || isDM || (vis === 'private' && currentUser && b.linkedUsername === currentUser.username)) {
                countMap[vis]++;
                grids[vis].appendChild(createBeastCard(b));
            }
        }
    });
    document.getElementById('sec-unpublished').classList.toggle('hidden', !isDM);
    document.getElementById('count-public').textContent = countMap.public;
    document.getElementById('count-unpublished').textContent = countMap.unpublished;
    document.getElementById('count-private').textContent = countMap.private;
};

// --- QUICK-STAT PREVIEW CARDS ---
function createBeastCard(b) {
    const d = document.createElement('div');
    let vis = b.visibility || 'public';
    let borderCol = vis === 'unpublished' ? 'border-gray-500' : (vis === 'private' ? 'border-purple-800' : 'border-gold');
    d.className = `bg-black bg-opacity-70 p-4 rounded card border-l-4 shadow-xl flex flex-col justify-between ${borderCol}`;
    d.onclick = () => window.openSheet(b.id);
    
    const isVideo = (b.imageSrc || "").toLowerCase().endsWith('.mp4');
    let mediaHtml = b.imageSrc 
        ? (isVideo ? `<video src="${b.imageSrc}" class="w-full h-full object-cover" autoplay loop muted playsinline></video>` : `<img src="${b.imageSrc}" class="w-full h-full object-cover">`)
        : `<div class="w-full h-full flex items-center justify-center text-2xl text-gray-500"><i class="fa-solid fa-dragon"></i></div>`;

    let badgeHtml = vis === 'private' 
        ? `<span class="text-purple-400 font-bold"><i class="fa-solid fa-lock mr-1"></i>${b.linkedUsername ? `@${b.linkedUsername}` : 'Pet'}</span>` 
        : (vis === 'unpublished' ? 'Draft' : 'Public');

    const hpVal = b.hpCurrent !== undefined && b.hpMax !== undefined ? `${b.hpCurrent}/${b.hpMax}` : (b.hpDisplay || '10');

    d.innerHTML = `
        <div class="flex items-start gap-4 mb-3">
            <div class="w-14 h-14 rounded bg-black bg-opacity-50 border border-gray-700 overflow-hidden shrink-0">${mediaHtml}</div>
            <div class="min-w-0 flex-grow">
                <div class="flex justify-between items-start gap-1">
                    <h5 class="text-gold font-heading font-bold uppercase text-sm truncate drop-shadow-sm">${b.name}</h5>
                    <span class="text-[9px] bg-blood/60 border border-gold/40 text-parchment font-heading px-1.5 py-0.5 rounded shrink-0">CR ${b.cr || '1'}</span>
                </div>
                <p class="text-[10px] text-gray-400 uppercase tracking-widest font-heading mt-0.5">${badgeHtml} ${b.summary ? `• ${b.summary}` : ''}</p>
            </div>
        </div>
        <div class="grid grid-cols-3 gap-2 bg-wood/60 border border-gray-800 p-2 rounded text-center text-[10px] font-heading text-gray-300">
            <div><span class="text-gray-500 block text-[8px] uppercase">Shield</span>🛡️ AC ${b.ac || '10'}</div>
            <div><span class="text-gray-500 block text-[8px] uppercase">Health</span>❤️ ${hpVal}</div>
            <div><span class="text-gray-500 block text-[8px] uppercase">Speed</span>⚡ ${b.speed ? b.speed.split(',')[0] : '30 ft'}</div>
        </div>
    `;
    return d;
}

// --- SHEET NAVIGATION & BREADCRUMBS ---
window.navigateSheet = (dir) => {
    const validBeasts = characters.filter(c => c.type === 'BEAST' && !c.isDeleted);
    const currIdx = validBeasts.findIndex(b => b.id === activeCharId);
    if (currIdx === -1) return;
    const nextIdx = (currIdx + dir + validBeasts.length) % validBeasts.length;
    window.openSheet(validBeasts[nextIdx].id);
};

window.openSheet = (id) => { activeCharId = id; document.getElementById('dashboard-screen').classList.add('hidden-view'); document.getElementById('sheet-screen').classList.remove('hidden-view'); initGrid(); syncSheetData(); window.scrollTo(0,0); };
window.closeSheet = () => { activeCharId = null; document.getElementById('sheet-screen').classList.add('hidden-view'); document.getElementById('dashboard-screen').classList.remove('hidden-view'); window.scrollTo(0,0); };

function initGrid() {
    const headers = document.getElementById('ability-headers');
    const row = document.getElementById('ability-row');
    if(headers.innerHTML !== '') return;
    headers.innerHTML = STATS.map(s => `<th onclick="window.rollDice('${s.toUpperCase()}', window.getStatModValue('${s}'))" class="cursor-pointer hover:text-gold">${s.toUpperCase()}</th>`).join('');
    row.innerHTML = STATS.map(s => `<td><span class="ab-val"><input type="number" data-key="${s}" onchange="window.calcMods()"></span><span class="ab-mod" id="mod-${s}" onclick="window.rollDice('${s.toUpperCase()}', window.getStatModValue('${s}'))">+0</span></td>`).join('');
}

window.getStatModValue = (stat) => {
    const el = document.querySelector(`#sheet-screen [data-key="${stat}"]`);
    const val = parseInt(el?.value) || 10;
    return Math.floor((val - 10) / 2);
};

// --- D&D DICE ROLLER SYSTEM ---
window.rollDice = (label, modifier) => {
    const d20 = Math.floor(Math.random() * 20) + 1;
    const total = d20 + modifier;
    const toast = document.getElementById('dice-toast');
    document.getElementById('dice-label').textContent = `${label} Roll (${d20} ${modifier >= 0 ? '+' : ''}${modifier})`;
    document.getElementById('dice-result').textContent = total;
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 3500);
};

// --- DYNAMIC HP TRACKER ---
window.adjustHp = (delta) => {
    const currInput = document.getElementById('hpCurrent');
    let val = (parseInt(currInput.value) || 0) + delta;
    currInput.value = Math.max(0, val);
    window.saveHpTrack();
};

window.saveHpTrack = async () => {
    if (!activeCharId) return;
    const hpCurrent = parseInt(document.getElementById('hpCurrent').value) || 0;
    const hpMax = parseInt(document.getElementById('hpMax').value) || 0;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { hpCurrent, hpMax });
};

// --- MARKDOWN PREVIEW PARSER ---
window.renderMarkdown = () => {
    const traitsTxt = document.getElementById('traits-editor').value;
    const actionsTxt = document.getElementById('actions-editor').value;
    const traitsPrev = document.getElementById('traits-preview');
    const actionsPrev = document.getElementById('actions-preview');

    if (window.marked) {
        traitsPrev.innerHTML = window.marked.parse(traitsTxt || '');
        actionsPrev.innerHTML = window.marked.parse(actionsTxt || '');
    }
};

function syncSheetData() {
    const beast = characters.find(c => c.id === activeCharId); if (!beast) return;
    const isDM = activeRole === 'dm';
    const isOwner = currentUser && beast.linkedUsername === currentUser.username;
    const canEdit = isDM || isOwner;
    
    document.querySelectorAll('#sheet-screen input, #sheet-screen textarea').forEach(el => el.disabled = !canEdit);
    document.getElementById('dm-secret-sec').classList.toggle('hidden-view', !isDM);
    document.getElementById('skill-add-ui').classList.toggle('hidden', !canEdit);
    document.getElementById('dm-sheet-controls').classList.toggle('hidden', !canEdit);
    document.getElementById('view-only-badge').classList.toggle('hidden', canEdit);
    document.getElementById('dm-oversight').classList.toggle('hidden-view', !isDM);

    // Dynamic HP Sync
    document.getElementById('hpCurrent').value = beast.hpCurrent !== undefined ? beast.hpCurrent : 10;
    document.getElementById('hpMax').value = beast.hpMax !== undefined ? beast.hpMax : 10;

    // View-mode markdown toggles
    document.getElementById('traits-editor').classList.toggle('hidden', !canEdit);
    document.getElementById('traits-preview').classList.toggle('hidden', canEdit);
    document.getElementById('actions-editor').classList.toggle('hidden', !canEdit);
    document.getElementById('actions-preview').classList.toggle('hidden', canEdit);

    const vBadge = document.getElementById('vis-badge');
    if (vBadge) {
        const vis = beast.visibility || 'public';
        vBadge.textContent = vis.toUpperCase();
        if(vis === 'private') vBadge.className = 'bg-purple-900 border border-purple-500 text-purple-200 px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest';
        else if(vis === 'unpublished') vBadge.className = 'bg-gray-800 border border-gray-500 text-gray-300 px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest';
        else vBadge.className = 'bg-green-900 border border-green-600 text-parchment px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest';
    }

    document.querySelectorAll('#sheet-screen [data-key]').forEach(el => {
        el.value = beast[el.dataset.key] || (el.type === 'number' ? 0 : '');
    });

    const sL = document.getElementById('skills-list'); 
    if (sL) {
        sL.innerHTML = '';
        (beast.skills || []).forEach((sk, i) => { 
            const modVal = parseInt(sk.val) || 0;
            sL.innerHTML += `
                <div class="flex justify-between items-center border-b border-dashed border-[rgba(139,90,43,0.3)] py-1.5 font-serif text-sm text-ink">
                    <span class="font-bold">${sk.name}</span>
                    <div class="flex items-center gap-3">
                        <button onclick="window.rollDice('${sk.name}', ${modVal})" class="font-bold text-blood hover:scale-110 transition-transform cursor-pointer bg-blood/10 px-2 py-0.5 rounded border border-blood/20">${sk.val}</button>
                        ${canEdit ? `<button onclick="window.removeSkill(${i})" class="text-blood hover:text-red-600 font-bold text-[10px]">✕</button>` : ''}
                    </div>
                </div>
            `; 
        });
    }

    const mediaSrc = beast.imageSrc || "";
    const previewImg = document.getElementById('portrait-preview');
    const previewVid = document.getElementById('portrait-video');
    const placeholder = document.getElementById('portrait-placeholder');
    const frame = document.getElementById('portrait-frame-container');
    
    placeholder.classList.add('hidden');
    previewImg.classList.add('hidden');
    previewVid.classList.add('hidden');
    frame.classList.remove('is-placeholder', 'has-media');

    if (mediaSrc) {
        frame.classList.add('has-media');
        const isVideo = mediaSrc.toLowerCase().endsWith('.mp4');
        if (isVideo) {
            previewVid.src = mediaSrc;
            previewVid.classList.remove('hidden');
            previewVid.onclick = () => window.openLightbox(mediaSrc);
        } else {
            previewImg.src = mediaSrc;
            previewImg.classList.remove('hidden');
            previewImg.onclick = () => window.openLightbox(mediaSrc);
        }
    } else {
        placeholder.classList.remove('hidden');
        frame.classList.add('is-placeholder');
    }
    
    window.calcMods();
    window.renderMarkdown();
}

window.calcMods = () => {
    STATS.forEach(s => {
        const el = document.querySelector(`#sheet-screen [data-key="${s}"]`);
        if (el) {
            const v = parseInt(el.value) || 10;
            const m = Math.floor((v - 10) / 2);
            const modEl = document.getElementById(`mod-${s}`);
            if (modEl) modEl.textContent = (m >= 0 ? '+' : '') + m;
        }
    });
};

// --- FILE DRAG & DROP / CLIPBOARD PASTE HANDLERS ---
const setupImageUploads = () => {
    const frame = document.getElementById('portrait-frame-container');
    const fileInput = document.getElementById('portrait-file-input');

    if (!frame) return;
    frame.onclick = (e) => { if (!e.target.classList.contains('cursor-zoom-in')) fileInput.click(); };

    frame.ondragover = (e) => { e.preventDefault(); frame.classList.add('dragover'); };
    frame.ondragleave = () => frame.classList.remove('dragover');
    frame.ondrop = (e) => {
        e.preventDefault();
        frame.classList.remove('dragover');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            processFile(e.dataTransfer.files[0]);
        }
    };

    document.addEventListener('paste', (e) => {
        if (!activeCharId) return;
        const items = (e.clipboardData || e.originalEvent.clipboardData).items;
        for (let item of items) {
            if (item.kind === 'file' && item.type.startsWith('image/')) {
                processFile(item.getAsFile());
            }
        }
    });
};

window.handleFileUpload = (e) => { if (e.target.files[0]) processFile(e.target.files[0]); };

function processFile(file) {
    const reader = new FileReader();
    reader.onload = async (event) => {
        const base64Src = event.target.result;
        if (activeCharId) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { imageSrc: base64Src });
            syncSheetData();
        }
    };
    reader.readAsDataURL(file);
}

window.saveBeast = (m) => {
    const beast = characters.find(c => c.id === activeCharId);
    if (!beast) return;
    const isOwner = currentUser && beast.linkedUsername === currentUser.username;
    if (!activeCharId || (activeRole !== 'dm' && !isOwner)) return;
    
    const data = {};
    document.querySelectorAll('#sheet-screen [data-key]').forEach(el => data[el.dataset.key] = el.value);
    updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), data);
    if (m) window.showToast("Codex Updated");
};

window.createBeast = async (vis, linked = null) => {
    if (!currentUser || activeRole !== 'dm') return;
    try {
        const ref = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), {
            type: 'BEAST', visibility: vis, linkedUsername: linked, name: `UNKNOWN BEAST`, summary: "Medium Beast, Unaligned", ac: 10, hpDisplay: "(2d8 + 2)", hpCurrent: 10, hpMax: 10,
            isDeleted: false, status: 'alive', str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, skills: [], description: "", personality: "", dmNotes: "", imageSrc: "", cr: "1"
        });
        window.openSheet(ref.id);
    } catch (e) { console.error(e); }
};

window.updateVisibility = async (v) => {
    if (!activeCharId || activeRole !== 'dm') return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { visibility: v });
    syncSheetData();
};

window.openPrivateLinkModal = () => { document.getElementById('private-link-modal').classList.remove('hidden'); };
window.confirmLinkPrivateBeast = async () => {
    const target = document.getElementById('private-target-user').value.trim().toLowerCase();
    if (!target || !activeCharId) return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { 
        visibility: 'private', 
        linkedUsername: target 
    });
    document.getElementById('private-link-modal').classList.add('hidden');
    syncSheetData();
    window.showToast(`Linked to ${target}`);
};

window.addSkillItem = async () => {
    const name = document.getElementById('skill-name-in').value;
    const val = document.getElementById('skill-val-in').value;
    if (!name || !activeCharId) return;
    const beast = characters.find(c => c.id === activeCharId);
    const skills = [...(beast.skills || []), { name, val }];
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { skills });
    document.getElementById('skill-name-in').value = '';
    document.getElementById('skill-val-in').value = '';
};

window.removeSkill = async (idx) => {
    const beast = characters.find(c => c.id === activeCharId);
    const skills = [...(beast.skills || [])];
    skills.splice(idx, 1);
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { skills });
};

window.triggerDelete = () => document.getElementById('delete-modal').classList.remove('hidden');
window.executeDelete = async () => { await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId)); document.getElementById('delete-modal').classList.add('hidden'); window.closeSheet(); };

// --- GLOBAL AUTHENTICATION SYNC ---
onAuthStateChanged(auth, async (u) => {
    setupImageUploads();
    if (!u) {
        try { window.location.href = "index.html"; } catch(e) {
            document.getElementById('initial-loading').innerHTML = `<i class="fa-solid fa-triangle-exclamation text-6xl text-blood mb-6"></i><h2 class="font-heading text-2xl text-blood">Authentication Required</h2>`;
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
                if (u.email === 'admin@chronicles.com') currentUser.__admin = true; // site owner counts as DM
            } else {
                currentUser = { uid: u.uid, username: u.displayName || 'Traveler', role: 'player' };
            }
        }

        activeRole = await (async () => { try { if (currentUser.__admin) return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })(); // DM is per-campaign: the realm's creator (or co-DM)
        document.getElementById('user-display-name').innerText = currentUser.username;
        
        try {
            const campSnap = await getDoc(doc(db, 'campaigns', appId));
            if (campSnap.exists() && campSnap.data().name) {
                document.getElementById('main-campaign-title').textContent = campSnap.data().name;
                document.title = campSnap.data().name + " - Bestiary"; 
            }
        } catch (err) { console.log("Could not load campaign title:", err); }

        document.getElementById('initial-loading').classList.add('hidden');
        document.getElementById('dashboard-screen').classList.remove('hidden-view');

        const isDM = activeRole === 'dm';
        document.getElementById('dm-actions')?.classList.toggle('hidden', !isDM);

        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), (snap) => {
            characters = snap.docs.map(d => ({id: d.id, ...d.data()}));
            window.renderDashboard();
            if (activeCharId) syncSheetData();
        });

    } catch (error) {
        console.error(error);
        document.getElementById('initial-loading').innerHTML = `<h2 class="font-heading text-2xl text-blood">Database Access Denied</h2>`;
    }
});

document.addEventListener('input', (e) => { if (e.target.dataset.key && activeRole === 'dm') { if (autoSaveTimer) clearTimeout(autoSaveTimer); autoSaveTimer = setTimeout(() => window.saveBeast(), 1000); } });