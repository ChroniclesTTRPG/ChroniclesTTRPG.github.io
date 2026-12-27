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
    getDoc, 
    getDocs, 
    writeBatch, 
    arrayUnion 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

import { esc, md, cardHTML, recordHTML } from "../../../assets/codex-card.js";
import { readScripts } from "./script-upload.js?v=3";

// --- CORE UI FUNCTIONS ---
window.showToast = (m) => { 
    const t = document.getElementById('toast'); 
    if(t){ t.textContent=m; t.style.opacity=1; setTimeout(()=>t.style.opacity=0, 4000); } 
};

// --- PDF EXPORT LOGIC ---
window.exportToPDF = () => {
    if (!scripts || scripts.length === 0) {
        return window.showToast("Codex is empty. Nothing to export.");
    }

    window.showToast("Generating PDF...");
    const { jsPDF } = window.jspdf;
    
    // Create PDF in portrait orientation
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    
    // Filter to ONLY scriptcasting (no combat features)
    let spellList = scripts.filter(s => s.entryType !== 'features');
    
    if (spellList.length === 0) {
        return window.showToast("No spells found in the codex.");
    }

    const campaignName = document.title.split(' - ')[0] || "Campaign";

    // Set up document properties
    doc.setProperties({
        title: `${campaignName} - Spell Codex`,
        subject: 'Exported Spells from Chronicles Nexus',
        creator: 'Chronicles Nexus'
    });

    // Styling colors
    const headerBgColor = [156, 126, 75]; // Gold/Brown
    const rowAltBgColor = [245, 245, 245]; // Light gray zebra striping

    // Prepare table configuration
    const tableColumns = [
        { header: 'Spell Name', dataKey: 'name' },
        { header: 'School', dataKey: 'school' },
        { header: 'Casting Time', dataKey: 'time' },
        { header: 'Range', dataKey: 'range' },
        { header: 'Duration', dataKey: 'duration' },
        { header: 'Components', dataKey: 'comp' }
    ];

    let currentY = 15;

    // Iterate through levels 0 (Tricks) to 9
    for (let lvl = 0; lvl <= 9; lvl++) {
        let levelSpells = spellList.filter(s => (parseInt(s.level) || 0) === lvl);
        
        if (levelSpells.length === 0) continue;

        // Sort spells alphabetically within the level
        levelSpells.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

        const tableData = levelSpells.map(s => {
            // Extract base components (V, S, M)
            let compRaw = s.comp || '';
            let compShort = [];
            if (compRaw.toLowerCase().includes('v')) compShort.push('V');
            if (compRaw.toLowerCase().includes('s')) compShort.push('S');
            if (compRaw.toLowerCase().includes('m')) compShort.push('M');
            let finalComp = compShort.length > 0 ? compShort.join(', ') : '';
            
            // Truncate casting time to fit table better
            let shortTime = s.activation || '';
            shortTime = shortTime.replace(/1 Action/gi, '1 Action');
            shortTime = shortTime.replace(/1 Bonus Action/gi, '1 B.Action');
            shortTime = shortTime.replace(/1 Reaction/gi, '1 Reaction');

            // Add Ritual tag if present
            let namePrefix = s.name || 'Unnamed';
            if (s.sType && s.sType.toLowerCase().includes('ritual')) {
                namePrefix += ' (R)';
            }

            return {
                name: namePrefix,
                school: s.school || 'Universal',
                time: shortTime,
                range: s.range || '--',
                duration: s.duration || '--',
                comp: finalComp || '--'
            };
        });

        let levelTitle = lvl === 0 ? "Tricks (Level 0)" : `Level ${lvl} Spells`;

        // Add a new page if the remaining space is too small
        if (currentY > doc.internal.pageSize.height - 35) {
            doc.addPage();
            currentY = 15;
        }

        // Draw Section Header
        doc.setFontSize(14);
        doc.setTextColor(156, 126, 75);
        doc.setFont("helvetica", "bold");
        doc.text(levelTitle, 10, currentY + 5);
        currentY += 8;

        // Generate Table
        doc.autoTable({
            startY: currentY,
            columns: tableColumns,
            body: tableData,
            theme: 'grid',
            headStyles: { 
                fillColor: headerBgColor, 
                textColor: [255, 255, 255], 
                fontStyle: 'bold', 
                fontSize: 9,
                halign: 'left',
                lineWidth: 0
            },
            bodyStyles: { 
                fontSize: 8, 
                textColor: [50, 50, 50],
                cellPadding: {top: 2, right: 2, bottom: 2, left: 2}
            },
            alternateRowStyles: { 
                fillColor: rowAltBgColor 
            },
            columnStyles: {
                name: { cellWidth: 40, fontStyle: 'bold' },
                school: { cellWidth: 25 },
                time: { cellWidth: 25 },
                range: { cellWidth: 25 },
                duration: { cellWidth: 40 },
                comp: { cellWidth: 'auto', halign: 'center' }
            },
            margin: { left: 10, right: 10 }
        });

        currentY = doc.lastAutoTable.finalY + 12;
    }

    // Apply Headers and Footers
    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(10);
        doc.setTextColor(150, 150, 150);
        doc.setFont("helvetica", "normal");
        doc.text(`${campaignName} - Spell Codex`, 10, 10);
        
        doc.setFontSize(8);
        const str = `Page ${i} of ${pageCount}`;
        doc.text(str, 10, doc.internal.pageSize.height - 8);
    }

    doc.save(`${campaignName.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_spells.pdf`);
};

window.routeTo = (page) => {
    const currentId = new URLSearchParams(window.location.search).get('id') || new URLSearchParams(window.location.search).get('campaignId');
    try {
        if (currentId && currentId !== "demo_campaign") {
            const separator = page.includes('?') ? '&' : '?';
            window.location.href = `${page}${separator}id=${currentId}`;
        } else {
            window.location.href = page;
        }
    } catch(e) {
        window.showToast("Redirects disabled in preview window.");
    }
};

let confirmCallback = null;
window.customConfirm = (message, callback) => {
    const el = document.getElementById('confirm-modal-text');
    if (el) el.innerText = message;
    const modal = document.getElementById('confirm-modal');
    if (modal) modal.classList.remove('hidden');
    confirmCallback = callback;
};
window.closeConfirmModal = (result) => {
    const modal = document.getElementById('confirm-modal');
    if (modal) modal.classList.add('hidden');
    if (confirmCallback) confirmCallback(result);
    confirmCallback = null;
};

// --- WIPE CODEX LOGIC ---
window.confirmWipeCodex = () => {
    if (activeRole !== 'dm') return;
    if (scripts.length === 0) return window.showToast("Codex is already empty.");
    
    const modal = document.getElementById('wipe-codex-modal');
    if (modal) modal.classList.remove('hidden');
};

window.executeWipeCodex = async () => {
    const modal = document.getElementById('wipe-codex-modal');
    if (modal) modal.classList.add('hidden');
    window.showToast("Wiping Codex...");
    
    try {
        const batch = writeBatch(db);
        const q = collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION);
        const snap = await getDocs(q);
        
        snap.docs.forEach(d => {
            batch.delete(d.ref);
        });
        
        await batch.commit();
        window.showToast("Codex wiped clean.");
    } catch (err) {
        console.error(err);
        window.showToast("Failed to wipe Codex.");
    }
};

// --- HORIZONTAL DRAG & SCROLL FIX ---
const enableDraggableHScroll = (id) => {
    const slider = document.getElementById(id);
    if (!slider) return;
    let isDown = false;
    let startX;
    let scrollLeft;

    slider.addEventListener('mousedown', (e) => {
        isDown = true;
        slider.classList.add('cursor-grabbing');
        startX = e.pageX - slider.offsetLeft;
        scrollLeft = slider.scrollLeft;
    });
    slider.addEventListener('mouseleave', () => {
        isDown = false;
        slider.classList.remove('cursor-grabbing');
    });
    slider.addEventListener('mouseup', () => {
        isDown = false;
        slider.classList.remove('cursor-grabbing');
    });
    slider.addEventListener('mousemove', (e) => {
        if (!isDown) return;
        e.preventDefault();
        const x = e.pageX - slider.offsetLeft;
        const walk = (x - startX) * 2;
        slider.scrollLeft = scrollLeft - walk;
    });
    slider.addEventListener('wheel', (e) => {
        if (e.deltaY !== 0) {
            e.preventDefault();
            slider.scrollLeft += e.deltaY;
        }
    }, { passive: false });
};

const setupScrolls = () => {
    enableDraggableHScroll('vocation-tabs-container'); 
    enableDraggableHScroll('main-nav');
};

const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e"
};

const ADMIN_OWNER_EMAIL = "admin@chronicles.com";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// Force long-polling to prevent Firestore Listen / CORS errors
const db = initializeFirestore(app, {
    experimentalForceLongPolling: true
});

// --- CAMPAIGN SCOPING ---
const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get('id') || urlParams.get('campaignId');
const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

if (!appId) {
    if (isPreviewEnv) { appId = "demo_campaign"; } 
    else { try { window.location.href='../nexus.html'; } catch(e) {} }
}

const DB_COLLECTION = `scriptCodex_${appId}`;

// --- SCRIPT TYPE DEFAULTS ---
const DEFAULT_SCRIPT_TYPES = [
    'Concord', 'Anomaly', 'Gravitic', 'Temporal', 'Techno', 'Ancestral', 'Resonant', 'Voidscript'
];

// --- STATE ---
let packData = {
    scripts: [], landmarks: [], archivistLibrary: [], backgrounds: [], worldlore: [],
    worldloreConfig: null, bestiary: [], npcs: [], vocations: [], lineages: [],
    howtoplay: [], howtoplayConfig: null, gearArtifacts: [], custodiansAthenaeum: [],
    custodiansAthenaeumConfig: null, progressionTables: [], partyCache: null
};

const cleanArray = (arr) => {
    if (!arr) return [];
    return arr.map(item => {
        const c = { ...item };
        c._originalId = item.id;
        delete c.id;
        return c;
    });
};

const getTotalItems = (p) => {
    return (p.scripts?.length||0) + (p.landmarks?.length||0) + (p.archivistLibrary?.length||0) + 
           (p.backgrounds?.length||0) + (p.worldlore?.length||0) + (p.bestiary?.length||0) + 
           (p.npcs?.length||0) + (p.vocations?.length||0) + (p.lineages?.length||0) + 
           (p.howtoplay?.length||0) + (p.gearArtifacts?.length||0) + (p.custodiansAthenaeum?.length||0) +
           (p.maps?.length||0);
};

let scripts = [];
let characters = []; 
let vocationsData = []; 
let currentUser = null;
let activeRole = 'player';
let adminModeActive = false;

let mainTypeFilter = 'All'; 
let currentLevelFilter = '0';
let currentVocationFilter = 'All'; 
let currentSearchQuery = '';

let activeScriptId = null;
let targetTransferScript = null;
let campaignSettings = { terms: {} };
let customDefinitions = null;
let materialComponents = []; 

let progressionTablesData = {}; 

let allFetchedPacks = [];
let currentViewingPack = null;
let packMessagesUnsubscribe = null;

const getIncludedArchivesHTML = (pack) => {
    const included = [];
    if (pack.scripts?.length > 0) included.push('Script Codex');
    if (pack.vocations?.length > 0) included.push('Vocations');
    if (pack.subvocations?.length > 0) included.push('Sub-Vocations');
    if (pack.lineages?.length > 0) included.push('Lineages');
    if (pack.backgrounds?.length > 0) included.push('Backgrounds');
    if (pack.bestiary?.length > 0) included.push('Bestiary');
    if (pack.npcs?.length > 0) included.push('NPCs');
    if (pack.gearArtifacts?.length > 0) included.push('Artifacts');
    if (pack.worldlore?.length > 0) included.push('World Lore');
    if (pack.howtoplay?.length > 0) included.push('How to Play');
    if (pack.archivistLibrary?.length > 0) included.push('Archivist Lib.');
    if (pack.custodiansAthenaeum?.length > 0) included.push('Custodian Lib.');
    if (pack.maps?.length > 0) included.push('Maps');
    if (pack.landmarks?.length > 0) included.push('Landmarks');

    if (included.length === 0) return '<span class="text-gray-500 italic text-[10px]">None selected.</span>';
    
    return included.map(item => `<span class="inline-block bg-wood text-gray-400 border border-gray-600 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-sm">${item}</span>`).join(' ');
};

const VOC_KEYS = [
    { id: 'class_vanguard', default: 'Barbarian', dndName: 'Barbarian', customAlias: 'Vanguard', type: 'features' },
    { id: 'class_warrior', default: 'Fighter', dndName: 'Fighter', customAlias: 'Warrior', type: 'features' },
    { id: 'class_peacemaker', default: 'Monk', dndName: 'Monk', customAlias: 'Peacemaker', type: 'features' },
    { id: 'class_scavenger', default: 'Rogue', dndName: 'Rogue', customAlias: 'Scavenger', type: 'features' },
    { id: 'class_heartbound', default: 'Paladin', dndName: 'Paladin', customAlias: 'Heartbound', type: 'both' },
    { id: 'class_nomad', default: 'Ranger', dndName: 'Ranger', customAlias: 'Nomad', type: 'both' },
    { id: 'class_warden', default: 'Druid', dndName: 'Druid', customAlias: 'Wilderness Warden', type: 'scripts' },
    { id: 'class_chronicler', default: 'Cleric', dndName: 'Cleric', customAlias: 'Chronicler', type: 'scripts' },
    { id: 'class_orator', default: 'Bard', dndName: 'Bard', customAlias: 'Orator', type: 'scripts' },
    { id: 'class_scriptweaver', default: 'Sorcerer', dndName: 'Sorcerer', customAlias: 'Scriptweaver', type: 'scripts' },
    { id: 'class_wartouched', default: 'Warlock', dndName: 'Warlock', customAlias: 'War-Touched', type: 'scripts' },
    { id: 'class_archivist', default: 'Wizard', dndName: 'Wizard', customAlias: 'Archivist', type: 'scripts' },
    { id: 'class_fabricator', default: 'Artificer', dndName: 'Artificer', customAlias: 'Fabricator', type: 'scripts' }
];

