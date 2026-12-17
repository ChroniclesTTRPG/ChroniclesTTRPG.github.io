/* js/tooltips.js */

/**
 * Creates and injects a styled Chronicles tooltip into a target container.
 * 
 * @param {string} targetElementId - The ID of the container element where the tooltip should go.
 * @param {string} type - 'help' for a red (?) or 'info' for a gold (i).
 * @param {string} text - The popup text to display on hover.
 */
window.injectChroniclesTooltip = function(targetElementId, type = 'help', text = 'Information.') {
    const container = document.getElementById(targetElementId);
    if (!container) {
        console.error(`[Tooltips] Cannot find container with ID: ${targetElementId}`);
        return;
    }

    const wrapper = document.createElement('span');
    wrapper.className = 'chronicles-tooltip-wrapper';

    const icon = document.createElement('span');
    icon.className = `chronicles-tooltip-icon icon-${type === 'info' ? 'info' : 'help'}`;
    icon.textContent = type === 'info' ? 'i' : '?';

    const tooltipContent = document.createElement('span');
    tooltipContent.className = 'chronicles-tooltip-content';
    tooltipContent.innerHTML = text; // innerHTML allows bolding/italics inside tooltips

    wrapper.appendChild(icon);
    wrapper.appendChild(tooltipContent);
    
    container.appendChild(wrapper);
};

/**
 * Auto-initializes static tooltips placed manually in HTML.
 * Give an empty span the class "auto-tooltip", and dataset attributes:
 * data-type="help|info" and data-text="Your popup text".
 */
window.initStaticTooltips = function() {
    const elements = document.querySelectorAll('.auto-tooltip');
    elements.forEach(el => {
        const type = el.dataset.type || 'help';
        const text = el.dataset.text || 'Information';
        
        el.className = 'chronicles-tooltip-wrapper';
        el.innerHTML = `
            <span class="chronicles-tooltip-icon icon-${type}">${type === 'info' ? 'i' : '?'}</span>
            <span class="chronicles-tooltip-content">${text}</span>
        `;
    });
};

document.addEventListener('DOMContentLoaded', window.initStaticTooltips);