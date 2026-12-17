// @ts-nocheck
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, updateDoc, onSnapshot, addDoc, deleteDoc, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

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

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        window.closeLightbox();
        const modal = document.getElementById('del-modal');
        if (modal && !modal.classList.contains('hidden')) {
            modal.classList.add('hidden');
        }
    }
});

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

const pageId = "backgrounds";
const DB_COLLECTION = `handbookBackgrounds_${appId}`; 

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
            `<a href="javascript:void(0)" onclick="window.routeTo('${page.id}.html')" class="sidebar-link ${page.id === 'backgrounds' ? 'active-page' : ''}">${page.title}</a>`
        ).join('');
    }
}

// --- BACKGROUNDS STATE ---
let backgrounds = [];
let currentUser = null;
let activeRole = 'player';
let currentView = 'grid';
let currentPage = 0;
let activeBgId = null;
let targetDelId = null;
window.isPurgeMode = false;
let isUserTyping = false;

document.addEventListener('focusin', (e) => {
    if(e.target && e.target.classList && e.target.classList.contains('dm-editable')) {
        isUserTyping = true;
    }
});
document.addEventListener('focusout', (e) => {
    if(e.target && e.target.classList && e.target.classList.contains('dm-editable')) {
        isUserTyping = false;
        if(currentView === 'details') renderDetails();
    }
});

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
        btn.className = window.isPurgeMode ? "bg-blood text-white px-4 py-2.5 rounded text-xs border border-gold focus-visible-ring" : "fantasy-btn-alt px-4 py-2.5 rounded text-xs focus-visible-ring";
        btn.innerText = window.isPurgeMode ? "Exit Purge Mode" : "Purge Mode";
    }
    renderGrid();
};

window.setView = (v, id = null) => {
    if (currentView === v && id === activeBgId) return;
    
    const gridView = document.getElementById('view-grid');
    const detailsView = document.getElementById('view-details');

    if (currentView === 'grid' && gridView) {
        gridView.classList.remove('view-active');
        gridView.classList.add('view-hidden');
    } else if (detailsView) {
        detailsView.classList.remove('view-active');
        detailsView.classList.add('view-hidden');
    }

    currentView = v; 
    activeBgId = id; 
    currentPage = 0;
    
    [0, 1].forEach(i => {
        const leaf = document.getElementById(`leaf-${i}`);
        if(leaf) {
            leaf.classList.remove('flipped');
            leaf.style.zIndex = (200 - (i * 100)).toString();
            const front = leaf.querySelector('.leaf-front');
            const back = leaf.querySelector('.leaf-back');
            if (front) { front.style.opacity = '1'; front.style.pointerEvents = 'auto'; }
            if (back) { back.style.opacity = '0'; back.style.pointerEvents = 'none'; }
        }
    });
    
    const pageNum = document.getElementById('page-num');
    if (pageNum) pageNum.innerText = "SEGMENT 01 / 02";
    
    const btnFlip = document.getElementById('btn-flip');
    if (btnFlip) btnFlip.innerHTML = `<i class="fa-solid fa-scroll" aria-hidden="true"></i> <span>Traits & Details</span>`;
    
    if(v === 'grid') {
        renderGrid();
        setTimeout(() => {
            if (gridView) {
                gridView.classList.remove('view-hidden');
                gridView.classList.add('view-active');
            }
        }, 150);
    } else {
        renderDetails();
        const contentPane = document.getElementById('content-pane');
        if (contentPane) contentPane.scrollTo({ top: 0, behavior: 'smooth' });
        setTimeout(() => {
            if (detailsView) {
                detailsView.classList.remove('view-hidden');
                detailsView.classList.add('view-active');
            }
        }, 150);
    }
};