// --- ONBOARDING FOR NEW CAMPAIGN ---
window.checkNewCampaignOnboarding = (isDM) => {
    if (!isDM) return;
    const campaignKey = `seen_onboarding_${appId}`;
    if (localStorage.getItem(campaignKey)) return;

    const hasCustomTerms = campaignSettings && campaignSettings.terms && Object.keys(campaignSettings.terms).length > 0;
    const hasScripts = scripts && scripts.length > 0;

    if (hasCustomTerms || hasScripts) document.getElementById('new-campaign-modal')?.classList.add('hidden');
    else {
        const modal = document.getElementById('new-campaign-modal');
        if (modal) modal.classList.remove('hidden');
    }
};

window.dismissNewCampaignModal = (openSettings = false) => {
    const campaignKey = `seen_onboarding_${appId}`;
    localStorage.setItem(campaignKey, 'true');
    const modal = document.getElementById('new-campaign-modal');
    if (modal) modal.classList.add('hidden');
    if (openSettings) {
        window.openCampaignSettings();
    }
};

// --- RENDER DYNAMIC SCRIPT TYPE DROPDOWN ---
window.renderScriptTypeSelect = (selectedVal = '') => {
    const select = document.getElementById('script-type');
    if (!select) return;

    let typesList = [];
    if (campaignSettings?.terms?.script_types) {
        typesList = campaignSettings.terms.script_types.split(',').map(s => s.trim()).filter(Boolean);
    }

    let html = `<option value="">Select Type (Optional)...</option>`;
    typesList.forEach(type => {
        html += `<option value="${type}" ${selectedVal === type ? 'selected' : ''}>${type}</option>`;
    });

    if (selectedVal && !typesList.includes(selectedVal)) {
        html += `<option value="${selectedVal}" selected>${selectedVal}</option>`;
    }

    select.innerHTML = html;
};

window.selectPackIcon = (btn, hiddenInputId) => {
    const container = btn.parentElement;
    if (container) {
        container.querySelectorAll('.icon-selector-btn').forEach(b => b.classList.remove('active'));
    }
    btn.classList.add('active');
    const target = document.getElementById(hiddenInputId);
    if (target) target.value = btn.dataset.icon;
};

window.setMainTypeFilter = (type) => {
    mainTypeFilter = type;
    document.querySelectorAll('.type-toggle-btn').forEach(btn => btn.classList.remove('active'));
    
    const btnId = type === 'scriptcasting' ? 'type-toggle-scriptcasting' : `type-toggle-${type.toLowerCase()}`;
    const targetBtn = document.getElementById(btnId);
    if (targetBtn) targetBtn.classList.add('active');
    
    if (type === 'features') {
        if (currentLevelFilter === '0') currentLevelFilter = '1-4';
    }
    
    if (currentVocationFilter !== 'All') {
        const voc = VOC_KEYS.find(v => v.id === currentVocationFilter);
        if (voc) {
            const vType = campaignSettings?.terms?.[`${voc.id}_type`] || voc.type;
            if (type === 'features' && vType === 'scripts') currentVocationFilter = 'All';
            if (type === 'scriptcasting' && vType === 'features') currentVocationFilter = 'All';
        }
    }
    
    window.renderVocationTabs();
    window.renderLevelTabs();
    window.setLevelFilter(currentLevelFilter);
};

window.renderLevelTabs = () => {
    const container = document.getElementById('level-tabs-container');
    if (!container) return;

    let isFeatureMode = mainTypeFilter === 'features';
    if (currentVocationFilter !== 'All') {
        const voc = VOC_KEYS.find(v => v.id === currentVocationFilter);
        if (voc) {
            const vType = campaignSettings?.terms?.[`${voc.id}_type`] || voc.type;
            if (vType === 'features') isFeatureMode = true;
        }
    }

    let html = '';
    
    if (isFeatureMode) {
        const FEATURE_GROUPS = ['1-4', '5-10', '11-16', '17-20'];
        if (!FEATURE_GROUPS.includes(currentLevelFilter)) currentLevelFilter = '1-4';

        FEATURE_GROUPS.forEach(grp => {
            const isActive = currentLevelFilter === grp ? 'active' : '';
            html += `<button onclick="window.setLevelFilter('${grp}')" class="level-tab-wide ${isActive}" id="tab-lvl-${grp}">Lv. ${grp}</button>`;
        });
    } else {
        let minLvl = 0;
        let maxLvl = 9;
        
        if (currentVocationFilter === 'class_heartbound' || currentVocationFilter === 'class_nomad') {
            minLvl = 1;
            maxLvl = 5;
        } else if (currentVocationFilter === 'class_fabricator') {
            minLvl = 0;
            maxLvl = 5;
        }

        let currLvlInt = parseInt(currentLevelFilter) || minLvl;
        if (currLvlInt < minLvl) currentLevelFilter = minLvl.toString();
        if (currLvlInt > maxLvl) currentLevelFilter = maxLvl.toString();

        for (let i = minLvl; i <= maxLvl; i++) {
            const isActive = currentLevelFilter === i.toString() ? 'active' : '';
            const label = i === 0 ? 'T' : i; 
            html += `<button onclick="window.setLevelFilter('${i}')" class="level-tab ${isActive}" id="tab-lvl-${i}">${label}</button>`;
        }
    }
    container.innerHTML = html;
};

window.setLevelFilter = (lvl) => {
    currentLevelFilter = lvl;
    document.querySelectorAll('.level-tab, .level-tab-wide').forEach(t => t.classList.remove('active'));
    const activeTab = document.getElementById(`tab-lvl-${lvl}`);
    if (activeTab) activeTab.classList.add('active');
    
    const vt = document.getElementById('view-title');
    if (vt) {
        let prefixTxt = campaignSettings?.terms?.nav_all_records || 'All Records';
        if (mainTypeFilter === 'features') prefixTxt = campaignSettings?.terms?.nav_features || 'Combat Features';
        if (mainTypeFilter === 'scriptcasting') prefixTxt = campaignSettings?.terms?.nav_scripts || 'Scriptcasting';

        if (currentVocationFilter !== 'All') {
            const voc = VOC_KEYS.find(v => v.id === currentVocationFilter);
            if (voc) prefixTxt = campaignSettings?.terms?.[voc.id] || voc.default;
        }
        
        let isFeatureMode = mainTypeFilter === 'features' || (currentVocationFilter !== 'All' && (campaignSettings?.terms?.[currentVocationFilter + '_type'] || VOC_KEYS.find(v => v.id === currentVocationFilter)?.type) === 'features');

        let lvlTxt = "";
        if (isFeatureMode) {
            lvlTxt = `Levels ${lvl}`;
        } else {
            lvlTxt = lvl === '0' ? 'Tricks' : `Lv. ${lvl}`;
        }

        vt.innerHTML = `${prefixTxt} <span class="text-gray-600 mx-2 font-normal">|</span> ${lvlTxt}`;
    }
    window.renderScripts();
};

window.setVocationFilter = (vocId) => {
    currentVocationFilter = vocId;
    
    if (vocId !== 'All') {
        const voc = VOC_KEYS.find(v => v.id === vocId);
        if (voc) {
            const vType = campaignSettings?.terms?.[`${voc.id}_type`] || voc.type;
            if (vType === 'features' && mainTypeFilter !== 'features') window.setMainTypeFilter('features');
            if (vType === 'scripts' && mainTypeFilter !== 'scriptcasting') window.setMainTypeFilter('scriptcasting');
        }
    }

    window.renderVocationTabs();
    window.renderLevelTabs();
    window.setLevelFilter(currentLevelFilter); 

    const progBtn = document.getElementById('btn-view-progression');
    if (progBtn) {
        if (vocId !== 'All') {
            progBtn.classList.remove('hidden');
        } else {
            progBtn.classList.add('hidden');
        }
    }
};

window.renderVocationTabs = () => {
    const container = document.getElementById('vocation-tabs-container');
    if (!container) return;
    
    let html = `<button onclick="window.setVocationFilter('All')" class="vocation-tab ${currentVocationFilter === 'All' ? 'active' : ''}" id="tab-voc-All">ALL</button>`;
    
    VOC_KEYS.forEach(v => {
        const vType = campaignSettings?.terms?.[`${v.id}_type`] || v.type;
        if (vType === 'none') return;
        
        if (mainTypeFilter === 'features' && vType === 'scripts') return;
        if (mainTypeFilter === 'scriptcasting' && vType === 'features') return;

        const displayName = campaignSettings?.terms?.[v.id] || v.default;
        html += `<button onclick="window.setVocationFilter('${v.id}')" class="vocation-tab ${currentVocationFilter === v.id ? 'active' : ''}" id="tab-voc-${v.id}">${displayName.toUpperCase()}</button>`;
    });
    container.innerHTML = html;
};

const matNames = () => materialComponents.map((m) => m.name);
window.parseAeonfallContent = md;

window.checkAndRouteMaterial = (itemName) => {
    const cleanName = itemName.trim().toLowerCase();
    const exists = materialComponents.some(m => (m.name || '').toLowerCase() === cleanName);
    if (exists) {
        const cid = new URLSearchParams(window.location.search).get('id');
        window.location.href = `gear_artifacts.html?targetItem=${encodeURIComponent(itemName.trim())}` + (cid ? `&id=${cid}` : '');
    } else {
        window.showToast(`This Material (${itemName.trim()}) is not found in the Public Index, please let your DM know.`);
    }
};

window.viewScript = (id) => {
    const s = scripts.find(x => x.id === id);
    if (!s) return;
    document.getElementById('view-modal-body').innerHTML = recordHTML(s, { names: matNames() });
    document.querySelector('#script-view-modal .sc-sheet').classList.toggle('sc-move', s.entryType === 'features');
    document.getElementById('script-view-modal').classList.remove('hidden');
    document.getElementById('view-modal-transfer-btn').onclick = () => { window.closeViewModal(); window.openTransferModal(id); };
};

document.getElementById('script-view-modal')?.addEventListener('click', (e) => { const m = e.target.closest('[data-mat]'); if (m) { e.preventDefault(); window.checkAndRouteMaterial(m.dataset.mat); } });

window.closeViewModal = () => {
    const modal = document.getElementById('script-view-modal');
    if (modal) modal.classList.add('hidden');
    if (window.history.replaceState) {
        const url = new URL(window.location);
        url.searchParams.delete('targetScript');
        window.history.replaceState(null, '', url);
    }
};

// --- DEFINITIONS HANDLING ---
window.parseMarkdown = (text) => {
    if (!text) return '';
    let html = text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    html = html.replace(/^### (.*$)/gim, '<h3 class="font-heading text-xl font-bold text-blood uppercase tracking-wide border-b border-gold/50 mt-6 mb-2 pb-1">$1</h3>');
    html = html.replace(/^## (.*$)/gim, '<h2 class="font-heading text-2xl font-bold text-blood uppercase tracking-wide border-b-2 border-gold mt-8 mb-4 pb-2">$1</h2>');
    html = html.replace(/^# (.*$)/gim, '<h1 class="font-heading text-3xl font-black text-blood uppercase tracking-widest mt-8 mb-4">$1</h1>');
    html = html.replace(/\*\*(.*?)\*\*/g, '<b class="font-bold text-ink">$1</b>');
    html = html.replace(/\*(.*?)\*/g, '<i class="italic text-ink/90">$1</i>');
    html = html.replace(/^\- (.*$)/gim, '<li class="ml-4 list-disc">$1</li>');
    let paragraphs = html.split(/\n\n+/);
    html = paragraphs.map(p => {
        if(p.trim().startsWith('<h') || p.trim().startsWith('<li')) return p;
        return `<p class="mb-3">${p.replace(/\n/g, '<br>')}</p>`;
    }).join('');
    html = html.replace(/(<li[^>]*>[\s\S]*?<\/li>)/g, '<ul class="mb-4 space-y-1 ml-2">$1</ul>');
    html = html.replace(/<\/ul>\s*<ul class="mb-4 space-y-1 ml-2">/g, ''); 
    return html;
};

window.renderDefinitions = () => {
    const container = document.getElementById('definitions-view');
    if (!container) return;
    if (customDefinitions && customDefinitions.trim()) {
        container.innerHTML = window.parseMarkdown(customDefinitions);
    } else {
        container.innerHTML = `<div class="text-center py-12 text-gray-500 font-serif italic"><i class="fa-solid fa-book-open text-4xl text-gray-400 mb-3 block"></i>No codex definitions have been inscribed for this campaign yet. ${activeRole === 'dm' ? '<br>Click "Edit" above to write your campaign rules.' : ''}</div>`;
    }
};

window.toggleDefinitionsEditMode = (editMode) => {
    if (editMode && activeRole !== 'dm') return window.showToast("Only the Game Master can edit the Codex Definitions.");
    const viewDiv = document.getElementById('definitions-view');
    const editDiv = document.getElementById('definitions-edit');
    if (editMode) {
        if (viewDiv) viewDiv.classList.add('hidden');
        if (editDiv) editDiv.classList.remove('hidden');
        const txt = document.getElementById('definitions-textarea');
        if (txt) txt.value = customDefinitions || '';
    } else {
        if (viewDiv) viewDiv.classList.remove('hidden');
        if (editDiv) editDiv.classList.add('hidden');
    }
};

window.saveDefinitions = async () => {
    if (activeRole !== 'dm') return;
    const txt = document.getElementById('definitions-textarea');
    const newText = txt ? txt.value.trim() : '';
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'codexDefinitions'), {
            text: newText,
            updatedAt: Date.now()
        }, { merge: true });
        window.showToast("Definitions saved.");
        window.toggleDefinitionsEditMode(false);
    } catch (err) {
        console.error(err);
        window.showToast("Error saving definitions.");
    }
};

