// What each page stores, and how CSV/JSON columns map onto it.
import { parseCSV } from "./script-upload.js?v=5";

// columns: column name -> stored field. Extra JSON fields named like a stored field are accepted too.
export const KINDS = {
    backgrounds: {
        label: 'backgrounds', collection: (id) => `handbookBackgrounds_${id}`,
        columns: { name: 'name', tagline: 'tagline', description: 'desc', intro: 'intro', skills: 'skillProf', tools: 'toolProf', languages: 'languages', equipment: 'equipment', abilities: 'abilityScores', feature: 'featureName', featuretext: 'featureDesc', image: 'artUrl' },
        defaults: { custodianId: '', artUrl: '', detailArtUrl: '', tagline: '', desc: '', intro: '', skillProf: '', toolProf: '', languages: '', equipment: '', abilityScores: '', profOrder: '["skillProf","toolProf","languages","equipment","abilityScores"]', featureName: '', featureDesc: '', tables: '[]' }
    },
    vocations: {
        label: 'classes', collection: (id) => `handbookVocations_${id}`,
        columns: { name: 'name', source: 'source', tagline: 'tagline', primaryability: 'primaryAbility', hitdie: 'hitDie', saves: 'saves', skills: 'skills', weapons: 'weapons', armor: 'armor', tools: 'tools', equipment: 'equipment', intro: 'intro', image: 'artUrl' },
        defaults: { source: 'Homebrew', tagline: '', primaryAbility: '', hitDie: 'd8', saves: '', skills: '', weapons: '', armor: '', tools: '', equipment: '', intro: '', artUrl: '', detailArtUrl: '', subclasses: '[]', subclassDecisionGuide: '[]', subclassComparisonTable: '{"headers":["TRAIT"],"rows":[]}', loreBlocks: '[]' }
    },
    lineages: {
        label: 'races', collection: (id) => `handbookLineages_${id}`,
        columns: { name: 'name', category: 'category', speed: 'speed', size: 'size', description: 'desc', traits: 'traits', culture: 'cultureName', population: 'majorityPop', values: 'coreValues', government: 'government', belief: 'belief', practices: 'culturalPractices', attitudes: 'attitudes', mechanics: 'mechTraits', languages: 'mechLanguages', feats: 'mechFeats', equipment: 'mechEquipment', image: 'artUrl' },
        defaults: { custodianId: '', category: 'Uncategorized', speed: '30', size: 'M', desc: '', traits: '', intros: [], cultureName: '', majorityPop: '', coreValues: '', government: '', belief: '', culturalPractices: '', attitudes: '', mechTraits: '', mechDescription: '', mechBackgrounds: '', mechLanguages: '', mechFeats: '', mechEquipment: '', mechTables: '[]' }
    },
    landmarks: {
        label: 'landmarks', collection: () => 'landmarks',
        columns: { name: 'name', region: 'region', quote: 'quote', description: 'desc', tags: 'tags', visibility: 'visibility', image: 'artUrl' },
        defaults: { region: 'Unknown', quote: '', desc: '', artUrl: '', tags: '', visibility: 'unpublished', linkedUsername: '', discoveries: [], personalLore: '' }
    },
    gear_artifacts: {
        label: 'artifacts', collection: () => 'gearArtifacts',
        columns: { name: 'name', type: 'type', rarity: 'rarity', weight: 'weight', volt: 'priceVt', byte: 'priceByt', circuit: 'priceCr', scrap: 'priceSc', properties: 'properties', description: 'desc', visibility: 'visibility', image: 'artUrl' },
        defaults: { type: 'Item', rarity: 'Common', weight: '', baseValueScrap: 0, priceVt: 0, priceByt: 0, priceCr: 0, priceSc: 0, visibility: 'public', linkedUsername: '', artUrl: '', properties: '', desc: '' }
    }
};

const strip = (v) => typeof v === 'string' ? v.replace(/<\/?[a-z!][^>]*>/gi, '').trim()
    : Array.isArray(v) ? v.map(strip)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x)])) : v;

export function readRecords(page, text, fileName) {
    const kind = KINDS[page];
    const data = /\.json$/i.test(fileName) ? JSON.parse(text) : parseCSV(text);
    const list = Array.isArray(data) ? data : data?.[kind.label];
    if (!Array.isArray(list)) throw new Error(`That file has no list of ${kind.label}.`);
    const fields = new Map([...Object.keys(kind.defaults), ...Object.values(kind.columns)].map(f => [f.toLowerCase(), f]));
    for (const [column, field] of Object.entries(kind.columns)) fields.set(column, field);
    return list.map(row => {
        const out = {};
        for (const [key, raw] of Object.entries(row || {})) {
            const field = fields.get(key.toLowerCase());
            if (!field || raw === '' || raw == null) continue; // blank cells never overwrite
            let v = strip(raw);
            if (/^price/.test(field) || field === 'baseValueScrap') v = parseInt(v, 10) || 0;
            else if (/artUrl$/i.test(field)) { if (!/^https?:\/\/[^"'<>\s\\]+$/i.test(v)) continue; }
            else if (Array.isArray(kind.defaults[field])) { if (!Array.isArray(v)) continue; }
            else if (typeof v === 'object') v = JSON.stringify(v); // tables, subclasses and the like are stored as text
            else v = String(v);
            if (field === 'visibility') v = /^priv/i.test(v) ? 'private' : /^pub/i.test(v) ? 'public' : 'unpublished';
            if (field === 'rarity') v = v.charAt(0).toUpperCase() + v.slice(1).toLowerCase();
            out[field] = v;
        }
        return { data: out, defaults: kind.defaults };
    }).filter(r => r.data.name);
}

export function templateCSV(page) {
    const columns = Object.keys(KINDS[page].columns);
    return columns.join(',') + '\n' + columns.map(c => c === 'name' ? 'Example' : '').join(',') + '\n';
}
