import { screen } from "./chat-safety.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, setDoc, onSnapshot, getDoc, addDoc, query, where, getDocs, arrayUnion, arrayRemove, deleteDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { 
    fetchAllPacks, getTotalItems, getIncludedArchivesHTML, injectPackIntoCampaign, 
    deletePackRecord, unarchivePackRecord, addPackDiscussionMessage, removePackDiscussionMessage 
} from "./codex.js";

// --- GLOBAL ERROR BOUNDARY FOR GITHUB PAGES / CORS ISSUES ---
window.addEventListener('error', (event) => {
    const loadingDiv = document.getElementById('initial-loading');
    if (loadingDiv && !loadingDiv.classList.contains('hidden')) {
        loadingDiv.innerHTML = `
            <div class="parchment-bg p-8 rounded border border-blood max-w-md text-center">
                <h2 class="font-heading text-xl text-blood font-bold mb-4">Script Execution Error</h2>
                <p class="text-sm font-serif text-ink mb-4">${event.message}</p>
                <p class="text-xs text-gray-600 font-bold">If you are on GitHub Pages, make sure your files are uploaded correctly and there are no syntax errors.</p>
            </div>
        `;
    }
});

window.showToast = (m) => { 
    const t = document.getElementById('toast'); 
    if(t){ t.textContent=m; t.style.opacity=1; setTimeout(()=>t.style.opacity=0, 4000); } 
};

// --- Safe-HTML helpers (community content is untrusted) ---
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escJs = (v) => esc(String(v ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));


const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e"
};

const ADMIN_OWNER_EMAIL = "admin@chronicles.com";

let app, auth, db;

try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
} catch (e) {
    document.getElementById('initial-loading').innerHTML = `
        <div class="parchment-bg p-8 rounded border border-blood max-w-md text-center">
            <h2 class="font-heading text-xl text-blood font-bold mb-4">Initialization Error</h2>
            <p class="text-sm font-serif text-ink mb-4">${e.message}</p>
        </div>
    `;
}

let currentUser = null;
let allCampaigns = [];
let availablePacks = [];
let allFetchedPacks = [];
let currentViewingPack = null;
let packMessagesUnsubscribe = null;
let adminModeActive = false;

// Chat State
let dmContactsUnsub = null;
let activeDmUnsub = null;
window.activeChatTargetId = null;
window.activeChatTargetName = "";
window.activeChatIsGroup = false;
window.activeChatMembers = [];
window.myDmContactIds = [];
let dmUnreadCounts = {};
window.globalMessages = [];
window.myMessageLog = []; 

const isGuestUser = () => Boolean(currentUser?.isGuest);

window.showGuestPrompt = () => {
    document.getElementById('guest-prompt-modal')?.classList.remove('hidden');
};

window.openGuestCampaignPreview = (campaign) => {
    document.getElementById('guest-preview-title').textContent = campaign.name || 'Public Realm';
    document.getElementById('guest-preview-description').textContent = campaign.description || 'No description provided.';
    document.getElementById('guest-preview-dm').textContent = campaign.dmName || 'Unknown DM';
    document.getElementById('guest-preview-platform').textContent = getPlatformBadgeLabel(campaign.platform);
    document.getElementById('guest-campaign-preview-modal')?.classList.remove('hidden');
};

const getPlatformBadgeLabel = (platform) => ({
    in_person: 'In-Person',
    minecraft: 'Minecraft VTT',
    vtt_generic: 'Online VTT',
    video_game: 'Video Game',
    text_based: 'Play-by-Post'
}[platform] || 'Unspecified');

window.requirePersistentIdentity = () => {
    if (isGuestUser()) {
        window.showGuestPrompt();
        return false;
    }
    return true;
};

// Friends State
window.myFriends = [];
window.myFriendRequests = [];
let friendsUnsub = null;
let reqsUnsub = null;

window.toggleChatPanel = () => {
    document.getElementById('global-chat-panel')?.classList.toggle('open');
};

window.openChatSettings = () => {
    if (!window.requirePersistentIdentity()) return;
    const checkbox = document.getElementById('setting-block-strangers');
    if (checkbox) checkbox.checked = Boolean(currentUser?.blockStrangers);
    document.getElementById('chat-settings-modal')?.classList.remove('hidden');
};

window.openUsernameModal = () => {
    const modal = document.getElementById('username-prompt-modal');
    const usernameInput = document.getElementById('missing-username-input');
    const ageInput = document.getElementById('missing-age-input');
    const closeButton = document.getElementById('close-username-modal');
    const description = document.getElementById('username-modal-desc');

    if (!modal || !usernameInput || !ageInput) return;
    usernameInput.value = currentUser?.username || '';
    ageInput.value = currentUser?.ageCategory || '';

    const identityRequired = !currentUser?.username || !currentUser?.ageCategory;
    if (closeButton) closeButton.classList.toggle('hidden', identityRequired);
    if (description) description.textContent = identityRequired
        ? 'The archives hold no record of your name. Choose a name and age group to continue.'
        : 'Update the name and age group shown to other travelers.';
    modal.classList.remove('hidden');
    usernameInput.focus();
};

window.setUsername = async () => {
    if (!currentUser) return;

    const usernameInput = document.getElementById('missing-username-input');
    const ageInput = document.getElementById('missing-age-input');
    const username = usernameInput?.value.trim();
    const ageCategory = ageInput?.value || currentUser.ageCategory;

    if (!username) return window.showToast('Enter a display name first.');
    if (!ageCategory) return window.showToast('Select an age group first.');

    try {
        await updateDoc(doc(db, 'users', currentUser.uid), { username, ageCategory });
        
        currentUser.username = username;
        currentUser.ageCategory = ageCategory;
        
        document.getElementById('user-display-name').innerText = username;
        document.getElementById('username-prompt-modal')?.classList.add('hidden');
        window.showToast('Identity updated.');

        if (typeof renderCampaigns === 'function') renderCampaigns();

    } catch (error) {
        console.error('Identity update failed:', error);
        window.showToast('Could not update your identity.');
    }
};

window.saveChatSettings = async () => {
    if (!currentUser) return;

    const checkbox = document.getElementById('setting-block-strangers');
    const blockStrangers = Boolean(checkbox?.checked);
    try {
        await updateDoc(doc(db, 'users', currentUser.uid), { blockStrangers });
        currentUser.blockStrangers = blockStrangers;
        document.getElementById('chat-settings-modal')?.classList.add('hidden');
        window.showToast('Messaging settings saved.');
    } catch (error) {
        console.error('Chat settings save failed:', error);
        window.showToast('Could not save messaging settings.');
    }
};

const getFriendUid = (friend) => typeof friend === 'string' ? friend : friend?.uid;
const getFriendName = (friend) => typeof friend === 'string' ? friend : (friend?.username || 'Traveler');

