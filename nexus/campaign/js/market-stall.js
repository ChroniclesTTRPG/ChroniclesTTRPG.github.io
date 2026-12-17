/* ==========================================================================
   Merchant Stall: the player-facing shop.
   Buy, sell, haggle (can backfire), steal (can get you thrown out) and ask
   about rare wares. One modal, one module. Talks to the same Firestore docs
   the DM screen already writes:
     activeEvents/currentShop                      the open shop (DM writes)
     activeEvents/shopRevealRequests/requests/{id} per-player state (this file)
     activeEvents/shopReveals/players/{id}         rare wares the DM approved
     activeEvents/currentShopTransaction           live feed the DM watches
   Money is handled in scrap internally: 1 CR = 10 SC, 1 BYT = 100 SC, 1 VT = 1000 SC.
   ========================================================================== */
import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getFirestore, doc, setDoc, onSnapshot, getDoc, runTransaction } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e"
};
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(app);
const qs = new URLSearchParams(window.location.search);
const appId = qs.get('id') || qs.get('campaignId') || 'demo_campaign';

const ev = (...p) => doc(db, 'artifacts', appId, 'public', 'data', 'activeEvents', ...p);
const charDoc = (id) => doc(db, 'artifacts', appId, 'public', 'data', 'characters', id);
const stateDoc = (id) => ev('shopRevealRequests', 'requests', id);
const revealDoc = (id) => ev('shopReveals', 'players', id);
const txDoc = () => ev('currentShopTransaction');

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// ---------------------------------------------------------------- money
const walletScrap = (c) => (parseInt(c?.currencyPP) || 0) * 1000 + (parseInt(c?.currencyGP) || 0) * 100 + (parseInt(c?.currencySP) || 0) * 10 + (parseInt(c?.currencyCP) || 0);
const coinsFromScrap = (t) => { t = Math.max(0, Math.floor(t)); return { currencyPP: Math.floor(t / 1000), currencyGP: Math.floor((t % 1000) / 100), currencySP: Math.floor((t % 100) / 10), currencyCP: t % 10 }; };
const fmt = (scrap) => {
    let left = Math.max(0, Math.round(scrap));
    const parts = [];
    [['VT', 1000], ['BYT', 100], ['CR', 10], ['SC', 1]].forEach(([l, w]) => { const n = Math.floor(left / w); if (n) parts.push(`${n} ${l}`); left %= w; });
    return parts.join(' ') || '0 SC';
};

// ---------------------------------------------------------------- items
const RARITY = { common: 0, uncommon: 1, rare: 3, 'very rare': 5, legendary: 7, artifact: 7 };
const rarityTier = (item) => RARITY[String(item.rarity || 'common').toLowerCase()] ?? 0;
const rarityClass = (item) => 'r-' + String(item.rarity || 'common').toLowerCase().replace(/\s+/g, '-');
const baseScrap = (item) => parseInt(item.baseValueScrap) || (parseInt(item.price) || 0) * 100;
const itemKey = (item) => String(item.gearArtifactId || item.name || '').trim().toLowerCase();
const sellBase = (item) => parseInt(item.sellValueScrap !== undefined ? item.sellValueScrap : item.baseValueScrap) || 0;

function toInventoryItem(src) {
    const base = baseScrap(src);
    return {
        gearArtifactId: src.gearArtifactId || '',
        name: src.name, type: src.type || 'Artifact', rarity: src.rarity || 'Common',
        weight: parseFloat(src.weight) || 0, baseValueScrap: base,
        sellValueScrap: parseInt(src.sellValueScrap) || base,
        artUrl: src.artUrl || '', description: src.description || src.desc || '', notes: '', quantity: 1
    };
}
function addToInventory(list, item) {
    const items = [...(list || [])];
    const i = items.findIndex(x => item.gearArtifactId ? x.gearArtifactId === item.gearArtifactId : String(x.name || '').toLowerCase() === String(item.name).toLowerCase() && x.type === item.type);
    if (i >= 0) items[i] = { ...items[i], quantity: (parseInt(items[i].quantity) || 1) + 1 };
    else items.push({ ...item, id: `inventory_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` });
    return items;
}
const skillBonus = (c, ability, skill) => {
    const mod = Math.floor(((parseInt(c?.[ability]) || 10) - 10) / 2);
    return mod + (c?.[`prof_${skill}`] ? (parseInt(c.profBonus) || 2) : 0);
};

