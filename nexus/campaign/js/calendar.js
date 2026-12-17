import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, doc, onSnapshot, setDoc, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// Self-contained: the calendar works on any page (Party sheet, DM screen, Backpack menu...)
const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e"
};
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(app);
const qs = new URLSearchParams(window.location.search);
const appId = qs.get('id') || qs.get('campaignId') || 'demo_campaign';
let currentUser = { uid: "guest", username: "Guest Traveler" };
let activeRole = "player";

// Auto-detect DM status from URL or window scope
if (window.location.pathname.includes('dm-screen.html') || window.isDM === true) {
    activeRole = "dm";
}

onAuthStateChanged(getAuth(app), async (u) => {
    if (!u) return;
    try {
        let name = u.displayName || 'Traveler';
        if (!u.isAnonymous) {
            const ud = await getDoc(doc(db, 'users', u.uid));
            if (ud.exists() && ud.data().username) name = ud.data().username;
        }
        currentUser = { uid: u.uid, username: name };
        const c = await getDoc(doc(db, 'campaigns', appId));
        const isDm = u.email === 'admin@chronicles.com' || (c.exists() && (c.data().dmId === u.uid || (c.data().coDmIds || []).includes(u.uid)));
        activeRole = isDm ? 'dm' : 'player';
        window.setCalendarRole?.(activeRole);
        if (!document.getElementById('aeon-cal-modal')?.classList.contains('hidden')) window.renderCalendar?.();
    } catch (e) { console.warn('Calendar identity unavailable', e); }
});


// Function to dynamically update roles and show/hide DM UI elements
window.setCalendarRole = (role) => {
    activeRole = role || "player";
    const isDM = activeRole === 'dm';
    
    const gear = document.getElementById('cal-dm-gear');
    if (gear) gear.classList.toggle('hidden', !isDM);
    
    const scribeBtn = document.getElementById('cal-main-scribe-btn');
    if (scribeBtn) scribeBtn.classList.toggle('hidden', !isDM);

    const dayDmBtn = document.getElementById('day-details-dm-btn');
    if (dayDmBtn) dayDmBtn.classList.toggle('hidden', !isDM);
};

// Global helper so you can force DM mode anytime via dev console or scripts
window.enableDmCalendar = () => {
    window.setCalendarRole('dm');
    window.renderCalendar();
};

