// View switching + modal for the home page. Pure UI — no Firebase in here.
window.currentAuthMode = 'login';

const $ = (id) => document.getElementById(id);

window.showModal = function (title, message) {
    $('modal-title').textContent = title;
    $('modal-message').textContent = message;
    $('modal-container').classList.remove('hidden');
    $('modal-close').focus();
};
window.hideModal = () => $('modal-container').classList.add('hidden');

window.showAuth = function (mode = 'login') {
    const intro = $('intro-view'), auth = $('auth-view');
    window.switchAuthTab(mode);
    if (!auth.classList.contains('hidden') || intro.classList.contains('fade-out')) return; // already opening: extra clicks do nothing
    if (!intro.classList.contains('hidden')) {
        intro.classList.remove('fade-in');
        intro.classList.add('fade-out');
        setTimeout(() => { intro.classList.add('hidden'); reveal(); }, 500);
    } else reveal();
    function reveal() {
        auth.classList.remove('hidden');
        auth.classList.add('slide-up');
        setTimeout(() => $('auth-email').focus(), 300);
    }
};

window.switchAuthTab = function (mode) {
    window.currentAuthMode = mode;
    const isLogin = mode === 'login';
    const on  = 'flex-1 py-2 font-heading font-bold text-blood border-b-4 border-blood';
    const off = 'flex-1 py-2 font-heading font-bold text-ink hover:text-blood transition border-b-4 border-transparent';

    $('tab-login').className = isLogin ? on : off;
    $('tab-register').className = isLogin ? off : on;
    $('tab-login').setAttribute('aria-selected', String(isLogin));
    $('tab-register').setAttribute('aria-selected', String(!isLogin));

    $('register-fields').classList.toggle('hidden', isLogin);
    $('terms-row').classList.toggle('hidden', isLogin);
    $('btn-forgot').classList.toggle('hidden', !isLogin);
    $('auth-password').autocomplete = isLogin ? 'current-password' : 'new-password';
    $('auth-submit-btn').textContent = isLogin ? 'Enter the Realm' : 'Forge Free Account';
    $('auth-sub').textContent = isLogin
        ? 'Welcome back, traveler. Your party awaits.'
        : 'Free forever. Create campaigns, join parties, share homebrew.';
};

document.addEventListener('DOMContentLoaded', () => {
    $('btn-enter').addEventListener('click', () => window.showAuth('login'));
    $('btn-hero-guest').addEventListener('click', () => $('btn-guest-signin').click());
    $('tab-login').addEventListener('click', () => window.switchAuthTab('login'));
    $('tab-register').addEventListener('click', () => window.switchAuthTab('register'));
    $('modal-close').addEventListener('click', window.hideModal);
    $('modal-container').addEventListener('click', (e) => { if (e.target.id === 'modal-container') window.hideModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.hideModal(); });
});
