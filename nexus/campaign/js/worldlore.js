// js/worldlore.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { 
    initializeFirestore, 
    collection, 
    doc, 
    updateDoc,
    getDoc, 
    setDoc, 
    onSnapshot, 
    deleteDoc, 
    writeBatch
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { loadStarterPages, emptyBookHTML, importPdfPages } from "./starter-pages.js";

const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { experimentalForceLongPolling: true });

const urlParams = new URLSearchParams(window.location.search);
let appId = urlParams.get("id") || urlParams.get("campaignId") || "demo_campaign";
let pageId = "worldlore"; 
const DB_COLLECTION = `lorePages_${pageId}`;

let activeRole = "player"; // upgraded to "dm" once we confirm the user runs this campaign
let draggedPageIndex = null;
let draggedBlockIndex = null;
let isFirstLoad = true;

window.aeonState = {
    pages: [],
    activePageIndex: 0,
    activeEditId: null,
    saveTimer: null,
    isDirty: false
};

window.readLiveDOMIntoState = () => {
    const page = window.aeonState.pages[window.aeonState.activePageIndex];
    if (!page) return;

    const pageEl = document.getElementById(`page-view-${page.id}`);
    if (!pageEl) return;

    const blockEls = pageEl.querySelectorAll("[data-block-id]");
    const updatedBlocks = Array.from(blockEls).map(el => {
        const blockId = el.getAttribute("data-block-id");
        const existingBlock = page.blocks?.find(b => b.id === blockId) || {};
        
        if (existingBlock.type === "table") {
            const tableEl = el.querySelector("table");
            if (tableEl) {
                const headerEls = Array.from(tableEl.querySelectorAll("th"));
                const rowEls = Array.from(tableEl.querySelectorAll("tbody tr"));
                const headers = headerEls.map(th => th.innerText);
                const rows = rowEls.map(tr => Array.from(tr.querySelectorAll("td")).map(td => td.innerText));
                return { ...existingBlock, tableData: { headers, rows } };
            }
        }

        return {
            ...existingBlock,
            id: blockId,
            type: el.getAttribute("data-block-type") || existingBlock.type,
            content: el.tagName === "IMG" ? el.src : el.innerHTML
        };
    });

    page.blocks = updatedBlocks;
};

window.scheduleAutoSave = () => {
    window.aeonState.isDirty = true;
    clearTimeout(window.aeonState.saveTimer);
    window.aeonState.saveTimer = setTimeout(() => {
        window.syncCurrentPage();
    }, 2000);
};

window.syncCurrentPage = async () => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages[window.aeonState.activePageIndex];
    if (!page) return;

    try {
        await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, page.id), { blocks: page.blocks });
        window.aeonState.isDirty = false;
        window.showToast("Lore Archives Synchronized!");
    } catch (err) {
        console.error("Sync error:", err);
        window.showToast("Sync failed");
    }
};

window.showToast = (msg) => {
    const t = document.getElementById("toast");
    if (t) {
        t.innerText = msg;
        t.classList.add("show");
        setTimeout(() => t.classList.remove("show"), 2000);
    }
};

window.dismissLoader = () => {
    const loader = document.getElementById("initial-loading");
    if (loader) {
        loader.style.opacity = "0";
        setTimeout(() => loader.classList.add("hidden"), 300);
    }
};

window.applyTextFormat = (command) => {
    document.execCommand(command, false, null);
    window.scheduleAutoSave();
};

window.handleCleanPaste = (e) => {
    e.preventDefault();
    const text = (e.originalEvent || e).clipboardData.getData("text/plain");
    document.execCommand("insertText", false, text);
};

window.goToPage = (index) => {
    if (index >= 0 && index < window.aeonState.pages.length) {
        window.readLiveDOMIntoState();
        window.aeonState.activePageIndex = index;
        window.renderBook();
    }
};

window.addTableRow = async (pageId, blockId) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const updatedBlocks = page.blocks.map(b => {
        if (b.id === blockId && b.tableData) {
            const colCount = b.tableData.headers.length;
            const newRow = Array(colCount).fill("New Cell");
            return {
                ...b,
                tableData: {
                    ...b.tableData,
                    rows: [...b.tableData.rows, newRow]
                }
            };
        }
        return b;
    });

    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast("Row Added");
};

window.deleteTableRow = async (pageId, blockId) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const updatedBlocks = page.blocks.map(b => {
        if (b.id === blockId && b.tableData && b.tableData.rows.length > 1) {
            const rows = [...b.tableData.rows];
            rows.pop();
            return { ...b, tableData: { ...b.tableData, rows } };
        }
        return b;
    });

    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast("Row Removed");
};

window.addTableColumn = async (pageId, blockId) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const updatedBlocks = page.blocks.map(b => {
        if (b.id === blockId && b.tableData) {
            const headers = [...b.tableData.headers, `Header ${b.tableData.headers.length + 1}`];
            const rows = b.tableData.rows.map(r => [...r, "Data"]);
            return { ...b, tableData: { headers, rows } };
        }
        return b;
    });

    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast("Column Added");
};

