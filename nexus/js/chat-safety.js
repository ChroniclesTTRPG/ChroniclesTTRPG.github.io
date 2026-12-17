// Kid-safe chat rules shared by the Tavern, Halls and Whispers. Pure functions so they can be tested in Node.
const ROOTS = ['fuck', 'shit', 'bitch', 'cunt', 'nigg', 'whore', 'pussy', 'retard', 'faggot', 'bastard', 'asshole', 'dickhead'];
const EXACT = new Set(['ass', 'dick', 'cock', 'slut', 'fag', 'damn', 'crap', 'piss', 'porn', 'nude', 'nudes', 'sex', 'sexy', 'horny']);
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const BLOCKED = [
    [/(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|net|org|io|gg|me|tv|ly|co|xyz|app|dev|link|ru|cn)\b/i, 'Links are not allowed in chat.'],
    [/\S+@\S+\.\S+/, 'Please do not share email addresses.'],
    [/(\d[\s.\-()]*){7,}/, 'Please do not share phone numbers or long numbers.'],
    [/\b(my|his|her)\s+(phone|number|address|snap(chat)?|insta(gram)?|discord|tiktok|kik|whats ?app|telegram|skype)\b|\b(add|dm|text|call|message|follow)\s+me\s+(on|at|@)/i, 'Please keep contact details and where you live private.'],
    [/\b(kill\s+(your|my)self|kys|suicide|self[\s-]?harm)\b/i, 'That is not okay to say here. If you are struggling, please talk to a trusted adult.'],
    [/\b(are you alone|home alone|send (a )?(pic|photo|picture)s?|don'?t tell (your )?(mom|dad|parents))\b/i, 'That message is not allowed. Never share photos or secrets with people online.']
];

const leet = (w) => w.toLowerCase().replace(/[013457@$!]/g, (c) => LEET[c]).replace(/[^a-z]/g, '');
const squash = (w) => w.replace(/(.)\1+/g, '$1'); // "fuuuck" -> "fuck"
const SQUASHED = ROOTS.map(squash);
const isBad = (w) => { const n = leet(w), q = squash(n); return EXACT.has(n) || ROOTS.some((r) => n.includes(r)) || SQUASHED.some((r) => q.includes(r)); };

// Returns { ok, text, masked } or { ok:false, reason }.
export function screen(raw, max = 500) {
    let text = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
    if (!text) return { ok: false, reason: 'Type a message first.' };
    for (const [re, reason] of BLOCKED) if (re.test(text)) return { ok: false, reason };
    const letters = text.replace(/[^A-Za-z]/g, '');
    if (letters.length > 8 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) text = text.toLowerCase();
    let masked = false;
    text = text.replace(/[A-Za-z0-9@$!]+/g, (w) => (/[A-Za-z]/.test(w) && isBad(w) ? (masked = true, '*'.repeat(w.length)) : w));
    return { ok: true, text, masked };
}

// Adults and 17+ can talk freely. If either person may be a minor, only campaign-supervised contact is allowed:
// dmLink = one runs a campaign the other is in; sharedCampaign = both are in the same campaign (both minors).
export function contactAllowed(me, other, { dmLink = false, sharedCampaign = false } = {}) {
    if ((me.blockedUsers || []).includes(other.uid) || (other.blockedUsers || []).includes(me.uid)) return false;
    if (me.ageCategory === '17_plus' && other.ageCategory === '17_plus') return true;
    if (dmLink) return true;
    return me.ageCategory !== '17_plus' && other.ageCategory !== '17_plus' && sharedCampaign;
}