window.flipPage = () => {
    currentPage = (currentPage + 1) % 2; 
    for(let i=0; i<2; i++) {
        const leaf = document.getElementById(`leaf-${i}`);
        if(leaf) {
            leaf.classList.toggle('flipped', i < currentPage);
            const front = leaf.querySelector('.leaf-front');
            const back = leaf.querySelector('.leaf-back');
            
            if (i < currentPage) {
                leaf.style.zIndex = (100 + (i * 100)).toString();
                if (front) { front.style.opacity = '0'; front.style.pointerEvents = 'none'; }
                if (back) { back.style.opacity = '1'; back.style.pointerEvents = 'auto'; }
            } else {
                leaf.style.zIndex = (200 - (i * 100)).toString();
                if (front) { front.style.opacity = '1'; front.style.pointerEvents = 'auto'; }
                if (back) { back.style.opacity = '0'; back.style.pointerEvents = 'none'; }
            }
        }
    }
    const pageNum = document.getElementById('page-num');
    if (pageNum) pageNum.innerText = `SEGMENT 0${currentPage + 1} / 02`;
    
    const labels = ["Traits & Details", "Profile & Proficiencies"];
    const btnFlip = document.getElementById('btn-flip');
    if (btnFlip) btnFlip.innerHTML = `<i class="fa-solid fa-scroll" aria-hidden="true"></i> <span>${labels[currentPage]}</span>`;
    
    const contentPane = document.getElementById('content-pane');
    if (contentPane) contentPane.scrollTo({ top: 0, behavior: 'smooth' });
};

// Database Mutators with Debounce
const debounce = (func, wait) => {
    let timeout;
    return (...args) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => func(...args), wait);
    };
};

const performUpdate = async (id, payload) => {
    if (!currentUser) return;
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), payload);
    } catch (e) {
        console.error("Save failed:", e);
        window.showToast("Network Sync Failed");
    }
};
const debouncedUpdate = debounce(performUpdate, 800);

window.dbUp = (id, field, val) => {
    if(!activeBgId || !currentUser) return;
    debouncedUpdate(id, { [field]: val });
};

// Global Event Listeners for Dynamic DM Editables
document.addEventListener('input', (e) => {
    const target = e.target;
    if (!target || !activeBgId) return;

    if (target.dataset.field) {
        window.dbUp(activeBgId, target.dataset.field, target.innerText || target.value);
    } else if (target.dataset.tableIdx !== undefined) {
        const tIdx = parseInt(target.dataset.tableIdx);
        const field = target.dataset.tableField;
        const rIdx = target.dataset.rowIdx !== undefined ? parseInt(target.dataset.rowIdx) : null;
        const cIdx = target.dataset.colIdx !== undefined ? parseInt(target.dataset.colIdx) : null;
        const hIdx = target.dataset.headerIdx !== undefined ? parseInt(target.dataset.headerIdx) : null;

        const bg = backgrounds.find(x => x.id === activeBgId);
        if (!bg) return;
        const tbs = JSON.parse(bg.tables || '[]');

        if (tbs[tIdx]) {
            if (field === 'title') tbs[tIdx].title = target.innerText;
            else if (field === 'headers' && hIdx !== null) tbs[tIdx].headers[hIdx] = target.innerText;
            else if (field === 'rows' && rIdx !== null && cIdx !== null) tbs[tIdx].rows[rIdx][cIdx] = target.innerText;
            debouncedUpdate(activeBgId, { tables: JSON.stringify(tbs) });
        }
    }
});