// ---------------------------------------------------------------- state
const S = { charId: null, shop: null, char: null, att: null, reveal: null, tab: 'buy', busy: false, unsubs: [], dismissedShop: null, flashTimer: null, feed: '', lastLine: '' };
const freshState = (shopId) => ({ shopId, deals: {}, sellDeals: {}, caught: 0, hike: 0, banned: false, stolen: [], active: false, approved: false, success: false, secretPersuasionUsed: false });
const attState = () => (S.att && S.att.shopId === S.shop?.shopId) ? { ...freshState(S.shop.shopId), ...S.att } : freshState(S.shop?.shopId);
const rollMode = (skill) => { const m = S.shop?.playerRollModes?.[S.charId]?.[skill]; return ['advantage', 'disadvantage'].includes(m) ? m : 'normal'; };

const buyPrice = (item, a) => {
    const deal = a.deals[itemKey(item)] || {};
    const discount = clamp(parseInt(S.shop?.discount) || 0, 0, 90);
    return Math.max(1, Math.round(baseScrap(item) * ((deal.pct ?? 100) / 100) * (1 + (a.hike || 0) / 100) * (1 - discount / 100)));
};
const buyRate = () => clamp(parseInt(S.shop?.buyRate) || 50, 10, 90);
const sellOffer = (inv, a) => {
    const deal = a.sellDeals[itemKey(inv)] || {};
    return Math.max(0, Math.floor(sellBase(inv) * ((deal.pct ?? buyRate()) / 100)));
};

// ---------------------------------------------------------------- firestore helpers
async function mutateState(fn) {
    const ref = stateDoc(S.charId);
    const shopId = S.shop.shopId;
    return runTransaction(db, async (t) => {
        const snap = await t.get(ref);
        const cur = snap.exists() && snap.data().shopId === shopId ? { ...freshState(shopId), ...snap.data() } : freshState(shopId);
        const res = await fn(cur, t);
        if (res === false) return false;
        const same = snap.exists() && snap.data().shopId === shopId;
        t.set(ref, { ...cur, characterId: S.charId, playerName: S.char?.name || 'Player' }, same ? { merge: true } : {});
        return res === undefined ? true : res;
    });
}
async function logToDm(msg, status) {
    try {
        const snap = await getDoc(txDoc());
        const prev = snap.exists() && snap.data().characterId === S.charId && snap.data().active ? (snap.data().log || []) : [];
        await setDoc(txDoc(), {
            active: true, characterId: S.charId, playerName: S.char?.name || 'Hero',
            itemName: msg.slice(0, 60), status: status || 'Activity',
            log: [...prev, { time: new Date().toLocaleTimeString(), msg }].slice(-30), lastAction: '', timestamp: Date.now()
        });
    } catch (e) { /* the DM feed is best-effort */ }
}

// ---------------------------------------------------------------- rendering
const $ = (id) => document.getElementById(id);
const root = () => $('market-stall');

function mood(a) {
    if (a.banned) return { face: 'angry', line: 'Out! Get out of my shop!' };
    if (a.caught > 0) return { face: 'wary', line: S.lastLine || 'I have my eye on you. Prices are higher for thieves.' };
    return { face: 'happy', line: S.lastLine || (S.shop?.greeting ? S.shop.greeting : 'Take a look at my wares.') };
}

function renderCoins() {
    const c = S.char || {};
    return [['VT', 'currencyPP', 'vt'], ['BYT', 'currencyGP', 'byt'], ['CR', 'currencySP', 'cr'], ['SC', 'currencyCP', 'sc']]
        .map(([l, k, cls]) => `<span class="ms-coin ms-${cls}"><i>${l}</i><b>${parseInt(c[k]) || 0}</b></span>`).join('');
}

function priceBlock(base, now) {
    if (now === base) return `<span class="ms-price">${fmt(now)}</span>`;
    const down = now < base;
    return `<span class="ms-price ${down ? 'down' : 'up'}"><s>${fmt(base)}</s> ${down ? '▼' : '▲'} ${fmt(now)}</span>`;
}

