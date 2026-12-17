/* ==========================================================================
   Chronicles — shared nav groups (classic script, load after handbook-nav.js)
   Party    ▾  Party · Companions
   Backpack ▾  Backpack · Calendar · Maps · Inkarnate (external)
   Reuses the same .nav-dropdown-* styles as the Handbook menu.
   ========================================================================== */
(function () {
    'use strict';
    var qs = new URLSearchParams(location.search);
    var appId = qs.get('id') || qs.get('campaignId') || 'demo_campaign';
    var here = location.pathname.split('/').pop() || '';
    var scriptSrc = (document.currentScript && document.currentScript.src) || '';

    var GROUPS = {
        party: { label: 'Party', pages: ['characters.html', 'companions.html'], items: [
            { page: 'characters.html', icon: 'fa-users', label: 'Party' },
            { page: 'companions.html', icon: 'fa-paw', label: 'Companions' }
        ]},
        backpack: { label: 'Backpack', pages: ['backpack.html', 'maps.html'], items: [
            { page: 'backpack.html', icon: 'fa-sack-xmark', label: 'Backpack' },
            { action: 'calendar', icon: 'fa-calendar-days', label: 'Calendar' },
            { page: 'maps.html', icon: 'fa-map', label: 'Maps' },
            { href: 'https://inkarnate.com', icon: 'fa-pen-ruler', label: 'Inkarnate', note: 'Create a map', external: true, divider: true }
        ]}
    };

    function go(page) {
        if (typeof window.routeTo === 'function') return window.routeTo(page);
        location.href = page + '?id=' + encodeURIComponent(appId);
    }

    function openCalendar() {
        if (typeof window.openCalendarModal === 'function') return window.openCalendarModal(false);
        var url = scriptSrc ? new URL('../nexus/campaign/js/calendar.js', scriptSrc).href : 'js/calendar.js';
        if (!document.querySelector('link[href*="calendar.css"]')) {
            var l = document.createElement('link'); l.rel = 'stylesheet';
            l.href = scriptSrc ? new URL('../nexus/campaign/css/calendar.css', scriptSrc).href : 'css/calendar.css';
            document.head.appendChild(l);
        }
        import(url).then(function () {
            if (typeof window.openCalendarModal === 'function') window.openCalendarModal(false);
            else if (window.showToast) window.showToast('Calendar is unavailable right now.');
        }).catch(function () { if (window.showToast) window.showToast('Calendar is unavailable right now.'); });
    }

    function build(key, oldLink) {
        var g = GROUPS[key];
        var wrap = document.createElement('div');
        wrap.className = 'nav-dropdown-container relative';
        wrap.id = key + '-dropdown-container';
        var active = g.pages.indexOf(here) > -1;
        var toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'nav-link flex items-center gap-1.5 outline-none' + (active ? ' active' : '');
        toggle.setAttribute('aria-haspopup', 'true');
        toggle.setAttribute('aria-expanded', 'false');
        if (oldLink.id) toggle.id = oldLink.id;
        var termAttr = (oldLink.dataset && oldLink.dataset.term) ? ' class="dyn-term" data-term="' + oldLink.dataset.term + '"' : '';
        toggle.innerHTML = '<span' + termAttr + '>' + (oldLink.textContent.trim() || g.label) + '</span> <i class="fa-solid fa-chevron-down text-[9px] opacity-70"></i>';

        var menu = document.createElement('div');
        menu.className = 'nav-dropdown-menu';
        menu.setAttribute('role', 'menu');
        g.items.forEach(function (it) {
            var a = document.createElement('a');
            a.setAttribute('role', 'menuitem');
            a.className = 'dropdown-item' + (it.divider ? ' border-t border-gold/20 mt-1 pt-2' : '') + (it.page && it.page === here ? ' current' : '');
            a.innerHTML = '<i class="fa-solid ' + it.icon + ' w-5 text-gold"></i> <span>' + it.label + '</span>' +
                (it.note ? ' <small class="ml-1 opacity-60 normal-case tracking-normal font-serif italic text-[10px]">' + it.note + '</small>' : '') +
                (it.external ? ' <i class="fa-solid fa-arrow-up-right-from-square text-[9px] opacity-60 ml-auto pl-2"></i>' : '');
            if (it.external) {
                a.href = it.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
            } else if (it.action === 'calendar') {
                a.href = '#';
                a.addEventListener('click', function (e) { e.preventDefault(); wrap.classList.remove('open'); openCalendar(); });
            } else {
                a.href = it.page + '?id=' + encodeURIComponent(appId);
                a.addEventListener('click', function (e) { e.preventDefault(); if (it.page !== here) go(it.page); else wrap.classList.remove('open'); });
            }
            menu.appendChild(a);
        });

        toggle.addEventListener('click', function (e) {
            e.preventDefault(); e.stopPropagation();
            var open = wrap.classList.toggle('open');
            toggle.setAttribute('aria-expanded', String(open));
        });
        document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) { wrap.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); } });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') wrap.classList.remove('open'); });
        wrap.appendChild(toggle); wrap.appendChild(menu);
        oldLink.replaceWith(wrap);
    }

    function init() {
        var navs = document.querySelectorAll('#main-nav, nav');
        var seen = new Set();
        navs.forEach(function (nav) {
            if (seen.has(nav)) return; seen.add(nav);
            var links = Array.prototype.slice.call(nav.querySelectorAll('a'));
            var party = links.filter(function (a) { return /^party$/i.test(a.textContent.trim()); })[0];
            var pack = links.filter(function (a) { return /^backpack$/i.test(a.textContent.trim()); })[0];
            // Maps now lives inside the Backpack menu
            links.filter(function (a) { return /^maps$/i.test(a.textContent.trim()); }).forEach(function (a) { if (pack) a.remove(); });
            if (party && !party.closest('.nav-dropdown-container')) build('party', party);
            if (pack && !pack.closest('.nav-dropdown-container')) build('backpack', pack);
            // companions had its own top-level link; fold it into Party
            nav.querySelectorAll('a').forEach(function (a) { if (!a.closest('.nav-dropdown-container') && /^companions$/i.test(a.textContent.trim())) a.remove(); });
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
