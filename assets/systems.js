// Game-system profiles. A campaign's `system` key (chosen in the Nexus) picks one of these and the site adapts:
// wording (terms), accent colour, character-sheet stats/skills/extra fields, and a plain-language "System Guide".
// Pure data + helpers (no DOM, no Firebase) so it can be tested in Node.
const n = (k, l) => ({ k, l, t: 'n' }), x = (k, l) => ({ k, l, t: 'x' }), a = (k, l) => ({ k, l, t: 'a' });
const T = (...p) => p.map(([f, t]) => ({ f, t }));
// Standard 5e wording. The site's own words (left) show as the usual 5e terms (right); DMs can rename any of them per campaign.
// cs = case-sensitive, so ordinary prose like "belief" is left alone.
const FIVE_E = [['Gear & Artifacts', 'Equipment & Magic Items'], ['Script Codex', 'Spell Compendium'], ['Scriptcasting', 'Spellcasting'], ['Scriptweaver', 'Spellcaster'], ['Scripts', 'Spells'], ['Script', 'Spell'],
    ['Lineages', 'Races'], ['Lineage', 'Race'], ['Vocations', 'Classes'], ['Vocation', 'Class'], ['Archetypes', 'Subclasses'], ['Archetype', 'Subclass'],
    ['Artifacts', 'Magic Items'], ['Artifact', 'Magic Item'], ['Bestiary', 'Monsters']].map(([f, t]) => ({ f, t })).concat({ f: 'Belief', t: 'Religion', cs: true });
const DND = [['str', 'STR', 'Strength'], ['dex', 'DEX', 'Dexterity'], ['con', 'CON', 'Constitution'], ['int', 'INT', 'Intelligence'], ['wis', 'WIS', 'Wisdom'], ['cha', 'CHA', 'Charisma']];
const SF_SK = ['Acrobatics:DEX', 'Athletics:STR', 'Bluff:CHA', 'Computers:INT', 'Culture:INT', 'Diplomacy:CHA', 'Disguise:CHA', 'Engineering:INT', 'Intimidate:CHA', 'Life Science:INT', 'Medicine:INT', 'Mysticism:WIS', 'Perception:WIS', 'Physical Science:INT', 'Piloting:DEX', 'Profession:CHA', 'Sense Motive:WIS', 'Sleight of Hand:DEX', 'Stealth:DEX', 'Survival:WIS'];