window.deleteTableColumn = async (pageId, blockId) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const updatedBlocks = page.blocks.map(b => {
        if (b.id === blockId && b.tableData && b.tableData.headers.length > 1) {
            const headers = [...b.tableData.headers];
            headers.pop();
            const rows = b.tableData.rows.map(r => {
                const rowCopy = [...r];
                rowCopy.pop();
                return rowCopy;
            });
            return { ...b, tableData: { headers, rows } };
        }
        return b;
    });

    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast("Column Removed");
};

window.moveBlockDirection = async (pageId, blockId, direction) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const blockIndex = page.blocks.findIndex(b => b.id === blockId);
    if (blockIndex === -1) return;

    let updatedBlocks = [...page.blocks];

    if (direction === "up" && blockIndex > 0) {
        const temp = updatedBlocks[blockIndex];
        updatedBlocks[blockIndex] = updatedBlocks[blockIndex - 1];
        updatedBlocks[blockIndex - 1] = temp;
    } else if (direction === "down" && blockIndex < updatedBlocks.length - 1) {
        const temp = updatedBlocks[blockIndex];
        updatedBlocks[blockIndex] = updatedBlocks[blockIndex + 1];
        updatedBlocks[blockIndex + 1] = temp;
    } else if (direction === "left" || direction === "right" || direction === "center") {
        updatedBlocks[blockIndex] = {
            ...updatedBlocks[blockIndex],
            alignMode: direction
        };
    }

    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast(`Block moved ${direction}`);
};

window.promptChangeImageUrl = async (pageId, blockId) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const currentBlock = page.blocks.find(b => b.id === blockId);
    const newUrl = prompt("Enter Image URL:", currentBlock?.content || "");
    if (!newUrl) return;

    const updatedBlocks = page.blocks.map(b => b.id === blockId ? { ...b, content: newUrl } : b);
    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast("Image URL updated");
};

window.promptEditCaption = async (pageId, blockId) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const currentBlock = page.blocks.find(b => b.id === blockId);
    const newCaption = prompt("Enter Caption Text:", currentBlock?.caption || "");
    if (newCaption === null) return;

    const updatedBlocks = page.blocks.map(b => b.id === blockId ? { ...b, caption: newCaption } : b);
    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast("Caption updated");
};

window.addNewPage = async (layoutType = "2-column") => {
    window.readLiveDOMIntoState();
    const pages = [...window.aeonState.pages];
    const newOrder = pages.length ? Math.max(...pages.map(p => p.order || 0)) + 1 : 0;
    
    let defaultBlocks = [];
    if (layoutType === "cover") {
        defaultBlocks = [
            { id: "b_title", type: "cover-title", content: "WORLD LORE" },
            { id: "b_subtitle", type: "cover-subtitle", content: "AN ARCHIVAL COMPENDIUM OF HISTORIES, KINGDOMS, AND ANCIENT MYTHS" },
            { id: "b_banner", type: "cover-banner", content: "CHRONICLES OF THE KNOWN REALM" },
            { id: "b_art", type: "cover-image", content: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1200" }
        ];
    } else if (layoutType === "inner-title") {
        defaultBlocks = [
            { id: "b_ititle", type: "cover-title", content: "WORLD LORE" },
            { id: "b_iart", type: "image", content: "https://images.unsplash.com/photo-1578632767115-351597cf2477?q=80&w=800", layout: "center" }
        ];
    } else if (layoutType === "full-image") {
        defaultBlocks = [
            { id: "b_art", type: "full-art", content: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1200" }
        ];
    } else {
        defaultBlocks = [
            { id: "b_" + Date.now(), type: "heading", content: "Chapter 1: The Known Realm" },
            { id: "b_" + (Date.now() + 1), type: "text", content: "Record the history, ancient kingdoms, factions, and mysteries of your world here..." }
        ];
    }

    const primaryRef = doc(collection(db, "artifacts", appId, "public", "data", DB_COLLECTION));
    await setDoc(primaryRef, {
        order: newOrder,
        layout: layoutType,
        pageTitle: layoutType === "cover" ? "Hardcover Front" : layoutType === "inner-title" ? "Title Page" : `Page ${pages.length + 1}`,
        blocks: defaultBlocks
    });

    window.showToast("Lore Page Created");
    window.aeonState.activePageIndex = pages.length;
};

window.changePageLayout = async (pageId, newLayout) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (page) page.layout = newLayout;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { layout: newLayout });
    window.showToast(`Layout updated to ${newLayout}`);
};

window.deleteCurrentPage = async (pageId) => {
    if (confirm("Delete this lore page?")) {
        await deleteDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId));
        window.aeonState.activePageIndex = Math.max(0, window.aeonState.activePageIndex - 1);
        window.showToast("Page Deleted");
    }
};