// Render Functions
window.renderTableHtml = (table, tIdx, isDM) => {
    let controls = '';
    if (isDM) {
        controls = `<div class="flex flex-wrap gap-2 bg-ink p-1.5 rounded shadow w-full lg:w-auto justify-center">
            <button onclick="window.addTableRow(${tIdx})" class="text-gold hover:text-white px-2 py-1 text-xs font-black uppercase focus-visible-ring" aria-label="Add Row" title="Add Row">+R</button>
            <button onclick="window.remTableRow(${tIdx})" class="text-gold hover:text-white px-2 py-1 text-xs font-black uppercase focus-visible-ring" aria-label="Remove Row" title="Remove Row">-R</button>
            <div class="w-px bg-gray-600 mx-1"></div>
            <button onclick="window.addTableCol(${tIdx})" class="text-gold hover:text-white px-2 py-1 text-xs font-black uppercase focus-visible-ring" aria-label="Add Column" title="Add Column">+C</button>
            <button onclick="window.remTableCol(${tIdx})" class="text-gold hover:text-white px-2 py-1 text-xs font-black uppercase focus-visible-ring" aria-label="Remove Column" title="Remove Column">-C</button>
            <div class="w-px bg-gray-600 mx-1"></div>
            <button onclick="window.delTable(${tIdx})" class="text-blood hover:text-red-500 px-3 py-1 text-xs font-black uppercase focus-visible-ring" aria-label="Delete Table" title="Delete Table"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
        </div>`;
    }

    const headersHtml = table.headers.map((h, hIdx) => {
        return `<th class="dm-editable" contenteditable="${isDM}" data-table-idx="${tIdx}" data-table-field="headers" data-header-idx="${hIdx}" aria-label="Table Header">${h}</th>`;
    }).join('');

    const rowsHtml = table.rows.map((row, rIdx) => {
        const cellsHtml = row.map((cell, cIdx) => {
            return `<td class="dm-editable" contenteditable="${isDM}" data-table-idx="${tIdx}" data-table-field="rows" data-row-idx="${rIdx}" data-col-idx="${cIdx}" aria-label="Table Cell">${cell}</td>`;
        }).join('');
        return `<tr>${cellsHtml}</tr>`;
    }).join('');

    return `<div class="mt-8 mb-4 relative group bg-[rgba(255,255,255,0.4)] p-4 rounded border border-gold shadow-inner overflow-hidden">
        <div class="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-4 gap-3">
            <b class="text-sm uppercase text-blood dm-editable font-black tracking-widest w-full lg:w-auto break-words font-heading" 
               contenteditable="${isDM}" 
               data-table-idx="${tIdx}" 
               data-table-field="title" 
               aria-label="Table Title">${table.title}</b>
            ${controls}
        </div>
        <div class="overflow-x-auto w-full pb-2">
            <table class="prog-table w-full min-w-[350px]">
                <thead><tr>${headersHtml}</tr></thead>
                <tbody>${rowsHtml}</tbody>
            </table>
        </div>
    </div>`;
};

