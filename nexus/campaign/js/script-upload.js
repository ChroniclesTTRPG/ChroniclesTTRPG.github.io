// Reads a CSV or JSON list of scripts/spells into Script Codex records.
const FIELDS = ['name', 'level', 'school', 'type', 'activation', 'range', 'duration', 'components', 'description', 'scaling', 'lists', 'kind'];

export function parseCSV(text) {
    // Spreadsheets save "CSV" with commas, semicolons or tabs depending on region, and may add a title line on top.
    text = text.replace(/\uFEFF/g, '');
    const start = text.search(/^.*(^|[,;\t])"?name"?([,;\t]|\r?$)/im);
    if (start > 0) text = text.slice(start);
    const first = text.split('\n')[0];
    const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = [[]];
    let cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c !== '"') cell += c;
            else if (text[i + 1] === '"') { cell += '"'; i++; }
            else quoted = false;
        } else if (c === '"' && !cell) quoted = true;
        else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
        else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
        else if (c !== '\r') cell += c;
    }
    rows.at(-1).push(cell);
    const [head, ...body] = rows;
    const keys = head.map(h => h.replace(/^\uFEFF/, '').trim().toLowerCase());
    if (!keys.includes('name')) throw new Error('The first row needs column names, including "name".');
    return body.filter(r => r.some(v => v.trim())).map(r => Object.fromEntries(keys.map((k, i) => [k, r[i] || ''])));
}

export function readScripts(text, fileName, defaultType = '') {
    const data = /\.json$/i.test(fileName) ? JSON.parse(text) : parseCSV(text);
    const list = Array.isArray(data) ? data : data?.scripts;
    if (!Array.isArray(list)) throw new Error('That file has no list of scripts.');
    return list.filter(r => r && String(r.name || '').trim()).map(r => {
        const get = (k) => String(r[k] ?? '').replace(/<\/?[a-z!][^>]*>/gi, '').trim();
        const [name, level, school, type, activation, range, duration, components, description, scaling, lists, kind] = FIELDS.map(get);
        const entry = { entryType: /^feature/i.test(kind || get('entrytype') || get('entryType')) ? 'features' : 'scriptcasting',
            name, level: String(parseInt(level, 10) || 0), activation, range, duration, desc: description || get('desc'), lists };
        if (entry.entryType === 'scriptcasting') Object.assign(entry, { school, sType: type || get('stype') || get('sType') || defaultType, comp: components || get('comp'), scaling });
        return entry;
    });
}
