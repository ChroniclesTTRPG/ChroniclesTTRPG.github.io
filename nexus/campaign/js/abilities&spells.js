/**
 * Vocation & Scriptcasting Progression Engine
 * Safely overrides characters.js grid rendering and class specifics.
 */

const VOCATION_TIERS = {
  full: {
    label: "Full Scriptcaster",
    maxTier: 9,
    hasTricks: true,
    hasFeatures: false,
    classes: [
      "archivist", "wizard",
      "scriptweaver", "sorcerer",
      "war-touched", "wartouched", "warlock",
      "orator", "bard",
      "wilderness warden", "warden", "druid",
      "chronicler", "cleric"
    ],
    descriptions: {
      "archivist": "Studies ancient knowledge, recovered Script patterns, and the principles behind Scriptcasting. Archivists maintain extensive collections of recorded Scripts and can learn a wide variety of them.",
      "wizard": "Studies ancient knowledge, recovered Script patterns, and the principles behind Scriptcasting.",
      "scriptweaver": "Channels Script energy through their own altered physiology and instinctive connection to the Fracture. Their abilities are often more intuitive than academic, allowing them to produce unusual and highly personal Script effects.",
      "sorcerer": "Channels Script energy through altered physiology and instinctive connection to the Fracture.",
      "war-touched": "Gains Scriptcasting through an extraordinary connection to a powerful force, entity, or phenomenon beyond ordinary understanding. Their Scripts often reflect the nature of whatever has altered or empowered them.",
      "wartouched": "Gains Scriptcasting through an extraordinary connection to a powerful force or entity.",
      "warlock": "Gains Scriptcasting through an extraordinary connection to a powerful force, entity, or phenomenon.",
      "orator": "Uses voice, performance, rhythm, memory, and expression to influence the systems around them. Their Scripts can strengthen allies, disrupt enemies, manipulate perception, and alter the flow of an encounter.",
      "bard": "Uses voice, performance, rhythm, memory, and expression to influence surrounding systems.",
      "wilderness warden": "Uses an intimate understanding of living systems, environmental patterns, and the forces of the Thornsong Wilds to produce Scripts. Their abilities allow them to alter their surroundings and interact with the natural world.",
      "warden": "Uses an intimate understanding of living systems and environmental patterns.",
      "druid": "Uses an intimate understanding of living systems and natural forces.",
      "chronicler": "Uses recorded knowledge, resonance, memory, and practiced Script techniques to preserve, restore, and manipulate the forces that sustain living beings. Chroniclers are not priests and do not draw power from gods or religion.",
      "cleric": "Uses recorded knowledge, resonance, and memory to preserve, restore, and manipulate living forces."
    }
  },
  half: {
    label: "Half Scriptcaster",
    maxTier: 5,
    hasTricks: false,
    hasFeatures: true,
    classes: ["heartbound", "paladin", "nomad", "ranger", "fabricator", "artificer"],
    descriptions: {
      "heartbound": "Combines martial training, discipline, and Scriptcasting to protect allies and confront threats directly. Heartbound abilities are built around conviction, personal codes, and the ability to endure rather than divine or holy power.",
      "paladin": "Combines martial training, discipline, and Scriptcasting built around conviction and endurance.",
      "nomad": "Combines wilderness survival, tracking, combat, and Scriptcasting. Nomads use Scripts to enhance their mobility, interact with hostile environments, and gain advantages while hunting or exploring.",
      "ranger": "Combines wilderness survival, tracking, combat, and Scriptcasting to gain environmental advantages.",
      "fabricator": "Combines engineering, crafting, specialized equipment, and Scriptcasting. Fabricators use their understanding of Mechanum and recovered technology to create, modify, and manipulate equipment through Scripts.",
      "artificer": "Combines engineering, crafting, specialized equipment, and Scriptcasting."
    }
  },
  limited: {
    label: "Limited Scriptcaster",
    maxTier: 4,
    hasTricks: true,
    hasFeatures: true,
    classes: [
      "warrior (script-trained)", "warrior script-trained", "warrior script trained",
      "scavenger (script-trained)", "scavenger script-trained", "scavenger script trained"
    ],
    descriptions: {
      "warrior (script-trained)": "A Warrior who follows a Scriptcasting-focused specialization can combine martial techniques with a limited selection of Scripts, allowing them to reinforce their combat abilities without becoming a dedicated Scriptcaster.",
      "warrior script-trained": "Combines martial techniques with a limited selection of Scripts.",
      "warrior script trained": "Combines martial techniques with a limited selection of Scripts.",
      "scavenger (script-trained)": "A Scavenger who follows a Scriptcasting-focused specialization can incorporate limited Scripts into stealth, infiltration, mobility, and deception, giving them unusual tools without sacrificing their core survival skills.",
      "scavenger script-trained": "Incorporates limited Scripts into stealth, infiltration, mobility, and deception.",
      "scavenger script trained": "Incorporates limited Scripts into stealth, infiltration, mobility, and deception."
    }
  },
  none: {
    label: "Non-Scriptcaster",
    maxTier: 0,
    hasTricks: false,
    hasFeatures: true,
    classes: ["vanguard", "barbarian", "peacekeeper", "monk", "warrior", "fighter", "scavenger", "rogue"],
    descriptions: {
      "vanguard": "Focuses on raw physical power, endurance, aggression, and surviving punishment.",
      "barbarian": "Focuses on raw physical power, endurance, aggression, and surviving punishment.",
      "peacekeeper": "Focuses on disciplined movement, body control, precision, and mastery of unarmed combat.",
      "monk": "Focuses on disciplined movement, body control, precision, and unarmed combat.",
      "warrior": "Focuses on weapons, armor, battlefield technique, and adaptable martial training.",
      "fighter": "Focuses on weapons, armor, battlefield technique, and adaptable martial training.",
      "scavenger": "Focuses on stealth, improvisation, traps, precision attacks, and surviving through cunning.",
      "rogue": "Focuses on stealth, improvisation, traps, precision attacks, and surviving through cunning."
    }
  }
};

