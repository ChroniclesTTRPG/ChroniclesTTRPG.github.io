/* ==========================================================================
   Chronicles — shared client-side security layer (load FIRST on every page)

   1. chrSecurity.esc / safeUrl / sanitizeHtml helpers for page scripts.
   2. Safety net: any HTML string assigned via innerHTML / insertAdjacentHTML
      that contains script-capable markup (<script>, <iframe>, auto-firing
      on* handlers like onerror/onload/onmouseover, javascript: URLs…) is
      neutralised before it reaches the DOM. Clean strings are untouched, so
      normal pages behave exactly as before.
   3. Campaign id hardening: ?id= must look like a real Firestore id, so a
      crafted link can't walk the database path.
   4. Clickjacking guard and rel="noopener noreferrer" on new-tab links.

   This is defence-in-depth. The real access control is firestore.rules.
   ========================================================================== */
(function () {
    'use strict';

    // ---------- 1. helpers ----------
    var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }

    function safeUrl(u) {                       // allow http(s), blob:, data:image/*, and relative URLs
        u = String(u == null ? '' : u).trim();
        if (!u) return '';
        if (/^(https?:|blob:)/i.test(u)) return u;
        if (/^data:image\/(png|jpe?g|gif|webp|avif|bmp);/i.test(u)) return u;
        if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return '';        // any other scheme (javascript:, data:text/html, vbscript:…)
        return u;
    }

    var BAD_TAGS = 'script,iframe,frame,frameset,object,embed,applet,base,meta,link,noscript,template';
    var AUTO_EVENTS = /^on(error|load|abort|begin|end|repeat|mouse(over|enter|leave|move|out|down|up)|pointer\w*|focus\w*|blur|toggle|animation\w*|transition\w*|wheel|scroll|drag\w*|drop|touch\w*|beforeunload|unload|pageshow|pagehide|popstate|hashchange|message|storage|resize|copy|cut|paste|contextmenu|dblclick|select|invalid|search|play|playing|pause|ended|canplay\w*|loaded\w*|time\w*|volume\w*|seek\w*|waiting|stalled|suspend|progress|ratechange|durationchange|emptied|cuechange)$/i;
    var URL_ATTRS = /^(href|src|xlink:href|action|formaction|data|poster|background|srcset|ping)$/;
    var RISKY = /<\s*(script|iframe|frame|object|embed|applet|base|meta|link|svg[^>]*\son|math)\b|\son(error|load|abort|toggle|begin|focus\w*|blur|mouse\w*|pointer\w*|animation\w*|transition\w*|wheel|drag\w*|touch\w*|dblclick|contextmenu|select|scroll|play\w*|pause|ended|time\w*|copy|cut|paste|search)\s*=|javascript:|vbscript:|data:\s*text\/html|\ssrcdoc\s*=|\sformaction\s*=/i;

    var innerDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    var insertAdj = Element.prototype.insertAdjacentHTML;

    function neutralize(html, strictClicks) {
        var t = document.createElement('template');
        innerDesc.set.call(t, html);
        var root = t.content;
        root.querySelectorAll(BAD_TAGS).forEach(function (n) { n.remove(); });
        root.querySelectorAll('*').forEach(function (el) {
            Array.prototype.slice.call(el.attributes).forEach(function (a) {
                var name = a.name.toLowerCase(), val = a.value;
                if (name === 'srcdoc') return el.removeAttribute(a.name);
                if (name.indexOf('on') === 0 && (strictClicks || AUTO_EVENTS.test(name))) return el.removeAttribute(a.name);
                if (URL_ATTRS.test(name)) {
                    var v = val.replace(/[\u0000-  ]+/g, '');
                    if (/^(javascript|vbscript):/i.test(v) || (/^data:/i.test(v) && !/^data:image\/(png|jpe?g|gif|webp|avif|bmp);/i.test(v))) el.removeAttribute(a.name);
                }
            });
        });
        return innerDesc.get.call(t);
    }
    // Strict: removes EVERY on* handler — use for user-written rich text.
    function sanitizeHtml(html) { return neutralize(String(html == null ? '' : html), true); }

    // ---------- 2. innerHTML safety net ----------
    Object.defineProperty(Element.prototype, 'innerHTML', {
        configurable: true, enumerable: innerDesc.enumerable, get: innerDesc.get,
        set: function (v) { innerDesc.set.call(this, (typeof v === 'string' && RISKY.test(v)) ? neutralize(v, false) : v); }
    });
    Element.prototype.insertAdjacentHTML = function (pos, v) {
        return insertAdj.call(this, pos, (typeof v === 'string' && RISKY.test(v)) ? neutralize(v, false) : v);
    };

    window.chrSecurity = { esc: esc, safeUrl: safeUrl, sanitizeHtml: sanitizeHtml };

    // ---------- 3. campaign id sanity ----------
    try {
        var qp = new URLSearchParams(location.search);
        ['id', 'campaignId'].forEach(function (k) {
            var v = qp.get(k);
            if (v !== null && !/^[A-Za-z0-9_-]{1,64}$/.test(v)) {
                var depth = location.pathname.indexOf('/nexus/campaign/') > -1 ? '../nexus.html' : '/';
                document.documentElement.style.display = 'none';
                location.replace(depth);
            }
        });
    } catch (e) { /* ignore */ }

    // ---------- 4. clickjacking + link hardening ----------
    try {
        var isPreview = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || location.protocol === 'blob:' || location.protocol === 'file:';
        if (window.top !== window.self && !isPreview) {
            try { window.top.location = window.self.location; } catch (e) { document.documentElement.style.display = 'none'; }
        }
    } catch (e) { /* ignore */ }

    function hardenLink(a) {
        if (a.target && a.target !== '_self') {
            var rel = (a.getAttribute('rel') || '').split(/\s+/);
            ['noopener', 'noreferrer'].forEach(function (r) { if (rel.indexOf(r) < 0) rel.push(r); });
            a.setAttribute('rel', rel.join(' ').trim());
        }
    }
    document.addEventListener('click', function (e) {
        var a = e.target && e.target.closest && e.target.closest('a[href]');
        if (a) hardenLink(a);
    }, true);
    document.addEventListener('DOMContentLoaded', function () { document.querySelectorAll('a[target]').forEach(hardenLink); });
})();
