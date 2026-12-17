import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { 
    initializeFirestore, 
    collection, 
    doc, 
    getDoc,
    addDoc,
    updateDoc,
    deleteDoc,
    onSnapshot 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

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
export const db = initializeFirestore(app, { experimentalForceLongPolling: true });

// --- CAMPAIGN & PAGE SCOPING ---
const urlParams = new URLSearchParams(window.location.search);
export let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) { appId = "demo_campaign"; } 
    else { try { window.location.href='../nexus.html'; } catch(e) {} }
}

const DB_COLLECTION = `sessionLogs_${appId}`;
let logs = [];
export let activeRole = 'player';
export let currentUser = { uid: "guest", username: "Guest Traveler", role: "player" };
let autoSaveTimer = null;

const defaultLibraryPages = [
    { id: 'handbook', defaultTitle: 'Main Index' },
    { id: 'archive', defaultTitle: 'Library' },
    { id: 'lineages', defaultTitle: 'Lineages' },
    { id: 'backgrounds', defaultTitle: 'Backgrounds' },
    { id: 'vocations', defaultTitle: 'Vocations' },
    { id: 'landmarks', defaultTitle: 'Landmarks' },
    { id: 'script_codex', defaultTitle: 'Script Codex' },
    { id: 'gear_artifacts', defaultTitle: 'Gear & Artifacts' },
];

let libraryPages = defaultLibraryPages.map(p => ({ id: p.id, title: p.defaultTitle }));
const pageId = 'archive';

function renderSidebar() {
    const nav = document.getElementById('library-nav');
    if (!nav) return;

    nav.innerHTML = libraryPages.map(page => {
        const isActive = page.id === pageId;
        const targetUrl = `${page.id}.html?id=${appId}`;
        return `<a href="${targetUrl}" class="sidebar-link ${isActive ? 'active-page' : ''}">${page.title}</a>`;
    }).join('');
}

window.applyTerminology = (terms) => {
    if(!terms) return;
    if (window.chrNav) window.chrNav.applyTerms(terms);
    libraryPages.forEach(page => {
        if(terms[page.id]) {
            page.title = terms[page.id];
        } else {
            const def = defaultLibraryPages.find(p => p.id === page.id);
            page.title = def ? def.defaultTitle : page.id;
        }
    });
    renderSidebar();
};

// --- DYNAMIC TIER SYSTEM FOR SESSION LOGS ---
window.renderPaperStack = () => {
    const stack = document.getElementById('bookshelf-paper-stack');
    if (!stack) return;
    stack.innerHTML = '';

    const isDM = activeRole === 'dm' || activeRole === 'admin';
    let visibleLogs = logs.filter(l => l.visibility === 'public' || isDM).sort((a,b) => (a.sessionNum || 0) - (b.sessionNum || 0));
    const count = visibleLogs.length;

    // 0 Sessions Recorded State
    if (count === 0) {
        stack.innerHTML = `<div class="stacked-session-sheet opacity-60"><span class="sheet-num">S#1</span><span class="sheet-draft">NEW</span></div>`;
        return;
    }

    // TIER 1: 1 - 4 Sessions (Loose Paper Stack)
    if (count < 5) {
        const offsets = [-3, 2, -1, 3];
        visibleLogs.forEach((l, index) => {
            const sheet = document.createElement('div');
            const rot = offsets[index % offsets.length];
            const isDraft = l.visibility === 'unpublished';

            sheet.className = 'stacked-session-sheet';
            sheet.style.transform = `rotate(${rot}deg)`;
            sheet.style.zIndex = index + 5;
            sheet.onclick = (e) => {
                e.stopPropagation();
                window.openSheet(l.id);
            };

            sheet.innerHTML = `
                <span class="sheet-num">S#${l.sessionNum || '?'}</span>
                ${isDraft ? '<span class="sheet-draft">DRAFT</span>' : ''}
            `;
            stack.appendChild(sheet);
        });
        return;
    }

    // TIER 2: 5 - 49 Sessions (Bound Leather Binder)
    if (count < 50) {
        stack.innerHTML = `
            <div class="session-binder" onclick="window.routeTo('sessionlogs.html')">
                <div class="binder-strap"></div>
                <div class="binder-label">${count} Sessions</div>
            </div>
        `;
        return;
    }

    // TIER 3: 50 - 99 Sessions (Single Hardcover Master Tome)
    if (count < 100) {
        stack.innerHTML = `
            <div class="session-tome-single" onclick="window.routeTo('sessionlogs.html')">
                <div class="tome-gold-emboss font-heading">Vol. I</div>
                <div class="tome-sublabel font-heading">${count} Sessions</div>
            </div>
        `;
        return;
    }

    // TIER 4: 100+ Sessions (Two Stacked Master Volumes)
    stack.innerHTML = `
        <div class="session-tome-double flex flex-col gap-1" onclick="window.routeTo('sessionlogs.html')">
            <div class="tome-master-vol volume-top">
                <span class="font-heading">Vol. II (${count - 50}+)</span>
            </div>
            <div class="tome-master-vol volume-bottom">
                <span class="font-heading">Vol. I (1–50)</span>
            </div>
        </div>
    `;
};

