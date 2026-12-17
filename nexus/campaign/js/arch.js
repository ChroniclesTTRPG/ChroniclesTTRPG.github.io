import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously, signInWithCustomToken } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, setDoc, onSnapshot, addDoc, deleteDoc, writeBatch, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// --- CORE UI FUNCTIONS ---
window.showToast = (message) => {
    const toast = document.getElementById('toast');
    if (toast) {
        toast.textContent = message;
        toast.style.opacity = '1';
        toast.style.transform = 'translateX(-50%) translateY(0)';
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateX(-50%) translateY(-20px)';
        }, 3000);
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
    } catch(e) {
        window.showToast("Cannot traverse paths in preview.");
    }
};

window.closeModal = (modalId) => {
    document.getElementById(modalId)?.classList.add('hidden');
};

window.openDelModal = (text, callback) => {
    const txtEl = document.getElementById('del-modal-text');
    if (txtEl) txtEl.innerText = text;
    deleteCallback = callback;
    document.getElementById('del-modal')?.classList.remove('hidden');
};

// --- ARCANE DOOR ANIMATION LOGIC ---
window.playDoorAnimation = () => {
    const consoleEl = document.getElementById('door-center-console');
    const emblemEl = document.getElementById('door-emblem');
    const doorLeft = document.getElementById('door-left');
    const doorRight = document.getElementById('door-right');
    const glow = document.getElementById('intro-glow');
    const introWrapper = document.getElementById('intro-animation');

    introWrapper.classList.add('door-unlocking');
    emblemEl.style.borderColor = 'var(--blood-ink)';
    emblemEl.style.boxShadow = '0 0 40px var(--blood-ink)';
    consoleEl.style.pointerEvents = 'none';
    
    setTimeout(() => {
        consoleEl.style.opacity = '0';
        consoleEl.style.transition = 'opacity 0.8s';
    }, 800);

    setTimeout(() => {
        doorLeft.classList.add('door-open-left');
        doorRight.classList.add('door-open-right');
        glow.classList.add('glow-active');
        
        setTimeout(() => {
            introWrapper.style.opacity = '0';
            setTimeout(() => {
                introWrapper.classList.add('hidden');
            }, 2000); 
        }, 1800); 
    }, 1500); 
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

const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) { appId = "demo_campaign"; } 
    else { try { window.location.href='../nexus.html'; } catch(e) {} }
}

const DB_COLLECTION = `archivistLibrary_${appId}`;

let rawSections = [];
let structuredLibrary = []; 
let allUsers = []; 
let seenDocs = [];
let campaignSettings = { terms: {} };

let currentUser = null; 
let activeRole = 'player'; 
let activeAnchorUID = null; 

let currentView = 'library'; 
let activeBookId = null;

let activeEditBlockId = null; 
let activeEditField = null;   

let deleteCallback = null;
let targetSectionForUID = null;
let activeEditId = null; 
let loreRequests = []; 

// --- DATA PROCESSING LOGIC ---
const processDataToLibrary = () => {
    structuredLibrary = [];
    let currentBook = null;

    rawSections.forEach(sec => {
        if (sec.type === 'subheading') {
            currentBook = { ...sec, blocks: [] };
            structuredLibrary.push(currentBook);
        } else {
            if (currentBook) {
                currentBook.blocks.push(sec);
            } else {
                currentBook = {
                    id: 'orphan-tome',
                    title: 'Unbound Pages',
                    type: 'subheading',
                    docType: 'parchment',
                    visibility: 'public',
                    sharedWith: [],
                    order: -1,
                    blocks: [sec],
                    isOrphan: true
                };
                structuredLibrary.push(currentBook);
            }
        }
    });
};

