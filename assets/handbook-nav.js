/* ==========================================================================
   Chronicles — shared Handbook drop-down
   Include on every campaign page (classic <script>, after navigation.js).
   Finds the plain "Handbook" nav link and swaps it for the same drop-down
   Gear & Artifacts has: Introduction, Artifacts, Library, Lineages,
   Backgrounds, Vocations, Landmarks, Script Codex.
   Custom names a DM sets (Terminology) are cached per campaign so every
   page shows them, not just the page where they were saved.
   ========================================================================== */
(function () {
    'use strict';

    var ITEMS = [
        { key: 'story',        page: 'story.html',         icon: 'fa-book-open',          label: 'Table of Contents' },
        { key: 'handbook',     page: 'handbook.html',       icon: 'fa-book',               label: 'Introduction' },
        { key: 'artifacts',    page: 'gear_artifacts.html', icon: 'fa-shield-halved',      label: 'Artifacts' },
        { key: 'archive',      page: 'archive.html',        icon: 'fa-vault',              label: 'Library' },
        { key: 'lineages',     page: 'lineages.html',       icon: 'fa-dna',                label: 'Lineages' },
        { key: 'backgrounds',  page: 'backgrounds.html',    icon: 'fa-scroll',             label: 'Backgrounds' },
        { key: 'vocations',    page: 'vocations.html',      icon: 'fa-user-ninja',         label: 'Vocations' },
        { key: 'landmarks',    page: 'landmarks.html',      icon: 'fa-map-location-dot',   label: 'Landmarks' },
        { key: 'script_codex', page: 'script_codex.html',   icon: 'fa-wand-magic-sparkles',label: 'Script Codex', divider: true },
        { key: 'search',       page: 'search.html',         icon: 'fa-magnifying-glass',   label: 'Search' },
        { key: 'workshop',     page: 'workshop.html',       icon: 'fa-hammer',             label: 'Workshop' }
    ];

    var appId = new URLSearchParams(location.search).get('id') || new URLSearchParams(location.search).get('campaignId') || 'demo_campaign';
    var CACHE_KEY = 'chr_terms_' + appId;
    var here = location.pathname.split('/').pop() || '';

    function go(page) {
        if (typeof window.routeTo === 'function') return window.routeTo(page);
        location.href = page + '?id=' + encodeURIComponent(appId);
    }
    function readCache() { try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch (e) { return {}; } }

    function applyTerms(terms, persist) {
        terms = terms || {};
        if (persist) { try { localStorage.setItem(CACHE_KEY, JSON.stringify(terms)); } catch (e) {} }
        ITEMS.forEach(function (it) {
            var el = document.getElementById('nav-term-' + it.key);
            if (el) el.textContent = terms[it.key] || it.label;
        });
    }

    function build(oldLink) {
        var wrap = document.createElement('div');
        wrap.className = 'nav-dropdown-container relative';
        wrap.id = 'handbook-dropdown-container';

        var inSection = ITEMS.some(function (it) { return it.page === here; });
        var toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'nav-link flex items-center gap-1.5 outline-none' + (inSection ? ' active' : '');
        toggle.setAttribute('aria-haspopup', 'true');
        toggle.setAttribute('aria-expanded', 'false');
        if (oldLink.id) toggle.id = oldLink.id;                       // keep ids other scripts rely on
        toggle.innerHTML = '<span>' + (oldLink.textContent.trim() || 'Handbook') + '</span> <i class="fa-solid fa-chevron-down text-[9px] opacity-70"></i>';

        var menu = document.createElement('div');
        menu.id = 'handbook-dropdown-menu';
        menu.className = 'nav-dropdown-menu';
        menu.setAttribute('role', 'menu');

        ITEMS.forEach(function (it) {
            var a = document.createElement('a');
            a.href = it.page + '?id=' + encodeURIComponent(appId);
            a.setAttribute('role', 'menuitem');
            a.className = 'dropdown-item' + (it.divider ? ' border-t border-gold/20 mt-1 pt-2' : '') + (it.page === here ? ' current' : '');
            a.innerHTML = '<i class="fa-solid ' + it.icon + ' w-5 text-gold"></i> <span id="nav-term-' + it.key + '">' + it.label + '</span>';
            a.addEventListener('click', function (e) { e.preventDefault(); go(it.page); });
            menu.appendChild(a);
        });

        toggle.addEventListener('click', function (e) {
            e.preventDefault(); e.stopPropagation();
            var open = wrap.classList.toggle('open');
            toggle.setAttribute('aria-expanded', String(open));
        });
        document.addEventListener('click', function (e) {
            if (!wrap.contains(e.target)) { wrap.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') { wrap.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }
        });

        wrap.appendChild(toggle);
        wrap.appendChild(menu);
        oldLink.replaceWith(wrap);
    }

    function init() {
        if (document.getElementById('handbook-dropdown-menu') && document.getElementById('handbook-dropdown-container')?.querySelector('.nav-link')?.dataset.chrShared) return;
        var links = Array.prototype.filter.call(document.querySelectorAll('nav a, #main-nav a'), function (a) {
            var oc = a.getAttribute('onclick') || '', dr = a.getAttribute('data-route') || '';
            return /^handbook$/i.test(a.textContent.trim()) && (oc.indexOf('handbook.html') > -1 || dr === 'handbook.html');
        });
        links.forEach(build);
        // Gear & Artifacts ships its own copy of this menu — just make it behave the same way.
        var existing = document.getElementById('handbook-dropdown-container');
        if (existing && !links.length) {
            var btn = existing.querySelector('button.nav-link');
            if (btn) {
                btn.removeAttribute('onclick');
                btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); existing.classList.toggle('open'); });
                document.addEventListener('click', function (e) { if (!existing.contains(e.target)) existing.classList.remove('open'); });
                if (ITEMS.some(function (it) { return it.page === here; })) btn.classList.add('active');
                existing.querySelectorAll('.dropdown-item').forEach(function (a) {
                    var m = (a.getAttribute('onclick') || '').match(/routeTo\('([^']+)'\)/);
                    if (m && m[1] === here) a.classList.add('current');
                });
            }
        }
        applyTerms(readCache(), false);
    }

    window.chrNav = { applyTerms: function (t) { applyTerms(t, true); } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
