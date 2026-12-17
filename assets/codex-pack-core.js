// Which campaign data goes into a Shared World and where it lands again. No Firebase here, so Node can test it.
// Campaign data lives at artifacts/{id}/public/data/...; a pack stores each section as an array (or a config object) on one document.
const D = (id) => ['artifacts', id, 'public', 'data'];
export const LIMIT = 950000; // Firestore documents max out at 1 MiB; leave headroom for field names.

// pack key -> collection name inside the campaign
export const COLS = {
    scripts: (id) => `scriptCodex_${id}`, vocations: (id) => `handbookVocations_${id}`, progressionTables: () => 'progressionTables',
    lineages: (id) => `handbookLineages_${id}`, backgrounds: (id) => `handbookBackgrounds_${id}`, gearArtifacts: () => 'gearArtifacts',
    worldlore: () => 'loreSections_worldlore', howtoplay: () => 'manualSections_howtoplay', archivistLibrary: (id) => `archivistLibrary_${id}`,
    custodiansAthenaeum: (id) => `custodiansAthenaeum_${id}`, landmarks: () => 'landmarks',
    // the pages the Player's Handbook and DM's Guide screens actually read
    howtoplayPages: () => 'manualPages_howtoplay', dmGuidePages: () => 'manualPages_dmsguide', worldLorePages: () => 'lorePages_worldlore',
};
// pack key -> [collection, doc] for single config documents
export const DOCS = {
    worldloreConfig: ['loreConfig', 'loreHeader_worldlore'], howtoplayConfig: ['manualConfig', 'header_howtoplay'],
    custodiansAthenaeumConfig: ['manualConfig', 'header_custodians_athenaeum'],
    terminology: ['campaignConfig', 'terminology'], // every word the DM renamed travels with the world
};
export const CHARS = { bestiary: 'BEAST', npcs: 'NPC' }; // pack key -> type inside the campaign's characters collection
export const MAPS_DOC = ['backpacks', 'party-cache'];

// What the DM ticks. Each group owns the pack keys it brings along.
export const GROUPS = [
    { id: 'scripts', label: 'Script Codex (spells & moves)', keys: ['scripts'] },
    { id: 'vocations', label: 'Vocations & progression', keys: ['vocations', 'progressionTables'] },
    { id: 'lineages', label: 'Lineages', keys: ['lineages'] },
    { id: 'backgrounds', label: 'Backgrounds', keys: ['backgrounds'] },
    { id: 'gear', label: 'Gear & Artifacts', keys: ['gearArtifacts'] },
    { id: 'bestiary', label: 'Bestiary', keys: ['bestiary'] },
    { id: 'npcs', label: 'NPCs', keys: ['npcs'] },
    { id: 'worldlore', label: 'World Lore', keys: ['worldlore', 'worldloreConfig', 'worldLorePages'] },
    { id: 'howtoplay', label: "Player's Handbook", keys: ['howtoplay', 'howtoplayConfig', 'howtoplayPages'] },
    { id: 'dmguide', label: "DM's Guide", keys: ['dmGuidePages'] },
    { id: 'terminology', label: 'Terminology (your renamed words)', keys: ['terminology'] },
    { id: 'archlibrary', label: 'Archivist Library', keys: ['archivistLibrary'] },
    { id: 'custodians', label: 'Custodian Library', keys: ['custodiansAthenaeum', 'custodiansAthenaeumConfig'] },
    { id: 'maps', label: 'Maps', keys: ['maps'] },
    { id: 'landmarks', label: 'Landmarks', keys: ['landmarks'] },
];

export const countOf = (pack, group) => group.keys.reduce((n, k) => n + (Array.isArray(pack[k]) ? pack[k].length : 0), 0);

// A stored record without its own id; the old id is kept so injection can restore fixed ids.
export const toPackRecord = ({ id, ...rest }) => ({ ...rest, _originalId: id });

// Keep only the ticked groups; everything else becomes empty so it never reaches the pack.
export function select(all, groupIds) {
    const keys = new Set(GROUPS.filter((g) => groupIds.includes(g.id)).flatMap((g) => g.keys));
    const out = {};
    for (const k of [...Object.keys(COLS), ...Object.keys(CHARS), 'maps']) out[k] = keys.has(k) ? all[k] || [] : [];
    for (const k of Object.keys(DOCS)) out[k] = keys.has(k) ? all[k] || null : null;
    return out;
}

// Fixed-id records (class_* and the lineage config) are written back under their own id; everything else gets a new one.
const keepsId = (oid) => oid === '_lineage_config' || String(oid || '').startsWith('class_');

// The writes that put a pack into campaign `id`: [{ kind:'add'|'set'|'maps', path, data }]. Executed by the caller in chunks.
export function planInject(pack, id) {
    const base = D(id), ops = [], now = Date.now();
    const fresh = ({ _originalId, ...r }) => ({ ...r, importedAt: now });
    for (const [key, name] of Object.entries(COLS)) {
        for (const r of pack[key] || []) {
            const path = [...base, name(id)];
            ops.push(keepsId(r._originalId) ? { kind: 'set', path: [...path, r._originalId], data: fresh(r) } : { kind: 'add', path, data: fresh(r) });
        }
    }
    for (const [key, type] of Object.entries(CHARS)) {
        for (const r of pack[key] || []) ops.push({ kind: 'add', path: [...base, 'characters'], data: { ...fresh(r), type: r.type || type, ...(type === 'NPC' ? { linkedUsername: null } : {}) } });
    }
    for (const [key, p] of Object.entries(DOCS)) if (pack[key]) ops.push({ kind: 'set', path: [...base, ...p], data: pack[key] });
    if (pack.maps?.length) ops.push({ kind: 'maps', path: [...base, ...MAPS_DOC], data: { maps: pack.maps } });
    return ops;
}