export const SYSTEMS = {
    dnd2014: {
        name: 'D&D 2014 (5e)', accent: '#7a1b1b', mod: 'dnd', skillMode: 'check', saves: true, abil: DND, skills: null, terms: FIVE_E, card: [], cardTitle: '',
        guide: {
            about: 'The classic heroic fantasy game: delve into dungeons, fight monsters, find treasure and level up from 1 to 20.',
            core: 'Roll a d20, add your ability modifier (and proficiency bonus if trained) and meet or beat the DM\'s Difficulty Class. Advantage = roll two d20 and keep the higher; disadvantage = keep the lower.',
            make: ['Pick a Race, a Class and a Background.', 'Set six ability scores (STR, DEX, CON, INT, WIS, CHA).', 'Note proficiencies, hit points, armor class, equipment.'],
            sheet: ['Six ability scores and modifiers', 'Saving throws and 18 skills', 'AC, initiative, speed, hit points and hit dice', 'Attacks, spells, equipment, features and traits'],
            bring: ['A set of dice (d4, d6, d8, d10, d12, d20)', 'A character sheet (this site has one) and the rules or SRD'],
        },
    },
    dnd2024: {
        name: 'D&D 2024 (5e Revised)', accent: '#7a1b1b', mod: 'dnd', skillMode: 'check', saves: true, abil: DND, skills: null, cardTitle: '', card: [],
        terms: T(['Lineages', 'Species'], ['Lineage', 'Species'], ['Races', 'Species'], ['Race', 'Species'], ['Heroic Inspiration', 'Heroic Inspiration']).concat(FIVE_E),
        guide: {
            about: 'The 2024 revision of 5e: the same d20 heroic fantasy with tidier rules and stronger character options.',
            core: 'Same d20 + modifier vs DC. New in the revision: your Background gives your ability score increases and an Origin Feat, classes get Weapon Mastery, and Inspiration is now Heroic Inspiration (reroll a die).',
            make: ['Choose a Class, then a Species and a Background (the Background sets +2/+1 ability bonuses and a feat).', 'Assign six ability scores.', 'Pick skills, equipment and Weapon Mastery if your class has it.'],
            sheet: ['Ability scores, saves and skills', 'Species traits and Origin Feat', 'HP, AC, initiative, Heroic Inspiration', 'Weapon Mastery choices, spells, equipment'],
            bring: ['Standard polyhedral dice', 'The 2024 Player\'s Handbook or the free SRD 5.2'],
        },
    },
    pf2e: {
        name: 'Pathfinder 2e', accent: '#5a3d8a', mod: 'dnd', skillMode: 'check', saves: true, abil: DND, cardTitle: 'Pathfinder 2e',
        skills: ['Acrobatics:DEX', 'Arcana:INT', 'Athletics:STR', 'Crafting:INT', 'Deception:CHA', 'Diplomacy:CHA', 'Intimidation:CHA', 'Medicine:WIS', 'Nature:WIS', 'Occultism:INT', 'Performance:CHA', 'Religion:WIS', 'Society:INT', 'Stealth:DEX', 'Survival:WIS', 'Thievery:DEX', 'Perception:WIS'],
        card: [n('heroPoints', 'Hero Points'), n('focusPoints', 'Focus Points'), n('classDC', 'Class DC'), n('perception', 'Perception'), a('lores', 'Lore skills'), a('feats', 'Feats (ancestry, class, skill, general)')],
        terms: T(['Lineages', 'Ancestries'], ['Lineage', 'Ancestry'], ['Races', 'Ancestries'], ['Race', 'Ancestry'], ['Vocations', 'Classes'], ['Vocation', 'Class'], ['Inspiration', 'Hero Points'], ['Insp', 'Hero'], ['Proficiency', 'Proficiency']),
        guide: {
            about: 'Tactical fantasy with deep character building: every level brings choices, and every turn is a puzzle of three actions.',
            core: 'Roll d20 + modifier (ability + proficiency rank bonus + your level if trained) vs DC. Four degrees of success: beat the DC by 10 = critical success; miss by 10 = critical failure; a natural 20 / 1 moves the result one step. Each turn you get 3 actions and 1 reaction.',
            make: ['Pick Ancestry, Heritage, Background and Class.', 'Apply ability boosts from each step (no rolling).', 'Set proficiency ranks: Untrained, Trained, Expert, Master, Legendary.', 'Choose feats; HP = ancestry HP + class HP per level.'],
            sheet: ['Ability modifiers, Perception, saves (Fortitude, Reflex, Will)', 'Proficiency ranks for skills, weapons, armor, spells', 'AC, HP, Hero Points, Focus Points, Class DC', 'Feats by type, spells, Lores, bulk-based inventory'],
            bring: ['Standard polyhedral dice', 'Core Rulebook or the free Archives of Nethys'],
        },
    },
    '13thage': {
        name: '13th Age', accent: '#b8561f', mod: 'dnd', skillMode: 'check', saves: false, abil: DND, skills: [], cardTitle: '13th Age',
        card: [x('unique', 'One Unique Thing'), a('icons', 'Icon relationships (positive / conflicted / negative)'), a('backgrounds', 'Backgrounds (+ bonus)'), n('recoveries', 'Recoveries'), x('recoveryDie', 'Recovery die'), a('talents', 'Talents, feats and powers')],
        terms: T(['Skills', 'Backgrounds'], ['Belief', 'One Unique Thing'], ['Hit Dice', 'Recoveries'], ['HD', 'Rec']),
        guide: {
            about: 'Fast, story-forward fantasy: heroes are tied to the great Icons of the world, and combat runs on a rising Escalation Die.',
            core: 'Roll d20 + ability modifier + your level vs DC (15 normal, 20 hard…). Skills are replaced by free-form Backgrounds (+1 to +5). The Escalation Die starts at 0 after round 1, rises by 1 each round and adds to PC attacks. Spend Recoveries to heal instead of resting for HP.',
            make: ['Pick Race and Class; assign six ability scores.', 'Invent a One Unique Thing no one else has.', 'Give points to Backgrounds and Icon relationships (positive, conflicted, negative).', 'Characters run levels 1–10.'],
            sheet: ['Ability scores, AC / PD / MD defenses, HP, Recoveries', 'One Unique Thing and Icon relationship dice', 'Backgrounds with bonuses; talents, feats, powers', 'Class resources (spells, maneuvers, etc.)'],
            bring: ['d20 and d6 dice, plus your class dice', 'The 13th Age core book or SRD'],
        },
    },
    daggerheart: {
        name: 'Daggerheart', accent: '#6b3fa0', roll: 'duality', mod: 'raw', skillMode: 'rank', saves: false, cardTitle: 'Daggerheart',
        abil: [['str', 'AGI', 'Agility'], ['dex', 'STR', 'Strength'], ['con', 'FIN', 'Finesse'], ['int', 'INS', 'Instinct'], ['wis', 'PRE', 'Presence'], ['cha', 'KNO', 'Knowledge']], skills: [],
        card: [n('hope', 'Hope'), n('evasion', 'Evasion'), n('armorScore', 'Armor Score'), x('thresholds', 'Damage thresholds (Major / Severe)'), n('hpSlots', 'HP slots'), n('stressSlots', 'Stress slots'), x('ancestry', 'Ancestry'), x('community', 'Community'), x('domains', 'Domains'), a('experiences', 'Experiences'), a('domainCards', 'Domain cards (loadout / vault)')],
        terms: T(['Lineages', 'Ancestries'], ['Lineage', 'Ancestry'], ['Races', 'Ancestries'], ['Race', 'Ancestry'], ['Vocations', 'Classes'], ['Vocation', 'Class'], ['Backgrounds', 'Communities'], ['Background', 'Community'], ['Archetype', 'Subclass'], ['Inspiration', 'Hope'], ['Insp', 'Hope'], ['Armor Class', 'Evasion'], ['AC', 'EVA'], ['Skills', 'Experiences'], ['Proficiency', 'Proficiency']),
        guide: {
            about: 'Heroic fantasy from Darrington Press built on cinematic play: your rolls always carry Hope for you or Fear for the GM.',
            core: 'Roll two d12 of different colors, the Hope die and the Fear die, add a trait modifier and any Experience, and meet or beat the GM\'s Difficulty. If Hope is higher you gain a Hope; if Fear is higher the GM gains a Fear; doubles are a critical success. Damage thresholds (not AC) decide how many HP you lose.',
            make: ['Pick a Class (Bard, Druid, Guardian, Ranger, Rogue, Seraph, Sorcerer, Warrior, Wizard) and a Subclass.', 'Pick an Ancestry and a Community (your Heritage).', 'Assign trait modifiers +2, +1, +1, 0, 0, −1 across Agility, Strength, Finesse, Instinct, Presence, Knowledge.', 'Choose starting domain cards, two Experiences, weapons and armor. Start at level 1.'],
            sheet: ['Six traits', 'Evasion, HP, Stress, Hope, Armor Score and damage thresholds', 'Ancestry, Community, Class, Subclass, Domains', 'Experiences, domain card loadout (up to 5) and vault, gold and inventory'],
            bring: ['Two d12 in different colors (and d4–d20 for damage)', 'Tokens for Hope and Fear; domain cards (physical or digital)'],
        },
    },
    candela: {
        name: 'Candela Obscura', accent: '#8a2f3c', roll: 'pool6', mod: 'raw', skillMode: 'rank', saves: false, cardTitle: 'Candela Obscura', skills: [],
        abil: [['str', 'NRV', 'Nerve drive'], ['dex', 'CUN', 'Cunning drive'], ['con', 'INT', 'Intuition drive']],
        card: [n('move', 'Move'), n('strike', 'Strike'), n('control', 'Control'), n('read', 'Read'), n('sway', 'Sway'), n('hide', 'Hide'), n('survey', 'Survey'), n('focus', 'Focus'), n('sense', 'Sense'), x('specialty', 'Specialty'), n('resistances', 'Resistances'), n('marksBody', 'Body marks (0–3)'), n('marksBrain', 'Brain marks (0–3)'), n('marksBleed', 'Bleed marks (0–3)'), a('scars', 'Scars'), a('abilities', 'Abilities'), a('gear', 'Gear (up to 3)'), x('catalyst', 'Catalyst'), x('question', 'Question'), a('connections', 'Connections')],
        terms: T(['Vocations', 'Roles'], ['Vocation', 'Role'], ['Class', 'Role'], ['Archetype', 'Specialty'], ['Belief', 'Question'], ['Skills', 'Actions']),
        guide: {
            about: 'Gothic investigative horror from Darrington Press: a Circle of Candela Obscura agents investigates strange "Newfaire" phenomena, and every mission leaves marks.',
            core: 'Roll a pool of d6 equal to the action rating (plus spent drive dice, max 6) and take the highest: 6 = success, 4–5 = success with a cost, 1–3 = failure with consequences; multiple 6s are a critical. At rating 0, roll two and take the lower. The GM sets the stakes (low, normal, high).',
            make: ['Pick a Role (Face, Muscle, Scholar, Slink, Weird) and a Specialty.', 'Rate nine actions from 0 to 3 under the drives Nerve, Cunning and Intuition.', 'Choose abilities, gear (up to 3), your Catalyst (why you joined) and your Question (what you seek).', 'Link to the other Circle members with Connections.'],
            sheet: ['Role, specialty, abilities', 'Nine action ratings and the three drives (max / current), resistances', 'Marks (Body, Brain, Bleed; 3 slots each) and Scars', 'Gear, Catalyst, Question, Connections; the Circle sheet tracks Illumination and shared Stitches'],
            bring: ['A handful of d6 (6+ per player)', 'The Candela Obscura core book (Illuminated Worlds system)'],
        },
    },
    blades: {
        name: 'Blades in the Dark', accent: '#3e5560', roll: 'pool6', mod: 'raw', skillMode: 'rank', saves: false, cardTitle: 'Blades in the Dark', skills: [],
        abil: [['str', 'INS', 'Insight'], ['dex', 'PRW', 'Prowess'], ['con', 'RES', 'Resolve']],
        card: [n('hunt', 'Hunt'), n('study', 'Study'), n('survey', 'Survey'), n('tinker', 'Tinker'), n('finesse', 'Finesse'), n('prowl', 'Prowl'), n('skirmish', 'Skirmish'), n('wreck', 'Wreck'), n('attune', 'Attune'), n('command', 'Command'), n('consort', 'Consort'), n('sway', 'Sway'), x('heritage', 'Heritage'), x('vice', 'Vice'), x('harm1', 'Harm (level 1)'), x('harm2', 'Harm (level 2)'), x('harm3', 'Harm (level 3, needs help)'), n('coin', 'Coin'), n('stash', 'Stash'), x('crew', 'Crew (tier, rep, heat, wanted)'), a('specialAbilities', 'Special abilities'), a('friends', 'Friends & rivals')],
        terms: T(['Vocations', 'Playbooks'], ['Vocation', 'Playbook'], ['Class', 'Playbook'], ['Lineages', 'Heritages'], ['Lineage', 'Heritage'], ['Race', 'Heritage'], ['Belief', 'Vice'], ['Skills', 'Actions'], ['Currency', 'Coin']),
        guide: {
            about: 'A crew of scoundrels pulls scores in the haunted industrial city of Duskwall. Plans are loose, trouble is certain, flashbacks fix it.',
            core: 'Roll d6s equal to the action rating (0 = roll two, take the lower) and take the highest: 6 = full success, 4–5 = success with a complication, 1–3 = things go badly. The GM sets Position (Controlled, Risky, Desperate) and Effect (Limited, Standard, Great). Spend Stress to push yourself or resist consequences; use a Flashback to show prior prep.',
            make: ['Pick a Playbook (Cutter, Hound, Leech, Lurk, Slide, Spider, Whisper).', 'Choose Heritage, Background and Vice.', 'Rate twelve actions (0–4) across the attributes Insight, Prowess and Resolve; attribute rating = actions with at least 1 dot.', 'Choose a special ability, friends and rivals.'],
            sheet: ['12 action ratings under 3 attributes', 'Stress (9 boxes), Trauma, Harm (3 levels), Armor, Load', 'Coin and Stash, Vice, special abilities', 'The crew sheet tracks Tier, Rep, Heat, Wanted Level, claims and upgrades'],
            bring: ['At least 6 d6 per player', 'The Blades in the Dark rulebook or the free SRD'],
        },
    },
    dragonage: {
        name: 'Dragon Age RPG', accent: '#8b1d1d', roll: '3d6', mod: 'raw', skillMode: 'rank', saves: false, cardTitle: 'Dragon Age (AGE System)', skills: [],
        abil: [['str', 'STR', 'Strength'], ['dex', 'DEX', 'Dexterity'], ['con', 'CON', 'Constitution'], ['int', 'CUN', 'Cunning'], ['wis', 'WIL', 'Willpower'], ['cha', 'COM', 'Communication']],
        card: [n('magic', 'Magic'), n('perception', 'Perception'), n('defense', 'Defense'), n('armorRating', 'Armor Rating'), n('toughness', 'Toughness'), n('manaPoints', 'Mana / Power points'), a('focuses', 'Focuses (+2)'), x('specialization', 'Specializations'), a('talents', 'Talents'), a('stunts', 'Favourite stunts')],
        terms: T(['Vocations', 'Classes'], ['Vocation', 'Class'], ['Archetype', 'Specialization'], ['Hit Points', 'Health'], ['Armor Class', 'Defense'], ['AC', 'DEF'], ['Skills', 'Focuses'], ['Proficiency', 'Focus Bonus']),
        guide: {
            about: 'Dark-fantasy adventure in the world of Thedas, built on Green Ronin\'s AGE system: quick rolls and flashy Stunt Points.',
            core: 'Roll 3d6 (one is the differently colored Dragon Die), add the ability (+2 if you have a Focus) and meet or beat the target number. If any two dice match you earn Stunt Points equal to the Dragon Die to spend on stunts (extra effects).',
            make: ['Roll or assign abilities: Communication, Constitution, Cunning, Dexterity, Magic, Perception, Strength, Willpower.', 'Choose Race (human, elf, dwarf…), Background, and a Class: Mage, Rogue or Warrior.', 'Pick Focuses, talents and a Specialization at higher level; characters grow through levels.'],
            sheet: ['Eight abilities with Focuses', 'Health, Defense, Speed, Armor Rating, Toughness', 'Class powers, talents, specializations and stunts', 'Mana for mages and equipment'],
            bring: ['Three six-sided dice, one of a different color', 'The Dragon Age core set or Fantasy AGE rules'],
        },
    },
    swerpg: {
        name: 'Star Wars (Edge / Age of Rebellion)', accent: '#1f6fb2', roll: 'genesys', mod: 'raw', skillMode: 'rank', saves: false, cardTitle: 'Star Wars', cardNote: 'Dice pool = characteristic dice, upgraded by skill ranks.',
        abil: [['str', 'BR', 'Brawn'], ['dex', 'AG', 'Agility'], ['con', 'WILL', 'Willpower'], ['int', 'INT', 'Intellect'], ['wis', 'CUN', 'Cunning'], ['cha', 'PR', 'Presence']],
        skills: ['Athletics:BR', 'Brawl:BR', 'Melee:BR', 'Resilience:BR', 'Coordination:AG', 'Gunnery:AG', 'Piloting (Planetary):AG', 'Piloting (Space):AG', 'Ranged (Light):AG', 'Ranged (Heavy):AG', 'Stealth:AG', 'Discipline:WILL', 'Coercion:WILL', 'Vigilance:WILL', 'Astrogation:INT', 'Computers:INT', 'Mechanics:INT', 'Medicine:INT', 'Education:INT', 'Xenology:INT', 'Deception:CUN', 'Perception:CUN', 'Skulduggery:CUN', 'Streetwise:CUN', 'Survival:CUN', 'Charm:PR', 'Cool:PR', 'Leadership:PR', 'Negotiation:PR'],
        card: [n('soak', 'Soak'), n('defMelee', 'Defense (melee)'), n('defRanged', 'Defense (ranged)'), n('woundThreshold', 'Wound threshold'), n('strainThreshold', 'Strain threshold'), x('species', 'Species'), x('careerSpec', 'Specializations'), x('motivation', 'Motivation'), x('obligation', 'Obligation / Duty / Morality'), n('forceRating', 'Force rating'), n('xp', 'Experience'), a('talents', 'Talents'), a('criticals', 'Critical injuries')],
        terms: T(['Lineages', 'Species'], ['Lineage', 'Species'], ['Races', 'Species'], ['Race', 'Species'], ['Vocations', 'Careers'], ['Vocation', 'Career'], ['Class', 'Career'], ['Archetype', 'Specialization'], ['Hit Points', 'Wounds'], ['Armor Class', 'Defense'], ['AC', 'DEF'], ['Stress', 'Strain'], ['Inspiration', 'Destiny Points'], ['Insp', 'Destiny'], ['Belief', 'Obligation'], ['Currency', 'Credits']),
        guide: {
            about: 'Cinematic Star Wars from Fantasy Flight Games: smugglers, rebels or Force-sensitives living in the shadow of the Empire.',
            core: 'Build a dice pool from special narrative dice: green Ability and yellow Proficiency (your characteristic and skill) vs purple Difficulty and red Challenge, plus blue Boost and black Setback. Successes cancel Failures; Advantage and Threat add side-effects; Triumph and Despair are the big swings. White Force dice are for Force users.',
            make: ['Choose Species, Career and Specializations (talent trees).', 'Characteristics: Brawn, Agility, Intellect, Cunning, Willpower, Presence (rated 1–6).', 'Spend starting XP on skill ranks and talents; pick your Motivation and Obligation (Edge) / Duty (Age) / Morality (Force & Destiny).'],
            sheet: ['Six characteristics and skills (rank 0–5)', 'Wound and Strain thresholds, Soak, Defense', 'Obligation / Duty / Morality, talents, Force rating, XP', 'Weapons, gear and credits'],
            bring: ['The Star Wars narrative dice set or an official dice app', 'The core book for your line (Edge of the Empire, Age of Rebellion or Force and Destiny)'],
        },
    },
    starfinder: {
        name: 'Starfinder (1e / 2e)', accent: '#2a8f8f', mod: 'dnd', skillMode: 'check', saves: true, abil: DND, skills: SF_SK, cardTitle: 'Starfinder',
        card: [n('stamina', 'Stamina Points'), n('resolve', 'Resolve Points'), n('eac', 'EAC (energy armor class)'), n('kac', 'KAC (kinetic armor class)'), x('theme', 'Theme'), x('starshipRole', 'Starship role'), n('credits', 'Credits'), a('feats', 'Feats & class features')],
        terms: T(['Lineages', 'Species'], ['Lineage', 'Species'], ['Races', 'Species'], ['Race', 'Species'], ['Vocations', 'Classes'], ['Vocation', 'Class'], ['Backgrounds', 'Themes'], ['Background', 'Theme'], ['Inspiration', 'Resolve'], ['Insp', 'RP'], ['Currency', 'Credits']),
        guide: {
            about: 'Science-fantasy space adventure: starships, laser guns, magic and tech in the Pact Worlds. Starfinder 2e shares Pathfinder 2e\'s rules engine.',
            core: 'Roll d20 + modifier vs a DC. Damage first drains Stamina Points (which regenerate with a short rest), then Hit Points. Armor is split into EAC (against energy) and KAC (against kinetic). Resolve Points are spent to stay in the fight. Starship combat gives each crew member a role.',
            make: ['Choose Species, Theme and Class (1e: Envoy, Mechanic, Mystic, Operative, Solarian, Soldier, Technomancer).', 'Assign ability scores, pick skills and feats.', 'Buy gear with credits.'],
            sheet: ['Abilities, skills, saves', 'Stamina, HP, Resolve, EAC / KAC', 'Weapons, armor, augmentations, spells', 'Starship role and credits'],
            bring: ['Standard polyhedral dice', 'The Starfinder Core Rulebook (1e or 2e) or free SRD'],
        },
    },
    masseffect: {
        name: 'Mass Effect (N7 / 5e)', accent: '#1f78c8', mod: 'dnd', skillMode: 'check', saves: true, abil: DND, cardTitle: 'Mass Effect',
        skills: ['Acrobatics:DEX', 'Athletics:STR', 'Deception:CHA', 'Engineering:INT', 'Hacking:INT', 'Insight:WIS', 'Intimidation:CHA', 'Investigation:INT', 'Medicine:WIS', 'Perception:WIS', 'Persuasion:CHA', 'Piloting:DEX', 'Science:INT', 'Stealth:DEX', 'Survival:WIS'],
        card: [n('shields', 'Shields'), n('barrier', 'Barrier'), x('powers', 'Biotic / tech powers'), n('paragon', 'Paragon'), n('renegade', 'Renegade'), x('origin', 'Origin'), x('reputation', 'Reputation'), a('squad', 'Squad & ship notes'), n('credits', 'Credits'), a('loadout', 'Weapons & mods')],
        terms: T(['Lineages', 'Species'], ['Lineage', 'Species'], ['Races', 'Species'], ['Race', 'Species'], ['Vocations', 'Classes'], ['Vocation', 'Class'], ['Backgrounds', 'Origins'], ['Background', 'Origin'], ['Hit Points', 'Health'], ['Temporary Hit Points', 'Shields'], ['Belief', 'Morality'], ['Currency', 'Credits'], ['Script Codex', 'Powers Codex'], ['Scriptcasting', 'Powers']),
        guide: {
            about: 'Squad-based space opera in the Mass Effect universe: Commander-level choices, biotics and tech, and the Paragon/Renegade divide. There is no single official RPG, so this follows the common 5e-based conversions.',
            core: 'Uses 5e\'s d20 + modifier vs DC. Powers replace most spells (biotics and tech); Shields and Barrier absorb damage before Health. Paragon and Renegade points track your choices and unlock persuasion options.',
            make: ['Choose a Species (human, asari, turian, salarian, krogan, quarian…), Origin and Reputation.', 'Pick a Class: Soldier, Engineer, Adept, Infiltrator, Sentinel or Vanguard.', 'Assign ability scores, then choose powers and loadout.'],
            sheet: ['Abilities, saves, skills', 'Health, Shields, Barrier, Armor', 'Powers, Paragon / Renegade, squad notes, credits'],
            bring: ['Standard polyhedral dice', 'Your chosen 5e Mass Effect conversion; ask your DM which one'],
        },
    },
    traveller: {
        name: 'Traveller', accent: '#2f6f8f', roll: '2d6', mod: 'dm6', skillMode: 'rank', saves: false, cardTitle: 'Traveller',
        abil: [['str', 'STR', 'Strength'], ['dex', 'DEX', 'Dexterity'], ['con', 'END', 'Endurance'], ['int', 'INT', 'Intellect'], ['wis', 'EDU', 'Education'], ['cha', 'SOC', 'Social Standing']],
        skills: ['Admin:EDU', 'Advocate:EDU', 'Animals:INT', 'Athletics:DEX', 'Carouse:SOC', 'Comms:EDU', 'Computer:EDU', 'Engineer:EDU', 'Gun Combat:DEX', 'Gunnery:DEX', 'Leadership:SOC', 'Mechanic:EDU', 'Medic:EDU', 'Melee:STR', 'Navigation:EDU', 'Persuade:SOC', 'Pilot:DEX', 'Recon:INT', 'Science:EDU', 'Stealth:DEX', 'Streetwise:SOC', 'Survival:END', 'Tactics:INT'],
        card: [x('homeworld', 'Homeworld'), x('careers', 'Careers and terms served'), x('rank', 'Rank'), n('age', 'Age'), n('credits', 'Credits'), x('shipShares', 'Ship shares / ship'), x('contacts', 'Allies, contacts, rivals'), a('benefits', 'Mustering-out benefits'), a('equipment', 'Equipment')],
        terms: T(['Lineages', 'Species'], ['Lineage', 'Species'], ['Races', 'Species'], ['Race', 'Species'], ['Vocations', 'Careers'], ['Vocation', 'Career'], ['Class', 'Career'], ['Archetype', 'Assignment'], ['Backgrounds', 'Homeworlds'], ['Background', 'Homeworld'], ['Armor Class', 'Armour'], ['Currency', 'Credits'], ['Proficiency', 'Skill Level']),
        guide: {
            about: 'Hard-ish science fiction: wandering the stars as ex-service members, merchants, scouts and rogues, with a ship and a mortgage.',
            core: 'Roll 2d6 + skill level + characteristic modifier and try to reach 8 or more. The amount you beat 8 by is the Effect. Boons and banes add a third d6 to keep the best or worst two. Unskilled attempts take −3.',
            make: ['Roll 2d6 for STR, DEX, END, INT, EDU and SOC (optional PSI); each gives a modifier.', 'Pick a Homeworld and Background skills.', 'Serve four-year terms in Careers: survive, maybe be commissioned and promoted, gain skills; you may muster out for benefits.', 'Aging can hurt characteristics.'],
            sheet: ['Six characteristics with modifiers', 'Skill levels (0–4+), career history and rank', 'Credits, ship shares, contacts and allies', 'Weapons, armour and gear'],
            bring: ['Two or more d6', 'Mongoose Traveller 2e core book (or the SRD)'],
        },
    },
    asoiaf: {
        name: 'A Song of Ice and Fire RPG', accent: '#4b5d73', roll: 'sum6', mod: 'raw', skillMode: 'rank', saves: false, cardTitle: 'A Song of Ice and Fire', abil: [],
        skills: ['Agility', 'Animal Handling', 'Athletics', 'Awareness', 'Cunning', 'Deception', 'Endurance', 'Fighting', 'Healing', 'Language', 'Knowledge', 'Marksmanship', 'Persuasion', 'Status', 'Stealth', 'Survival', 'Thievery', 'Warfare', 'Will'].map((s) => s + ':'),
        card: [x('house', 'House'), x('destiny', 'Destiny'), n('destinyPoints', 'Destiny Points'), n('combatDefense', 'Combat Defense'), n('intrigueDefense', 'Intrigue Defense'), n('composure', 'Composure'), x('ambition', 'Ambition'), a('convictions', 'Convictions'), a('benefits', 'Benefits & flaws'), a('specialties', 'Specialties'), a('relationships', 'Allies, enemies and House ties')],
        terms: T(['Lineages', 'Houses'], ['Lineage', 'House'], ['Races', 'Houses'], ['Race', 'House'], ['Vocations', 'Destinies'], ['Vocation', 'Destiny'], ['Hit Points', 'Health'], ['Armor Class', 'Combat Defense'], ['Inspiration', 'Destiny Points'], ['Insp', 'Destiny'], ['Belief', 'Convictions'], ['Stress', 'Composure']),
        guide: {
            about: 'Politics, war and betrayal in Westeros: intrigue is as deadly as swords, and your House matters as much as you do.',
            core: 'Tests pool d6s from the ability rank plus bonus dice from specialties, help or qualities; total them against the difficulty the Narrator sets. Intrigue and combat use matching defenses; Destiny Points are spent to cheat fate.',
            make: ['Pick a House and Status, then a Destiny.', 'Rank 19 abilities (Agility through Will), choose specialties, benefits and flaws.', 'Set Ambition and Convictions; derive Combat and Intrigue defense, Health and Composure.'],
            sheet: ['19 abilities with ranks and specialties', 'Defenses, Health, Composure, Destiny Points', 'House, Ambition, Convictions, relationships', 'Gear and wealth'],
            bring: ['Several d6', 'A Song of Ice and Fire Roleplaying core book; ask your Narrator for house rules'],
        },
    },
    wfrp: {
        name: 'Warhammer Fantasy Roleplay', accent: '#6e2a1a', roll: 'd100', mod: 'raw', skillMode: 'rank', saves: false, cardTitle: 'Warhammer Fantasy (4e)',
        abil: [['str', 'S', 'Strength'], ['dex', 'T', 'Toughness'], ['con', 'AG', 'Agility'], ['int', 'INT', 'Intelligence'], ['wis', 'WP', 'Willpower'], ['cha', 'FEL', 'Fellowship']],
        skills: ['Athletics:AG', 'Charm:FEL', 'Climb:S', 'Cool:WP', 'Dodge:AG', 'Endurance:T', 'Gossip:FEL', 'Haggle:FEL', 'Intimidate:S', 'Intuition:I', 'Leadership:FEL', 'Melee (Basic):WS', 'Perception:I', 'Ranged (Bow):BS', 'Stealth:AG', 'Lore (Reikland):INT', 'Heal:INT', 'Pick Lock:DEX', 'Ride:AG', 'Sleight of Hand:DEX'],
        card: [n('ws', 'Weapon Skill (WS)'), n('bs', 'Ballistic Skill (BS)'), n('i', 'Initiative (I)'), n('dex', 'Dexterity (Dex)'), n('fate', 'Fate'), n('fortune', 'Fortune'), n('resilience', 'Resilience'), n('resolve', 'Resolve'), n('advantage', 'Advantage'), n('corruption', 'Corruption'), x('status', 'Status (Brass / Silver / Gold)'), x('careerPath', 'Career path & tier'), a('talents', 'Talents'), a('trappings', 'Trappings')],
        terms: T(['Lineages', 'Species'], ['Lineage', 'Species'], ['Races', 'Species'], ['Race', 'Species'], ['Vocations', 'Careers'], ['Vocation', 'Career'], ['Class', 'Career'], ['Archetype', 'Career Path'], ['Hit Points', 'Wounds'], ['Armor Class', 'Armour Points'], ['Inspiration', 'Fortune'], ['Insp', 'Fortune'], ['Belief', 'Ambition'], ['Level', 'Career Level'], ['Currency', 'Coin']),
        guide: {
            about: 'Grim and perilous adventure in the Old World: low-magic, high-risk, with rat-catchers, soldiers and scholars scraping by in the Empire.',
            core: 'Roll d100 under your skill (characteristic + advances). The difference between the tens digits is the Success Level (SL). Doubles are critical successes or fumbles, depending on whether you pass. Fortune and Fate points reroll or save you; Corruption and Stress build up.',
            make: ['Choose a Species and roll characteristics, or assign points.', 'Pick a Career (grouped in classes like Warriors or Rogues) and a starting tier.', 'Gain talents, skills and trappings from your career.', 'Spend experience points to buy advances.'],
            sheet: ['Ten characteristics: WS, BS, S, T, I, Ag, Dex, Int, WP, Fel', 'Skills with advances, talents, Wounds, Movement', 'Fate, Fortune, Resilience, Resolve, Advantage, Corruption', 'Career path, Status and trappings'],
            bring: ['A pair of d10 for d100 (and d10s for damage)', 'The WFRP 4e Rulebook'],
        },
    },
    cyberpunk: {
        name: 'Cyberpunk RED', accent: '#d6246e', roll: 'd10x', mod: 'raw', skillMode: 'rank', saves: false, cardTitle: 'Cyberpunk RED',
        abil: [['str', 'INT', 'Intelligence'], ['dex', 'REF', 'Reflexes'], ['con', 'DEX', 'Dexterity'], ['int', 'TECH', 'Technique'], ['wis', 'COOL', 'Cool'], ['cha', 'WILL', 'Willpower']],
        skills: ['Concentration:WILL', 'Perception:INT', 'Tactics:INT', 'Education:INT', 'Handgun:REF', 'Shoulder Arms:REF', 'Drive Land Vehicle:REF', 'Athletics:DEX', 'Brawling:DEX', 'Evasion:DEX', 'Melee Weapon:DEX', 'Stealth:DEX', 'First Aid:TECH', 'Basic Tech:TECH', 'Electronics/Security Tech:TECH', 'Pick Lock:TECH', 'Acting:COOL', 'Persuasion:COOL', 'Streetwise:COOL', 'Interrogation:COOL', 'Resist Torture/Drugs:WILL', 'Conversation:EMP', 'Human Perception:EMP', 'Paramedic:TECH'],
        card: [n('luck', 'LUCK'), n('move', 'MOVE'), n('body', 'BODY'), n('emp', 'EMP'), n('humanity', 'Humanity'), n('luckPool', 'Luck pool (current)'), x('role', 'Role'), n('roleRank', 'Role rank'), x('woundState', 'Wound state'), n('armorHead', 'Armor SP (head)'), n('armorBody', 'Armor SP (body)'), a('cyberware', 'Cyberware (with Humanity cost)'), a('criticals', 'Critical injuries'), a('lifepath', 'Lifepath & friends/enemies'), n('eddies', 'Eurobucks')],
        terms: T(['Lineages', 'Cultural Origins'], ['Lineage', 'Cultural Origin'], ['Races', 'Origins'], ['Race', 'Origin'], ['Vocations', 'Roles'], ['Vocation', 'Role'], ['Class', 'Role'], ['Archetype', 'Role Rank'], ['Backgrounds', 'Lifepaths'], ['Background', 'Lifepath'], ['Armor Class', 'Armor SP'], ['AC', 'SP'], ['Inspiration', 'Luck'], ['Insp', 'Luck'], ['Stress', 'Humanity Loss'], ['Currency', 'Eurobucks'], ['Belief', 'Motivation']),
        guide: {
            about: 'Street-level sci-fi in 2045: edgerunners chase eddies and glory in Night City, trading humanity for cyberware.',
            core: 'Roll STAT + Skill + 1d10 and meet or beat the Difficulty Value (Everyday 13, Difficult 15, Professional 17, Heroic 21, Incredible 24). A natural 10 explodes (roll again and add); a natural 1 rolls again and subtracts. Spend LUCK points before a roll for +1 each.',
            make: ['Pick a Role (Rockerboy, Solo, Netrunner, Tech, Medtech, Media, Lawman, Exec, Fixer, Nomad) and its Role Ability.', 'Set ten STATs: INT, REF, DEX, TECH, COOL, WILL, LUCK, MOVE, BODY, EMP.', 'Spend skill points, then run a Lifepath for backstory, gear and cyberware.'],
            sheet: ['Ten STATs and ~40 skills', 'Hit Points, Seriously Wounded threshold, Death Save, Humanity and LUCK pool', 'Armor SP (reduced when hit), weapons with ROF and damage', 'Cyberware, critical injuries, role ability, money'],
            bring: ['d10s (a few), a d6 for damage', 'Cyberpunk RED core book or the Jumpstart Kit'],
        },
    },
    witcher: {
        name: 'The Witcher TTRPG', accent: '#8b2b2b', roll: 'd10x', mod: 'raw', skillMode: 'rank', saves: false, cardTitle: 'The Witcher',
        abil: [['str', 'INT', 'Intelligence'], ['dex', 'REF', 'Reflexes'], ['con', 'DEX', 'Dexterity'], ['int', 'BODY', 'Body'], ['wis', 'EMP', 'Empathy'], ['cha', 'WILL', 'Willpower']],
        skills: ['Awareness:INT', 'Business:INT', 'Deduction:INT', 'Education:INT', 'Monster Lore:INT', 'Streetwise:INT', 'Tactics:INT', 'Brawling:REF', 'Dodge/Escape:REF', 'Melee:REF', 'Riding:REF', 'Sailing:REF', 'Small Blades:REF', 'Staff/Spear:REF', 'Swordsmanship:REF', 'Archery:DEX', 'Athletics:DEX', 'Crossbow:DEX', 'Sleight of Hand:DEX', 'Stealth:DEX', 'Physique:BODY', 'Endurance:WILL', 'Charisma:EMP', 'Deceit:EMP', 'Gambling:EMP', 'Grooming and Style:EMP', 'Human Perception:EMP', 'Leadership:EMP', 'Persuasion:EMP', 'Performance:EMP', 'Seduction:EMP', 'Courage:WILL', 'Hex Weaving:WILL', 'Intimidation:WILL', 'Resist Magic:WILL', 'Resist Coercion:WILL', 'Ritual Crafting:WILL', 'Spell Casting:WILL'],
        card: [n('spd', 'SPD'), n('cra', 'CRA'), n('luck', 'LUCK'), n('stamina', 'Stamina (STA)'), n('vigor', 'Vigor'), n('resolve', 'Resolve'), n('recovery', 'Recovery'), n('encumbrance', 'Encumbrance'), x('profession', 'Profession'), x('school', 'School / path'), a('signs', 'Signs, spells & invocations'), a('alchemy', 'Alchemy, potions & formulae'), a('lifeEvents', 'Life events'), n('crowns', 'Crowns')],
        terms: T(['Lineages', 'Races'], ['Lineage', 'Race'], ['Vocations', 'Professions'], ['Vocation', 'Profession'], ['Class', 'Profession'], ['Archetype', 'Path'], ['Backgrounds', 'Lifepaths'], ['Background', 'Lifepath'], ['Inspiration', 'Luck'], ['Insp', 'Luck'], ['Currency', 'Crowns'], ['Scriptcasting', 'Magic'], ['Script Codex', 'Bestiary & Alchemy Codex']),
        guide: {
            about: 'Dark fantasy in the Continent of Geralt\'s world: monster hunting, grey morality and politics, from R. Talsorian Games.',
            core: 'Roll STAT + Skill + 1d10 against a DC. A 10 on the die rolls again and adds; a 1 rolls again and subtracts (and may fumble). Spend Luck for bonuses. Magic and signs cost Stamina or Vigor.',
            make: ['Choose a Race and a Profession (Bard, Craftsman, Criminal, Doctor, Mage, Man-at-Arms, Noble, Priest, Witcher…).', 'Set the nine STATs: INT, REF, DEX, BODY, SPD, EMP, CRA, WILL, LUCK.', 'Spend skill points and run the lifepath for backstory.', 'Calculate HP, Stamina, Recovery, Vigor and Resolve.'],
            sheet: ['Nine STATs and skills', 'HP, Stamina, Vigor, Resolve, Recovery', 'Profession abilities, signs and spells', 'Armor, weapons, alchemy, crowns'],
            bring: ['d10s and d6s', 'The Witcher Tabletop RPG core book'],
        },
    },
    other: {
        name: 'Other / Homebrew', accent: '#7a1b1b', mod: 'dnd', skillMode: 'check', saves: true, abil: DND, skills: null, terms: [], card: [], cardTitle: '',
        guide: { about: 'A custom ruleset. The site keeps its default fantasy layout; use the Terminology button to rename anything.', core: 'Your DM defines the rules.', make: ['Ask your DM how characters are built.'], sheet: ['Use the standard sheet and notes fields.'], bring: ['Whatever your DM asks for'] },
    },
};