function cardHtml(item, index, a) {
    const key = itemKey(item), deal = a.deals[key] || {};
    const base = Math.max(1, Math.round(baseScrap(item) * (1 - clamp(parseInt(S.shop?.discount) || 0, 0, 90) / 100)));
    const now = buyPrice(item, a);
    const wallet = walletScrap(S.char);
    const canAfford = wallet >= now;
    const haggleDisabled = a.banned || deal.locked || (deal.tries || 0) >= 2;
    const stealDisabled = a.banned || (a.stolen || []).includes(key) || (deal.stealLocked);
    const tries = deal.tries || 0;
    return `<article class="ms-card ${rarityClass(item)}" data-i="${index}">
        <div class="ms-art">${item.artUrl ? `<img src="${esc(item.artUrl)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('i'),{className:'fa-solid fa-box-open'}))">` : '<i class="fa-solid fa-box-open"></i>'}</div>
        <div class="ms-info">
            <h4>${esc(item.name)}${item.isSecret ? '<em class="ms-rare">Rare</em>' : ''}</h4>
            <p class="ms-meta">${esc(item.type || 'Artifact')} · ${esc(item.rarity || 'Common')} · ${parseFloat(item.weight) || 0} lb</p>
            ${item.description || item.desc ? `<p class="ms-desc">${esc(item.description || item.desc)}</p>` : ''}
            <div class="ms-row">${priceBlock(base, now)}${tries ? `<small class="ms-tries">${tries}/2 haggles used</small>` : ''}</div>
        </div>
        <div class="ms-actions">
            <button data-act="buy" data-i="${index}" class="ms-btn buy" ${a.banned || !canAfford ? 'disabled' : ''} title="${canAfford ? 'Pay the asking price' : 'You cannot afford this'}"><i class="fa-solid fa-coins"></i> Buy</button>
            <button data-act="haggle" data-i="${index}" class="ms-btn haggle" ${haggleDisabled ? 'disabled' : ''} title="Persuasion check. A good roll lowers the price; a bad one can raise it."><i class="fa-solid fa-comments-dollar"></i> Haggle</button>
            <button data-act="steal" data-i="${index}" class="ms-btn steal" ${stealDisabled ? 'disabled' : ''} title="Sleight of Hand. Fail and you are caught."><i class="fa-solid fa-hand"></i> Steal</button>
        </div>
    </article>`;
}

function sellCardHtml(inv, index, a) {
    const key = itemKey(inv), deal = a.sellDeals[key] || {};
    const qty = Math.max(1, parseInt(inv.quantity) || 1);
    const worth = sellBase(inv);
    const offer = sellOffer(inv, a);
    const tries = deal.tries || 0;
    const noValue = worth <= 0;
    const haggleDisabled = a.banned || noValue || deal.locked || tries >= 2;
    return `<article class="ms-card ${rarityClass(inv)}" data-i="${index}">
        <div class="ms-art">${inv.artUrl ? `<img src="${esc(inv.artUrl)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('i'),{className:'fa-solid fa-box-open'}))">` : '<i class="fa-solid fa-box-open"></i>'}</div>
        <div class="ms-info">
            <h4>${esc(inv.name || 'Item')}${qty > 1 ? `<em class="ms-qty">×${qty}</em>` : ''}</h4>
            <p class="ms-meta">${esc(inv.type || 'Item')} · ${esc(inv.rarity || 'Common')} · worth ${fmt(worth)}</p>
            <div class="ms-row">${noValue ? '<span class="ms-price none">No buyer</span>' : `<span class="ms-price ${offer > Math.floor(worth * buyRate() / 100) ? 'down' : offer < Math.floor(worth * buyRate() / 100) ? 'up' : ''}">Offer ${fmt(offer)}</span><small class="ms-tries">${Math.round(((deal.pct ?? buyRate())))}% of value${tries ? ` · ${tries}/2 haggles` : ''}</small>`}</div>
        </div>
        <div class="ms-actions">
            <button data-act="sell" data-i="${index}" class="ms-btn buy" ${a.banned || noValue ? 'disabled' : ''}><i class="fa-solid fa-hand-holding-dollar"></i> Sell${qty > 1 ? ' 1' : ''}</button>
            ${qty > 1 ? `<button data-act="sellall" data-i="${index}" class="ms-btn buy alt" ${a.banned || noValue ? 'disabled' : ''}>Sell all</button>` : ''}
            <button data-act="sellhaggle" data-i="${index}" class="ms-btn haggle" ${haggleDisabled ? 'disabled' : ''} title="Persuasion check for a better offer"><i class="fa-solid fa-comments-dollar"></i> Haggle</button>
        </div>
    </article>`;
}

