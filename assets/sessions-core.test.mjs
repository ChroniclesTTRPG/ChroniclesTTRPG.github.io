import assert from 'node:assert/strict';
import { sessionIcs, nextUnanswered, inWords } from './sessions-core.js';
const ics = sessionIcs({ id: 'a1', title: 'Session 7, The Bell', when: '2030-03-05T19:30', where: 'Discord; room 2', notes: 'Bring\nsnacks' }, 'Ember Vale', 3, new Date('2030-01-01T00:00:00Z'));
assert.ok(ics.includes('DTSTART:20300305T193000\r\n') && ics.includes('DTEND:20300305T223000\r\n'));
assert.ok(ics.includes('SUMMARY:Ember Vale: Session 7\\, The Bell') && ics.includes('LOCATION:Discord\\; room 2') && ics.includes('DESCRIPTION:Bring\\nsnacks'));
assert.ok(ics.includes('DTSTAMP:20300101T000000Z') && ics.endsWith('END:VCALENDAR\r\n'));
assert.ok(!sessionIcs({ id: 'b', title: 'x', when: '2030-03-05T19:30' }).includes('LOCATION')); // empty fields are left out
const now = new Date('2030-03-01T12:00').getTime();
const S = [{ id: 1, when: '2030-03-02T19:00', rsvps: { me: { answer: 'yes' } } }, { id: 2, when: '2030-03-04T19:00' }, { id: 3, when: '2030-03-03T19:00', rsvps: {} }, { id: 4, when: '2030-02-20T19:00' }, { id: 5, when: '2030-06-01T19:00' }];
assert.equal(nextUnanswered(S, 'me', now).id, 3); // answered, past and far-off sessions are skipped
assert.equal(nextUnanswered(S.slice(0, 1), 'me', now), null);
assert.equal(inWords('2030-03-04T12:00', now), 'in 3 days'); assert.equal(inWords('2030-03-01T15:00', now), 'in 3 hours');
console.log('sessions-core ok');