export const getSystem = (key) => SYSTEMS[key] || SYSTEMS.dnd2014;

// Ability modifier for the sheet's six slots. dnd: (score-10)/2; raw: the number itself; dm6: Traveller DM table.
export const MODS = { dnd: (v) => Math.floor((v - 10) / 2), raw: (v) => v, dm6: (v) => (v <= 0 ? -3 : Math.floor(v / 3) - 2) };
export const defaultScore = (sys) => ({ dnd: 10, raw: 0, dm6: 7 }[sys.mod]);
export const modOf = (sys, v) => MODS[sys.mod](Number.isFinite(v) ? v : defaultScore(sys));

// "Name:ABBR" -> { n, s } where s is the data-key of the stat the skill uses (null = no stat).
export function skillsFor(sys) {
    if (!sys.skills) return null; // null = keep the sheet's built-in list
    const keyOf = (abbr) => {
        const ab = sys.abil.find((x) => x[1] === abbr);
        if (ab) return ab[0];
        const c = (sys.card || []).find((f) => f.k.toLowerCase() === abbr.toLowerCase());
        return c ? `sys_${c.k}` : null;
    };
    return sys.skills.map((s) => { const i = s.lastIndexOf(':'); return { n: s.slice(0, i), s: i < s.length - 1 ? keyOf(s.slice(i + 1)) : null }; });
}

// Rules in the same shape the Terminology feature uses.
export const termsFor = (sys) => (sys.terms || []).filter((r) => r.f !== r.t);
export const termsSystem = (key) => termsFor(getSystem(key));