// Inject Calendar DOM Modal Interface
const calendarDOM = `
<div id="aeon-cal-modal" class="aeon-cal-modal hidden">
    <div class="aeon-cal-container shadow-[0_0_80px_rgba(0,0,0,0.9)]">
        <div class="border-b border-gold/40 pb-2 mb-6 flex justify-between items-end">
            <h2 class="text-2xl md:text-3xl font-heading font-black text-blood tracking-widest inline-block border-b-2 border-blood pb-1 relative top-[11px] uppercase">World Calendar</h2>
            <button onclick="window.closeCalendarModal()" class="text-ink hover:text-blood text-2xl font-black mb-2 transition-colors">✕</button>
        </div>

        <div class="flex flex-col md:flex-row justify-between items-start md:items-end mb-6 gap-4 border-b border-[rgba(139,90,43,0.3)] pb-6">
            <div>
                <div class="text-3xl md:text-4xl font-heading font-black mb-1"><span id="cal-month-display" class="text-blood tracking-wider uppercase">Month</span> <span id="cal-year-display" class="text-ink font-bold">1</span></div>
                <div class="text-ink text-sm md:text-base font-bold font-serif opacity-80 italic">Year <span id="cal-sub-year">1</span></div>
            </div>
            <div class="flex items-center gap-3 md:gap-5 text-[#8b5a2b] text-sm tracking-widest uppercase font-black bg-[rgba(255,255,255,0.4)] p-2 rounded border border-[rgba(139,90,43,0.3)] font-heading shadow-inner">
                <button onclick="window.changeCalMonth(-1)" class="aeon-btn-icon"><i class="fa-solid fa-chevron-left"></i></button>
                <button onclick="window.goToCurrentDate()" class="hover:text-blood transition-colors">TODAY</button>
                <button onclick="window.changeCalMonth(1)" class="aeon-btn-icon"><i class="fa-solid fa-chevron-right"></i></button>
            </div>
        </div>

        <div id="cal-days-header" class="aeon-grid"></div>
        <div id="cal-days-grid" class="aeon-grid mb-6"></div>

        <div class="flex justify-between items-center text-[10px] text-[#8b5a2b] uppercase tracking-widest font-heading font-bold pt-4 mt-2 border-t border-[rgba(139,90,43,0.3)]">
            <div id="cal-moons-legend" class="flex gap-3 md:gap-4 flex-wrap"></div>
            <div class="flex gap-3 items-center">
                <button onclick="window.openEventManager()" id="cal-main-scribe-btn" class="hidden hover:text-[#7a1b1b] transition-colors text-blood font-black text-xs uppercase tracking-wider flex items-center gap-1 cursor-pointer bg-white/40 px-2 py-1 rounded border border-gold/40 shadow-sm"><i class="fa-solid fa-plus text-blood"></i> Add Event</button>
                <button onclick="window.openCalSettings()" class="hidden hover:text-[#7a1b1b] transition-colors text-xs font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer bg-white/40 px-2 py-1 rounded border border-gold/40 shadow-sm" id="cal-dm-gear"><i class="fa-solid fa-gear mr-1"></i> Forge</button>
            </div>
        </div>
    </div>
</div>

<!-- DAY DETAILS MODAL -->
<div id="day-details-modal" class="modal-overlay hidden z-[3500]">
    <div class="modal-container !max-w-md">
        <div class="border-b border-gold pb-2 mb-4 flex justify-between items-end">
            <h3 id="day-details-title" class="font-heading text-xl font-black text-blood uppercase tracking-widest text-left">Day Details</h3>
            <button onclick="document.getElementById('day-details-modal').classList.add('hidden')" class="text-ink hover:text-blood text-xl font-black transition-colors leading-none">✕</button>
        </div>
        <div id="day-details-content" class="text-left font-serif space-y-4 mb-6 min-h-[100px] max-h-[60vh] overflow-y-auto scrollbar-hide"></div>
        <div class="flex justify-center gap-3 font-heading border-t border-[rgba(139,90,43,0.3)] pt-4">
            <button onclick="document.getElementById('day-details-modal').classList.add('hidden')" class="flex-1 text-gray-600 font-bold uppercase text-xs border border-gray-400 rounded py-2 hover:bg-gray-200 transition-colors bg-white/50">Close</button>
            <button id="day-details-dm-btn" onclick="window.openEventManager()" class="hidden flex-1 fantasy-btn text-white font-bold uppercase text-xs rounded py-2 transition-colors shadow">+ Scribe Event</button>
        </div>
    </div>
</div>

<!-- EVENT MANAGER MODAL (DM ONLY) -->
<div id="event-modal" class="modal-overlay hidden z-[4000]">
    <div class="modal-container !max-w-md">
        <h3 id="event-manager-title" class="font-heading text-xl font-black text-blood uppercase mb-2 border-b border-gold pb-2">Log Calendar Event</h3>
        <p id="event-date-display" class="text-[10px] text-ink font-black uppercase tracking-widest mb-4 font-heading italic"></p>
        
        <div class="space-y-4 text-left font-serif mb-6 bg-[rgba(197,160,89,0.1)] p-4 rounded border border-gold/50">
            <div>
                <label class="block text-[10px] font-black text-ink uppercase tracking-widest mb-1 font-heading">Event Title</label>
                <input type="text" id="new-event-title" class="w-full bg-[rgba(255,255,255,0.8)] border border-gold rounded p-2 text-ink outline-none focus:border-blood text-sm font-bold" placeholder="Pulsebound Day, PC Birthday, Festival">
            </div>
            <div>
                <label class="block text-[10px] font-black text-ink uppercase tracking-widest mb-1 font-heading">Event Type</label>
                <select id="new-event-type" class="w-full bg-[rgba(255,255,255,0.8)] border border-gold rounded p-2 text-ink outline-none focus:border-blood text-xs font-black uppercase font-heading cursor-pointer">
                    <option value="General">General Event</option>
                    <option value="Belief">Belief / Cultural Holiday</option>
                    <option value="Personal Date">Personal PC Date</option>
                    <option value="Historical">Historical Milestone</option>
                </select>
            </div>
            <div>
                <label class="block text-[10px] font-black text-ink uppercase tracking-widest mb-1 font-heading">Description</label>
                <textarea id="new-event-desc" class="w-full bg-[rgba(255,255,255,0.8)] border border-gold rounded p-2 text-ink outline-none focus:border-blood min-h-[80px] resize-y text-sm italic" placeholder="Description of the event..."></textarea>
            </div>
            <div class="border-t border-gold/30 pt-3">
                <label class="block text-[10px] font-black text-ink uppercase tracking-widest mb-1 font-heading">Visibility Control</label>
                <select id="new-event-vis" class="w-full bg-[rgba(255,255,255,0.8)] border border-gold rounded p-2 text-ink outline-none focus:border-blood text-xs font-black uppercase font-heading cursor-pointer mb-2" onchange="document.getElementById('personal-tie-wrapper').style.display = this.value === 'personal' ? 'block' : 'none'">
                    <option value="public">Public Knowledge</option>
                    <option value="secret">DM Secret</option>
                    <option value="personal">Personal PC Tie</option>
                </select>
                <div id="personal-tie-wrapper" style="display:none;">
                    <input type="text" id="new-event-personal-tie" class="w-full bg-[rgba(255,255,255,0.8)] border border-purple-400 rounded p-2 text-ink outline-none focus:border-purple-600 text-xs font-bold" placeholder="PC / Player Usernames (comma separated)...">
                </div>
            </div>
        </div>

        <div class="flex justify-between gap-3 font-heading">
            <button onclick="document.getElementById('event-modal').classList.add('hidden'); window.selectCalDay(selectedDay || 1);" class="flex-1 text-gray-600 font-bold uppercase text-xs border border-gray-400 rounded py-2 hover:bg-gray-200 transition-colors bg-white/50">Back</button>
            <button onclick="window.saveCalendarEvent()" class="flex-1 fantasy-btn text-white font-bold uppercase text-xs rounded py-2 transition-colors shadow">Save Event</button>
        </div>
    </div>
</div>

<!-- WORLD FORGE MODAL (DM ONLY) -->
<div id="cal-settings-modal" class="modal-overlay hidden z-[4000]">
    <div class="modal-container !max-w-xl text-left max-h-[85vh] overflow-y-auto">
        <h3 class="font-heading text-xl font-black text-blood uppercase mb-4 border-b border-gold pb-2">Calendar Forge</h3>
        <div class="space-y-4">
            <div class="bg-[rgba(197,160,89,0.1)] p-4 rounded border border-gold/50">
                <label class="block text-[10px] font-black text-ink uppercase tracking-widest mb-2 font-heading">Current Campaign Time</label>
                <button onclick="window.setAsCurrentDate()" class="w-full bg-[rgba(197,160,89,0.2)] hover:bg-[rgba(197,160,89,0.4)] text-ink border border-gold py-2 rounded font-heading font-black uppercase text-xs tracking-wider transition-colors shadow">Set Current Month/Year as Today</button>
            </div>
            
            <div class="flex items-center gap-3 bg-[rgba(197,160,89,0.1)] p-3 rounded border border-gold/40">
                <input type="checkbox" id="forge-use-default-holidays" class="accent-blood w-4 h-4 cursor-pointer">
                <label for="forge-use-default-holidays" class="text-xs font-bold text-ink uppercase font-heading cursor-pointer">Enable Built-in Default Holidays</label>
            </div>

            <div class="border-t border-gold/30 pt-4">
                <h4 class="font-heading font-black text-sm text-blood uppercase mb-2">Campaign Events List</h4>
                <div id="forge-events-list" class="space-y-2 max-h-[200px] overflow-y-auto pr-1"></div>
            </div>

            <div>
                <label class="block text-[10px] font-black text-ink uppercase tracking-widest mb-1 font-heading">Months (Comma Separated)</label>
                <textarea id="forge-months" class="w-full bg-[rgba(255,255,255,0.8)] border border-gold rounded p-2 text-ink text-sm outline-none min-h-[50px]"></textarea>
            </div>
            <div>
                <label class="block text-[10px] font-black text-ink uppercase tracking-widest mb-1 font-heading">Days of Week (Comma Separated)</label>
                <input type="text" id="forge-days" class="w-full bg-[rgba(255,255,255,0.8)] border border-gold rounded p-2 text-ink text-sm outline-none">
            </div>
        </div>
        <div class="mt-6 pt-4 border-t border-[rgba(139,90,43,0.3)] flex justify-between font-heading gap-2">
            <button onclick="document.getElementById('cal-settings-modal').classList.add('hidden')" class="flex-1 text-gray-600 font-bold uppercase text-xs border border-gray-400 rounded py-2 hover:bg-gray-200">Cancel</button>
            <button onclick="window.saveWorldForge()" class="flex-1 fantasy-btn text-white font-bold uppercase text-xs rounded py-2 shadow">Save Settings</button>
        </div>
    </div>
</div>
`;