window.addBlockToPage = async (pageId, blockType) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const newBlocks = [...(page.blocks || [])];
    let newContent = "<p>New lore text entry...</p>";
    let extraData = {};

    if (blockType === "heading") newContent = "NEW LORE HEADING";
    if (blockType === "subheading") newContent = "New Subheading";
    if (blockType === "custom-heading") {
        newContent = "FACTION ARCHIVE";
        extraData.iconClass = "fa-solid fa-dragon";
    }
    if (blockType === "icon") {
        const iconClass = prompt("Enter FontAwesome Icon Class:", "fa-solid fa-dragon");
        if (!iconClass) return;
        newContent = iconClass;
    }
    if (blockType === "table") {
        newContent = "";
        extraData.tableData = {
            headers: ["Faction / Entity", "Ruler", "Alignment"],
            rows: [
                ["The Sunlit Order", "High Priest", "Lawful Good"],
                ["Shadow Syndicate", "Unknown", "Chaotic Neutral"]
            ]
        };
    }
    if (blockType === "info") newContent = "<h3>FACTION SUMMARY</h3><p>Details about forces & rulers...</p>";
    if (blockType === "note") newContent = "<p><em>Note: Secret DM lore entry.</em></p>";
    if (blockType === "image") {
        newContent = "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=800";
        extraData.layout = "center"; 
        extraData.caption = "Optional lore illustration caption...";
    }

    newBlocks.push({ id: "b_" + Date.now(), type: blockType, content: newContent, ...extraData });

    page.blocks = newBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: newBlocks });
    window.showToast(`Added ${blockType.toUpperCase()}`);
};

window.changeIconClass = async (pageId, blockId) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const currentBlock = page.blocks.find(b => b.id === blockId);
    const newIcon = prompt("Enter FontAwesome class:", currentBlock?.content || "fa-solid fa-dragon");
    if (!newIcon) return;

    const updatedBlocks = page.blocks.map(b => b.id === blockId ? { ...b, content: newIcon } : b);
    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast("Icon updated");
};

window.changeCustomHeadingIcon = async (pageId, blockId) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const currentBlock = page.blocks.find(b => b.id === blockId);
    const newIcon = prompt("Enter FontAwesome class for heading icon:", currentBlock?.iconClass || "fa-solid fa-dragon");
    if (!newIcon) return;

    const updatedBlocks = page.blocks.map(b => b.id === blockId ? { ...b, iconClass: newIcon } : b);
    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast("Heading icon updated");
};

window.updateImageLayout = async (pageId, blockId, newLayout) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const updatedBlocks = page.blocks.map(b => b.id === blockId ? { ...b, layout: newLayout } : b);
    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast(`Image layout updated`);
};

window.deleteBlock = async (pageId, blockId) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const updatedBlocks = page.blocks.filter(b => b.id !== blockId);
    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast("Block removed");
};

window.handleBlockDragStart = (e, bIndex) => {
    draggedBlockIndex = bIndex;
    e.dataTransfer.effectAllowed = "move";
    e.currentTarget.classList.add("block-dragging");
};

window.handleBlockDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const target = e.currentTarget;
    target.classList.add("block-drop-target");
};

window.handleBlockDragLeave = (e) => {
    e.currentTarget.classList.remove("block-drop-target");
};

window.handleBlockDrop = async (e, dropIndex) => {
    e.preventDefault();
    e.currentTarget.classList.remove("block-drop-target");
    
    if (draggedBlockIndex === null || draggedBlockIndex === dropIndex) return;

    window.readLiveDOMIntoState();
    const page = window.aeonState.pages[window.aeonState.activePageIndex];
    if (!page) return;

    const blocks = [...page.blocks];
    const [movedBlock] = blocks.splice(draggedBlockIndex, 1);
    blocks.splice(dropIndex, 0, movedBlock);

    page.blocks = blocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, page.id), { blocks });
    draggedBlockIndex = null;
    window.showToast("Block reordered");
};

window.handleBlockDragEnd = (e) => {
    e.currentTarget.classList.remove("block-dragging");
    draggedBlockIndex = null;
};

window.movePage = async (fromIndex, toIndex) => {
    if (toIndex < 0 || toIndex >= window.aeonState.pages.length || fromIndex === toIndex) return;

    window.readLiveDOMIntoState();
    const reorderedPages = [...window.aeonState.pages];
    const [movedPage] = reorderedPages.splice(fromIndex, 1);
    reorderedPages.splice(toIndex, 0, movedPage);

    const batch = writeBatch(db);
    reorderedPages.forEach((pg, idx) => {
        const ref = doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pg.id);
        batch.update(ref, { order: idx });
    });

    await batch.commit();

    window.aeonState.activePageIndex = toIndex;
    window.showToast(`Moved Page ${fromIndex + 1} to Page ${toIndex + 1}`);
};

window.swapPagesPrompt = async (currentIndex) => {
    const total = window.aeonState.pages.length;
    const targetInput = prompt(`Move current Page ${currentIndex + 1} to which page number? (1 - ${total})`);
    if (!targetInput) return;

    const targetNum = parseInt(targetInput, 10);
    if (isNaN(targetNum) || targetNum < 1 || targetNum > total) {
        alert("Invalid page number.");
        return;
    }

    const targetIndex = targetNum - 1;
    await window.movePage(currentIndex, targetIndex);
};

window.handleDragStart = (e, index) => {
    draggedPageIndex = index;
    e.dataTransfer.effectAllowed = "move";
    e.target.classList.add("dragging");
};