// --- SHEET MANAGEMENT LOGIC ---
let activeLogId = null;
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

    document.getElementById('sheet-controls-dm')?.classList.toggle('hidden', !isDM);
    document.getElementById('dm-oversight-panel')?.classList.toggle('hidden-view', !isDM);
    document.getElementById('dm-intel-overlay')?.classList.toggle('hidden-view', !isDM);
    document.querySelectorAll('.dm-only-view').forEach(el => el.classList.toggle('hidden', !isDM));
    
    const badge = document.getElementById('sheet-visibility-badge');
    if (badge) {
        const vis = log.visibility || 'public';
        badge.textContent = vis.toUpperCase();
        if(vis === 'unpublished') badge.className = 'bg-gray-800 border border-gray-600 text-gray-300 px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest';
        else badge.className = 'bg-green-900 border border-green-700 text-parchment px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest';
    }

    document.querySelectorAll('#sheet-screen [data-key]').forEach(el => { 
        el.value = log[el.dataset.key] || ''; 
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

window.openNewLogModal = () => {
    const numInput = document.getElementById('new-log-num');
    if (numInput) numInput.value = logs.length + 1;
    document.getElementById('create-modal')?.classList.remove('hidden');
};

window.executeCreateLog = async () => {
    if (activeRole !== 'dm') return;
    const num = parseInt(document.getElementById('new-log-num').value) || 1;

    try {
        const ref = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), {
            visibility: 'unpublished', sessionNum: num, date: "", location: "", summary: "",
            sceneOpening: "", sceneGoals: "", sceneChallenges: "", sceneSecrets: "", sceneClosing: "", dmGoals: "", dmNotes: "", createdAt: Date.now()
        });
        document.getElementById('create-modal')?.classList.add('hidden');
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

window.triggerDeleteModal = () => { document.getElementById('delete-modal')?.classList.remove('hidden'); };
window.executePermDelete = async () => { 
    if (activeRole !== 'dm') return;
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, activeLogId)); 
    document.getElementById('delete-modal')?.classList.add('hidden'); 
    window.closeSheet(); 
    window.showToast("Log Erased from History.");
};

