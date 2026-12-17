import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, deleteDoc, onSnapshot, addDoc, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// --- CORE UI FUNCTIONS ---
window.showToast = (m) => { 
    const t = document.getElementById('toast'); 
    if(t){ 
        t.textContent=m; 
        t.style.opacity=1; 
        setTimeout(()=>t.style.opacity=0, 3000); 
    } 
};

window.routeTo = (page) => {
    const currentId = new URLSearchParams(window.location.search).get('id') || new URLSearchParams(window.location.search).get('campaignId');
    try {
        if (currentId && currentId !== "demo_campaign") {
            window.location.href = `${page}?id=${currentId}`;
        } else {
            window.location.href = page;
        }
    } catch(e) { window.showToast("Redirects disabled in preview window."); }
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

// --- CAMPAIGN & PAGE SCOPING ---
const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) { appId = "demo_campaign"; } 
    else { try { window.location.href='../nexus.html'; } catch(e) {} }
}

const DB_COLLECTION = `sessionLogs_${appId}`;

let logs = [], activeLogId = null, activeRole = 'player', currentUser = null; 
let autoSaveTimer = null;

window.renderDashboard = () => {
    const grid = document.getElementById('grid-logs');
    if(!grid) return;
    grid.innerHTML = '';
    const isDM = activeRole === 'dm';
    
    let visibleLogs = logs.filter(l => l.visibility === 'public' || isDM).sort((a,b) => (b.sessionNum || 0) - (a.sessionNum || 0));

    if (visibleLogs.length === 0) {
        grid.innerHTML = `<div class="log-empty"><i class="fa-solid fa-book-open"></i><p>The journal is blank. The first adventure has yet to be written.</p></div>`;
        return;
    }

    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    visibleLogs.forEach(l => {
        const d = document.createElement('article');
        const draft = (l.visibility || 'public') === 'unpublished';
        d.className = `log-entry${draft ? ' is-draft' : ''}`;
        d.tabIndex = 0;
        d.setAttribute('role', 'button');
        d.onclick = () => window.openSheet(l.id);
        d.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.openSheet(l.id); } };
        d.innerHTML = `
            <div class="log-seal" aria-hidden="true"><span>Session</span><b>${esc(l.sessionNum || '?')}</b></div>
            <div class="log-page">
                ${draft ? '<span class="log-draft">Draft</span>' : ''}
                <p class="log-meta"><i class="fa-regular fa-calendar"></i> ${esc(l.date || 'Date unknown')} <span>&bull;</span> <i class="fa-solid fa-location-dot"></i> ${esc(l.location || 'Location unknown')}</p>
                <h3 class="log-title">Session ${esc(l.sessionNum || '?')}</h3>
                <p class="log-summary">${esc(l.summary || 'No details recorded...')}</p>
                <span class="log-read">Read the entry <i class="fa-solid fa-feather-pointed"></i></span>
            </div>`;
        grid.appendChild(d);
    });
};

window.openSheet = (id) => { 
    activeLogId = id; 
    document.getElementById('dashboard-screen').classList.add('hidden-view'); 
    document.getElementById('sheet-screen').classList.remove('hidden-view'); 
    syncSheetData(); 
    window.scrollTo(0,0); 
};

window.closeSheet = () => { 
    activeLogId = null; 
    document.getElementById('sheet-screen').classList.add('hidden-view'); 
    document.getElementById('dashboard-screen').classList.remove('hidden-view'); 
    window.scrollTo(0,0); 
};

function syncSheetData() {
    const log = logs.find(c => c.id === activeLogId); if (!log) return;
    const isDM = activeRole === 'dm';
    
    document.querySelectorAll('#sheet-screen input, #sheet-screen textarea').forEach(el => el.disabled = !isDM);

    document.getElementById('sheet-controls-dm').classList.toggle('hidden', !isDM);
    document.getElementById('dm-oversight-panel').classList.toggle('hidden-view', !isDM);
    document.getElementById('dm-intel-overlay')?.classList.toggle('hidden-view', !isDM);

    document.querySelectorAll('.dm-only-view').forEach(el => el.classList.toggle('hidden', !isDM));
    
    const badge = document.getElementById('sheet-visibility-badge');
    const vis = log.visibility || 'public';
    badge.textContent = vis.toUpperCase();
    if(vis === 'unpublished') badge.className = 'bg-gray-800 border border-gray-600 text-gray-300 px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest';
    else badge.className = 'bg-green-900 border border-green-700 text-parchment px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest';

    document.querySelectorAll('#sheet-screen [data-key]').forEach(el => { 
        el.value = log[el.dataset.key] || (el.type === 'number' ? '' : ''); 
    });
}