// --- GUESTBOOK LOGIC ---
window.populateTerminal = () => {
    const selectEl = document.getElementById('guestbook-char-select');
    if (!selectEl) return;
    
    let displayUsers = allUsers;
    if (activeRole !== 'dm' && currentUser) {
        displayUsers = allUsers.filter(u => u.owner === currentUser.username);
    }
    
    selectEl.innerHTML = '<option value="">-- Reveal Thyself --</option>';
    if (displayUsers.length === 0) {
        selectEl.innerHTML += '<option value="" disabled>No seekers found.</option>';
        return;
    }
    displayUsers.forEach(u => {
        const opt = document.createElement('option');
        opt.value = u.uid;
        opt.textContent = u.name || 'Unidentified Shade';
        selectEl.appendChild(opt);
    });
};

window.onGuestbookCharSelect = (uid) => {
    const sigInput = document.getElementById('guestbook-signature');
    if(sigInput) {
        if(uid) sigInput.focus();
        else sigInput.value = '';
    }
};

window.submitGuestbookSignature = () => {
    const uid = document.getElementById('guestbook-char-select').value;
    const sig = document.getElementById('guestbook-signature').value.trim();

    if (!uid) { window.showToast("Select a seeker first."); return; }
    if (!sig) { window.showToast("You must provide your signature."); return; }
    window.anchorIdentity(uid);
};

window.anchorIdentity = (uid) => {
    activeAnchorUID = uid;
    sessionStorage.setItem('chronicles_archlib_anchored', 'true');
    localStorage.setItem('chronicles_archlib_uid', uid);
    
    window.showToast("Identity Bound");
    document.getElementById('access-terminal')?.classList.add('unlocked');
    
    const identText = document.getElementById('user-identity');
    const subText = document.getElementById('user-identity-sub');
    const char = allUsers.find(u => u.uid === uid);
    if (identText) identText.innerText = char ? char.name : (currentUser ? currentUser.username : 'Shade');
    if (subText && char) {
        subText.innerText = `Guided by: ${currentUser.username}`;
        subText.classList.remove('hidden');
    }
    
    window.fetchSeenDocuments(uid);
    window.renderUI();
};

window.bypassTerminal = () => {
    activeAnchorUID = null;
    sessionStorage.setItem('chronicles_archlib_anchored', 'true'); 
    document.getElementById('access-terminal')?.classList.add('unlocked');
    window.showToast("Entering as Shade");
    
    const identText = document.getElementById('user-identity');
    const subText = document.getElementById('user-identity-sub');
    if (identText) identText.innerText = currentUser ? currentUser.username : 'Shade';
    if (subText) subText.classList.add('hidden');
    
    window.renderUI();
};

window.fetchSeenDocuments = (uid) => {
    if (!uid || !currentUser) return;
    onSnapshot(collection(db, 'artifacts', appId, 'users', uid, 'seenArchLibDocs'),
        (snap) => { seenDocs = snap.docs.map(d => d.id); window.renderUI(); },
        (error) => console.error("Seen docs error:", error)
    );
};

window.markAsSeen = async (id) => {
    if (!seenDocs.includes(id)) {
        seenDocs.push(id);
        window.renderUI();
    }
    if (activeAnchorUID && currentUser && id !== 'orphan-tome') {
        try {
            await setDoc(doc(db, 'artifacts', appId, 'users', activeAnchorUID, 'seenArchLibDocs', id), { seenAt: Date.now() });
        } catch(err) { console.error("Error saving seen state:", err); }
    }
};