window.renderGrid = () => {
    const isDM = activeRole === 'dm';
    window.__sb = { kind: 'background', records: backgrounds };
    const grid = document.getElementById('background-grid');
    if(!grid) return;
    
    if (backgrounds.length === 0) {
        grid.innerHTML = `<div class="col-span-full py-16 text-center text-ink bg-parchment/50 border border-gold/50 rounded-lg shadow-inner"><p class="italic font-serif text-lg opacity-70 mb-2">The archives are currently empty.</p><p class="text-sm font-heading tracking-widest text-blood uppercase">Awaiting the historian's quill.</p></div>`;
        return;
    }

    grid.innerHTML = backgrounds.map((bg) => {
        const cardClass = window.isPurgeMode ? 'border-blood shadow-[0_0_15px_rgba(122,27,27,0.3)]' : '';
        const mediaTag = bg.artUrl ? (bg.artUrl.includes('.mp4') ? `<video src="${bg.artUrl}" autoplay loop muted class="w-full h-full object-cover"></video>` : `<img src="${bg.artUrl}" alt="Artwork for ${bg.name}" class="w-full h-full object-cover">`) : '<div class="w-full h-full bg-[rgba(139,90,43,0.2)] flex items-center justify-center italic text-sm text-ink opacity-50">Awaiting Visuals</div>';
        
        let actionBtn = `<button tabindex="-1" class="view-btn flex items-center justify-center gap-2 mt-auto">Open the Tale <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></button>`;
        if (window.isPurgeMode) {
            actionBtn = `<button onclick="event.stopPropagation(); window.triggerDel('${bg.id}')" class="bg-blood hover:bg-red-800 text-parchment w-full py-3 text-xs font-black tracking-widest uppercase rounded transition-colors shadow-md mt-auto focus-visible-ring" aria-label="Purge ${bg.name}">Purge Entry</button>`;
        }

        let reorderBtn = '';
        if (isDM && !window.isPurgeMode) {
            reorderBtn = `<div class="reorder-controls"><button onclick="event.stopPropagation(); window.moveRecord('${bg.id}', -1)" class="reorder-btn focus-visible-ring" aria-label="Move record up" title="Move Up"><i class="fa-solid fa-caret-up" aria-hidden="true"></i></button><button onclick="event.stopPropagation(); window.moveRecord('${bg.id}', 1)" class="reorder-btn focus-visible-ring" aria-label="Move record down" title="Move Down"><i class="fa-solid fa-caret-down" aria-hidden="true"></i></button></div>`;
        }

        return `<div class="background-card focus-visible-ring ${cardClass}" tabindex="0" role="button" aria-label="Inspect ${bg.name}" onclick="if(!window.isPurgeMode) window.sbOpen('${bg.id}')" onkeydown="if(event.key === 'Enter' && !window.isPurgeMode) window.sbOpen('${bg.id}')">
            <div class="card-art cursor-zoom-in" onclick="event.stopPropagation(); window.zoomMedia('${bg.artUrl}')" aria-label="Zoom image for ${bg.name}" title="Click to enlarge">
                ${mediaTag}
            </div>
            <div class="card-info-panel pr-10">
                <h3 class="font-heading font-black text-xl text-ink leading-tight mb-1 line-clamp-2">${bg.name}</h3>
                <p class="font-serif italic text-xs text-blood mb-3 line-clamp-1">${bg.tagline}</p>
                <p class="font-serif text-xs text-ink line-clamp-3 mb-3 leading-snug">${bg.desc || ''}</p>
                
                <div class="space-y-1.5 mb-4 border-t border-gold/30 pt-3">
                    <div class="text-xs leading-tight"><b class="font-heading text-blood tracking-wide uppercase mr-1">Skill Prof:</b><span class="text-ink line-clamp-1 inline">${bg.skillProf || 'None'}</span></div>
                    <div class="text-xs leading-tight"><b class="font-heading text-blood tracking-wide uppercase mr-1">Feature:</b><span class="text-ink line-clamp-1 inline">${(bg.featureName || '').replace('Feature: ', '') || 'None'}</span></div>
                </div>
                
                ${actionBtn}
            </div>
            ${reorderBtn}
        </div>`;
    }).join('');
};