function render() {
    const el = root();
    if (!el) return;
    if (!S.shop || !S.charId) return;
    const a = attState();
    const m = mood(a);
    const wares = [...(S.shop.inventory || []), ...((S.reveal?.active && S.reveal.shopId === S.shop.shopId) ? (S.reveal.inventory || []) : [])];
    const stock = (S.char?.inventoryItems || []).map((it, i) => ({ it, i }));
    const sellable = stock.filter(({ it }) => sellBase(it) > 0).length;

    const buyHtml = wares.length ? `<div class="ms-grid">${wares.map((w, i) => cardHtml(w, i, a)).join('')}</div>` : '<p class="ms-empty">The shelves are bare.</p>';
    const sellHtml = stock.length ? `<div class="ms-grid">${stock.map(({ it, i }) => sellCardHtml(it, i, a)).join('')}</div>` : '<p class="ms-empty">Your pack is empty. Nothing to sell.</p>';

    const req = (S.att && S.att.shopId === S.shop.shopId && S.att.active) ? S.att : null;
    const revealDc = Math.max(1, 15 + (parseInt(S.shop.merchantPersuasionBonus) || 0));
    const hasRare = !!(S.reveal?.active && S.reveal.shopId === S.shop.shopId && (S.reveal.inventory || []).length);
    let rareLine = 'Ask the merchant about wares kept under the counter.';
    if (hasRare) rareLine = 'The merchant has shown you his rare wares. Check the Buy tab.';
    else if (req?.approved) rareLine = 'Your request was approved. The DM is bringing out the goods.';
    else if (req) rareLine = `Persuasion ${req.total} vs DC ${req.dc}: ${req.success ? 'passed. Waiting for the DM.' : 'not convincing.'}`;
    const rareHtml = `<div class="ms-rare-panel"><i class="fa-solid fa-gem"></i><h4>Rare Wares</h4><p>${esc(rareLine)}</p>
        <button data-act="rare" class="ms-btn haggle" ${a.banned || a.secretPersuasionUsed || req || hasRare ? 'disabled' : ''}>Ask (Persuasion DC ${revealDc})</button></div>`;

    el.innerHTML = `<div class="ms-frame ${a.banned ? 'is-banned' : ''}" role="dialog" aria-modal="true" aria-label="Merchant stall">
        <div class="ms-awning"></div>
        <header class="ms-head">
            <div class="ms-keeper">
                <div class="ms-face ${m.face}"><span></span><span></span><i></i></div>
                <div>
                    <h2>${esc(S.shop.npcName || 'Merchant')}</h2>
                    <p class="ms-say">“${esc(m.line)}”</p>
                </div>
            </div>
            <div class="ms-purse" title="Your coin purse">${renderCoins()}</div>
            <button class="ms-close" data-act="close" aria-label="Leave shop">&times;</button>
        </header>
        <nav class="ms-tabs" role="tablist">
            <button role="tab" data-act="tab" data-tab="buy" class="${S.tab === 'buy' ? 'on' : ''}"><i class="fa-solid fa-basket-shopping"></i> Buy <b>${wares.length}</b></button>
            <button role="tab" data-act="tab" data-tab="sell" class="${S.tab === 'sell' ? 'on' : ''}"><i class="fa-solid fa-hand-holding-dollar"></i> Sell <b>${sellable}</b></button>
            <button role="tab" data-act="tab" data-tab="rare" class="${S.tab === 'rare' ? 'on' : ''}"><i class="fa-solid fa-gem"></i> Rare</button>
            <span class="ms-modes">${['persuasion', 'sleight'].map(k => { const m2 = rollMode(k); return m2 === 'normal' ? '' : `<em class="${m2}">${k === 'sleight' ? 'Sleight' : 'Persuasion'}: ${m2}</em>`; }).join('')}</span>
        </nav>
        <div class="ms-body">${a.banned ? '<div class="ms-ban"><i class="fa-solid fa-person-walking-arrow-right"></i><b>You have been thrown out.</b><span>The merchant will not deal with you again today.</span></div>' : ''}
            ${S.tab === 'buy' ? buyHtml : S.tab === 'sell' ? sellHtml : rareHtml}</div>
        <footer class="ms-foot"><span class="ms-feed">${S.feed ? `<i class="fa-solid fa-scroll"></i> ${esc(S.feed)}` : 'Haggling can lower a price, or sour the merchant. Thieves get caught.'}</span>
            <button class="ms-btn leave" data-act="close">Leave shop</button></footer>
        <div class="ms-flash" id="ms-flash" aria-live="polite"></div>
    </div>`;
}

function flash(kind, title, text) {
    const f = $('ms-flash');
    if (!f) return;
    f.className = `ms-flash show ${kind}`;
    f.innerHTML = `<b>${esc(title)}</b><span>${esc(text)}</span>`;
    clearTimeout(S.flashTimer);
    S.flashTimer = setTimeout(() => f.classList.remove('show'), 3200);
    const frame = root()?.querySelector('.ms-frame');
    if (frame) { frame.classList.remove('shake', 'glow'); void frame.offsetWidth; frame.classList.add(kind === 'bad' ? 'shake' : kind === 'good' ? 'glow' : ''); }
}

