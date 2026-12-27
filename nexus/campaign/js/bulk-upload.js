// "DM Tools" upload menu for Backgrounds, Classes, Races, Landmarks and Artifacts.
import { getApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, writeBatch } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { KINDS, readRecords, templateCSV } from "./bulk-records.js?v=3";

const params = new URLSearchParams(location.search);
const appId = params.get('id') || params.get('campaignId');
const page = location.pathname.split('/').pop().replace('.html', '').toLowerCase();
const kind = KINDS[page];
const toast = (m) => window.showToast ? window.showToast(m) : alert(m);

function download(name, text) {
    Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: name }).click();
}

async function upload(db, file) {
    const records = readRecords(page, await file.text(), file.name);
    if (!records.length) throw new Error('No rows with a name were found.');
    const coll = collection(db, 'artifacts', appId, 'public', 'data', kind.collection(appId));
    const existing = new Map((await getDocs(coll)).docs.map(d => [String(d.data().name || '').toLowerCase(), d.id]));
    const unique = [...new Map(records.map(r => [r.data.name.toLowerCase(), r])).values()];
    for (let i = 0; i < unique.length; i += 400) {
        const batch = writeBatch(db);
        unique.slice(i, i + 400).forEach(({ data, defaults }, n) => {
            const id = existing.get(data.name.toLowerCase());
            if (page === 'gear_artifacts' && window.formatToScrap && ['priceVt', 'priceByt', 'priceCr', 'priceSc'].some(k => k in data))
                data.baseValueScrap = window.formatToScrap(data.priceVt || 0, data.priceByt || 0, data.priceCr || 0, data.priceSc || 0);
            // A record that already exists only gets the columns in your file.
            batch.set(id ? doc(coll, id) : doc(coll), id ? { ...data, updatedAt: Date.now() } : { ...defaults, ...data, createdAt: Date.now(), order: Date.now() + i + n }, { merge: true });
        });
        await batch.commit();
    }
    toast(`Uploaded ${unique.length} ${kind.label}.`);
}

if (kind && appId) {
    const app = getApp(), db = getFirestore(app);
    let shown = false;
    onAuthStateChanged(getAuth(app), async (user) => {
        if (!user || shown) return;
        const c = await getDoc(doc(db, 'campaigns', appId)).catch(() => null);
        if (!user.__admin && (!c?.exists() || !(c.data().dmId === user.uid || (c.data().coDmIds || []).includes(user.uid)))) return;
        shown = true;
        // A "DM Tools" menu beside the page's own "New" button; click to open, so it works on touch screens too.
        const box = document.createElement('div'), menu = document.createElement('div');
        const style = 'background:#1a110b;color:#f4ecd8;border:1px solid #c5a059;font:700 12px Georgia,serif;cursor:pointer;';
        const toggle = Object.assign(document.createElement('button'), { type: 'button', textContent: '♛ DM Tools ▾', onclick: () => { menu.hidden = !menu.hidden; } });
        toggle.style.cssText = style + 'border-radius:6px;padding:8px 14px';
        menu.hidden = true;
        menu.style.cssText = 'position:absolute;top:100%;margin-top:4px;min-width:190px;z-index:800';
        const item = (text, onClick) => {
            const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick: () => { menu.hidden = true; onClick(); } });
            b.style.cssText = style + 'display:block;width:100%;text-align:left;padding:10px 14px';
            menu.append(b);
        };
        item('Upload CSV / JSON', () => {
            const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.csv,.json,text/csv,application/json' });
            inp.onchange = () => inp.files[0] && upload(db, inp.files[0]).catch(e => { console.error(e); toast(e.message || 'Upload failed.'); });
            inp.click();
        });
        item('Download Template', () => download(`${page}-template.csv`, templateCSV(page)));
        box.append(toggle, menu);
        const addButton = document.querySelector('#add-record-btn, #add-landmark-btn, #add-item-btn');
        if (addButton) {
            box.style.cssText = 'position:relative;display:inline-block';
            addButton.after(box);
        } else {
            box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:800';
            menu.style.top = 'auto'; menu.style.bottom = '100%';
            document.body.append(box);
        }
    });
}
