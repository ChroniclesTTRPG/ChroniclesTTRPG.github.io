window.toggleEditMode = function () {
  document.body.classList.toggle("layout-edit-mode");
  const btn = document.getElementById("toggle-edit-btn");
  const isEditing = document.body.classList.contains("layout-edit-mode");
  if (btn) {
    btn.innerText = isEditing ? "Disable Customization Mode" : "Enable Customization Mode";
  }
  attachControlOverlay();
};

let draggedElement = null;

function attachControlOverlay() {
  if (!document.body) return; // Prevent "null is not an object" error

  const cards = document.querySelectorAll(".sheet-card, .sheet-section, .module-wrapper");

  cards.forEach((card) => {
    if (!card.classList.contains("module-wrapper")) {
      card.classList.add("module-wrapper");
    }

    card.setAttribute("draggable", "true");

    card.removeEventListener("dragstart", handleDragStart);
    card.removeEventListener("dragover", handleDragOver);
    card.removeEventListener("dragleave", handleDragLeave);
    card.removeEventListener("drop", handleDrop);

    card.addEventListener("dragstart", handleDragStart);
    card.addEventListener("dragover", handleDragOver);
    card.addEventListener("dragleave", handleDragLeave);
    card.addEventListener("drop", handleDrop);

    window.ensureHelpIcon(card);

    if (!card.querySelector(".card-edit-toolbar")) {
      let toolbar = document.createElement("div");
      toolbar.className = "card-edit-toolbar edit-mode-only flex items-center justify-between gap-2 mb-2 bg-black/30 p-1.5 rounded border border-gold/40 cursor-grab active:cursor-grabbing";
      toolbar.innerHTML = `
        <span class="text-[10px] font-heading text-gold font-bold uppercase tracking-wider">:: Drag (Top/Bottom/Left/Right)</span>
        <div class="flex gap-1">
          <button type="button" onclick="window.editCard(this)" class="fantasy-btn-alt px-2 py-0.5 text-[10px] rounded">✏️ Edit</button>
          <button type="button" onclick="window.deleteCard(this)" class="bg-blood text-parchment px-2 py-0.5 text-[10px] rounded border border-gold font-bold">✕ Delete</button>
        </div>
      `;
      card.insertBefore(toolbar, card.firstChild);
    }
  });
}

function handleDragStart(e) {
  if (!document.body || !document.body.classList.contains("layout-edit-mode")) {
    e.preventDefault();
    return;
  }
  draggedElement = this;
  e.dataTransfer.effectAllowed = "move";
  this.classList.add("opacity-40");
}

function handleDragOver(e) {
  if (!document.body || !document.body.classList.contains("layout-edit-mode") || !draggedElement || draggedElement === this) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";

  const rect = this.getBoundingClientRect();
  const relX = e.clientX - rect.left;
  const relY = e.clientY - rect.top;

  const widthFraction = relX / rect.width;
  const heightFraction = relY / rect.height;

  this.classList.remove("drop-target-top", "drop-target-bottom", "drop-target-left", "drop-target-right");

  if (widthFraction < 0.25) {
    this.classList.add("drop-target-left");
    this.dataset.dropPos = "left";
  } else if (widthFraction > 0.75) {
    this.classList.add("drop-target-right");
    this.dataset.dropPos = "right";
  } else if (heightFraction < 0.5) {
    this.classList.add("drop-target-top");
    this.dataset.dropPos = "top";
  } else {
    this.classList.add("drop-target-bottom");
    this.dataset.dropPos = "bottom";
  }
}

function handleDragLeave(e) {
  this.classList.remove("drop-target-top", "drop-target-bottom", "drop-target-left", "drop-target-right");
}