// ---------------------------------------------------------------- actions
const needReady = () => {
    if (!S.shop?.active || !S.charId || !S.char) { window.showToast?.('The merchant is not trading.'); return false; }
    if (!window.rollD20SkillCheck) { window.showToast?.('The dice roller is unavailable.'); return false; }
    return true;
};
const wareList = () => [...(S.shop?.inventory || []), ...((S.reveal?.active && S.reveal.shopId === S.shop?.shopId) ? (S.reveal.inventory || []) : [])];

async function buy(index) {
    const item = wareList()[index];
    if (!item || S.busy) return;
    S.busy = true;
    try {
        const result = await runTransaction(db, async (t) => {
            const cs = await t.get(charDoc(S.charId));
            const as = await t.get(stateDoc(S.charId));
            if (!cs.exists()) return { err: 'Your character could not be found.' };
            const c = cs.data();
            const a = as.exists() && as.data().shopId === S.shop.shopId ? { ...freshState(S.shop.shopId), ...as.data() } : freshState(S.shop.shopId);
            if (a.banned) return { err: 'The merchant refuses to serve you.' };
            const price = buyPrice(item, a);
            const have = walletScrap(c);
            if (have < price) return { err: 'You cannot afford that.' };
            t.update(charDoc(S.charId), { ...coinsFromScrap(have - price), inventoryItems: addToInventory(c.inventoryItems, toInventoryItem(item)) });
            return { price };
        });
        if (result.err) return flash('bad', 'No sale', result.err);
        S.lastLine = 'Pleasure doing business.';
        S.feed = `Bought ${item.name} for ${fmt(result.price)}.`;
        flash('good', 'Purchased', `${item.name} for ${fmt(result.price)}`);
        logToDm(`Bought ${item.name} for ${fmt(result.price)}.`, 'Purchase');
    } catch (e) { console.error(e); flash('bad', 'Something went wrong', 'The sale could not be completed.'); }
    finally { S.busy = false; }
}

async function haggle(index) {
    if (!needReady() || S.busy) return;
    const item = wareList()[index];
    if (!item) return;
    S.busy = true;
    try {
        const key = itemKey(item);
        const claim = await mutateState((a) => {
            const d = { pct: 100, tries: 0, ...(a.deals[key] || {}) };
            if (a.banned || d.locked || d.tries >= 2) return { ok: false };
            d.tries += 1; a.deals[key] = d;
            return { ok: true, tries: d.tries };
        });
        if (!claim?.ok) return flash('bad', 'No more haggling', 'The merchant will not move on this one.');
        const dc = Math.max(1, 12 + (parseInt(S.shop.merchantPersuasionBonus) || 0) + (claim.tries - 1) * 2 + rarityTier(item));
        const check = window.rollD20SkillCheck('Persuasion', skillBonus(S.char, 'cha', 'persuasion'), dc, rollMode('persuasion'));
        const margin = check.total - dc, nat = check.roll;
        let delta = 0, lock = false, title, text, kind, line;
        if (nat === 20 || margin >= 10) { delta = -25; title = 'A legendary bargain'; kind = 'good'; line = 'You drive a hard bargain... fine.'; }
        else if (margin >= 5) { delta = -15; title = 'Strong haggle'; kind = 'good'; line = 'Hmph. A fair argument.'; }
        else if (margin >= 0) { delta = -10; title = 'Small discount'; kind = 'good'; line = 'All right, a little off.'; }
        else if (nat === 1 || margin <= -8) { delta = +20; lock = true; title = 'You insulted the merchant'; kind = 'bad'; line = 'You call that an offer? The price just went up!'; }
        else if (margin <= -5) { delta = +10; title = 'The price rises'; kind = 'bad'; line = 'Pushing your luck, friend.'; }
        else { title = 'No budge'; kind = 'neutral'; line = 'The price stays. Take it or leave it.'; }
        await mutateState((a) => {
            const d = { pct: 100, tries: 0, ...(a.deals[key] || {}) };
            d.pct = clamp(d.pct + delta, 60, 140); if (lock) d.locked = true; a.deals[key] = d;
        });
        S.lastLine = line;
        const sign = delta === 0 ? 'price unchanged' : delta < 0 ? `${-delta}% off` : `${delta}% more`;
        S.feed = `Haggled for ${item.name}: ${check.total} vs DC ${dc}, ${sign}.`;
        flash(kind, title, `${check.total} vs DC ${dc}: ${sign}`);
        logToDm(`Haggled for ${item.name}: ${check.total} vs DC ${dc} (${sign}).`, kind === 'good' ? 'Haggle Success' : 'Haggle Failed');
    } catch (e) { console.error(e); flash('bad', 'Something went wrong', 'The haggle could not be recorded.'); }
    finally { S.busy = false; }
}