// --- DATABASE LISTENERS ---
const setupListeners = () => {
    if (!currentUser) return;

    onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION),
        (snap) => {
            rawSections = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            rawSections.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            processDataToLibrary();
            window.renderUI();
        },
        (error) => console.error("Sections listener error:", error)
    );

    onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'),
        (snap) => {
            allUsers = snap.docs.map(d => ({ uid: d.id, ...d.data() })).filter(c => c.type === 'PC' && !c.isDeleted);
            const isAnchored = sessionStorage.getItem('chronicles_archlib_anchored') === 'true';
            const savedUID = localStorage.getItem('chronicles_archlib_uid');
            
            if (isAnchored) {
                if (savedUID) {
                    activeAnchorUID = savedUID;
                    const char = allUsers.find(u => u.uid === savedUID);
                    const identText = document.getElementById('user-identity');
                    const subText = document.getElementById('user-identity-sub');
                    if (identText) identText.innerText = char ? char.name : currentUser.username;
                    if (subText && char) {
                        subText.innerText = `Guided by: ${currentUser.username}`;
                        subText.classList.remove('hidden');
                    }
                    window.fetchSeenDocuments(savedUID);
                } else {
                    document.getElementById('user-identity').innerText = currentUser.username;
                }
            } else {
                document.getElementById('access-terminal')?.classList.remove('hidden');
                window.populateTerminal();
            }
            window.renderUI();
        }
    );

    onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'settings'), (docSnap) => {
        if (docSnap.exists()) {
            campaignSettings = docSnap.data();
            const custName = campaignSettings.terms?.lore_archivists || "Archivist Library";
            const subEl = document.getElementById('sidebar-subtitle');
            if (subEl) subEl.innerText = custName;
        }
    });

    onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'loreRequests'),
        (snap) => {
            loreRequests = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => b.createdAt - a.createdAt);
            window.renderUI();
        }
    );
};

// --- DM EDITING & DATA MUTATIONS ---
window.updateRoleUI = () => {
    const isDM = activeRole === 'dm';
    document.getElementById('dm-global-controls')?.classList.toggle('hidden', !isDM);
    window.renderUI();
};

window.startEditBlock = (id, field) => { 
    activeEditBlockId = id; 
    activeEditField = field;
    window.renderUI(); 
};

window.cancelEditBlock = () => { 
    activeEditBlockId = null; 
    activeEditField = null;
    window.renderUI(); 
};

window.saveBlock = async (id, field) => {
    const inputEl = document.getElementById('edit-input-' + id);
    if (!inputEl) return;
    
    const newValue = inputEl.value;
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), {
            [field]: newValue
        });
        window.cancelEditBlock();
        window.showToast("Inscribed");
    } catch (err) {
        console.error("Save error:", err);
        window.showToast("Failed to transcribe");
    }
};

window.dbUpdateSection = async (id, field, value) => {
    if (activeRole !== 'dm') return;
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), { [field]: value });
    } catch (error) {
        console.error("Update error:", error);
    }
};

window.addVolume = async (docType) => {
    if (activeRole !== 'dm') return;
    const newOrder = rawSections.length ? Math.max(...rawSections.map(s => s.order || 0)) + 10 : 0;
    
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), {
            title: "New Volume",
            content: "",
            type: "subheading",
            docType: docType,
            order: newOrder,
            createdAt: Date.now(),
            visibility: 'public',
            sharedWith: []
        });
        window.showToast("Volume Bound");
    } catch(e) { console.error(e); }
};

window.addBlock = async (type) => {
    if (activeRole !== 'dm' || !activeBookId) return;
    const book = structuredLibrary.find(b => b.id === activeBookId);
    if (!book) return;

    let baseOrder = book.order;
    if (book.blocks && book.blocks.length > 0) {
        baseOrder = Math.max(...book.blocks.map(b => b.order));
    }
    const newOrder = baseOrder + 0.001;

    let defaultTitle = type === 'inner-subheading' ? "Chapter Title" : "";
    let defaultContent = type === 'divider' ? "" : "Inscribe text here...";

    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), {
            title: defaultTitle,
            content: defaultContent,
            type: type,
            order: newOrder,
            createdAt: Date.now()
        });
        window.showToast("Inscribed into Volume");
    } catch(e) { console.error(e); }
};

window.triggerDelete = (id, isBook) => {
    const text = isBook ? "Destroy this volume? All pages within will be lost." : "Erase this block from existence?";
    window.openDelModal(text, async () => {
        try {
            const batch = writeBatch(db);
            batch.delete(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id));
            
            if (isBook) {
                const book = structuredLibrary.find(b => b.id === id);
                if(book && book.blocks) {
                    book.blocks.forEach(block => {
                        batch.delete(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, block.id));
                    });
                }
            }
            
            await batch.commit();
            window.showToast(isBook ? "Volume Destroyed" : "Block Erased");
            if (isBook && activeBookId === id) window.closeBook();
        } catch(err) { console.error("Delete error:", err); }
    });
};