if (!document.getElementById('aeon-cal-modal')) {
    document.body.insertAdjacentHTML('beforeend', calendarDOM);
}

let CALENDAR_DAYS = ['Miresen', 'Veysen', 'Thalsen', 'Kaelsen', 'Dravesen', 'Lursen', 'Sorvsen'];
let CALENDAR_MONTHS = ['Luminar', 'Terralis', 'Hydrath', 'Ignivar', 'Metallon', 'Virell', 'Nocthyr', 'Cognalis', 'Cragthorn', 'Ashveil', 'Fallowen', 'Heartveil'];
let CALENDAR_MOONS = [{name:"Selura", icon:"🌕", cycle:30}, {name:"Veythar", icon:"🌔", cycle:15}];
let USE_DEFAULT_HOLIDAYS = true;
let removedDefaultHolidays = [];

const DEFAULT_HOLIDAYS = {
    '2-15': { title: 'Dawnsreach', type: 'Belief', desc: 'Balance of light and dark.' },
    '4-10': { title: 'Forge Day', type: 'Secular', desc: 'A day honoring industry and craftsmanship.' },
    '5-15': { title: 'Solflare', type: 'Belief', desc: 'The longest day. Peak heat and labor.' },
    '8-15': { title: 'Duskfall', type: 'Belief', desc: 'Balance returns. Nights lengthen.' },
    '9-30': { title: 'Ashlight', type: 'Historical', desc: 'Remembrance of the Sundering.' },
    '11-15': { title: 'Nightvein', type: 'Belief', desc: 'The longest night.' },
    '11-30': { title: 'Veilwake', type: 'Historical', desc: 'Reflection on loss and survival.' }
};

