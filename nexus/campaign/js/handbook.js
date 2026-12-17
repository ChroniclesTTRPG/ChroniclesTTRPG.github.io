import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { 
    initializeFirestore, 
    collection, 
    doc, 
    updateDoc, 
    setDoc, 
    onSnapshot, 
    addDoc, 
    deleteDoc, 
    writeBatch, 
    getDoc 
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

// Force long-polling to prevent Firestore Listen / CORS errors
const db = initializeFirestore(app, {
    experimentalForceLongPolling: true
});

// --- CAMPAIGN & PAGE SCOPING ---
const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) { appId = "demo_campaign"; } 
    else { try { window.location.href='../nexus.html'; } catch(e) {} }
}

let pageId = window.location.pathname.split('/').pop().replace('.html', '');
if (!pageId || pageId === "" || pageId === "index") pageId = "handbook";
const DB_COLLECTION = `manualSections_${pageId}`;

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

function renderSidebar() {
    const nav = document.getElementById('library-nav');
    if (!nav) return;
    const currentPageTitle = libraryPages.find(p => p.id === pageId)?.title || "Handbook";
    const titleEl = document.getElementById('page-title-display');
    if (titleEl) titleEl.textContent = currentPageTitle;

    nav.innerHTML = libraryPages.map(page => {
        const isActive = page.id === pageId;
        const targetUrl = `${page.id}.html?id=${appId}`;
        return `<a href="${targetUrl}" class="sidebar-link ${isActive ? 'active-page' : ''}">${page.title}</a>`;
    }).join('');
}

// --- HANDBOOK STATE & LOGIC ---
let currentUser = null;
let activeRole = 'player';

window.aeonState = {
    sections: [], activeEditId: null, lastActiveId: null, lockedSelection: null,
    saveTimer: null, draggedId: null, dropSide: null, isInteracting: false, activeSlides: {}
};

window.updateRoleUI = () => {
    const isDM = activeRole === 'dm';
    document.body.classList.toggle('dm-mode-active', isDM);
    const controls = document.getElementById('dm-global-controls');
    if (controls) controls.classList.toggle('dm-active', isDM);
    const gear = document.getElementById('settings-gear');
    if (gear) {
        if (isDM) gear.classList.remove('hidden');
        else gear.classList.add('hidden');
    }
    window.renderManual();
};

// --- TERMINOLOGY METHODS ---
window.saveTerminology = async () => {
    if (activeRole !== 'dm') return;
    const terms = {};
    defaultLibraryPages.forEach(page => {
        const input = document.getElementById(`term-input-${page.id}`);
        const inputVal = input ? input.value.trim() : '';
        terms[page.id] = inputVal || page.defaultTitle;
    });

    try {
        await updateDoc(doc(db, 'campaigns', appId), { terminology: terms });
        window.showToast("Terminology Synced");
        const modal = document.getElementById('terminology-modal');
        if (modal) modal.classList.add('hidden');
    } catch(e) {
        console.error(e);
        window.showToast("Sync Failed");
    }
};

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
        
        const inputEl = document.getElementById(`term-input-${page.id}`);
        if (inputEl) {
            const defTitle = defaultLibraryPages.find(p => p.id === page.id).defaultTitle;
            inputEl.value = terms[page.id] !== defTitle ? terms[page.id] : '';
        }
    });

    renderSidebar();
};

window.handlePaste = (e) => {
    e.preventDefault();
    const text = (e.originalEvent || e).clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
};

window.parseContent = (text, isDM, id) => {
    if (!text) return '';
    if (isDM && window.aeonState.activeEditId === id) return text;
    let p = text;
    p = p.replace(/\[\[([^\vert{}\]]+)\Vert{}([^\]]+)\]\]/g, '<span class="definition-word text-blood border-b-2 border-dotted border-gold cursor-help" title="$2">$1</span>');
    p = p.replace(/\(\(([^\vert{})]+)\Vert{}([^)]+)\)\)/g, '<a href="$2" target="_blank" class="arch-link text-blood font-bold underline decoration-double decoration-gold">$1</a>');
    p = p.replace(/\{\{([^}|]+)(?:\|([^}]+))?\}\}/g, (m, url, desc) => {
        const trimmedUrl = url.trim();
        return `<div class="flex flex-col items-center justify-center w-full my-6"><div class="relative inline-block max-w-full">${isDM ? `<div class="absolute -top-3 -right-3 bg-blood text-white w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs cursor-pointer border-2 border-white shadow-lg z-50" onmousedown="event.preventDefault(); window.removeInlineImage('${id}', '${trimmedUrl}')">✕</div>` : ''}<img src="${trimmedUrl}" class="inline-block max-w-full rounded shadow-lg border border-gold cursor-zoom-in" onclick="window.openZoom('${trimmedUrl}')"></div>${desc ? `<div class="text-xs italic opacity-80 mt-2 text-center font-serif text-ink">${desc}</div>` : ''}</div>`;
    });
    return p;
};