window.forceSync = () => {
    const icon = document.querySelector('.sync-icon');
    if (icon) {
        icon.style.transform = 'rotate(180deg)';
        setTimeout(() => icon.style.transform = 'rotate(360deg)', 250);
        setTimeout(() => {
            icon.style.transition = 'none';
            icon.style.transform = 'rotate(0deg)';
            void icon.offsetWidth;
            icon.style.transition = 'all 0.5s ease-in-out';
        }, 500);
    }
    if (activeEditId) {
        const el = document.getElementById(activeEditId);
        if (el) {
            const idPart = activeEditId.split('-').pop();
            const isTitle = activeEditId.startsWith('head-') || activeEditId.startsWith('desk-book-title');
            const realId = activeEditId.startsWith('desk-book-title') ? activeBookId : idPart;
            if(realId) window.dbUpdateSection(realId, isTitle ? 'title' : 'content', isTitle ? el.innerText : el.innerHTML);
        }
        activeEditId = null;
    }
    window.showToast("Synchronized");
    window.renderUI();
};

// --- DM BINDING LOGIC ---
window.openUserModal = (bookId) => {
    targetSectionForUID = bookId;
    document.getElementById('uid-link-modal')?.classList.remove('hidden');
    const searchInput = document.getElementById('user-search');
    if (searchInput) searchInput.value = '';
    window.filterDMUsers('');
};

window.filterDMUsers = (val) => {
    const container = document.getElementById('user-results');
    if (!container) return;
    const search = (val || '').toLowerCase();
    const filtered = allUsers.filter(u => (u.name || '').toLowerCase().includes(search));
    
    container.innerHTML = filtered.map(u => `
        <div class="flex justify-between items-center p-3 hover:bg-[#D6C4A3] border-b border-[var(--gold-dark)]/30 transition-colors cursor-pointer" onclick="window.assignUIDToBook('${u.uid}')">
            <div>
                <div class="font-bold text-sm text-[var(--ink)] font-serif uppercase">${u.name || 'Unidentified'}</div>
                <div class="font-serif text-[11px] text-[var(--ink)]/70 mt-0.5">Player: ${u.owner || 'Unknown'}</div>
            </div>
            <button class="bg-[var(--blood-ink)] text-[#FFF] border border-[#573E29] rounded px-2.5 py-1 text-[10px] font-bold uppercase font-serif hover:bg-[#aa7848] transition-colors shadow-sm">Bind</button>
        </div>
    `).join('') || '<div class="p-5 text-center text-[var(--ink)]/50 text-xs italic font-serif">No matching seekers found.</div>';
};

window.assignUIDToBook = async (uid) => {
    if (!targetSectionForUID) return;
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, targetSectionForUID), {
            sharedWith: [uid],
            visibility: 'personal'
        });
        window.closeModal('uid-link-modal');
        window.showToast("Volume Bound to Scholar");
    } catch (err) { console.error("Bind error:", err); }
};

window.unbindUIDFromBook = async (bookId) => {
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, bookId), {
            sharedWith: [],
            visibility: 'secret' 
        });
        window.showToast("Volume Unbound");
    } catch (err) { console.error("Unbind error:", err); }
};

// --- REQUESTS SYSTEM ---
window.openRequestModal = () => {
    document.getElementById('request-modal')?.classList.remove('hidden');
    document.getElementById('request-text').value = '';
};

window.submitRequest = async () => {
    const text = document.getElementById('request-text').value.trim();
    if(!text) { window.showToast("Speak your inquiry."); return; }
    
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'loreRequests'), {
            content: text,
            requestedByUID: activeAnchorUID || 'Guest',
            requestedByName: document.getElementById('user-identity').innerText,
            createdAt: Date.now(),
            status: 'pending'
        });
        window.closeModal('request-modal');
        window.showToast("Inquiry Received.");
    } catch (err) { console.error("Request error:", err); }
};

