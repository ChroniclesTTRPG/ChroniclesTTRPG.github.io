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
            <div class="empty-book-alt"><button onclick="window.importFile()">import a PDF, HTML or JSON file</button> or add ${addButtons}</div>`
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

// ---- Import a PDF, HTML or JSON file as book pages, added after the current ones ----
// Imported markup is shown with innerHTML to every player, so keep only plain formatting tags and no attributes.
const KEEP = new Set(['P', 'BR', 'B', 'I', 'U', 'EM', 'STRONG', 'H3', 'UL', 'OL', 'LI', 'DIV', 'SPAN']);
export function cleanMarkup(value) {
    const walk = (node) => [...node.childNodes].map(c => {
        if (c.nodeType === 3) return esc(c.nodeValue);
        if (c.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE)$/i.test(c.nodeName)) return '';
        const tag = c.nodeName.toUpperCase();
        if (tag === 'BR') return '<br>';
        return KEEP.has(tag) ? `<${tag.toLowerCase()}>${walk(c)}</${tag.toLowerCase()}>` : walk(c);
    }).join('');
    return walk(new DOMParser().parseFromString(String(value ?? ''), 'text/html').body);
}
const safeImage = (u) => /^(https?:\/\/|data:image\/(png|jpe?g|gif|webp);base64,|\.\.\/)[^"'<>\\\s]*$/i.test(u || '') ? u : '';
const IMAGE_TYPES = ['image', 'cover-image', 'full-art'];
const ART = 'https://images.unsplash.com/photo-';
const DEFAULT_ART = { image: ART + '1518709268805-4e9042af9f23?q=80&w=800', 'cover-image': ART + '1578632767115-351597cf2477?q=80&w=1200', 'full-art': ART + '1578632767115-351597cf2477?q=80&w=1200' };
const TYPES = [...IMAGE_TYPES, 'cover-title', 'cover-subtitle', 'cover-banner', 'heading', 'subheading', 'custom-heading', 'icon', 'table', 'info', 'note', 'text'];
const pick = (v, list, other) => list.includes(v) ? v : other;

// A .json book file (or a Clear Book backup): rebuild every page from known fields only.
export function jsonPages(text) {
    const data = JSON.parse(text);
    if (!Array.isArray(data) || !data.every(p => p && Array.isArray(p.blocks))) throw new Error('That JSON is not a book file.');
    return data.map((p, n) => ({
        layout: pick(p.layout, ['cover', 'inner-title', '1-column', '2-column', 'two-column', 'full-image'], '1-column'),
        pageTitle: cleanMarkup(p.pageTitle).slice(0, 60),
        blocks: p.blocks.map((b, i) => {
            const type = pick(b.type, TYPES, 'text');
            const block = { id: `j${n}_${i}`, type,
                content: IMAGE_TYPES.includes(type) ? DEFAULT_ART[type] : type === 'icon' ? String(b.content || '').replace(/[^\w -]/g, '') : cleanMarkup(b.content) };
            if (b.caption !== undefined) block.caption = cleanMarkup(b.caption);
            if (b.iconClass) block.iconClass = String(b.iconClass).replace(/[^\w -]/g, '');
            if (b.layout) block.layout = pick(b.layout, ['center', 'float-left', 'float-right', 'full-width'], 'center');
            if (b.alignMode) block.alignMode = pick(b.alignMode, ['left', 'right', 'center'], 'center');
            if (b.width) block.width = /^\d{1,3}%$/.test(b.width) ? b.width : '100%';
            if (b.tableData) block.tableData = { headers: (b.tableData.headers || []).map(cleanMarkup), rows: (b.tableData.rows || []).map(r => r.map(cleanMarkup)) };
            return block;
        })
    }));
}

// An .html file: each h1/h2 starts a page; headings, paragraphs, lists, tables and linked pictures carry over.
export function htmlPages(text) {
    const body = new DOMParser().parseFromString(text, 'text/html').body;
    body.querySelectorAll('script,style,template,nav').forEach(e => e.remove());
    const pages = [];
    let page = null, loose = '';
    const add = (block, title) => {
        if (!page || title) pages.push(page = { layout: '1-column', pageTitle: (title || `Page ${pages.length + 1}`).slice(0, 60), blocks: [] });
        page.blocks.push({ id: `h${pages.length}_${page.blocks.length}`, ...block });
    };
    const flush = () => { if (loose.trim()) add({ type: 'text', content: `<p>${loose.trim()}</p>` }); loose = ''; };
    const walk = (node) => node.childNodes.forEach(c => {
        if (c.nodeType === 3) { loose += esc(c.nodeValue); return; }
        if (c.nodeType !== 1) return;
        const tag = c.nodeName.toUpperCase(), words = c.textContent.trim();
        if (/^(B|I|U|EM|STRONG|SPAN|A|BR|SMALL|SUP|SUB|CODE)$/.test(tag) && !c.querySelector('img')) { loose += tag === 'BR' ? '<br>' : cleanMarkup(c.outerHTML); return; }
        flush();
        if (/^H[1-6]$/.test(tag)) { if (words) add({ type: tag < 'H3' ? 'heading' : 'subheading', content: esc(words) }, tag < 'H3' ? words : ''); }
        else if (tag === 'P' || tag === 'PRE' || tag === 'UL' || tag === 'OL') { if (words) add({ type: 'text', content: cleanMarkup(c.outerHTML) }); c.querySelectorAll('img').forEach(picture); }
        else if (tag === 'IMG') picture(c);
        else if (tag === 'TABLE') {
            const rows = [...c.rows].map(r => [...r.cells].map(td => esc(td.textContent.trim())));
            if (rows.length) add({ type: 'table', content: '', tableData: { headers: rows[0], rows: rows.slice(1) } });
        } else { walk(c); flush(); }
    });
    const picture = (img) => { const src = safeImage(img.getAttribute('src')); if (src) add({ type: 'image', content: src, layout: 'center', caption: esc(img.getAttribute('alt') || '') }); };
    walk(body);
    flush();
    return pages;
}

export function importFile({ pages, db, appId, collName, fs, toast }) {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.pdf,.html,.htm,.json,application/pdf,text/html,application/json' });
    inp.onchange = async () => {
        const file = inp.files[0];
        if (!file) return;
        const start = Math.max(-1, ...pages.map(p => p.order || 0)) + 1;
        const name = file.name.toLowerCase();
        try {
            if (name.endsWith('.pdf')) {
                const n = await importPdfPages({ file, db, appId, collName, fs, startOrder: start, onProgress: (p, t) => toast(`Reading PDF page ${p} of ${t}...`) });
                toast(n ? `Imported ${n} pages.` : 'No readable text found. Scanned PDFs are not supported.');
                return;
            }
            const read = name.endsWith('.json') ? jsonPages : /\.html?$/.test(name) ? htmlPages : null;
            if (!read) throw new Error('Choose a PDF, HTML or JSON file.');
            const add = read(await file.text());
            if (!add.length) throw new Error('Nothing to import in that file.');
            // Small batches: pages with pictures can exceed Firestore's request size limit.
            for (let i = 0; i < add.length; i += 40) {
                const batch = fs.writeBatch(db);
                add.slice(i, i + 40).forEach((pg, n) => batch.set(fs.doc(fs.collection(db, 'artifacts', appId, 'public', 'data', collName)), packTables({ ...pg, order: start + i + n })));
                await batch.commit();
                toast(`Imported ${Math.min(i + 40, add.length)} of ${add.length} pages`);
            }
        } catch (e) { console.error(e); toast(e.message || 'Could not import that file.'); }
    };
    inp.click();
}

// Older cached book scripts import this name.
export const importBookFile = importFile;

// Firestore rejects an array inside an array, so each table row is stored as { cells: [...] }.
const mapRows = (data, fn) => data.blocks ? { ...data, blocks: data.blocks.map(b => b.tableData ? { ...b, tableData: { ...b.tableData, rows: (b.tableData.rows || []).map(fn) } } : b) } : data;
export const packTables = (data) => mapRows(data, r => Array.isArray(r) ? { cells: r } : r);
export const unpackTables = (data) => mapRows(data, r => Array.isArray(r) ? r : r.cells || []);
