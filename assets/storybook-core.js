// Pure logic for the Storybook pages (Lineages, Vocations, Backgrounds): what an entry shows,
// and what "add to character" changes. No DOM or Firebase here so it can be tested in Node.
export const SKILLS = ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Belief', 'Sleight of Hand', 'Stealth', 'Survival'];
const ABIL = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' };
export const skillKey = (n) => n.toLowerCase().replace(/ /g, '_').replace(/[()]/g, '');
export const strip = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const none = (t) => !strip(t) || /^(none|n\/a|—|-)$/i.test(strip(t));
const json = (s) => { if (Array.isArray(s)) return s; try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
export const parseSkills = (t) => SKILLS.filter((s) => new RegExp(`\\b${s === 'Belief' ? '(Belief|Religion)' : s}\\b`, 'i').test(strip(t)));
export const parseSaves = (t) => Object.entries(ABIL).filter(([n]) => new RegExp(n, 'i').test(strip(t))).map(([, k]) => k);

// Lists like subclasses / lore blocks: show whatever title + text each item has.
const items = (v, limit = 12) => json(v).slice(0, limit).map((x) => typeof x === 'string' ? { h: '', t: x } : { h: strip(x.name || x.title || x.header || ''), t: strip(x.desc || x.description || x.text || x.summary || x.body || x.content || '') }).filter((x) => x.h || x.t);

export function contentFor(kind, r) {
    const P = (k, v) => (none(v) ? null : [k, strip(v)]);
    const S = (h, t) => (none(t) ? null : { h, t: strip(t) });
    const tables = json(r.mechTables || r.tables).filter((t) => t && t.headers && t.rows);
    let plates, sections;
    if (kind === 'species') {
        plates = [P('Creature Type', r.creatureType || 'Humanoid'), P('Size', r.size), P('Speed', r.speed && /^\d+$/.test(strip(r.speed)) ? `${strip(r.speed)} ft.` : r.speed), P('Lineage Type', r.category)];
        const culture = [['Culture', r.cultureName], ['Majority', r.majorityPop], ['Core Values', r.coreValues], ['Government', r.government], ['Beliefs', r.belief], ['Practices', r.culturalPractices], ['Attitudes', r.attitudes]].filter(([, v]) => !none(v)).map(([k, v]) => `${k}: ${strip(v)}`);
        sections = [S('Special Traits', r.mechTraits || r.traits), S('The Tale', r.desc), S('In Their Own Lands', r.mechDescription), S('Tongues', r.mechLanguages), S('Gifts & Feats', r.mechFeats), culture.length ? { h: 'Their Ways', t: culture.join('\n') } : null];
    } else if (kind === 'background') {
        plates = [P('Ability Scores', r.abilityScores), P('Origin Feat', r.feat || r.originFeat || r.mechFeat), P('Skill Proficiencies', r.skillProf), P('Tool Proficiency', r.toolProf), P('Languages', r.languages), P('Equipment', r.equipment)];
        sections = [S('The Tale', r.intro || r.desc), r.featureName || r.featureDesc ? { h: strip(r.featureName).replace(/^Feature:\s*/i, '') || 'Feature', t: strip(r.featureDesc) } : null];
    } else {
        plates = [P('Hit Die', r.hitDie), P('Primary Ability', r.primaryAbility), P('Saving Throws', r.saves), P('Skills', r.skills), P('Weapons', r.weapons), P('Armor', r.armor), P('Tools', r.tools), P('Equipment', r.equipment)];
        sections = [{ h: 'The Calling', html: r.intro, t: strip(r.intro || r.desc) }, ...items(r.loreBlocks, 6), ...(items(r.subclasses).length ? [{ h: 'Paths & Subclasses', list: items(r.subclasses) }] : [])];
    }
    return { title: strip(r.name) || 'Untitled', tagline: strip(r.tagline), art: r.detailArtUrl || r.artUrl || r.gridUrl || '', plates: plates.filter(Boolean), sections: sections.filter((s) => s && (s.t || s.html || s.list)), tables };
}

// Subclasses of a vocation entry as clean paths: { name, desc, features:[{level,h,t}] }.
export const pathsFor = (r) => json(r.subclasses).filter((s) => s && typeof s === 'object').map((s) => ({
    name: strip(s.name), desc: strip(s.desc || s.description),
    features: (Array.isArray(s.features) ? s.features : []).map((f) => ({ level: strip(f.level), h: strip(f.title || f.name), t: strip(f.desc || f.description) })).filter((f) => f.h || f.t),
})).filter((p) => p.name);

// Choosing a path sets the sheet's Archetype and files the path's features under Path Notes.
export function planPath(vocName, path, c) {
    const tag = `[Path: ${path.name}]`;
    const block = `${tag} (${strip(vocName)})\n${[path.desc, ...path.features.map((f) => `${f.level ? `Lv ${f.level} ` : ''}${f.h}: ${f.t}`)].filter(Boolean).join('\n')}`.slice(0, 2500);
    const sum = [`Path: ${c.archetype || 'none'} → ${path.name}`, 'Path features added to your Path notes'];
    const lvl = level(c);
    if (lvl < 3) sum.push('Reminder: most paths unlock at level 3, so you can choose now and use it later');
    return { updates: { archetype: path.name, pathNotes: append(c.pathNotes, block, tag) }, summary: sum };
}

const append = (old, block, tag) => (String(old ?? '').includes(tag) ? old : (old ? `${old}\n\n` : '') + block);
const cut = (s, n = 1500) => strip(s).slice(0, n);
const level = (c) => Math.max(1, parseInt(c.level, 10) || 1);

// Returns { updates, summary[] } or { error }. mode is only used for classes: 'replace' | 'multi'.
export function planApply(kind, r, c, mode = 'replace') {
    const name = strip(r.name), u = {}, sum = [];
    if (kind === 'species') {
        u.race = name; sum.push(`Species: ${c.race || 'none'} → ${name}`);
        if (!none(r.size)) { u.size = strip(r.size); sum.push(`Size: ${u.size}`); }
        const sp = parseInt(strip(r.speed), 10);
        if (sp) { u.speed = String(sp); sum.push(`Speed: ${sp} ft.`); }
        const tr = cut(r.mechTraits || r.traits);
        if (tr) { u.traits = append(c.traits, `[Species: ${name}]\n${tr}`, `[Species: ${name}]`); sum.push('Species traits added to your Traits notes'); }
    } else if (kind === 'background') {
        u.backgroundTitle = name; sum.push(`Background: ${c.backgroundTitle || 'none'} → ${name}`);
        const d = strip(r.tagline || r.desc); if (d) u.backgroundDesc = d;
        const sk = parseSkills(r.skillProf); sk.forEach((s) => { u[`prof_${skillKey(s)}`] = true; });
        if (sk.length) sum.push(`Skill proficiencies: ${sk.join(', ')}`);
        if (!none(r.toolProf)) { u.profTools = append(c.profTools, strip(r.toolProf), strip(r.toolProf)); sum.push(`Tool proficiency: ${strip(r.toolProf)}`); }
        if (r.featureName || r.featureDesc) { u.traits = append(u.traits ?? c.traits, `[Background: ${name}] ${strip(r.featureName).replace(/^Feature:\s*/i, '')}: ${cut(r.featureDesc, 600)}`, `[Background: ${name}]`); sum.push('Background feature added to your Traits notes'); }
        if (!none(r.abilityScores)) sum.push(`Reminder: raise your ability scores yourself (${strip(r.abilityScores)})`);
        if (!none(r.equipment)) sum.push(`Reminder: take your starting gear (${strip(r.equipment)})`);
    } else {
        const lvl = level(c);
        if (mode === 'multi') {
            const have = Array.isArray(c.classes) && c.classes.length ? c.classes : (c.class ? [{ name: strip(c.class), level: lvl }] : []);
            if (!have.length) return planApply(kind, r, c, 'replace');
            if (have.some((x) => x.name.toLowerCase() === name.toLowerCase())) return { error: `Already has levels in ${name}. Use Level Up instead.` };
            const total = have.reduce((a, x) => a + (parseInt(x.level, 10) || 0), 0) + 1;
            if (total > 20) return { error: 'Total level cannot exceed 20.' };
            u.classes = [...have, { name, level: 1 }]; u.class = u.classes.map((x) => `${x.name} ${x.level}`).join(' / '); u.level = total;
            sum.push(`Multiclass: adds 1 level of ${name} (total level ${total})`, 'Use Level Up to roll hit points for the new level');
        } else {
            u.class = name; u.classes = [{ name, level: lvl }];
            sum.push(`Class: ${c.class || 'none'} → ${name}`);
            if (!none(r.hitDie)) { u.hd = `${lvl}${strip(r.hitDie)}`; sum.push(`Hit dice: ${u.hd}`); }
            const saves = parseSaves(r.saves);
            Object.values(ABIL).forEach((k) => { u[`save_prof_${k}`] = saves.includes(k); });
            if (saves.length) sum.push(`Saving throws: ${saves.map((s) => s.toUpperCase()).join(', ')}`);
            if (!none(r.armor)) { u.profArmor = strip(r.armor); sum.push(`Armor: ${u.profArmor}`); }
            if (!none(r.weapons)) { u.profWeapons = strip(r.weapons); sum.push(`Weapons: ${u.profWeapons}`); }
            if (!none(r.tools)) { u.profTools = append(c.profTools, strip(r.tools), strip(r.tools)); sum.push(`Tools: ${strip(r.tools)}`); }
            if (!none(r.skills)) sum.push(`Reminder: pick your class skills (${strip(r.skills)})`);
        }
    }
    return { updates: u, summary: sum };
}

export const newNpcBase = (name) => ({ type: 'NPC', visibility: 'unpublished', allegiance: 'neutral', linkedUsername: null, name, summary: '', personality: '', description: '', dmNotes: '', isDeleted: false, status: 'alive', hpMax: 10, hpCurrent: 10, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, profBonus: 2, skills: [], imageSrc: '' });