window.applyCodexMode = (mode) => {
    mode = mode || 'both';
    const featuresBtn = document.getElementById('type-toggle-features');
    const scriptsBtn = document.getElementById('type-toggle-scriptcasting');
    const inscribeFeatureBtn = document.getElementById('btn-form-feature');
    const inscribeScriptBtn = document.getElementById('btn-form-script');

    if (mode === 'features_only') {
        if (scriptsBtn) scriptsBtn.classList.add('hidden');
        if (featuresBtn) featuresBtn.classList.remove('hidden');
        if (inscribeScriptBtn) inscribeScriptBtn.classList.add('hidden');
        if (inscribeFeatureBtn) inscribeFeatureBtn.classList.remove('hidden');
        if (mainTypeFilter === 'scriptcasting') window.setMainTypeFilter('features');
        if (document.getElementById('script-form-type')?.value === 'scriptcasting') window.setScriptFormType('features');
    } else if (mode === 'scripts_only') {
        if (featuresBtn) featuresBtn.classList.add('hidden');
        if (scriptsBtn) scriptsBtn.classList.remove('hidden');
        if (inscribeFeatureBtn) inscribeFeatureBtn.classList.add('hidden');
        if (inscribeScriptBtn) inscribeScriptBtn.classList.remove('hidden');
        if (mainTypeFilter === 'features') window.setMainTypeFilter('scriptcasting');
        if (document.getElementById('script-form-type')?.value === 'features') window.setScriptFormType('scriptcasting');
    } else {
        if (featuresBtn) featuresBtn.classList.remove('hidden');
        if (scriptsBtn) scriptsBtn.classList.remove('hidden');
        if (inscribeFeatureBtn) inscribeFeatureBtn.classList.remove('hidden');
        if (inscribeScriptBtn) inscribeScriptBtn.classList.remove('hidden');
    }
};

// --- CAMPAIGN TERMINOLOGY (DM ONLY) ---
window.openCampaignSettings = () => {
    try {
        if (activeRole !== 'dm') return;
        const terms = campaignSettings?.terms || {};
        const safeSetVal = (id, val, defaultVal) => {
            const el = document.getElementById(id);
            if (el) el.value = val || defaultVal || '';
        };
        
        safeSetVal('term-codex_mode', terms.codex_mode, 'both');

        safeSetVal('term-nav_all_records', terms.nav_all_records, 'All Records');
        safeSetVal('term-nav_features', terms.nav_features, 'Combat Features');
        safeSetVal('term-nav_scripts', terms.nav_scripts, 'Scriptcasting');
        
        safeSetVal('term-script_types', terms.script_types, '');

        safeSetVal('term-prog_combat', terms.prog_combat, 'Features Progression');
        safeSetVal('term-prog_scripts', terms.prog_scripts, 'Features Progression');

        const vocGrid = document.getElementById('vocation-settings-grid');
        if (vocGrid) {
            vocGrid.innerHTML = '';
            VOC_KEYS.forEach(v => {
                const currentName = terms[v.id] || v.default;
                const currentType = terms[`${v.id}_type`] || v.type;
                
                vocGrid.innerHTML += `
                    <div class="flex flex-col gap-1 bg-black/5 p-3 rounded border border-gray-300/50 shadow-inner">
                        <label class="tiny-label">${v.dndName.toUpperCase()} SLOT</label>
                        <input type="text" id="term-${v.id}" class="form-input text-xs font-bold" value="${currentName}" placeholder="${v.default}">
                        <select id="type-${v.id}" class="form-input text-xs mt-1 bg-white/70">
                            <option value="both" ${currentType==='both'?'selected':''}>Hybrid (Both)</option>
                            <option value="features" ${currentType==='features'?'selected':''}>Features Only</option>
                            <option value="scripts" ${currentType==='scripts'?'selected':''}>Scripts Only</option>
                            <option value="none" ${currentType==='none'?'selected':''}>Hidden / Unused</option>
                        </select>
                    </div>
                `;
            });
        }

        const modal = document.getElementById('campaign-settings-modal');
        if (modal) modal.classList.remove('hidden');
    } catch (e) {
        console.error("Failed to open campaign settings", e);
    }
};

window.closeCampaignSettings = () => {
    const modal = document.getElementById('campaign-settings-modal');
    if (modal) modal.classList.add('hidden');
};

window.saveCampaignSettings = async () => {
    if (activeRole !== 'dm') return;
    const getVal = (id) => {
        const el = document.getElementById(id);
        return el ? el.value.trim() : '';
    };
    
    const newTerms = {
        codex_mode: getVal('term-codex_mode') || 'both',
        nav_all_records: getVal('term-nav_all_records') || 'All Records',
        nav_features: getVal('term-nav_features') || 'Combat Features',
        nav_scripts: getVal('term-nav_scripts') || 'Scriptcasting',
        script_types: getVal('term-script_types'),
        prog_combat: getVal('term-prog_combat') || 'Features Progression',
        prog_scripts: getVal('term-prog_scripts') || 'Features Progression'
    };

    VOC_KEYS.forEach(v => {
        newTerms[v.id] = getVal(`term-${v.id}`) || v.default;
        newTerms[`${v.id}_type`] = getVal(`type-${v.id}`) || v.type;
    });

    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'settings'), {
            terms: newTerms,
            updatedAt: Date.now()
        }, { merge: true });
        window.showToast("Campaign terminology updated.");
        window.renderScriptTypeSelect();
        window.closeCampaignSettings();
    } catch (err) {
        console.error(err);
        window.showToast("Error saving terminology.");
    }
};

// Add Search Input Listener
document.addEventListener('DOMContentLoaded', () => {
    const searchEl = document.getElementById('search-input');
    if (searchEl) {
        searchEl.addEventListener('input', (e) => {
            currentSearchQuery = e.target.value.toLowerCase().trim();
            window.renderScripts();
        });
    }
});

window.renderScripts = () => {
    const isDM = activeRole === 'dm';
    const grid = document.getElementById('scripts-grid');
    if (!grid) return;

    let visibleScripts = scripts;
    
    if (mainTypeFilter === 'features') {
        visibleScripts = visibleScripts.filter(s => s.entryType === 'features');
    } else if (mainTypeFilter === 'scriptcasting') {
        visibleScripts = visibleScripts.filter(s => s.entryType !== 'features');
    }

    let isFeatureMode = mainTypeFilter === 'features' || (currentVocationFilter !== 'All' && (campaignSettings?.terms?.[currentVocationFilter + '_type'] || VOC_KEYS.find(v => v.id === currentVocationFilter)?.type) === 'features');

    if (isFeatureMode) {
        const parts = currentLevelFilter.split('-');
        const minLvl = parseInt(parts[0]) || 1;
        const maxLvl = parts.length > 1 ? parseInt(parts[1]) : minLvl;
        
        visibleScripts = visibleScripts.filter(s => {
            if (s.entryType !== 'features') return false;
            const l = parseInt(s.level) || 1;
            return l >= minLvl && l <= maxLvl;
        });
    } else {
        visibleScripts = visibleScripts.filter(s => (s.level || '0') === currentLevelFilter && s.entryType !== 'features');
    }

    if (currentVocationFilter !== 'All') {
        const targetVoc = VOC_KEYS.find(v => v.id === currentVocationFilter);
        if (targetVoc) {
            const searchName = (campaignSettings?.terms?.[targetVoc.id] || targetVoc.default).toLowerCase();
            const aliasName = (targetVoc.customAlias || '').toLowerCase();
            visibleScripts = visibleScripts.filter(s => {
                const lists = (s.lists || '').toLowerCase();
                return lists.includes(searchName) || (aliasName && lists.includes(aliasName));
            });
        }
    }

    // Apply Text Search Filter
    if (currentSearchQuery) {
        visibleScripts = visibleScripts.filter(s => 
            (s.name || '').toLowerCase().includes(currentSearchQuery) || 
            (s.desc || '').toLowerCase().includes(currentSearchQuery)
        );
    }

    if (visibleScripts.length === 0) {
        grid.innerHTML = `<div class="col-span-full py-16 text-center border-2 border-dashed border-gray-700 rounded-lg bg-black/40"><i class="fa-solid fa-scroll text-4xl text-gray-600 mb-4"></i><p class="text-gray-500 text-sm italic font-serif">No records found for this criteria.</p></div>`;
        return;
    }

    const names = matNames();
    grid.innerHTML = visibleScripts.map((s) => cardHTML(s, {
        names, attrs: `data-id="${s.id}"`,
        actions: isDM ? `<button data-edit="${s.id}" aria-label="Edit entry" class="sc-edit"><i class="fa-solid fa-pen"></i></button>` : '',
    })).join('');
    if (!grid.dataset.wired) { // one delegated handler: material link, edit pen, or open the card
        grid.dataset.wired = '1';
        const act = (e) => {
            const mat = e.target.closest('[data-mat]'), edit = e.target.closest('[data-edit]'), card = e.target.closest('.sc-card');
            if (mat) { e.preventDefault(); e.stopPropagation(); return window.checkAndRouteMaterial(mat.dataset.mat); }
            if (edit) return window.openScriptModal(edit.dataset.edit);
            if (card) window.viewScript(card.dataset.id);
        };
        grid.addEventListener('click', act);
        grid.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('sc-card')) { e.preventDefault(); act(e); } });
    }
};

window.setLevelFilter = (lvl) => {
    currentLevelFilter = lvl;
    document.querySelectorAll('.level-tab, .level-tab-wide').forEach(t => t.classList.remove('active'));
    const activeTab = document.getElementById(`tab-lvl-${lvl}`);
    if (activeTab) activeTab.classList.add('active');
    
    const vt = document.getElementById('view-title');
    if (vt) {
        let prefixTxt = campaignSettings?.terms?.nav_all_records || 'All Records';
        if (mainTypeFilter === 'features') prefixTxt = campaignSettings?.terms?.nav_features || 'Combat Features';
        if (mainTypeFilter === 'scriptcasting') prefixTxt = campaignSettings?.terms?.nav_scripts || 'Scriptcasting';

        if (currentVocationFilter !== 'All') {
            const voc = VOC_KEYS.find(v => v.id === currentVocationFilter);
            if (voc) prefixTxt = campaignSettings?.terms?.[voc.id] || voc.default;
        }
        
        let isFeatureMode = mainTypeFilter === 'features' || (currentVocationFilter !== 'All' && (campaignSettings?.terms?.[currentVocationFilter + '_type'] || VOC_KEYS.find(v => v.id === currentVocationFilter)?.type) === 'features');

        let lvlTxt = "";
        if (isFeatureMode) {
            lvlTxt = `Levels ${lvl}`;
        } else {
            lvlTxt = lvl === '0' ? 'Tricks' : `Lv. ${lvl}`;
        }

        vt.innerHTML = `${prefixTxt} <span class="text-gray-600 mx-2 font-normal">|</span> ${lvlTxt}`;
    }
    window.renderScripts();
};

// --- DM ACTIONS AND SAVE LOGIC ---
window.setScriptFormType = (type) => {
    const formType = document.getElementById('script-form-type');
    if (formType) formType.value = type;
    const isFeature = type === 'features';
    
    const btnScript = document.getElementById('btn-form-script');
    if (btnScript) btnScript.className = isFeature ? "px-4 py-1.5 rounded-l text-[10px] font-bold uppercase tracking-widest font-heading transition-colors bg-[rgba(255,255,255,0.4)] border border-[rgba(139,90,43,0.4)] text-ink hover:bg-[rgba(197,160,89,0.2)]" : "px-4 py-1.5 rounded-l text-[10px] font-bold uppercase tracking-widest font-heading transition-colors bg-blood text-parchment border border-gold";
    
    const btnFeat = document.getElementById('btn-form-feature');
    if (btnFeat) btnFeat.className = isFeature ? "px-4 py-1.5 rounded-r text-[10px] font-bold uppercase tracking-widest font-heading transition-colors bg-blood text-parchment border border-gold" : "px-4 py-1.5 rounded-r text-[10px] font-bold uppercase tracking-widest font-heading transition-colors bg-[rgba(255,255,255,0.4)] border border-[rgba(139,90,43,0.4)] text-ink hover:bg-[rgba(197,160,89,0.2)]";

    const labelName = document.getElementById('label-name');
    if (labelName) labelName.textContent = isFeature ? "Feature Name" : "Script Name";

    const labelLevel = document.getElementById('label-level');
    if (labelLevel) labelLevel.textContent = isFeature ? "Level (1-20)" : "Level (0 = Trick)";

    const labelActivation = document.getElementById('label-activation');
    if (labelActivation) labelActivation.textContent = isFeature ? "Action Cost" : "Activation";

    const labelDesc = document.getElementById('label-desc');
    if (labelDesc) labelDesc.textContent = isFeature ? "Effect / Rules" : "Description (Use **bold** for emphasis)";

    const labelLists = document.getElementById('label-lists');
    if (labelLists) labelLists.textContent = isFeature ? "Authorized Vocations" : "Authorized Vocations / Lists";

    const fSchool = document.getElementById('field-school');
    if (fSchool) fSchool.classList.toggle('hidden', isFeature);

    const fType = document.getElementById('field-type');
    if (fType) fType.classList.toggle('hidden', isFeature);

    const fComp = document.getElementById('field-comp');
    if (fComp) fComp.classList.toggle('hidden', isFeature);

    const fScale = document.getElementById('field-scaling');
    if (fScale) fScale.classList.toggle('hidden', isFeature);

    const lvlInput = document.getElementById('script-level');
    if (lvlInput) {
        if (isFeature) {
            lvlInput.min = 1; lvlInput.max = 20;
            if (parseInt(lvlInput.value) < 1 || !lvlInput.value) lvlInput.value = 1;
        } else {
            lvlInput.min = 0; lvlInput.max = 9;
            if (parseInt(lvlInput.value) > 9) lvlInput.value = 9;
        }
    }
};

