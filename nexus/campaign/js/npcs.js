import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, deleteDoc, onSnapshot, addDoc, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// Tailwind configuration injection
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

// --- CORE UI & ROUTING ---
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

// --- CAMPAIGN SCOPING ---
const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) { appId = "demo_campaign"; } 
    else { try { window.location.href='../nexus.html'; } catch(e) {} }
}

let characters = [], currentUser = null, activeCharId = null, activeRole = 'player'; 
let autoSaveTimer = null;
let lastGeneratedScores = [], sessionRerollUsed = false;
const STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const getRoll = (sides) => Math.floor(Math.random() * sides) + 1;

function renderMedia(src, className, style = "") {
    if (!src) return ''; 
    const srcLower = src.toLowerCase(); 
    const isVideo = srcLower.endsWith('.mp4') || srcLower.endsWith('.webm') || srcLower.includes('mp4');
    if (isVideo) return `<video src="${src}" class="${className}" style="${style}" autoplay loop muted playsinline></video>`;
    return `<img src="${src}" class="${className}" style="${style}" onerror="this.parentElement.innerHTML='<div class=\\'w-full h-full flex items-center justify-center text-[10px] text-blood font-bold px-1\\'>Broken Media</div>'">`;
}

// --- SAFE DISPLAY TRANSITION ---
function revealDashboard() {
    const loadingEl = document.getElementById('initial-loading');
    const dashboardEl = document.getElementById('dashboard-screen');
    if (loadingEl) loadingEl.classList.add('hidden');
    if (dashboardEl) dashboardEl.classList.remove('hidden-view');
}

// --- SEARCH & FILTERING SYSTEM ---
window.renderDashboard = () => {
    const grids = { public: document.getElementById('grid-public'), unpublished: document.getElementById('grid-unpublished'), private: document.getElementById('grid-private') };
    const counts = { public: document.getElementById('count-public'), unpublished: document.getElementById('count-unpublished'), private: document.getElementById('count-private') };
    
    if (!grids.public) return;
    Object.values(grids).forEach(g => { if (g) g.innerHTML = ''; });
    let countMap = { public: 0, unpublished: 0, private: 0 };
    const isDM = activeRole === 'dm';
    
    const searchVal = (document.getElementById('search-input')?.value || '').toLowerCase().trim();
    const allegFilter = document.getElementById('filter-allegiance')?.value || '';
    const statusFilter = document.getElementById('filter-status')?.value || '';

    characters.filter(c => c.type === 'NPC' && !c.isDeleted).forEach(npc => {
        let vis = npc.visibility || 'public';
        let alleg = npc.allegiance || 'neutral';
        let status = npc.status || 'alive';

        const matchesSearch = !searchVal || 
            (npc.name || '').toLowerCase().includes(searchVal) || 
            (npc.summary || '').toLowerCase().includes(searchVal) ||
            (npc.description || '').toLowerCase().includes(searchVal);

        const matchesAlleg = !allegFilter || alleg === allegFilter;
        const matchesStatus = !statusFilter || status === statusFilter;

        if (matchesSearch && matchesAlleg && matchesStatus) {
            let shouldShow = vis === 'public' || (vis === 'unpublished' && isDM) || (vis === 'private' && (isDM || (currentUser && npc.linkedUsername === currentUser.username)));
            if (shouldShow && grids[vis]) { 
                countMap[vis]++; 
                grids[vis].appendChild(createNpcCard(npc)); 
            }
        }
    });
    
    document.getElementById('sec-unpublished')?.classList.toggle('hidden', !isDM);
    document.getElementById('sec-private')?.classList.toggle('hidden', countMap.private === 0 && !isDM);
    Object.keys(countMap).forEach(key => { if (counts[key]) counts[key].textContent = countMap[key]; });
};