window.saveActiveContent = () => {
    if (window.aeonState.activeEditId) {
        const el = document.querySelector(`[data-id="${window.aeonState.activeEditId}"]`);
        if (el) window.dbUpdateSection(window.aeonState.activeEditId, 'content', el.innerHTML);
    }
};

window.dbUpdateSection = (id, field, val) => {
    if (activeRole !== 'dm') return;
    clearTimeout(window.aeonState.saveTimer);
    window.aeonState.saveTimer = setTimeout(async () => {
        const updateData = typeof field === 'object' ? field : { [field]: val };
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), updateData);
        window.showToast("Record Synced");
    }, 500);
};

window.addRow = async (id) => {
    if (activeRole !== 'dm') return;
    const s = window.aeonState.sections.find(x => x.id === id); if (!s) return;
    const rows = JSON.parse(s.tableRows || '[]');
    const hCount = (s.tableHeaders || ['H1', 'H2']).length;
    rows.push(new Array(hCount).fill("..."));
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), { tableRows: JSON.stringify(rows) });
};

window.remRow = async (id) => {
    if (activeRole !== 'dm') return;
    const s = window.aeonState.sections.find(x => x.id === id); if (!s) return;
    const rows = JSON.parse(s.tableRows || '[]'); if (rows.length <= 1) return;
    rows.pop();
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), { tableRows: JSON.stringify(rows) });
};

window.addCol = async (id) => {
    if (activeRole !== 'dm') return;
    const s = window.aeonState.sections.find(x => x.id === id); if (!s) return;
    const h = [...(s.tableHeaders || ['H1', 'H2'])]; h.push("NEW COL");
    const r = JSON.parse(s.tableRows || '[]');
    const updatedRows = r.map(row => [...row, "..."]);
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), { tableHeaders: h, tableRows: JSON.stringify(updatedRows) });
};

window.remCol = async (id) => {
    if (activeRole !== 'dm') return;
    const s = window.aeonState.sections.find(x => x.id === id); if (!s) return;
    const h = [...(s.tableHeaders || ['H1', 'H2'])]; if (h.length <= 1) return;
    h.pop();
    const r = JSON.parse(s.tableRows || '[]');
    const updatedRows = r.map(row => { const nr = [...row]; nr.pop(); return nr; });
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), { tableHeaders: h, tableRows: JSON.stringify(updatedRows) });
};

window.updateTableCell = (id, type, r, val, c = 0) => {
    if (activeRole !== 'dm') return;
    const s = window.aeonState.sections.find(x => x.id === id); if (!s) return;
    if (type === 'h') {
        const h = [...s.tableHeaders]; h[r] = val;
        window.dbUpdateSection(id, 'tableHeaders', h);
    } else {
        const rows = JSON.parse(s.tableRows); rows[r][c] = val;
        window.dbUpdateSection(id, 'tableRows', JSON.stringify(rows));
    }
};

