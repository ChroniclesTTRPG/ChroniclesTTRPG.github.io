import { doc, getDoc, runTransaction } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// State owned by characters.js, exposed through window.__chr
const chr = () => window.__chr;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Global Shop States
let currentShopItems = [];
let shopDiscountMultiplier = 1.0;
let shopSecretsUnlocked = false;
let stealModeActive = false;
let pendingShopItem = null;

window.openPlayerShopModal = async () => {
    try {
        const shopRef = doc(chr().db, 'artifacts', chr().appId, 'public', 'data', 'campaignConfig', 'activeShop');
        const shopSnap = await getDoc(shopRef);
        
        if (shopSnap.exists() && shopSnap.data().isOpen) {
            // Reset modifiers upon entering
            shopDiscountMultiplier = 1.0;
            shopSecretsUnlocked = false;
            stealModeActive = false;
            currentShopItems = shopSnap.data().items || [];
            
            document.getElementById('player-shop-modal').classList.remove('hidden');
            window.updateShopWalletDisplay();
            window.renderShopItems();
        } else {
            document.getElementById('shop-closed-modal').classList.remove('hidden');
        }
    } catch (e) {
        console.error("Failed to verify shop status:", e);
        document.getElementById('shop-closed-modal').classList.remove('hidden');
    }
};

window.renderShopItems = () => {
    const container = document.getElementById('shop-items-container');
    if (!container) return;
    
    container.innerHTML = '';
    
    currentShopItems.forEach((item, index) => {
        // Hide DM secrets if they haven't been unlocked via Persuasion
        if (item.isSecret && !shopSecretsUnlocked) return;
        
        const basePrice = parseInt(item.price) || 0;
        const currencyType = item.currencyType || 'Bytes'; 
        
        let priceHtml = `${basePrice} ${currencyType}`;
        
        // UI for Haggling/Persuasion: Cross out original price
        if (shopDiscountMultiplier < 1.0 && basePrice > 0) {
            const discountedPrice = Math.max(0, Math.floor(basePrice * shopDiscountMultiplier));
            priceHtml = `<s class="text-gray-500 opacity-70 mr-1">${basePrice}</s> <span class="text-green-500 font-black">${discountedPrice}</span> ${currencyType}`;
        }
        
        // UI for Stealing mode
        let actionBtnText = stealModeActive ? "STEAL" : "TRANSACT";
        let actionBtnColor = stealModeActive ? "bg-[#49304f] hover:bg-[#5e3d66] border-[#9b78a0]" : "bg-[#7a1b1b] hover:bg-[#a33232] border-[#c5a059]";

        const itemEl = document.createElement('div');
        itemEl.className = "market-stall-item p-3 flex justify-between items-center mb-2";
        itemEl.innerHTML = `
            <div>
                <h4 class="font-heading font-bold text-parchment text-sm">${esc(item.name || 'Unknown Item')} ${item.isSecret ? '<span class="text-[9px] text-purple-400 uppercase tracking-widest ml-2 border border-purple-400 px-1 rounded">Secret</span>' : ''}</h4>
                <p class="text-xs text-gold font-bold mt-1">${priceHtml}</p>
                ${item.description ? `<p class="text-[10px] text-gray-400 font-serif mt-1">${esc(item.description)}</p>` : ''}
            </div>
            <button onclick="window.initiateShopPurchase(${index})" class="${actionBtnColor} text-parchment px-4 py-1.5 rounded text-[10px] font-black uppercase tracking-widest transition-colors shadow">
                ${actionBtnText}
            </button>
        `;
        container.appendChild(itemEl);
    });
    
    if (container.innerHTML === '') {
        container.innerHTML = `<p class="text-xs text-gray-500 italic font-serif p-4 text-center">The merchant's wares have been cleared out.</p>`;
    }
};