// --- PREVIEW CARDS WITH ALLEGIANCE BADGES & STATS ---
function createNpcCard(c) {
    const d = document.createElement('div');
    let vis = c.visibility || 'public';
    let alleg = c.allegiance || 'neutral';
    
    let borderCol = vis === 'private' ? 'border-purple-800' : (vis === 'unpublished' ? 'border-gray-500' : 'border-gold');
    
    let allegBadge = `<span class="bg-gray-700 text-gray-300 status-badge">Neutral</span>`;
    if (alleg === 'friend') allegBadge = `<span class="bg-green-800 text-parchment status-badge"><i class="fa-solid fa-shield-halved mr-1"></i>Ally</span>`;
    if (alleg === 'foe') allegBadge = `<span class="bg-blood text-parchment status-badge"><i class="fa-solid fa-skull mr-1"></i>Foe</span>`;

    let statusBadge = "";
    if (c.status === 'dead') statusBadge = `<span class="status-badge badge-dead">Dead</span>`;
    else if (c.status === 'coma') statusBadge = `<span class="status-badge badge-coma">Coma</span>`;
    
    d.className = `bg-black bg-opacity-70 p-4 rounded card border-l-4 shadow-xl flex flex-col justify-between ${borderCol}`;
    d.onclick = () => window.openSheet(c.id);
    
    const mediaSrc = c.imageSrc ? renderMedia(c.imageSrc, "w-full h-full object-cover") : `<div class="w-full h-full flex items-center justify-center text-2xl text-gray-500"><i class="fa-solid fa-user"></i></div>`;
    
    d.innerHTML = `
        <div class="flex items-start gap-4 mb-3">
            <div class="w-14 h-14 rounded bg-black bg-opacity-50 border border-gray-700 overflow-hidden shrink-0">${mediaSrc}</div>
            <div class="min-w-0 flex-grow">
                <div class="flex justify-between items-start gap-1">
                    <h5 class="text-gold font-heading font-bold uppercase text-sm truncate drop-shadow-sm">${c.name}</h5>
                    <div class="flex gap-1 shrink-0">${allegBadge} ${statusBadge}</div>
                </div>
                <p class="text-[9px] text-gray-400 uppercase tracking-widest font-heading mt-1">
                    ${vis === 'private' ? `<span class="text-purple-400 font-bold"><i class="fa-solid fa-lock mr-1"></i>@${c.linkedUsername || 'Personal'}</span>` : (vis === 'unpublished' ? 'Draft' : 'Public')}
                    ${c.summary ? `• ${c.summary}` : ''}
                </p>
            </div>
        </div>
        <div class="grid grid-cols-2 gap-2 bg-wood/60 border border-gray-800 p-2 rounded text-center text-[10px] font-heading text-gray-300">
            <div><span class="text-gray-500 block text-[8px] uppercase">Vitality</span>❤️ ${c.hpCurrent || 0}/${c.hpMax || 0}</div>
            <div><span class="text-gray-500 block text-[8px] uppercase">Alignment</span>⚖️ ${c.summary ? c.summary.split('•').pop() : 'Unknown'}</div>
        </div>
    `;
    return d;
}

// --- SHEET NAVIGATION & BREADCRUMBS ---
window.navigateSheet = (dir) => {
    const validNpcs = characters.filter(c => c.type === 'NPC' && !c.isDeleted);
    const currIdx = validNpcs.findIndex(b => b.id === activeCharId);
    if (currIdx === -1) return;
    const nextIdx = (currIdx + dir + validNpcs.length) % validNpcs.length;
    window.openSheet(validNpcs[nextIdx].id);
};

window.openSheet = (id) => { activeCharId = id; document.getElementById('dashboard-screen').classList.add('hidden-view'); document.getElementById('sheet-screen').classList.remove('hidden-view'); initSheetUI(); syncSheetData(); window.scrollTo(0,0); };
window.closeSheet = () => { activeCharId = null; document.getElementById('sheet-screen').classList.add('hidden-view'); document.getElementById('dashboard-screen').classList.remove('hidden-view'); window.scrollTo(0,0); };