window.renderFriends = () => {
    const list = document.getElementById('friends-view-list');
    const requests = document.getElementById('friends-view-reqs');
    if (!list || !requests) return;

    list.innerHTML = window.myFriends.length
        ? window.myFriends.map((friend) => `<div class="flex items-center justify-between bg-black/10 border border-gray-300 rounded p-2"><span class="font-heading text-xs text-ink">${esc(getFriendName(friend))}</span><button class="text-[10px] text-blood font-bold uppercase" data-friend-id="${esc(getFriendUid(friend))}" data-friend-name="${esc(getFriendName(friend))}">Whisper</button></div>`).join('')
        : '<p class="text-center text-gray-600 text-xs italic py-4">Your ledger is empty.</p>';

    list.querySelectorAll('[data-friend-id]').forEach((button) => {
        button.addEventListener('click', () => {
            document.getElementById('friends-modal')?.classList.add('hidden');
            window.openWhisper?.(button.dataset.friendId, button.dataset.friendName);
        });
    });

    requests.innerHTML = window.myFriendRequests.length
        ? window.myFriendRequests.map((request, index) => `<div class="flex items-center justify-between bg-black/10 border border-gray-300 rounded p-2"><span class="font-heading text-xs text-ink">${esc(request.username || 'Traveler')}</span><span class="flex gap-2"><button class="text-[10px] text-green-800 font-bold uppercase" data-accept-request="${index}">Accept</button><button class="text-[10px] text-blood font-bold uppercase" data-reject-request="${index}">Decline</button></span></div>`).join('')
        : '<p class="text-center text-gray-600 text-xs italic py-4">No pending requests.</p>';

    requests.querySelectorAll('[data-accept-request]').forEach((button) => {
        button.addEventListener('click', () => window.acceptFriendRequest(Number(button.dataset.acceptRequest)));
    });
    requests.querySelectorAll('[data-reject-request]').forEach((button) => {
        button.addEventListener('click', () => window.rejectFriendRequest(Number(button.dataset.rejectRequest)));
    });

    const requestCount = window.myFriendRequests.length;
    document.getElementById('req-tab-badge')?.classList.toggle('hidden', requestCount === 0);
    document.getElementById('req-tab-badge').textContent = requestCount;
    document.getElementById('global-friends-badge')?.classList.toggle('hidden', requestCount === 0);
    document.getElementById('global-friends-badge').textContent = requestCount;
};

window.initFriendsSync = () => {
    if (!currentUser || currentUser.isGuest || friendsUnsub) return;
    friendsUnsub = onSnapshot(doc(db, 'users', currentUser.uid), (snapshot) => {
        const data = snapshot.data() || {};
        window.myFriends = data.friends || [];
        window.myFriendRequests = data.friendRequests || [];
        window.renderFriends();
    }, (error) => console.error('Friends listener failed:', error));
};

window.openFriendsModal = () => {
    if (!window.requirePersistentIdentity()) return;
    document.getElementById('friends-modal')?.classList.remove('hidden');
    window.switchFriendTab('list');
    window.renderFriends();
};

window.switchFriendTab = (tab) => {
    const views = { list: 'friends-view-list', reqs: 'friends-view-reqs', search: 'friends-view-search' };
    Object.entries(views).forEach(([name, id]) => {
        document.getElementById(id)?.classList.toggle('hidden', name !== tab);
        document.getElementById(`tab-friends-${name === 'reqs' ? 'reqs' : name === 'search' ? 'search' : 'list'}`)?.classList.toggle('border-blood', name === tab);
    });
};

window.searchUsersForFriend = async () => {
    const input = document.getElementById('friend-search-input');
    const results = document.getElementById('friend-search-results');
    const name = input?.value.trim();
    if (!name || !results) return;

    results.textContent = 'Searching...';
    try {
        const snapshot = await getDocs(query(collection(db, 'users'), where('username', '==', name)));
        results.innerHTML = '';
        snapshot.docs.filter((userDoc) => userDoc.id !== currentUser.uid).forEach((userDoc) => {
            const data = userDoc.data();
            const row = document.createElement('div');
            row.className = 'flex items-center justify-between bg-black/10 border border-gray-300 rounded p-2';
            row.innerHTML = `<span class="font-heading text-xs text-ink"></span><button class="text-[10px] text-blood font-bold uppercase">Add</button>`;
            row.querySelector('span').textContent = data.username || 'Traveler';
            row.querySelector('button').addEventListener('click', () => window.sendFriendRequest(userDoc.id, data.username || 'Traveler'));
            results.appendChild(row);
        });
        if (!results.children.length) results.innerHTML = '<p class="text-center text-gray-600 text-xs italic py-4">No traveler found.</p>';
    } catch (error) {
        console.error('Friend search failed:', error);
        results.textContent = 'Search failed.';
    }
};

window.sendFriendRequest = async (targetUid, targetName) => {
    if (!window.requirePersistentIdentity()) return;
    try {
        await updateDoc(doc(db, 'users', targetUid), {
            friendRequests: arrayUnion({ uid: currentUser.uid, username: currentUser.username || 'Traveler' })
        });
        window.showToast(`Friend request sent to ${targetName}.`);
    } catch (error) {
        console.error('Friend request failed:', error);
        window.showToast('Friend request failed.');
    }
};

window.acceptFriendRequest = async (index) => {
    const request = window.myFriendRequests[index];
    if (!request?.uid) return;
    try {
        await updateDoc(doc(db, 'users', currentUser.uid), {
            friends: arrayUnion(request),
            friendRequests: window.myFriendRequests.filter((_, requestIndex) => requestIndex !== index)
        });
        await updateDoc(doc(db, 'users', request.uid), {
            friends: arrayUnion({ uid: currentUser.uid, username: currentUser.username || 'Traveler' })
        });
    } catch (error) {
        console.error('Accept friend request failed:', error);
        window.showToast('Could not accept request.');
    }
};

window.rejectFriendRequest = async (index) => {
    try {
        await updateDoc(doc(db, 'users', currentUser.uid), {
            friendRequests: window.myFriendRequests.filter((_, requestIndex) => requestIndex !== index)
        });
    } catch (error) {
        console.error('Reject friend request failed:', error);
        window.showToast('Could not decline request.');
    }
};

window.sendFriendRequestFromModal = () => {
    if (!window.requirePersistentIdentity()) return;
    if (window.activeChatTargetId) {
        window.sendFriendRequest(window.activeChatTargetId, window.activeChatTargetName);
    }
};

// Download Progress Helpers
const showDownloadScreen = (packName) => {
    const overlay = document.getElementById('pack-download-loading');
    const title = document.getElementById('download-loading-title');
    const bar = document.getElementById('download-progress-bar');
    const text = document.getElementById('download-progress-text');
    
    title.innerText = `Injecting ${packName}...`;
    bar.style.width = '0%';
    text.innerText = '0%';
    overlay.classList.remove('hidden');
};

const updateDownloadProgress = (percent, subtitle = null) => {
    const bar = document.getElementById('download-progress-bar');
    const text = document.getElementById('download-progress-text');
    const subText = document.getElementById('download-loading-subtitle');
    
    if (bar) bar.style.width = `${percent}%`;
    if (text) text.innerText = `${percent}%`;
    if (subtitle && subText) subText.innerText = subtitle;
};

const hideDownloadScreen = () => {
    document.getElementById('pack-download-loading').classList.add('hidden');
};

const checkRateLimit = (text) => {
    const now = Date.now();
    window.myMessageLog = window.myMessageLog.filter(t => now - t.time < 10000);

    if (window.myMessageLog.length >= 5) {
        window.showToast("You are speaking too quickly. Please wait a moment.");
        return false;
    }
    if (window.myMessageLog.length > 0 && window.myMessageLog[window.myMessageLog.length - 1].text === text) {
        window.showToast("Do not repeat yourself, traveler.");
        return false;
    }
    if (currentUser.mutedUntil && currentUser.mutedUntil > now) {
        const minLeft = Math.ceil((currentUser.mutedUntil - now) / 60000);
        window.showToast(`You have been silenced for ${minLeft} more minutes.`);
        return false;
    }
    if (currentUser.isBanned) {
        window.showToast("You are banished. Action denied.");
        return false;
    }
    window.myMessageLog.push({time: now, text: text});
    return true;
}

const isUserBlocked = (uid) => {
    return (currentUser.blockedUsers || []).includes(uid);
};