window.renderDetails = () => {
    const bg = backgrounds.find(x => x.id === activeBgId);
    if(!bg) return;
    const isDM = activeRole === 'dm';

    const introPane = document.getElementById('content-intro');
    if (introPane) {
        let dmImageControls = '';
        if (isDM) {
            dmImageControls = `<div class="bg-[rgba(139,90,43,0.1)] p-4 rounded mb-8 grid grid-cols-1 md:grid-cols-2 gap-4 border border-gold/50">
                <div>
                    <label class="text-xs font-black text-blood uppercase tracking-widest font-heading" for="grid-profile-url">Grid Profile URL</label>
                    <input id="grid-profile-url" type="text" class="w-full p-2 text-sm bg-white/50 border border-gold mt-1 rounded focus:outline-none focus:border-blood text-ink focus-visible-ring" value="${bg.artUrl || ''}" placeholder="https://..." data-field="artUrl">
                </div>
                <div>
                    <label class="text-xs font-black text-blood uppercase tracking-widest font-heading" for="detail-view-url">Detail View URL</label>
                    <input id="detail-view-url" type="text" class="w-full p-2 text-sm bg-white/50 border border-gold mt-1 rounded focus:outline-none focus:border-blood text-ink focus-visible-ring" value="${bg.detailArtUrl || ''}" placeholder="https://..." data-field="detailArtUrl">
                </div>
            </div>`;
        }

        let order = [];
        try { order = JSON.parse(bg.profOrder); } catch(e){}
        const defaults = ['skillProf', 'toolProf', 'languages', 'equipment', 'abilityScores'];
        if (!order || !Array.isArray(order) || order.length === 0) order = [...defaults];
        defaults.forEach(d => { if(!order.includes(d)) order.push(d); }); 
        
        const profLabels = { skillProf: 'Skill Proficiencies', toolProf: 'Tool Proficiencies', languages: 'Languages', equipment: 'Equipment', abilityScores: 'Ability Scores' };
        
        const profCardsHtml = order.map((key, idx) => {
            let profMoveBtns = '';
            if (isDM) {
                const prevBtn = idx === 0 
                    ? `<button disabled class="bg-ink border border-gold text-gold w-8 h-8 flex items-center justify-center rounded opacity-30 cursor-not-allowed" aria-label="Move ${key} up" title="Move Left/Up"><i class="fa-solid fa-caret-left" aria-hidden="true"></i></button>`
                    : `<button onclick="window.moveProf(event, ${idx}, -1)" class="bg-ink border border-gold text-gold w-8 h-8 flex items-center justify-center rounded hover:bg-gold hover:text-white transition-colors focus-visible-ring" aria-label="Move ${key} up" title="Move Left/Up"><i class="fa-solid fa-caret-left" aria-hidden="true"></i></button>`;

                const nextBtn = idx === order.length - 1 
                    ? `<button disabled class="bg-ink border border-gold text-gold w-8 h-8 flex items-center justify-center rounded opacity-30 cursor-not-allowed" aria-label="Move ${key} down" title="Move Right/Down"><i class="fa-solid fa-caret-right" aria-hidden="true"></i></button>`
                    : `<button onclick="window.moveProf(event, ${idx}, 1)" class="bg-ink border border-gold text-gold w-8 h-8 flex items-center justify-center rounded hover:bg-gold hover:text-white transition-colors focus-visible-ring" aria-label="Move ${key} down" title="Move Right/Down"><i class="fa-solid fa-caret-right" aria-hidden="true"></i></button>`;

                profMoveBtns = `<div class="absolute top-3 right-3 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">${prevBtn}${nextBtn}</div>`;
            }

            return `<div class="leather-tile relative group">
                <span class="leather-tile-label">${profLabels[key] || key}</span>
                <div class="leather-tile-value dm-editable break-words" contenteditable="${isDM}" aria-label="${profLabels[key] || key}" data-field="${key}">${bg[key] || '...'}</div>
                ${profMoveBtns}
            </div>`;
        }).join('');

        const firstChar = (bg.intro && bg.intro.length > 0) ? bg.intro.charAt(0) : '';
        const restIntro = (bg.intro && bg.intro.length > 0) ? bg.intro.slice(1) : '';
        const introText = (bg.intro && bg.intro.length > 0) ? `<span class="float-left text-5xl font-heading text-blood leading-none pr-3 pt-2">${firstChar}</span>${restIntro}` : 'Click to add intro...';

        const mediaDisplay = (bg.detailArtUrl || bg.artUrl) ? ((bg.detailArtUrl || bg.artUrl).includes('.mp4') ? `<video src="${bg.detailArtUrl || bg.artUrl}" autoplay loop muted class="w-full h-auto max-h-[400px] object-cover"></video>` : `<img src="${bg.detailArtUrl || bg.artUrl}" alt="Detailed visual for ${bg.name}" class="w-full h-auto max-h-[400px] object-cover">`) : '<div class="h-[250px] md:h-[350px] flex items-center justify-center italic text-ink opacity-50 text-base font-serif">Awaiting Detail Scan</div>';

        introPane.innerHTML = `<h2 class="font-heading text-4xl md:text-5xl font-black text-ink leading-none mb-2 md:mb-4 dm-editable break-words" contenteditable="${isDM}" aria-label="Origin Name" data-field="name">${bg.name}</h2>
            <p class="border-b border-gold/50 pb-3 mb-6 uppercase text-xs font-black text-blood tracking-widest flex items-center gap-2">
                <span>Verified Signature • ID #</span>
                <span class="dm-editable min-w-[40px] inline-block" contenteditable="${isDM}" aria-label="Custodian ID" data-field="custodianId">${bg.custodianId || '001'}</span>
            </p>
            <div class="leather-tile"><span class="leather-tile-label">Origin Summary</span><div class="leather-tile-value dm-editable break-words" contenteditable="${isDM}" aria-label="Origin Tagline" data-field="tagline">${bg.tagline}</div></div>
            
            <div class="relative group cursor-zoom-in shadow-lg border-2 border-gold rounded overflow-hidden bg-[rgba(139,90,43,0.1)] mb-8 focus-visible-ring" tabindex="0" role="button" aria-label="Enlarge Media" onclick="window.zoomMedia('${bg.detailArtUrl || bg.artUrl}')" onkeydown="if(event.key==='Enter') window.zoomMedia('${bg.detailArtUrl || bg.artUrl}')">
                <div class="absolute inset-0 bg-black/0 md:group-hover:bg-black/10 transition-colors z-10 pointer-events-none flex items-center justify-center">
                    <span class="text-white opacity-0 md:group-hover:opacity-100 bg-black/60 px-4 py-2 rounded text-sm font-bold uppercase tracking-widest transition-opacity hidden md:block">Enlarge Visual</span>
                </div>
                ${mediaDisplay}
            </div>
            
            ${dmImageControls}
            
            <div class="bg-[rgba(255,255,255,0.4)] border border-gold p-6 rounded shadow-inner mb-8 dm-editable font-serif text-ink leading-relaxed break-words text-sm md:text-base" contenteditable="${isDM}" aria-label="Origin Introduction" data-field="intro">
                ${introText}
            </div>

            <h2 class="font-heading text-2xl font-black text-blood mb-6 border-b-2 border-gold inline-block pb-1 pr-10">Proficiencies</h2>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
                ${profCardsHtml}
            </div>`;
    }

    // LEAF 1 - Traits & Tables
    const tbs = JSON.parse(bg.tables || '[]');
    const featuresPane = document.getElementById('content-features');
    if (featuresPane) {
        const tablesHtml = tbs.map((t, idx) => window.renderTableHtml(t, idx, isDM)).join('');
        featuresPane.innerHTML = `<h2 class="font-heading text-3xl font-black text-blood mb-6 border-b-2 border-gold inline-block pb-1 pr-10">Background Feature</h2>
            <div class="border-l-4 border-gold pl-6 py-2 relative bg-gradient-to-r from-[rgba(197,160,89,0.1)] to-transparent mb-12">
                <h3 class="font-heading font-black text-sm md:text-base text-parchment bg-ink inline-block px-4 py-2 uppercase tracking-widest mb-4 dm-editable shadow break-words" contenteditable="${isDM}" aria-label="Feature Name" data-field="featureName">${bg.featureName || 'Feature: Name'}</h3>
                <div class="dm-editable font-serif leading-relaxed text-sm md:text-base text-ink min-h-[40px] break-words" contenteditable="${isDM}" aria-label="Feature Description" data-field="featureDesc">${bg.featureDesc || ''}</div>
            </div>

            <h2 class="font-heading text-2xl font-black text-blood mb-6 border-b-2 border-gold inline-block pb-1 pr-10">Suggested Characteristics</h2>
            <div class="space-y-8 w-full">
                ${tablesHtml}
            </div>`;
    }
};

