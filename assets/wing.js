// One library, two wings: shows this wing's (renamable) name and a link to the other wing.
import { getApps, getApp, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const wing = document.body.dataset.wing; // 'custodians' (book1 / library.html) | 'archivists' (book2 / archlibrary.html)
const id = new URLSearchParams(location.search).get('id') || new URLSearchParams(location.search).get('campaignId');
const W = {
    custodians: { book: 'book1', def: 'Archive Library', icon: 'fa-key', other: 'archlibrary.html' },
    archivists: { book: 'book2', def: 'Arch Library', icon: 'fa-feather-pointed', other: 'library.html' },
};
if (W[wing] && id) {
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const app = getApps().length ? getApp() : initializeApp({
        apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis", authDomain: "dndcampaigns-f3d48.firebaseapp.com", projectId: "dndcampaigns-f3d48",
        storageBucket: "dndcampaigns-f3d48.firebasestorage.app", messagingSenderId: "1074491536795", appId: "1:1074491536795:web:56211729489be776d79d3e"
    });
    onAuthStateChanged(getAuth(app), async (u) => {
        if (!u) return;
        let books = {};
        try { books = ((await getDoc(doc(getFirestore(app), 'campaigns', id))).data() || {}).customBooks || {}; } catch (e) { console.warn('Wing: names unavailable', e.code || e); }
        const mine = W[wing], other = W[wing === 'custodians' ? 'archivists' : 'custodians'];
        const name = (books[mine.book] || {}).title || mine.def, otherName = (books[other.book] || {}).title || other.def;
        document.title = `${name} · ${document.title.split('·').pop().trim()}`;
        const view = document.getElementById('library-view');
        if (!view || document.getElementById('wing-plate')) return;
        const plate = document.createElement('div');
        plate.id = 'wing-plate'; plate.setAttribute('data-no-term', '');
        plate.innerHTML = `<span class="wing-emblem"><i class="fa-solid ${mine.icon}"></i></span><span class="wing-name">${esc(name)}</span>
            <a class="wing-other" href="${other.other}?id=${encodeURIComponent(id)}">${esc(otherName)} <i class="fa-solid fa-arrow-right"></i></a>`;
        view.prepend(plate);
    });
}