function initSheetUI() {
    const sG = document.getElementById('stats-grid');
    if(!sG || sG.innerHTML !== '') return;
    sG.innerHTML = '';
    STATS.forEach(s => { 
        sG.innerHTML += `
        <div class="stat-box">
            <div class="stat-label" onclick="window.rollDice('${s.toUpperCase()}', window.getStatModValue('${s}'))">${s.toUpperCase()}</div>
            <input type="number" data-key="${s}" class="stat-val font-heading" value="10" onchange="window.calcMods()">
            <div class="stat-mod font-heading" id="mod-${s}" onclick="window.rollDice('${s.toUpperCase()}', window.getStatModValue('${s}'))">+0</div>
        </div>`; 
    });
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
    if (!toast) return;
    document.getElementById('dice-label').textContent = `${label} Roll (${d20} ${modifier >= 0 ? '+' : ''}${modifier})`;
    document.getElementById('dice-result').textContent = total;
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 3500);
};

// --- MARKDOWN PREVIEW PARSER ---
window.renderMarkdown = () => {
    const loreTxt = document.getElementById('lore-editor')?.value;
    const lorePrev = document.getElementById('lore-preview');

    if (lorePrev && window.marked) {
        lorePrev.innerHTML = window.marked.parse(loreTxt || '');
    }
};

function syncSheetData() {
    const char = characters.find(c => c.id === activeCharId); if (!char) return;
    const isDM = activeRole === 'dm';
    
    document.querySelectorAll('#sheet-screen input, #sheet-screen textarea').forEach(el => el.disabled = !isDM);
    document.getElementById('sheet-controls-dm')?.classList.toggle('hidden', !isDM);
    document.getElementById('skill-add-ui')?.classList.toggle('hidden', !isDM);
    document.getElementById('dm-media-controls')?.classList.toggle('hidden', !isDM);
    document.getElementById('sec-dm-notes')?.classList.toggle('hidden-view', !isDM);
    document.getElementById('dm-oversight-panel')?.classList.toggle('hidden-view', !isDM);
    document.getElementById('main-gen-btn')?.classList.toggle('hidden-view', !isDM);
    
    // View-mode markdown toggle
    document.getElementById('lore-editor')?.classList.toggle('hidden', !isDM);
    document.getElementById('lore-preview')?.classList.toggle('hidden', isDM);

    const badge = document.getElementById('sheet-visibility-badge');
    if (badge) {
        const vis = char.visibility || 'public';
        badge.textContent = vis.toUpperCase();
        if(vis === 'private') badge.className = 'bg-purple-900 border border-purple-500 text-purple-200 px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest';
        else if(vis === 'unpublished') badge.className = 'bg-gray-800 border border-gray-500 text-gray-300 px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest';
        else badge.className = 'bg-green-900 border border-green-600 text-parchment px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest';
    }

    document.querySelectorAll('#sheet-screen [data-key]').forEach(el => { el.value = char[el.dataset.key] || (el.type === 'number' ? 0 : ''); });
    
    const sL = document.getElementById('skills-list'); 
    if (sL) {
        sL.innerHTML = '';
        if(!char.skills || char.skills.length === 0) {
            sL.innerHTML = `<p class="text-xs italic text-gray-500">No specific skills listed.</p>`;
        } else {
            char.skills.forEach((sk, i) => { 
                const modVal = parseInt(sk.val) || 0;
                sL.innerHTML += `
                <div class="flex justify-between items-center border-b border-dashed border-[rgba(139,90,43,0.3)] py-1.5 font-serif text-sm text-ink">
                    <span class="font-bold">${sk.name}</span>
                    <div class="flex items-center gap-3">
                        <button onclick="window.rollDice('${sk.name}', ${modVal})" class="font-bold text-blood hover:scale-110 transition-transform cursor-pointer bg-blood/10 px-2 py-0.5 rounded border border-blood/20">${sk.val}</button>
                        ${isDM ? `<button onclick="window.removeSkill(${i})" class="text-blood hover:text-red-600 font-bold text-[10px]">✕</button>` : ''}
                    </div>
                </div>`; 
            });
        }
    }

    const pDisplay = document.getElementById('portrait-media-display');
    if (pDisplay) {
        if (char.imageSrc) { pDisplay.innerHTML = renderMedia(char.imageSrc, "w-full h-full object-cover rounded shadow-inner", char.status === 'dead' ? 'filter: grayscale(1)' : ''); document.getElementById('portrait-placeholder')?.classList.add('hidden'); } 
        else { pDisplay.innerHTML = ''; document.getElementById('portrait-placeholder')?.classList.remove('hidden'); }
    }

    window.calcMods();
    window.renderMarkdown();
}

