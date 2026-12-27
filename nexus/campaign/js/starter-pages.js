// Shared helpers for the Player's Handbook, DM's Guide and World Lore: empty state, clear book, PDF import.

// Deletes every page in this campaign's book, after downloading a backup copy.
export async function clearBook({ pages, db, appId, collName, fs, toast }) {
    if (!pages.length || !confirm(`Erase all ${pages.length} pages of this book? A backup file downloads first.`)) return;
    const link = Object.assign(document.createElement('a'), {
        href: URL.createObjectURL(new Blob([JSON.stringify(pages, null, 2)], { type: 'application/json' })),
        download: `${collName}-backup.json`
    });
    link.click();
    try {
        for (let i = 0; i < pages.length; i += 400) {
            const batch = fs.writeBatch(db);
            pages.slice(i, i + 400).forEach(pg => batch.delete(fs.doc(db, 'artifacts', appId, 'public', 'data', collName, pg.id)));
            await batch.commit();
        }
        toast('Book cleared');
    } catch (e) { console.error(e); toast('Could not clear the book'); }
}

export const emptyBookHTML = (title, isDM, addButtons) => `
    <div class="empty-book-state">
        <i class="fa-solid fa-book-open"></i>
        <h2>${title}</h2>
        ${isDM ? `<p>This book is blank.</p>
            <div class="empty-book-alt"><button onclick="window.importPdf()">import a PDF</button> or add ${addButtons}</div>`
        : `<p>The Dungeon Master hasn't written this book yet. Check back soon.</p>`}
    </div>`;

// ---- Import a PDF as book pages (text and headings; pictures are not carried over) ----
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const loadPdfJs = () => window.pdfjsLib ? Promise.resolve(window.pdfjsLib) : new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = PDFJS + 'pdf.min.js';
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(window.pdfjsLib); };
    s.onerror = () => no(new Error('Could not load the PDF reader. Check your connection.'));
    document.head.appendChild(s);
});
const esc = (t) => t.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1] || 10;

// One PDF page -> blocks. shortcut: reads columns left then right by page midline; tables come out as plain text.
async function pdfPageBlocks(page, n) {
    const w = page.view[2], items = (await page.getTextContent()).items.filter(i => i.str.trim());
    const body = median(items.map(i => i.height || 10));
    const lines = [];
    const twoCol = items.filter(i => i.transform[4] > w * .52).length > items.length * .25 && items.filter(i => i.transform[4] < w * .45).length > items.length * .25;
    for (const col of twoCol ? [0, 1] : [null]) {
        const rows = [];
        items.filter(i => col === null || (i.transform[4] >= w * .5) === !!col)
            .sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])
            .forEach(i => { const r = rows.find(r => Math.abs(r.y - i.transform[5]) < 2.5); r ? r.t.push(i) : rows.push({ y: i.transform[5], t: [i], h: 0 }); });
        rows.forEach(r => { r.h = Math.max(...r.t.map(i => i.height || 10)); r.s = r.t.sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str).join(' ').replace(/\s+/g, ' ').trim(); lines.push(r); });
    }
    const blocks = []; let para = [], prev = null;
    const flush = () => { if (para.length) blocks.push({ type: 'text', content: `<p>${esc(para.join(' ').replace(/- (?=[a-z])/g, ''))}</p>` }); para = []; };
    for (const l of lines) {
        if (l.h > body * 1.25 && l.s.length < 90) { flush(); blocks.push({ type: l.h > body * 1.6 ? 'heading' : 'subheading', content: esc(l.s) }); prev = null; continue; }
        if (prev && (prev.y - l.y > prev.h * 1.9 || l.y > prev.y)) flush();
        para.push(l.s); prev = l;
    }
    flush();
    return blocks.map((b, i) => ({ id: `pdf${n}_${i}`, ...b }));
}

export async function importPdfPages({ file, db, appId, collName, fs, startOrder = 0, onProgress = () => {} }) {
    const pdf = await (await loadPdfJs()).getDocument({ data: await file.arrayBuffer() }).promise;
    let batch = fs.writeBatch(db), n = 0, made = 0;
    for (let p = 1; p <= pdf.numPages; p++) {
        onProgress(p, pdf.numPages);
        const blocks = await pdfPageBlocks(await pdf.getPage(p), p);
        if (!blocks.length) continue; // scanned or picture-only page
        const title = blocks.find(b => b.type === 'heading' || b.type === 'subheading')?.content.replace(/&amp;/g, '&') || `Page ${p}`;
        batch.set(fs.doc(fs.collection(db, 'artifacts', appId, 'public', 'data', collName)),
            { order: startOrder + made++, layout: '1-column', pageTitle: title.slice(0, 60), blocks });
        if (++n === 400) { await batch.commit(); batch = fs.writeBatch(db); n = 0; }
    }
    if (n) await batch.commit();
    return made;
}

// Stops an older cached copy of a book script from crashing on its import of this.
export async function loadStarterPages() { return 0; }

// Adds the pages from a book file (.json) after the current ones. Also restores a Clear Book backup.
export function importBookFile({ pages, db, appId, collName, fs, toast }) {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
    inp.onchange = async () => {
        if (!inp.files[0]) return;
        try {
            const add = JSON.parse(await inp.files[0].text());
            if (!Array.isArray(add) || !add.every(p => p && Array.isArray(p.blocks))) throw new Error('Not a book file.');
            const start = Math.max(-1, ...pages.map(p => p.order || 0)) + 1;
            // Small batches: handbook pages with pictures can exceed Firestore's request size limit.
            for (let i = 0; i < add.length; i += 40) {
                const batch = fs.writeBatch(db);
                add.slice(i, i + 40).forEach(({ id, ...pg }, n) =>
                    batch.set(fs.doc(fs.collection(db, 'artifacts', appId, 'public', 'data', collName)), { ...pg, order: start + i + n }));
                await batch.commit();
                toast(`Imported ${Math.min(i + 40, add.length)} of ${add.length} pages`);
            }
        } catch (e) { console.error(e); toast(e.message || 'Could not import that file.'); }
    };
    inp.click();
}