function handleDrop(e) {
  if (!document.body || !document.body.classList.contains("layout-edit-mode") || !draggedElement || draggedElement === this) return;
  e.stopPropagation();

  const dropPos = this.dataset.dropPos;
  this.classList.remove("drop-target-top", "drop-target-bottom", "drop-target-left", "drop-target-right");

  const parent = this.parentNode;

  if (dropPos === "top") {
    parent.insertBefore(draggedElement, this);
    resetGridWidth(draggedElement, false);
  } else if (dropPos === "bottom") {
    parent.insertBefore(draggedElement, this.nextSibling);
    resetGridWidth(draggedElement, false);
  } else if (dropPos === "left" || dropPos === "right") {
    let rowWrapper = this.parentElement.classList.contains("side-by-side-row") ? this.parentElement : null;

    if (!rowWrapper) {
      rowWrapper = document.createElement("div");
      rowWrapper.className = "side-by-side-row grid grid-cols-1 md:grid-cols-2 gap-4 col-span-12 mb-4 module-wrapper";
      parent.insertBefore(rowWrapper, this);
      rowWrapper.appendChild(this);
    }

    if (dropPos === "left") {
      rowWrapper.insertBefore(draggedElement, this);
    } else {
      rowWrapper.insertBefore(draggedElement, this.nextSibling);
    }

    resetGridWidth(this, true);
    resetGridWidth(draggedElement, true);
  }

  if (draggedElement) {
    draggedElement.classList.remove("opacity-40");
  }
}

function resetGridWidth(element, isHalf) {
  element.classList.remove("lg:col-span-12", "col-span-12", "lg:col-span-6");
  if (isHalf) {
    element.classList.add("col-span-1");
  } else {
    element.classList.add("col-span-12");
  }
}

window.editCard = function (btn) {
  const card = btn.closest(".module-wrapper");
  if (!card) return;

  const header = card.querySelector("h3, h2");
  const title = header ? header.innerText.replace(/\s*\?\s*$/, "").trim() : "Custom Section";
  const tooltip = card.dataset.tooltip || "";

  document.getElementById("section-title").value = title;
  document.getElementById("section-tooltip").value = tooltip;

  window.currentEditingCard = card;
  window.openAddSectionModal();
};

window.deleteCard = function (btn) {
  const card = btn.closest(".module-wrapper");
  if (card && confirm("Are you sure you want to remove this section?")) {
    card.remove();
  }
};

window.openAddSectionModal = function () {
  const modal = document.getElementById("section-modal");
  if (modal) modal.classList.remove("hidden");
};

window.closeSectionModal = function () {
  const modal = document.getElementById("section-modal");
  if (modal) modal.classList.add("hidden");
  window.currentEditingCard = null;
};

window.toggleCustomCodeInput = function () {
  const typeSelect = document.getElementById("section-type");
  const codeBox = document.getElementById("custom-code-container");
  if (typeSelect && codeBox) {
    codeBox.classList.toggle("hidden", typeSelect.value !== "custom");
  }
};

window.saveSection = function () {
  const title = document.getElementById("section-title")?.value;
  const tooltip = document.getElementById("section-tooltip")?.value || "";
  const type = document.getElementById("section-type")?.value || "standard";

  if (!title) return;

  let targetCard = window.currentEditingCard;

  if (!targetCard) {
    const newId = "homebrew-sec-" + Date.now();
    const targetContainer = document.getElementById("pc-sheet-layout") || document.getElementById("sheet-container");

    targetCard = document.createElement("div");
    targetCard.className = "sheet-card module-wrapper mb-6 col-span-12";
    targetCard.id = newId;
    targetContainer.appendChild(targetCard);
  }

  targetCard.dataset.tooltip = tooltip;

  let htmlCode = type === "custom" ? document.getElementById("custom-html")?.value : "<p class='p-2 text-xs italic text-ink'>Default section block.</p>";
  let cssCode = type === "custom" ? document.getElementById("custom-css")?.value : "";
  let jsCode = type === "custom" ? document.getElementById("custom-js")?.value : "";

  targetCard.innerHTML = `
    <div class="card-edit-toolbar edit-mode-only flex items-center justify-between gap-2 mb-2 bg-black/30 p-1.5 rounded border border-gold/40 cursor-grab active:cursor-grabbing">
      <span class="text-[10px] font-heading text-gold font-bold uppercase tracking-wider">:: Drag (Top/Bottom/Left/Right)</span>
      <div class="flex gap-1">
        <button type="button" onclick="window.editCard(this)" class="fantasy-btn-alt px-2 py-0.5 text-[10px] rounded">✏️ Edit</button>
        <button type="button" onclick="window.deleteCard(this)" class="bg-blood text-parchment px-2 py-0.5 text-[10px] rounded border border-gold font-bold">✕ Delete</button>
      </div>
    </div>
    <div class="flex justify-between items-center border-b border-gold/30 pb-2 mb-4">
      <h3 class="font-heading font-bold text-blood uppercase text-sm">${escapeHtml(title)} <span class="dyn-tooltip-icon" role="button" tabindex="0" aria-label="Help" data-tip="${escapeHtml(tooltip)}">?</span></h3>
    </div>
    <div class="section-body text-xs font-serif text-ink">${htmlCode}</div>
  `;

  if (cssCode) {
    const styleEl = document.createElement("style");
    styleEl.textContent = `#${targetCard.id} { ${cssCode} }`;
    targetCard.appendChild(styleEl);
  }

  if (jsCode) {
    try {
      const runScript = new Function("sectionEl", jsCode);
      runScript(targetCard);
    } catch (err) {
      console.error(`Error in custom script:`, err);
    }
  }

  attachControlOverlay();
  window.closeSectionModal();
};