window.addManualSection = async (type, afterIdOverride = null) => {
    if (activeRole !== 'dm') return;
    const afterId = afterIdOverride || window.aeonState.lastActiveId;
    const sections = [...window.aeonState.sections];
    const batch = writeBatch(db);
    const primaryRef = doc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION));
    const textRef = doc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION));
    
    let newOrder = sections.length ? Math.max(...sections.map(s => s.order || 0)) + 1 : 0;
    
    if (afterId) {
        const idx = sections.findIndex(s => s.id === afterId);
        if (idx !== -1) {
            newOrder = (sections[idx].order || 0) + 1;
            const shift = (type === 'heading' || type === 'subheading') ? 2 : 1;
            for (let i = idx + 1; i < sections.length; i++) { 
                batch.update(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, sections[i].id), { order: (sections[i].order || 0) + shift }); 
            }
        }
    }
    
    batch.set(primaryRef, { type, order: newOrder, width: 100, align: 'left', title: type.toUpperCase(), content: "Initialization...", tableHeaders: type === 'table' ? ['Key', 'Value'] : null, tableRows: type === 'table' ? JSON.stringify([['...', '...']]) : null, mediaUrl: "", mediaDescription: "" });
    
    if (type === 'heading' || type === 'subheading') {
        batch.set(textRef, { type: 'text', order: newOrder + 1, width: 100, align: 'left', title: 'TEXT', content: "New segment initialized...", tableHeaders: null, tableRows: null, mediaUrl: "", mediaDescription: "" });
    }
    
    await batch.commit();
    window.showToast("Section Added");
};

window.forceSync = async () => {
    if (activeRole !== 'dm') return;
    clearTimeout(window.aeonState.saveTimer);
    window.aeonState.isInteracting = false; 
    const activeEl = document.querySelector(`[data-id="${window.aeonState.activeEditId}"]`);
    if (activeEl) {
        const val = activeEl.innerText;
        const id = window.aeonState.activeEditId;
        const section = window.aeonState.sections.find(x => x.id === id);
        if (section?.type === 'heading' || section?.type === 'subheading') {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), { content: activeEl.innerHTML, title: val });
        } else if (section) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id), { content: activeEl.innerHTML });
        }
    }
    window.aeonState.activeEditId = null; window.renderManual(); window.showToast("SYNC COMPLETE");
};