window.addTable = () => {
    const bg = backgrounds.find(x => x.id === activeBgId);
    if (!bg) return;
    const tbs = JSON.parse(bg.tables || '[]');
    tbs.push({ title: "CUSTOM TABLE", headers: ["d8", "Detail"], rows: [["1", ""]] });
    performUpdate(activeBgId, { tables: JSON.stringify(tbs) });
    setTimeout(renderDetails, 100);
};

window.addTableRow = (tIdx) => {
    const bg = backgrounds.find(x => x.id === activeBgId);
    if (!bg) return;
    const tbs = JSON.parse(bg.tables || '[]');
    if (tbs[tIdx]) {
        tbs[tIdx].rows.push(new Array(tbs[tIdx].headers.length).fill(""));
        performUpdate(activeBgId, { tables: JSON.stringify(tbs) });
        setTimeout(renderDetails, 100);
    }
};

window.remTableRow = (tIdx) => {
    const bg = backgrounds.find(x => x.id === activeBgId);
    if (!bg) return;
    const tbs = JSON.parse(bg.tables || '[]');
    if(tbs[tIdx] && tbs[tIdx].rows.length > 1) {
        tbs[tIdx].rows.pop();
        performUpdate(activeBgId, { tables: JSON.stringify(tbs) });
        setTimeout(renderDetails, 100);
    }
};

