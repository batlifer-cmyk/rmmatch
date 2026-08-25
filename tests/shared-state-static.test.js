const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const shared = fs.readFileSync(path.join(root, 'v2-shared-state.js'), 'utf8');
const usability = fs.readFileSync(path.join(root, 'v2-usability.js'), 'utf8');
const instructorAdmin = fs.readFileSync(path.join(root, 'v2-instructor-admin.js'), 'utf8');
const alex = fs.readFileSync(path.join(root, 'v2-alex.js'), 'utf8');
const appScript = fs.readFileSync(path.join(root, 'apps-script', 'RM_Calendar_API.gs'), 'utf8');
const legacy = fs.readFileSync(path.join(root, 'legacy.html'), 'utf8');
const shell = fs.readFileSync(path.join(root, 'scheduler-v2.html'), 'utf8');

assert.doesNotThrow(() => new Function(shared), 'v2-shared-state.js should parse as browser JavaScript');
assert.doesNotThrow(() => new Function(usability), 'v2-usability.js should parse as browser JavaScript');
assert.doesNotThrow(() => new Function(instructorAdmin), 'v2-instructor-admin.js should parse as browser JavaScript');
assert.doesNotThrow(() => new Function(alex), 'v2-alex.js should parse as browser JavaScript');
assert.doesNotThrow(() => new Function(appScript), 'RM_Calendar_API.gs should parse as Apps Script JavaScript');

const compactStart = shared.indexOf('function compactInstructors()');
const compactEnd = shared.indexOf('function applyConfig', compactStart);
assert(compactStart >= 0 && compactEnd > compactStart, 'compactInstructors should be present');
const compactBody = shared.slice(compactStart, compactEnd);

['name', 'days', 'times', 'dayTimes', 'subjects', 'maxConsec', 'active', 'calendarManaged'].forEach(field => {
  assert(compactBody.includes(field), `central config should include ${field}`);
});
['profile', 'calId', 'calendarId', 'calendarSourceLabel'].forEach(field => {
  assert(!compactBody.includes(field), `central config must not include ${field}`);
});

assert(shared.includes('LOGIN_STATUS_TIMEOUT_MS'), 'login should fail fast when shared-state status is slow');
assert(shared.includes('scheduleBackgroundLogin'), 'slow shared-state login should retry in background');
assert(shared.includes('applyRemoteState(remote)'), 'remote config should be applied through a single runtime refresh path');
assert(shared.includes('baseRevision'), 'state.save should send the base revision');
assert(shared.includes('revision_conflict'), 'client should handle revision conflicts');
assert(shared.includes('refreshOpenInstructorModal()'), 'remote config should refresh an already-open instructor modal');
assert(shared.includes('originalSaveInstructor'), 'instructor edits should flush remote saves immediately');
assert(shared.includes("jsonp('state.instructor.create'"), 'new instructors should be created atomically through shared state');
assert(shared.includes("profile:'담당파트너\\n'+name"), 'remote-only instructors should receive a local minimal profile');
assert(!shared.includes("localStorage.getItem('rm_pw')"), 'shared login must not read browser-local passwords');
assert(!shared.includes("localStorage.setItem('rm_pw'"), 'shared password changes must not write browser-local passwords');
assert(!shared.includes('originalChangePw()'), 'shared password change must not fall back to legacy localStorage mutation');
assert(!shared.includes('originalDoLogin()'), 'shared login must not fall back to legacy localStorage password auth');
assert(shared.includes('clearLocalPassword()'), 'shared login should clear legacy browser-local password state');
assert(shared.includes('state.password'), 'shared password change should use the central password endpoint');
[
  'Matthew Moon','Paul Oh','David Park','Jenna Kim','Campbell Soutter','Dean Jeong','Alex Lee'
].forEach(name => assert(shared.includes(name), `canonical instructor display name should include ${name}`));
assert(shared.includes('instructorDisplayName(ins.id,ins.name)'), 'central saves should use canonical instructor display names');
assert(shared.includes('normalizeRuntimeInstructorNames()'), 'local fallback loads should also restore canonical instructor names');
assert(shared.includes('function repairRuntimeRoster()'), 'local fallback should merge missing default instructors');
assert(shared.includes('state.rosterRepairNeeded'), 'incomplete remote rosters should be detected');
assert(shared.includes('중앙 강사 목록 자동 복구됨'), 'incomplete remote rosters should be saved back after login');
assert(usability.includes('isInstructorActive'), 'usability patch should define instructor active handling');
assert(usability.includes('active=!!active.checked'), 'instructor modal should save active state');
assert(usability.includes('originalComputeSlots'), 'inactive instructors should be filtered from slot results');
assert(usability.includes('elementFromPoint'), 'student time drag should use pointer position hit testing');
assert(usability.includes('splitNamePhone'), 'student name and phone should be parsed from combined input');
assert(instructorAdmin.includes('새 강사 추가'), 'instructor settings should expose the add-instructor control');
assert(instructorAdmin.includes('calendarId(document.getElementById'), 'calendar embed URLs should be normalized before registration');
assert(!instructorAdmin.includes('localStorage'), 'calendar IDs must not be persisted in browser localStorage');