window.isAllowedContact = (targetUid) => {
    if (!currentUser) return false;
    if (currentUser.ageCategory !== 'under_17') return true;
    if (targetUid === ADMIN_OWNER_EMAIL || (adminModeActive && targetUid === currentUser.uid)) return true; 
    
    const myCampaigns = allCampaigns.filter(c => (currentUser.joinedCampaigns || []).includes(c.id));
    const allowedDmIds = myCampaigns.map(c => c.dmId);
    return allowedDmIds.includes(targetUid);
};

function generateCode() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function getPlatformBadge(platform) {
    switch (platform) {
        case 'in_person':
            return `<span class="bg-amber-900 text-amber-200 border border-amber-700 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md"><i class="fa-solid fa-dice-d20 text-[7px] mr-1"></i>In-Person</span>`;
        case 'minecraft':
            return `<span class="bg-emerald-900 text-emerald-200 border border-emerald-700 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md"><i class="fa-solid fa-cube text-[7px] mr-1"></i>Minecraft VTT</span>`;
        case 'vtt_generic':
            return `<span class="bg-purple-900 text-purple-200 border border-purple-700 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md"><i class="fa-solid fa-desktop text-[7px] mr-1"></i>Online VTT</span>`;
        case 'video_game':
            return `<span class="bg-cyan-900 text-cyan-200 border border-cyan-700 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md"><i class="fa-solid fa-gamepad text-[7px] mr-1"></i>Video Game</span>`;
        case 'text_based':
            return `<span class="bg-gray-800 text-gray-300 border border-gray-600 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md"><i class="fa-solid fa-feather text-[7px] mr-1"></i>Play-by-Post</span>`;
        default:
            return '';
    }
}
window.showDmTutorial = () => {
    document.getElementById('dm-newbie-prompt-modal')?.classList.add('hidden');
    document.getElementById('dm-tutorial-modal')?.classList.remove('hidden');
};

window.showPlayerTutorial = () => {
    document.getElementById('player-newbie-prompt-modal')?.classList.add('hidden');
    document.getElementById('player-tutorial-modal')?.classList.remove('hidden');
};

window.closePlayerOnboarding = () => {
    document.getElementById('player-newbie-prompt-modal')?.classList.add('hidden');
    document.getElementById('player-tutorial-modal')?.classList.add('hidden');
    if (window.pendingRedirectId) {
        try { window.location.href = `campaign/characters.html?id=${window.pendingRedirectId}`; } 
        catch(e) { window.showToast("Redirects disabled in preview window."); }
        window.pendingRedirectId = null;
    }
};

window.toggleAdminMode = () => {
    adminModeActive = !adminModeActive;
    const btn = document.getElementById('btn-admin-terminal');
    const clearTavernBtn = document.getElementById('btn-clear-tavern');
    if (adminModeActive) {
        btn.classList.add('admin-glow');
        if (clearTavernBtn) clearTavernBtn.classList.remove('hidden');
        window.showToast("Admin Override Active. You see all.");
    } else {
        btn.classList.remove('admin-glow');
        if (clearTavernBtn) clearTavernBtn.classList.add('hidden');
        window.showToast("Admin Override Deactivated.");
    }
    renderCampaigns(); 
    if (window.renderGlobalChat) window.renderGlobalChat(); 
    if (window.activeChatTargetId) {
        window.openDirectMessage(window.activeChatTargetId, window.activeChatTargetName, window.activeChatIsGroup, window.activeChatMembers.join(','));
    }
};