/**
 * Normalizes input string and matches against recognized vocation tiers
 */
function getVocationCategory(className) {
  if (!className || typeof className !== "string") {
    return { tierKey: "none", config: VOCATION_TIERS.none };
  }

  const cleanInput = className.trim().toLowerCase();

  // Check limited scriptcasters first due to specific string matching
  for (const c of VOCATION_TIERS.limited.classes) {
    if (cleanInput.includes(c) || c.includes(cleanInput)) {
      return { tierKey: "limited", config: VOCATION_TIERS.limited };
    }
  }

  for (const [tierKey, config] of Object.entries(VOCATION_TIERS)) {
    if (tierKey === "limited") continue;
    for (const c of config.classes) {
      if (cleanInput.includes(c) || c.includes(cleanInput)) {
        return { tierKey, config };
      }
    }
  }

  return { tierKey: "none", config: VOCATION_TIERS.none };
}

// Global Override Function for characters.js
window.updateClassSpecifics = function () {
  const classInput = document.getElementById("class-input") || document.querySelector('input[data-key="class"]');
  const className = classInput ? classInput.value || "" : "";
  const { tierKey, config } = getVocationCategory(className);

  const movesSelector = document.getElementById("moves-selector");
  if (movesSelector) {
    if (tierKey === "full") {
      // FORCE "scriptcasting" view and hide selector options entirely
      movesSelector.value = "scriptcasting";
      movesSelector.disabled = true;
      if (movesSelector.parentElement) {
        movesSelector.parentElement.style.display = "none";
      }
    } else if (tierKey === "none") {
      // FORCE "features" view and hide selector
      movesSelector.value = "features";
      movesSelector.disabled = true;
      if (movesSelector.parentElement) {
        movesSelector.parentElement.style.display = "none";
      }
    } else {
      // Enable toggle dropdown for Half & Limited Scriptcasters
      movesSelector.disabled = false;
      if (movesSelector.parentElement) {
        movesSelector.parentElement.style.display = "flex";
      }
    }
  }

  renderAbilitiesAndScriptsGrid(tierKey, config, className);
  updateVocationTrackers(tierKey, config, className);
};

// Global Override for renderMovesGrid
window.renderMovesGrid = function () {
  window.updateClassSpecifics();
};

/**
 * Renders the primary abilities and scripts grid container
 */