assert(appScript.includes('baseRevision'), 'Apps Script should validate base revision');
assert(appScript.includes("status: 'revision_conflict'"), 'Apps Script should return a conflict status');
assert(appScript.includes('rmStateReadConfig_'), 'conflict response should include latest server config');
assert(appScript.includes('active: row.active !== false'), 'Apps Script should preserve instructor active state');
assert(appScript.includes("action === 'state.instructor.create'"), 'Apps Script should support atomic instructor creation');
assert(appScript.includes('RM_DYNAMIC_CALENDAR_IDS_KEY'), 'Apps Script should persist dynamic calendar mappings in script properties');
assert(appScript.includes('CalendarApp.getCalendarById(calendarId)'), 'new calendar access should be validated before registration');
assert(appScript.includes("alex: '873d4b1d3eadbc87497a7c4eb8fd59e97e8431883b65ebb8ed737811ec524c22@group.calendar.google.com'"), 'Apps Script should read Alex BUSY from the RMHQ calendar');
assert(alex.includes("active:true"), 'Alex should be active by default after onboarding');
assert(alex.includes("name:'Alex Lee'"), 'Alex should use the full display name Alex Lee');
assert(!alex.includes("saveData()"), 'Alex bootstrap must not overwrite localStorage before login');

const rosterHelpersStart = shared.indexOf('const CANONICAL_INSTRUCTOR_NAMES');
const rosterHelpersEnd = shared.indexOf('function endpoint()', rosterHelpersStart);
const repairRoster = new Function('instructors', 'DEFAULTS', `${shared.slice(rosterHelpersStart, rosterHelpersEnd)}; repairRuntimeRoster(); return instructors;`);
const damagedLocal = [{ id: 'alex', name: 'alex', times: ['09:00'] }];
const rosterDefaults = [
  { id: 'matthew', name: 'Matthew Moon', times: ['10:00'] },
  { id: 'alex', name: 'Alex Lee', times: ['07:00'] }
];
const repairedLocal = repairRoster(damagedLocal, rosterDefaults);
assert.deepStrictEqual(repairedLocal.map(row => row.id), ['alex', 'matthew'], 'missing core instructors should be restored without removing Alex');
assert.deepStrictEqual(repairedLocal[0].times, ['09:00'], 'existing local instructor settings should be preserved during roster repair');
assert.strictEqual(repairedLocal[0].name, 'Alex Lee', 'damaged local display names should be repaired');
assert(alex.includes("'키즈'"), 'Alex should be configured for every scheduler subject');
assert(alex.includes("'07:00'") && alex.includes("'21:00'"), 'Alex should be configured for all scheduler times');

assert(appScript.includes('ev.isAllDayEvent()'), 'all-day availability notes must not be BUSY');
assert(appScript.includes('CalendarApp.EventTransparency.TRANSPARENT'), 'transparent availability notes must not be BUSY');
assert(fs.existsSync(path.join(root, 'assets', 'brand', 'ryan-members-logo-white.png')), 'white RM logo asset should exist');
assert(fs.existsSync(path.join(root, 'assets', 'brand', 'ryan-members-logo-black.png')), 'black RM logo asset should exist');
assert(legacy.includes('login-logo') && legacy.includes('header-brand'), 'RM logo should appear on login and app header');
assert(shell.includes('ryan-members-logo-white.png'), 'RM logo should appear in the v2 shell header');
const busyPushStart = appScript.indexOf('busy.push({');
const busyPushEnd = appScript.indexOf('});', busyPushStart);
assert(busyPushStart >= 0 && busyPushEnd > busyPushStart, 'busy.push payload should be present');
const busyPayload = appScript.slice(busyPushStart, busyPushEnd);
['summary', 'description', 'attendees', 'calendarId'].forEach(field => {
  assert(!busyPayload.includes(field), `BUSY payload must not include ${field}`);
});

console.log('shared-state static checks passed');
