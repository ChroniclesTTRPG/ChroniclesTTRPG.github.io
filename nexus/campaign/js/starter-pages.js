// Fills an empty book (Player's Handbook, DM's Guide, World Lore) with the campaign system's pages, or the blank starter pages.
const PACK = '../../assets/packs/';
const get = async (n) => { try { const r = await fetch(PACK + n + '.json'); return r.ok ? r.json() : {}; } catch (e) { return {}; } };

export async function loadStarterPages({ db, appId, collName, packKey, fs }) {
    const camp = await fs.getDoc(fs.doc(db, 'campaigns', appId));
    const own = await get(camp.exists() ? camp.data().system || 'other' : 'other');
    const pages = own[packKey] || (await get('_starter'))[packKey] || [];
    for (let i = 0; i < pages.length; i += 400) {
        const batch = fs.writeBatch(db);
        pages.slice(i, i + 400).forEach(({ _originalId, ...pg }) =>
            batch.set(fs.doc(fs.collection(db, 'artifacts', appId, 'public', 'data', collName)), pg));
        await batch.commit();
    }
    return pages.length;
}

export const emptyBookHTML = (title, isDM, addButtons) => `
    <div class="empty-book-state">
        <i class="fa-solid fa-book-open"></i>
        <h2>${title}</h2>
        ${isDM ? `<p>This book is waiting for its first page. Start with ready-made pages, or write your own from scratch.</p>
            <button onclick="window.loadStarter(this)" class="phb-btn-primary"><i class="fa-solid fa-wand-magic-sparkles"></i> Fill with starter pages</button>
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
            { order: startOrder + made++, layout: '2-column', pageTitle: title.slice(0, 60), blocks });
        if (++n === 400) { await batch.commit(); batch = fs.writeBatch(db); n = 0; }
    }
    if (n) await batch.commit();
    return made;
}