window.openScriptModal = (id = null) => {
    if (activeRole !== 'dm') return;
    if (id && typeof id !== 'string') id = null;
    
    activeScriptId = id;
    const titleEl = document.getElementById('script-modal-title');
    const typeToggle = document.getElementById('script-modal-type-toggle');
    
    if (id) {
        const s = scripts.find(x => x.id === id);
        if (titleEl) titleEl.textContent = "Edit Entry";
        if (typeToggle) typeToggle.classList.add('hidden');
        window.setScriptFormType(s.entryType || 'scriptcasting');

        document.getElementById('script-name').value = s.name || '';
        document.getElementById('script-level').value = s.level || '0';
        document.getElementById('script-school').value = s.school || '';
        
        window.renderScriptTypeSelect(s.sType || '');
        
        document.getElementById('script-activation').value = s.activation || '';
        document.getElementById('script-range').value = s.range || '';
        document.getElementById('script-comp').value = s.comp || '';
        document.getElementById('script-duration').value = s.duration || '';
        document.getElementById('script-desc').value = s.desc || '';
        document.getElementById('script-scaling').value = s.scaling || '';
        document.getElementById('script-lists').value = s.lists || '';
        const delBtn = document.getElementById('script-delete-btn');
        if (delBtn) delBtn.classList.remove('hidden');
    } else {
        if (titleEl) titleEl.textContent = "Inscribe New Entry";
        if (typeToggle) typeToggle.classList.remove('hidden');
        
        let targetType = 'scriptcasting';
        if (mainTypeFilter === 'features') targetType = 'features';
        window.setScriptFormType(targetType);

        document.getElementById('script-name').value = '';
        
        let defaultLvl = currentLevelFilter;
        if (targetType === 'features') {
            if (defaultLvl === '0' || defaultLvl.includes('-')) {
                defaultLvl = defaultLvl.split('-')[0] || '1';
            }
        }
        document.getElementById('script-level').value = defaultLvl;
        
        document.getElementById('script-school').value = '';
        
        window.renderScriptTypeSelect('');

        document.getElementById('script-activation').value = '';
        document.getElementById('script-range').value = '';
        document.getElementById('script-comp').value = '';
        document.getElementById('script-duration').value = '';
        document.getElementById('script-desc').value = '';
        document.getElementById('script-scaling').value = '';
        
        let listDefault = "";
        if (currentVocationFilter !== 'All') {
            const voc = VOC_KEYS.find(v => v.id === currentVocationFilter);
            if (voc) listDefault = campaignSettings?.terms?.[voc.id] || voc.default;
        }
        document.getElementById('script-lists').value = listDefault;
        const delBtn = document.getElementById('script-delete-btn');
        if (delBtn) delBtn.classList.add('hidden');
    }
    
    const modal = document.getElementById('script-modal');
    if (modal) modal.classList.remove('hidden');
};

window.closeScriptModal = () => {
    const modal = document.getElementById('script-modal');
    if (modal) modal.classList.add('hidden');
};

window.saveScript = async () => {
    if (activeRole !== 'dm') {
        window.showToast("Unauthorized. Only Game Masters can perform this action.");
        return;
    }
    const entryType = document.getElementById('script-form-type').value;

    const payload = {
        entryType: entryType,
        name: document.getElementById('script-name').value.trim() || 'Unnamed Entry',
        level: document.getElementById('script-level').value.toString(),
        activation: document.getElementById('script-activation').value.trim(),
        range: document.getElementById('script-range').value.trim(),
        duration: document.getElementById('script-duration').value.trim(),
        desc: document.getElementById('script-desc').value.trim(),
        lists: document.getElementById('script-lists').value.trim(),
        updatedAt: Date.now()
    };

    if (entryType === 'scriptcasting') {
        payload.school = document.getElementById('script-school').value.trim();
        payload.sType = document.getElementById('script-type').value;
        payload.comp = document.getElementById('script-comp').value.trim();
        payload.scaling = document.getElementById('script-scaling').value.trim();
    }

    try {
        if (activeScriptId) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, activeScriptId), payload);
            window.showToast("Record updated.");
        } else {
            payload.createdAt = Date.now();
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), payload);
            window.showToast("New Record Inscribed.");
        }
        window.closeScriptModal();
    } catch (err) {
        console.error(err);
        window.showToast("Error saving record. Check database permissions.");
    }
};

window.requestDeleteScript = () => {
    window.customConfirm("Permanently erase this record from the codex?", async (confirmed) => {
        if(confirmed) {
            if (activeRole !== 'dm' || !activeScriptId) {
                window.showToast("Unauthorized. Only Game Masters can perform this action.");
                return;
            }
            try {
                await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, activeScriptId));
                window.closeScriptModal();
                window.showToast("Record erased.");
            } catch (e) {
                window.showToast("Error deleting record. Check database permissions.");
            }
        }
    });
};

// --- TRANSFER SYSTEM ---
window.openTransferModal = (scriptId) => {
    targetTransferScript = scripts.find(s => s.id === scriptId);
    if (!targetTransferScript) return;
    
    const charSelect = document.getElementById('transfer-char-select');
    if (charSelect) {
        charSelect.innerHTML = '<option value="">Select Target...</option>';
        const isDM = activeRole === 'dm';
        
        // UNLOCK TARGETS: DMs see everything. Players only see their own PCs.
        const validTargets = characters.filter(c => {
            if (c.isDeleted) return false;
            if (isDM) return true;
            return c.type === 'PC' && c.owner === currentUser.username;
        });
        
        if (validTargets.length === 0) {
            charSelect.innerHTML = '<option value="">No valid characters found</option>';
        } else {
            // Sort them by Type, then Name for a clean dropdown list
            validTargets.sort((a, b) => {
                const typeA = a.type || 'PC';
                const typeB = b.type || 'PC';
                if (typeA === typeB) return (a.name || '').localeCompare(b.name || '');
                return typeA.localeCompare(typeB);
            });

            validTargets.forEach(c => { 
                const typeBadge = c.type === 'NPC' ? '[NPC]' : (c.type === 'BEAST' ? '[BEAST]' : '[PC]');
                charSelect.innerHTML += `<option value="${c.id}">${typeBadge} ${c.name}</option>`; 
            });
        }
    }
    
    const vocSelect = document.getElementById('transfer-voc-select');
    const vocContainer = document.querySelector('.transfer-voc-container');
    const orDivider = document.querySelector('.transfer-or-divider');
    const isDM = activeRole === 'dm';
    
    if (isDM) {
        if (vocContainer) vocContainer.classList.remove('hidden');
        if (orDivider) orDivider.classList.remove('hidden');
        if (vocSelect) {
            vocSelect.innerHTML = '<option value="">Select Vocation...</option>';
            if (vocationsData.length === 0) vocSelect.innerHTML += '<option value="">No vocations found</option>';
            else vocationsData.forEach(v => { vocSelect.innerHTML += `<option value="${v.id}">${v.name}</option>`; });
        }
    } else {
        if (vocContainer) vocContainer.classList.add('hidden');
        if (orDivider) orDivider.classList.add('hidden');
    }

    const modal = document.getElementById('transfer-modal');
    if (modal) modal.classList.remove('hidden');
};

window.executeTransfer = async () => {
    const charSelect = document.getElementById('transfer-char-select');
    const charId = charSelect ? charSelect.value : '';
    const vocSelect = document.getElementById('transfer-voc-select');
    const vocId = vocSelect ? vocSelect.value : '';
    const isDM = activeRole === 'dm';
    
    if (!charId && !vocId) return window.showToast("Select a target first.");
    if (!targetTransferScript) return window.showToast("No record selected.");

    const isFeature = targetTransferScript.entryType === 'features';
    const scriptLevel = parseInt(targetTransferScript.level, 10) || 0;

    try {
        if (charId) {
            const char = characters.find(c => c.id === charId);
            if (!char) return window.showToast("Character not found.");
            
            // Format level string to match characters.js and abilities&spells.js expectations
            let levelLabel = "";
            if (isFeature) {
                levelLabel = `Level ${scriptLevel || 1}`;
            } else {
                levelLabel = scriptLevel === 0 ? "Tricks (0)" : `Level ${scriptLevel}`;
            }

            const newMove = {
                id: `move_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
                name: targetTransferScript.name,
                roll: "",
                desc: targetTransferScript.desc || '',
                lvl: levelLabel,
                type: isFeature ? "features" : "scriptcasting", 
                school: targetTransferScript.school || '', 
                sType: targetTransferScript.sType || '',
                activation: targetTransferScript.activation || '',
                range: targetTransferScript.range || '',
                comp: targetTransferScript.comp || '',
                duration: targetTransferScript.duration || '',
                scaling: targetTransferScript.scaling || '',
                lists: targetTransferScript.lists || '',
                codexId: targetTransferScript.id
            };

            const updatedMoves = [...(char.moves || []), newMove];
            
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'characters', charId), { 
                moves: updatedMoves 
            });
            
            window.showToast(`Record injected into ${char.name}'s ledger!`);
        } 
        else if (vocId && isDM) {
            const voc = vocationsData.find(v => v.id === vocId);
            if (!voc) return window.showToast("Vocation not found.");
            const VOCATIONS_COLLECTION = `handbookVocations_${appId}`;
            
            let targetLevelStr = "";
            if (isFeature) {
                targetLevelStr = `Level ${scriptLevel || 1}`;
            } else {
                targetLevelStr = scriptLevel === 0 ? 'Tricks' : `Tier ${scriptLevel}`;
            }

            let tiers = JSON.parse(voc.scriptTiers || '[]');
            let tierIndex = tiers.findIndex(t => 
                (t.title || '').toLowerCase().includes(targetLevelStr.toLowerCase()) || 
                (t.title || '').toLowerCase().includes(`level ${scriptLevel}`)
            );

            const listEntry = `\n- <a href="#" onclick="event.preventDefault(); const cid = new URLSearchParams(window.location.search).get('id'); window.location.href = 'script_codex.html?targetScript=${targetTransferScript.id}' + (cid ? '&id=' + cid : '');" class="text-blood hover:text-red-700 underline font-bold transition-colors cursor-pointer" title="View Details" contenteditable="false">**${targetTransferScript.name.toUpperCase()}**</a> [${targetTransferScript.school || 'Universal'}]: ${targetTransferScript.activation}, ${targetTransferScript.range}, ${targetTransferScript.duration}`;
            
            if (tierIndex >= 0) {
                tiers[tierIndex].list = (tiers[tierIndex].list || '') + listEntry;
            } else {
                tiers.push({ title: `${targetLevelStr} ${isFeature ? 'Features' : 'Scripts'}`, list: listEntry.trim() });
            }

            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', VOCATIONS_COLLECTION, vocId), { 
                scriptTiers: JSON.stringify(tiers) 
            });
            
            window.showToast(`Record injected into ${voc.name}'s Terminal!`);
        }

        const modal = document.getElementById('transfer-modal');
        if (modal) modal.classList.add('hidden');
        targetTransferScript = null;
        if (charSelect) charSelect.value = '';
        if (vocSelect) vocSelect.value = '';
    } catch (err) {
        console.error("Transfer execution failed:", err);
        window.showToast("Transfer failed.");
    }
};

