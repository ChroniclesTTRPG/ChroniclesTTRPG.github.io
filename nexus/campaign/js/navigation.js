// Universal Navigation Router for All Pages

// 1. Extract Campaign ID
const urlParams = new URLSearchParams(window.location.search);
window.appId = urlParams.get('id') || urlParams.get('campaignId');

const isPreviewEnv = window.location.href.startsWith('blob:') || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
if (!window.appId && isPreviewEnv) {
    window.appId = "demo_campaign";
}

// 2. Helper function to get exact URL path to nexus.html from ANY page depth
function getNexusUrl() {
    const parts = window.location.pathname.split('/');
    // Find the index of 'nexus' in the current URL path
    const nexusIndex = parts.indexOf('nexus');

    if (nexusIndex !== -1) {
        // Reconstruct path up to /nexus/ and append nexus.html
        const rootPath = parts.slice(0, nexusIndex + 1).join('/');
        return `${window.location.origin}${rootPath}/nexus.html`;
    }
    
    // Fallback if accessed from root
    return `${window.location.origin}/nexus/nexus.html`;
}

// 3. Global Route Handler
window.routeTo = function(targetPage) {
    // Handle Nexus Hub Navigation
    if (targetPage === 'nexus.html' || targetPage === 'campaigns.html' || targetPage === 'nexus') {
        window.location.href = getNexusUrl();
        return;
    }

    if (!window.appId) {
        if (window.showToast) window.showToast("Campaign ID missing. Cannot navigate.");
        else alert("Campaign ID missing. Cannot navigate.");
        return;
    }

    const cleanPage = targetPage.replace(/^\/+/, '');
    
    // If currently inside /nexus/campaign/, stay in same folder
    if (window.location.pathname.includes('/nexus/campaign/')) {
        window.location.href = `${cleanPage}?id=${window.appId}`;
    } else {
        // From /nexus/ or root, enter /campaign/
        window.location.href = `campaign/${cleanPage}?id=${window.appId}`;
    }
};

// 4. Intercept ALL "Nexus" links/buttons on EVERY page automatically
document.addEventListener("DOMContentLoaded", () => {
    // Intercept clicks on any button or anchor tag that contains the text "Nexus" or "campaigns.html"
    document.addEventListener('click', (e) => {
        const target = e.target.closest('button, a');
        if (!target) return;

        const text = target.textContent.trim().toLowerCase();
        const onclickAttr = target.getAttribute('onclick') || '';

        if (text.includes('nexus') || onclickAttr.includes('nexus.html') || onclickAttr.includes('campaigns.html')) {
            e.preventDefault();
            e.stopPropagation();
            window.location.href = getNexusUrl();
        }
    }, true); // Use capture phase to override inline onclick handlers
});