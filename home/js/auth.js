import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-analytics.js";
import {
    getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
    signInAnonymously, signInWithPopup, GoogleAuthProvider, sendPasswordResetEmail, updateProfile
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// NOTE: a Firebase web config is public by design. What protects your data is
// firestore.rules (see /firestore.rules) and Firebase App Check, not hiding this.
const firebaseConfig = {
    apiKey: "AIzaSyCKRN5dfi4og69_D8ZAvV1BQfwCK_f2uis",
    authDomain: "dndcampaigns-f3d48.firebaseapp.com",
    projectId: "dndcampaigns-f3d48",
    storageBucket: "dndcampaigns-f3d48.firebasestorage.app",
    messagingSenderId: "1074491536795",
    appId: "1:1074491536795:web:56211729489be776d79d3e",
    measurementId: "G-71DW54NTWV"
};

// Optional bot protection: paste a reCAPTCHA v3 site key registered under
// Firebase console → App Check, then enforce App Check for Auth/Firestore.
const APP_CHECK_SITE_KEY = "";

const NEXUS_URL = "../nexus/nexus.html";
const $ = (id) => document.getElementById(id);

const app = initializeApp(firebaseConfig);
try { getAnalytics(app); } catch (e) { /* blocked by client — fine */ }
if (APP_CHECK_SITE_KEY) {
    const { initializeAppCheck, ReCaptchaV3Provider } =
        await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-app-check.js");
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
}
const auth = getAuth(app);
const db = getFirestore(app);

let busy = false;   // true while WE are signing in, so the observer doesn't race the redirect

const goToNexus = () => window.location.replace(NEXUS_URL);

function friendlyError(err) {
    switch (err.code) {
        case 'auth/invalid-credential':
        case 'auth/wrong-password':
        case 'auth/user-not-found':      return "Incorrect email or passphrase.";
        case 'auth/email-already-in-use':return "That email is already claimed by another traveler. Try logging in.";
        case 'auth/weak-password':       return "Your passphrase needs at least 8 characters.";
        case 'auth/invalid-email':       return "That doesn't look like a valid email address.";
        case 'auth/too-many-requests':   return "Too many attempts. Rest a moment and try again.";
        case 'auth/network-request-failed': return "Can't reach the realm. Check your connection.";
        case 'auth/operation-not-allowed':  return "That sign-in method isn't enabled yet. (Owner: enable it in Firebase Console → Authentication.)";
        case 'auth/popup-blocked':       return "Your browser blocked the sign-in pop-up. Allow pop-ups and try again.";
        default:                         return err.message || "Something went wrong.";
    }
}

async function ensureUserDoc(user, username) {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) return;
    await setDoc(ref, {
        username: (username || user.displayName || '').trim().slice(0, 24),
        email: user.email || '',
        joinedCampaigns: [],
        blockedUsers: [],
        createdAt: new Date().toISOString()
    });
}

function setBusy(on, label) {
    busy = on;
    document.querySelectorAll('#auth-form button').forEach(b => b.disabled = on);
    if (label) $('auth-submit-btn').textContent = label;
}
const idleLabel = () => window.currentAuthMode === 'login' ? 'Enter the Realm' : 'Forge Free Account';

// ---- Session observer -------------------------------------------------------
let introShown = false;
onAuthStateChanged(auth, (user) => {
    if (user) { if (!busy) goToNexus(); return; }
    $('initial-loading').classList.add('hidden');
    // This observer can fire again (token refresh); never put the title screen back over the login form.
    if (introShown) return;
    introShown = true;
    $('intro-view').classList.remove('hidden');
    $('intro-view').classList.add('fade-in');
});

// ---- Email / password -------------------------------------------------------
$('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('auth-email').value.trim();
    const password = $('auth-password').value;
    const registering = window.currentAuthMode === 'register';

    if (!email || !password) return window.showModal("Hold!", "Email and password are required.");
    if (registering) {
        if (password.length < 8) return window.showModal("Hold!", "Your passphrase needs at least 8 characters.");
        if (!$('auth-terms').checked) return window.showModal("One more thing", "Please confirm you're 13 or older and accept the Terms and Privacy Policy.");
    }

    setBusy(true, registering ? "Forging..." : "Entering the Realm...");
    try {
        if (registering) {
            const username = $('auth-username').value.trim();
            const { user } = await createUserWithEmailAndPassword(auth, email, password);
            if (username) await updateProfile(user, { displayName: username }).catch(() => {});
            await ensureUserDoc(user, username);          // finish writing BEFORE redirect
        } else {
            await signInWithEmailAndPassword(auth, email, password);
        }
        goToNexus();
    } catch (err) {
        console.error("Auth error:", err);
        setBusy(false, idleLabel());
        window.showModal("Access Denied", friendlyError(err));
    }
});

// ---- Google -----------------------------------------------------------------
$('btn-google').addEventListener('click', async () => {
    setBusy(true);
    try {
        const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
        await ensureUserDoc(user);
        goToNexus();
    } catch (err) {
        setBusy(false, idleLabel());
        if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return;
        window.showModal("Access Denied", friendlyError(err));
    }
});

// ---- Guest (read-only browsing of public realms) -----------------------------
$('btn-guest-signin').addEventListener('click', async () => {
    setBusy(true);
    try {
        await signInAnonymously(auth);
        goToNexus();
    } catch (err) {
        setBusy(false, idleLabel());
        window.showModal("Error", "Couldn't open the gates as a guest. " + friendlyError(err));
    }
});

// ---- Password reset ---------------------------------------------------------
$('btn-forgot').addEventListener('click', async () => {
    const email = $('auth-email').value.trim();
    if (!email) return window.showModal("Forgot your passphrase?", "Type your email above first, then tap this again.");
    try { await sendPasswordResetEmail(auth, email); } catch (err) {
        if (err.code !== 'auth/user-not-found') return window.showModal("Error", friendlyError(err));
    }
    // Same message either way so we don't reveal which emails have accounts.
    window.showModal("Raven dispatched", "If an account exists for that email, a reset link is on its way.");
});
