// "?do=new-creature" opens that page's create form once the page is ready (used by the Workshop).
(function () {
    var call = function (fn, args) { if (typeof window[fn] !== 'function') return false; window[fn].apply(null, args); return true; };
    var run = {
        'new-creature': function () { return call('createBeast', ['public']); },
        'new-npc': function () { return call('createChar', ['NPC', 'public']); },
        'new-item': function () { return call('openItemModal', []); },
        'new-spell': function () { return call('openScriptModal', [null]); },
        'new-people': function () { return call('addRecord', []); },
        'new-calling': function () { return call('addNewVocation', []); },
        'new-background': function () { return call('addBackground', []); },
        'new-landmark': function () { return call('addLandmark', []); }
    }[new URLSearchParams(location.search).get('do')];
    if (!run) return;
    var tries = 0, t = setInterval(function () {
        var l = document.getElementById('initial-loading'), ready = !l || l.classList.contains('hidden') || l.style.display === 'none';
        if (ready && run() || ++tries > 40) clearInterval(t);
    }, 300);
})();
