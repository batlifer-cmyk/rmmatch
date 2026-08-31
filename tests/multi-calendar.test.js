const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const PAUL_GOOGLE = '78705a8de54b56ea1c21af40a1b8c80b468dcdc82b1e92d2943db0d121ac4bec@group.calendar.google.com';
const JENNA_GOOGLE = '6bfaa96f9c8bf215a51189ab58c6426586b77751a85c898365d2f6ffb86eb73f@group.calendar.google.com';

const values = new Map([
  ['RM_PAUL_ICS_URL', 'https://example.invalid/paul.ics']
]);
let googleEvents = new Map();
let googleFailures = new Set();
let icsText = '';
let icsCode = 200;

function pad(n) {
  return String(n).padStart(2, '0');
}

function formatDate(date, tz, fmt) {
  const ymd = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (fmt === 'yyyy-MM-dd') return ymd;
  return `${ymd}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}+09:00`;
}

function eventAt(y, m, d, h1, h2) {
  return {
    isAllDayEvent: () => false,
    getTransparency: () => 'OPAQUE',
    getStartTime: () => new Date(y, m - 1, d, h1, 0, 0),
    getEndTime: () => new Date(y, m - 1, d, h2, 0, 0)
  };
}

function calendar(events) {
  return { getEvents: () => events || [] };
}

const context = {
  PropertiesService: { getScriptProperties: () => ({
    getProperty: key => values.has(key) ? values.get(key) : null,
    setProperty: (key, value) => values.set(key, String(value))
  }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  CalendarApp: {
    getCalendarById: id => googleFailures.has(id) ? null : calendar(googleEvents.get(id) || []),
    EventTransparency: { TRANSPARENT: 'TRANSPARENT' }
  },
  UrlFetchApp: {
    fetch: () => ({
      getResponseCode: () => icsCode,
      getContentText: () => icsText
    })
  },
  ContentService: { MimeType: {}, createTextOutput: () => ({ setMimeType() { return this; } }) },
  Utilities: { formatDate },
  Date,
  JSON,
  Object,
  String,
  Number,
  Array,
  Math,
  RegExp,
  Error
};

vm.createContext(context);
vm.runInContext(fs.readFileSync('apps-script/RM_Calendar_API.gs', 'utf8'), context);

function reset() {
  googleEvents = new Map();
  googleFailures = new Set();
  icsText = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
  icsCode = 200;
  values.set('RM_PAUL_ICS_URL', 'https://example.invalid/paul.ics');
}

function busy() {
  return context.rmCalendarBuildBusy_({ from: '2026-01-05', to: '2026-01-20' });
}

function paulCount(result) {
  return result.instructors.paul.length;
}

function appleEvent(start, end, extra = '') {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    `DTSTART:${start}`,
    `DTEND:${end}`,
    extra,
    'END:VEVENT',
    'END:VCALENDAR'
  ].filter(Boolean).join('\r\n');
}

reset();
googleEvents.set(PAUL_GOOGLE, [eventAt(2026, 1, 5, 18, 19)]);
assert.strictEqual(paulCount(busy()), 1, 'Google-only Paul event should be BUSY');

reset();
icsText = appleEvent('20260105T200000', '20260105T210000');
assert.strictEqual(paulCount(busy()), 1, 'Apple-only Paul event should be BUSY');

reset();
googleEvents.set(PAUL_GOOGLE, [eventAt(2026, 1, 5, 19, 20)]);
icsText = appleEvent('20260105T190000', '20260105T200000');
assert.strictEqual(paulCount(busy()), 1, 'Duplicate Google and Apple intervals should merge');

reset();
googleEvents.set(PAUL_GOOGLE, [eventAt(2026, 1, 5, 18, 19)]);
icsText = appleEvent('20260105T183000', '20260105T200000');
assert.strictEqual(paulCount(busy()), 1, 'Overlapping Google and Apple intervals should merge');

reset();
googleEvents.set(PAUL_GOOGLE, [eventAt(2026, 1, 5, 18, 19)]);
icsText = appleEvent('20260105T200000', '20260105T210000');
assert.strictEqual(paulCount(busy()), 2, 'Separate Google and Apple intervals should both remain BUSY');

reset();
googleFailures.add(PAUL_GOOGLE);
icsText = appleEvent('20260105T200000', '20260105T210000');
assert.match(busy().errors.paul, /RM 폴 Google Calendar/, 'Google failure should fail-close Paul');

reset();
googleEvents.set(PAUL_GOOGLE, [eventAt(2026, 1, 5, 18, 19)]);
icsCode = 500;
assert.match(busy().errors.paul, /Paul Apple Calendar/, 'Apple ICS failure should fail-close Paul');

reset();
googleEvents.set(PAUL_GOOGLE, [eventAt(2026, 1, 5, 18, 19)]);
assert.strictEqual(paulCount(busy()), 1, 'Empty Apple calendar should allow Google BUSY to be used');

reset();
icsText = appleEvent('20260106T100000', '20260106T110000', 'RRULE:FREQ=WEEKLY;COUNT=2');
assert.strictEqual(paulCount(busy()), 2, 'Weekly Apple recurrence should expand inside the request range');

reset();
googleEvents.set(JENNA_GOOGLE, [eventAt(2026, 1, 7, 10, 11)]);
const regression = busy();
assert.strictEqual(regression.instructors.jenna.length, 1, 'Other instructors should keep their Google BUSY behavior');
assert.strictEqual(regression.diagnostics.jenna.sourceCount, 1, 'Other instructors should remain single-source by default');

console.log('multi-calendar checks passed');