window.renderManual = () => {
    const isDM = activeRole === 'dm';
    const container = document.getElementById('manual-sections-container');
    if (!container) return;

    container.innerHTML = window.aeonState.sections.map(s => {
        const width = s.width || 100;
        let body = '';
        
        if (s.type === 'table') {
            const rows = JSON.parse(s.tableRows || '[["...","..."]]');
            body = `<div class="table-wrap">${isDM ? `<div class="bg-[rgba(255,255,255,0.6)] border-b border-gold flex gap-2 p-2 justify-center"><button onmousedown="event.preventDefault(); window.addRow('${s.id}')" class="table-tool-btn">+Row</button><button onmousedown="event.preventDefault(); window.remRow('${s.id}')" class="table-tool-btn">-Row</button><button onmousedown="event.preventDefault(); window.addCol('${s.id}')" class="table-tool-btn">+Col</button><button onmousedown="event.preventDefault(); window.remCol('${s.id}')" class="table-tool-btn">-Col</button></div>` : ''}<table class="manual-table"><thead><tr>${(s.tableHeaders || ['H1', 'H2']).map((h, i) => `<th contenteditable="${isDM}" oninput="window.updateTableCell('${s.id}','h',${i},this.innerText)" onpaste="window.handlePaste(event)">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r, ri) => `<tr>${r.map((c, ci) => `<td contenteditable="${isDM}" oninput="window.updateTableCell('${s.id}','r',${ri},this.innerText,${ci})" onpaste="window.handlePaste(event)">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
        } 
        else if (s.type === 'media') {
            const urls = (s.mediaUrl || "").split(',').filter(x => x.trim());
            const descs = (s.mediaDescription || "").split(',');
            const activeIdx = window.aeonState.activeSlides[s.id] || 0;
            body = `<div class="adaptive-carousel" onmousedown="window.aeonState.lastActiveId='${s.id}'"><div class="carousel-viewport">${urls.length > 1 ? `<div class="carousel-nav" style="left: 15px;" onmousedown="event.preventDefault(); window.changeSlide('${s.id}', -1)"><i class="fa-solid fa-chevron-left"></i></div><div class="carousel-nav" style="right: 15px;" onmousedown="event.preventDefault(); window.changeSlide('${s.id}', 1)"><i class="fa-solid fa-chevron-right"></i></div>` : ''}${urls.map((url, idx) => `<div class="carousel-slide ${idx === activeIdx ? 'active' : ''}">${isDM ? `<div class="absolute top-4 right-4 bg-blood text-white w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs cursor-pointer z-30 shadow" onmousedown="event.preventDefault(); window.removeSlide('${s.id}', ${idx})">✕</div>` : ''}<img src="${url.trim()}" class="carousel-img" onclick="window.openZoom('${url.trim()}')"><div class="mt-4 font-serif italic text-sm text-ink max-w-[80%]">${(descs[idx] || "").trim()}</div></div>`).join('')}</div>${urls.length > 1 ? `<div class="absolute bottom-4 right-4 text-[10px] font-bold text-ink opacity-50 pointer-events-none">${activeIdx + 1} /${urls.length}</div>` : ''}</div>${isDM ? `<div class="flex flex-col gap-2 mt-4 bg-[rgba(255,255,255,0.4)] p-4 rounded border border-gold"><input class="w-full text-xs p-2 bg-transparent border-b border-gray-400 outline-none text-ink placeholder-gray-500" placeholder="Slide URLs (comma separated)" value="${s.mediaUrl}" oninput="window.dbUpdateSection('${s.id}', 'mediaUrl', this.value)"><input class="w-full text-xs p-2 bg-transparent border-b border-gray-400 outline-none text-ink placeholder-gray-500" placeholder="Slide Captions (comma separated)" value="${s.mediaDescription}" oninput="window.dbUpdateSection('${s.id}', 'mediaDescription', this.value)"></div>` : ''}`;
        } 
        else if (s.type === 'heading' || s.type === 'subheading') { 
            const tag = s.type === 'heading' ? 'h2' : 'h3';
            const cls = s.type === 'heading' ? 'manual-h2' : 'manual-h3';
            body = `<${tag} class="${cls} dm-editable" data-id="${s.id}" contenteditable="${isDM}" onfocus="window.aeonState.activeEditId='${s.id}'; window.aeonState.lastActiveId='${s.id}'" onblur="window.aeonState.activeEditId=null" onpaste="window.handlePaste(event)" oninput="const val=this.innerText; if('${s.type}'==='heading'){ window.aeonState.sections.find(x=>x.id==='${s.id}').title=val; window.dbUpdateSection('${s.id}', {content: this.innerHTML, title: val}); } else { window.dbUpdateSection('${s.id}', 'content', this.innerHTML); }">${window.parseContent(s.content, isDM, s.id)}</${tag}>`; 
        } 
        else {
            const boxClass = s.type === 'note' ? 'manual-note-box' : s.type === 'info' ? 'manual-info-box' : '';
            body = `<div class="${boxClass}"><div class="dm-editable leading-relaxed text-[15px] font-serif text-ink" data-id="${s.id}" contenteditable="${isDM}" onfocus="window.aeonState.activeEditId='${s.id}'; window.aeonState.lastActiveId='${s.id}'" onblur="window.aeonState.activeEditId=null" onpaste="window.handlePaste(event)" oninput="window.dbUpdateSection('${s.id}','content',this.innerHTML)">${window.parseContent(s.content, isDM, s.id)}</div></div>`;
        }
        
        return `<section id="section-${s.id}" class="manual-section-unit relative transition-all duration-300 py-2" 
            style="width: calc(${width}% - 1rem); text-align: ${s.align || 'left'}" 
            draggable="false" 
            ondragstart="window.initDrag(event, '${s.id}')" 
            ondragover="window.dragOver(event)" 
            ondragleave="this.classList.remove('drop-zone-top','drop-zone-bottom','drop-zone-left','drop-zone-right')" 
            ondragend="this.setAttribute('draggable', 'false'); this.classList.remove('unit-dragging')" 
            ondrop="window.handleDrop(event, '${s.id}')">
            ${isDM ? `<div class="tuner-panel" onmousedown="window.aeonState.isInteracting=true" onmouseup="window.aeonState.isInteracting=false">
                <div class="cursor-grab p-1 text-gold hover:text-blood" onmousedown="this.closest('section').setAttribute('draggable', 'true')"><i class="fa-solid fa-grip-vertical"></i></div>
                
                <div class="insert-menu-btn" onmousedown="window.aeonState.lastActiveId='${s.id}'"><i class="fa-solid fa-plus"></i><div class="insert-dropdown">
                    <div class="insert-option" onmousedown="event.preventDefault(); window.addManualSection('heading', '${s.id}')">Heading</div>
                    <div class="insert-option" onmousedown="event.preventDefault(); window.addManualSection('subheading', '${s.id}')">Subheading</div>
                    <div class="insert-option" onmousedown="event.preventDefault(); window.addManualSection('text', '${s.id}')">Text</div>
                    <div class="insert-option" onmousedown="event.preventDefault(); window.addManualSection('table', '${s.id}')">Table</div>
                    <div class="insert-option" onmousedown="event.preventDefault(); window.addManualSection('note', '${s.id}')">Note</div>
                    <div class="insert-option" onmousedown="event.preventDefault(); window.addManualSection('info', '${s.id}')">Info</div>
                    <div class="insert-option" onmousedown="event.preventDefault(); window.addManualSection('media', '${s.id}')">Carousel</div>
                </div></div>

                <div class="flex items-center gap-1 bg-black/40 p-1 rounded border border-gold ml-1">
                    <span class="text-[8px] font-black uppercase text-gold">W</span>
                    <input type="range" min="10" max="100" value="${width}" class="w-16 h-1 bg-gray-600 rounded-lg appearance-none cursor-pointer" onmousedown="event.stopPropagation()" oninput="window.dbUpdateSection('${s.id}', 'width', parseInt(this.value))">
                </div>
                <div class="flex gap-1 border-r border-gray-600 pr-1 ml-1">
                    <button class="format-btn" onmousedown="event.preventDefault(); window.execFormat('bold')"><i class="fa-solid fa-bold"></i></button>
                    <button class="format-btn" onmousedown="event.preventDefault(); window.execFormat('italic')"><i class="fa-solid fa-italic"></i></button>
                    <button class="format-btn" onmousedown="event.preventDefault(); window.execFormat('underline')"><i class="fa-solid fa-underline"></i></button>
                </div>
                <div class="flex gap-1 border-r border-gray-600 pr-1">
                    <button class="format-btn" onmousedown="event.preventDefault(); window.dbUpdateSection('${s.id}', 'align', 'left')"><i class="fa-solid fa-align-left"></i></button>
                    <button class="format-btn" onmousedown="event.preventDefault(); window.dbUpdateSection('${s.id}', 'align', 'center')"><i class="fa-solid fa-align-center"></i></button>
                    <button class="format-btn" onmousedown="event.preventDefault(); window.dbUpdateSection('${s.id}', 'align', 'right')"><i class="fa-solid fa-align-right"></i></button>
                </div>
                <div class="flex gap-1 border-l border-gray-600 pl-1">
                    <button class="px-2 h-7 text-[9px] font-black bg-blue-900 text-blue-200 rounded border border-blue-700" onmousedown="event.preventDefault(); window.insertTemplate('img')">IMG</button>
                    <button class="px-2 h-7 text-[9px] font-black bg-amber-900 text-amber-200 rounded border border-amber-700" onmousedown="event.preventDefault(); window.insertTemplate('def')">DEF</button>
                    <button class="px-2 h-7 text-[9px] font-black bg-emerald-900 text-emerald-200 rounded border border-emerald-700" onmousedown="event.preventDefault(); window.insertTemplate('link')">LINK</button>
                </div>
                <div class="h-6 w-px bg-gold ml-auto"></div>
                <button class="w-7 h-7 flex items-center justify-center text-blood hover:text-red-400 transition-colors" onmousedown="event.preventDefault(); event.stopPropagation(); window.deleteSection('${s.id}')"><i class="fa-solid fa-trash-can"></i></button>
            </div>` : ''}${body}</section>`;
    }).join('');
};

