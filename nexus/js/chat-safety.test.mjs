import assert from 'node:assert/strict';
import { screen, contactAllowed } from './chat-safety.js';
assert.equal(screen('hello there').text, 'hello there');
assert.equal(screen('what the f*ck').ok, true);                // symbol-masked words are left alone
assert.equal(screen('you fuuuck').text, 'you ******');
assert.equal(screen('sh1t').text, '****');
assert.equal(screen('class assassin').text, 'class assassin'); // no Scunthorpe false positives
assert.equal(screen('visit www.bad.com').ok, false);
assert.equal(screen('mail me a@b.co').ok, false);
assert.equal(screen('call 555 123 4567').ok, false);
assert.equal(screen('my snap is x').ok, false);
assert.equal(screen('roll 2d6 plus 3').ok, true);
assert.equal(screen('   ').ok, false);
assert.equal(screen('STOP SHOUTING AT ME NOW').text, 'stop shouting at me now');
const kid = { uid: 'k', ageCategory: 'under_17' }, adult = { uid: 'a', ageCategory: '17_plus' }, kid2 = { uid: 'k2', ageCategory: 'under_17' };
assert.equal(contactAllowed(kid, adult), false);
assert.equal(contactAllowed(kid, adult, { dmLink: true }), true);
assert.equal(contactAllowed(kid, kid2, { sharedCampaign: true }), true);
assert.equal(contactAllowed(kid, kid2), false);
assert.equal(contactAllowed(adult, { ...adult, uid: 'b' }), true);
assert.equal(contactAllowed({ ...adult, blockedUsers: ['b'] }, { ...adult, uid: 'b' }), false);
console.log('chat-safety ok');
