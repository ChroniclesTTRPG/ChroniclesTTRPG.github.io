// Applies the campaign's game system to every campaign page: accent colour, default wording, and a "System Guide" button.
import { getApps, getApp, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { getSystem, termsFor } from "./systems.js";

const id = new URLSearchParams(location.search).get('id') || new URLSearchParams(location.search).get('campaignId');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = `chronicles:system:${id}`;

function apply(key) {
    const sys = getSystem(key);
    document.documentElement.dataset.system = key || 'dnd2014';
    let st = document.getElementById('sys-theme');
    if (!st) { st = document.createElement('style'); st.id = 'sys-theme'; document.head.appendChild(st); }
    const A = sys.accent;
    st.textContent = A === '#7a1b1b' ? '' : `:root{--sys-accent:${A}}
.bg-blood,.hover\\:bg-blood:hover{background-color:${A}!important}.text-blood,.hover\\:text-blood:hover{color:${A}!important}
.border-blood,.hover\\:border-blood:hover{border-color:${A}!important}.tiny-label,.sheet-card h3{--c:${A}}`;
    window.__sysRules = termsFor(sys);
    window.__termRefresh?.();
    fab(key, sys);
}

// The guide lives only on the DM Screen, as a toolbar button next to Terminology (no floating badge on other pages).
function fab(key, sys) {
    const tm = document.querySelector('button[title^="Rename wording"]');
    if (!tm || document.getElementById('sys-fab') || key === 'other') return;
    const b = document.createElement('button');
    b.id = 'sys-fab'; b.type = 'button'; b.setAttribute('data-no-term', ''); b.className = tm.className;
    b.innerHTML = '<i class="fa-solid fa-circle-info mr-2"></i>System Guide';
    b.title = `${sys.name} guide`;
    b.onclick = () => openGuide(sys);
    tm.after(b);
}

const list = (a) => `<ul style="margin:4px 0 12px 18px;list-style:disc">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
function openGuide(sys) {
    const g = sys.guide;
    let r = document.getElementById('sys-guide');
    if (!r) {
        r = document.createElement('div'); r.id = 'sys-guide'; r.setAttribute('data-no-term', '');
        r.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px';
        r.onclick = (e) => { if (e.target === r || e.target.dataset.close) r.remove(); };
        document.body.appendChild(r);
    }
    r.innerHTML = `<div role="dialog" aria-label="${esc(sys.name)} guide" style="background:#f1e5c5;color:#2a1a0a;max-width:640px;width:100%;max-height:88vh;overflow:auto;border:3px solid #c5a059;border-radius:8px;padding:20px;font:15px/1.5 serif">
        <div style="display:flex;justify-content:space-between;gap:8px"><h2 style="font:900 20px Cinzel,serif;color:${sys.accent};margin:0">${esc(sys.name)}</h2><button data-close="1" aria-label="Close" style="font-size:20px">✕</button></div>
        <p style="font-style:italic;margin:6px 0 12px">${esc(g.about)}</p>
        <h3 style="font:800 12px Cinzel,serif;letter-spacing:.1em;text-transform:uppercase">How it plays</h3><p>${esc(g.core)}</p>
        <h3 style="font:800 12px Cinzel,serif;letter-spacing:.1em;text-transform:uppercase;margin-top:10px">Making a character</h3>${list(g.make)}
        <h3 style="font:800 12px Cinzel,serif;letter-spacing:.1em;text-transform:uppercase">What the character sheet needs</h3>${list(g.sheet)}
        <h3 style="font:800 12px Cinzel,serif;letter-spacing:.1em;text-transform:uppercase">What you need at the table</h3>${list(g.bring)}
        <p style="font-size:12px;opacity:.7">This site adapts wording, stats and sheet fields to this system. Your DM can still rename anything with the Terminology button.</p></div>`;
}

if (id) {
    let cached; try { cached = localStorage.getItem(KEY); } catch (e) { /* cache is optional */ }
    const go = () => { if (cached) apply(cached); };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
    const app = getApps().length ? getApp() : initializeApp({
        apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
        storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e"
    });
    onAuthStateChanged(getAuth(app), async (u) => {
        if (!u) return;
        try {
            const s = ((await getDoc(doc(getFirestore(app), 'campaigns', id))).data() || {}).system || 'dnd2014';
            try { localStorage.setItem(KEY, s); } catch (e) { /* ignore */ }
            const run = () => apply(s);
            if (document.body) run(); else document.addEventListener('DOMContentLoaded', run);
        } catch (e) { console.warn('System: campaign unavailable', e.code || e); }
    });
}