async function steal(index) {
    if (!needReady() || S.busy) return;
    const item = wareList()[index];
    if (!item) return;
    S.busy = true;
    try {
        const key = itemKey(item);
        const claim = await mutateState((a) => {
            if (a.banned || (a.stolen || []).includes(key)) return { ok: false };
            return { ok: true, caught: a.caught || 0 };
        });
        if (!claim?.ok) return flash('bad', 'Not possible', 'You cannot steal that right now.');
        const dc = Math.max(1, 12 + (parseInt(S.shop.merchantSleightBonus) || 0) + rarityTier(item) + claim.caught * 2);
        const check = window.rollD20SkillCheck('Sleight of Hand', skillBonus(S.char, 'dex', 'sleight_of_hand'), dc, rollMode('sleight'));
        const margin = check.total - dc;
        if (check.passed) {
            await runTransaction(db, async (t) => {
                const cs = await t.get(charDoc(S.charId));
                const as = await t.get(stateDoc(S.charId));
                const a = as.exists() && as.data().shopId === S.shop.shopId ? { ...freshState(S.shop.shopId), ...as.data() } : freshState(S.shop.shopId);
                t.update(charDoc(S.charId), { inventoryItems: addToInventory(cs.data().inventoryItems, toInventoryItem(item)) });
                t.set(stateDoc(S.charId), { ...a, stolen: [...(a.stolen || []), key], characterId: S.charId, playerName: S.char?.name || 'Player' });
            });
            S.lastLine = 'Now where did I put my... hm. Never mind.';
            S.feed = `Pocketed ${item.name} (${check.total} vs DC ${dc}).`;
            flash('good', 'Sticky fingers', `You slipped ${item.name} into your pack.`);
            logToDm(`🕵️ STOLE ${item.name} (Sleight of Hand ${check.total} vs DC ${dc}). The merchant has not noticed.`, 'Stealth Success');
        } else {
            const ejected = check.roll === 1 || margin <= -10;
            await mutateState((a) => {
                a.caught = (a.caught || 0) + 1; a.hike = clamp((a.hike || 0) + 15, 0, 60);
                const d = { pct: 100, tries: 0, ...(a.deals[key] || {}) }; d.stealLocked = true; a.deals[key] = d;
                if (ejected) a.banned = true;
            });
            S.lastLine = ejected ? 'Guards! Throw this thief out!' : 'Hands off the merchandise! Prices are higher for you now.';
            S.feed = `Caught stealing ${item.name} (${check.total} vs DC ${dc}).${ejected ? ' Thrown out.' : ' Prices +15%.'}`;
            flash('bad', ejected ? 'Thrown out!' : 'Caught red-handed', ejected ? 'The merchant will not deal with you again.' : 'All prices rise 15% for you.');
            logToDm(`🚨 CAUGHT STEALING ${item.name} (${check.total} vs DC ${dc}).${ejected ? ' Player was thrown out of the shop.' : ' Prices raised 15% for this player.'}`, 'CAUGHT STEALING');
        }
    } catch (e) { console.error(e); flash('bad', 'Something went wrong', 'The attempt could not be recorded.'); }
    finally { S.busy = false; }
}

