// Makes the site installable on a phone. Absolute paths: the site is served from the domain root.
(function () {
    if (!document.querySelector('link[rel=manifest]')) {
        var l = document.createElement('link'); l.rel = 'manifest'; l.href = '/manifest.webmanifest'; document.head.appendChild(l);
        var m = document.createElement('meta'); m.name = 'theme-color'; m.content = '#120b07'; document.head.appendChild(m);
    }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {});
})();
