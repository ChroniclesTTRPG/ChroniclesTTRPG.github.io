/**
 * Milestone & Level Progression System
 * Handles both Group/Party milestones (Dashboard) and Individual milestones (Character Sheet)
 */

// ----------------------------------------------------
// 1. GROUP / PARTY MILESTONE MANAGEMENT (DASHBOARD)
// ----------------------------------------------------

/**
 * Grants a pending level/milestone to EVERY active character assigned to a party or group.
 * @param {string} partyId - Optional target party ID. Grants to all party members if provided, or active party.
 */
window.grantPartyMilestone = function (partyId = null) {
  let targetPartyName = "Active Party";

  if (partyId) {
    targetPartyName = `Party ID: ${partyId}`;
  }

  const confirmGrant = confirm(
    `Are you sure you want to grant a Party Milestone to all characters in ${targetPartyName}?\n\n` +
    `Every assigned character will receive +1 pending level up!`
  );

  if (!confirmGrant) return;

  try {
    // Retrieve character database from localStorage
    let characters = JSON.parse(localStorage.getItem("chronicles_characters") || "[]");
    let affectedCount = 0;

    characters.forEach((char) => {
      // Check if character belongs to party (or grant to all active party PCs if no ID filter)
      const matchesParty = !partyId || char.partyId === partyId;
      const isEligiblePC = char.type === "PC" && char.status !== "dead";

      if (matchesParty && isEligiblePC) {
        char.pendingLevelUps = (char.pendingLevelUps || 0) + 1;
        affectedCount++;
      }
    });

    // Save updated roster
    localStorage.setItem("chronicles_characters", JSON.stringify(characters));

    // Notify DM/Admin
    if (window.showToast) {
      window.showToast(`Party Milestone Granted! ${affectedCount} character(s) leveled up.`);
    } else {
      alert(`Party Milestone Granted to ${affectedCount} character(s)!`);
    }

    // Refresh dashboard UI if function exists
    if (typeof window.renderPartyView === "function") {
      window.renderPartyView();
    }
  } catch (err) {
    console.error("Error granting group milestone:", err);
  }
};


// ----------------------------------------------------
// 2. INDIVIDUAL MILESTONE MANAGEMENT (DM OVERSIGHT PANEL)
// ----------------------------------------------------

/**
 * Grants a level/milestone INDIVIDUALLY to the currently open character sheet.
 */
window.grantSingleMilestone = function () {
  // Obtain active character reference
  let activeChar = window.currentCharacter || null;

  if (!activeChar) {
    alert("No active character sheet detected.");
    return;
  }

  const confirmSingle = confirm(
    `Grant an individual milestone to ${activeChar.name || "this character"}?\n\n` +
    `Current Level: ${activeChar.level || 1}\n` +
    `New Level: ${(parseInt(activeChar.level) || 1) + 1}`
  );

  if (!confirmSingle) return;

  // Increment individual character level directly
  activeChar.level = (parseInt(activeChar.level) || 1) + 1;
  activeChar.pendingLevelUps = Math.max(0, (activeChar.pendingLevelUps || 0) - 1);

  // Trigger level dependencies update (HP, proficiency bonus, ability slots)
  if (typeof window.updateLevelDependencies === "function") {
    window.updateLevelDependencies(activeChar.level);
  }

  // Save character state
  if (typeof window.saveCurrentCharacter === "function") {
    window.saveCurrentCharacter(true);
  }

  // Notify user
  if (window.showToast) {
    window.showToast(`${activeChar.name || "Character"} leveled up to Level ${activeChar.level}!`);
  } else {
    alert(`${activeChar.name || "Character"} is now Level ${activeChar.level}!`);
  }

  // Update UI level badge/fields
  const levelInput = document.querySelector('input[data-key="level"]');
  if (levelInput) {
    levelInput.value = activeChar.level;
  }
};