window.handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
};

window.handleDrop = async (e, dropIndex) => {
    e.preventDefault();
    if (draggedPageIndex !== null && draggedPageIndex !== dropIndex) {
        await window.movePage(draggedPageIndex, dropIndex);
    }
    draggedPageIndex = null;
};

window.handleDragEnd = (e) => {
    e.target.classList.remove("dragging");
    draggedPageIndex = null;
};

window.renderSidebarTOC = () => {
    const nav = document.getElementById("toc-list");
    if (!nav) return;

    nav.innerHTML = window.aeonState.pages.map((p, idx) => {
        const titleBlock = p.blocks?.find(b => b.type === "heading" || b.type === "cover-title" || b.type === "custom-heading");
        const title = titleBlock ? titleBlock.content.replace(/<[^>]*>?/gm, "") : p.pageTitle || `Page ${idx + 1}`;
        const isActive = idx === window.aeonState.activePageIndex;

        return `
            <div class="toc-item ${isActive ? 'active' : ''}" 
                 draggable="true" 
                 ondragstart="window.handleDragStart(event, ${idx})"
                 ondragover="window.handleDragOver(event)"
                 ondrop="window.handleDrop(event, ${idx})"
                 ondragend="window.handleDragEnd(event)">
                <span class="toc-drag-handle" title="Drag to reorder"><i class="fa-solid fa-grip-vertical"></i></span>
                <span class="toc-page-num" onclick="window.goToPage(${idx})">${idx + 1}</span>
                <span class="toc-title" onclick="window.goToPage(${idx})">${title}</span>
                <div class="toc-order-controls">
                    <button onclick="event.stopPropagation(); window.movePage(${idx}, ${idx - 1})" ${idx === 0 ? 'disabled' : ''} title="Move Up"><i class="fa-solid fa-chevron-up"></i></button>
                    <button onclick="event.stopPropagation(); window.movePage(${idx}, ${idx + 1})" ${idx === window.aeonState.pages.length - 1 ? 'disabled' : ''} title="Move Down"><i class="fa-solid fa-chevron-down"></i></button>
                </div>
            </div>
        `;
    }).join("");
};