async function sell(index, all) {
    const inv = (S.char?.inventoryItems || [])[index];
    if (!inv || S.busy) return;
    S.busy = true;
    try {
        const result = await runTransaction(db, async (t) => {
            const cs = await t.get(charDoc(S.charId));
            const as = await t.get(stateDoc(S.charId));
            if (!cs.exists()) return { err: 'Your character could not be found.' };
            const c = cs.data();
            const a = as.exists() && as.data().shopId === S.shop.shopId ? { ...freshState(S.shop.shopId), ...as.data() } : freshState(S.shop.shopId);
            if (a.banned) return { err: 'The merchant refuses to deal with you.' };
            const items = [...(c.inventoryItems || [])];
            const i = items.findIndex(x => (inv.id && x.id === inv.id) || (!inv.id && x.name === inv.name));
            if (i < 0) return { err: 'That item is no longer in your pack.' };
            const qty = Math.max(1, parseInt(items[i].quantity) || 1);
            const n = all ? qty : 1;
            const unit = sellOffer(items[i], a);
            if (unit <= 0) return { err: 'The merchant has no interest in that.' };
            if (n >= qty) items.splice(i, 1); else items[i] = { ...items[i], quantity: qty - n };
            t.update(charDoc(S.charId), { inventoryItems: items, ...coinsFromScrap(walletScrap(c) + unit * n) });
            return { n, total: unit * n, name: items[i]?.name || inv.name };
        });
        if (result.err) return flash('bad', 'No deal', result.err);
        S.lastLine = 'A fine piece. Here is your coin.';
        S.feed = `Sold ${result.n}× ${inv.name} for ${fmt(result.total)}.`;
        flash('good', 'Sold', `${result.n}× ${inv.name} for ${fmt(result.total)}`);
        logToDm(`Sold ${result.n}× ${inv.name} for ${fmt(result.total)}.`, 'Sale');
    } catch (e) { console.error(e); flash('bad', 'Something went wrong', 'The sale could not be completed.'); }
    finally { S.busy = false; }
}

async function sellHaggle(index) {
    if (!needReady() || S.busy) return;
    const inv = (S.char?.inventoryItems || [])[index];
    if (!inv) return;
    S.busy = true;
    try {
        const key = itemKey(inv);
        const claim = await mutateState((a) => {
            const d = { pct: buyRate(), tries: 0, ...(a.sellDeals[key] || {}) };
            if (a.banned || d.locked || d.tries >= 2) return { ok: false };
            d.tries += 1; a.sellDeals[key] = d;
            return { ok: true, tries: d.tries };
        });
        if (!claim?.ok) return flash('bad', 'No more haggling', 'The merchant will not move on this offer.');
        const dc = Math.max(1, 12 + (parseInt(S.shop.merchantPersuasionBonus) || 0) + (claim.tries - 1) * 2 + rarityTier(inv));
        const check = window.rollD20SkillCheck('Persuasion', skillBonus(S.char, 'cha', 'persuasion'), dc, rollMode('persuasion'));
        const margin = check.total - dc, nat = check.roll;
        let delta = 0, lock = false, title, kind, line;
        if (nat === 20 || margin >= 10) { delta = 25; title = 'Top coin'; kind = 'good'; line = 'You know your wares. I will pay it.'; }
        else if (margin >= 5) { delta = 15; title = 'A better offer'; kind = 'good'; line = 'Hm, perhaps I undervalued it.'; }
        else if (margin >= 0) { delta = 8; title = 'A little extra'; kind = 'good'; line = 'Fine, a few coins more.'; }
        else if (nat === 1 || margin <= -8) { delta = -15; lock = true; title = 'Offer withdrawn'; kind = 'bad'; line = 'Wasting my time! The offer just dropped.'; }
        else if (margin <= -5) { delta = -8; title = 'The offer drops'; kind = 'bad'; line = 'Now it is worth less to me.'; }
        else { title = 'No budge'; kind = 'neutral'; line = 'My offer stands.'; }
        await mutateState((a) => {
            const d = { pct: buyRate(), tries: 0, ...(a.sellDeals[key] || {}) };
            d.pct = clamp(d.pct + delta, 15, 95); if (lock) d.locked = true; a.sellDeals[key] = d;
        });
        S.lastLine = line;
        const sign = delta === 0 ? 'offer unchanged' : delta > 0 ? `+${delta}% offer` : `${delta}% offer`;
        S.feed = `Haggled over ${inv.name}: ${check.total} vs DC ${dc}, ${sign}.`;
        flash(kind, title, `${check.total} vs DC ${dc}: ${sign}`);
        logToDm(`Haggled to sell ${inv.name}: ${check.total} vs DC ${dc} (${sign}).`, kind === 'good' ? 'Haggle Success' : 'Haggle Failed');
    } catch (e) { console.error(e); flash('bad', 'Something went wrong', 'The haggle could not be recorded.'); }
    finally { S.busy = false; }
}

