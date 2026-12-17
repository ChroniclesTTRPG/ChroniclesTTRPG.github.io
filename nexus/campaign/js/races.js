import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, onSnapshot, addDoc, deleteDoc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// --- HELPERS ---
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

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

// --- CAMPAIGN & PAGE SCOPING ---
const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) { 
        appId = "demo_campaign"; 
    } else { 
        try { window.location.href='../nexus.html'; } catch(e) {} 
        throw new Error("No campaign ID found. Halting script execution."); 
    }
}

const pageId = "lineages";
const DB_COLLECTION = `handbookLineages_${appId}`;

const libraryPages = [
    { id: 'handbook', title: 'Introduction' }, 
    { id: 'library', title: 'Library' }, 
    { id: 'lineages', title: 'Lineages' },
    { id: 'backgrounds', title: 'Backgrounds' }, 
    { id: 'vocations', title: 'Vocations' }, 
    { id: 'landmarks', title: 'Landmarks' },
    { id: 'script_codex', title: 'Script Codex' }, 
    { id: 'gear_artifacts', title: 'Gear & Artifacts' }, 
];

function renderSidebar() {
    const nav = document.getElementById('library-nav');
    if (nav) {
        nav.innerHTML = libraryPages.map(page =>
            // This strips out the hardcoded inline tailwind classes and relies purely on class.css
            `<a href="javascript:void(0)" onclick="window.routeTo('${page.id}.html')" class="sidebar-link ${page.id === 'lineages' ? 'active-page' : ''}">${page.title}</a>`
        ).join('');
    }
}

// --- LINEAGES STATE ---
let lineages = [];
let currentUser = null;
let activeRole = 'player';
let currentView = 'grid';
let activeRaceId = null;
let isFlipped = false;
let targetDelId = null;
window.isPurgeMode = false;
window.currentHeritageSlide = 0;
let isUserTyping = false;

let activeTab = 'All';
let CATEGORIES = ["Core Races", "Bestiari Lineages", "Automatons", "Mycelin Lineages", "Fractured Plane Lineages"];

const isEditable = (el) => el?.classList?.contains('dm-editable') || el?.matches?.('#view-details input, #view-details select, #category-modal input');

document.addEventListener('focusin', (e) => {
    if(isEditable(e.target)) {
        isUserTyping = true;
    }
});
document.addEventListener('focusout', (e) => {
    if(isEditable(e.target)) {
        isUserTyping = false;
        if(currentView === 'details') renderDetails();
    }
});

const safeJSONParse = (data, fallback = []) => {
    try { if (!data) return fallback; if (typeof data === 'object') return data; return JSON.parse(data);
    } catch (e) { return fallback; }
};

window.updateRoleUI = () => {
    const isDM = activeRole === 'dm';
    document.body.classList.toggle('dm-active-edit', isDM);
    document.getElementById('dm-top-controls')?.classList.toggle('hidden', !isDM);
    document.getElementById('dm-bottom-controls')?.classList.toggle('hidden', !isDM);
    
    if (!isUserTyping) {
        if(currentView === 'grid') renderGrid(); else renderDetails();
    }
};

window.togglePurgeMode = () => {
    window.isPurgeMode = !window.isPurgeMode;
    const btn = document.getElementById('remove-record-btn');
    if(btn) {
        btn.className = window.isPurgeMode ? "bg-blood text-white px-4 py-2 rounded text-[10px] border border-gold" : "fantasy-btn-alt px-4 py-2 rounded text-[10px]";
        btn.innerText = window.isPurgeMode ? "Exit Purge Mode" : "Purge Mode";
    }
    renderGrid();
};

window.flipPage = () => {
    isFlipped = !isFlipped;
    document.getElementById('flip-container').classList.toggle('flipped', isFlipped);
    
    const flipTextEl = document.getElementById('flip-text');
    if(flipTextEl) flipTextEl.innerText = isFlipped ? "Return to Front" : "Turn Page";
};

window.renderTabs = () => {
    const tabsContainer = document.getElementById('category-tabs');
    if(!tabsContainer) return;
    
    const displayCats = ["All", ...CATEGORIES, "Uncategorized"];
    
    if (!displayCats.includes(activeTab)) {
        activeTab = 'All';
    }

    tabsContainer.innerHTML = displayCats.map(cat => `
        <button data-cat="${esc(cat)}" onclick="window.setTab(this.dataset.cat)" 
                class="px-3 py-1.5 rounded text-[10px] font-heading font-black uppercase tracking-widest transition-all
                ${activeTab === cat ? 'bg-blood text-parchment shadow-md border border-gold' : 'bg-transparent text-ink border border-ink/30 hover:bg-ink hover:text-parchment'}">
            ${esc(cat)}
        </button>
    `).join('');

    const editBtn = document.getElementById('edit-categories-btn');
    if(editBtn) editBtn.classList.toggle('hidden', activeRole !== 'dm');
};

window.setTab = (tab) => {
    activeTab = tab;
    window.renderTabs();
    window.renderGrid();
};