let currentDNDYear = 836; let currentDNDMonth = 0; let currentDNDDay = 1;
let viewYear = 836; let viewMonth = 0;
let calendarEvents = [];
let editingEventId = null;

let isPickerMode = false;
let selectedDay = 1;
let hasBootedCal = false;

window.openCalendarModal = (pickerMode = false) => {
    isPickerMode = pickerMode;
    viewYear = currentDNDYear; viewMonth = currentDNDMonth;
    
    if (window.location.pathname.includes('dm-screen.html') || window.isDM === true) {
        activeRole = "dm";
    } else if (window.activeRole) {
        activeRole = window.activeRole;
    }

    window.setCalendarRole(activeRole);
    document.getElementById('aeon-cal-modal').classList.remove('hidden');
    window.renderCalendar();
};

window.closeCalendarModal = () => { document.getElementById('aeon-cal-modal').classList.add('hidden'); };

window.changeCalMonth = (dir) => {
    viewMonth += dir;
    if (viewMonth >= CALENDAR_MONTHS.length) { viewMonth = 0; viewYear++; }
    if (viewMonth < 0) { viewMonth = CALENDAR_MONTHS.length - 1; viewYear--; }
    window.renderCalendar();
};

window.goToCurrentDate = () => {
    viewYear = currentDNDYear; viewMonth = currentDNDMonth;
    window.renderCalendar();
};