// --- PROGRESSION BUILDER ---
const escapeHtml = (str) => {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

window.openProgressionModal = () => {
    if (currentVocationFilter === 'All') return window.showToast("Select a specific vocation first.");
    
    const voc = VOC_KEYS.find(v => v.id === currentVocationFilter);
    const displayName = campaignSettings?.terms?.[voc.id] || voc.default;
    const isCaster = voc && ((campaignSettings?.terms?.[voc.id + '_type'] || voc.type) === 'scripts' || (campaignSettings?.terms?.[voc.id + '_type'] || voc.type) === 'both');
    
    const subTitle = document.getElementById('progression-subtitle');
    if (subTitle) subTitle.innerText = displayName;
    
    const defaultTitle = isCaster ? (campaignSettings?.terms?.prog_scripts || 'Features Progression') : (campaignSettings?.terms?.prog_combat || 'Features Progression');
    const titleParts = defaultTitle.split(' ');
    let titleHtml = defaultTitle;
    if (titleParts.length > 1) {
        const lastWord = titleParts.pop();
        titleHtml = `${titleParts.join(' ')} <span class="text-blood italic font-serif capitalize">${lastWord}</span>`;
    }
    const mainTitle = document.getElementById('progression-title');
    if (mainTitle) mainTitle.innerHTML = titleHtml;

    let defaultHeaders = ["", "", "", ""];
    if (currentVocationFilter === 'class_vanguard') defaultHeaders = ["RAGE", "DMG", "MASTERY", ""];
    else if (currentVocationFilter === 'class_warrior') defaultHeaders = ["2ND WIND", "MASTERY", "", ""];
    else if (currentVocationFilter === 'class_peacemaker') defaultHeaders = ["MA DIE", "FOCUS", "SPEED", ""];
    else if (currentVocationFilter === 'class_scavenger') defaultHeaders = ["SNEAK ATTACK", "", "", ""];
    else if (currentVocationFilter === 'class_nomad') defaultHeaders = ["FE", "PREP.", "", ""];
    else if (currentVocationFilter === 'class_heartbound') defaultHeaders = ["CD", "PREP.", "", ""];
    else if (currentVocationFilter === 'class_chronicler') defaultHeaders = ["CD", "CANT.", "PREP.", ""];
    else if (currentVocationFilter === 'class_warden') defaultHeaders = ["WS", "CANT.", "PREP.", ""];
    else if (currentVocationFilter === 'class_orator') defaultHeaders = ["INSP.", "CANT.", "PREP.", ""];
    else if (currentVocationFilter === 'class_scriptweaver') defaultHeaders = ["SP", "CANT.", "PREP.", "META"];
    else if (currentVocationFilter === 'class_wartouched') defaultHeaders = ["INVOC.", "ARC.", "CANT.", "PREP."];
    else if (currentVocationFilter === 'class_archivist') defaultHeaders = ["BOOK", "CANT.", "PREP.", ""];
    else if (currentVocationFilter === 'class_fabricator') defaultHeaders = ["INFUS.", "CANT.", "PREP.", ""];
    else if (isCaster) defaultHeaders = ["CANT.", "PREP.", "", ""];
    
    const data = progressionTablesData[currentVocationFilter] || { customHeaders: defaultHeaders, rows: {} };
    const isDM = activeRole === 'dm';
    const adminBtn = document.getElementById('progression-admin-actions');
    if (adminBtn) adminBtn.classList.toggle('hidden', !isDM);
    
    const savedHeaders = data.customHeaders || defaultHeaders;
    const h1Val = savedHeaders[0] !== undefined ? savedHeaders[0] : '';
    const h2Val = savedHeaders[1] !== undefined ? savedHeaders[1] : '';
    const h3Val = savedHeaders[2] !== undefined ? savedHeaders[2] : '';
    const h4Val = savedHeaders[3] !== undefined ? savedHeaders[3] : '';

    let maxSlots = 0;
    if (isCaster) {
        if (['class_heartbound', 'class_nomad', 'class_fabricator', 'class_wartouched'].includes(currentVocationFilter)) {
            maxSlots = 5; 
        } else {
            maxSlots = 9; 
        }
    }

    let theadHtml = `
        <tr class="text-[10px] text-gray-500 font-heading uppercase tracking-widest border-b-2 border-gold/40">
            <th class="py-3 text-center w-12 text-ink">Lvl</th>
            <th class="py-3 text-center w-16 text-ink">Prof.</th>
            <th class="py-3 text-left text-ink min-w-[200px]">Class Features</th>
    `;

    if (isDM) {
        theadHtml += `
            <th class="py-3 text-center w-20 text-ink"><input type="text" id="prog-h1" value="${escapeHtml(h1Val)}" placeholder="Cust 1" class="w-full bg-transparent text-center uppercase outline-none font-bold placeholder-gray-400" /></th>
            <th class="py-3 text-center w-20 text-ink"><input type="text" id="prog-h2" value="${escapeHtml(h2Val)}" placeholder="Cust 2" class="w-full bg-transparent text-center uppercase outline-none font-bold placeholder-gray-400" /></th>
            <th class="py-3 text-center w-20 text-ink"><input type="text" id="prog-h3" value="${escapeHtml(h3Val)}" placeholder="Cust 3" class="w-full bg-transparent text-center uppercase outline-none font-bold placeholder-gray-400" /></th>
        `;
        if (currentVocationFilter !== 'class_scriptweaver') {
            theadHtml += `<th class="py-3 text-center w-20 text-ink"><input type="text" id="prog-h4" value="${escapeHtml(h4Val)}" placeholder="Cust 4" class="w-full bg-transparent text-center uppercase outline-none font-bold placeholder-gray-400" /></th>`;
        }
    } else {
        if (h1Val) theadHtml += `<th class="py-3 text-center w-20 text-ink">${escapeHtml(h1Val)}</th>`;
        if (h2Val) theadHtml += `<th class="py-3 text-center w-20 text-ink">${escapeHtml(h2Val)}</th>`;
        if (h3Val) theadHtml += `<th class="py-3 text-center w-20 text-ink">${escapeHtml(h3Val)}</th>`;
        if (currentVocationFilter !== 'class_scriptweaver') {
            if (h4Val) theadHtml += `<th class="py-3 text-center w-20 text-ink">${escapeHtml(h4Val)}</th>`;
        }
    }

    if (maxSlots > 0) {
        const ordinals = ["1ST", "2ND", "3RD", "4TH", "5TH", "6TH", "7TH", "8TH", "9TH"];
        for (let s = 1; s <= maxSlots; s++) {
            theadHtml += `<th class="py-3 text-center w-10 text-ink ${s===1 ? 'border-l border-gold/20' : ''}" title="${s} Level Slots">${ordinals[s-1]}</th>`;
        }
    }

    if (currentVocationFilter === 'class_scriptweaver') {
        if (isDM) {
            theadHtml += `<th class="py-3 text-center w-20 text-ink ${maxSlots > 0 ? 'border-l border-gold/20' : ''}"><input type="text" id="prog-h4" value="${escapeHtml(h4Val)}" placeholder="Cust 4" class="w-full bg-transparent text-center uppercase outline-none font-bold placeholder-gray-400" /></th>`;
        } else {
            if (h4Val) theadHtml += `<th class="py-3 text-center w-20 text-ink ${maxSlots > 0 ? 'border-l border-gold/20' : ''}">${escapeHtml(h4Val)}</th>`;
        }
    }
    
    theadHtml += `</tr>`;
    const thead = document.getElementById('progression-thead');
    if (thead) thead.innerHTML = theadHtml;

    const tbody = document.getElementById('progression-table-body');
    let html = '';
    
    for (let i = 1; i <= 20; i++) {
        const rData = data.rows?.[i] || {};
        const profVal = rData.prof || `+${Math.ceil(i/4) + 1}`;
        const featVal = rData.features !== undefined ? rData.features : '';
        const c1Val = rData.c1 !== undefined ? rData.c1 : '';
        const c2Val = rData.c2 !== undefined ? rData.c2 : '';
        const c3Val = rData.c3 !== undefined ? rData.c3 : '';
        const c4Val = rData.c4 !== undefined ? rData.c4 : '';
        
        let tdC1 = '', tdC2 = '', tdC3 = '', tdC4 = '';
        
        if (isDM) {
            tdC1 = `<td class="py-2 px-1"><input type="text" id="prog-r${i}-c1" value="${escapeHtml(c1Val)}" class="prog-input text-gray-700 font-bold" /></td>`;
            tdC2 = `<td class="py-2 px-1"><input type="text" id="prog-r${i}-c2" value="${escapeHtml(c2Val)}" class="prog-input text-gray-700 font-bold" /></td>`;
            tdC3 = `<td class="py-2 px-1"><input type="text" id="prog-r${i}-c3" value="${escapeHtml(c3Val)}" class="prog-input text-gray-700 font-bold" /></td>`;
            
            let borderClass = currentVocationFilter === 'class_scriptweaver' && maxSlots > 0 ? 'border-l border-gold/20' : '';
            tdC4 = `<td class="py-2 px-1 ${borderClass}"><input type="text" id="prog-r${i}-c4" value="${escapeHtml(c4Val)}" class="prog-input text-gray-700 font-bold" /></td>`;
        } else {
            if (h1Val) tdC1 = `<td class="py-2 text-center text-gray-700 font-bold">${escapeHtml(c1Val)}</td>`;
            if (h2Val) tdC2 = `<td class="py-2 text-center text-gray-700 font-bold">${escapeHtml(c2Val)}</td>`;
            if (h3Val) tdC3 = `<td class="py-2 text-center text-gray-700 font-bold">${escapeHtml(c3Val)}</td>`;
            
            let borderClass = currentVocationFilter === 'class_scriptweaver' && maxSlots > 0 ? 'border-l border-gold/20' : '';
            if (h4Val) tdC4 = `<td class="py-2 text-center text-gray-700 font-bold ${borderClass}">${escapeHtml(c4Val)}</td>`;
        }

        let slotCells = '';
        if (maxSlots > 0) {
            for(let s = 1; s <= maxSlots; s++) {
                const slotVal = rData[`s${s}`] || (s===1 && i===1 ? '2' : (s===1 && i>1 ? '4' : ''));
                
                let isUnlockedNow = false;
                if (!isDM && slotVal !== '' && slotVal !== '-' && i > 1) {
                    const prevVal = data.rows?.[i-1]?.[`s${s}`];
                    if (!prevVal || prevVal === '' || prevVal === '-') isUnlockedNow = true;
                }

                let cellClass = `py-2 px-1 text-center font-bold font-heading text-gray-700 text-sm ${s===1 ? 'border-l border-gold/20' : ''}`;
                if (isUnlockedNow) cellClass += ` bg-[#e4d7c0] border border-gold/50 shadow-inner`;
                else cellClass += ` bg-transparent`;

                if (isDM) {
                    slotCells += `<td class="${cellClass}"><input type="text" id="prog-r${i}-s${s}" value="${escapeHtml(slotVal)}" class="prog-input text-gray-700 font-bold text-center w-8" placeholder="-" /></td>`;
                } else {
                    slotCells += `<td class="${cellClass}">${escapeHtml(slotVal) || '<span class="text-gray-300 font-normal">·</span>'}</td>`;
                }
            }
        }

        const rowBg = featVal.toLowerCase().includes('ability score improvement') ? 'bg-white/40' : '';

        html += `
        <tr class="border-b border-gold/20 hover:bg-black/5 transition-colors ${rowBg}">
            <td class="py-2 text-center text-blood font-bold font-heading">${i}</td>
            <td class="py-2 px-1 text-center font-bold text-gray-700">
                ${isDM ? `<input type="text" id="prog-r${i}-prof" value="${escapeHtml(profVal)}" class="prog-input text-gray-700 text-center font-bold" />` : escapeHtml(profVal)}
            </td>
            <td class="py-2 px-1 text-left text-ink align-middle">
                ${isDM ? `<input type="text" id="prog-r${i}-feat" value="${escapeHtml(featVal)}" oninput="window.refreshFeatureLinks(${i})" class="prog-input prog-input-left text-ink font-bold mb-1" placeholder="Enter features (comma separated)..." />` : ''}
                <div id="prog-r${i}-links" class="flex flex-wrap items-center pt-0.5">
                    ${window.generateFeatureLinks(featVal, currentVocationFilter, i, isCaster)}
                </div>
            </td>
            ${tdC1}
            ${tdC2}
            ${tdC3}
            ${currentVocationFilter !== 'class_scriptweaver' ? tdC4 : ''}
            ${slotCells}
            ${currentVocationFilter === 'class_scriptweaver' ? tdC4 : ''}
        </tr>`;
    }
    
    if (tbody) tbody.innerHTML = html;
    const modal = document.getElementById('progression-modal');
    if (modal) modal.classList.remove('hidden');
};

window.generateFeatureLinks = (featStr, vocId, level, isClickable = true) => {
    if (!featStr) return '';
    const features = featStr.split(',').map(f => f.trim()).filter(f => f);
    return features.map(cleanF => {
        const safeName = cleanF.replace(/'/g, "\\'").replace(/"/g, "&quot;");
        if (isClickable) {
            return `<a href="#" onclick="window.openFeatureDetail('${vocId}', ${level}, '${safeName}'); return false;" class="text-blood hover:text-red-700 underline decoration-gold/50 decoration-dashed transition-colors cursor-pointer mr-1 whitespace-nowrap leading-tight text-[13px] font-bold">${escapeHtml(cleanF)}</a>`;
        } else {
            return `<span class="text-ink font-bold mr-1 whitespace-nowrap leading-tight text-[13px]">${escapeHtml(cleanF)}</span>`;
        }
    }).join('<span class="text-gray-400 mr-2 text-[13px]">,</span>');
};

window.refreshFeatureLinks = (rowIdx) => {
    const input = document.getElementById(`prog-r${rowIdx}-feat`);
    const container = document.getElementById(`prog-r${rowIdx}-links`);
    if (input && container) {
        const voc = VOC_KEYS.find(v => v.id === currentVocationFilter);
        const isCaster = voc && ((campaignSettings?.terms?.[voc.id + '_type'] || voc.type) === 'scripts' || (campaignSettings?.terms?.[voc.id + '_type'] || voc.type) === 'both');
        container.innerHTML = window.generateFeatureLinks(input.value, currentVocationFilter, rowIdx, isCaster);
    }
};

// --- FEATURE DETAILS MODAL LOGIC ---
let currentFeatureDetail = { vocId: null, level: null, name: null };

window.openFeatureDetail = (vocId, level, featureName) => {
    currentFeatureDetail = { vocId, level, name: featureName };
    const data = progressionTablesData[vocId] || {};
    const details = (data.featureDetails && data.featureDetails[featureName]) || {};
    
    const lvlEl = document.getElementById('fd-level');
    if (lvlEl) lvlEl.innerText = level;

    const titleEl = document.getElementById('fd-title');
    if (titleEl) titleEl.innerText = featureName;

    const editTitleEl = document.getElementById('fd-edit-title');
    if (editTitleEl) editTitleEl.innerText = featureName;
    
    const mechEl = document.getElementById('fd-mechanic');
    if (mechEl) mechEl.innerText = details.mechanic || 'Class Feature';

    const ratEl = document.getElementById('fd-rating');
    if (ratEl) ratEl.innerText = details.rating || 'STANDARD';
    
    let desc = details.desc || 'No detailed mechanics have been inscribed for this feature yet.';
    
    let parsedDesc = window.parseMarkdown(desc);
    parsedDesc = parsedDesc.replace(/text-ink/g, 'text-[#e8e0cd]')
                           .replace(/text-ink\/90/g, 'text-[#d4cbb8]')
                           .replace(/border-gold\/50/g, 'border-[#885a2b]/50')
                           .replace(/border-gold/g, 'border-[#885a2b]')
                           .replace(/text-blood/g, 'text-[#c8aa71]');
    
    const descEl = document.getElementById('fd-desc');
    if (descEl) descEl.innerHTML = parsedDesc;
    
    const inMech = document.getElementById('fd-input-mechanic');
    if (inMech) inMech.value = details.mechanic || 'Class Feature';

    const inRat = document.getElementById('fd-input-rating');
    if (inRat) inRat.value = details.rating || 'STANDARD';

    const inDesc = document.getElementById('fd-input-desc');
    if (inDesc) inDesc.value = details.desc || '';
    
    const editBtn = document.getElementById('fd-edit-btn');
    if (editBtn) editBtn.classList.toggle('hidden', activeRole !== 'dm');
    
    window.toggleFeatureDetailEdit(false);
    const modal = document.getElementById('feature-detail-modal');
    if (modal) modal.classList.remove('hidden');
};

window.toggleFeatureDetailEdit = (editMode) => {
    if (editMode && activeRole !== 'dm') return;
    const viewMode = document.getElementById('fd-view-mode');
    if (viewMode) viewMode.classList.toggle('hidden', editMode);

    const editModeEl = document.getElementById('fd-edit-mode');
    if (editModeEl) editModeEl.classList.toggle('hidden', !editMode);

    const editBtn = document.getElementById('fd-edit-btn');
    if (editBtn) editBtn.classList.toggle('hidden', editMode || activeRole !== 'dm');
};

window.saveFeatureDetail = async () => {
    if (activeRole !== 'dm' || !currentFeatureDetail.vocId) {
        window.showToast("Unauthorized. Only Game Masters can perform this action.");
        return;
    }
    const vocId = currentFeatureDetail.vocId;
    const featureName = currentFeatureDetail.name;
    
    const mechanic = document.getElementById('fd-input-mechanic')?.value.trim() || '';
    const rating = document.getElementById('fd-input-rating')?.value.trim() || '';
    const desc = document.getElementById('fd-input-desc')?.value.trim() || '';
    
    if (!progressionTablesData[vocId]) progressionTablesData[vocId] = { customHeaders: ["RAGE", "DMG", "MASTERY"], rows: {} };
    if (!progressionTablesData[vocId].featureDetails) progressionTablesData[vocId].featureDetails = {};
    
    progressionTablesData[vocId].featureDetails[featureName] = { mechanic, rating, desc };
    
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'progressionTables', vocId), progressionTablesData[vocId]);
        window.showToast("Feature details saved.");
        window.openFeatureDetail(vocId, currentFeatureDetail.level, featureName);
    } catch (err) {
        console.error(err);
        window.showToast("Error saving feature details. Check database permissions.");
    }
};

