(() => {
	const styles = {
		ember: { label: 'Ember', className: 'dice-style-ember' },
		frost: { label: 'Frost', className: 'dice-style-frost' },
		verdant: { label: 'Verdant', className: 'dice-style-verdant' },
		void: { label: 'Void', className: 'dice-style-void' },
		gold: { label: 'Gilded', className: 'dice-style-gold' }
	};
	let activeStyle = 'ember';

	const visual = () => document.getElementById('dice-visual');
	const renderFaces = (label) => {
		const die = visual();
		if (!die) return;
		die.innerHTML = `<span class="dice-face dice-face-single">${label}</span>`;
	};

	const applyStyle = (styleName) => {
		const chosen = styles[styleName] ? styleName : 'ember';
		activeStyle = chosen;
		const die = visual();
		if (die) {
			die.className = `dice-visual ${styles[chosen].className}`;
			renderFaces('?');
		}
		const picker = document.getElementById('dice-style-select');
		if (picker) picker.value = chosen;
	};

	window.applyDiceProfile = (profile) => {
		const unlocked = profile?.diceStyles?.length ? profile.diceStyles : ['ember'];
		const picker = document.getElementById('dice-style-select');
		if (picker) {
			picker.innerHTML = unlocked.filter(style => styles[style]).map(style => `<option value="${style}">${styles[style].label}</option>`).join('');
			picker.value = profile?.activeDiceStyle && unlocked.includes(profile.activeDiceStyle) ? profile.activeDiceStyle : unlocked[0];
			activeStyle = picker.value;
			picker.onchange = () => {
				applyStyle(picker.value);
				window.persistDiceStyle?.(picker.value);
			};
		}
		applyStyle(activeStyle);
	};

	window.playDiceAnimation = (sides, faceLabel = null) => {
		const die = visual();
		if (!die) return;
		const table = document.getElementById('dice-table');
		
		window.clearRollFx?.();
		renderFaces(faceLabel ?? (sides === 100 ? 'd%' : `d${sides}`));
		table?.classList.add('is-tumbling');
		
		die.classList.remove('is-settled', 'is-rolling');
		
		requestAnimationFrame(() => {
			die.classList.add('is-rolling');
			window.setTimeout(() => {
				die.classList.add('is-settled');
				table?.classList.remove('is-tumbling');
			}, 250);
		});
	};


	// ---- Natural 20 (joy) / Natural 1 (despair) flourish ----
	const FACE = {
		crit: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" fill="#e8cd87" stroke="#8b5a2b" stroke-width="3"/><path d="M19 26q4-6 8 0M37 26q4-6 8 0" fill="none" stroke="#2c1e16" stroke-width="3.5" stroke-linecap="round"/><path d="M17 38q15 18 30 0z" fill="#7a1b1b" stroke="#2c1e16" stroke-width="3" stroke-linejoin="round"/></svg>',
		fumble: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" fill="#9a8f7a" stroke="#4d3d2d" stroke-width="3"/><path d="M19 28h9M36 28h9" stroke="#2c1e16" stroke-width="3.5" stroke-linecap="round"/><path d="M20 46q12-12 24 0" fill="none" stroke="#2c1e16" stroke-width="3.5" stroke-linecap="round"/><path class="tear" d="M46 33q4 6 0 9q-4-3 0-9z" fill="#7fb2d9"/></svg>'
	};
	window.clearRollFx = () => {
		clearTimeout(window.__rollFxTimer);
		document.getElementById('dice-fx')?.remove();
		const overlay = document.getElementById('dice-result-overlay');
		overlay?.classList.remove('roll-crit', 'roll-fumble');
		visual()?.classList.remove('is-crit', 'is-fumble');
	};
	window.celebrateRoll = (kind) => {
		window.clearRollFx();
		if (kind !== 'fumble') return; // Natural 20 animation turned off
		const overlay = document.getElementById('dice-result-overlay');
		if (!overlay) return;
		const fx = document.createElement('div');
		fx.id = 'dice-fx';
		fx.className = `dice-fx dice-fx-${kind}`;
		const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		let bits = '';
		if (!reduce) {
			const n = kind === 'crit' ? 36 : 18;
			for (let i = 0; i < n; i++) {
				const x = Math.round(Math.random() * 100), d = (Math.random() * 0.9).toFixed(2), t = (1.6 + Math.random() * 1.4).toFixed(2), sz = 5 + Math.round(Math.random() * 8), dr = Math.round((Math.random() - 0.5) * 160);
				bits += `<i class="fx-bit" style="left:${x}%;width:${sz}px;height:${sz}px;animation-delay:${d}s;animation-duration:${t}s;--dx:${dr}px"></i>`;
			}
		}
		fx.innerHTML = `${bits}<div class="fx-banner"><span class="fx-face">${FACE[kind]}</span><span class="fx-text">${kind === 'crit' ? 'Natural 20!' : 'Natural 1...'}</span><span class="fx-sub">${kind === 'crit' ? 'Critical success' : 'Critical failure'}</span></div>`;
		overlay.appendChild(fx);
		overlay.classList.add(kind === 'crit' ? 'roll-crit' : 'roll-fumble');
		visual()?.classList.add(kind === 'crit' ? 'is-crit' : 'is-fumble');
		window.__rollFxTimer = setTimeout(() => document.getElementById('dice-fx')?.classList.add('fx-fade'), 3600);
	};

	window.celebrateLevelUp = (lvl) => {
		const fx = document.createElement('div');
		fx.className = 'dice-fx dice-fx-crit level-fx';
		let bits = '';
		if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
			for (let i = 0; i < 48; i++) bits += `<i class="fx-bit" style="left:${Math.round(Math.random() * 100)}%;width:${5 + Math.round(Math.random() * 8)}px;height:${5 + Math.round(Math.random() * 8)}px;animation-delay:${(Math.random() * 0.8).toFixed(2)}s;animation-duration:${(1.8 + Math.random() * 1.4).toFixed(2)}s;--dx:${Math.round((Math.random() - 0.5) * 200)}px"></i>`;
		}
		fx.innerHTML = `${bits}<div class="fx-banner" style="top:38%"><span class="fx-text">Level ${lvl}</span><span class="fx-sub">Your legend grows</span></div>`;
		document.body.appendChild(fx);
		setTimeout(() => fx.classList.add('fx-fade'), 3000);
		setTimeout(() => fx.remove(), 3900);
	};

	window.rollD20SkillCheck = (label, bonus = 0, dc = null, mode = 'normal') => {
		const rollMode = ['advantage', 'disadvantage'].includes(mode) ? mode : 'normal';
		const rolls = [Math.floor(Math.random() * 20) + 1];
		if (rollMode !== 'normal') rolls.push(Math.floor(Math.random() * 20) + 1);
		const roll = rollMode === 'advantage' ? Math.max(...rolls) : rollMode === 'disadvantage' ? Math.min(...rolls) : rolls[0];
		const modifier = Number.parseInt(bonus, 10) || 0;
		const total = roll + modifier;
		const passed = dc === null ? null : total >= dc;
		const rollLabel = document.getElementById('roll-label');
		const rollTotal = document.getElementById('roll-total');
		const rollBreakdown = document.getElementById('roll-breakdown');
		const overlay = document.getElementById('dice-result-overlay');

		const modeLabel = rollMode === 'normal' ? 'Normal' : rollMode === 'advantage' ? 'Advantage' : 'Disadvantage';
		if (rollLabel) rollLabel.textContent = `${label} (${modeLabel})${passed === null ? '' : ` - ${passed ? 'Success' : 'Failure'}`}`;
		if (rollTotal) rollTotal.textContent = String(total);
		if (rollBreakdown) {
			const modifierText = `${modifier >= 0 ? '+' : ''}${modifier}`;
			const diceText = rolls.length === 1 ? `d20 (${roll})` : `d20 [${rolls.join(', ')}], keep ${roll}`;
			rollBreakdown.textContent = `${diceText} ${modifierText}${dc === null ? '' : ` = ${total} vs DC ${dc}`}`;
		}
		overlay?.classList.remove('hidden');
		window.playDiceAnimation(20, String(roll));
		window.celebrateRoll?.(roll === 20 ? 'crit' : roll === 1 ? 'fumble' : null);

		return { rolls, roll, bonus: modifier, total, dc, passed, mode: rollMode };
	};

    // Safely wrap window.rollDice without breaking caller scope
    const setupRollWrapper = () => {
        const originalRollDice = window.rollDice;
        window.rollDice = (sides) => {
            window.playDiceAnimation(sides);
            if (typeof originalRollDice === 'function') {
                originalRollDice(sides);
            }
        };
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', setupRollWrapper);
    } else {
        setupRollWrapper();
    }

	window.diceStyles = styles;
	applyStyle(activeStyle);
})();