function escapeHtml(str) {
  return (str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const observer = new MutationObserver(() => {
  attachControlOverlay();
});

document.addEventListener("DOMContentLoaded", () => {
  attachControlOverlay();
  const target = document.getElementById("sheet-container");
  if (target) {
    observer.observe(target, { childList: true, subtree: true });
  }
});

// Tap / keyboard support for (?) help bubbles (hover is handled in CSS)
document.addEventListener("click", (e) => {
  const icon = e.target.closest && e.target.closest(".dyn-tooltip-icon");
  document.querySelectorAll(".dyn-tooltip-icon.open").forEach((i) => { if (i !== icon) i.classList.remove("open"); });
});
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("dyn-tooltip-icon")) {
    e.preventDefault();
    e.target.classList.toggle("open");
  }
});


// ---- (?) help icons: always visible, with sensible default explanations ----
const DEFAULT_HELP = [
  [/abilit(y|ies) & script|abilities and script/i, "Your vocation's features, tricks and scripts (spells). Use “Add from Codex” to copy scripts your campaign has published into this sheet, or add your own by hand."],
  [/abilit|attribute/i, "Your core scores. Each score sets a modifier that is added to rolls, saves and skills that use it."],
  [/save/i, "Saving throws: rolled to resist or avoid an effect. Tick a box if you are proficient."],
  [/skill/i, "Skills add your ability modifier, plus your proficiency bonus if the box is ticked."],
  [/death|coma/i, "Tracks successes and failures while you are at 0 HP. Three of either decides the outcome."],
  [/stress|trauma/i, "Mental strain from hardship. Too much stress can leave lasting trauma."],
  [/tracker|resource/i, "Class resources and counters unique to your vocation."],
  [/roll history/i, "A log of your recent dice rolls."],
  [/inventory|pocket|backpack/i, "Items you carry. Use consumes one, Drop removes it, Sell converts it to currency."],
  [/currency|coin|money/i, "Your money. Higher denominations are worth more of the lower ones."],
];
window.ensureHelpIcon = function (card) {
  const header = card.querySelector("h3, h2, .lvl-header, .beyond-header");
  if (!header || header.querySelector(".dyn-tooltip-icon") || card.classList.contains("hidden")) return;
  const label = (header.innerText || "").trim();
  if (!label || /whisper|confirm|unavailable/i.test(label)) return;
  const hit = DEFAULT_HELP.find(([re]) => re.test(label));
  let tip = card.dataset.tooltip || (hit ? hit[1] : "");
  if (!tip) return;
  const icon = document.createElement("span");
  icon.className = "dyn-tooltip-icon";
  icon.setAttribute("role", "button");
  icon.setAttribute("tabindex", "0");
  icon.setAttribute("aria-label", "Help");
  icon.setAttribute("data-tip", tip);
  icon.textContent = "?";
  icon.addEventListener("click", (e) => {
    e.stopPropagation();
    if (document.body.classList.contains("layout-edit-mode")) {
      const cur = card.dataset.tooltip || icon.getAttribute("data-tip") || "";
      const next = prompt("Edit the help text shown in this (?) bubble", cur);
      if (next !== null) { card.dataset.tooltip = next; icon.setAttribute("data-tip", next); }
    } else {
      icon.classList.toggle("open");
    }
  });
  header.appendChild(icon);
};
window.refreshHelpIcons = function () {
  document.querySelectorAll(".sheet-card").forEach(window.ensureHelpIcon);
};
document.addEventListener("DOMContentLoaded", () => {
  window.refreshHelpIcons();
  const root = document.getElementById("sheet-container") || document.body;
  let t;
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(window.refreshHelpIcons, 250); })
    .observe(root, { childList: true, subtree: true });
});