window.deleteSection = (id) => {
    if (activeRole !== 'dm') return;
    const section = window.aeonState.sections.find(s => s.id === id); if (!section) return;
    const modal = document.getElementById('purge-modal'); 
    const confirmBtn = document.getElementById('purge-confirm'); 
    const promptText = document.getElementById('purge-text');
    if (modal) modal.classList.remove('hidden');
    
    if (section.type === 'heading') {
        const group = []; const idx = window.aeonState.sections.indexOf(section);
        for (let i = idx + 1; i < window.aeonState.sections.length; i++) { if (window.aeonState.sections[i].type === 'heading') break; group.push(window.aeonState.sections[i].id); }
        if (group.length > 0) {
            if (promptText) promptText.innerHTML = `Purge Header & Attachments?<br><span class="text-[10px] text-blood font-bold mt-2 block">This erases ${group.length} attached items below it.</span>`;
            if (confirmBtn) confirmBtn.onmousedown = async (e) => { e.preventDefault(); const b = writeBatch(db); [id, ...group].forEach(did => b.delete(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, did))); await b.commit(); if (modal) modal.classList.add('hidden'); };
        } else { 
            if (promptText) promptText.innerHTML = "Purge this heading?";
            if (confirmBtn) confirmBtn.onmousedown = async (e) => { e.preventDefault(); await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id)); if (modal) modal.classList.add('hidden'); }; 
        }
    } else { 
        if (promptText) promptText.innerHTML = "Purge this block?";
        if (confirmBtn) confirmBtn.onmousedown = async (e) => { e.preventDefault(); await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, id)); if (modal) modal.classList.add('hidden'); }; 
    }
};

