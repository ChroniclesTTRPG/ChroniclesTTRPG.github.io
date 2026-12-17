import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, deleteDoc, onSnapshot, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// --- CORE UI ---
window.showToast = (m) => {
    const t = document.getElementById('toast');
    if (t) { t.textContent = m; t.style.opacity = 1; setTimeout(() => t.style.opacity = 0, 4000); }
};
const esc = (v) => (window.chrSecurity ? window.chrSecurity.esc(v) : String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const safeUrl = (u) => (window.chrSecurity ? window.chrSecurity.safeUrl(u) : '');

// --- FIREBASE ---
const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e"
};
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- CAMPAIGN SCOPING (appId comes from ?id=, handled by navigation.js too) ---
const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || ['localhost', '127.0.0.1'].includes(window.location.hostname);
if (!appId) {
    if (isPreviewEnv) appId = "demo_campaign";
    else window.location.replace('../nexus.html');
}

let currentUser = null;
let activeRole = 'player';
let deadCharacters = [];
let selectedSoulId = null;

// --- RENDER ---
function renderGraveyard() {
    const container = document.getElementById('graveyard-view-container');
    if (!container) return;
    container.innerHTML = '';

    if (deadCharacters.length === 0) {
        container.innerHTML = `
            <div class="col-span-full text-center py-16 border border-dashed border-gray-700 rounded bg-black bg-opacity-30">
                <i class="fa-solid fa-wind text-5xl mb-4 text-gray-700"></i>
                <h4 class="text-sm font-bold text-gray-500 uppercase tracking-[0.2em] mb-2 font-heading">The Tombs are Empty</h4>
                <p class="text-xs text-gray-600 max-w-xs mx-auto font-serif italic">No souls have perished in this realm... yet.</p>
            </div>`;
        return;
    }

    const isDM = activeRole === 'dm';

    deadCharacters.forEach(c => {
        const img = safeUrl(c.imageSrc);
        const mediaSrc = img
            ? `<img src="${esc(img)}" alt="" class="w-full h-full object-cover">`
            : `<div class="w-full h-full flex items-center justify-center text-3xl text-gray-600"><i class="fa-solid fa-skull"></i></div>`;

        const d = document.createElement('div');
        d.className = 'bg-black bg-opacity-80 rounded card tombstone flex flex-col overflow-hidden cursor-default';

        const dmManageBtn = isDM ? `<button type="button" data-soul-id="${esc(c.id)}" class="manage-soul mt-3 w-full bg-gray-800 hover:bg-gray-700 text-gray-300 py-1.5 rounded text-[9px] font-bold uppercase tracking-widest transition-colors border border-gray-600 font-heading">Manage Soul</button>` : '';

        d.innerHTML = `
            <div class="p-4 md:p-5 relative flex-grow">
                <div class="flex items-center gap-4">
                    <div class="w-14 h-14 rounded bg-black bg-opacity-50 border border-gray-700 overflow-hidden relative shrink-0">${mediaSrc}</div>
                    <div class="flex-grow min-w-0">
                        <h5 class="text-gray-300 font-heading font-bold text-sm md:text-base leading-tight truncate tracking-wider">${esc(c.name || 'Unknown')}</h5>
                        <p class="text-[10px] text-gray-500 uppercase tracking-widest mt-0.5 font-serif italic">Fallen ${esc(c.class || 'Adventurer')} Lvl ${esc(c.level || 1)}</p>
                        ${dmManageBtn}
                    </div>
                </div>
            </div>`;
        container.appendChild(d);
    });
}

document.addEventListener('click', (e) => {
    const btn = e.target.closest('.manage-soul');
    if (btn) window.openSoulManager(btn.dataset.soulId);
});

// --- DM SOUL MANAGEMENT (the realm's DM only; Firestore rules enforce this server-side too) ---
window.openSoulManager = (id) => {
    if (activeRole !== 'dm') return;
    const soul = deadCharacters.find(c => c.id === id);
    if (!soul) return;
    selectedSoulId = id;
    document.getElementById('manage-soul-name').textContent = soul.name || 'Unknown';
    document.getElementById('manage-dead-modal').classList.remove('hidden');
};

window.resurrectCharacter = async () => {
    if (!selectedSoulId || activeRole !== 'dm') return;
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', selectedSoulId), {
            isDeleted: false, status: 'alive', comaActive: false, hpCurrent: 1, dsSucc: 0, dsFail: 0
        });
        window.showToast("Soul Returned to the Living.");
        document.getElementById('manage-dead-modal').classList.add('hidden');
    } catch (e) {
        window.showToast("Resurrection Failed.");
    }
};

window.permDeleteCharacter = async () => {
    if (!selectedSoulId || activeRole !== 'dm') return;
    if (!confirm('Permanently erase this soul? This cannot be undone.')) return;
    try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', selectedSoulId));
        window.showToast("Soul Erased Permanently.");
        document.getElementById('manage-dead-modal').classList.add('hidden');
    } catch (e) {
        window.showToast("Deletion Failed.");
    }
};

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.getElementById('manage-dead-modal')?.classList.add('hidden');
});

// --- AUTH ---
onAuthStateChanged(auth, async (u) => {
    if (!u) {
        window.location.replace('../../home/index.html');
        return;
    }

    try {
        if (u.isAnonymous) {
            currentUser = { uid: u.uid, username: "Guest Traveler" };
        } else {
            const userDoc = await getDoc(doc(db, 'users', u.uid));
            currentUser = userDoc.exists()
                ? { uid: u.uid, ...userDoc.data() }
                : { uid: u.uid, username: u.displayName || 'Traveler' };
        }
        if (u.email === 'admin@chronicles.com') currentUser.__admin = true;

        // DM is per-campaign: the realm's creator (or a co-DM)
        activeRole = await (async () => { try { if (currentUser.__admin) return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })();

        document.getElementById('user-display-name').innerText = currentUser.username || 'Traveler';
        document.getElementById('initial-loading').classList.add('hidden');
        document.getElementById('dashboard-screen').classList.remove('hidden');

        try {
            const campSnap = await getDoc(doc(db, 'campaigns', appId));
            if (campSnap.exists() && campSnap.data().name) {
                document.getElementById('main-campaign-title').textContent = campSnap.data().name;
                document.title = campSnap.data().name + " - Graveyard";
                if (campSnap.data().terminology && window.chrNav) window.chrNav.applyTerms(campSnap.data().terminology);
            }
        } catch (err) { console.log("Could not load campaign title:", err); }

        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), (snap) => {
            deadCharacters = snap.docs
                .map(d => ({ id: d.id, ...d.data() }))
                .filter(c => c.isDeleted === true || c.status === 'dead');
            renderGraveyard();
        });
    } catch (error) {
        document.getElementById('initial-loading').innerHTML = `<h2 class="font-heading text-2xl text-blood">Database Access Denied</h2>`;
    }
});