window.calcMods = () => { STATS.forEach(s => { const el = document.querySelector(`#sheet-screen [data-key="${s}"]`); if (el) { const v = parseInt(el.value) || 10; const m = Math.floor((v - 10) / 2); const modEl = document.getElementById(`mod-${s}`); if (modEl) modEl.textContent = (m >= 0 ? '+' : '') + m; } }); };

// --- FILE DRAG & DROP / CLIPBOARD PASTE HANDLERS ---
const setupImageUploads = () => {
    const frame = document.getElementById('portrait-frame-container');
    const fileInput = document.getElementById('portrait-file-input');

    if (!frame || !fileInput) return;
    frame.onclick = () => { if (activeRole === 'dm') fileInput.click(); };

    frame.ondragover = (e) => { e.preventDefault(); frame.classList.add('dragover'); };
    frame.ondragleave = () => frame.classList.remove('dragover');
    frame.ondrop = (e) => {
        e.preventDefault();
        frame.classList.remove('dragover');
        if (activeRole === 'dm' && e.dataTransfer.files && e.dataTransfer.files[0]) {
            processFile(e.dataTransfer.files[0]);
        }
    };

    document.addEventListener('paste', (e) => {
        if (!activeCharId || activeRole !== 'dm') return;
        const items = (e.clipboardData || e.originalEvent.clipboardData)?.items || [];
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

// --- ATTRIBUTE GENERATOR SYSTEM ---
window.openScoreGenModal = () => { 
    sessionRerollUsed = false; 
    document.getElementById('score-gen-modal')?.classList.remove('hidden'); 
    document.getElementById('gen-results-area')?.classList.add('hidden'); 
    document.getElementById('gen-apply-area')?.classList.add('hidden'); 
    document.getElementById('gen-controls')?.classList.remove('hidden'); 
};

window.generateScores = (method, isReroll = false) => { 
    if (method === 'standard') {
        lastGeneratedScores = [15, 14, 13, 12, 10, 8]; 
    } else { 
        if (isReroll) sessionRerollUsed = true; 
        lastGeneratedScores = Array.from({length: 6}, () => { 
            const r = [getRoll(6), getRoll(6), getRoll(6), getRoll(6)]; 
            r.sort((a,b)=>b-a); 
            return r[0]+r[1]+r[2]; 
        }).sort((a,b)=>b-a); 
    } 
    
    document.getElementById('gen-numbers-display').innerHTML = lastGeneratedScores.map(n => `<span class="score-line-val font-black mx-2 text-2xl text-ink font-serif">${n}</span>`).join(''); 
    
    document.getElementById('assign-grid').innerHTML = STATS.map(s => `
        <div class="bg-[rgba(255,255,255,0.4)] p-2 px-3 rounded flex justify-between items-center border border-gold">
            <span class="font-bold text-[10px] uppercase text-555 font-heading">${s}</span>
            <select data-assign-stat="${s}" class="text-xs font-bold border-none bg-transparent focus:outline-none text-ink">
                <option value="">-</option>
                ${lastGeneratedScores.map((n, i) => `<option value="${i}">${n}</option>`).join('')}
            </select>
        </div>
    `).join(''); 
    
    document.getElementById('gen-results-area')?.classList.remove('hidden'); 
    document.getElementById('gen-apply-area')?.classList.remove('hidden'); 
    document.getElementById('gen-controls')?.classList.add('hidden'); 
    document.getElementById('heroic-reroll-area')?.classList.toggle('hidden', method !== 'heroic' || sessionRerollUsed); 
};

window.randomizeAssignment = () => { 
    const p = [0,1,2,3,4,5].sort(()=>Math.random()-0.5); 
    Array.from(document.querySelectorAll('[data-assign-stat]')).forEach((s,i) => s.value = p[i]); 
};

window.applyScores = async () => { 
    const selects = Array.from(document.querySelectorAll('[data-assign-stat]')); 
    const chosen = selects.map(s => s.value).filter(v => v !== ""); 
    
    if (chosen.length < 6 || new Set(chosen).size < 6) return window.showToast("Assign unique values to all stats"); 
    
    const updates = { scoresGenerated: true }; 
    selects.forEach(s => updates[s.dataset.assignStat] = lastGeneratedScores[parseInt(s.value)]); 
    
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), updates); 
    document.getElementById('score-gen-modal')?.classList.add('hidden'); 
    window.calcMods(); 
};

window.addSkillItem = async () => {
    const name = document.getElementById('skill-name-in')?.value, val = document.getElementById('skill-val-in')?.value;
    if (!name || !activeCharId) return;
    const char = characters.find(c => c.id === activeCharId);
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { skills: [...(char.skills || []), { name, val }] });
    document.getElementById('skill-name-in').value = '';
    document.getElementById('skill-val-in').value = '';
};