window.viewRequests = () => {
    document.getElementById('view-requests-modal')?.classList.remove('hidden');
    const container = document.getElementById('requests-list');
    
    if (loreRequests.length === 0) {
        container.innerHTML = `<div class="text-center italic text-[var(--ink)]/60 p-6">No pending inquiries.</div>`;
        return;
    }
    
    container.innerHTML = loreRequests.map(req => `
        <div class="bg-[var(--parchment)] border border-[var(--gold-dark)] p-4 rounded shadow-sm relative">
            <div class="flex justify-between items-start mb-2 border-b border-[var(--gold-dark)]/40 pb-2">
                <div>
                    <div class="text-xs font-bold uppercase text-[var(--blood-ink)] font-serif tracking-wider">${req.requestedByName}</div>
                    <div class="text-[11px] text-[var(--ink)]/60 font-serif">${new Date(req.createdAt).toLocaleString()}</div>
                </div>
                <button onclick="window.deleteRequest('${req.id}')" class="text-[var(--gold-dark)] hover:text-[var(--blood-ink)] transition-colors p-1.5 rounded text-[11px]" title="Dismiss Request"><i class="fa-solid fa-check"></i> Absolve</button>
            </div>
            <div class="text-sm text-[var(--ink)] font-serif whitespace-pre-wrap">${req.content}</div>
        </div>
    `).join('');
};

window.deleteRequest = async (id) => {
    try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'loreRequests', id));
        window.viewRequests(); 
    } catch(e) { console.error(e); }
};

// --- VIEW SWITCHING & RENDERING ---
window.openBook = (id) => {
    activeBookId = id;
    currentView = 'desk';
    window.markAsSeen(id);
    window.renderUI();
    window.scrollTo({top: 0, behavior: 'smooth'});
};

window.closeBook = () => {
    activeBookId = null;
    currentView = 'library';
    window.renderUI();
};