// --- AUTHENTICATION & CAMPAIGN NAME SYNC ---
const initLibraryApp = () => {
    // Render sidebar links immediately on script startup
    renderSidebar();

    onAuthStateChanged(auth, async (u) => {
        if (!u) {
            const userDisp = document.getElementById('user-display-name');
            if (userDisp) userDisp.innerText = "Guest Traveler";

            document.getElementById('initial-loading')?.classList.add('hidden');
            document.getElementById('dashboard-screen')?.classList.remove('hidden');
            
            renderSidebar();
            window.renderPaperStack();
            return;
        }
        
        try {
            const userDisp = document.getElementById('user-display-name');
            if (u.isAnonymous) {
                if (userDisp) userDisp.innerText = "Guest Traveler";
                currentUser = { uid: u.uid, username: "Guest Traveler", role: 'player' };
            } else {
                const userDoc = await getDoc(doc(db, 'users', u.uid));
                if (userDoc.exists()) {
                    currentUser = { uid: u.uid, ...userDoc.data() };
                    if (u.email === 'admin@chronicles.com') currentUser.__admin = true; // site owner counts as DM
                    if (userDisp) userDisp.innerText = currentUser.username || u.displayName || 'Traveler';
                }
            }

            // Set active role from Firebase user document
            activeRole = await (async () => { try { if (currentUser.__admin) return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })(); // DM is per-campaign: the realm's creator (or co-DM)

            // REVEAL DM CONTROLS
            const isDM = activeRole === 'dm' || activeRole === 'admin';
            if (isDM) {
                document.getElementById('create-actions-dm')?.classList.remove('hidden');
                document.getElementById('dm-bookshelf-controls')?.classList.remove('hidden');
                
                const guideTome = document.getElementById('tome-dmsguide');
                if (guideTome) {
                    guideTome.classList.remove('hidden');
                }
            }

            // DYNAMIC CAMPAIGN NAME & TERMINOLOGY SYNC
            if (appId !== "demo_campaign") {
                onSnapshot(doc(db, 'campaigns', appId), (campDoc) => {
                    if (campDoc.exists()) {
                        const data = campDoc.data();
                        if (data.name) {
                            const titleEl = document.getElementById('main-campaign-title');
                            if (titleEl) titleEl.innerText = data.name;
                            document.title = `${data.name} - Library & Archives`;
                        }
                        if (data.terminology) {
                            window.applyTerminology(data.terminology);
                        } else {
                            renderSidebar();
                        }
                        if (data.customBooks) {
                            customBooks = data.customBooks;
                            window.renderCustomBooks();
                        }
                    } else {
                        renderSidebar();
                    }
                });
            } else {
                renderSidebar();
            }

            // Sync Session Logs for Bookshelf Paper Stack
            onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), (snap) => {
                logs = snap.docs.map(d => ({id: d.id, ...d.data()}));
                window.renderPaperStack();
                if (activeLogId) syncSheetData();
            });

            document.getElementById('initial-loading')?.classList.add('hidden');
            document.getElementById('dashboard-screen')?.classList.remove('hidden');
            
            // Final render pass to ensure sidebar & paper stack are populated
            renderSidebar();
            window.renderPaperStack();

        } catch (error) {
            console.error(error);
            document.getElementById('initial-loading')?.classList.add('hidden');
            document.getElementById('dashboard-screen')?.classList.remove('hidden');
            renderSidebar();
            window.renderPaperStack();
        }
    });
};

document.addEventListener('input', (e) => { 
    if (e.target.dataset.key && activeRole === 'dm') { 
        if (autoSaveTimer) clearTimeout(autoSaveTimer); 
        autoSaveTimer = setTimeout(() => window.saveLog(), 1000); 
    } 
});

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLibraryApp);
} else {
    initLibraryApp();
}

// --- BOOK CONFIGURATION STATE ---
let customBooks = {
    book1: { title: "Archive Library", active: true },
    book2: { title: "Arch Library", active: true }
};

// Render custom book titles and toggle visibility on the shelf
window.renderCustomBooks = () => {
    const book1El = document.getElementById('tome-athenaeum');
    const book1TitleEl = document.getElementById('tome-athenaeum-title');
    const book2El = document.getElementById('tome-repository');
    const book2TitleEl = document.getElementById('tome-repository-title');

    if (book1El && book1TitleEl) {
        book1TitleEl.textContent = customBooks.book1.title || "Archive Library";
        book1El.style.display = customBooks.book1.active ? "flex" : "none";
    }

    if (book2El && book2TitleEl) {
        book2TitleEl.textContent = customBooks.book2.title || "Arch Library";
        book2El.style.display = customBooks.book2.active ? "flex" : "none";
    }
};

window.openBookConfigModal = () => {
    if (activeRole !== 'dm') return;
    document.getElementById('book1-title').value = customBooks.book1.title;
    document.getElementById('book1-active').checked = customBooks.book1.active;
    document.getElementById('book2-title').value = customBooks.book2.title;
    document.getElementById('book2-active').checked = customBooks.book2.active;
    document.getElementById('book-config-modal')?.classList.remove('hidden');
};

window.saveBookConfig = async () => {
    if (activeRole !== 'dm') return;
    
    const updated = {
        book1: {
            title: document.getElementById('book1-title').value.trim() || "Archive Library",
            active: document.getElementById('book1-active').checked
        },
        book2: {
            title: document.getElementById('book2-title').value.trim() || "Arch Library",
            active: document.getElementById('book2-active').checked
        }
    };

    try {
        await updateDoc(doc(db, 'campaigns', appId), { customBooks: updated });
        document.getElementById('book-config-modal')?.classList.add('hidden');
        window.showToast("Bookshelf Updated!");
    } catch (e) {
        console.error(e);
        window.showToast("Failed to save bookshelf state.");
    }
};