function renderAbilitiesAndScriptsGrid(tierKey, config, rawClassName) {
  const gridContainer = document.getElementById("features-lvl-grid");
  if (!gridContainer) return;

  gridContainer.innerHTML = "";

  // 1. FULL SCRIPTCASTERS: STRICTLY NO PHYSICAL FEATURES (Level 0 Tricks & Levels 1-9 ONLY)
  if (tierKey === "full") {
    const heading = document.createElement("div");
    heading.className = "col-span-full border-b border-gold/40 pb-1 mt-2 mb-2 font-heading font-bold text-gold-dark uppercase text-xs flex justify-between items-center";
    heading.innerHTML = `<span>Scriptcasting Codex (Tricks Level 0 & Tiers 1–9)</span> <span class="text-[9px] text-blood font-black">PURE SCRIPTS — NO FEATURES</span>`;
    gridContainer.appendChild(heading);

    if (config.hasTricks) {
      const trickCard = document.createElement("div");
      trickCard.className = "lvl-card sheet-card border-gold/50";
      trickCard.innerHTML = `
        <div class="lvl-header flex justify-between items-center">
          <span class="text-gold-dark font-bold">Script Tricks (Level 0)</span>
          <span class="text-[8px] font-black uppercase bg-gold/25 text-gold-dark px-1.5 py-0.5 rounded">At-Will</span>
        </div>
        <div id="script-list-trick" class="space-y-1 my-2 min-h-[30px]"></div>
        <button onclick="window.openMoveModal ? window.openMoveModal('Tricks (0)') : null" class="mt-auto text-[10px] font-bold text-blood uppercase hover:underline">+ Add Script Trick</button>
      `;
      gridContainer.appendChild(trickCard);
    }

    for (let tier = 1; tier <= config.maxTier; tier++) {
      const card = document.createElement("div");
      card.className = "lvl-card sheet-card";
      card.innerHTML = `
        <div class="lvl-header flex justify-between items-center">
          <span class="font-bold">Script Level ${tier}</span>
          <span class="text-[8px] font-bold uppercase text-blood">${config.label}</span>
        </div>
        <div id="script-list-tier-${tier}" class="space-y-1 my-2 min-h-[30px]"></div>
        <button onclick="window.openMoveModal ? window.openMoveModal('Level ${tier}') : null" class="mt-auto text-[10px] font-bold text-blood uppercase hover:underline">+ Add Level ${tier} Script</button>
      `;
      gridContainer.appendChild(card);
    }
    return;
  }

  // 2. NON-SCRIPTCASTERS: PHYSICAL FEATURES (Levels 1–20 ONLY)
  if (tierKey === "none") {
    const heading = document.createElement("div");
    heading.className = "col-span-full border-b border-gold/40 pb-1 mt-2 mb-2 font-heading font-bold text-blood uppercase text-xs flex justify-between items-center";
    heading.innerHTML = `<span>Martial & Vocation Features (Levels 1–20)</span> <span class="text-[9px] text-gray-500 font-black">PHYSICAL FEATURES ONLY</span>`;
    gridContainer.appendChild(heading);

    for (let level = 1; level <= 20; level++) {
      const card = document.createElement("div");
      card.className = "lvl-card sheet-card";
      card.innerHTML = `
        <div class="lvl-header flex justify-between items-center">
          <span class="font-bold">Level ${level} Feature</span>
          <span class="text-[8px] font-bold uppercase text-gray-500">Feature</span>
        </div>
        <div id="feature-list-lvl-${level}" class="space-y-1 my-2 min-h-[30px]"></div>
        <button onclick="window.openMoveModal ? window.openMoveModal('Level ${level}') : null" class="mt-auto text-[10px] font-bold text-blood uppercase hover:underline">+ Add Feature</button>
      `;
      gridContainer.appendChild(card);
    }
    return;
  }

  // 3. HALF & LIMITED SCRIPTCASTERS: Physical Features AND Scripts
  if (config.hasFeatures) {
    const featureHeading = document.createElement("div");
    featureHeading.className = "col-span-full border-b border-gold/40 pb-1 mt-2 mb-2 font-heading font-bold text-blood uppercase text-xs";
    featureHeading.innerText = "Physical & Specialization Features (Levels 1–20)";
    gridContainer.appendChild(featureHeading);

    for (let level = 1; level <= 20; level++) {
      const card = document.createElement("div");
      card.className = "lvl-card sheet-card";
      card.innerHTML = `
        <div class="lvl-header flex justify-between items-center">
          <span class="font-bold">Level ${level} Feature</span>
          <span class="text-[8px] font-bold uppercase text-gray-500">Feature</span>
        </div>
        <div id="feature-list-lvl-${level}" class="space-y-1 my-2 min-h-[30px]"></div>
        <button onclick="window.openMoveModal ? window.openMoveModal('Level ${level}') : null" class="mt-auto text-[10px] font-bold text-blood uppercase hover:underline">+ Add Feature</button>
      `;
      gridContainer.appendChild(card);
    }

    const scriptHeading = document.createElement("div");
    scriptHeading.className = "col-span-full border-b border-gold/40 pb-1 mt-6 mb-2 font-heading font-bold text-gold uppercase text-xs";
    scriptHeading.innerText = `Scriptcasting Progression (Levels 1–${config.maxTier})`;
    gridContainer.appendChild(scriptHeading);

    if (config.hasTricks) {
      const trickCard = document.createElement("div");
      trickCard.className = "lvl-card sheet-card border-gold/50";
      trickCard.innerHTML = `
        <div class="lvl-header flex justify-between items-center">
          <span class="text-gold-dark font-bold">Script Tricks (Level 0)</span>
          <span class="text-[8px] font-black uppercase bg-gold/25 text-gold-dark px-1.5 py-0.5 rounded">At-Will</span>
        </div>
        <div id="script-list-trick" class="space-y-1 my-2 min-h-[30px]"></div>
        <button onclick="window.openMoveModal ? window.openMoveModal('Tricks (0)') : null" class="mt-auto text-[10px] font-bold text-blood uppercase hover:underline">+ Add Script Trick</button>
      `;
      gridContainer.appendChild(trickCard);
    }

    for (let tier = 1; tier <= config.maxTier; tier++) {
      const card = document.createElement("div");
      card.className = "lvl-card sheet-card";
      card.innerHTML = `
        <div class="lvl-header flex justify-between items-center">
          <span class="font-bold">Script Level ${tier}</span>
          <span class="text-[8px] font-bold uppercase text-blood">${config.label}</span>
        </div>
        <div id="script-list-tier-${tier}" class="space-y-1 my-2 min-h-[30px]"></div>
        <button onclick="window.openMoveModal ? window.openMoveModal('Level ${tier}') : null" class="mt-auto text-[10px] font-bold text-blood uppercase hover:underline">+ Add Level ${tier} Script</button>
      `;
      gridContainer.appendChild(card);
    }
  }
}