// Terminology Modal Management
let editingCats = [];
window.openCategoryModal = () => {
    editingCats = [...CATEGORIES];
    window.renderCategoryEditList();
    document.getElementById('category-modal').classList.remove('hidden');
};

window.closeCategoryModal = () => {
    document.getElementById('category-modal').classList.add('hidden');
};

window.clearAllCategories = () => {
    editingCats = [];
    window.renderCategoryEditList();
};

window.updateCategoryEdit = (idx, val) => {
    editingCats[idx] = val;
};

window.removeCategoryEdit = (idx) => {
    editingCats.splice(idx, 1);
    window.renderCategoryEditList();
};

window.renderCategoryEditList = () => {
    document.getElementById('category-list-edit').innerHTML = editingCats.map((cat, i) => `
        <div class="flex items-center gap-2">
            <input type="text" class="flex-1 p-2 text-xs bg-white/50 border border-gold rounded text-ink outline-none focus:border-blood" value="${esc(cat)}" oninput="window.updateCategoryEdit(${i}, this.value)">
            <button onclick="window.removeCategoryEdit(${i})" class="text-blood hover:text-red-700 px-3 py-2 text-[10px]"><i class="fa-solid fa-trash"></i></button>
        </div>
    `).join('');
};

window.addCategory = () => {
    const input = document.getElementById('new-category-input');
    const val = input.value.trim();
    if(val && !editingCats.includes(val) && val !== 'All' && val !== 'Uncategorized') {
        editingCats.push(val);
        input.value = '';
        window.renderCategoryEditList();
    }
};

window.saveCategories = async () => {
    if(!currentUser) return;
    editingCats = editingCats.filter(c => c.trim().length > 0 && c !== 'All' && c !== 'Uncategorized');
    try {
        window.showToast("Saving terminology...");
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, '_lineage_config'), { categories: editingCats }, { merge: true });
        window.closeCategoryModal();
    } catch(e) { 
        window.showToast("Failed to save."); 
        console.error(e);
    }
};