window.saveProgressionTable = async () => {
    if (activeRole !== 'dm') {
        window.showToast("Unauthorized. Only Game Masters can perform this action.");
        return;
    }
    if (currentVocationFilter === 'All') return;

    window.showToast("Saving Progression...");
    
    const voc = VOC_KEYS.find(v => v.id === currentVocationFilter);
    const isCaster = voc && ((campaignSettings?.terms?.[voc.id + '_type'] || voc.type) === 'scripts' || (campaignSettings?.terms?.[voc.id + '_type'] || voc.type) === 'both');
    
    let maxSlots = 0;
    if (isCaster) {
        if (['class_heartbound', 'class_nomad', 'class_fabricator', 'class_wartouched'].includes(currentVocationFilter)) {
            maxSlots = 5; 
        } else {
            maxSlots = 9; 
        }
    }

    const safeVal = (id) => {
        const el = document.getElementById(id);
        return el ? el.value.trim() : '';
    };

    const data = {
        customHeaders: [
            safeVal('prog-h1'),
            safeVal('prog-h2'),
            safeVal('prog-h3'),
            safeVal('prog-h4')
        ],
        rows: {},
        featureDetails: progressionTablesData[currentVocationFilter]?.featureDetails || {}, 
        updatedAt: Date.now()
    };
    
    for (let i = 1; i <= 20; i++) {
        data.rows[i] = {
            prof: safeVal(`prog-r${i}-prof`),
            features: safeVal(`prog-r${i}-feat`),
            c1: safeVal(`prog-r${i}-c1`),
            c2: safeVal(`prog-r${i}-c2`),
            c3: safeVal(`prog-r${i}-c3`),
            c4: safeVal(`prog-r${i}-c4`)
        };
        
        if (maxSlots > 0) {
            for(let s = 1; s <= maxSlots; s++) {
                data.rows[i][`s${s}`] = safeVal(`prog-r${i}-s${s}`);
            }
        }
    }
    
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'progressionTables', currentVocationFilter), data);
        window.showToast("Progression Table Saved!");
        const modal = document.getElementById('progression-modal');
        if (modal) modal.classList.add('hidden');
    } catch (e) {
        console.error(e);
        window.showToast("Failed to save table. Check database permissions.");
    }
};

// --- COMPENDIUM IMPORT & UPDATES ---
window.openImportModal = async () => {
    if (activeRole !== 'dm' && !adminModeActive) return;
    const modal = document.getElementById('import-modal');
    if (modal) modal.classList.remove('hidden');

    const loader = document.getElementById('import-loading');
    if (loader) loader.classList.remove('hidden');

    const grid = document.getElementById('import-packs-grid');
    if (grid) grid.innerHTML = '';

    try {
        const pubSnap = await getDocs(collection(db, 'artifacts', 'global_codex', 'public', 'data', 'scriptPacks'));
        const privSnap = await getDocs(collection(db, 'artifacts', 'global_codex', 'users', currentUser.uid, 'scriptPacks'));
        
        allFetchedPacks = [
            ...pubSnap.docs.map(d => ({id: d.id, isPrivate: false, ...d.data()})),
            ...privSnap.docs.map(d => ({id: d.id, isPrivate: true, ...d.data()}))
        ];

        if (loader) loader.classList.add('hidden');

        if (!grid) return;

        if (allFetchedPacks.length === 0) {
            grid.innerHTML = `<div class="col-span-full py-8 text-center"><p class="text-gray-400 font-serif italic">No packs found in the archives. Be the first to publish one!</p></div>`;
            return;
        }

        grid.innerHTML = allFetchedPacks.map(pack => `
            <div class="import-card bg-black/60 relative flex flex-col h-full ${pack.isDeleted ? 'opacity-70 grayscale' : ''}" onclick="window.openPackDetails('${pack.id}')">
                ${pack.isDeleted ? '<div class="absolute top-2 left-2 bg-red-900 text-white px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-md z-10">Archived</div>' : (pack.isSystemPack ? '<div class="absolute top-2 left-2 bg-gold text-black px-2 py-0.5 rounded text-[8px] font-bold uppercase tracking-widest font-heading shadow-md z-10"><i class="fa-solid fa-crown mr-1"></i>System Pack</div>' : '')}
                ${pack.isPrivate ? '<div class="absolute top-2 right-2 text-gray-500" title="Private Pack"><i class="fa-solid fa-lock text-xs"></i></div>' : '<div class="absolute top-2 right-2 text-indigo-400" title="Public Pack"><i class="fa-solid fa-globe text-xs"></i></div>'}
                <i class="${pack.icon || 'fa-solid fa-book-journal-whills'} text-3xl mb-3 ${pack.isDeleted ? 'text-gray-500' : 'text-gold'} shrink-0"></i>
                <h3 class="font-heading text-sm font-bold text-white uppercase mb-1 drop-shadow-md shrink-0">${pack.name}</h3>
                <p class="text-xs text-gray-400 mb-3 line-clamp-3 font-serif shrink-0">${pack.description || 'No description provided.'}</p>
                
                <div class="mt-auto pt-2 text-left w-full">
                    <p class="text-[8px] font-heading font-bold text-gray-500 uppercase tracking-widest mb-1">Included Archives:</p>
                    <div class="flex flex-wrap gap-1 mb-3">${getIncludedArchivesHTML(pack)}</div>
                    <div class="border-t border-gray-700 pt-2 flex justify-between items-center">
                        <span class="text-[9px] text-gold font-bold uppercase tracking-widest">v${pack.version || 1} • Records: ${(pack.scripts || []).length}</span>
                        <span class="text-[9px] text-gray-500 font-bold uppercase tracking-widest flex items-center gap-1" title="Times Downloaded"><i class="fa-solid fa-download text-[8px]"></i>${pack.downloads || 0}</span>
                    </div>
                </div>
            </div>
        `).join('');

    } catch (err) {
        console.error(err);
        if (loader) loader.classList.add('hidden');
        if (grid) grid.innerHTML = `<div class="col-span-full py-8 text-center text-red-500 text-sm">Failed to load the archives.</div>`;
    }
};

window.closeImportModal = () => {
    const modal = document.getElementById('import-modal');
    if (modal) modal.classList.add('hidden');
};

window.openPackDetails = (id) => {
    currentViewingPack = allFetchedPacks.find(p => p.id === id);
    if (!currentViewingPack) return;
    
    const titleEl = document.getElementById('pd-title');
    if (titleEl) {
        if (currentViewingPack.isDeleted) {
            titleEl.innerHTML = `${currentViewingPack.name} <span class="text-[10px] bg-red-900 text-white px-2 py-1 rounded ml-2 align-middle shadow-md tracking-widest">ARCHIVED</span>`;
        } else {
            titleEl.innerText = currentViewingPack.name;
        }
    }
    
    const authorEl = document.getElementById('pd-author');
    if (authorEl) authorEl.innerText = `By ${currentViewingPack.authorName}`;

    const verEl = document.getElementById('pd-version');
    if (verEl) verEl.innerText = `v${currentViewingPack.version || 1}`;

    const dlEl = document.getElementById('pd-downloads');
    if (dlEl) dlEl.innerHTML = `<i class="fa-solid fa-download mr-1"></i>${currentViewingPack.downloads || 0}`;

    const descEl = document.getElementById('pd-desc');
    if (descEl) descEl.innerText = currentViewingPack.description || 'No description provided.';

    const notesEl = document.getElementById('pd-notes');
    if (notesEl) notesEl.innerText = currentViewingPack.updateNotes || 'Initial publication.';
    
    const archivesContainer = document.getElementById('pd-included-archives');
    if (archivesContainer) archivesContainer.innerHTML = getIncludedArchivesHTML(currentViewingPack);

    const isAdmin = currentViewingPack.authorId === currentUser.uid;
    const adminPanel = document.getElementById('pd-admin-panel');
    
    if (isAdmin || adminModeActive) {
        if (adminPanel) adminPanel.classList.remove('hidden');
        
        const isArchived = currentViewingPack.isDeleted;
        
        const updateBtn = document.getElementById('pd-btn-update');
        const archiveBtn = document.getElementById('pd-btn-archive');
        const unarchiveBtn = document.getElementById('pd-btn-unarchive');
        const permDelBtn = document.getElementById('pd-admin-perm-delete');
        
        if (updateBtn) updateBtn.classList.toggle('hidden', isArchived);
        if (archiveBtn) archiveBtn.classList.toggle('hidden', isArchived);
        if (unarchiveBtn) unarchiveBtn.classList.toggle('hidden', !isArchived);
        if (permDelBtn) permDelBtn.classList.remove('hidden');
    } else {
        if (adminPanel) adminPanel.classList.add('hidden');
    }

    const modal = document.getElementById('pack-details-modal');
    if (modal) modal.classList.remove('hidden');
    
    const pathArgs = currentViewingPack.isPrivate
        ? ['artifacts', 'global_codex', 'users', currentViewingPack.authorId, 'scriptPacks', id, 'messages']
        : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', id, 'messages'];

    if (packMessagesUnsubscribe) packMessagesUnsubscribe();
    packMessagesUnsubscribe = onSnapshot(collection(db, ...pathArgs), (snap) => {
        const msgs = snap.docs.map(d => ({id: d.id, ...d.data()})).sort((a,b) => a.timestamp - b.timestamp);
        const container = document.getElementById('pd-messages-container');
        if (!container) return;
        
        if (msgs.length === 0) {
            container.innerHTML = `<div class="text-center py-4 text-xs italic text-gray-500">No messages yet. Start the discussion!</div>`;
        } else {
            container.innerHTML = msgs.map(m => {
                const deleteBtn = adminModeActive ? `<button onclick="window.deletePackMessage('${m.id}')" class="text-gray-600 hover:text-red-500 transition-colors ml-2" title="Delete Message"><i class="fa-solid fa-trash-can"></i></button>` : '';
                return `
                <div class="p-3 bg-black/40 rounded border border-gray-700 relative group">
                    <div class="flex justify-between items-start text-[10px] font-heading mb-1 border-b border-gray-700 pb-1">
                        <span class="${m.authorId === currentViewingPack.authorId ? 'text-indigo-400' : 'text-gold'} font-bold uppercase">${m.authorName} ${m.authorId === currentViewingPack.authorId ? '<i class="fa-solid fa-crown ml-1" title="Pack Author"></i>' : ''}</span>
                        <div class="flex items-center">
                            <span class="text-gray-500">${new Date(m.timestamp).toLocaleDateString()}</span>
                            ${deleteBtn}
                        </div>
                    </div>
                    <p class="text-sm font-serif text-gray-300 break-words mt-2">${m.text}</p>
                </div>
                `;
            }).join('');
            container.scrollTop = container.scrollHeight;
        }
    });
};

window.closePackDetails = () => {
    const modal = document.getElementById('pack-details-modal');
    if (modal) modal.classList.add('hidden');
    if (packMessagesUnsubscribe) { packMessagesUnsubscribe(); packMessagesUnsubscribe = null; }
    currentViewingPack = null;
};

window.postPackMessage = async () => {
    const input = document.getElementById('pd-new-message');
    const text = input ? input.value.trim() : '';
    if (!text || !currentViewingPack || !currentUser || currentUser.username === 'Guest Traveler') return;
    
    if (input) input.value = '';
    
    const pathArgs = currentViewingPack.isPrivate
        ? ['artifacts', 'global_codex', 'users', currentViewingPack.authorId, 'scriptPacks', currentViewingPack.id, 'messages']
        : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', currentViewingPack.id, 'messages'];
        
    try {
        await addDoc(collection(db, ...pathArgs), {
            text: text, authorId: currentUser.uid, authorName: currentUser.username, timestamp: Date.now()
        });
    } catch (err) {
        console.error("Failed to post message", err);
        window.showToast("Failed to send message.");
    }
};

window.deletePackMessage = async (msgId) => {
    if (!currentViewingPack || !adminModeActive) return;
    window.customConfirm("Erase this message from the archives?", async (confirmed) => {
        if(!confirmed) return;
        const pathArgs = currentViewingPack.isPrivate
            ? ['artifacts', 'global_codex', 'users', currentViewingPack.authorId, 'scriptPacks', currentViewingPack.id, 'messages', msgId]
            : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', currentViewingPack.id, 'messages', msgId];
            
        try {
            await deleteDoc(doc(db, ...pathArgs));
            window.showToast("Message erased.");
        } catch(e) {
            console.error("Failed to delete message", e);
            window.showToast("Failed to erase message.");
        }
    });
};