window.rollShopSkill = (skillName) => {
    if (!chr().activeCharId) return;
    const char = chr().characters.find(c => c.id === chr().activeCharId);
    if (!char) return;
    
    // Dynamically find the skill bonus
    const safeName = skillName.toLowerCase().replace(/ /g, '_');
    const skillElement = document.getElementById(`skill-mod-${safeName}`);
    const bonus = skillElement ? parseInt(skillElement.textContent) : 0;
    
    // Execute the roll
    const roll = Math.floor(Math.random() * 20) + 1;
    const total = roll + bonus;
    const targetDC = 15; // Shop Base Difficulty
    const isSuccess = total >= targetDC;
    
    // VISUAL DICE OVERLAY
    const displayTotal = (total >= 0 ? '+' : '') + total;
    document.getElementById('roll-label').textContent = `${skillName} (Shop)`;
    document.getElementById('roll-total').textContent = total; 
    document.getElementById('roll-breakdown').textContent = `d20 (${roll}) + ${bonus}  |  DC: ${targetDC}`;
    
    // Determine color based on success/failure
    const totalEl = document.getElementById('roll-total');
    totalEl.className = isSuccess ? "text-9xl font-black mb-4 font-serif text-green-500 drop-shadow-lg" : "text-9xl font-black mb-4 font-serif text-blood drop-shadow-lg";
    
    document.getElementById('dice-result-overlay').classList.remove('hidden');
    if(window.playDiceAnimation) window.playDiceAnimation(20, String(roll));

    // Delay the result processing so the player can watch the roll
    setTimeout(() => {
        if (skillName === 'Persuasion') {
            if (isSuccess) {
                shopSecretsUnlocked = true;
                const discount = Math.floor(Math.random() * 41) + 10; // Random 10% to 50%
                shopDiscountMultiplier = (100 - discount) / 100;
                window.showToast(`SUCCESS! Revealed secrets & negotiated a ${discount}% discount!`);
                window.renderShopItems();
            } else {
                window.showToast(`FAILED. The merchant is not convinced.`);
            }
        } 
        else if (skillName === 'Deception') { // Haggle/Cheat
            if (isSuccess) {
                const discount = Math.floor(Math.random() * 41) + 10; // Random 10% to 50%
                shopDiscountMultiplier = (100 - discount) / 100;
                window.showToast(`SUCCESS! Prices slashed down by ${discount}%!`);
                window.renderShopItems();
            } else {
                window.showToast(`FAILED. The merchant refuses to budge on price.`);
            }
        } 
        else if (skillName === 'Sleight of Hand') { // Steal
            if (isSuccess) {
                stealModeActive = true;
                window.showToast(`SUCCESS! Select an item to swipe without paying.`);
                window.renderShopItems();
            } else {
                window.showToast(`FAILED. The merchant caught you reaching!`);
                stealModeActive = false;
                window.renderShopItems();
            }
        }
        
        // Log the roll into the history panel
        if (typeof window.addRollToHistory === 'function') {
            window.addRollToHistory(`${skillName} (Shop)`, `${total} (d20: ${roll} + ${bonus}) - ${isSuccess ? 'Success' : 'Failed'}`);
        }
    }, 1800); // 1.8 seconds delay before toast and UI change
};

window.initiateShopPurchase = (itemIndex) => {
    const item = currentShopItems[itemIndex];
    if (!item) return;
    
    pendingShopItem = item;
    const basePrice = parseInt(item.price) || 0;
    const finalPrice = stealModeActive ? 0 : Math.max(0, Math.floor(basePrice * shopDiscountMultiplier));
    const currencyType = item.currencyType || 'Bytes';
    
    document.getElementById('shop-action-desc').innerHTML = stealModeActive 
        ? `You are attempting to quietly slip <b>${esc(item.name)}</b> into your inventory.`
        : `Shake on the deal to purchase <b>${esc(item.name)}</b> for <b>${finalPrice} ${currencyType}</b>.`;
    
    const controls = document.getElementById('shop-action-controls');
    if (stealModeActive) {
        controls.innerHTML = `<p class="text-xs text-purple-400 italic">No funds will be deducted for this stolen item.</p>`;
    } else {
        controls.innerHTML = `
            <label class="block text-[10px] text-gray-400 font-heading uppercase mb-1">Fund Source</label>
            <select id="shop-fund-source" class="w-full bg-[#0a0a0a] border border-gold rounded p-2 text-white font-serif text-sm">
                <option value="personal">Personal Coin Pouch</option>
                <option value="party">Party Backpack</option>
            </select>
        `;
    }
    
    document.getElementById('shop-currency-action-modal').classList.remove('hidden');
};