// --- GAME SYSTEM & CAMPAIGN STYLE ---
const SYSTEMS = {
    'Fantasy d20': { dnd2014: 'D&D 2014 (5e)', dnd2024: 'D&D 2024 (5e Revised)', pf2e: 'Pathfinder 2e', '13thage': '13th Age' },
    'Narrative Fantasy': { daggerheart: 'Daggerheart', candela: 'Candela Obscura', blades: 'Blades in the Dark', dragonage: 'Dragon Age RPG' },
    'Sci-Fi & Space Opera': { swerpg: 'Star Wars (Edge / Age of Rebellion)', starfinder: 'Starfinder (1e / 2e)', masseffect: 'Mass Effect (N7 / 5e)', traveller: 'Traveller' },
    'Grimdark & Intrigue': { asoiaf: 'A Song of Ice and Fire RPG', wfrp: 'Warhammer Fantasy Roleplay', cyberpunk: 'Cyberpunk RED', witcher: 'The Witcher TTRPG' },
    Other: { other: 'Other / Homebrew' }
};
const STYLES = { dungeon: 'Dungeon Crawl / Hack-and-Slash', epic: "Epic Hero's Quest", hexcrawl: 'Hexcrawl / Sandbox', intrigue: 'Political Intrigue', mystery: 'Mystery / Investigation', heist: 'Heist / Caper', survival: 'Survival / Wilderness', war: 'War Campaign', seas: 'High Seas / Treasure Hunt', monster: 'Monster Hunting', other: 'Other / Mixed' };
const systemLabel = (k) => Object.values(SYSTEMS).reduce((f, g) => f || g[k], '');
function fillSystemStyleSelects() {
    ['new', 'edit'].forEach(p => {
        const sys = document.getElementById(`${p}-campaign-system`), sty = document.getElementById(`${p}-campaign-style`);
        if (sys) sys.innerHTML = Object.entries(SYSTEMS).map(([g, o]) => `<optgroup label="${g}">${Object.entries(o).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</optgroup>`).join('');
        if (sty) sty.innerHTML = Object.entries(STYLES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    });
}
fillSystemStyleSelects();

function createCampaignCard(camp, isMine) {
    const d = document.createElement('div');
    d.className = "bg-black bg-opacity-60 rounded-lg card p-5 flex flex-col justify-between group";
    
    const isDM = (currentUser && camp.dmId === currentUser.uid) || adminModeActive;
    
    d.onclick = async () => {
        if (isGuestUser()) {
            window.openGuestCampaignPreview(camp);
            return;
        }
        if (isMine || adminModeActive) {
            try { window.location.href = `campaign/characters.html?id=${camp.id}`; } 
            catch(e) { window.showToast("Redirects disabled in preview window."); }
        } else if (camp.visibility === 'public') {
            await window.joinPublicCampaign(camp.id, camp.name);
            // Redirection is now handled by the onboarding modal close sequence
        } else {
            window.showToast("This realm is private. Ask its Dungeon Master for an invite code.");
        }
    };

    let badges = '';
    if (isDM && !adminModeActive) badges += `<span class="bg-blood text-white px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading font-black shadow-md mr-1">DM</span>`;
    if (isMine) badges += `<span class="bg-green-700 text-white px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading font-black shadow-md mr-1">Joined</span>`;

    if (camp.visibility === 'private') badges += `<span class="bg-gray-800 text-gray-400 border border-gray-600 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md mr-1"><i class="fa-solid fa-lock text-[7px] mr-1"></i>Private</span>`;
    else if (camp.visibility === 'public' && camp.maxPlayers) badges += `<span class="bg-blue-900 text-blue-200 border border-blue-700 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md mr-1"><i class="fa-solid fa-users text-[7px] mr-1"></i>Max ${camp.maxPlayers}</span>`;

    if (systemLabel(camp.system)) badges += `<span class="bg-amber-900 text-amber-200 border border-amber-700 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md mr-1">${esc(systemLabel(camp.system))}</span>`;
    if (STYLES[camp.style]) badges += `<span class="bg-teal-900 text-teal-200 border border-teal-700 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md mr-1">${esc(STYLES[camp.style])}</span>`;
    if (camp.platform) badges += getPlatformBadge(camp.platform);
    if (camp.packName && camp.packName !== 'Blank Slate') badges += `<span class="bg-indigo-900 text-indigo-200 border border-indigo-700 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md mt-1 block w-fit"><i class="fa-solid fa-book-journal-whills text-[7px] mr-1"></i>${esc(camp.packName)}</span>`;

    const editBtn = isDM ? `<button onclick="event.stopPropagation(); window.openEditCampaign('${camp.id}')" class="text-gold hover:text-yellow-400 transition-colors" title="Edit Realm"><i class="fa-solid fa-pen"></i></button>` : '';
    const deleteBtn = isDM ? `<button onclick="event.stopPropagation(); window.deleteCampaign('${camp.id}', '${escJs(camp.name)}', '${camp.dmId}')" class="text-blood hover:text-red-400 transition-colors" title="Delete Realm"><i class="fa-solid fa-trash-can"></i></button>` : '';
    const leaveBtn = (!isDM && isMine && !adminModeActive) ? `<button onclick="event.stopPropagation(); window.leaveCampaign('${camp.id}', '${escJs(camp.name)}')" class="text-gray-400 hover:text-parchment transition-colors" title="Leave Realm"><i class="fa-solid fa-right-from-bracket"></i></button>` : '';

    const descText = camp.description ? `<p class="text-xs text-gray-400 font-serif mb-4 line-clamp-2">${esc(camp.description)}</p>` : '';

    let footerText = 'Click to enter realm';
    if (isDM || adminModeActive) footerText = `Code: <span class="text-white bg-gray-800 px-1 rounded">${esc(camp.inviteCode)}</span>`;
    else if (!isMine && camp.visibility === 'public') footerText = '<span class="text-gold group-hover:text-yellow-300 transition-colors"><i class="fa-solid fa-door-open mr-1"></i> Click to Join Realm</span>';

    d.innerHTML = `
        <div>
            <div class="flex justify-between items-start mb-2">
                <div class="flex-grow pr-4">
                    <h3 class="text-xl font-heading font-bold text-gold drop-shadow leading-tight m-0 mb-1 flex flex-wrap items-center gap-1">
                        ${esc(camp.name)}
                    </h3>
                    <div class="flex flex-wrap gap-1 items-center">${badges}</div>
                </div>
                <div class="flex flex-col items-end gap-3 shrink-0 pt-1">
                    ${editBtn}
                    ${deleteBtn}
                    ${leaveBtn}
                </div>
            </div>
            <p class="text-xs text-gray-500 font-serif italic mb-2">Run by ${esc(camp.dmName || 'Unknown DM')}</p>
            ${descText}
        </div>
        <div class="border-t border-gray-700 pt-3 flex justify-between items-center mt-2">
            <span class="text-[9px] text-gray-500 uppercase font-heading tracking-widest">${footerText}</span>
            <i class="fa-solid fa-chevron-right text-gray-600 group-hover:text-gold transition-colors text-xs"></i>
        </div>
    `;
    return d;
}

function renderCampaigns() {
    const myGrid = document.getElementById('my-adventures-grid');
    const pubGrid = document.getElementById('public-realms-grid');
    
    myGrid.innerHTML = ''; 
    pubGrid.innerHTML = '';

    const joinedIds = currentUser?.joinedCampaigns || [];

    if (adminModeActive) {
        document.getElementById('grid-title-1').innerHTML = '<i class="fa-solid fa-triangle-exclamation text-red-500 mr-2"></i> Owner Archive Override (All Realms)';
        document.getElementById('grid-title-2').classList.add('hidden');
        pubGrid.classList.add('hidden');

        allCampaigns.forEach(camp => {
            myGrid.appendChild(createCampaignCard(camp, false)); 
        });
    } else {
        document.getElementById('grid-title-1').innerText = 'My Adventures';
        document.getElementById('grid-title-2').classList.remove('hidden');
        pubGrid.classList.remove('hidden');

        allCampaigns.forEach(camp => {
            const isMine = joinedIds.includes(camp.id) || camp.dmId === currentUser.uid;
            
            if (isMine) {
                myGrid.appendChild(createCampaignCard(camp, true));
            } else if (camp.visibility === 'public') {
                pubGrid.appendChild(createCampaignCard(camp, false));
            }
        });
    }

    if (myGrid.children.length === 0) {
        myGrid.innerHTML = `<div class="col-span-full py-4 text-center border border-dashed border-gray-800 rounded bg-black bg-opacity-30"><p class="text-gray-500 text-xs italic font-serif">No adventures found.</p></div>`;
    }
    if (pubGrid.children.length === 0 && !adminModeActive) {
        pubGrid.innerHTML = `<div class="col-span-full py-4 text-center border border-dashed border-gray-800 rounded bg-black bg-opacity-30"><p class="text-gray-500 text-xs italic font-serif">No public realms are currently available.</p></div>`;
    }
}

// --- CODEX PACK MODAL HANDLERS ---
window.openPacksModal = async () => {
    const grid = document.getElementById('packs-grid');
    grid.innerHTML = '';

    allFetchedPacks = await fetchAllPacks(db, currentUser);

    if (allFetchedPacks.length === 0) {
        grid.innerHTML = `<div class="col-span-full py-8 text-center"><p class="text-gray-400 font-serif italic">No packs found in the archives.</p></div>`;
    } else {
        grid.innerHTML = allFetchedPacks.map(pack => {
            const iconClass = pack.icon || 'fa-solid fa-book-journal-whills';
            const downloadCount = pack.downloads || 0;
            return `
            <div class="card p-5 rounded-lg flex flex-col relative bg-black/60 border border-gray-700 ${pack.isDeleted ? 'opacity-70 grayscale' : ''}" onclick="window.openPackDetails('${pack.id}')">
                ${pack.isDeleted ? '<div class="absolute top-2 left-2 bg-red-900 text-white px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md z-10">Archived</div>' : ''}
                ${pack.isPrivate ? '<div class="absolute top-2 right-2 text-gray-500" title="Private Pack"><i class="fa-solid fa-lock text-xs"></i></div>' : '<div class="absolute top-2 right-2 text-indigo-400" title="Public Pack"><i class="fa-solid fa-globe text-xs"></i></div>'}
                <i class="${iconClass} text-3xl mb-3 ${pack.isDeleted ? 'text-gray-500' : 'text-gold'}"></i>
                <h3 class="font-heading text-sm font-bold text-white uppercase mb-1 drop-shadow-md">${esc(pack.name)}</h3>
                <p class="text-xs text-gray-400 mb-3 line-clamp-3 font-serif">${esc(pack.description || 'No description provided.')}</p>
                <div class="border-t border-gray-700 pt-2 flex flex-col mt-auto gap-1">
                    <div class="flex justify-between items-center">
                        <span class="text-[9px] text-gold font-bold uppercase tracking-widest">v${pack.version || 1} • Records: ${getTotalItems(pack)}</span>
                        <span class="text-[9px] text-gray-500 italic">By ${esc(pack.authorName || 'Unknown')}</span>
                    </div>
                    <div class="flex justify-start items-center text-[9px] text-gray-400 font-bold uppercase tracking-widest mt-1">
                        <i class="fa-solid fa-download mr-1"></i> ${downloadCount} Downloads
                    </div>
                </div>
            </div>
            `;
        }).join('');
    }
    document.getElementById('packs-modal').classList.remove('hidden');
};

const LEVEL_NOTES = {
    milestone: 'Players see a <b>Level Up</b> button whenever you grant a milestone. No bookkeeping, just story.',
    xp: 'You award XP after encounters and quests. A player\'s <b>Level Up</b> button lights up the moment they reach the next threshold.'
};
window.pickLevelingMode = (which, mode) => {
    mode = mode === 'xp' ? 'xp' : 'milestone';
    const input = document.getElementById(`${which}-campaign-leveling`);
    if (!input) return;
    input.value = mode;
    const wrap = input.parentElement;
    wrap.querySelectorAll('.lvl-mode-card').forEach(c => {
        const on = c.dataset.mode === mode;
        c.classList.toggle('sel', on);
        c.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    const note = document.getElementById(`${which}-campaign-leveling-note`);
    if (note) note.innerHTML = LEVEL_NOTES[mode];
};

window.openCreateCampaign = () => {
    if (!window.requirePersistentIdentity()) return;
    document.getElementById('create-campaign-modal')?.classList.remove('hidden');
};

window.joinByCode = async () => {
    if (!window.requirePersistentIdentity()) return;

    const codeInput = document.getElementById('invite-code-input');
    const code = codeInput?.value.trim().toUpperCase();

    if (!code) {
        window.showToast('Enter a valid invite code to join a realm.');
        return;
    }

    const campaign = allCampaigns.find(c => c.inviteCode === code);

    if (!campaign) {
        window.showToast('No realm found with that code.');
        return;
    }

    if (currentUser.joinedCampaigns && currentUser.joinedCampaigns.includes(campaign.id)) {
        window.showToast('You are already a member of this realm.');
        return;
    }

    try {
        await updateDoc(doc(db, 'users', currentUser.uid), {
            joinedCampaigns: arrayUnion(campaign.id)
        });
        window.showToast(`Joined ${campaign.name}.`);
        if (codeInput) codeInput.value = '';
        window.pendingRedirectId = campaign.id; 
        document.getElementById('player-newbie-prompt-modal')?.classList.remove('hidden');
    } catch (error) {
        console.error('Join campaign failed:', error);
        window.showToast('Could not join this realm.');
    }
};

window.joinPublicCampaign = async (id, name) => {
    if (!window.requirePersistentIdentity()) return false;
    if (!currentUser || currentUser.isGuest) return false;

    try {
        await updateDoc(doc(db, 'users', currentUser.uid), {
            joinedCampaigns: arrayUnion(id)
        });
        window.showToast(`Joined ${name}.`);
        window.pendingRedirectId = id; 
        document.getElementById('player-newbie-prompt-modal')?.classList.remove('hidden');
        return true;
    } catch (error) {
        console.error('Join campaign failed:', error);
        window.showToast('Could not join this realm.');
        return false;
    }
};

window.openPackDetails = (id) => {
    currentViewingPack = allFetchedPacks.find(p => p.id === id);
    if (!currentViewingPack) return;
    
    if (currentViewingPack.isDeleted) {
        document.getElementById('pd-title').innerHTML = `${esc(currentViewingPack.name)} <span class="text-[10px] bg-red-900 text-white px-2 py-1 rounded ml-2 align-middle shadow-md tracking-widest">ARCHIVED</span>`;
    } else {
        document.getElementById('pd-title').innerText = currentViewingPack.name;
    }
    
    document.getElementById('pd-author').innerText = `By ${esc(currentViewingPack.authorName)}`;
    document.getElementById('pd-version').innerText = `v${currentViewingPack.version || 1}`;
    document.getElementById('pd-downloads').innerHTML = `<i class="fa-solid fa-download mr-1"></i>${currentViewingPack.downloads || 0}`;
    document.getElementById('pd-desc').innerText = currentViewingPack.description || 'No description provided.';
    document.getElementById('pd-notes').innerText = currentViewingPack.updateNotes || 'Initial publication.';
    
    const archivesContainer = document.getElementById('pd-included-archives');
    if (archivesContainer) archivesContainer.innerHTML = getIncludedArchivesHTML(currentViewingPack);

    const pdOwnerPanel = document.getElementById('pd-owner-panel');
    if (pdOwnerPanel) pdOwnerPanel.classList.toggle('hidden', !adminModeActive);

    const isAdmin = currentViewingPack.authorId === currentUser.uid;
    
    if (isAdmin || adminModeActive) {
        const adminPanel = document.getElementById('pd-admin-panel');
        if (adminPanel) adminPanel.classList.remove('hidden');
        
        const isArchived = currentViewingPack.isDeleted;
        document.getElementById('pd-btn-archive')?.classList.toggle('hidden', isArchived);
        document.getElementById('pd-btn-unarchive')?.classList.toggle('hidden', !isArchived);
        document.getElementById('pd-admin-perm-delete')?.classList.remove('hidden');
    } else {
        document.getElementById('pd-admin-panel')?.classList.add('hidden');
    }

    const campaignsList = document.getElementById('pd-campaigns-list');
    const relatedCamps = allCampaigns.filter(c => c.packName === currentViewingPack.name && c.visibility === 'public');
    
    if (relatedCamps.length === 0) {
        campaignsList.innerHTML = `<p class="text-xs text-gray-500 italic font-serif bg-black/30 p-3 rounded">No public realms are currently using this codex.</p>`;
    } else {
        campaignsList.innerHTML = relatedCamps.map(camp => {
            const joinedIds = currentUser?.joinedCampaigns || [];
            const isJoined = joinedIds.includes(camp.id) || camp.dmId === currentUser.uid;
            
            let actionBtn = '';
            if (isJoined) {
                actionBtn = `<span class="text-[10px] text-green-500 font-bold uppercase tracking-widest"><i class="fa-solid fa-check mr-1"></i>Joined</span>`;
            } else if (!currentUser.isGuest) {
                actionBtn = `<button onclick="window.joinPublicCampaign('${camp.id}', '${escJs(camp.name)}')" class="bg-gray-800 hover:bg-gray-700 text-gold px-3 py-1 rounded text-[10px] font-bold uppercase tracking-widest transition-colors border border-gray-600">Join Realm</button>`;
            } else {
                actionBtn = `<span class="text-[10px] text-gray-600 uppercase tracking-widest">Sign in to join</span>`;
            }

            return `
            <div class="bg-black/40 border border-gray-700 p-3 rounded flex justify-between items-center transition-colors hover:border-gray-500">
                <div>
                    <h4 class="text-sm font-bold text-white font-heading">${esc(camp.name)}</h4>
                    <p class="text-[10px] text-gray-400 italic font-serif">Run by ${esc(camp.dmName)}</p>
                </div>
                <div>${actionBtn}</div>
            </div>
            `;
        }).join('');
    }

    if (!currentUser.isGuest) {
        document.getElementById('pd-right-col').classList.remove('hidden');
        document.getElementById('pd-right-col-player').classList.add('hidden');
        
        const pathArgs = currentViewingPack.isPrivate
            ? ['artifacts', 'global_codex', 'users', currentViewingPack.authorId, 'scriptPacks', id, 'messages']
            : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', id, 'messages'];

        if (packMessagesUnsubscribe) packMessagesUnsubscribe();
        packMessagesUnsubscribe = onSnapshot(collection(db, ...pathArgs), (snap) => {
            const msgs = snap.docs.map(d => ({id: d.id, ...d.data()})).sort((a,b) => a.timestamp - b.timestamp);
            const container = document.getElementById('pd-messages-container');
            
            if (msgs.length === 0) {
                container.innerHTML = `<div class="text-center py-4 text-xs italic text-gray-500">No messages yet. Start the discussion!</div>`;
            } else {
                container.innerHTML = msgs.map(m => {
                    if (isUserBlocked(m.authorId)) return '';

                    const isMe = m.authorId === currentUser.uid;
                    const deleteBtn = (adminModeActive && !m.isDeleted) ? `<button onclick="window.deletePackMessage('${m.id}')" class="text-gray-600 hover:text-red-500 transition-colors ml-2" title="Delete Message"><i class="fa-solid fa-trash-can"></i></button>` : '';
                    const reportBtn = (!isMe && !m.isDeleted) ? `<button onclick="window.promptReportUser('${m.authorId}', '${escJs(m.authorName)}', '${escJs(String(m.text).substring(0, 200))}', '${[...pathArgs, m.id].join('/')}')" class="text-gray-500 hover:text-yellow-500 ml-2" title="Report User"><i class="fa-solid fa-flag"></i></button>` : '';

                    let msgContent = esc(m.text);
                    let deletedClass = '';
                    
                    if (m.isDeleted) {
                        if (adminModeActive) {
                            deletedClass = 'deleted-msg-admin';
                            msgContent = `<span class="text-red-500 font-bold uppercase text-[9px] block mb-1">Deleted by ${esc(m.deletedBy)}</span>` + esc(m.text);
                        } else {
                            return `<div class="p-3 bg-black/40 rounded border border-gray-700 relative group"><p class="text-[10px] text-gray-600 italic">This message was removed by the archives.</p></div>`;
                        }
                    }

                    return `
                    <div class="p-3 bg-black/40 rounded border border-gray-700 relative group ${deletedClass}">
                        <div class="flex justify-between items-start text-[10px] font-heading mb-1 border-b border-gray-700 pb-1">
                            <span class="${m.authorId === currentViewingPack.authorId ? 'text-indigo-400' : 'text-gold'} font-bold uppercase">${esc(m.authorName)} ${m.authorId === currentViewingPack.authorId ? '<i class="fa-solid fa-crown ml-1" title="Pack Author"></i>' : ''}</span>
                            <div class="flex items-center">
                                <span class="text-gray-500">${new Date(m.timestamp).toLocaleDateString()}</span>
                                ${reportBtn}
                                ${deleteBtn}
                            </div>
                        </div>
                        <p class="text-sm font-serif text-gray-300 break-words mt-2">${msgContent}</p>
                    </div>
                    `;
                }).join('');
                container.scrollTop = container.scrollHeight;
            }
        });
    } else {
        document.getElementById('pd-right-col').classList.add('hidden');
        document.getElementById('pd-right-col-player').classList.remove('hidden');
    }

    document.getElementById('pack-details-modal').classList.remove('hidden');
};

window.closePackDetails = () => {
    document.getElementById('pack-details-modal').classList.add('hidden');
    if (packMessagesUnsubscribe) { packMessagesUnsubscribe(); packMessagesUnsubscribe = null; }
    currentViewingPack = null;
};

window.postPackMessage = async () => {
    if (!window.requirePersistentIdentity()) return;
    const input = document.getElementById('pd-new-message');
    if (!currentViewingPack || currentUser.isGuest) return;
    const safe = screen(input.value);
    if (!safe.ok) return window.showToast(safe.reason);
    const text = safe.text;
    if (!checkRateLimit(text)) return;
    if (safe.masked) window.showToast('Some words were hidden to keep chat friendly.');
    input.value = '';
    try {
        await addPackDiscussionMessage(db, currentViewingPack, text, currentUser.uid, currentUser.username);
    } catch (err) {
        console.error("Failed to post message", err);
        window.showToast("Failed to send message.");
    }
};

window.deletePackMessage = async (msgId) => {
    if (!currentViewingPack || !adminModeActive) return;
    if (!confirm("Erase this message from the archives?")) return;
    try {
        await removePackDiscussionMessage(db, currentViewingPack, msgId);
        window.showToast("Message erased.");
    } catch(e) {
        console.error("Failed to delete message", e);
        window.showToast("Failed to erase message.");
    }
};

window.deleteCurrentPack = async (permanent = false) => {
    if (!currentViewingPack || (currentViewingPack.authorId !== currentUser.uid && !adminModeActive)) return;
    if (permanent && !confirm("Are you sure you want to permanently delete this pack? This cannot be undone.")) return;
    if (!permanent && !confirm("Archive this pack? It will no longer receive updates, but existing campaigns will keep their records.")) return;

    try {
        await deletePackRecord(db, currentViewingPack, currentUser.uid, adminModeActive, permanent);
        window.showToast(permanent ? "Pack permanently deleted." : "Pack archived.");
        window.closePackDetails();
        window.openPacksModal();
    } catch (e) {
        console.error(e);
        window.showToast("Action failed on pack.");
    }
};

window.unarchiveCurrentPack = async () => {
    if (!currentViewingPack || (currentViewingPack.authorId !== currentUser.uid && !adminModeActive)) return;
    if (!confirm("Unarchive this pack? It will be visible and updateable again.")) return;

    try {
        await unarchivePackRecord(db, currentViewingPack, currentUser.uid, adminModeActive);
        window.showToast("Pack restored.");
        window.closePackDetails();
        window.openPacksModal();
    } catch (e) {
        console.error(e);
        window.showToast("Failed to unarchive pack.");
    }
};

// --- CAMPAIGN MANAGEMENT ---
window.createCampaign = async () => {
    if (!window.requirePersistentIdentity()) return;
    if (currentUser?.isBanned) return window.showToast("You are banished. Action denied.");
    if (!currentUser || currentUser.isGuest) return;
    const name = document.getElementById('new-campaign-name').value.trim();
    const desc = document.getElementById('new-campaign-desc').value.trim();
    const vis = document.getElementById('new-campaign-vis').value;
    const platform = document.getElementById('new-campaign-platform').value;
    const packId = document.getElementById('new-campaign-pack').value;
    
    if (!name) return window.showToast("Name is required.");
    document.getElementById('create-campaign-modal').classList.add('hidden');

    try {
        let packName = "Blank Slate";
        let selectedPack = null;
        if (packId) {
            selectedPack = availablePacks.find(p => p.id === packId);
            if (selectedPack) packName = selectedPack.name;
        }
        if (!selectedPack) { // no pack picked: use the chosen system's built-in content (assets/packs/<system>.json), if there is one
            try { // the system's own pack (if any) over _starter.json: blank, guided Player's Handbook, DM's Guide and World Lore pages
                const sys = await fetch(`../assets/packs/${document.getElementById('new-campaign-system').value}.json`);
                const st = await fetch('../assets/packs/_starter.json');
                const own = sys.ok ? await sys.json() : {};
                const base = st.ok ? await st.json() : {};
                selectedPack = { ...base, ...own };
                packName = selectedPack.name; }
            catch (e) { console.warn('No built-in pack for this system', e); }
        }

        if (selectedPack) {
            showDownloadScreen(selectedPack.name);
            updateDownloadProgress(20, "Initializing realm creation...");
        } else {
            window.showToast("Forging Realm...");
        }

        let maxPlayers = null;
        if (vis === 'public') {
            const limitVal = document.getElementById('new-campaign-limit').value;
            if (limitVal && !isNaN(limitVal)) {
                maxPlayers = parseInt(limitVal);
            }
        }

        const newRef = await addDoc(collection(db, 'campaigns'), {
            name: name,
            description: desc,
            visibility: vis,
            platform: platform,
            system: document.getElementById('new-campaign-system').value,
            style: document.getElementById('new-campaign-style').value,
            maxPlayers: maxPlayers,
            dmId: currentUser.uid,
            dmName: currentUser.username,
            inviteCode: generateCode(),
            packName: packName,
            levelingMode: document.getElementById('new-campaign-leveling')?.value === 'xp' ? 'xp' : 'milestone',
            createdAt: Date.now()
        });

        if (selectedPack) {
            await injectPackIntoCampaign(db, newRef.id, selectedPack, updateDownloadProgress);
            updateDownloadProgress(100, "Codex successfully injected!");
            await new Promise(resolve => setTimeout(resolve, 400));
            hideDownloadScreen();
        }

        await updateDoc(doc(db, 'users', currentUser.uid), {
            joinedCampaigns: arrayUnion(newRef.id)
        });

        document.getElementById('new-campaign-name').value = '';
        document.getElementById('new-campaign-desc').value = '';
        document.getElementById('new-campaign-platform').value = 'in_person';
        document.getElementById('new-campaign-system').selectedIndex = 0;
        document.getElementById('new-campaign-style').selectedIndex = 0;
        document.getElementById('new-campaign-pack').value = '';
        document.getElementById('new-campaign-limit').value = '';
        document.getElementById('new-campaign-vis').value = 'private';
        window.pickLevelingMode('new', 'milestone');
        document.getElementById('new-campaign-limit-container').classList.add('hidden');
        document.getElementById('new-campaign-pack-preview').classList.add('hidden');
        window.showToast("Realm Forged Successfully!");
        // A brand-new campaign opens its book: the DM's guided start (replaces the old yes/no tutorial pop-ups).
        window.location.href = `campaign/story.html?id=${newRef.id}`;

    } catch (err) {
        console.error(err);
        hideDownloadScreen();
        window.showToast("Failed to forge realm.");
    }
};

window.saveCampaignEdit = async () => {
    const id = document.getElementById('edit-campaign-id').value;
    const name = document.getElementById('edit-campaign-name').value.trim();
    const desc = document.getElementById('edit-campaign-desc').value.trim();
    const vis = document.getElementById('edit-campaign-vis').value;
    const platform = document.getElementById('edit-campaign-platform').value;
    const code = document.getElementById('edit-campaign-code').value.trim().toUpperCase();
    const packId = document.getElementById('edit-campaign-pack').value;

    if (!name) return window.showToast("Name is required.");
    if (!code) return window.showToast("Invite code is required.");

    try {
        let maxPlayers = null;
        if (vis === 'public') {
            const limitVal = document.getElementById('edit-campaign-limit').value;
            if (limitVal && !isNaN(limitVal)) {
                maxPlayers = parseInt(limitVal);
            }
        }

        const updates = {
            name: name,
            description: desc,
            visibility: vis,
            platform: platform,
            system: document.getElementById('edit-campaign-system').value,
            style: document.getElementById('edit-campaign-style').value,
            maxPlayers: maxPlayers,
            inviteCode: code,
            levelingMode: document.getElementById('edit-campaign-leveling')?.value === 'xp' ? 'xp' : 'milestone'
        };

        let selectedPack = null;
        if (packId) {
            selectedPack = availablePacks.find(p => p.id === packId);
            if (selectedPack) {
                document.getElementById('edit-campaign-modal').classList.add('hidden');
                showDownloadScreen(selectedPack.name);
                updates.packName = selectedPack.name; 
                
                await injectPackIntoCampaign(db, id, selectedPack, updateDownloadProgress);
                updateDownloadProgress(100, "Codex injection complete!");
                await new Promise(resolve => setTimeout(resolve, 400));
                hideDownloadScreen();
            }
        }

        await updateDoc(doc(db, 'campaigns', id), updates);
        document.getElementById('edit-campaign-modal').classList.add('hidden');
        window.showToast("Realm Updated!");
    } catch (err) {
        console.error(err);
        hideDownloadScreen();
        window.showToast("Failed to update realm.");
    }
};

window.openEditCampaign = (id) => {
    const camp = allCampaigns.find(c => c.id === id);
    if (!camp) return;

    document.getElementById('edit-campaign-id').value = camp.id;
    document.getElementById('edit-campaign-name').value = camp.name || '';
    window.pickLevelingMode('edit', camp.levelingMode === 'xp' ? 'xp' : 'milestone');
    document.getElementById('edit-campaign-desc').value = camp.description || '';
    document.getElementById('edit-campaign-vis').value = camp.visibility || 'private';
    document.getElementById('edit-campaign-platform').value = camp.platform || 'in_person';
    document.getElementById('edit-campaign-system').value = camp.system || 'dnd2014';
    document.getElementById('edit-campaign-style').value = camp.style || 'other';
    document.getElementById('edit-campaign-code').value = camp.inviteCode || '';
    document.getElementById('edit-campaign-limit-container').classList.toggle('hidden', camp.visibility !== 'public');
    document.getElementById('edit-campaign-limit').value = camp.maxPlayers || '';
    
    const editPackSelect = document.getElementById('edit-campaign-pack');
    if (editPackSelect) {
        editPackSelect.value = '';
        document.getElementById('edit-campaign-pack-preview').classList.add('hidden');
    }

    document.getElementById('edit-campaign-modal').classList.remove('hidden');
};

window.deleteCampaign = async (id, name, dmId) => {
    if (adminModeActive && dmId !== currentUser.uid) {
        window.pendingAdminDelete = { type: 'campaign', id, name, targetUserId: dmId };
        document.getElementById('admin-del-title').innerText = `Delete Realm: ${name}`;
        document.getElementById('admin-del-reason').value = '';
        document.getElementById('admin-delete-prompt-modal').classList.remove('hidden');
        return;
    }

    if (!confirm(`Are you sure you want to permanently destroy the realm of "${name}"? This cannot be undone.`)) return;
    
    try {
        await deleteDoc(doc(db, 'campaigns', id));
        window.showToast("Realm destroyed.");
    } catch (err) {
        console.error(err);
        window.showToast("Failed to destroy realm.");
    }
};

window.leaveCampaign = async (id, name) => {
    if (!window.requirePersistentIdentity()) return;
    if (!confirm(`Are you sure you want to leave the realm of "${name}"? You will need the invite code to return.`)) return;
    
    try {
        await updateDoc(doc(db, 'users', currentUser.uid), {
            joinedCampaigns: arrayRemove(id)
        });
        window.showToast("You have left the realm.");
    } catch (err) {
        console.error(err);
        window.showToast("Failed to leave realm.");
    }
};

window.logout = () => {
    signOut(auth).then(() => {
        try { window.location.href = "../home/index.html"; } catch(e) {}
    });
};

// --- AUTH & SUBSCRIPTIONS ---
onAuthStateChanged(auth, async (u) => {
    if (!u) {
        try { window.location.href = "../home/index.html"; } catch(e) {
            document.getElementById('initial-loading').innerHTML = `<h2 class="font-heading text-2xl text-blood">Authentication Required</h2>`;
        }
        return;
    }
    
    try {
        const userDocRef = doc(db, 'users', u.uid);
        const isGuest = u.isAnonymous;
        const userDocSnap = isGuest ? null : await getDoc(userDocRef);

        if (userDocSnap?.exists()) {
            currentUser = { uid: u.uid, ...userDocSnap.data(), isGuest };
        } else {
            currentUser = { 
                uid: u.uid, 
                username: u.displayName || '', 
                joinedCampaigns: [],
                blockedUsers: [],
                isGuest
            };
            if (!isGuest) await setDoc(userDocRef, currentUser);
        }

        if (!currentUser.joinedCampaigns) currentUser.joinedCampaigns = [];
        if (!currentUser.blockedUsers) currentUser.blockedUsers = [];

        if (!currentUser.isGuest && (!currentUser.username || currentUser.username.trim() === '' || !currentUser.ageCategory)) {
            window.openUsernameModal();
        }

        let display = currentUser.isGuest ? 'Guest Traveler' : (currentUser.username || (u.email ? u.email.split('@')[0] : 'Traveler'));
        document.getElementById('user-display-name').innerText = display;

        const roleBadge = document.getElementById('user-role-badge');
        const createBtn = document.getElementById('btn-create-campaign');
        const playerActions = document.getElementById('player-actions');
        const adminBtn = document.getElementById('btn-admin-terminal');

        if (!currentUser.isGuest && u.email === ADMIN_OWNER_EMAIL) {
            adminBtn.classList.remove('hidden');
            playerActions.classList.remove('hidden'); 
            const reportTab = document.getElementById('chat-tab-reports');
            if(reportTab) reportTab.classList.remove('hidden');
            if (typeof window.initAdminReports === 'function') {
                window.initAdminReports();
            }
        }

        document.getElementById('chat-toggle-btn').classList.remove('hidden');
        if (typeof window.initGlobalChat === 'function') {
            window.initGlobalChat();
        }
        if (typeof window.initDirectMessaging === 'function') {
            window.initDirectMessaging();
        }
        if (typeof window.initFriendsSync === 'function') {
            window.initFriendsSync();
        }

        if (currentUser.isGuest) {
            roleBadge.innerText = 'GUEST';
            roleBadge.className = 'bg-gray-700 text-gray-200 px-2 py-0.5 rounded text-[10px] uppercase tracking-widest font-heading font-black shadow-md';
            createBtn.classList.add('hidden');
            playerActions.classList.add('hidden');
        } else {
            roleBadge.innerText = 'ADVENTURER';
            roleBadge.className = 'bg-gold text-wood px-2 py-0.5 rounded text-[10px] uppercase tracking-widest font-heading font-black shadow-md';
            createBtn.classList.remove('hidden');
            
            playerActions.classList.remove('hidden');
            
            try {
                availablePacks = await fetchAllPacks(db, currentUser);
                
                const populatePackSelect = (selectId, previewId, defaultText) => {
                    const packSelect = document.getElementById(selectId);
                    if (packSelect) {
                        packSelect.innerHTML = `<option value="">${defaultText}</option>`;
                        availablePacks.forEach(p => {
                            const visLabel = p.isPrivate ? '(Private)' : '(Public)';
                            const arcLabel = p.isDeleted ? '[Archived]' : '';
                            packSelect.innerHTML += `<option value="${esc(p.id)}">${esc(p.name)} ${visLabel} ${arcLabel}</option>`;
                        });
                        
                        const packPreview = document.getElementById(previewId);
                        packSelect.addEventListener('change', (e) => {
                            const pid = e.target.value;
                            const p = availablePacks.find(x => x.id === pid);
                            if (p) {
                                const arcWarning = p.isDeleted ? `<div class="text-red-600 font-bold mb-2 font-heading uppercase tracking-widest text-[10px]"><i class="fa-solid fa-box-archive mr-1"></i> Archived - No Longer Updating</div>` : '';
                                packPreview.innerHTML = `${arcWarning}<b class="font-heading font-black text-blood not-italic uppercase text-[10px] tracking-widest block mb-1">Version ${p.version || 1}</b><span class="font-bold text-gray-800">Latest Update:</span> ${esc(p.updateNotes || 'Initial publication.')}<br><br><span class="text-gray-600">${esc(p.description || 'No description provided.')}</span>`;
                                packPreview.classList.remove('hidden');
                            } else {
                                packPreview.classList.add('hidden');
                            }
                        });
                    }
                };

                populatePackSelect('new-campaign-pack', 'new-campaign-pack-preview', 'Blank Slate (No Scripts)');
                populatePackSelect('edit-campaign-pack', 'edit-campaign-pack-preview', 'No Additional Pack');
            } catch(err) {
                console.error("Error fetching packs:", err);
            }
        }
        
        allFetchedPacks = await fetchAllPacks(db, currentUser);

        document.getElementById('initial-loading').classList.add('hidden');
        document.getElementById('dashboard-screen').classList.remove('hidden');

        const campaignsSource = currentUser.isGuest
            ? query(collection(db, 'campaigns'), where('visibility', '==', 'public'))
            : collection(db, 'campaigns');
        onSnapshot(campaignsSource, (snap) => {
            allCampaigns = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            renderCampaigns();
        });

        if (!currentUser.isGuest) onSnapshot(userDocRef, (userSnap) => {
            if (userSnap.exists()) {
                currentUser = { uid: u.uid, ...userSnap.data() };
                if (!currentUser.joinedCampaigns) currentUser.joinedCampaigns = [];
                if (!currentUser.blockedUsers) currentUser.blockedUsers = [];
                
                let updatedDisplay = currentUser.username || (u.email ? u.email.split('@')[0] : 'Traveler');
                document.getElementById('user-display-name').innerText = updatedDisplay;
                
                renderCampaigns();
                if(window.renderGlobalChat) window.renderGlobalChat(); 
            }
        });

    } catch (error) {
        console.error(error);
        document.getElementById('initial-loading').innerHTML = `
            <div class="parchment-bg p-8 rounded border border-blood max-w-md text-center">
                <h2 class="font-heading text-xl text-blood font-bold mb-4">Connection Failed</h2>
                <p class="text-sm text-ink mb-4">${error.message}</p>
            </div>
        `;
    }
});
// --- SITE UPDATES MODAL HANDLERS ---
let siteUpdatesUnsub = null;

window.openUpdatesModal = () => {
    const modal = document.getElementById('site-updates-modal');
    if (!modal) return;
    
    modal.classList.remove('hidden');
    window.toggleUpdatesEditMode(false); 

    // Check admin privileges based on existing auth variables
    const isAdmin = window.adminModeActive || (auth.currentUser && auth.currentUser.email === ADMIN_OWNER_EMAIL);
    const adminTools = document.getElementById('updates-admin-tools');
    if (adminTools) adminTools.classList.toggle('hidden', !isAdmin);
    
    // Fetch and listen to the updates document
    if (!siteUpdatesUnsub) {
        siteUpdatesUnsub = onSnapshot(doc(db, 'settings', 'site_updates'), (docSnap) => {
            const viewMode = document.getElementById('updates-view-mode');
            const editTextarea = document.getElementById('updates-edit-textarea');
            
            if (docSnap.exists()) {
                const data = docSnap.data();
                if (viewMode) viewMode.innerHTML = data.content || "No updates scribed yet.";
                if (editTextarea) editTextarea.value = data.content || "";
            } else {
                if (viewMode) viewMode.innerHTML = "No updates scribed yet.";
                if (editTextarea) editTextarea.value = "";
            }
        }, (error) => {
            console.error("Error fetching updates:", error);
            const viewMode = document.getElementById('updates-view-mode');
            if (viewMode) viewMode.innerHTML = "Failed to read the archives.";
        });
    }
};

window.toggleUpdatesEditMode = (isEditing) => {
    document.getElementById('updates-view-mode')?.classList.toggle('hidden', isEditing);
    document.getElementById('updates-edit-mode')?.classList.toggle('hidden', !isEditing);
    
    const isAdmin = window.adminModeActive || (currentUser && currentUser.uid === ADMIN_OWNER_EMAIL);
    document.getElementById('updates-admin-tools')?.classList.toggle('hidden', isEditing || !isAdmin);
};

window.saveSiteUpdates = async () => {
    const newContent = document.getElementById('updates-edit-textarea')?.value;
    try {
        await setDoc(doc(db, 'settings', 'site_updates'), {
            content: newContent,
            updatedAt: Date.now()
        }, { merge: true });
        
        if (window.showToast) window.showToast("Archives updated successfully.");
        window.toggleUpdatesEditMode(false);
    } catch (error) {
        console.error("Failed to save updates:", error);
        if (window.showToast) window.showToast("Failed to seal the archives.");
    }
};