window.saveLog = (m) => {
    if (!activeLogId || activeRole !== 'dm') return;
    const data = {}; 
    document.querySelectorAll('#sheet-screen [data-key]').forEach(el => data[el.dataset.key] = el.value);
    if (data.sessionNum) data.sessionNum = parseInt(data.sessionNum);
    
    updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, activeLogId), data);
    if (m) window.showToast("Log Synced to Archives");
};

// --- DM ACTIONS (LOGS) ---
window.openNewLogModal = () => {
    document.getElementById('new-log-num').value = logs.length + 1;
    document.getElementById('create-modal').classList.remove('hidden');
};

window.executeCreateLog = async () => {
    if (activeRole !== 'dm') return;
    const num = parseInt(document.getElementById('new-log-num').value) || 1;

    try {
        const ref = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), {
            visibility: 'unpublished', sessionNum: num, date: "", location: "", summary: "",
            sceneOpening: "", sceneGoals: "", sceneChallenges: "", sceneSecrets: "", sceneClosing: "", dmGoals: "", dmNotes: "", createdAt: Date.now()
        });
        document.getElementById('create-modal').classList.add('hidden');
        window.openSheet(ref.id);
        window.showToast("New Log Forged");
    } catch (e) { console.error(e); window.showToast("Failed to create log."); }
};

window.updateLogVisibility = async (v) => { 
    if (activeLogId && activeRole === 'dm') { 
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, activeLogId), { visibility: v }); 
        window.showToast(`Visibility set to ${v.toUpperCase()}`); 
    } 
};

window.triggerDeleteModal = () => { document.getElementById('delete-modal').classList.remove('hidden'); };
window.executePermDelete = async () => { 
    if (activeRole !== 'dm') return;
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, activeLogId)); 
    document.getElementById('delete-modal').classList.add('hidden'); 
    window.closeSheet(); 
    window.showToast("Log Erased from History.");
};

// --- FIREBASE AUTH & LOGS LISTENERS ---
onAuthStateChanged(auth, async (user) => {
    if (!user) {
        try { window.location.href = "index.html"; } catch(e) {
            document.getElementById('initial-loading').innerHTML = `<i class="fa-solid fa-triangle-exclamation text-6xl text-blood mb-6"></i><h2 class="font-heading text-2xl text-blood">Authentication Required</h2>`;
        }
        return;
    }
    
    try {
        if (user.isAnonymous) currentUser = { uid: user.uid, username: "Guest Traveler", role: 'player' };
        else {
            const userDoc = await getDoc(doc(db, 'users', user.uid));
            if (userDoc.exists()) currentUser = { uid: user.uid, ...userDoc.data() };
            else currentUser = { uid: user.uid, username: user.displayName || 'Traveler', role: 'player' };
        }

        activeRole = await (async () => { try { if (currentUser.__admin) return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })(); // DM is per-campaign: the realm's creator (or co-DM)

        if (appId !== "demo_campaign") {
            const campDoc = await getDoc(doc(db, 'campaigns', appId));
            if (campDoc.exists() && campDoc.data().name) {
                const titleEl = document.getElementById('main-campaign-title');
                if (titleEl) titleEl.innerText = campDoc.data().name;
                document.title = `${campDoc.data().name} - Logs`;
            }
        }

        const userDisplay = document.getElementById('user-display-name');
        if (userDisplay) userDisplay.innerText = currentUser.username;
        
        const isDM = activeRole === 'dm';
        if (isDM && document.getElementById('logs-sections').classList.contains('hidden-view') === false) {
            document.getElementById('create-actions-dm')?.classList.remove('hidden');
        } else {
            document.getElementById('create-actions-dm')?.classList.add('hidden');
        }

        document.getElementById('initial-loading').classList.add('hidden');
        document.getElementById('dashboard-screen').classList.remove('hidden-view');

        // Session Logs
        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), (snap) => {
            logs = snap.docs.map(d => ({id: d.id, ...d.data()}));
            window.renderDashboard();
            if (activeLogId) syncSheetData();
        });

    } catch (error) {
        console.error(error);
        document.getElementById('initial-loading').innerHTML = `<h2 class="font-heading text-2xl text-blood">Database Access Denied</h2>`;
    }
});

// Auto-save when DM types
document.addEventListener('input', (e) => { 
    if (e.target.dataset.key && activeRole === 'dm') { 
        if (autoSaveTimer) clearTimeout(autoSaveTimer); 
        autoSaveTimer = setTimeout(() => window.saveLog(), 1000); 
    } 
});

export { app, auth, db, appId, currentUser, activeRole };