window.renderUI = () => {
    const isDM = activeRole === 'dm';

    const visibleBooks = structuredLibrary.filter(book => {
        if (isDM) return true;
        if (book.visibility === 'public') return true;
        if (book.visibility === 'personal' && activeAnchorUID && book.sharedWith?.includes(activeAnchorUID)) return true;
        return false;
    });

    const libView = document.getElementById('library-view');
    const deskView = document.getElementById('desk-view');
    
    if (isDM) {
        document.getElementById('toolbar-library').classList.toggle('hidden', currentView !== 'library');
        document.getElementById('toolbar-desk').classList.toggle('hidden', currentView !== 'desk');
        document.getElementById('dm-toolbar-title').innerText = currentView === 'library' ? "Archivist Conjuration Tools" : "Inscribe Content Tools";
    }

    const actionsContainer = document.getElementById('library-actions-container');
    if (actionsContainer) {
        if (!isDM) {
            actionsContainer.innerHTML = `<button onclick="window.openRequestModal()" class="arch-btn arch-btn-secondary !text-[11px] !py-1.5"><i class="fa-solid fa-hand-sparkles mr-1.5"></i> Seek Hidden Lore</button>`;
        } else {
            const pendingCount = loreRequests.length;
            actionsContainer.innerHTML = `
                <button onclick="window.viewRequests()" class="arch-btn arch-btn-secondary relative !text-[11px] !py-1.5">
                    <i class="fa-solid fa-scroll mr-1.5"></i> Petitions
                    ${pendingCount > 0 ? `<span class="absolute -top-2 -right-2 bg-[var(--blood-ink)] text-white text-[9px] w-5 h-5 flex items-center justify-center rounded-full font-bold shadow-md animate-pulse">${pendingCount}</span>` : ''}
                </button>
            `;
        }
    }

    if (currentView === 'library') {
        libView.classList.remove('hidden');
        deskView.classList.remove('active');
        
        document.getElementById('book-count').innerText = visibleBooks.length;
        
        const container = document.getElementById('library-shelves-container');
        container.innerHTML = '';
        
        const SHELF_SIZE = 20;
        for (let i = 0; i < visibleBooks.length; i += SHELF_SIZE) {
            const shelfBooks = visibleBooks.slice(i, i + SHELF_SIZE);
            
            let shelfHTML = '<div class="library-shelf">';
            
            shelfBooks.forEach(book => {
                const isNew = (Date.now() - (book.createdAt || 0)) < 86400000;
                const hasNotSeen = !seenDocs.includes(book.id);
                const showNewBadge = isNew && hasNotSeen;
                const isPersonal = book.visibility === 'personal';
                const docTypeClass = `type-${book.docType || 'book'}`;
                const sharedCharacter = isPersonal ? allUsers.find(u => u.uid === book.sharedWith?.[0]) : null;

                let dmControls = '';
                if (isDM) {
                    dmControls = `
                        <div class="book-dm-controls" onclick="event.stopPropagation()">
                            <select class="text-[9px] bg-[#1F150F] border border-[#573E29] rounded text-[#E2D9CC] outline-none" onchange="window.dbUpdateSection('${book.id}', 'visibility', this.value)">
                                <option value="public" ${book.visibility==='public'?'selected':''}>Public</option>
                                <option value="secret" ${book.visibility==='secret'?'selected':''}>Secret</option>
                                <option value="personal" ${book.visibility==='personal'?'selected':''}>Bound</option>
                            </select>
                            <button onclick="window.openUserModal('${book.id}')" class="text-[9px] bg-[#38281E] border border-[#573E29] text-white px-1.5 rounded hover:bg-[#573E29]" title="Bind Volume"><i class="fa-solid fa-link"></i></button>
                            <button onclick="window.triggerDelete('${book.id}', true)" class="text-[9px] bg-[#521d1d] border border-[#7a1b1b] text-white px-1.5 rounded hover:bg-[#7a1b1b]" title="Destroy Volume"><i class="fa-solid fa-fire-flame-curved"></i></button>
                        </div>
                    `;
                }

                let personalBadge = isPersonal ? `<div class="badge-personal">Bound</div>` : '';
                if(isDM && isPersonal && sharedCharacter) {
                    personalBadge = `<div class="badge-personal">Bound: ${sharedCharacter.name}</div>`;
                }

                shelfHTML += `
                    <div class="book-item ${docTypeClass} ${isPersonal ? 'is-personal' : ''}" data-title="${String(book.title || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}" onclick="window.openBook('${book.id}')">
                        ${showNewBadge ? '<div class="badge-new">NEW</div>' : ''}
                        ${personalBadge}
                        <div class="book-cover">
                            <div class="book-decoration"></div>
                            <div class="book-title">${book.title}</div>
                            <div class="book-author">${book.docType || 'Volume'}</div>
                        </div>
                        ${dmControls}
                    </div>
                `;
            });
            
            shelfHTML += '</div>';
            container.innerHTML += shelfHTML;
        }

        for (let n = container.querySelectorAll('.library-shelf').length; n < 3; n++) container.innerHTML += '<div class="library-shelf"></div>';

        if (visibleBooks.length === 0) {
            container.innerHTML = '';
            container.innerHTML = `<div class="library-shelf"><div class="col-span-full text-center py-10 opacity-60 font-serif italic text-[#E2D9CC] text-sm">The shelves lie bare in the shadows.</div></div>`;
        }

    } else if (currentView === 'desk') {
        libView.classList.add('hidden');
        deskView.classList.add('active');

        const book = structuredLibrary.find(b => b.id === activeBookId);
        if (!book) { window.closeBook(); return; }

        const titleContainer = document.getElementById('desk-book-title-container');
        const isEditingTitle = activeEditBlockId === book.id && activeEditField === 'title';
        
        if (isEditingTitle) {
            titleContainer.innerHTML = `
                <div class="bg-[#C2B08E] p-5 border border-[var(--gold-dark)] rounded shadow-md relative z-20 max-w-lg mx-auto mb-4">
                    <div class="text-[11px] font-bold text-[var(--ink)] uppercase mb-2 font-serif tracking-widest text-left">Reshaping Title</div>
                    <input id="edit-input-${book.id}" class="w-full bg-transparent border-b border-[var(--gold-dark)] p-2 text-2xl text-center font-heading text-[var(--ink)] focus:outline-none focus:border-[var(--blood-ink)] transition-colors" value="${book.title.replace(/"/g, '&quot;')}">
                    <div class="flex justify-end gap-2 mt-4">
                        <button onclick="window.cancelEditBlock()" class="px-3 py-1.5 rounded border border-[var(--gold-dark)] text-[var(--ink)] text-[11px] font-bold uppercase hover:bg-[#D6C4A3] transition-colors">Cancel</button>
                        <button onclick="window.saveBlock('${book.id}', 'title')" class="px-3 py-1.5 rounded bg-[var(--blood-ink)] text-[#FFF] border border-[#573E29] text-[11px] font-bold uppercase hover:bg-[#aa7848] transition-colors shadow">Seal Magic</button>
                    </div>
                </div>
            `;
        } else {
            titleContainer.innerHTML = `
                <h1 class="desk-title">${book.title}</h1>
                ${isDM ? `
                    <button onclick="window.startEditBlock('${book.id}', 'title')" class="absolute top-1/2 -translate-y-1/2 -right-8 opacity-0 group-hover:opacity-100 transition-opacity bg-[#C2B08E] text-[var(--ink)] p-2 rounded-full hover:bg-[#D6C4A3] shadow border border-[var(--gold-dark)]" title="Edit Title">
                        <i class="fa-solid fa-pencil text-[12px]"></i>
                    </button>
                ` : ''}
            `;
        }

        const metaEl = document.getElementById('desk-book-meta');
        metaEl.innerText = `${(book.docType || 'Volume').toUpperCase()} • ${book.visibility.toUpperCase()}`;
        
        const contentContainer = document.getElementById('desk-content-container');
        contentContainer.innerHTML = book.blocks.map(b => {
            const isEditing = activeEditBlockId === b.id;
            let dmBlockControls = '';
            
            if (isDM && !isEditing) {
                dmBlockControls = `
                    <div class="absolute top-0 -right-[45px] flex flex-col gap-1.5 opacity-0 group-hover:opacity-100 transition-all z-10">
                        <button onclick="window.startEditBlock('${b.id}', '${b.type === 'inner-subheading' ? 'title' : 'content'}')" class="bg-[#C2B08E] text-[var(--ink)] p-2 rounded hover:bg-[#D6C4A3] shadow border border-[var(--gold-dark)]" title="Edit Content"><i class="fa-solid fa-pencil text-[10px]"></i></button>
                        <button onclick="window.triggerDelete('${b.id}', false)" class="bg-[#521d1d] text-white p-2 rounded hover:bg-[#7a1b1b] shadow border border-[#7a1b1b]" title="Erase Block"><i class="fa-solid fa-eraser text-[10px]"></i></button>
                    </div>
                `;
            }

            if (isEditing) {
                const fieldToEdit = b.type === 'inner-subheading' ? 'title' : 'content';
                const val = fieldToEdit === 'title' ? b.title : b.content;
                
                return `
                    <div class="content-block my-6">
                        <div class="bg-[#C2B08E] p-5 border border-[var(--gold-dark)] rounded shadow-md relative z-20">
                            <div class="text-[11px] font-bold text-[var(--blood-ink)] uppercase mb-3 font-serif tracking-widest flex items-center gap-2"><i class="fa-solid fa-pen-nib"></i> Transcribing Text</div>
                            ${fieldToEdit === 'title' 
                                ? `<input id="edit-input-${b.id}" class="w-full bg-transparent border-b border-[var(--gold-dark)] p-2 text-xl font-serif font-bold text-[var(--ink)] focus:outline-none focus:border-[var(--blood-ink)]" value="${val.replace(/"/g, '&quot;')}">`
                                : `<textarea id="edit-input-${b.id}" class="w-full h-48 bg-[#E2D4B7] border border-[var(--gold-dark)] p-4 text-[var(--ink)] font-serif text-lg focus:outline-none focus:border-[var(--blood-ink)] rounded resize-y shadow-inner">${val}</textarea>`
                            }
                            <div class="flex justify-end gap-2 mt-4">
                                <button onclick="window.cancelEditBlock()" class="px-4 py-2 rounded border border-[var(--gold-dark)] text-[var(--ink)] text-[11px] font-bold uppercase hover:bg-[#D6C4A3] transition-colors">Cancel</button>
                                <button onclick="window.saveBlock('${b.id}', '${fieldToEdit}')" class="px-4 py-2 rounded bg-[var(--blood-ink)] text-[#FFF] border border-[#573E29] text-[11px] font-bold uppercase hover:bg-[#aa7848] transition-colors shadow">Save Changes</button>
                            </div>
                        </div>
                    </div>
                `;
            }

            let innerHTML = '';
            if (b.type === 'inner-subheading') {
                innerHTML = `<h3 class="manual-h3">${b.title}</h3>`;
            } else if (b.type === 'divider') {
                innerHTML = `<div class="manual-divider"></div>`;
            } else if (b.type === 'text') {
                innerHTML = `<div class="manual-p">${b.content}</div>`;
            } else if (b.type === 'textbook') {
                innerHTML = `
                    <div class="bg-[rgba(142,97,55,0.12)] border-t-2 border-[var(--blood-ink)] p-6 rounded shadow-sm my-6 relative">
                        <div class="absolute -top-[12px] left-4 bg-[#2B1E16] text-[#E2D4B7] px-3 py-0.5 text-[10px] font-bold uppercase tracking-widest rounded shadow font-serif border border-[var(--blood-ink)]">Scholar's Note</div>
                        <div class="manual-p text-[var(--ink)] font-serif !mb-0">${b.content}</div>
                    </div>`;
            } else if (b.type === 'note') {
                innerHTML = `
                    <div class="bg-[rgba(142,97,55,0.08)] border-l-3 border-[var(--blood-ink)] p-5 rounded my-6 italic">
                        <div class="manual-p !mb-0 text-[var(--ink)] opacity-90">${b.content}</div>
                    </div>`;
            }

            return `
                <div class="content-block group">
                    ${dmBlockControls}
                    ${innerHTML}
                </div>
            `;
        }).join('');
    }
};

const confirmBtn = document.getElementById('confirm-del-btn');
if (confirmBtn) {
    confirmBtn.onclick = async () => {
        if (deleteCallback) await deleteCallback();
        window.closeModal('del-modal');
    };
}

// --- AUTH & INIT ---
onAuthStateChanged(auth, async (u) => {
    if (!u) {
        try { window.location.href = "index.html"; } catch(e) {
            const consoleEl = document.getElementById('door-center-console');
            if (consoleEl) {
                consoleEl.innerHTML = `<div class="flex flex-col items-center bg-[#1F150F] p-8 rounded border border-[var(--gold-dark)] shadow-xl"><i class="fa-solid fa-lock text-4xl text-[var(--blood-ink)] mb-4"></i><h2 class="font-heading text-xl text-[#E2D9CC] mb-4">Arcane Seal Active</h2><button onclick="window.location.href='index.html'" class="arch-btn px-6 py-2 rounded text-xs mt-2">Return to Gateway</button></div>`;
            }
        }
        return;
    }
    
    try {
        if (u.isAnonymous) {
            currentUser = { uid: u.uid, username: "Wandering Shade", role: 'player' };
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
                    document.title = `${campDoc.data().name} - Archivist Library`;
                }
            } catch (err) {
                console.warn("Could not read campaign info:", err);
            }
        }

        document.getElementById('user-identity').innerText = currentUser.username;
        window.updateRoleUI();

        const authText = document.getElementById('auth-loading-text');
        const openBtn = document.getElementById('open-doors-btn');
        if (authText && openBtn) {
            authText.classList.add('hidden');
            openBtn.classList.remove('hidden');
        }

        setupListeners();

    } catch (error) {
        console.error(error);
        const loadingText = document.getElementById('auth-loading-text');
        if (loadingText) {
            loadingText.innerHTML = `<i class="fa-solid fa-triangle-exclamation text-[var(--blood-ink)] text-xl mr-2"></i> Arcane Connection Severed`;
            loadingText.classList.remove('animate-pulse');
        }
    }
});