window.executeShopPurchase = async () => {
    if (!chr().activeCharId || !pendingShopItem) return;
    const char = chr().characters.find(c => c.id === chr().activeCharId);
    if (!char) return;

    const basePrice = parseInt(pendingShopItem.price) || 0;
    const finalPrice = stealModeActive ? 0 : Math.max(0, Math.floor(basePrice * shopDiscountMultiplier));
    const currencyType = (pendingShopItem.currencyType || 'Bytes').toLowerCase();
    
    const currencyMap = {
        'scrap': 'currencyCP', 'scraps': 'currencyCP',
        'circuit': 'currencySP', 'circuits': 'currencySP',
        'byte': 'currencyGP', 'bytes': 'currencyGP',
        'volt': 'currencyPP', 'volts': 'currencyPP'
    };
    
    const dbCurrencyKey = currencyMap[currencyType] || 'currencyGP';
    const backpackDbKeyMap = {
        'currencyCP': 'currencySC',
        'currencySP': 'currencyCR',
        'currencyGP': 'currencyBYT',
        'currencyPP': 'currencyVT'
    };
    
    const fundSource = stealModeActive ? 'steal' : (document.getElementById('shop-fund-source')?.value || 'personal');
    
    const charRef = doc(chr().db, 'artifacts', chr().appId, 'public', 'data', 'characters', chr().activeCharId);
    const backpackRef = doc(chr().db, 'artifacts', chr().appId, 'public', 'data', 'backpacks', 'party-cache');

    try {
        await runTransaction(chr().db, async transaction => {
            const charSnap = await transaction.get(charRef);
            const backpackSnap = await transaction.get(backpackRef);
            if (!charSnap.exists()) throw new Error("Character not found.");
            
            const currentCharacter = charSnap.data();
            const currentBackpack = backpackSnap.exists() ? backpackSnap.data() : {};
            
            const backpackCurrencyKey = backpackDbKeyMap[dbCurrencyKey];
            let charFunds = parseInt(currentCharacter[dbCurrencyKey]) || 0;
            let backpackFunds = parseInt(currentBackpack[backpackCurrencyKey]) || 0;

            if (!stealModeActive) {
                if (fundSource === 'personal' && charFunds < finalPrice) {
                    throw new Error(`Not enough funds in your Personal Coin Pouch.`);
                }
                if (fundSource === 'party' && backpackFunds < finalPrice) {
                    throw new Error(`Not enough funds in the Party Backpack.`);
                }
            }

            let charUpdates = {};
            let backpackUpdates = {};
            let logs = [...(currentBackpack.log || [])].slice(-23);

            if (!stealModeActive) {
                if (fundSource === 'personal') {
                    charUpdates[dbCurrencyKey] = charFunds - finalPrice;
                } else if (fundSource === 'party') {
                    backpackUpdates[backpackCurrencyKey] = backpackFunds - finalPrice;
                    logs.push({
                        text: `${char.name} purchased ${pendingShopItem.name} using ${finalPrice} ${currencyType} from the party cache.`,
                        user: char.name,
                        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    });
                    backpackUpdates.log = logs;
                    transaction.set(backpackRef, backpackUpdates, { merge: true });
                }
            }

            const currentInventory = currentCharacter.inventoryItems || [];
            currentInventory.push({
                name: pendingShopItem.name,
                description: pendingShopItem.description || 'Acquired from merchant.',
                type: 'Gear',
                quantity: 1,
                weight: 0
            });
            charUpdates.inventoryItems = currentInventory;

            transaction.update(charRef, charUpdates);
        });

        if (stealModeActive) stealModeActive = false; 
        
        document.getElementById('shop-currency-action-modal').classList.add('hidden');
        window.showToast(`${pendingShopItem.name} acquired!`);
        window.updateShopWalletDisplay(); 
        window.renderShopItems(); 
        
    } catch (err) {
        console.error(err);
        window.showToast(err.message);
    }
};

document.addEventListener('DOMContentLoaded', () => {
    const confirmDealBtn = document.getElementById('btn-confirm-shop-action');
    if (confirmDealBtn) {
        confirmDealBtn.onclick = window.executeShopPurchase;
    }
});