// Standard helpers
window.applyStyle = (prop, val) => { if (!val) return; const sel = window.getSelection(); if (window.aeonState.lockedSelection) { sel.removeAllRanges(); sel.addRange(window.aeonState.lockedSelection); } if (!sel.rangeCount || sel.toString().length === 0) return; const range = sel.getRangeAt(0); const span = document.createElement('span'); span.className = 'aeon-style-span'; if (prop === 'fontSize') span.style.fontSize = val + 'px'; if (prop === 'fontFamily') span.style.fontFamily = val; try { span.appendChild(range.extractContents()); range.insertNode(span); const nr = document.createRange(); nr.selectNodeContents(span); sel.removeAllRanges(); sel.addRange(nr); if (window.aeonState.lockedSelection) window.aeonState.lockedSelection = nr.cloneRange(); } catch (e) {} window.saveActiveContent(); };
window.execFormat = (cmd, val = null) => { const sel = window.getSelection(); if (window.aeonState.lockedSelection) { sel.removeAllRanges(); sel.addRange(window.aeonState.lockedSelection); } document.execCommand(cmd, false, val); window.saveActiveContent(); };
window.insertTemplate = (type) => { window.execFormat('insertHTML', type === 'img' ? '{{URL | Caption}}' : type === 'def' ? '[[Word | definition]]' : '((Text | URL))'); };
window.changeSlide = (sid, d) => { const s = window.aeonState.sections.find(x => x.id === sid); const u = (s.mediaUrl || "").split(',').filter(x => x.trim()); window.aeonState.activeSlides[sid] = ((window.aeonState.activeSlides[sid] || 0) + d + u.length) % u.length; window.renderManual(); };
window.removeSlide = async (sid, i) => { if (activeRole !== 'dm') return; const s = window.aeonState.sections.find(x => x.id === sid); let u = (s.mediaUrl || "").split(',').filter(x => x.trim()); let ds = (s.mediaDescription || "").split(','); u.splice(i,1); ds.splice(i,1); await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, sid), { mediaUrl: u.join(','), mediaDescription: ds.join(',') }); };
window.removeInlineImage = (sid, url) => { const s = window.aeonState.sections.find(x => x.id === sid); const reg = new RegExp(`\\{\\{\\s*${url.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}\\s*(\\|[^}]*)?\\}\\}`, 'g'); window.dbUpdateSection(sid, 'content', s.content.replace(reg, '')); };
window.openZoom = (url) => { const modal = document.getElementById('lightbox-modal'); const content = document.getElementById('lightbox-content'); if (content) content.innerHTML = `<img src="${url}" class="max-w-[95vw] max-h-[90vh] object-contain shadow-2xl border-2 border-gold rounded">`; if (modal) modal.classList.remove('hidden'); };

// Drag/Drop implementation
window.initDrag = (e, id) => { if (activeRole === 'dm') { window.aeonState.draggedId = id; e.currentTarget.classList.add('unit-dragging'); } };
window.dragOver = (e) => {
    if (!window.aeonState.draggedId) return; e.preventDefault();
    const el = e.currentTarget; const rect = el.getBoundingClientRect();
    const relX = e.clientX - rect.left; const relY = e.clientY - rect.top;
    el.classList.remove('border-t-4', 'border-b-4', 'border-l-4', 'border-r-4', 'border-blood');
    
    const wT = rect.width * 0.20; const hT = rect.height * 0.20; 
    if (relX < wT) { window.aeonState.dropSide = 'left'; el.classList.add('border-l-4', 'border-blood'); }
    else if (relX > rect.width - wT) { window.aeonState.dropSide = 'right'; el.classList.add('border-r-4', 'border-blood'); }
    else if (relY < hT) { window.aeonState.dropSide = 'top'; el.classList.add('border-t-4', 'border-blood'); }
    else { window.aeonState.dropSide = 'bottom'; el.classList.add('border-b-4', 'border-blood'); }
};