window.removeSkill = async (idx) => {
    const char = characters.find(c => c.id === activeCharId); const skills = [...(char.skills || [])]; skills.splice(idx, 1);
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { skills });
};

window.saveCurrentCharacter = (m) => {
    if (!activeCharId || activeRole !== 'dm') return;
    const data = {}; document.querySelectorAll('#sheet-screen [data-key]').forEach(el => data[el.dataset.key] = el.value);
    updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), data);
    if (m) window.showToast("Saved to Archives");
};

window.createChar = async (type, vis, linkedUser = null) => {
    if (!currentUser || activeRole !== 'dm') return;
    try {
        const ref = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), {
            type, visibility: vis, allegiance: 'neutral', linkedUsername: linkedUser, name: `NEW NPC`, summary: "", personality: "", description: "", dmNotes: "", isDeleted: false, status: 'alive', hpMax: 10, hpCurrent: 10, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, profBonus: 2, skills: [], imageSrc: ""
        });
        window.openSheet(ref.id);
    } catch (e) { console.error(e); window.showToast("Failed to create NPC."); }
};

window.updateNpcVisibility = async (v) => { if (activeCharId && activeRole === 'dm') { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { visibility: v }); window.showToast(`Visibility set to ${v.toUpperCase()}`); } };
window.updateNpcAllegiance = async (a) => { if (activeCharId && activeRole === 'dm') { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { allegiance: a }); window.showToast(`Allegiance set to ${a.toUpperCase()}`); } };
window.updateCharStatus = async (s) => { if (activeCharId && activeRole === 'dm') { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { status: s }); window.showToast(`Status updated to ${s.toUpperCase()}`); } };

window.triggerDeleteModal = () => { document.getElementById('delete-modal')?.classList.remove('hidden'); window.resetDeleteModal(); const char = characters.find(c => c.id === activeCharId); document.getElementById('archive-btn')?.classList.toggle('hidden', char.isDeleted); document.getElementById('restore-btn')?.classList.toggle('hidden', !char.isDeleted); };
window.archiveCharacter = async () => { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { isDeleted: true, status: 'dead' }); document.getElementById('delete-modal')?.classList.add('hidden'); window.closeSheet(); window.showToast("Sent to Graveyard.");};
window.restoreCharacter = async () => { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { isDeleted: false, status: 'alive' }); document.getElementById('delete-modal')?.classList.add('hidden'); window.showToast("Restored from Graveyard.");};
window.executePermDelete = async () => { await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId)); document.getElementById('delete-modal')?.classList.add('hidden'); window.closeSheet(); window.showToast("Erased Permanently.");};
window.showPermDeleteConfirm = () => { document.getElementById('delete-stage-1')?.classList.add('hidden'); document.getElementById('delete-stage-confirm')?.classList.remove('hidden'); };
window.resetDeleteModal = () => { document.getElementById('delete-stage-1')?.classList.remove('hidden'); document.getElementById('delete-stage-confirm')?.classList.add('hidden'); };