function getOrdinal(n) {
    const s = ["th", "st", "nd", "rd"]; const v = n % 100;
    return s[(v - 20) % 10] || s[v] || s[0];
}

window.renderCalendar = () => {
    document.getElementById('cal-month-display').textContent = CALENDAR_MONTHS[viewMonth];
    document.getElementById('cal-year-display').textContent = viewYear;
    document.getElementById('cal-sub-year').textContent = viewYear;

    const headerGrid = document.getElementById('cal-days-header');
    headerGrid.style.gridTemplateColumns = `repeat(${CALENDAR_DAYS.length}, 1fr)`;
    headerGrid.innerHTML = CALENDAR_DAYS.map(d => `<div class="aeon-day-header">${d.substring(0,3)}</div>`).join('');

    const grid = document.getElementById('cal-days-grid');
    grid.style.gridTemplateColumns = `repeat(${CALENDAR_DAYS.length}, 1fr)`;
    grid.innerHTML = '';

    const daysInWeek = CALENDAR_DAYS.length;
    const totalDaysBeforeMonth = (viewYear - 1) * (CALENDAR_MONTHS.length * 30) + (viewMonth * 30);
    const startPad = totalDaysBeforeMonth % daysInWeek;

    for(let i = startPad - 1; i >= 0; i--) { grid.innerHTML += `<div class="aeon-cell empty">${30 - i}</div>`; }

    for(let d = 1; d <= 30; d++) {
        const isCurrent = (viewYear === currentDNDYear && viewMonth === currentDNDMonth && d === currentDNDDay);
        let classes = "aeon-cell";
        if (isCurrent) classes += " active-day today-glow";

        let iconsHtml = `<div class="absolute inset-0 flex justify-between p-1 pointer-events-none opacity-30 text-[8px] leading-none">`;
        CALENDAR_MOONS.forEach(moon => {
            if (d % moon.cycle === 0) iconsHtml += `<span title="Full ${moon.name}">${moon.icon}</span>`;
        });
        iconsHtml += `</div>`;

        let dotsHtml = `<div class="absolute bottom-1 left-1/2 -translate-x-1/2 flex gap-1">`;
        const holKey = `${viewMonth}-${d}`;
        const isHoliday = USE_DEFAULT_HOLIDAYS && DEFAULT_HOLIDAYS[holKey] && !removedDefaultHolidays.includes(holKey);
        
        const dayEvents = calendarEvents.filter(e => e.y === viewYear && e.m === viewMonth && e.d === d);
        const hasVisibleEvents = dayEvents.some(e => {
            if (activeRole === 'dm') return true;
            if (e.vis === 'public') return true;
            if (e.vis === 'personal') {
                const ties = (e.personalTies || "").split(',').map(s=>s.trim().toLowerCase());
                return ties.includes((currentUser?.username || "").toLowerCase());
            }
            return false;
        });

        if (isHoliday || hasVisibleEvents) {
            dotsHtml += `<div class="w-1.5 h-1.5 rounded-full bg-blood shadow-sm" title="Event/Holiday"></div>`;
            if (isCurrent) classes += " !border-blood"; 
        }
        dotsHtml += `</div>`;

        grid.innerHTML += `<div class="${classes}" onclick="window.selectCalDay(${d})">${iconsHtml}<span class="relative z-10 mt-1">${d}</span>${dotsHtml}</div>`;
    }

    const totalCells = startPad + 30;
    const endPad = (daysInWeek - (totalCells % daysInWeek)) % daysInWeek;
    for(let i = 1; i <= endPad; i++) { grid.innerHTML += `<div class="aeon-cell empty">${i}</div>`; }

    document.getElementById('cal-moons-legend').innerHTML = CALENDAR_MOONS.map(m => 
        `<span class="flex items-center gap-1"><span class="opacity-50">${m.icon}</span> ${m.name}</span>`
    ).join('') + `<span class="flex items-center gap-1 ml-2"><div class="w-1.5 h-1.5 rounded-full bg-[#7a1b1b]"></div> Event</span>`;
};

