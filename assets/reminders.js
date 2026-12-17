// RSVP reminder: a banner on the campaign's front pages when a session is coming up and you haven't answered.
import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, getDocs, collection } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { nextUnanswered, inWords } from "./sessions-core.js";

const id = new URLSearchParams(location.search).get('id');
if (id) {
    const app = getApps().length ? getApp() : initializeApp({
        apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
        storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e" });
    onAuthStateChanged(getAuth(app), async (u) => {
        if (!u) return;
        try {
            const snap = await getDocs(collection(getFirestore(app), 'artifacts', id, 'public', 'data', 'sessions'));
            const s = nextUnanswered(snap.docs.map(d => ({ ...d.data(), id: d.id })), u.uid);
            if (!s) return;
            const key = 'rsvpDismissed_' + s.id;
            try { if (sessionStorage.getItem(key)) return; } catch (e) {}
            const bar = document.createElement('div'); bar.setAttribute('role', 'status');
            bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9400;background:#7a1b1b;color:#fff;padding:.5rem 1rem;font:.85rem Lora,serif;display:flex;gap:.8rem;align-items:center;justify-content:center;flex-wrap:wrap';
            const t = document.createElement('span'); t.textContent = `${s.title} is ${inWords(s.when)}. Will you be there?`;
            const a = document.createElement('a'); a.href = `sessions.html?id=${encodeURIComponent(id)}`; a.textContent = 'Answer'; a.style.cssText = 'background:#f1e6cf;color:#2a1f17;padding:.15rem .7rem;border-radius:4px;font:700 .75rem Cinzel,serif;text-decoration:none';
            const x = document.createElement('button'); x.textContent = '×'; x.setAttribute('aria-label', 'Dismiss'); x.style.cssText = 'background:none;border:0;color:#fff;font-size:1.2rem;cursor:pointer';
            x.onclick = () => { bar.remove(); try { sessionStorage.setItem(key, '1'); } catch (e) {} };
            bar.append(t, a, x); document.body.appendChild(bar);
        } catch (e) { console.warn('reminders', e.code); }
    });
}