window.addTableCol = (tIdx) => {
    const bg = backgrounds.find(x => x.id === activeBgId);
    if (!bg) return;
    const tbs = JSON.parse(bg.tables || '[]');
    if (tbs[tIdx]) {
        tbs[tIdx].headers.push("NEW");
        tbs[tIdx].rows = tbs[tIdx].rows.map(r => [...r, ""]);
        performUpdate(activeBgId, { tables: JSON.stringify(tbs) });
        setTimeout(renderDetails, 100);
    }
};

window.remTableCol = (tIdx) => {
    const bg = backgrounds.find(x => x.id === activeBgId);
    if (!bg) return;
    const tbs = JSON.parse(bg.tables || '[]');
    if(tbs[tIdx] && tbs[tIdx].headers.length > 1) {
        tbs[tIdx].headers.pop();
        tbs[tIdx].rows = tbs[tIdx].rows.map(r => r.slice(0, -1));
        performUpdate(activeBgId, { tables: JSON.stringify(tbs) });
        setTimeout(renderDetails, 100);
    }
};

window.delTable = (tIdx) => {
    if(confirm("Expunge this data ledger completely?")) {
        const bg = backgrounds.find(x => x.id === activeBgId);
        if (!bg) return;
        const tbs = JSON.parse(bg.tables || '[]');
        tbs.splice(tIdx, 1);
        performUpdate(activeBgId, { tables: JSON.stringify(tbs) });
        setTimeout(renderDetails, 100);
    }
};

window.moveProf = (e, idx, dir) => {
    e.preventDefault(); e.stopPropagation();
    if (!activeBgId || !currentUser) return;
    const bg = backgrounds.find(x => x.id === activeBgId);
    if (!bg) return;
    
    let order = [];
    try { order = JSON.parse(bg.profOrder); } catch(err){}
    const defaults = ['skillProf', 'toolProf', 'languages', 'equipment', 'abilityScores'];
    if (!order || !Array.isArray(order) || order.length === 0) order = [...defaults];
    defaults.forEach(d => { if(!order.includes(d)) order.push(d); });

    const newIdx = parseInt(idx) + dir;
    if(newIdx < 0 || newIdx >= order.length) return;

    [order[idx], order[newIdx]] = [order[newIdx], order[idx]]; 
    
    performUpdate(activeBgId, { profOrder: JSON.stringify(order) });
    bg.profOrder = JSON.stringify(order);
    setTimeout(renderDetails, 50);
};

window.moveRecord = async (id, direction) => {
    if (!currentUser) return;
    const index = backgrounds.findIndex(r => r.id === id);
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= backgrounds.length) return;
    
    const cur = backgrounds[index]; 
    const tar = backgrounds[targetIndex];
    const curO = cur.order ?? (cur.createdAt || Date.now());
    const tarO = tar.order ?? (tar.createdAt || Date.now());
    
    try {
        [backgrounds[index], backgrounds[targetIndex]] = [backgrounds[targetIndex], backgrounds[index]];
        renderGrid();
        
        await Promise.all([
            updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, cur.id), { order: tarO }),
            updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, tar.id), { order: curO })
        ]);
    } catch (err) { window.showToast("Uplink Failed"); }
};