window.renderBook = () => {
    window.renderSidebarTOC();
    const container = document.getElementById("book-canvas");
    if (!container) return;

    if (window.aeonState.pages.length === 0) {
        container.innerHTML = emptyBookHTML("Your World Lore is Empty", activeRole === "dm", `<button onclick="window.addNewPage('cover')">a cover</button><button onclick="window.addNewPage('2-column')">a chapter page</button>`);
        return;
    }

    const page = window.aeonState.pages[window.aeonState.activePageIndex];
    if (!page) return;

    const isDM = activeRole === "dm";
    document.body.classList.toggle("is-dm", isDM);
    const layout = page.layout || "2-column";

    let pageContentHTML = "";

    if (layout === "cover") {
        const titleBlock = page.blocks.find(b => b.type === "cover-title") || { id: "ct", content: "WORLD LORE" };
        const bannerBlock = page.blocks.find(b => b.type === "cover-banner") || { id: "cb", content: "CHRONICLES OF THE KNOWN REALM" };
        const subtitleBlock = page.blocks.find(b => b.type === "cover-subtitle") || { id: "cs", content: "AN ARCHIVAL COMPENDIUM OF HISTORIES, KINGDOMS, AND ANCIENT MYTHS" };
        const artBlock = page.blocks.find(b => b.type === "cover-image") || { id: "ci", content: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1200" };

        const dmUploadControls = isDM ? `
            <div class="cover-art-dm-controls">
                <button class="cover-control-btn" onclick="
                    const url = prompt('Paste Image URL:', '${artBlock.content}');
                    if(url) {
                        document.getElementById('cover-img-element-${page.id}').src = url;
                        window.scheduleAutoSave();
                    }">
                    <i class="fa-solid fa-link mr-1"></i> Paste Image URL
                </button>
                <label class="cover-control-btn cursor-pointer">
                    <i class="fa-solid fa-upload mr-1"></i> Upload Image
                    <input type="file" accept="image/*" class="hidden" onchange="
                        const file = this.files[0];
                        if(file) {
                            const reader = new FileReader();
                            reader.onload = (e) => {
                                document.getElementById('cover-img-element-${page.id}').src = e.target.result;
                                window.scheduleAutoSave();
                            };
                            reader.readAsDataURL(file);
                        }
                    " />
                </label>
            </div>
        ` : '';

        pageContentHTML = `
            <div class="dnd-hardcover-wrapper" id="page-view-${page.id}">
                <div class="dnd-cover-bg-art-container">
                    <img src="${artBlock.content}" class="dnd-cover-bg-art" data-block-id="${artBlock.id}" data-block-type="cover-image" id="cover-img-element-${page.id}" />
                </div>
                
                ${dmUploadControls}

                <div class="dnd-cover-header">
                    <h1 class="dnd-cover-main-title dm-editable" 
                        data-block-id="${titleBlock.id}" 
                        data-block-type="cover-title" 
                        contenteditable="${isDM}" 
                        onpaste="window.handleCleanPaste(event)"
                        oninput="window.scheduleAutoSave()">${titleBlock.content}</h1>
                    <div class="dnd-red-slash-line"></div>
                </div>

                <div class="dnd-cover-footer">
                    <div class="dnd-banner-ribbon">
                        <span class="dnd-banner-text dm-editable" 
                              data-block-id="${bannerBlock.id}" 
                              data-block-type="cover-banner" 
                              contenteditable="${isDM}" 
                              onpaste="window.handleCleanPaste(event)"
                              oninput="window.scheduleAutoSave()">${bannerBlock.content}</span>
                    </div>
                    <p class="dnd-cover-subtext dm-editable" 
                       data-block-id="${subtitleBlock.id}" 
                       data-block-type="cover-subtitle" 
                       contenteditable="${isDM}" 
                       onpaste="window.handleCleanPaste(event)"
                       oninput="window.scheduleAutoSave()">${subtitleBlock.content}</p>
                </div>
            </div>
        `;
    }
    else if (layout === "inner-title") {
        const titleBlock = page.blocks.find(b => b.type === "cover-title") || { id: "it", content: "WORLD LORE" };
        const artBlock = page.blocks.find(b => b.type === "image") || { id: "ia", content: "https://images.unsplash.com/photo-1578632767115-351597cf2477?q=80&w=800" };

        const artBtn = isDM ? `<button class="img-change-btn" onclick="const url=prompt('Enter Art URL:', '${artBlock.content}'); if(url){ this.previousElementSibling.src=url; window.scheduleAutoSave();}">Change Art</button>` : '';

        pageContentHTML = `
            <div class="phb-page phb-inner-title-page" data-folio="${window.aeonState.activePageIndex + 1}" id="page-view-${page.id}">
                <h1 class="phb-inner-main-title dm-editable" data-block-id="${titleBlock.id}" data-block-type="cover-title" contenteditable="${isDM}" onpaste="window.handleCleanPaste(event)" oninput="window.scheduleAutoSave()">${titleBlock.content}</h1>
                <div class="phb-header-divider"></div>
                
                <div class="phb-vignette-wrapper">
                    <img src="${artBlock.content}" class="phb-vignette-art" data-block-id="${artBlock.id}" data-block-type="image" />
                    ${artBtn}
                </div>
            </div>
        `;
    } 
    else if (layout === "full-image") {
        const artBlock = page.blocks.find(b => b.type === "full-art" || b.type === "image") || { id: "fa", content: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1200" };
        const overlayControls = isDM ? `
            <div class="full-art-overlay">
                <button onclick="const url=prompt('Enter Full Image URL:', '${artBlock.content}'); if(url){ this.parentElement.previousElementSibling.src=url; window.scheduleAutoSave();}" class="phb-btn-primary">Change Image</button>
            </div>
        ` : '';

        pageContentHTML = `
            <div class="phb-page phb-full-art-page" data-folio="${window.aeonState.activePageIndex + 1}" id="page-view-${page.id}">
                <img src="${artBlock.content}" class="phb-full-page-img" data-block-id="${artBlock.id}" data-block-type="full-art" />
                ${overlayControls}
            </div>
        `;
    } 
    else {
        const generatedBlocksHTML = (page.blocks || []).map((b, bIdx) => {
            let blockHTML = "";
            const alignClass = b.alignMode === "left" ? "block-align-left" : b.alignMode === "right" ? "block-align-right" : "block-align-center";
            const safeContent = b.content !== undefined ? b.content : "";

            if (b.type === "heading") {
                blockHTML = `<h2 class="phb-h2 dm-editable" data-block-id="${b.id}" data-block-type="heading" contenteditable="${isDM}" onpaste="window.handleCleanPaste(event)" oninput="window.scheduleAutoSave()">${safeContent}</h2>`;
            } else if (b.type === "subheading") {
                blockHTML = `<h3 class="phb-h3 dm-editable" data-block-id="${b.id}" data-block-type="subheading" contenteditable="${isDM}" onpaste="window.handleCleanPaste(event)" oninput="window.scheduleAutoSave()">${safeContent}</h3>`;
            } else if (b.type === "custom-heading") {
                const iconClass = b.iconClass || "fa-solid fa-dragon";
                const btnHTML = isDM ? `<button class="heading-icon-btn" onclick="window.changeCustomHeadingIcon('${page.id}', '${b.id}')" title="Change Icon"><i class="fa-solid fa-pen"></i> Icon</button>` : '';
                blockHTML = `
                    <div class="phb-custom-heading-wrapper">
                        <h2 class="phb-custom-h2">
                            <i class="${iconClass} phb-custom-h2-icon"></i>
                            <span class="dm-editable" data-block-id="${b.id}" data-block-type="custom-heading" contenteditable="${isDM}" onpaste="window.handleCleanPaste(event)" oninput="window.scheduleAutoSave()">${safeContent}</span>
                        </h2>
                        ${btnHTML}
                    </div>
                `;
            } else if (b.type === "icon") {
                const iClass = safeContent || 'fa-solid fa-dragon';
                const btnHTML = isDM ? `<button class="heading-icon-btn mt-1" onclick="window.changeIconClass('${page.id}', '${b.id}')"><i class="fa-solid fa-pen"></i> Change Icon</button>` : '';
                blockHTML = `
                    <div class="phb-standalone-icon-box">
                        <i class="${iClass} phb-large-icon" data-block-id="${b.id}" data-block-type="icon"></i>
                        ${btnHTML}
                    </div>
                `;
            } else if (b.type === "table") {
                const tableData = b.tableData || { headers: ["Column 1", "Column 2"], rows: [["Value 1", "Value 2"]] };
                
                let theadStr = "";
                tableData.headers.forEach(h => {
                    theadStr += `<th contenteditable="${isDM}" oninput="window.scheduleAutoSave()">${h}</th>`;
                });

                let tbodyStr = "";
                tableData.rows.forEach(row => {
                    tbodyStr += "<tr>";
                    row.forEach(cell => {
                        tbodyStr += `<td contenteditable="${isDM}" oninput="window.scheduleAutoSave()">${cell}</td>`;
                    });
                    tbodyStr += "</tr>";
                });

                const controlsHTML = isDM ? `
                    <div class="table-ctrl-bar">
                        <button class="tbl-ctrl-btn" onclick="window.addTableRow('${page.id}', '${b.id}')">+ Row</button>
                        <button class="tbl-ctrl-btn" onclick="window.deleteTableRow('${page.id}', '${b.id}')">- Row</button>
                        <button class="tbl-ctrl-btn" onclick="window.addTableColumn('${page.id}', '${b.id}')">+ Col</button>
                        <button class="tbl-ctrl-btn" onclick="window.deleteTableColumn('${page.id}', '${b.id}')">- Col</button>
                    </div>
                ` : '';

                blockHTML = `
                    <div class="phb-table-wrapper" data-block-id="${b.id}" data-block-type="table">
                        <table class="phb-table">
                            <thead>
                                <tr>${theadStr}</tr>
                            </thead>
                            <tbody>
                                ${tbodyStr}
                            </tbody>
                        </table>
                        ${controlsHTML}
                    </div>
                `;
            } else if (b.type === "info") {
                blockHTML = `<div class="phb-stat-block dm-editable" data-block-id="${b.id}" data-block-type="info" contenteditable="${isDM}" onpaste="window.handleCleanPaste(event)" oninput="window.scheduleAutoSave()">${safeContent}</div>`;
            } else if (b.type === "note") {
                blockHTML = `<div class="phb-sidebar-box dm-editable" data-block-id="${b.id}" data-block-type="note" contenteditable="${isDM}" onpaste="window.handleCleanPaste(event)" oninput="window.scheduleAutoSave()">${safeContent}</div>`;
            } else if (b.type === "image") {
    const imgLayout = b.layout || "center"; 
    const imgWidth = b.width || "100%";
    const captionText = b.caption !== undefined ? b.caption : "Optional art caption here...";
    
    const controlsHTML = isDM ? `
        <div class="img-control-bar">
            <button class="img-ctrl-btn" onclick="window.promptChangeImageUrl('${page.id}', '${b.id}')"><i class="fa-solid fa-link"></i> URL</button>
            <button class="img-ctrl-btn" onclick="window.promptEditCaption('${page.id}', '${b.id}')"><i class="fa-solid fa-pen-to-square"></i> Caption</button>
            
            <!-- RESIZE CONTROL -->
            <div class="flex items-center gap-1 bg-[#22150c] border border-[#c5a059] px-2 py-0.5 rounded text-[10px]">
                <i class="fa-solid fa-arrows-left-right text-[#f3e5ab]"></i>
                <input type="range" min="20" max="100" value="${parseInt(imgWidth)}" 
                       class="w-16 h-1 bg-amber-900 rounded appearance-none cursor-pointer"
                       onchange="window.updateImageWidth('${page.id}', '${b.id}', this.value + '%')" />
                <span class="text-[#f3e5ab] font-mono">${imgWidth}</span>
            </div>

            <!-- LAYOUT / FLOAT CONTROL -->
            <select class="img-layout-select" onchange="window.updateImageLayout('${page.id}', '${b.id}', this.value)">
                <option value="center" ${imgLayout === 'center' ? 'selected' : ''}>Standard Inline</option>
                <option value="float-left" ${imgLayout === 'float-left' ? 'selected' : ''}>Slide / Float Left</option>
                <option value="float-right" ${imgLayout === 'float-right' ? 'selected' : ''}>Slide / Float Right</option>
                <option value="full-width" ${imgLayout === 'full-width' ? 'selected' : ''}>Span Both Columns</option>
            </select>
        </div>
    ` : '';

    blockHTML = `
        <div class="phb-art-frame img-layout-${imgLayout}" style="max-width: ${imgWidth}; margin-left: auto; margin-right: auto;">
            <img src="${safeContent}" class="phb-inline-img" data-block-id="${b.id}" data-block-type="image" style="width: 100%; height: auto;" />
            <p class="phb-img-caption dm-editable" 
               contenteditable="${isDM}" 
               onpaste="window.handleCleanPaste(event)" 
               oninput="window.scheduleAutoSave()">${captionText}</p>
            ${controlsHTML}
        </div>`;
            } else {
                blockHTML = `<div class="phb-text-block dm-editable" data-block-id="${b.id}" data-block-type="text" contenteditable="${isDM}" onpaste="window.handleCleanPaste(event)" oninput="window.scheduleAutoSave()">${safeContent}</div>`;
            }

            const dmWrapperControls = isDM ? `
                <span class="block-drag-grip" title="Grab & Drag Block"><i class="fa-solid fa-grip-vertical"></i></span>
                <div class="block-omni-controls">
                    <button onclick="window.moveBlockDirection('${page.id}', '${b.id}', 'up')" title="Move Above"><i class="fa-solid fa-arrow-up"></i></button>
                    <button onclick="window.moveBlockDirection('${page.id}', '${b.id}', 'down')" title="Move Below"><i class="fa-solid fa-arrow-down"></i></button>
                    <button onclick="window.moveBlockDirection('${page.id}', '${b.id}', 'left')" title="Float Left"><i class="fa-solid fa-arrow-left"></i></button>
                    <button onclick="window.moveBlockDirection('${page.id}', '${b.id}', 'right')" title="Float Right"><i class="fa-solid fa-arrow-right"></i></button>
                    <button onclick="window.moveBlockDirection('${page.id}', '${b.id}', 'center')" title="Reset Inline"><i class="fa-solid fa-align-justify"></i></button>
                </div>
                <button class="block-del-btn" onclick="window.deleteBlock('${page.id}', '${b.id}')"><i class="fa-solid fa-xmark"></i></button>
            ` : '';

            return `
                <div class="phb-block-wrapper group ${alignClass}" 
                     draggable="${isDM}"
                     ondragstart="window.handleBlockDragStart(event, ${bIdx})"
                     ondragover="window.handleBlockDragOver(event)"
                     ondragleave="window.handleBlockDragLeave(event)"
                     ondrop="window.handleBlockDrop(event, ${bIdx})"
                     ondragend="window.handleBlockDragEnd(event)">
                    ${dmWrapperControls}
                    ${blockHTML}
                </div>
            `;
        }).join('');

        const wrapperClass = layout === '1-column' ? 'phb-single-col' : 'phb-double-col';
        pageContentHTML = `
            <div class="phb-page ${wrapperClass}" data-folio="${window.aeonState.activePageIndex + 1}" id="page-view-${page.id}">
                ${generatedBlocksHTML}
            </div>
        `;
    }

    const dmToolbarHTML = isDM ? `
        <div class="page-dm-toolbar">
            <div class="toolbar-group">
                <span class="toolbar-group-title"><i class="fa-solid fa-table-columns"></i> Layout</span>
                <select onchange="window.changePageLayout('${page.id}', this.value)" class="phb-select">
                    <option value="cover" ${layout === 'cover' ? 'selected' : ''}>Hardcover Front</option>
                    <option value="inner-title" ${layout === 'inner-title' ? 'selected' : ''}>Inner Title Page</option>
                    <option value="2-column" ${layout === '2-column' ? 'selected' : ''}>2 Columns (Standard)</option>
                    <option value="1-column" ${layout === '1-column' ? 'selected' : ''}>1 Column</option>
                    <option value="full-image" ${layout === 'full-image' ? 'selected' : ''}>Full Art Page</option>
                </select>
            </div>

            ${(layout === '1-column' || layout === '2-column') ? `
                <div class="toolbar-group">
                    <span class="toolbar-group-title"><i class="fa-solid fa-heading"></i> Headings</span>
                    <div class="toolbar-subgroup">
                        <button onclick="window.addBlockToPage('${page.id}', 'heading')" class="toolbar-btn" title="Add Main Heading">+ H1</button>
                        <button onclick="window.addBlockToPage('${page.id}', 'subheading')" class="toolbar-btn" title="Add Subheading">+ H2</button>
                        <button onclick="window.addBlockToPage('${page.id}', 'custom-heading')" class="toolbar-btn" title="Add Heading with Icon">+ Icon Heading</button>
                    </div>
                </div>

                <div class="toolbar-group">
                    <span class="toolbar-group-title"><i class="fa-solid fa-align-left"></i> Content</span>
                    <div class="toolbar-subgroup">
                        <button onclick="window.addBlockToPage('${page.id}', 'text')" class="toolbar-btn">+ Text</button>
                        <button onclick="window.addBlockToPage('${page.id}', 'table')" class="toolbar-btn">+ Table</button>
                        <button onclick="window.addBlockToPage('${page.id}', 'note')" class="toolbar-btn">+ Sidebar</button>
                        <button onclick="window.addBlockToPage('${page.id}', 'info')" class="toolbar-btn">+ Stat Box</button>
                    </div>
                </div>

                <div class="toolbar-group">
                    <span class="toolbar-group-title"><i class="fa-solid fa-icons"></i> Media</span>
                    <div class="toolbar-subgroup">
                        <button onclick="window.addBlockToPage('${page.id}', 'image')" class="toolbar-btn">+ Art Image</button>
                        <button onclick="window.addBlockToPage('${page.id}', 'icon')" class="toolbar-btn">+ Icon</button>
                    </div>
                </div>
            ` : ''}

            <div class="toolbar-group ml-auto">
                <span class="toolbar-group-title"><i class="fa-solid fa-sliders"></i> Actions</span>
                <div class="toolbar-subgroup">
                    <button onclick="window.syncCurrentPage()" class="toolbar-btn sync-btn"><i class="fa-solid fa-arrows-rotate mr-1"></i> Sync Tome</button>
                    <button onclick="window.swapPagesPrompt(${window.aeonState.activePageIndex})" class="toolbar-btn"><i class="fa-solid fa-arrow-right-arrow-left mr-1"></i> Switch Page</button>
                    <button onclick="window.deleteCurrentPage('${page.id}')" class="phb-btn-danger"><i class="fa-solid fa-trash mr-1"></i> Delete Page</button>
                </div>
            </div>
        </div>
    ` : '';

    container.innerHTML = `
        <div class="book-page-wrapper">
            ${dmToolbarHTML}
            ${pageContentHTML}
            <div class="page-footer-nav">
                <button onclick="window.goToPage(${window.aeonState.activePageIndex - 1})" ${window.aeonState.activePageIndex === 0 ? 'disabled' : ''} class="phb-nav-btn">← Previous Page</button>
                <span class="page-number-display">Page ${window.aeonState.activePageIndex + 1} of ${window.aeonState.pages.length}</span>
                <button onclick="window.goToPage(${window.aeonState.activePageIndex + 1})" ${window.aeonState.activePageIndex === window.aeonState.pages.length - 1 ? 'disabled' : ''} class="phb-nav-btn">Next Page →</button>
            </div>
        </div>
    `;
};

const initApp = () => {
    const loaderSafetyTimer = setTimeout(() => window.dismissLoader(), 2000);

    onAuthStateChanged(auth, async (user) => {
        try {
            const c = user && !user.isAnonymous ? await getDoc(doc(db, "campaigns", appId)) : null;
            const wasDM = activeRole === "dm";
            activeRole = (c && c.exists() && (c.data().dmId === user.uid || (c.data().coDmIds || []).includes(user.uid))) ? "dm" : "player";
            if (wasDM !== (activeRole === "dm") && window.aeonState?.pages?.length) window.renderBook?.();
        } catch (e) { activeRole = "player"; }
        onSnapshot(collection(db, "artifacts", appId, "public", "data", DB_COLLECTION), snap => {
            clearTimeout(loaderSafetyTimer);
            window.aeonState.pages = snap.docs.map(d => ({id: d.id, ...d.data()})).sort((a,b) => (a.order||0) - (b.order||0));
            
            if (isFirstLoad) {
                window.renderBook();
                window.dismissLoader();
                isFirstLoad = false;
            } else if (!window.aeonState.isDirty) {
                window.renderBook();
            }
        }, err => {
            console.error("Firestore Error:", err);
            window.dismissLoader();
        });
    });
};

window.returnToHandbook = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const currentAppId = urlParams.get("id") || urlParams.get("campaignId") || window.appId || "demo_campaign";

    if (currentAppId) {
        window.location.href = `handbook.html?id=${encodeURIComponent(currentAppId)}`;
    } else {
        window.location.href = "handbook.html";
    }
};

document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", initApp) : initApp();

window.updateImageWidth = async (pageId, blockId, newWidth) => {
    window.readLiveDOMIntoState();
    const page = window.aeonState.pages.find(p => p.id === pageId);
    if (!page) return;

    const updatedBlocks = page.blocks.map(b => b.id === blockId ? { ...b, width: newWidth } : b);
    page.blocks = updatedBlocks;
    window.renderBook();

    await updateDoc(doc(db, "artifacts", appId, "public", "data", DB_COLLECTION, pageId), { blocks: updatedBlocks });
    window.showToast("Image width updated");
};
window.loadStarter = async (btn) => {
    btn.disabled = true; btn.textContent = "Opening the book...";
    try { await loadStarterPages({ db, appId, collName: DB_COLLECTION, packKey: "worldLorePages", fs: { doc, collection, getDoc, writeBatch } }); }
    catch (e) { console.error(e); btn.disabled = false; btn.textContent = "Could not load. Try again"; }
};

window.importPdf = () => {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/pdf' });
    inp.onchange = async () => {
        const file = inp.files[0]; if (!file) return;
        const start = Math.max(-1, ...window.aeonState.pages.map(p => p.order || 0)) + 1;
        try {
            const n = await importPdfPages({ file, db, appId, collName: DB_COLLECTION, fs: { doc, collection, writeBatch }, startOrder: start,
                onProgress: (p, t) => window.showToast?.(`Reading PDF page ${p} of ${t}...`) });
            window.showToast?.(n ? `Imported ${n} pages.` : 'No readable text found. Scanned PDFs are not supported.');
        } catch (e) { console.error(e); window.showToast?.(e.message || 'Could not import that PDF.'); }
    };
    inp.click();
};