window.setView = (v, id = null) => {
    if (currentView === v && id === activeRaceId) return; 
    
    const gridView = document.getElementById('view-grid');
    const detailsView = document.getElementById('view-details');
    const pageTitle = document.getElementById('page-title-display');
    
    if (currentView === 'grid') {
        gridView.classList.remove('view-active');
        gridView.classList.add('view-hidden');
    } else {
        detailsView.classList.remove('view-active');
        detailsView.classList.add('view-hidden');
    }
    
    currentView = v; 
    activeRaceId = id; 
    isFlipped = false;
    window.currentHeritageSlide = 0; 
    
    document.getElementById('flip-container')?.classList.remove('flipped');
    const flipTextEl = document.getElementById('flip-text');
    if(flipTextEl) flipTextEl.innerText = "Turn Page";

    const scrollToTop = () => {
        const header = document.getElementById('page-title-display');
        if (header) {
            header.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    if(v === 'grid') {
        if (pageTitle) pageTitle.innerText = "Lineages Directory";
        renderGrid();
        scrollToTop();
        setTimeout(() => {
            gridView.classList.remove('view-hidden');
            gridView.classList.add('view-active');
        }, 150);
    } else {
        const race = lineages.find(r => r.id === activeRaceId);
        if (pageTitle && race) pageTitle.innerText = race.name || "Unknown Lineage";
        renderDetails();
        scrollToTop();
        setTimeout(() => {
            detailsView.classList.remove('view-hidden');
            detailsView.classList.add('view-active');
        }, 150);
    }
};

window.getFilteredLineages = () => {
    if (activeTab === 'Uncategorized') {
        return lineages.filter(r => !r.category || !CATEGORIES.includes(r.category) || r.category === 'Uncategorized');
    }
    return activeTab !== 'All' ? lineages.filter(r => r.category === activeTab) : lineages;
};

window.renderGrid = () => {
    const isDM = activeRole === 'dm';
    const grid = document.getElementById('stack-grid');
    window.__sb = { kind: 'species', records: window.getFilteredLineages() };
    const pageTitle = document.getElementById('page-title-display');
    
    if (pageTitle && currentView === 'grid') {
        pageTitle.innerText = "Lineages Directory";
    }
    
    let filteredLineages = window.getFilteredLineages();

    if (filteredLineages.length === 0) {
        grid.innerHTML = `<div class="col-span-full py-16 text-center text-ink italic font-serif text-sm opacity-60">The archives are currently empty for this classification.</div>`;
        return;
    }

    grid.innerHTML = filteredLineages.map((race) => `
        <div class="race-card ${window.isPurgeMode ? 'border-blood shadow-[0_0_15px_rgba(122,27,27,0.3)]' : ''}" onclick="!window.isPurgeMode && window.sbOpen('${race.id}')">
            <div class="card-bg-image">
                ${race.gridUrl ? (race.gridUrl.includes('.mp4') ? `<video src="${esc(race.gridUrl)}" autoplay loop muted></video>` : `<img src="${esc(race.gridUrl)}">`) : '<div class="w-full h-full bg-[rgba(139,90,43,0.2)] flex items-center justify-center italic text-xs text-ink opacity-50">No Visual</div>'}
            </div>
            <div class="card-text-panel">
                <h3 class="font-heading font-black text-2xl text-ink leading-none mb-1">${esc(race.name || 'Unknown')}</h3>
                <div class="flex items-center gap-2 mb-4">
                    <span class="font-serif italic text-[10px] text-blood">Dossier #${esc(race.custodianId || '000')}</span>
                    <span class="text-[8px] bg-blood/10 text-blood px-1.5 py-0.5 rounded border border-blood/20 uppercase tracking-widest font-heading font-bold">${esc(race.category || 'Uncategorized')}</span>
                </div>
                <p class="font-serif text-xs text-ink line-clamp-3 mb-4">${esc(race.desc || '')}</p>
                
                <div class="mt-auto">
                    <div class="uppercase text-[9px] tracking-[0.2em] font-black text-gold border-b border-gold/30 pb-1 mb-2">Primary Traits</div>
                    <div class="text-[11px] text-ink italic line-clamp-2 mb-4">${esc(race.traits || '')}</div>
                    
                    ${window.isPurgeMode 
                        ? `<button onclick="event.stopPropagation(); window.triggerDel('${race.id}')" class="bg-blood hover:bg-red-800 text-parchment w-full py-2.5 text-[10px] font-black tracking-widest uppercase rounded transition-colors shadow-md">Purge Entry</button>` 
                        : `<button class="view-btn flex items-center justify-center gap-2">Open the Tale <i class="fa-solid fa-arrow-right"></i></button>`}
                </div>
                
                ${isDM && !window.isPurgeMode ? `
                    <div class="reorder-controls">
                        <button onclick="event.stopPropagation(); window.moveRecord('${race.id}', -1)" class="reorder-btn" title="Move Up"><i class="fa-solid fa-caret-up"></i></button>
                        <button onclick="event.stopPropagation(); window.moveRecord('${race.id}', 1)" class="reorder-btn" title="Move Down"><i class="fa-solid fa-caret-down"></i></button>
                    </div>` : ''}
            </div>
        </div>
    `).join('');
};

// --- SLIDER HELPERS ---
window.getDetailMediaUrls = (race) => {
    try { 
        if (race.detailUrls) return JSON.parse(race.detailUrls);
        if (race.detailUrl) return [race.detailUrl];
        return []; 
    } catch(e) { 
        return race.detailUrl ? [race.detailUrl] : []; 
    }
};

window.changeDetailSlide = (dir) => {
    const slides = document.querySelectorAll('.detail-slide');
    const dots = document.querySelectorAll('.detail-dot');
    if (slides.length <= 1) return;

    slides[window.currentHeritageSlide].classList.remove('opacity-100', 'z-10', 'relative');
    slides[window.currentHeritageSlide].classList.add('opacity-0', 'z-0', 'absolute', 'top-0', 'left-0', 'w-full');
    if (dots[window.currentHeritageSlide]) {
        dots[window.currentHeritageSlide].classList.remove('bg-gold', 'scale-125');
        dots[window.currentHeritageSlide].classList.add('bg-white/40');
    }

    window.currentHeritageSlide = (window.currentHeritageSlide + dir + slides.length) % slides.length;

    slides[window.currentHeritageSlide].classList.remove('opacity-0', 'z-0', 'absolute', 'top-0', 'left-0', 'w-full');
    slides[window.currentHeritageSlide].classList.add('opacity-100', 'z-10', 'relative');
    if (dots[window.currentHeritageSlide]) {
        dots[window.currentHeritageSlide].classList.remove('bg-white/40');
        dots[window.currentHeritageSlide].classList.add('bg-gold', 'scale-125');
    }
};

window.addDetailMedia = () => {
    const race = lineages.find(r => r.id === activeRaceId);
    const urls = window.getDetailMediaUrls(race);
    urls.push("");
    commit(activeRaceId, { detailUrls: JSON.stringify(urls), detailUrl: urls[0] || "" });
};

window.updateDetailMedia = (idx, val) => {
    const race = lineages.find(r => r.id === activeRaceId);
    const urls = window.getDetailMediaUrls(race);
    urls[idx] = val;
    window.dbUp(activeRaceId, 'detailUrls', JSON.stringify(urls));
    if (idx === 0) window.dbUp(activeRaceId, 'detailUrl', val);
};

window.removeDetailMedia = (idx) => {
    const race = lineages.find(r => r.id === activeRaceId);
    const urls = window.getDetailMediaUrls(race);
    urls.splice(idx, 1);
    if(window.currentHeritageSlide >= urls.length) window.currentHeritageSlide = Math.max(0, urls.length - 1);
    commit(activeRaceId, { detailUrls: JSON.stringify(urls), detailUrl: urls[0] || "" });
};

window.renderDetails = () => {
    const race = lineages.find(r => r.id === activeRaceId);
    if (!race) return;
    const isDM = activeRole === 'dm';
    const tables = safeJSONParse(race.mechTables);
    
    let detailUrls = window.getDetailMediaUrls(race);
    if(window.currentHeritageSlide >= detailUrls.length && detailUrls.length > 0) {
        window.currentHeritageSlide = Math.max(0, detailUrls.length - 1);
    }

    const descStr = esc(race.desc || '');

    // ==========================================
    // FRONT PAGE: GENERAL DOSSIER & SLIDING IMAGE GALLERY
    // ==========================================
    document.getElementById('details-front').innerHTML = `
        <div class="max-w-4xl mx-auto space-y-8">
            <!-- HEADER BLOCK -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
                <div class="flex flex-col">
                    <h2 class="font-heading text-4xl md:text-5xl font-black text-ink leading-none mb-2 dm-editable break-words" contenteditable="${isDM}" oninput="window.dbUp('${race.id}', 'name', this.innerText); document.getElementById('page-title-display').innerText = this.innerText;">${esc(race.name)}</h2>
                    <div class="border-b border-gold/50 pb-3 mb-6 flex flex-wrap items-center gap-4 text-[10px] font-black text-blood tracking-widest uppercase">
                        <div class="flex items-center gap-2">
                            <span>Dossier ID #</span>
                            <span class="dm-editable min-w-[30px] inline-block" contenteditable="${isDM}" oninput="window.dbUp('${race.id}', 'custodianId', this.innerText)">${esc(race.custodianId || '994')}</span>
                        </div>
                        <span class="text-ink/30">|</span>
                        <div class="flex items-center gap-2">
                            <span>Classification:</span>
                            ${isDM ? `
                                <select class="bg-transparent border border-gold/50 rounded text-ink outline-none px-1 py-0.5 cursor-pointer hover:border-blood" onchange="window.dbUp('${race.id}', 'category', this.value)">
                                    ${CATEGORIES.map(c => `<option value="${esc(c)}" ${c === (race.category || 'Uncategorized') ? 'selected' : ''}>${esc(c)}</option>`).join('')}
                                    <option value="Uncategorized" ${(!race.category || !CATEGORIES.includes(race.category)) ? 'selected' : ''}>Uncategorized</option>
                                </select>
                            ` : `
                                <span class="text-ink">${esc(race.category || 'Uncategorized')}</span>
                            `}
                        </div>
                    </div>
                    <div class="dossier-panel p-5 border-l-4 border-l-blood shadow-sm">
                        <h4 class="font-heading font-black uppercase text-xs tracking-widest text-blood mb-2">Innate Lineage Summary</h4>
                        <div class="dm-editable text-xs italic leading-relaxed text-ink min-h-[30px] font-serif whitespace-pre-wrap" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','traits',this.innerText)">${esc(race.traits || '')}</div>
                    </div>
                </div>
                
                <!-- FRONT PAGE: AUTO-RESIZING IMAGE SLIDER -->
                <div class="flex flex-col gap-3">
                    <div class="dossier-media-frame relative w-full group cursor-zoom-in overflow-hidden flex items-center justify-center bg-black/10" onclick="window.zoomMedia(detailUrls[window.currentHeritageSlide])">
                        ${detailUrls.length > 0 ? detailUrls.map((url, i) => `
                            <div class="transition-opacity duration-500 w-full flex justify-center items-center ${i === window.currentHeritageSlide ? 'opacity-100 z-10 relative' : 'opacity-0 z-0 absolute top-0 left-0'} detail-slide" data-url="${esc(url)}">
                                ${url.includes('.mp4') ? `<video src="${esc(url)}" autoplay loop muted class="max-w-full max-h-[450px] w-auto h-auto object-contain block mx-auto"></video>` : `<img src="${esc(url)}" class="max-w-full max-h-[450px] w-auto h-auto object-contain block mx-auto">`}
                            </div>
                        `).join('') : '<div class="h-[220px] flex items-center justify-center italic text-ink opacity-50 text-sm font-serif">Awaiting Visual Records</div>'}
                        
                        ${detailUrls.length > 1 ? `
                            <button onclick="event.stopPropagation(); window.changeDetailSlide(-1)" class="absolute left-2 top-1/2 -translate-y-1/2 z-20 bg-ink/70 text-gold w-8 h-8 flex items-center justify-center rounded-full hover:bg-ink transition-all opacity-100 md:opacity-0 md:group-hover:opacity-100 font-bold border border-gold shadow"><i class="fa-solid fa-chevron-left"></i></button>
                            <button onclick="event.stopPropagation(); window.changeDetailSlide(1)" class="absolute right-2 top-1/2 -translate-y-1/2 z-20 bg-ink/70 text-gold w-8 h-8 flex items-center justify-center rounded-full hover:bg-ink transition-all opacity-100 md:opacity-0 md:group-hover:opacity-100 font-bold border border-gold shadow"><i class="fa-solid fa-chevron-right"></i></button>
                            <div class="absolute bottom-3 left-0 right-0 flex justify-center gap-2 z-20 bg-gradient-to-t from-black/60 to-transparent pt-4 pb-1">
                                ${detailUrls.map((_, i) => `<div class="w-2 h-2 rounded-full transition-all duration-300 ${i === window.currentHeritageSlide ? 'bg-gold scale-125' : 'bg-white/40'} detail-dot"></div>`).join('')}
                            </div>
                        ` : ''}
                    </div>

                    ${isDM ? `
                    <div class="dossier-panel p-3">
                        <div class="text-[10px] font-black uppercase tracking-widest text-blood mb-2 flex justify-between items-center border-b border-gold/30 pb-1 font-heading">
                            <span>Image Gallery Controls</span>
                            <button onclick="window.addDetailMedia()" class="fantasy-btn px-2 py-1 rounded text-[8px] shadow">+ Add Slide</button>
                        </div>
                        <div class="flex flex-col gap-2 max-h-[120px] overflow-y-auto pr-1">
                            ${detailUrls.map((url, i) => `
                                <div class="flex gap-2 items-center">
                                    <span class="text-[9px] font-bold text-ink w-3">${i+1}</span>
                                    <input type="text" class="flex-1 p-1 text-[11px] bg-white/50 border border-gold rounded text-ink outline-none focus:border-blood" value="${esc(url)}" placeholder="Image/Video URL" oninput="window.updateDetailMedia(${i}, this.value)">
                                    <button onclick="window.removeDetailMedia(${i})" class="text-blood hover:text-red-700 px-2 py-1 text-[10px] font-black"><i class="fa-solid fa-trash"></i></button>
                                </div>
                            `).join('')}
                        </div>
                    </div>` : ''}
                </div>
            </div>

            <!-- MAIN DESCRIPTION -->
            <div class="dossier-panel p-6 md:p-8 dm-editable font-serif text-ink text-sm md:text-base leading-relaxed whitespace-pre-wrap shadow-sm" data-placeholder="Click to add description..." contenteditable="${isDM}" oninput="window.dbUp('${race.id}', 'desc', this.innerText)">${descStr.length > 0 ? `<span class="float-left text-5xl font-heading text-blood leading-none pr-2 mr-1 pt-1">${esc(descStr.charAt(0))}</span>${esc(descStr.slice(1))}` : ''}</div>

            <!-- LOG SECTIONS -->
            <div id="additional-logs" class="space-y-6">
${(race.intros || []).map((intro, idx) => `
                <div class="dossier-panel p-5 relative border-l-4 border-l-gold shadow-sm">
                    <div class="flex justify-between items-center mb-3">
                        <h3 class="font-heading font-black text-xs text-parchment bg-ink px-3 py-1 uppercase tracking-widest rounded-sm dm-editable shadow" contenteditable="${isDM}" oninput="window.updateIntroField(${idx}, 'leftTitle', this.innerText)">${esc(intro.leftTitle || 'LOG ENTRY')}</h3>${isDM ? `<button onclick="window.removeSection(${idx})" class="text-blood hover:text-red-600 px-2 text-[10px] uppercase font-black"><i class="fa-solid fa-trash"></i></button>` : ''}
                    </div>
                    <div class="dm-editable font-serif leading-relaxed text-xs md:text-sm text-ink min-h-[30px] whitespace-pre-wrap" contenteditable="${isDM}" oninput="window.updateIntroField(${idx}, 'leftText', this.innerText)">${esc(intro.leftText || '')}</div>
                </div>`).join('')}
            </div>
        </div>
    `;

    // ==========================================
    // BACK PAGE: CLEAN D&D SOURCEBOOK PAGE & STAT BLOCK
    // ==========================================
    document.getElementById('details-back').innerHTML = `
        <div class="max-w-4xl mx-auto space-y-10">
            
            <!-- SECTION 1: CULTURAL & HISTORICAL LORE (BOOK CHAPTER LAYOUT) -->
            <div>
                <div class="border-b-2 border-blood pb-1 mb-6 flex items-center justify-between">
                    <h2 class="font-heading text-2xl md:text-3xl font-black text-blood uppercase tracking-wider">Culture & Lore</h2>
                    <span class="text-[10px] font-heading font-bold uppercase tracking-widest text-ink/50">Archival Record</span>
                </div>

                <div class="space-y-6 font-serif text-ink text-sm md:text-base leading-relaxed">
                    <!-- Society & Philosophy Block -->
                    <div>
                        <h3 class="font-heading text-lg font-bold text-blood border-b border-gold/40 pb-1 mb-2">Society & Philosophy</h3>
                        <div class="dm-editable min-h-[60px] whitespace-pre-wrap leading-relaxed" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','coreValues',this.innerText)" data-placeholder="Describe their cultural values, governance, and societal outlook...">${esc(race.coreValues || '')}</div>
                    </div>

                    <!-- Customs & Faith Block -->
                    <div>
                        <h3 class="font-heading text-lg font-bold text-blood border-b border-gold/40 pb-1 mb-2">Customs, Faith & Demographics</h3>
                        <div class="dm-editable min-h-[60px] whitespace-pre-wrap leading-relaxed" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','culturalPractices',this.innerText)" data-placeholder="Detail their traditions, religion, and settlement patterns...">${esc(race.culturalPractices || '')}</div>
                    </div>
                </div>
            </div>

            <!-- SECTION 2: OFFICIAL D&D 5E STYLE RACIAL STAT BLOCK -->
            <div class="border-2 border-blood bg-[#f9f3e6] p-6 shadow-md rounded-sm relative">
                
                <!-- Stat Block Header -->
                <div class="border-b-2 border-blood pb-2 mb-4">
                    <h2 class="font-heading text-2xl font-black text-blood uppercase tracking-wide leading-none mb-1">${esc(race.name || 'Racial')} Traits</h2>
                    <p class="font-serif italic text-xs text-ink/70">D&D 5e / Campaign Racial Mechanics</p>
                </div>

                <!-- Core Attribute Key/Value Grid -->
                <div class="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2 text-xs font-serif border-b border-blood/30 pb-3 mb-4">
                    <div><b class="text-blood font-heading uppercase text-[10px]">Creature Type:</b> <span class="dm-editable inline-block" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','mechBackgrounds',this.innerText)">${esc(race.mechBackgrounds || 'Humanoid')}</span></div>
                    <div><b class="text-blood font-heading uppercase text-[10px]">Size:</b> <span class="dm-editable inline-block" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','size',this.innerText)">${esc(race.size || 'Medium')}</span></div>
                    <div><b class="text-blood font-heading uppercase text-[10px]">Speed:</b> <span class="dm-editable inline-block" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','speed',this.innerText)">${esc(race.speed || '30 ft')}</span></div>
                    <div><b class="text-blood font-heading uppercase text-[10px]">Languages:</b> <span class="dm-editable inline-block" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','mechLanguages',this.innerText)">${esc(race.mechLanguages || 'Common')}</span></div>
                    <div><b class="text-blood font-heading uppercase text-[10px]">Senses:</b> <span class="dm-editable inline-block" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','mechFeats',this.innerText)">${esc(race.mechFeats || 'Normal')}</span></div>
                    <div><b class="text-blood font-heading uppercase text-[10px]">Proficiencies:</b> <span class="dm-editable inline-block" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','mechEquipment',this.innerText)">${esc(race.mechEquipment || 'None')}</span></div>
                </div>

                <!-- Innate Racial Traits & Features -->
                <div class="space-y-4 font-serif text-xs md:text-sm leading-relaxed text-ink mb-6">
                    <div>
                        <b class="font-heading font-black text-blood text-xs uppercase tracking-wider block mb-1">Racial Traits & Abilities</b>
                        <div class="dm-editable min-h-[80px] whitespace-pre-wrap leading-relaxed border-l-2 border-blood/30 pl-3" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','mechTraits',this.innerText)" data-placeholder="Enter racial abilities, spellcasting, resistances, passive traits...">${esc(race.mechTraits || '')}</div>
                    </div>

                    <div>
                        <b class="font-heading font-black text-blood text-xs uppercase tracking-wider block mb-1">Subrace & Variant Options</b>
                        <div class="dm-editable min-h-[60px] whitespace-pre-wrap leading-relaxed border-l-2 border-gold/50 pl-3" contenteditable="${isDM}" oninput="window.dbUp('${race.id}','mechDescription',this.innerText)" data-placeholder="Enter subrace features or variant options...">${esc(race.mechDescription || '')}</div>
                    </div>
                </div>

                <!-- Progression & Scaling Tables -->
                ${tables.length > 0 ? `
                <div class="border-t border-blood/30 pt-4">
                    <div class="flex justify-between items-center mb-2">
                        <b class="font-heading font-black text-blood text-xs uppercase tracking-wider">Feature Tables</b>
                        ${isDM ? `<button onclick="window.addMechTable()" class="fantasy-btn-alt px-3 py-1 text-[9px] rounded shadow">+ Add Table</button>` : ''}
                    </div>
                    
                    <div id="mech-tables-root" class="space-y-6 w-full">
                        ${tables.map((table, tIdx) => `
                            <div class="relative group bg-white/40 p-3 rounded border border-gold/40">
                                <div class="flex justify-between items-center mb-2">
                                    <b class="text-xs font-heading font-bold text-blood uppercase dm-editable" contenteditable="${isDM}" oninput="window.updateMechTableField(${tIdx}, 'title', this.innerText)">${esc(table.title)}</b>
                                    ${isDM ? `
                                        <div class="flex gap-1.5 bg-ink p-1 rounded text-[8px] font-black uppercase">
                                            <button onclick="window.addMechTableRow(${tIdx})" class="text-gold hover:text-white px-1.5">+Row</button>
                                            <button onclick="window.remMechTableRow(${tIdx})" class="text-gold hover:text-white px-1.5">-Row</button>
                                            <button onclick="window.addMechTableCol(${tIdx})" class="text-gold hover:text-white px-1.5">+Col</button>
                                            <button onclick="window.remMechTableCol(${tIdx})" class="text-gold hover:text-white px-1.5">-Col</button>
                                            <button onclick="window.delMechTable(${tIdx})" class="text-blood hover:text-red-400 px-1.5"><i class="fa-solid fa-trash"></i></button>
                                        </div>
                                    ` : ''}
                                </div>
                                <div class="overflow-x-auto">
                                    <table class="prog-table w-full">
                                        <thead><tr>${table.headers.map((h, hIdx) => `<th class="dm-editable whitespace-pre-wrap" contenteditable="${isDM}" oninput="window.updateMechTableField(${tIdx}, 'headers', this.innerText, ${hIdx})">${esc(h)}</th>`).join('')}</tr></thead>
                                        <tbody>${table.rows.map((row, rIdx) => `<tr>${row.map((cell, cIdx) => `<td class="dm-editable whitespace-pre-wrap" contenteditable="${isDM}" oninput="window.updateMechTableField(${tIdx}, 'rows', this.innerText, ${rIdx}, ${cIdx})">${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
                                    </table>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
                ` : isDM ? `
                <div class="border-t border-blood/30 pt-3 text-right">
                    <button onclick="window.addMechTable()" class="fantasy-btn-alt px-3 py-1.5 text-[9px] rounded shadow">+ Append Progression Table</button>
                </div>
                ` : ''}

            </div>

        </div>
    `;
                                    };

// Database Mutators with Optimistic UI / Map-based Debounce
const performUpdate = async (id, payload) => {
    if (!currentUser) return;
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), payload);
    } catch (e) {
        console.error("Save failed:", e);
        window.showToast("Network Sync Failed");
    }
};

const pending = new Map();
window.dbUp = (id, field, val) => {
    const race = lineages.find(r => r.id === id);
    if (race) race[field] = val;
    const key = `${id}:${field}`;
    clearTimeout(pending.get(key));
    pending.set(key, setTimeout(() => {
        pending.delete(key);
        performUpdate(id, { [field]: val });
    }, 800));
};

const debouncedUpdate = (id, payload) => Object.entries(payload).forEach(([f, v]) => window.dbUp(id, f, v));

const commit = (id, payload) => {
    const race = lineages.find(r => r.id === id);
    if (race) Object.assign(race, payload);
    performUpdate(id, payload);
    renderDetails();
};

// Complex Data Updaters
window.updateIntroField = (idx, field, val) => {
    const race = lineages.find(r => r.id === activeRaceId);
    const intros = race.intros || [];
    intros[idx][field] = val;
    debouncedUpdate(activeRaceId, { intros: intros });
};

window.addMechTable = () => {
    const race = lineages.find(r => r.id === activeRaceId);
    const tables = safeJSONParse(race.mechTables);
    tables.push({ title: "ARCHIVAL PARAMETERS", headers: ["ID", "Readout"], rows: [["", ""]] });
    commit(activeRaceId, { mechTables: JSON.stringify(tables) });
};

window.updateMechTableField = (tIdx, field, val, idx1 = null, idx2 = null) => {
    const race = lineages.find(r => r.id === activeRaceId);
    const tables = safeJSONParse(race.mechTables);
    if(field === 'title') tables[tIdx].title = val;
    else if(field === 'headers') tables[tIdx].headers[idx1] = val;
    else if(field === 'rows') tables[tIdx].rows[idx1][idx2] = val;
    debouncedUpdate(activeRaceId, { mechTables: JSON.stringify(tables) });
};

window.addMechTableRow = (tIdx) => {
    const race = lineages.find(r => r.id === activeRaceId);
    const tables = safeJSONParse(race.mechTables);
    tables[tIdx].rows.push(new Array(tables[tIdx].headers.length).fill(""));
    commit(activeRaceId, { mechTables: JSON.stringify(tables) });
};

window.remMechTableRow = (tIdx) => {
    const race = lineages.find(r => r.id === activeRaceId);
    const tables = safeJSONParse(race.mechTables);
    if(tables[tIdx].rows.length > 1) {
        tables[tIdx].rows.pop();
        commit(activeRaceId, { mechTables: JSON.stringify(tables) });
    }
};

window.addMechTableCol = (tIdx) => {
    const race = lineages.find(r => r.id === activeRaceId);
    const tables = safeJSONParse(race.mechTables);
    tables[tIdx].headers.push("NEW");
    tables[tIdx].rows = tables[tIdx].rows.map(r => [...r, ""]);
    commit(activeRaceId, { mechTables: JSON.stringify(tables) });
};

window.remMechTableCol = (tIdx) => {
    const race = lineages.find(r => r.id === activeRaceId);
    const tables = safeJSONParse(race.mechTables);
    if(tables[tIdx].headers.length > 1) {
        tables[tIdx].headers.pop();
        tables[tIdx].rows = tables[tIdx].rows.map(r => r.slice(0, -1));
        commit(activeRaceId, { mechTables: JSON.stringify(tables) });
    }
};

window.delMechTable = (tIdx) => {
    if(confirm("Expunge this data ledger completely?")) {
        const race = lineages.find(r => r.id === activeRaceId);
        const tables = safeJSONParse(race.mechTables);
        tables.splice(tIdx, 1);
        commit(activeRaceId, { mechTables: JSON.stringify(tables) });
    }
};

window.moveRecord = async (id, direction) => {
    if (!currentUser) return;
    const filterArray = window.getFilteredLineages();
    const index = filterArray.findIndex(r => r.id === id);
    const targetIndex = index + direction;
    
    if (targetIndex < 0 || targetIndex >= filterArray.length) return;
    
    const cur = filterArray[index]; 
    const tar = filterArray[targetIndex];
    const curO = cur.order ?? (cur.createdAt || Date.now());
    const tarO = tar.order ?? (tar.createdAt || Date.now());
    
    const mainCur = lineages.find(r => r.id === cur.id);
    const mainTar = lineages.find(r => r.id === tar.id);
    if (mainCur) mainCur.order = tarO;
    if (mainTar) mainTar.order = curO;
    
    lineages.sort((a,b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
    renderGrid();
    
    try {
        await Promise.all([
            updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, cur.id), { order: tarO }),
            updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, tar.id), { order: curO })
        ]);
    } catch (err) { window.showToast("Uplink Failed"); }
};

window.addRecord = async () => {
    if (!currentUser) return;
    const maxOrder = lineages.length > 0 ? Math.max(...lineages.map(l => l.order || l.createdAt || 0)) : Date.now();
    const newCustodianId = String(Math.floor(Math.random() * 999) + 1).padStart(3, '0');
    
    let defaultCat = CATEGORIES.length > 0 ? CATEGORIES[0] : "Uncategorized";
    if (activeTab && activeTab !== 'All' && activeTab !== 'Uncategorized') {
        defaultCat = activeTab;
    } else if (activeTab === 'Uncategorized') {
        defaultCat = "Uncategorized";
    }
    
    window.showToast("Inking new archive...");
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), { 
            name: "NEW SUBJECT", custodianId: newCustodianId, category: defaultCat, speed: "30", size: "M", desc: "", traits: "", intros: [],
            cultureName: "", majorityPop: "", coreValues: "", government: "", belief: "", culturalPractices: "", attitudes: "",
            mechTraits: "", mechDescription: "", mechBackgrounds: "", mechLanguages: "", mechFeats: "", mechEquipment: "", mechTables: "[]",
            createdAt: Date.now(), order: maxOrder + 1000 
        });
    } catch (e) {
        window.showToast("Failed to create record.");
        console.error(e);
    }
};

window.addSection = async () => {
    const race = lineages.find(r => r.id === activeRaceId);
    const intros = race.intros || [];
    intros.push({ leftTitle: "LOG ENTRY", leftText: "" });
    commit(activeRaceId, { intros: intros });
};

window.removeSection = async (idx) => {
    const race = lineages.find(r => r.id === activeRaceId);
    const intros = race.intros || [];
    intros.splice(idx, 1);
    commit(activeRaceId, { intros: intros });
    window.showToast("Section Redacted");
};

window.triggerDel = (id = null) => { targetDelId = id || activeRaceId; document.getElementById('del-modal')?.classList.remove('hidden'); };

document.getElementById('confirm-del-btn').onclick = async () => {
    if (!targetDelId || !currentUser) return;
    document.getElementById('del-modal')?.classList.add('hidden'); 
    window.showToast("Purging...");
    try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, targetDelId));
        if (currentView === 'details') window.setView('grid');
    } catch(e) { window.showToast("Purge failed."); }
};

window.zoomMedia = (url) => { 
    if (!url || url.trim() === 'undefined' || url.trim() === 'null') return; 
    const lb = document.getElementById('lightbox');
    const content = document.getElementById('lightbox-content');
    
    const isVideo = url.includes('.mp4') || url.includes('.webm');
    if (isVideo) {
        content.innerHTML = `<video src="${esc(url)}" autoplay controls loop class="max-w-full max-h-full object-contain rounded border-2 border-gold shadow-2xl"></video>`;
    } else {
        content.innerHTML = `<img src="${esc(url)}" class="max-w-full max-h-full object-contain rounded border-2 border-gold shadow-2xl">`;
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

// --- AUTHENTICATION SYNC ---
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
                if (u.email === 'admin@chronicles.com') currentUser.__admin = true; // site owner counts as DM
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
                document.title = `${campDoc.data().name} - Lineages`;
            }
        }

        document.getElementById('user-display-name').innerText = currentUser.username;
        
        window.renderTabs();
        window.updateRoleUI();
        renderSidebar();

        document.getElementById('initial-loading').classList.add('hidden');
        document.getElementById('dashboard-screen').classList.remove('hidden');
        
        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), (snap) => {
            const configDoc = snap.docs.find(d => d.id === '_lineage_config');
            if (configDoc && configDoc.data().categories !== undefined) {
                CATEGORIES = configDoc.data().categories;
            } else {
                CATEGORIES = ["Core Races", "Bestiari Lineages", "Automatons", "Mycelin Lineages", "Fractured Plane Lineages"];
            }
            
            lineages = snap.docs.filter(d => d.id !== '_lineage_config').map(d => ({id: d.id, ...d.data()})).sort((a,b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
            
            window.renderTabs();
            
            if (!isUserTyping) {
                if(currentView === 'grid') renderGrid(); else renderDetails();
            }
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