window.openPrivateLinkModal = (isUpdate = false) => { window._isUpdatePrivate = isUpdate; document.getElementById('private-link-modal')?.classList.remove('hidden'); const field = document.getElementById('private-target-user'); if (field) { field.value = ''; field.focus(); } };
window.confirmCreatePrivateNpc = async () => {
    const target = document.getElementById('private-target-user')?.value.trim().toLowerCase();
    if (!target) return window.showToast("Must enter a username.");
    document.getElementById('private-link-modal')?.classList.add('hidden');
    if (window._isUpdatePrivate && activeCharId) { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', activeCharId), { visibility: 'private', linkedUsername: target }); window.showToast(`Linked to ${target}`);}
    else { window.createChar('NPC', 'private', target); }
};

// --- GLOBAL AUTHENTICATION & INITIALIZATION ---
onAuthStateChanged(auth, async (u) => {
    try {
        setupImageUploads();
        
        if (!u) {
            try { window.location.href = "index.html"; } catch(e) {
                const loadingEl = document.getElementById('initial-loading');
                if (loadingEl) loadingEl.innerHTML = `<i class="fa-solid fa-triangle-exclamation text-6xl text-blood mb-6"></i><h2 class="font-heading text-2xl text-blood">Authentication Required</h2>`;
            }
            return;
        }

        if (u.isAnonymous) {
            currentUser = { uid: u.uid, username: "Guest Traveler", role: 'player' };
        } else {
            try {
                const userDoc = await getDoc(doc(db, 'users', u.uid));
                currentUser = userDoc.exists() ? { uid: u.uid, ...userDoc.data() } : { uid: u.uid, username: u.displayName || 'Traveler', role: 'player' };
            } catch (err) {
                currentUser = { uid: u.uid, username: u.displayName || 'Traveler', role: 'player' };
            }
        }

        activeRole = await (async () => { try { if (currentUser.__admin) return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })(); // DM is per-campaign: the realm's creator (or co-DM)
        const userDisplay = document.getElementById('user-display-name');
        if (userDisplay) userDisplay.innerText = currentUser.username;

        try {
            const campSnap = await getDoc(doc(db, 'campaigns', appId));
            if (campSnap.exists() && campSnap.data().name) {
                const titleEl = document.getElementById('main-campaign-title');
                if (titleEl) titleEl.textContent = campSnap.data().name;
                document.title = campSnap.data().name + " - NPCs"; 
            }
        } catch (err) { 
            console.log("Could not load campaign title:", err); 
        }

        // Toggle DM Features
        const isDM = activeRole === 'dm';
        document.getElementById('create-actions-dm')?.classList.toggle('hidden', !isDM);

        // Safe reveal
        revealDashboard();

        // Real-time listener
        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), (snap) => {
            characters = snap.docs.map(d => ({id: d.id, ...d.data()}));
            window.renderDashboard();
            if (activeCharId) syncSheetData();
        }, (err) => {
            console.error("Firestore listener error:", err);
            revealDashboard();
        });

    } catch (error) {
        console.error("Auth flow error:", error);
        revealDashboard();
    }
});

document.addEventListener('input', (e) => { 
    if (e.target.dataset.key && activeRole === 'dm') { 
        if (autoSaveTimer) clearTimeout(autoSaveTimer); 
        autoSaveTimer = setTimeout(() => window.saveCurrentCharacter(), 1000); 
    } 
});