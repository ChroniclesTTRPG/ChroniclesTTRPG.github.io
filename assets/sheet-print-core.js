// Builds the printable character sheet (original layout, standard 5e sections) from plain data. Returns an HTML string.
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl = (t) => esc(t).replace(/\n/g, '<br>');
const box = (title, body, cls = '') => `<section class="ps-box ${cls}"><h4>${esc(title)}</h4>${body}</section>`;
const stat = (label, v) => `<div class="ps-stat"><b>${esc(v || '—')}</b><span>${esc(label)}</span></div>`;
const safeImg = (u) => /^(https:\/\/|data:image\/)/.test(u || '') ? u : '';

export function sheetHtml(d) {
    const img = safeImg(d.portrait);
    const abil = d.abilities.map(a => `<div class="ps-abil"><span>${esc(a.full || a.abbr)}</span><b>${esc(a.mod)}</b><i>${esc(a.score)}</i></div>`).join('');
    const saves = d.saves.map(s => `<li><u class="${s.prof ? 'on' : ''}"></u><b>${esc(s.mod)}</b> ${esc(s.abbr)}</li>`).join('');
    const skills = d.skills.map(s => `<li><u class="${s.prof ? 'on' : ''}"></u><b>${esc(s.mod)}</b> ${esc(s.name)} <small>(${esc(s.abbr)})</small></li>`).join('');
    const atk = d.attacks.filter(a => a.name).map(a => `<tr><td>${esc(a.name)}</td><td>${esc(a.bonus)}</td><td>${esc(a.dmg)}</td></tr>`).join('');
    const spells = [...d.spells].sort((a, b) => (+a.level || 0) - (+b.level || 0));
    const spellRows = spells.map(m => `<div class="ps-spell"><b>${esc(m.name)}</b> <small>${[/^\d+$/.test(m.level) ? 'Level ' + m.level : m.level, m.school, m.range, m.duration].filter(Boolean).map(esc).join(' · ')}</small><p>${nl(m.desc)}</p></div>`).join('');
    const feats = d.features.map(m => `<div class="ps-spell"><b>${esc(m.name)}</b><p>${nl(m.desc)}</p></div>`).join('');
    const l = (k, v) => v ? `<p><b>${k}:</b> ${esc(v)}</p>` : '';
    return `
<div class="ps-page">
  <header class="ps-head"><div class="ps-name"><b>${esc(d.name)}</b><span>Character Name</span></div>
    <div class="ps-meta">${stat('Class & Level', `${d.cls} ${d.level}`.trim())}${stat('Background', d.bg)}${stat('Race', d.race)}${stat('Alignment', d.alignment)}${stat('Experience', d.xp)}</div></header>
  <div class="ps-cols">
    <div class="ps-col a"><div class="ps-abils">${abil}</div>
      <div class="ps-side">${stat('Inspiration', d.insp)}${stat('Proficiency Bonus', d.profBonus)}</div>
      ${box('Saving Throws', `<ul class="ps-list">${saves}</ul>`)}${box('Skills', `<ul class="ps-list">${skills}</ul>`)}
      ${stat('Passive Perception', d.passive)}
      ${box('Proficiencies & Languages', l('Armor', d.armor) + l('Weapons', d.weapons) + l('Tools', d.tools) + l('Languages', d.languages))}</div>
    <div class="ps-col b"><div class="ps-combat">${stat('Armor Class', d.ac)}${stat('Initiative', d.init)}${stat('Speed', d.speed)}</div>
      ${box('Hit Points', `<div class="ps-hp"><span>Maximum <b>${esc(d.hpMax)}</b></span><span>Current <b class="blank">${esc(d.hpCur)}</b></span><span>Temporary <b class="blank"></b></span></div><div class="ps-hp"><span>Hit Dice <b>${esc(d.hd)}</b></span><span>Death Saves <b>○○○ / ○○○</b></span></div>`)}
      ${box('Attacks & Spellcasting', `<table class="ps-atk"><tr><th>Name</th><th>Bonus</th><th>Damage / Type</th></tr>${atk}</table>`)}
      ${box('Equipment', `<p class="ps-coins">${d.coins.map(([k, v]) => `<span>${esc(k)} <b>${esc(v)}</b></span>`).join('')}</p><p>${nl(d.inventory)}</p>`)}</div>
    <div class="ps-col c">
      ${img ? `<div class="ps-portrait"><img src="${esc(img)}" alt=""></div>` : ''}
      ${box('Personality Traits', `<p>${nl(d.traits)}</p>`)}${box('Ideals', `<p>${nl(d.ideals)}</p>`)}${box('Bonds', `<p>${nl(d.bonds)}</p>`)}${box('Flaws', `<p>${nl(d.flaws)}</p>`)}
      ${box('Features & Traits', feats || '<p></p>')}</div>
  </div>
</div>
<div class="ps-page">
  <header class="ps-head"><div class="ps-name"><b>${esc(d.name)}</b><span>Character Details</span></div>
    <div class="ps-meta">${stat('Age', d.age)}${stat('Height', d.height)}${stat('Weight', d.weight)}${stat('Eyes', d.eyes)}${stat('Skin', d.skin)}${stat('Hair', d.hair)}</div></header>
  <div class="ps-cols two">
    <div class="ps-col">${img ? `<div class="ps-portrait big"><img src="${esc(img)}" alt=""></div>` : ''}${box('Appearance', `<p>${nl(d.appearance)}</p>`)}</div>
    <div class="ps-col">${box(d.bgTitle || 'Background', `<p>${nl(d.bgDesc)}</p>`)}${box('Allies & Organizations', '<p></p>')}${box('Treasure', '<p></p>')}</div>
  </div>
</div>
${spells.length ? `<div class="ps-page"><header class="ps-head"><div class="ps-name"><b>${esc(d.name)}</b><span>Spellcasting</span></div></header><div class="ps-spells">${spellRows}</div></div>` : ''}
<p class="ps-foot">${esc(d.system || '')} · Printed from Chronicles of the Realm</p>`;
}