window.addBackground = async () => {
    if (!currentUser) return;
    const maxOrder = backgrounds.length > 0 ? Math.max(...backgrounds.map(l => l.order || l.createdAt || 0)) : Date.now();
    window.showToast("Inking new background...");
    
    const randomId = Math.floor(100 + Math.random() * 900).toString();
    
    const defaultTables = [
        { title: "PERSONALITY TRAITS", headers: ["d8", "Trait"], rows: [["1", "I am..."], ["2", "..."]] },
        { title: "IDEALS", headers: ["d6", "Ideal"], rows: [["1", "Respect. ..."], ["2", "..."]] },
        { title: "BONDS", headers: ["d6", "Bond"], rows: [["1", "I owe..."], ["2", "..."]] },
        { title: "FLAWS", headers: ["d6", "Flaw"], rows: [["1", "I secretly..."], ["2", "..."]] }
    ];

    await addDoc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), { 
        name: "NEW BACKGROUND", custodianId: randomId, artUrl: "", detailArtUrl: "", tagline: "Background Summary", desc: "Short overview...", intro: "Historical context...",
        skillProf: "Athletics, Survival", toolProf: "None", languages: "One of your choice", equipment: "Traveler's clothes, pouch with 15 gp", abilityScores: "Choose one...",
        profOrder: JSON.stringify(['skillProf', 'toolProf', 'languages', 'equipment', 'abilityScores']),
        featureName: "Feature: Example", featureDesc: "Description of background specific roleplay feature...",
        tables: JSON.stringify(defaultTables),
        createdAt: Date.now(), order: maxOrder + 1000 
    });
};

window.triggerDel = (id = null) => { targetDelId = id || activeBgId; document.getElementById('del-modal')?.classList.remove('hidden'); };

const confirmDelBtn = document.getElementById('confirm-del-btn');
if (confirmDelBtn) {
    confirmDelBtn.onclick = async () => {
        if (!targetDelId || !currentUser) return;
        document.getElementById('del-modal')?.classList.add('hidden'); 
        window.showToast("Purging...");
        try {
            await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, targetDelId));
            if (currentView === 'details') window.setView('grid');
        } catch(e) { window.showToast("Purge failed."); }
    };
}

window.zoomMedia = (url) => { 
    if (!url || url.trim() === 'undefined' || url.trim() === 'null') return; 
    const lb = document.getElementById('lightbox');
    const content = document.getElementById('lightbox-content');
    
    if (content) {
        if (url.includes('.mp4') || url.includes('.webm')) {
            content.innerHTML = `<video src="${url}" autoplay controls loop class="max-w-full max-h-full object-contain rounded border-2 border-gold shadow-2xl"></video>`;
        } else {
            content.innerHTML = `<img src="${url}" alt="Enlarged media" class="max-w-full max-h-full object-contain rounded border-2 border-gold shadow-2xl">`;
        }
    }
    
    if (lb) {
        lb.classList.remove('hidden');
        lb.classList.add('flex');
        requestAnimationFrame(() => lb.classList.remove('opacity-0'));
    }
};

window.closeLightbox = () => {
    const lb = document.getElementById('lightbox');
    if (lb) {
        lb.classList.add('opacity-0');
        setTimeout(() => {
            lb.classList.add('hidden');
            lb.classList.remove('flex');
            const content = document.getElementById('lightbox-content');
            if (content) content.innerHTML = '';
        }, 300); 
    }
};

// --- AUTHENTICATION SYNC ---
onAuthStateChanged(auth, async (u) => {
    if (!u) {
        try { window.location.href = "index.html"; } catch(e) {
            const initLoad = document.getElementById('initial-loading');
            if (initLoad) initLoad.innerHTML = `<h2 class="font-heading text-2xl text-blood">Authentication Required</h2>`;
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
                document.title = `${campDoc.data().name} - Backgrounds`;
            }
        }

        const userDisplay = document.getElementById('user-display-name');
        if (userDisplay) userDisplay.innerText = currentUser.username;
        
        window.updateRoleUI();
        renderSidebar();

        document.getElementById('initial-loading')?.classList.add('hidden');
        document.getElementById('dashboard-screen')?.classList.remove('hidden');
        
        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), (snap) => {
            backgrounds = snap.docs.map(d => ({id: d.id, ...d.data()})).sort((a,b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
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
            initLoad.innerHTML = `<h2 class="font-heading text-2xl text-blood">Connection Failed</h2><p class="text-sm text-gray-400 mt-2">${error.message}</p>`;
        }
    }
});