window.confirmImportPack = () => {
    if (!currentViewingPack || activeRole !== 'dm') return;
    window.customConfirm(`Are you sure you want to inject "${currentViewingPack.name}" into your current Codex?`, async (confirmed) => {
        if (!confirmed) return;
        
        window.showToast("Initializing Compendium...");
        window.closePackDetails();
        window.closeImportModal();
        
        try {
            const batch = writeBatch(db);
            
            const injectData = (dataArr, colPath) => {
                if (!dataArr || !Array.isArray(dataArr)) return;
                dataArr.forEach(item => {
                    const origId = item._originalId;
                    delete item._originalId;
                    
                    let docRef;
                    if (origId === '_lineage_config' || origId?.startsWith('class_')) {
                        docRef = doc(db, ...colPath, origId);
                    } else {
                        docRef = doc(collection(db, ...colPath));
                    }
                    batch.set(docRef, { ...item, importedAt: Date.now() }, { merge: true });
                });
            };

            injectData(currentViewingPack.scripts, ['artifacts', appId, 'public', 'data', DB_COLLECTION]);
            injectData(currentViewingPack.landmarks, ['artifacts', appId, 'public', 'data', 'landmarks']);
            injectData(currentViewingPack.archivistLibrary, ['artifacts', appId, 'public', 'data', `archivistLibrary_${appId}`]);
            injectData(currentViewingPack.backgrounds, ['artifacts', appId, 'public', 'data', `handbookBackgrounds_${appId}`]);
            injectData(currentViewingPack.worldlore, ['artifacts', appId, 'public', 'data', 'loreSections_worldlore']);
            
            if (currentViewingPack.worldloreConfig) {
                batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'loreConfig', 'loreHeader_worldlore'), currentViewingPack.worldloreConfig, {merge:true});
            }

            injectData(currentViewingPack.bestiary, ['artifacts', appId, 'public', 'data', 'characters']);
            injectData(currentViewingPack.npcs, ['artifacts', appId, 'public', 'data', 'characters']);
            injectData(currentViewingPack.vocations, ['artifacts', appId, 'public', 'data', `handbookVocations_${appId}`]);
            injectData(currentViewingPack.subvocations, ['artifacts', appId, 'public', 'data', `handbookVocations_${appId}`]);
            injectData(currentViewingPack.lineages, ['artifacts', appId, 'public', 'data', `handbookLineages_${appId}`]);
            injectData(currentViewingPack.howtoplay, ['artifacts', appId, 'public', 'data', 'manualSections_howtoplay']);
            
            if (currentViewingPack.howtoplayConfig) {
                batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'manualConfig', 'header_howtoplay'), currentViewingPack.howtoplayConfig, {merge:true});
            }

            injectData(currentViewingPack.gearArtifacts, ['artifacts', appId, 'public', 'data', 'gearArtifacts']);
            injectData(currentViewingPack.custodiansAthenaeum, ['artifacts', appId, 'public', 'data', `custodiansAthenaeum_${appId}`]);
            
            if (currentViewingPack.custodiansAthenaeumConfig) {
                batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'manualConfig', 'header_custodians_athenaeum'), currentViewingPack.custodiansAthenaeumConfig, {merge:true});
            }

            injectData(currentViewingPack.progressionTables, ['artifacts', appId, 'public', 'data', 'progressionTables']);

            if (currentViewingPack.maps && currentViewingPack.maps.length > 0) {
                const currentMaps = packData.partyCache?.maps || [];
                const mergedMaps = [...currentMaps, ...currentViewingPack.maps];
                batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'backpacks', 'party-cache'), { maps: mergedMaps }, { merge: true });
            }

            const pathArgs = currentViewingPack.isPrivate 
                ? ['artifacts', 'global_codex', 'users', currentViewingPack.authorId, 'scriptPacks', currentViewingPack.id]
                : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', currentViewingPack.id];
            
            const currentDownloads = currentViewingPack.downloads || 0;
            batch.update(doc(db, ...pathArgs), { downloads: currentDownloads + 1 });

            await batch.commit();
            window.showToast("Pack injected successfully!");
        } catch (e) {
            console.error(e);
            window.showToast("Error during import.");
        }
    });
};

window.openUpdatePackModal = () => {
    if (!currentViewingPack) return;
    
    const inName = document.getElementById('pack-update-name');
    if (inName) inName.value = currentViewingPack.name || '';

    const inDesc = document.getElementById('pack-update-desc');
    if (inDesc) inDesc.value = currentViewingPack.description || '';

    const inNotes = document.getElementById('pack-update-notes');
    if (inNotes) inNotes.value = '';
    
    const currentIcon = currentViewingPack.icon || 'fa-solid fa-book-journal-whills';
    const selIcon = document.getElementById('pack-update-selected-icon');
    if (selIcon) selIcon.value = currentIcon;
    
    document.querySelectorAll('#pack-update-icon-selectors .icon-selector-btn').forEach(b => {
        if(b.dataset.icon === currentIcon) {
            b.classList.add('active');
        } else {
            b.classList.remove('active');
        }
    });

    const setChecked = (id, arr) => {
        const el = document.getElementById(id);
        if (el) el.checked = arr && arr.length > 0;
    };
    setChecked('upd-inc-scripts', currentViewingPack.scripts);
    setChecked('upd-inc-vocations', currentViewingPack.vocations);
    setChecked('upd-inc-subvocations', currentViewingPack.subvocations);
    setChecked('upd-inc-lineages', currentViewingPack.lineages);
    setChecked('upd-inc-backgrounds', currentViewingPack.backgrounds);
    setChecked('upd-inc-bestiary', currentViewingPack.bestiary);
    setChecked('upd-inc-npcs', currentViewingPack.npcs);
    setChecked('upd-inc-gear', currentViewingPack.gearArtifacts);
    setChecked('upd-inc-worldlore', currentViewingPack.worldlore);
    setChecked('upd-inc-howtoplay', currentViewingPack.howtoplay);
    setChecked('upd-inc-archlibrary', currentViewingPack.archivistLibrary);
    setChecked('upd-inc-custodians', currentViewingPack.custodiansAthenaeum);
    setChecked('upd-inc-maps', currentViewingPack.maps);
    setChecked('upd-inc-landmarks', currentViewingPack.landmarks);
    
    const modal = document.getElementById('pack-update-modal');
    if (modal) modal.classList.remove('hidden');
};

const getCheckedPackData = (prefix) => {
    const isChecked = (p) => {
        const el = document.getElementById(`${prefix}${p}`);
        return el ? el.checked : false;
    };

    return {
        scripts: isChecked('scripts') ? cleanArray(packData.scripts) : [],
        vocations: isChecked('vocations') ? cleanArray(packData.vocations) : [],
        subvocations: isChecked('subvocations') ? cleanArray(packData.vocations) : [],
        progressionTables: isChecked('vocations') ? cleanArray(packData.progressionTables) : [],
        lineages: isChecked('lineages') ? cleanArray(packData.lineages) : [],
        backgrounds: isChecked('backgrounds') ? cleanArray(packData.backgrounds) : [],
        bestiary: isChecked('bestiary') ? cleanArray(packData.bestiary) : [],
        npcs: isChecked('npcs') ? cleanArray(packData.npcs) : [],
        gearArtifacts: isChecked('gear') ? cleanArray(packData.gearArtifacts) : [],
        worldlore: isChecked('worldlore') ? cleanArray(packData.worldlore) : [],
        worldloreConfig: isChecked('worldlore') ? (packData.worldloreConfig || null) : null,
        howtoplay: isChecked('howtoplay') ? cleanArray(packData.howtoplay) : [],
        howtoplayConfig: isChecked('howtoplay') ? (packData.howtoplayConfig || null) : null,
        archivistLibrary: isChecked('archlibrary') ? cleanArray(packData.archivistLibrary) : [],
        custodiansAthenaeum: isChecked('custodians') ? cleanArray(packData.custodiansAthenaeum) : [],
        custodiansAthenaeumConfig: isChecked('custodians') ? (packData.custodiansAthenaeumConfig || null) : null,
        maps: isChecked('maps') ? (packData.partyCache?.maps || []) : [],
        landmarks: isChecked('landmarks') ? cleanArray(packData.landmarks) : []
    };
};

window.executePackUpdate = async () => {
    if (!currentViewingPack || activeRole !== 'dm') {
        window.showToast("Unauthorized.");
        return;
    }
    
    const name = document.getElementById('pack-update-name')?.value.trim() || currentViewingPack.name;
    const desc = document.getElementById('pack-update-desc')?.value.trim() || '';
    const notes = document.getElementById('pack-update-notes')?.value.trim() || 'Minor updates and script adjustments.';
    const icon = document.getElementById('pack-update-selected-icon')?.value || currentViewingPack.icon;
    
    if (name.toLowerCase() !== currentViewingPack.name.toLowerCase()) {
        window.showToast("Verifying name uniqueness...");
        try {
            const pubSnap = await getDocs(collection(db, 'artifacts', 'global_codex', 'public', 'data', 'scriptPacks'));
            const privSnap = await getDocs(collection(db, 'artifacts', 'global_codex', 'users', currentUser.uid, 'scriptPacks'));
            const existingNames = [
                ...pubSnap.docs.map(d => d.data().name.toLowerCase()),
                ...privSnap.docs.map(d => d.data().name.toLowerCase())
            ];
            if (existingNames.includes(name.toLowerCase())) {
                window.showToast("A Shared World with this name already exists. Please choose a unique name.");
                return;
            }
        } catch(e) {
            console.error(e);
            return window.showToast("Failed to verify name uniqueness.");
        }
    }

    const newVersion = (currentViewingPack.version || 1) + 1;
    
    const pathArgs = currentViewingPack.isPrivate 
        ? ['artifacts', 'global_codex', 'users', currentUser.uid, 'scriptPacks', currentViewingPack.id]
        : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', currentViewingPack.id];
        
    window.showToast("Pushing update...");
    const modal = document.getElementById('pack-update-modal');
    if (modal) modal.classList.add('hidden');
    
    const dynamicData = getCheckedPackData('upd-inc-');

    try {
        await updateDoc(doc(db, ...pathArgs), {
            name: name,
            description: desc,
            icon: icon,
            version: newVersion,
            updateNotes: notes,
            updatedAt: Date.now(),
            ...dynamicData
        });
        window.showToast(`Pack updated to v${newVersion}!`);
        window.closePackDetails();
        window.openImportModal();
    } catch (e) {
        console.error(e);
        window.showToast("Failed to update pack.");
    }
};

window.deleteCurrentPack = (permanent = false) => {
    if (!currentViewingPack || (currentViewingPack.authorId !== currentUser.uid && !adminModeActive)) {
         window.showToast("Unauthorized to delete this pack.");
         return;
    }
    
    if (permanent) {
        window.customConfirm("Are you sure you want to permanently delete this pack? This cannot be undone.", async (confirmed) => {
            if (!confirmed) return;
            const pathArgs = currentViewingPack.isPrivate 
                ? ['artifacts', 'global_codex', 'users', currentViewingPack.authorId, 'scriptPacks', currentViewingPack.id]
                : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', currentViewingPack.id];
            try {
                await deleteDoc(doc(db, ...pathArgs));
                window.showToast("Pack permanently deleted.");
                window.closePackDetails();
                if (window.openImportModal) window.openImportModal();
                if (window.openPacksModal) window.openPacksModal();
            } catch (e) {
                console.error(e);
                window.showToast("Failed to delete pack.");
            }
        });
        return;
    }
    
    window.customConfirm("Archive this pack? It will no longer receive updates, but existing campaigns will keep their records.", async (confirmed) => {
        if (!confirmed) return;
        
        const pathArgs = currentViewingPack.isPrivate 
            ? ['artifacts', 'global_codex', 'users', currentUser.uid, 'scriptPacks', currentViewingPack.id]
            : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', currentViewingPack.id];
            
        try {
            await updateDoc(doc(db, ...pathArgs), {
                isDeleted: true,
                updateNotes: 'Pack archived by author. No longer receiving updates.',
                updatedAt: Date.now()
            });
            window.showToast("Pack archived.");
            window.closePackDetails();
            if (window.openImportModal) window.openImportModal();
            if (window.openPacksModal) window.openPacksModal();
        } catch (e) {
            console.error(e);
            window.showToast("Failed to archive pack.");
        }
    });
};

window.unarchiveCurrentPack = () => {
    if (!currentViewingPack || (currentViewingPack.authorId !== currentUser.uid && !adminModeActive)) {
        window.showToast("Unauthorized to unarchive this pack.");
        return;
    }
    
    window.customConfirm("Unarchive this pack? It will be visible and updateable again.", async (confirmed) => {
        if (!confirmed) return;
        
        const pathArgs = currentViewingPack.isPrivate 
            ? ['artifacts', 'global_codex', 'users', currentViewingPack.authorId, 'scriptPacks', currentViewingPack.id]
            : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', currentViewingPack.id];
            
        try {
            await updateDoc(doc(db, ...pathArgs), {
                isDeleted: false,
                updateNotes: 'Pack unarchived by author.',
                updatedAt: Date.now()
            });
            window.showToast("Pack restored.");
            window.closePackDetails();
            if (window.openImportModal) window.openImportModal();
            if (window.openPacksModal) window.openPacksModal();
        } catch (e) {
            console.error(e);
            window.showToast("Failed to unarchive pack.");
        }
    });
};

window.executeAdminDelete = async () => {
    if (!window.pendingAdminDelete) return;
    const { type, id, name, targetUserId, isPrivate } = window.pendingAdminDelete;
    const reasonInput = document.getElementById('admin-del-reason');
    const reason = reasonInput ? reasonInput.value.trim() : '';
    
    const promptModal = document.getElementById('admin-delete-prompt-modal');
    if (promptModal) promptModal.classList.add('hidden');
    window.showToast("Executing Admin Override...");

    try {
        if (reason && targetUserId) {
            await updateDoc(doc(db, 'users', targetUserId), {
                notifications: arrayUnion({
                    type: type === 'campaign' ? 'Realm Deleted' : 'Pack Deleted',
                    itemName: name,
                    message: reason,
                    timestamp: Date.now()
                })
            });
        }

        if (type === 'pack') {
            const pathArgs = isPrivate 
                ? ['artifacts', 'global_codex', 'users', targetUserId, 'scriptPacks', id]
                : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', id];
            await deleteDoc(doc(db, ...pathArgs));
            window.showToast("Pack permanently obliterated.");
            window.closePackDetails();
            window.openImportModal();
        }
    } catch (err) {
        console.error(err);
        window.showToast("Admin action failed.");
    }
    window.pendingAdminDelete = null;
};

window.openCreatePackModal = () => {
    if (activeRole !== 'dm' && !adminModeActive) return;
    if (getTotalItems(packData) === 0) return window.showToast("No records to bundle! Inscribe some first.");
    
    const pName = document.getElementById('pack-name');
    if (pName) pName.value = '';

    const pDesc = document.getElementById('pack-desc');
    if (pDesc) pDesc.value = '';

    const pVis = document.getElementById('pack-vis');
    if (pVis) pVis.value = adminModeActive ? 'public' : 'private';
    
    const adminNotice = document.getElementById('admin-pack-notice');
    if (adminNotice) adminNotice.classList.toggle('hidden', !adminModeActive);

    // Check all by default on new pack
    const prefixes = ['scripts', 'vocations', 'subvocations', 'lineages', 'backgrounds', 'bestiary', 'npcs', 'gear', 'worldlore', 'howtoplay', 'archlibrary', 'custodians', 'maps', 'landmarks'];
    prefixes.forEach(p => {
        const el = document.getElementById(`inc-${p}`);
        if (el) el.checked = true;
    });

    const modal = document.getElementById('create-pack-modal');
    if (modal) modal.classList.remove('hidden');
};