window.selectCalDay = (d) => {
    selectedDay = d;
    const dateStr = `${d}${getOrdinal(d)} of ${CALENDAR_MONTHS[viewMonth]}, ${viewYear} P.D.`;
    
    if (isPickerMode) {
        const dateInput = document.getElementById('log-date-input');
        if (dateInput && !dateInput.disabled) { dateInput.value = dateStr; window.saveLog(false); }
        window.closeCalendarModal();
    } else {
        document.getElementById('day-details-title').textContent = dateStr;
        const contentDiv = document.getElementById('day-details-content');
        contentDiv.innerHTML = '';
        let hasContent = false;

        // Render Built-in Holidays
        const holKey = `${viewMonth}-${d}`;
        if (USE_DEFAULT_HOLIDAYS && DEFAULT_HOLIDAYS[holKey] && !removedDefaultHolidays.includes(holKey)) {
            hasContent = true;
            const hol = DEFAULT_HOLIDAYS[holKey];
            const dmActions = activeRole === 'dm' ? `
                <button onclick="window.removeDefaultHoliday('${holKey}')" class="absolute top-3 right-3 text-blood hover:text-red-700 text-sm font-bold p-1 cursor-pointer" title="Remove Holiday"><i class="fa-solid fa-trash"></i></button>
            ` : '';

            contentDiv.innerHTML += `
                <div class="bg-[rgba(197,160,89,0.2)] p-4 rounded border border-gold shadow-sm mb-3 relative">
                    ${dmActions}
                    <div class="text-[10px] font-black text-blood uppercase tracking-widest font-heading mb-1 flex items-center gap-2"><i class="fa-solid fa-star"></i> ${hol.type || 'Holiday'}</div>
                    <div class="font-bold text-ink text-base font-heading">${hol.title}</div>
                    <div class="text-sm text-ink/80 italic font-serif mt-2 whitespace-pre-wrap">${hol.desc}</div>
                </div>
            `;
        }

        // Render Custom Events
        const dayEvents = calendarEvents.filter(e => e.y === viewYear && e.m === viewMonth && e.d === d);
        dayEvents.forEach((e) => {
            let isVisible = false;
            if (activeRole === 'dm') isVisible = true;
            else if (e.vis === 'public') isVisible = true;
            else if (e.vis === 'personal') {
                const ties = (e.personalTies || "").split(',').map(s=>s.trim().toLowerCase());
                if (ties.includes((currentUser?.username || "").toLowerCase())) isVisible = true;
            }

            if (isVisible) {
                hasContent = true;
                const dmActions = activeRole === 'dm' ? `
                    <div class="absolute top-3 right-3 flex gap-3">
                        <button onclick="window.openEventManager('${e.id}')" class="text-gold hover:text-blood text-sm cursor-pointer" title="Edit Event"><i class="fa-solid fa-pen"></i></button>
                        <button onclick="window.deleteCalendarEvent('${e.id}')" class="text-blood hover:text-red-700 text-sm cursor-pointer" title="Remove Event"><i class="fa-solid fa-trash"></i></button>
                    </div>
                ` : '';

                contentDiv.innerHTML += `
                    <div class="bg-[rgba(255,255,255,0.5)] p-4 rounded border-l-4 border-blood shadow-sm mb-3 relative">
                        ${dmActions}
                        <div class="text-base font-black text-ink uppercase font-heading pr-16">${e.title}</div>
                        <div class="text-xs text-blood font-bold uppercase font-heading mt-0.5">${e.type || 'Event'}</div>
                        <div class="text-sm text-ink/90 font-serif mt-2 whitespace-pre-wrap">${e.desc}</div>
                    </div>
                `;
            }
        });

        if (!hasContent) contentDiv.innerHTML = `<div class="text-center italic text-ink/60 py-8 text-sm">No events recorded for this day.</div>`;
        
        const dmBtn = document.getElementById('day-details-dm-btn');
        if (dmBtn) dmBtn.classList.toggle('hidden', activeRole !== 'dm');

        document.getElementById('day-details-modal').classList.remove('hidden');
    }
};

