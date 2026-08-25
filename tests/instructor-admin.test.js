const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const values = new Map([
  ['RM_SHARED_PASSWORD_HASH', 'a'.repeat(64)],
  ['RM_SHARED_INSTRUCTOR_CONFIG', JSON.stringify([{
    id: 'existing', name: 'Existing', days: ['월'], times: ['10:00'], dayTimes: {}, subjects: ['토익'], maxConsec: 4, active: true
  }])],
  ['RM_SHARED_REVISION', '7']
]);
const props = {
  getProperty(key) { return values.has(key) ? values.get(key) : null; },
  setProperty(key, value) { values.set(key, String(value)); }
};
const readableCalendars = new Set(['new-calendar@group.calendar.google.com']);
const context = {
  PropertiesService: { getScriptProperties: () => props },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  CalendarApp: {
    getCalendarById: id => readableCalendars.has(id) ? {} : null,
    EventTransparency: { TRANSPARENT: 'TRANSPARENT' }
  },
  ContentService: { MimeType: {}, createTextOutput: () => ({ setMimeType() { return this; } }) },
  Utilities: { formatDate: () => '' },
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

const created = context.rmStateHandle_({
  action: 'state.instructor.create',
  proof: 'a'.repeat(64),
  baseRevision: '7',
  id: 'new-teacher',
  name: 'New Teacher',
  calendarId: 'new-calendar@group.calendar.google.com'
});
assert.strictEqual(created.ok, true);
assert.strictEqual(created.revision, 8);
assert(created.instructors.some(row => row.id === 'new-teacher' && row.name === 'New Teacher' && row.calendarManaged === true));
assert(created.calendarInstructorIds.includes('new-teacher'));
assert.strictEqual(JSON.parse(values.get('RM_DYNAMIC_CALENDAR_IDS'))['new-teacher'], 'new-calendar@group.calendar.google.com');
assert.strictEqual(values.get('RM_SHARED_REVISION'), '8');

const conflict = context.rmStateHandle_({
  action: 'state.instructor.create',
  proof: 'a'.repeat(64),
  baseRevision: '7',
  id: 'other-teacher',
  name: 'Other Teacher',
  calendarId: 'new-calendar@group.calendar.google.com'
});
assert.strictEqual(conflict.status, 'revision_conflict');
assert.strictEqual(values.get('RM_SHARED_REVISION'), '8');

assert.throws(() => context.rmStateHandle_({
  action: 'state.instructor.create',
  proof: 'a'.repeat(64),
  baseRevision: '8',
  id: 'unreadable',
  name: 'Unreadable',
  calendarId: 'unreadable@group.calendar.google.com'
}), /읽을 수 없습니다/);

console.log('instructor admin checks passed');
