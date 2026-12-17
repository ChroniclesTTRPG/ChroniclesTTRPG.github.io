# Chronicles of the Realm

Free D&D campaign hub: members create campaigns (official rules or homebrew), join public realms or invite codes, and chat in the tavern.

## Layout
- `assets/theme.css` + `assets/tailwind-config.js` — **the one design system** loaded by every page. Change colours/buttons/modals here only.
- `home/` — landing + login/register (email, Google, guest), `home/TOOLKIT/` privacy, terms, 404.
- `nexus/` — campaign hub (`nexus.html`) and all campaign tools (`nexus/campaign/*.html`).
- `firestore.rules` — security rules (draft; test, then `firebase deploy --only firestore:rules`).

## Style rules
1. New page = copy `<head>` from any campaign page (tailwind + `tailwind-config.js` + `theme.css`, then your page css).
2. Use `fantasy-btn`, `fantasy-btn-alt`, `parchment-paper`/`parchment-bg`, `modal-overlay`/`modal-container`, `toast`. Don't redefine them in page CSS.
3. Use palette names (`text-gold`, `bg-wood`, `text-blood`, `text-parchment`, `text-ink`). Tailwind `gray-*` is re-mapped to warm tones.

## Roles
There is no account-wide DM. The creator of a campaign (`campaigns/{id}.dmId`, plus optional `coDmIds`) is its DM; everyone else is a player there.

## Turn on before launch
- Firebase Console → Authentication → enable **Email/Password** and **Google**; add your site domain under Authorized domains.
- Publish `firestore.rules` after testing in the Rules Playground.
- Optional: App Check (`APP_CHECK_SITE_KEY` in `home/js/auth.js`).
- Delete any old `users/*.dmSecret` fields (they were stored in plain text).

## Next steps
- Move public profile fields to `publicProfiles/{uid}` so emails aren't readable by other members.
- Look up invite codes via an `inviteCodes/{code}` doc instead of listing all campaigns.
- Sanitise user HTML inside the campaign tool pages (DOMPurify) — only the hub was hardened.

## Security checklist (applied in this repo)
| Area | What was done |
|---|---|
| Authorization / IDOR / RLS | `firestore.rules` + `storage.rules`: DM = `campaigns/{id}.dmId`; players only touch campaigns they joined; no self-granted roles/ban/admin; default deny. **Test in the Rules Playground, then deploy.** |
| Endpoint auth | Every tool page redirects signed-out visitors; DM-only actions check the per-campaign role client-side *and* in rules. |
| XSS | `assets/security.js` (every page): neutralises script-capable HTML in `innerHTML`/`insertAdjacentHTML`, exposes `chrSecurity.esc/safeUrl/sanitizeHtml`; hub, shop and graveyard escape user text. |
| Path injection | `?id=` must match `[A-Za-z0-9_-]{1,64}` or the page bounces to the hub. |
| CSP & headers | CSP `<meta>` on every page; full header set in `firebase.json` (HSTS, nosniff, frame-ancestors none, Referrer-Policy, Permissions-Policy). GitHub Pages ignores `firebase.json`, so use Firebase Hosting / Cloudflare to get real headers. |
| Third-party scripts | Tailwind/FontAwesome pinned; `marked` pinned to 12.0.2. Add SRI hashes if you self-host copies. |
| Secrets / API keys | The Firebase web config is public by design. In Google Cloud Console → Credentials, restrict the API key to your site's HTTP referrers; keep admin/service keys out of the repo. |
| Rate limiting / bots | Enable Firebase **App Check** (`APP_CHECK_SITE_KEY` in `home/js/auth.js`) and enforce it for Auth, Firestore and Storage; set Auth email-enumeration protection on. |
| Links | `target=_blank` gets `rel="noopener noreferrer"`; framing blocked. |

## Built-in system content
`assets/packs/<system>.json` is a Shared World copied into a new campaign when the DM picks that system and no other pack. Today: `dnd2014` (SRD 5.1: 9 races, 12 classes with level tables, Acolyte, 319 spells, 599 items, 334 monsters; CC BY 4.0, credited on the campaign book). Rebuild with `python3 tools/build-srd.py <5e-database/src/2014/en> assets/packs/dnd2014.json`. Each import is ~1,300 Firestore writes (free tier: 20k/day).
