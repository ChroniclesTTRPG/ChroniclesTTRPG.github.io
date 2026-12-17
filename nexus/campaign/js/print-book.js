// Prints every page of the open book (choose "Save as PDF" in the print dialog to export it).
window.printBook = function () {
    var s = window.aeonState, keep = s.activePageIndex, box = document.createElement('div');
    box.id = 'print-all';
    s.pages.forEach(function (_, i) {
        s.activePageIndex = i; window.renderBook();
        var d = document.createElement('div'); d.className = 'print-sheet';
        d.innerHTML = document.getElementById('book-canvas').innerHTML; box.appendChild(d);
    });
    s.activePageIndex = keep; window.renderBook();
    document.body.appendChild(box); document.body.classList.add('printing-book');
    window.addEventListener('afterprint', function done() { box.remove(); document.body.classList.remove('printing-book'); window.removeEventListener('afterprint', done); });
    setTimeout(function () { window.print(); }, 300); // let images settle
};