window.removeDefaultHoliday = async (holKey) => {
    if (activeRole !== 'dm') return;
    if (!confirm("Remove this holiday from the calendar?")) return;
    if (!removedDefaultHolidays.includes(holKey)) {
        removedDefaultHolidays.push(holKey);
        await syncCalendarToFirestore();
        window.selectCalDay(selectedDay);
        window.renderCalendar();
    }
};

window.openEventManager = (eventId = null) => {
    if (activeRole !== 'dm') return;
    editingEventId = eventId;
    document.getElementById('day-details-modal').classList.add('hidden');
    document.getElementById('event-date-display').textContent = `${selectedDay || 1} of ${CALENDAR_MONTHS[viewMonth]}, ${viewYear}`;

    if (eventId) {
        const ev = calendarEvents.find(e => e.id === eventId);
        if (ev) {
            document.getElementById('new-event-title').value = ev.title || '';
            document.getElementById('new-event-type').value = ev.type || 'General';
            document.getElementById('new-event-desc').value = ev.desc || '';
            document.getElementById('new-event-vis').value = ev.vis || 'public';
            document.getElementById('new-event-personal-tie').value = ev.personalTies || '';
            document.getElementById('personal-tie-wrapper').style.display = ev.vis === 'personal' ? 'block' : 'none';
        }
    } else {
        document.getElementById('new-event-title').value = '';
        document.getElementById('new-event-type').value = 'General';
        document.getElementById('new-event-desc').value = '';
        document.getElementById('new-event-vis').value = 'public';
        document.getElementById('new-event-personal-tie').value = '';
        document.getElementById('personal-tie-wrapper').style.display = 'none';
    }

    document.getElementById('event-modal').classList.remove('hidden');
};

window.saveCalendarEvent = async () => {
    if (activeRole !== 'dm') return;
    const title = document.getElementById('new-event-title').value.trim();
    if (!title) return alert("Title required");

    const newEv = {
        id: editingEventId || 'ev_' + Date.now(),
        y: viewYear, m: viewMonth, d: selectedDay || 1,
        title: title,
        type: document.getElementById('new-event-type').value,
        desc: document.getElementById('new-event-desc').value.trim(),
        vis: document.getElementById('new-event-vis').value,
        personalTies: document.getElementById('new-event-personal-tie').value.trim()
    };

    if (editingEventId) {
        calendarEvents = calendarEvents.map(e => e.id === editingEventId ? newEv : e);
    } else {
        calendarEvents.push(newEv);
    }

    await syncCalendarToFirestore();
    document.getElementById('event-modal').classList.add('hidden');
    window.selectCalDay(selectedDay || 1);
};

window.deleteCalendarEvent = async (eventId) => {
    if (activeRole !== 'dm') return;
    if (!confirm("Are you sure you want to remove this calendar entry?")) return;
    calendarEvents = calendarEvents.filter(e => e.id !== eventId);
    await syncCalendarToFirestore();
    window.selectCalDay(selectedDay || 1);
};