async function askRare() {
    if (!needReady() || S.busy) return;
    S.busy = true;
    try {
        const claim = await mutateState((a) => { if (a.banned || a.secretPersuasionUsed) return { ok: false }; a.secretPersuasionUsed = true; return { ok: true }; });
        if (!claim?.ok) return flash('bad', 'Already asked', 'You only get one try per shop.');
        const dc = Math.max(1, 15 + (parseInt(S.shop.merchantPersuasionBonus) || 0));
        const check = window.rollD20SkillCheck('Persuasion: Rare Wares', skillBonus(S.char, 'cha', 'persuasion'), dc, rollMode('persuasion'));
        await mutateState((a) => Object.assign(a, { active: true, roll: check.roll, bonus: check.bonus, total: check.total, dc, success: !!check.passed, mode: check.mode, approved: false, createdAt: Date.now() }));
        S.feed = `Asked about rare wares: ${check.total} vs DC ${dc}.`;
        flash(check.passed ? 'good' : 'neutral', check.passed ? 'The merchant leans in' : 'Not convinced', check.passed ? 'Waiting for the DM to bring out the goods.' : `${check.total} vs DC ${dc}`);
    } catch (e) { console.error(e); flash('bad', 'Something went wrong', 'Could not ask about rare wares.'); }
    finally { S.busy = false; }
}

// ---------------------------------------------------------------- open / close / listeners
function open() {
    const el = root();
    if (!el) return;
    if (!S.shop?.active || !isTargeted()) { window.showToast?.('No merchant is trading with you right now.'); return; }
    S.dismissedShop = null;
    render();
    el.classList.remove('hidden');
    document.body.classList.add('ms-open');
}
function close() {
    root()?.classList.add('hidden');
    document.body.classList.remove('ms-open');
    S.dismissedShop = S.shop?.shopId || null;
}
const isTargeted = () => !S.shop?.targetPlayers?.length || S.shop.targetPlayers.includes(S.charId);

function refresh() {
    const el = root();
    const btn = $('btn-open-player-shop');
    const live = !!(S.shop?.active && S.charId && isTargeted());
    btn?.classList.toggle('hidden', !live);
    if (!el) return;
    if (!live) { el.classList.add('hidden'); document.body.classList.remove('ms-open'); return; }
    if (!el.classList.contains('hidden')) { render(); return; }
    if (S.dismissedShop !== S.shop.shopId && window.activeShopCharacterId === S.charId && S.char) { open(); }
}

function attach(characterId) {
    if (S.charId === characterId) { refresh(); return; }
    S.unsubs.forEach(u => u()); S.unsubs = [];
    Object.assign(S, { charId: characterId, shop: null, char: null, att: null, reveal: null, tab: 'buy', lastLine: '', feed: '', dismissedShop: null });
    const err = (n) => (e) => console.warn(`Merchant stall: ${n} listener`, e);
    S.unsubs.push(onSnapshot(ev('currentShop'), (s) => { const d = s.exists() ? s.data() : null; const prev = S.shop?.shopId; S.shop = d && d.active ? d : null; if (S.shop && S.shop.shopId !== prev) { S.lastLine = ''; S.feed = ''; S.tab = 'buy'; } refresh(); }, err('shop')));
    S.unsubs.push(onSnapshot(charDoc(characterId), (s) => { S.char = s.exists() ? s.data() : null; refresh(); }, err('character')));
    S.unsubs.push(onSnapshot(stateDoc(characterId), (s) => { S.att = s.exists() ? s.data() : null; refresh(); }, err('state')));
    S.unsubs.push(onSnapshot(revealDoc(characterId), (s) => { S.reveal = s.exists() ? s.data() : null; refresh(); }, err('reveal')));
    S.unsubs.push(onSnapshot(txDoc(), (s) => {
        if (!s.exists()) return; const tx = s.data();
        if (tx.active && tx.characterId === characterId && tx.lastAction) { S.feed = `DM: ${tx.lastAction}`; const f = root()?.querySelector('.ms-feed'); if (f) f.textContent = S.feed; }
    }, err('feed')));
}

function bind() {
    const el = root();
    if (!el || el.dataset.bound) return;
    el.dataset.bound = '1';
    el.addEventListener('click', (e) => {
        if (e.target === el) return close();
        const b = e.target.closest('[data-act]');
        if (!b || b.disabled) return;
        const i = parseInt(b.dataset.i);
        switch (b.dataset.act) {
            case 'close': close(); break;
            case 'tab': S.tab = b.dataset.tab; render(); break;
            case 'buy': buy(i); break;
            case 'haggle': haggle(i); break;
            case 'steal': steal(i); break;
            case 'sell': sell(i, false); break;
            case 'sellall': sell(i, true); break;
            case 'sellhaggle': sellHaggle(i); break;
            case 'rare': askRare(); break;
        }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.classList.contains('hidden')) close(); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();

window.marketStall = { attach, open, close };