/**
 * Updates dynamic vocation information cards, descriptions, and available slot trackers
 */
function updateVocationTrackers(tierKey, config, rawClassName) {
  const trackerCard = document.getElementById("dynamic-class-trackers-card");
  const trackerContent = document.getElementById("dynamic-class-trackers-content");

  if (!trackerCard || !trackerContent) return;

  if (!rawClassName.trim()) {
    trackerCard.classList.add("hidden");
    return;
  }

  trackerCard.classList.remove("hidden");

  let cleanKey = rawClassName.trim().toLowerCase();
  let desc = config.descriptions[cleanKey] || `${config.label} vocation.`;

  let slotsHtml = "";
  if (tierKey !== "none") {
    slotsHtml = `
      <div class="border-t border-dashed border-gold/30 pt-3 mt-3">
        <div class="text-[10px] font-bold uppercase text-blood font-heading mb-2">Available Script Slots</div>
        <div class="grid grid-cols-5 gap-2 text-center">
          ${Array.from({ length: config.maxTier }, (_, i) => `
            <div class="border border-gold/40 p-1 rounded bg-black/10">
              <span class="text-[8px] block font-bold text-gray-500">Lvl ${i + 1}</span>
              <input type="number" class="text-center font-bold text-xs w-full bg-transparent" placeholder="0">
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  trackerContent.innerHTML = `
    <div class="space-y-2 font-serif text-xs">
      <div class="flex justify-between items-center border-b pb-1">
        <span class="font-heading font-bold text-blood uppercase">${rawClassName}</span>
        <span class="text-[9px] font-black uppercase text-gold bg-black/40 px-2 py-0.5 rounded border border-gold/30">${config.label}</span>
      </div>
      <p class="italic text-ink leading-relaxed">${desc}</p>
      ${slotsHtml}
    </div>
  `;
}

document.addEventListener("DOMContentLoaded", () => {
  const classInput = document.getElementById("class-input") || document.querySelector('input[data-key="class"]');
  if (classInput) {
    classInput.addEventListener("input", window.updateClassSpecifics);
    classInput.addEventListener("change", window.updateClassSpecifics);
  }
});