window.openCalSettings = () => {
    if (activeRole !== 'dm') return;
    document.getElementById('forge-months').value = CALENDAR_MONTHS.join(', ');
    document.getElementById('forge-days').value = CALENDAR_DAYS.join(', ');
    document.getElementById('forge-use-default-holidays').checked = USE_DEFAULT_HOLIDAYS;
    
    const listContainer = document.getElementById('forge-events-list');
    if (calendarEvents.length === 0) {
        listContainer.innerHTML = `<div class="text-xs text-ink/60 italic p-2">No custom events recorded.</div>`;
    } else {
        listContainer.innerHTML = calendarEvents.map(e => `
            <div class="flex justify-between items-center p-2 bg-white/60 rounded border border-gold/40 text-xs">
                <div>
                    <span class="font-bold text-ink">${e.title}</span>
                    <span class="text-[10px] text-blood block">${e.d} of ${CALENDAR_MONTHS[e.m]}, ${e.y}</span>
                </div>
                <button onclick="window.deleteCalendarEvent('${e.id}'); window.openCalSettings();" class="text-blood hover:text-red-700 p-1" title="Erase Event"><i class="fa-solid fa-trash"></i></button>
            </div>
        `).join('');
    }

    document.getElementById('cal-settings-modal').classList.remove('hidden');
};

window.setAsCurrentDate = async () => {
    if (activeRole !== 'dm') return;
    currentDNDYear = viewYear; currentDNDMonth = viewMonth; currentDNDDay = 1;
    await syncCalendarToFirestore();
    alert("Current campaign date set!");
    document.getElementById('cal-settings-modal').classList.add('hidden');
    window.renderCalendar();
};

window.saveWorldForge = async () => {
    if (activeRole !== 'dm') return;
    const mInput = document.getElementById('forge-months').value.split(',').map(s=>s.trim()).filter(Boolean);
    const dInput = document.getElementById('forge-days').value.split(',').map(s=>s.trim()).filter(Boolean);
    if (mInput.length) CALENDAR_MONTHS = mInput;
    if (dInput.length) CALENDAR_DAYS = dInput;
    USE_DEFAULT_HOLIDAYS = document.getElementById('forge-use-default-holidays').checked;

    await syncCalendarToFirestore();
    document.getElementById('cal-settings-modal').classList.add('hidden');
    window.renderCalendar();
};

async function syncCalendarToFirestore() {
    if (!db || !appId || activeRole !== 'dm') return;
    try {
        await setDoc(docSnapRef(), {
            currentYear: currentDNDYear,
            currentMonth: currentDNDMonth,
            currentDay: currentDNDDay,
            months: CALENDAR_MONTHS,
            days: CALENDAR_DAYS,
            useDefaultHolidays: USE_DEFAULT_HOLIDAYS,
            removedDefaultHolidays: removedDefaultHolidays,
            events: calendarEvents
        }, { merge: true });
    } catch (e) {
        console.error("Calendar save error: ", e);
    }
}

function docSnapRef() {
    return doc(db, 'artifacts', appId, 'public', 'data', 'campaignState', 'calendar');
}

if (db && appId) {
    onSnapshot(docSnapRef(), (docSnap) => {
        if (docSnap.exists()) {
            const data = docSnap.data();
            currentDNDYear = data.currentYear || 836; 
            currentDNDMonth = data.currentMonth || 0; 
            currentDNDDay = data.currentDay || 1;
            if (data.months) CALENDAR_MONTHS = data.months;
            if (data.days) CALENDAR_DAYS = data.days;
            if (typeof data.useDefaultHolidays === 'boolean') USE_DEFAULT_HOLIDAYS = data.useDefaultHolidays;
            if (Array.isArray(data.removedDefaultHolidays)) removedDefaultHolidays = data.removedDefaultHolidays;
            calendarEvents = data.events || [];
            if (!hasBootedCal) { viewYear = currentDNDYear; viewMonth = currentDNDMonth; hasBootedCal = true; }
        }
        if(!document.getElementById('aeon-cal-modal').classList.contains('hidden')) window.renderCalendar();
    });
}