window.savePack = async () => {
    if (activeRole !== 'dm' && !adminModeActive) {
        window.showToast("Unauthorized. Only Game Masters can perform this action.");
        return;
    }
    if (getTotalItems(packData) === 0) return window.showToast("Codex is empty.");
    
    const name = document.getElementById('pack-name')?.value.trim() || '';
    const desc = document.getElementById('pack-desc')?.value.trim() || '';
    const vis = document.getElementById('pack-vis')?.value || 'private';
    const icon = document.getElementById('pack-selected-icon')?.value || 'fa-solid fa-book-journal-whills';
    
    if (!name) return window.showToast("A pack name is required.");
    
    window.showToast("Verifying uniqueness...");
    try {
        const pubSnap = await getDocs(collection(db, 'artifacts', 'global_codex', 'public', 'data', 'scriptPacks'));
        const privSnap = await getDocs(collection(db, 'artifacts', 'global_codex', 'users', currentUser.uid, 'scriptPacks'));
        const existingNames = [
            ...pubSnap.docs.map(d => d.data().name.toLowerCase()),
            ...privSnap.docs.map(d => d.data().name.toLowerCase())
        ];
        if (existingNames.includes(name.toLowerCase())) {
            window.showToast("A Shared World with this name already exists. Please choose a unique name to distinguish your custom archive.");
            return;
        }
    } catch(e) {
        console.error(e);
        return window.showToast("Failed to verify name uniqueness.");
    }

    window.showToast("Publishing bundle...");
    const modal = document.getElementById('create-pack-modal');
    if (modal) modal.classList.add('hidden');

    const dynamicData = getCheckedPackData('inc-');

    const payload = {
        name: name,
        description: desc,
        visibility: vis,
        icon: icon,
        version: 1,
        downloads: 0,
        updateNotes: 'Initial publication.',
        authorId: currentUser.uid,
        authorEmail: currentUser.email || '',
        authorName: currentUser.username || (adminModeActive ? 'Chronicles Admin' : 'Unknown DM'),
        isSystemPack: adminModeActive,
        createdAt: Date.now(),
        ...dynamicData
    };

    try {
        if (vis === 'public' || adminModeActive) {
            await addDoc(collection(db, 'artifacts', 'global_codex', 'public', 'data', 'scriptPacks'), payload);
        } else {
            await addDoc(collection(db, 'artifacts', 'global_codex', 'users', currentUser.uid, 'scriptPacks'), payload);
        }
        window.showToast(adminModeActive ? "System Pack published permanently to Global Archives!" : "Pack published to the archives!");
    } catch (err) {
        console.error(err);
        window.showToast("Failed to publish pack.");
    }
};

// --- AUTH & LISTENERS INITIALIZATION ---
const initApp = () => {
    setupScrolls();

    onAuthStateChanged(auth, async (u) => {
        if (!u) {
            // Fallback for preview environments or unauthenticated demo sessions
            if (isPreviewEnv || appId === "demo_campaign") {
                currentUser = { uid: "guest_demo", username: "Guest Traveler", role: "player" };
                activeRole = "player";
                const userDisp = document.getElementById('user-display-name');
                if (userDisp) userDisp.innerText = currentUser.username;

                const initLoad = document.getElementById('initial-loading');
                if (initLoad) initLoad.classList.add('hidden');

                const dashScreen = document.getElementById('dashboard-screen');
                if (dashScreen) dashScreen.classList.remove('hidden');

                window.renderScriptTypeSelect();
                window.renderVocationTabs();
                window.renderLevelTabs();
                window.setLevelFilter(currentLevelFilter);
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
                    if (u.email === 'admin@chronicles.com') currentUser.__admin = true; // site owner counts as DM
                } else {
                    currentUser = { uid: u.uid, username: u.displayName || 'Traveler', role: 'player' };
                }
            }

            activeRole = await (async () => { try { if (currentUser.__admin) return 'dm'; const c = await getDoc(doc(db, 'campaigns', appId)); return (c.exists() && (c.data().dmId === currentUser.uid || (c.data().coDmIds || []).includes(currentUser.uid))) ? 'dm' : 'player'; } catch (e) { return 'player'; } })(); // DM is per-campaign: the realm's creator (or co-DM)
            adminModeActive = (currentUser.email === ADMIN_OWNER_EMAIL);

            if (appId !== "demo_campaign") {
                const campDoc = await getDoc(doc(db, 'campaigns', appId));
                if (campDoc.exists() && campDoc.data().name) {
                    const titleEl = document.getElementById('main-campaign-title-label');
                    if (titleEl && titleEl.innerText === 'Records Codex') titleEl.innerText = `${campDoc.data().name} Codex`;
                    document.title = `${campDoc.data().name} - Scripts`;
                }
            }

            const userDisp = document.getElementById('user-display-name');
            if (userDisp) userDisp.innerText = currentUser.username;
            
            const isDM = activeRole === 'dm';
            
            // Toggle the unified DM Tools dropdown container
            const dmTools = document.getElementById('dm-tools-container');
            if (dmTools) dmTools.classList.toggle('hidden', !isDM);
            
            const exportPdfBtn = document.getElementById('btn-export-pdf');
            if (exportPdfBtn) exportPdfBtn.classList.toggle('hidden', !(isDM || adminModeActive));

            document.getElementById('btn-campaign-settings')?.classList.toggle('hidden', !isDM);
            document.getElementById('btn-edit-definitions')?.classList.toggle('hidden', !isDM);

            const initLoad = document.getElementById('initial-loading');
            if (initLoad) initLoad.classList.add('hidden');

            const dashScreen = document.getElementById('dashboard-screen');
            if (dashScreen) dashScreen.classList.remove('hidden');

            window.renderScriptTypeSelect();
            window.renderVocationTabs();
            window.renderLevelTabs();
            window.setLevelFilter(currentLevelFilter);
            
            const trackCol = (key, path) => {
                onSnapshot(collection(db, ...path), snap => {
                    packData[key] = snap.docs.map(d => ({id: d.id, ...d.data()}));
                    if (key === 'gearArtifacts') materialComponents = packData.gearArtifacts.filter(i => i.visibility === 'public' && i.type === 'Material Component'); window.renderScripts?.();
                    if (key === 'vocations') vocationsData = packData.vocations;
                });
            };
            
            const trackDoc = (key, path) => {
                onSnapshot(doc(db, ...path), d => {
                    packData[key] = d.exists() ? d.data() : null;
                });
            };

            onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'settings'), (docSnap) => {
                if (docSnap.exists()) {
                    campaignSettings = docSnap.data();
                    const safeSet = (id, val) => { 
                        const el = document.getElementById(id); 
                        if (el && val) {
                            if (el.tagName === 'INPUT') el.value = val;
                            else el.innerText = val; 
                        }
                    };
                    const t = campaignSettings.terms || {};
                    
                    safeSet('nav-party', t.nav_party);
                    safeSet('nav-npcs', t.nav_npcs);
                    safeSet('nav-beasts', t.nav_beasts);
                    safeSet('nav-backpack', t.nav_backpack);
                    safeSet('nav-handbook', t.nav_handbook);
                    safeSet('nav-graveyard', t.nav_graveyard);
                    
                    safeSet('type-toggle-all', t.nav_all_records);
                    safeSet('type-toggle-features', t.nav_features);
                    safeSet('type-toggle-scriptcasting', t.nav_scripts);

                    const titleEl = document.getElementById('main-campaign-title-label');
                    if (titleEl) titleEl.innerText = t.book_scriptcodex || 'Records Codex';
                    
                    window.applyCodexMode(t.codex_mode);
                    window.renderScriptTypeSelect();
                    window.renderVocationTabs();
                    window.setLevelFilter(currentLevelFilter);
                }
                window.checkNewCampaignOnboarding(isDM);
            }, (err) => console.error("Terminology Sync Error:", err));

            onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'campaignConfig', 'codexDefinitions'), (docSnap) => {
                if (docSnap.exists()) customDefinitions = docSnap.data().text;
                else customDefinitions = null;
                window.renderDefinitions();
            }, (err) => console.error("Definitions Sync Error:", err));

            onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION), (snap) => {
                packData.scripts = snap.docs.map(d => ({id: d.id, ...d.data()}));
                scripts = packData.scripts.sort((a,b) => (a.name > b.name ? 1 : -1));
                window.renderScripts();

                const targetScriptId = new URLSearchParams(window.location.search).get('targetScript');
                if (targetScriptId && !window.targetScriptOpened) {
                    setTimeout(() => window.viewScript(targetScriptId), 200); 
                    window.targetScriptOpened = true; 
                }
                window.checkNewCampaignOnboarding(isDM);
            }, (err) => console.error("Script Sync Error:", err));

            onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'characters'), (snap) => {
                const allChars = snap.docs.map(d => ({id: d.id, ...d.data()}));
                packData.bestiary = allChars.filter(c => c.type === 'BEAST');
                packData.npcs = allChars.filter(c => c.type === 'NPC');
                characters = allChars;
            });

            onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'progressionTables'), (snap) => {
                packData.progressionTables = snap.docs.map(d => ({id: d.id, ...d.data()}));
                snap.docs.forEach(d => {
                    progressionTablesData[d.id] = d.data();
                });
            });

            trackCol('landmarks', ['artifacts', appId, 'public', 'data', 'landmarks']);
            trackCol('archivistLibrary', ['artifacts', appId, 'public', 'data', `archivistLibrary_${appId}`]);
            trackCol('backgrounds', ['artifacts', appId, 'public', 'data', `handbookBackgrounds_${appId}`]);
            trackCol('worldlore', ['artifacts', appId, 'public', 'data', 'loreSections_worldlore']);
            trackCol('lineages', ['artifacts', appId, 'public', 'data', `handbookLineages_${appId}`]);
            trackCol('howtoplay', ['artifacts', appId, 'public', 'data', 'manualSections_howtoplay']);
            trackCol('gearArtifacts', ['artifacts', appId, 'public', 'data', 'gearArtifacts']);
            trackCol('custodiansAthenaeum', ['artifacts', appId, 'public', 'data', `custodiansAthenaeum_${appId}`]);
            trackCol('vocations', ['artifacts', appId, 'public', 'data', `handbookVocations_${appId}`]);

            trackDoc('worldloreConfig', ['artifacts', appId, 'public', 'data', 'loreConfig', 'loreHeader_worldlore']);
            trackDoc('howtoplayConfig', ['artifacts', appId, 'public', 'data', 'manualConfig', 'header_howtoplay']);
            trackDoc('custodiansAthenaeumConfig', ['artifacts', appId, 'public', 'data', 'manualConfig', 'header_custodians_athenaeum']);
            trackDoc('partyCache', ['artifacts', appId, 'public', 'data', 'backpacks', 'party-cache']);

        } catch (error) {
            console.error(error);
            const initLoad = document.getElementById('initial-loading');
            if (initLoad) initLoad.innerHTML = `<h2 class="font-heading text-2xl text-blood">Database Connection Failed</h2>`;
        }
    });
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}
// Upload a .csv or .json file of scripts. A record with the same name and kind is updated, not duplicated.
window.uploadScripts = () => {
    if (activeRole !== 'dm' && !adminModeActive) return;
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.csv,.json,text/csv,application/json' });
    inp.onchange = async () => {
        const file = inp.files[0];
        if (!file) return;
        try {
            const add = readScripts(await file.text(), file.name, document.getElementById('script-type')?.options[0]?.value || '');
            if (!add.length) throw new Error('No scripts with a name were found.');
            const key = (s) => `${s.entryType || 'scriptcasting'}|${String(s.name).toLowerCase()}`;
            const existing = new Map(scripts.map(s => [key(s), s.id]));
            const byKey = [...new Map(add.map(s => [key(s), s])).values()];
            const coll = collection(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION);
            for (let i = 0; i < byKey.length; i += 400) {
                const batch = writeBatch(db);
                byKey.slice(i, i + 400).forEach(s => {
                    const id = existing.get(key(s));
                    batch.set(id ? doc(coll, id) : doc(coll), { ...s, updatedAt: Date.now(), ...(!id && { createdAt: Date.now() }) }, { merge: true });
                });
                await batch.commit();
            }
            window.showToast(`Uploaded ${byKey.length} records.`);
        } catch (e) { console.error(e); window.showToast(e.message || 'Could not read that file.'); }
    };
    inp.click();
};

// Delete every script or feature of one level, after downloading a backup that Upload CSV / JSON can read.
window.wipeLevel = async () => {
    if (activeRole !== 'dm' && !adminModeActive) return;
    const kind = prompt('Wipe which kind? Type "script" (spells) or "feature".', 'script')?.trim().toLowerCase();
    if (!kind) return;
    if (kind !== 'script' && kind !== 'feature') return window.showToast('Type "script" or "feature".');
    const level = prompt('Wipe which level? (0 = Tricks)')?.trim();
    if (!level || !/^\d+$/.test(level)) return;
    const hits = scripts.filter(s => (s.entryType === 'features') === (kind === 'feature') && Number(s.level || 0) === Number(level));
    if (!hits.length) return window.showToast(`No level ${level} ${kind}s found.`);
    if (!confirm(`Permanently delete ${hits.length} level ${level} ${kind}(s)? A backup downloads first.`)) return;
    Object.assign(document.createElement('a'), {
        href: URL.createObjectURL(new Blob([JSON.stringify(hits, null, 2)], { type: 'application/json' })),
        download: `${kind}-level-${level}-backup.json`
    }).click();
    try {
        for (let i = 0; i < hits.length; i += 400) {
            const batch = writeBatch(db);
            hits.slice(i, i + 400).forEach(s => batch.delete(doc(db, 'artifacts', appId, 'public', 'data', DB_COLLECTION, s.id)));
            await batch.commit();
        }
        window.showToast(`Deleted ${hits.length} records.`);
    } catch (e) { console.error(e); window.showToast('Could not delete those records.'); }
};
