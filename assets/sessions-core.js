// Pure helpers for session calendar export and RSVP reminders. `when` is a local "YYYY-MM-DDTHH:mm" string.
const pad = (n) => String(n).padStart(2, '0');
const local = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const esc = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// A single-event .ics. Floating local time (no zone), so it lands at the same wall-clock hour in everyone's calendar.
export function sessionIcs(s, campaign = '', hours = 3, now = new Date()) {
    const start = new Date(s.when), end = new Date(start.getTime() + hours * 36e5);
    const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Chronicles of the Realm//Table//EN', 'BEGIN:VEVENT',
        `UID:${s.id}@chronicles`, `DTSTAMP:${stamp}`, `DTSTART:${local(start)}`, `DTEND:${local(end)}`,
        `SUMMARY:${esc(campaign ? `${campaign}: ${s.title}` : s.title)}`, s.where ? `LOCATION:${esc(s.where)}` : '', s.notes ? `DESCRIPTION:${esc(s.notes)}` : '',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Game night soon', 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR']
        .filter(Boolean).join('\r\n') + '\r\n';
}

// The soonest session within `days` that this person has not answered yet, or null.
export function nextUnanswered(sessions, uid, now = Date.now(), days = 14) {
    return sessions.map(s => ({ s, t: new Date(s.when).getTime() }))
        .filter(({ s, t }) => t >= now && t <= now + days * 864e5 && !s.rsvps?.[uid])
        .sort((a, b) => a.t - b.t)[0]?.s || null;
}
export function inWords(when, now = Date.now()) {
    const h = Math.round((new Date(when).getTime() - now) / 36e5);
    return h < 1 ? 'starting now' : h < 24 ? `in ${h} hour${h > 1 ? 's' : ''}` : `in ${Math.round(h / 24)} day${Math.round(h / 24) > 1 ? 's' : ''}`;
}