window.handleDrop = async (e, tid) => {
    if (activeRole !== 'dm') return;
    e.preventDefault(); const did = window.aeonState.draggedId; const side = window.aeonState.dropSide; if (!did || did === tid) return;
    const sections = [...window.aeonState.sections]; const di = sections.findIndex(x => x.id === did);
    let toM = [sections[di]]; 
    if (sections[di].type === 'heading') { for (let i = di + 1; i < sections.length; i++) { if (sections[i].type === 'heading') break; toM.push(sections[i]); } }
    const rem = sections.filter(x => !toM.map(m => m.id).includes(x.id)); 
    let ti = rem.findIndex(x => x.id === tid); if (side === 'bottom' || side === 'right') ti++; 
    rem.splice(ti, 0, ...toM);
    const b = writeBatch(db); 
    if (side === 'left' || side === 'right') { 
        toM.forEach(m => b.update(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, m.id), { width: 48 })); 
        b.update(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, tid), { width: 48 }); 
    } else { 
        toM.forEach(m => b.update(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, m.id), { width: 100 })); 
    }
    rem.forEach((x, i) => b.update(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, x.id), { order: i })); 
    await b.commit(); window.aeonState.draggedId = null;
};

// --- AUTHENTICATION SYNC ---
const initHandbookApp = () => {
    onAuthStateChanged(auth, async (u) => {
        if (!u) {
            // Fallback for preview/demo mode if unauthenticated
            if (isPreviewEnv || appId === "demo_campaign") {
                currentUser = { uid: "guest_demo", username: "Guest Traveler", role: "player" };
                activeRole = "player";
                const userDisp = document.getElementById('user-display-name');
                if (userDisp) userDisp.innerText = currentUser.username;
                window.updateRoleUI();

                const initLoad = document.getElementById('initial-loading');
                if (initLoad) initLoad.classList.add('hidden');

                const dashScreen = document.getElementById('dashboard-screen');
                if (dashScreen) dashScreen.classList.remove('hidden');
                
                renderSidebar();
                return;
            }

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

            // Fetch campaign name & terminology using live listener
            if (appId !== "demo_campaign") {
                onSnapshot(doc(db, 'campaigns', appId), (campDoc) => {
                    if (campDoc.exists()) {
                        const data = campDoc.data();
                        const titleEl = document.getElementById('main-campaign-title');
                        if (titleEl) titleEl.innerText = data.name || "Chronicles";
                        document.title = `${data.name || "Chronicles"} - Handbook`;
                        if(data.terminology) window.applyTerminology(data.terminology);
                    }
                }, err => console.error("Campaign Sync Error:", err));
            }

            const userDisp = document.getElementById('user-display-name');
            if (userDisp) userDisp.innerText = currentUser.username;
            
            window.updateRoleUI();

            const initLoad = document.getElementById('initial-loading');
            if (initLoad) initLoad.classList.add('hidden');

            const dashScreen = document.getElementById('dashboard-screen');
            if (dashScreen) dashScreen.classList.remove('hidden');
            
            renderSidebar();

            onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), snap => {
                window.aeonState.sections = snap.docs.map(d => ({id: d.id, ...d.data()})).sort((a,b) => (a.order||0) - (b.order||0));
                if (!window.aeonState.activeEditId && !window.aeonState.isInteracting) {
                    window.renderManual(); 
                }
            }, err => console.error("Sections Sync Error:", err));

        } catch (error) {
            console.error(error);
            const initLoad = document.getElementById('initial-loading');
            if (initLoad) initLoad.innerHTML = `<h2 class="font-heading text-2xl text-blood">Database Connection Failed</h2>`;
        }
    });
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHandbookApp);
} else {
    initHandbookApp();
}