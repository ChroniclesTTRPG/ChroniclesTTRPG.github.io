import { 
    collection, doc, getDocs, getDoc, addDoc, updateDoc, deleteDoc, writeBatch, onSnapshot, arrayUnion
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { planInject } from "../../assets/codex-pack-core.js";

// Utility: Calculate total items in a pack
export const getTotalItems = (p) => {
    return (p.scripts?.length||0) + (p.landmarks?.length||0) + (p.archivistLibrary?.length||0) + 
           (p.backgrounds?.length||0) + (p.worldlore?.length||0) + (p.bestiary?.length||0) + 
           (p.npcs?.length||0) + (p.vocations?.length||0) + (p.lineages?.length||0) + 
           (p.howtoplay?.length||0) + (p.gearArtifacts?.length||0) + (p.custodiansAthenaeum?.length||0) +
           (p.maps?.length||0) + (p.howtoplayPages?.length||0) + (p.dmGuidePages?.length||0) + (p.worldLorePages?.length||0);
};

// Utility: Generate badge list for included archives
export const getIncludedArchivesHTML = (pack) => {
    const included = [];
    if (pack.scripts?.length > 0) included.push('Script Codex');
    if (pack.vocations?.length > 0) included.push('Vocations');
    if (pack.subvocations?.length > 0) included.push('Sub-Vocations');
    if (pack.lineages?.length > 0) included.push('Lineages');
    if (pack.backgrounds?.length > 0) included.push('Backgrounds');
    if (pack.bestiary?.length > 0) included.push('Bestiary');
    if (pack.npcs?.length > 0) included.push('NPCs');
    if (pack.gearArtifacts?.length > 0) included.push('Artifacts');
    if (pack.worldlore?.length > 0) included.push('World Lore');
    if (pack.howtoplay?.length > 0) included.push('How to Play');
    if (pack.archivistLibrary?.length > 0) included.push('Archivist Lib.');
    if (pack.custodiansAthenaeum?.length > 0) included.push('Custodian Lib.');
    if (pack.maps?.length > 0) included.push('Maps');
    if (pack.landmarks?.length > 0) included.push('Landmarks');

    if (included.length === 0) return '<span class="text-gray-500 italic text-[10px]">None selected.</span>';
    return included.map(item => `<span class="inline-block bg-wood text-gray-400 border border-gray-600 px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-heading shadow-sm">${item}</span>`).join(' ');
};

// Fetch all available script packs for browsing
export async function fetchAllPacks(db, currentUser) {
    try {
        const pubSnap = await getDocs(collection(db, 'artifacts', 'global_codex', 'public', 'data', 'scriptPacks'));
        let privSnap = { docs: [] };
        if (currentUser && !currentUser.isGuest) { // anyone signed in can keep private packs; the path is their own uid
            privSnap = await getDocs(collection(db, 'artifacts', 'global_codex', 'users', currentUser.uid, 'scriptPacks'));
        }
        return [
            ...pubSnap.docs.map(d => ({ id: d.id, isPrivate: false, ...d.data() })),
            ...privSnap.docs.map(d => ({ id: d.id, isPrivate: true, ...d.data() }))
        ];
    } catch (err) {
        console.error("Error fetching packs:", err);
        return [];
    }
}

// Export / Save a campaign's current archives as a reusable Shared World
export async function exportCampaignToPack(db, campaignId, packData, userId, userName) {
    const codexSnap = await getDocs(collection(db, 'artifacts', campaignId, 'public', 'data', `scriptCodex_${campaignId}`));
    const scripts = codexSnap.docs.map(d => d.data());

    const pathArgs = packData.isPrivate 
        ? ['artifacts', 'global_codex', 'users', userId, 'scriptPacks']
        : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks'];

    return await addDoc(collection(db, ...pathArgs), {
        name: packData.name,
        description: packData.description,
        authorId: userId,
        authorName: userName,
        version: 1,
        downloads: 0,
        isPrivate: packData.isPrivate,
        isDeleted: false,
        scripts: scripts,
        createdAt: Date.now(),
        updatedAt: Date.now()
    });
}

// Inject a selected codex pack into a specific campaign
export async function injectPackIntoCampaign(db, campaignId, selectedPack, progressCallback) {
    if (!selectedPack) return;

    if (progressCallback) progressCallback(40, "Downloading codex package...");
    
    const pathArgs = selectedPack.isPrivate 
        ? ['artifacts', 'global_codex', 'users', selectedPack.authorId, 'scriptPacks', selectedPack.id]
        : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', selectedPack.id];

    const currentDownloads = selectedPack.downloads || 0;
    if (selectedPack.id) try { await updateDoc(doc(db, ...pathArgs), { downloads: currentDownloads + 1 }); } catch (e) { /* rules let only the author count downloads; importing must not fail */ }

    if (progressCallback) progressCallback(60, "Writing the pack into realm records...");
    const ops = planInject(selectedPack, campaignId);
    for (let i = 0; i < ops.length; i += 400) { // a Firestore batch holds at most 500 writes
        const batch = writeBatch(db);
        for (const o of ops.slice(i, i + 400)) {
            if (o.kind === 'add') batch.set(doc(collection(db, ...o.path)), o.data);
            else if (o.kind === 'set') batch.set(doc(db, ...o.path), o.data, { merge: true });
            else batch.set(doc(db, ...o.path), { maps: arrayUnion(...o.data.maps) }, { merge: true });
        }
        await batch.commit();
    }
}

// Archive or permanently delete a pack
export async function deletePackRecord(db, pack, userId, adminModeActive, permanent = false) {
    if (!pack || (pack.authorId !== userId && !adminModeActive)) throw new Error("Unauthorized");

    const pathArgs = pack.isPrivate 
        ? ['artifacts', 'global_codex', 'users', pack.authorId, 'scriptPacks', pack.id]
        : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', pack.id];

    if (permanent) {
        await deleteDoc(doc(db, ...pathArgs));
    } else {
        await updateDoc(doc(db, ...pathArgs), {
            isDeleted: true,
            updateNotes: 'Pack archived by author. No longer receiving updates.',
            updatedAt: Date.now()
        });
    }
}

// Unarchive a pack
export async function unarchivePackRecord(db, pack, userId, adminModeActive) {
    if (!pack || (pack.authorId !== userId && !adminModeActive)) throw new Error("Unauthorized");

    const pathArgs = pack.isPrivate 
        ? ['artifacts', 'global_codex', 'users', pack.authorId, 'scriptPacks', pack.id]
        : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', pack.id];

    await updateDoc(doc(db, ...pathArgs), {
        isDeleted: false,
        updateNotes: 'Pack unarchived by author.',
        updatedAt: Date.now()
    });
}

// Post a discussion message on a pack
export async function addPackDiscussionMessage(db, pack, text, userId, userName) {
    const pathArgs = pack.isPrivate
        ? ['artifacts', 'global_codex', 'users', pack.authorId, 'scriptPacks', pack.id, 'messages']
        : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', pack.id, 'messages'];

    return await addDoc(collection(db, ...pathArgs), {
        text: text, 
        authorId: userId, 
        authorName: userName, 
        timestamp: Date.now()
    });
}

// Delete a discussion message on a pack
export async function removePackDiscussionMessage(db, pack, msgId) {
    const pathArgs = pack.isPrivate
        ? ['artifacts', 'global_codex', 'users', pack.authorId, 'scriptPacks', pack.id, 'messages', msgId]
        : ['artifacts', 'global_codex', 'public', 'data', 'scriptPacks', pack.id, 'messages', msgId];

    await deleteDoc(doc(db, ...pathArgs));
}