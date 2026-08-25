const RM_CALENDAR_TIMEZONE = 'Asia/Seoul';
const RM_CALENDAR_IDS = Object.freeze({
  matthew: 'matthew.g.mun@gmail.com',
  david: 'parkdavid0211@gmail.com',
  paul: '78705a8de54b56ea1c21af40a1b8c80b468dcdc82b1e92d2943db0d121ac4bec@group.calendar.google.com',
  jenna: '6bfaa96f9c8bf215a51189ab58c6426586b77751a85c898365d2f6ffb86eb73f@group.calendar.google.com',
  dean: '2f1dff2664bb6fd9c5de5bf31aa0dbc87e680ae675fc474302f975a78b39bf64@group.calendar.google.com',
  alex: '873d4b1d3eadbc87497a7c4eb8fd59e97e8431883b65ebb8ed737811ec524c22@group.calendar.google.com'
});
const RM_ALEX_CALENDAR_ID_KEY = 'RM_ALEX_CALENDAR_ID';
const RM_DYNAMIC_CALENDAR_IDS_KEY = 'RM_DYNAMIC_CALENDAR_IDS';

const RM_STATE_SCHEMA = 'rm-shared-state-v1';
const RM_STATE_PASSWORD_KEY = 'RM_SHARED_PASSWORD_HASH';
const RM_STATE_CONFIG_KEY = 'RM_SHARED_INSTRUCTOR_CONFIG';
const RM_STATE_REV_KEY = 'RM_SHARED_REVISION';

/**
 * RM Scheduler Apps Script Web App
 * - Google Calendar BUSY-only live read
 * - Shared operator password
 * - Shared instructor scheduling settings
 *
 * Deploy from ryanmembers.rmhq@gmail.com as "Execute as me".
 */
function doPost(e) {
  try {
    const body = rmCalendarParseBody_(e);
    if (body.action !== 'calendar.busy') {
      return rmCalendarJson_({ ok: false, status: 'unknown_action' });
    }
    return rmCalendarJson_(rmCalendarBuildBusy_(body));
  } catch (err) {
    return rmCalendarJson_({
      ok: false,
      status: 'exception',
      message: err && err.message ? err.message : String(err)
    });
  }
}

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    let result;

    if (p.action === 'calendar.busy') {
      result = rmCalendarBuildBusy_(p);
    } else if (String(p.action || '').indexOf('state.') === 0) {
      result = rmStateHandle_(p);
    } else {
      result = {
        ok: true,
        service: 'rm-calendar-busy',
        version: '2026.08.25.3',
        sharedState: RM_STATE_SCHEMA,
        alexCalendarConfigured: !!rmCalendarIds_().alex
      };
    }

    if (p.callback) return rmCalendarJsonp_(p.callback, result);
    return rmCalendarJson_(result);
  } catch (err) {
    const result = {
      ok: false,
      status: 'exception',
      message: err && err.message ? err.message : String(err)
    };
    const callback = e && e.parameter && e.parameter.callback;
    return callback ? rmCalendarJsonp_(callback, result) : rmCalendarJson_(result);
  }
}

function rmStateHandle_(p) {
  const action = String(p.action || '');
  const props = PropertiesService.getScriptProperties();

  if (action === 'state.status') {
    return {
      ok: true,
      schema: RM_STATE_SCHEMA,
      passwordInitialized: !!props.getProperty(RM_STATE_PASSWORD_KEY),
      hasConfig: !!props.getProperty(RM_STATE_CONFIG_KEY),
      revision: Number(props.getProperty(RM_STATE_REV_KEY) || 0)
    };
  }

  if (action === 'state.bootstrap') {
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      if (props.getProperty(RM_STATE_PASSWORD_KEY)) {
        return { ok: false, status: 'already_initialized', message: 'Shared state already initialized' };
      }
      const newHash = rmStateValidateHash_(p.newHash);
      const config = rmStateSanitizeConfig_(p.config);
      props.setProperty(RM_STATE_PASSWORD_KEY, newHash);
      props.setProperty(RM_STATE_CONFIG_KEY, JSON.stringify(config));
      props.setProperty(RM_STATE_REV_KEY, '1');
      return { ok: true, schema: RM_STATE_SCHEMA, revision: 1 };
    } finally {
      lock.releaseLock();
    }
  }

  const storedHash = String(props.getProperty(RM_STATE_PASSWORD_KEY) || '');
  if (!storedHash) {
    return { ok: false, status: 'not_initialized', message: 'Shared state not initialized' };
  }

  const proof = rmStateValidateHash_(p.proof);
  const authorized = rmStateSafeEqual_(storedHash, proof);

  if (action === 'state.auth') {
    return { ok: true, schema: RM_STATE_SCHEMA, authorized: authorized };
  }

  if (!authorized) {
    return { ok: false, status: 'unauthorized', message: 'Invalid shared password' };
  }

  if (action === 'state.get') {
    const instructors = rmStateReadConfig_(props);
    return {
      ok: true,
      schema: RM_STATE_SCHEMA,
      revision: Number(props.getProperty(RM_STATE_REV_KEY) || 0),
      instructors: Array.isArray(instructors) ? instructors : [],
      calendarInstructorIds: Object.keys(rmCalendarIds_())
    };
  }

  if (action === 'state.instructor.create') {
    const id = String(p.id || '').trim().toLowerCase();
    const name = String(p.name || '').trim();
    const calendarId = rmCalendarValidateId_(p.calendarId);
    if (!/^[a-z0-9_-]{1,40}$/.test(id)) throw new Error('강사 코드는 영문 소문자, 숫자, -, _만 사용할 수 있습니다.');
    if (id === '__proto__' || id === 'prototype' || id === 'constructor') throw new Error('사용할 수 없는 강사 코드입니다.');
    if (!name || name.length > 80) throw new Error('강사 이름을 1~80자로 입력하세요.');
    if (!CalendarApp.getCalendarById(calendarId)) throw new Error('RMHQ 계정에서 이 Google Calendar를 읽을 수 없습니다. 공유 권한과 Calendar ID를 확인하세요.');

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const currentRevision = Number(props.getProperty(RM_STATE_REV_KEY) || 0);
      const baseRevision = Number(p.baseRevision);
      if (!Number.isFinite(baseRevision)) throw new Error('Invalid base revision');
      if (baseRevision !== currentRevision) {
        return {
          ok: false,
          schema: RM_STATE_SCHEMA,
          status: 'revision_conflict',
          message: 'Shared state changed by another browser',
          revision: currentRevision,
          instructors: rmStateReadConfig_(props),
          calendarInstructorIds: Object.keys(rmCalendarIds_())
        };
      }

      const config = rmStateReadConfig_(props);
      if (config.some(function(row) { return String(row && row.id) === id; })) throw new Error('이미 사용 중인 강사 코드입니다.');
      if (config.some(function(row) { return String(row && row.name || '').toLowerCase() === name.toLowerCase(); })) throw new Error('이미 등록된 강사 이름입니다.');

      const dynamicIds = rmCalendarReadDynamicIds_(props);
      if (Object.prototype.hasOwnProperty.call(RM_CALENDAR_IDS, id) || Object.prototype.hasOwnProperty.call(dynamicIds, id)) {
        throw new Error('이미 Calendar에 연결된 강사 코드입니다.');
      }
      const existingCalendarIds = rmCalendarIds_();
      if (Object.keys(existingCalendarIds).some(function(key) { return existingCalendarIds[key] === calendarId; })) {
        throw new Error('이미 다른 강사에 연결된 Calendar ID입니다.');
      }
      dynamicIds[id] = calendarId;
      const row = rmStateSanitizeConfig_([{
        id: id,
        name: name,
        days: ['월','화','수','목','금','토','일'],
        times: ['07:00','08:00','09:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00','18:00','19:00','20:00','21:00'],
        dayTimes: {},
        subjects: ['스몰톡(사교영어)','스몰톡 프로(TED)','여행영어','비지니스','영어면접','교수임용','토플','아이엘츠','오픽','토스','토익','키즈'],
        maxConsec: 4,
        active: true,
        calendarManaged: true
      }])[0];
      config.push(row);
      const revision = currentRevision + 1;
      props.setProperty(RM_DYNAMIC_CALENDAR_IDS_KEY, JSON.stringify(dynamicIds));
      props.setProperty(RM_STATE_CONFIG_KEY, JSON.stringify(config));
      props.setProperty(RM_STATE_REV_KEY, String(revision));
      return {
        ok: true,
        schema: RM_STATE_SCHEMA,
        revision: revision,
        instructors: config,
        calendarInstructorIds: Object.keys(rmCalendarIds_())
      };
    } finally {
      lock.releaseLock();
    }
  }

  if (action === 'state.save') {
    const config = rmStateSanitizeConfig_(p.config);
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const currentRevision = Number(props.getProperty(RM_STATE_REV_KEY) || 0);
      if (p.baseRevision !== undefined && p.baseRevision !== '') {
        const baseRevision = Number(p.baseRevision);
        if (!Number.isFinite(baseRevision)) throw new Error('Invalid base revision');
        if (baseRevision !== currentRevision) {
          return {
            ok: false,
            schema: RM_STATE_SCHEMA,
            status: 'revision_conflict',
            message: 'Shared state changed by another browser',
            revision: currentRevision,
            instructors: rmStateReadConfig_(props)
          };
        }
      }
      const revision = currentRevision + 1;
      props.setProperty(RM_STATE_CONFIG_KEY, JSON.stringify(config));
      props.setProperty(RM_STATE_REV_KEY, String(revision));
      return { ok: true, schema: RM_STATE_SCHEMA, revision: revision };
    } finally {
      lock.releaseLock();
    }
  }

  if (action === 'state.password') {
    const newHash = rmStateValidateHash_(p.newHash);
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const current = String(props.getProperty(RM_STATE_PASSWORD_KEY) || '');
      if (!rmStateSafeEqual_(current, proof)) {
        return { ok: false, status: 'unauthorized', message: 'Password changed by another operator' };
      }
      props.setProperty(RM_STATE_PASSWORD_KEY, newHash);
      return { ok: true, schema: RM_STATE_SCHEMA };
    } finally {
      lock.releaseLock();
    }
  }

  return { ok: false, status: 'unknown_action', message: 'Unknown shared-state action' };
}

function rmStateValidateHash_(value) {
  const s = String(value || '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(s)) throw new Error('Invalid password proof');
  return s;
}

function rmStateSafeEqual_(a, b) {
  a = String(a || '');
  b = String(b || '');
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function rmStateReadConfig_(props) {
  const raw = props.getProperty(RM_STATE_CONFIG_KEY) || '[]';
  let instructors = [];
  try { instructors = JSON.parse(raw); } catch (_) { instructors = []; }
  return Array.isArray(instructors) ? instructors : [];
}

function rmStateSanitizeConfig_(raw) {
  let input = raw;
  if (typeof input === 'string') {
    if (input.length > 12000) throw new Error('Instructor config too large');
    input = JSON.parse(input || '[]');
  }
  if (!Array.isArray(input)) throw new Error('Invalid instructor config');
  if (input.length > 30) throw new Error('Too many instructors');

  const allowedDays = ['월','화','수','목','금','토','일'];
  const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;

  return input.map(function(row) {
    row = row || {};
    const id = String(row.id || '').trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw new Error('Invalid instructor id');

    const days = (Array.isArray(row.days) ? row.days : [])
      .map(String).filter(function(x) { return allowedDays.indexOf(x) >= 0; }).slice(0, 7);
    const times = (Array.isArray(row.times) ? row.times : [])
      .map(String).filter(function(x) { return timeRe.test(x); }).slice(0, 32);
    const subjects = (Array.isArray(row.subjects) ? row.subjects : [])
      .map(function(x) { return String(x).slice(0, 80); }).slice(0, 32);
    const maxConsec = Math.max(1, Math.min(12, Number(row.maxConsec) || 4));
    const dayTimes = {};
    const srcDayTimes = row.dayTimes && typeof row.dayTimes === 'object' ? row.dayTimes : {};
    allowedDays.forEach(function(day) {
      if (!Array.isArray(srcDayTimes[day])) return;
      dayTimes[day] = srcDayTimes[day]
        .map(String).filter(function(x) { return timeRe.test(x); }).slice(0, 32);
    });

    return {
      id: id,
      name: String(row.name || '').trim().slice(0, 80),
      days: days,
      times: times,
      dayTimes: dayTimes,
      subjects: subjects,
      maxConsec: maxConsec,
      active: row.active !== false,
      calendarManaged: row.calendarManaged === true
    };
  });
}

function rmCalendarValidateId_(value) {
  const id = String(value || '').trim();
  if (!id || id.length > 320 || /[\s<>]/.test(id) || id.indexOf('@') < 1) throw new Error('올바른 Google Calendar ID를 입력하세요.');
  return id;
}

function rmCalendarReadDynamicIds_(props) {
  const raw = props.getProperty(RM_DYNAMIC_CALENDAR_IDS_KEY) || '{}';
  let parsed = {};
  try { parsed = JSON.parse(raw); } catch (_) { parsed = {}; }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
}

function rmCalendarParseBody_(e) {
  const text = e && e.postData && e.postData.contents
    ? String(e.postData.contents)
    : '{}';
  const parsed = JSON.parse(text || '{}');
  return parsed && parsed.payload ? parsed.payload : parsed;
}

function rmCalendarIds_() {
  const ids = {};
  Object.keys(RM_CALENDAR_IDS).forEach(function(id) {
    ids[id] = RM_CALENDAR_IDS[id];
  });
  const alexId = String(PropertiesService.getScriptProperties().getProperty(RM_ALEX_CALENDAR_ID_KEY) || '').trim();
  if (alexId) ids.alex = alexId;
  const dynamicIds = rmCalendarReadDynamicIds_(PropertiesService.getScriptProperties());
  Object.keys(dynamicIds).forEach(function(id) {
    if (!Object.prototype.hasOwnProperty.call(ids, id)) ids[id] = String(dynamicIds[id] || '').trim();
  });
  return ids;
}

function rmCalendarBuildBusy_(body) {
  const startedAt = Date.now();
  const now = new Date();
  const from = rmCalendarParseDate_(body.from) || new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const requestedTo = rmCalendarParseDate_(body.to);
  const to = requestedTo || new Date(from.getTime() + 31 * 24 * 60 * 60 * 1000);
  if (to <= from) throw new Error('Invalid date range');
  if (to.getTime() - from.getTime() > 62 * 24 * 60 * 60 * 1000) {
    throw new Error('Date range too large');
  }

  const instructors = {};
  const diagnostics = {};
  const calendarIds = rmCalendarIds_();
  Object.keys(calendarIds).forEach(function(id) {
    const oneStartedAt = Date.now();
    const cal = CalendarApp.getCalendarById(calendarIds[id]);
    if (!cal) throw new Error('Calendar unavailable: ' + id);
    const events = cal.getEvents(from, to);
    const busy = [];
    events.forEach(function(ev) {
      if (!ev || ev.isAllDayEvent()) return;
      if (ev.getTransparency && ev.getTransparency() === CalendarApp.EventTransparency.TRANSPARENT) return;
      const start = ev.getStartTime();
      const end = ev.getEndTime();
      if (!start || !end || end <= start) return;
      busy.push({
        start: Utilities.formatDate(start, RM_CALENDAR_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX"),
        end: Utilities.formatDate(end, RM_CALENDAR_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX")
      });
    });
    const merged = rmCalendarMerge_(busy);
    instructors[id] = merged;
    diagnostics[id] = {
      rawEvents: events.length,
      busyIntervals: merged.length,
      elapsedMs: Date.now() - oneStartedAt
    };
  });

  return {
    ok: true,
    schema: 'rm-calendar-live-v1',
    generatedAt: Utilities.formatDate(now, RM_CALENDAR_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX"),
    timezone: RM_CALENDAR_TIMEZONE,
    privacy: 'busy-times-only-no-event-content',
    elapsedMs: Date.now() - startedAt,
    diagnostics: diagnostics,
    range: {
      from: Utilities.formatDate(from, RM_CALENDAR_TIMEZONE, 'yyyy-MM-dd'),
      to: Utilities.formatDate(to, RM_CALENDAR_TIMEZONE, 'yyyy-MM-dd')
    },
    instructors: instructors
  };
}

function rmCalendarParseDate_(value) {
  const s = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const p = s.split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2], 0, 0, 0, 0);
}

function rmCalendarMerge_(rows) {
  const items = (rows || []).map(function(x) {
    return { start: new Date(x.start), end: new Date(x.end) };
  }).filter(function(x) {
    return Number.isFinite(x.start.getTime()) && Number.isFinite(x.end.getTime()) && x.end > x.start;
  }).sort(function(a, b) { return a.start - b.start; });

  const merged = [];
  items.forEach(function(x) {
    const last = merged[merged.length - 1];
    if (last && x.start <= last.end) {
      if (x.end > last.end) last.end = x.end;
    } else {
      merged.push({ start: x.start, end: x.end });
    }
  });
  return merged.map(function(x) {
    return {
      start: Utilities.formatDate(x.start, RM_CALENDAR_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX"),
      end: Utilities.formatDate(x.end, RM_CALENDAR_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX")
    };
  });
}

function rmCalendarJson_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function rmCalendarJsonp_(callback, obj) {
  const name = String(callback || '');
  if (!/^[A-Za-z_$][A-Za-z0-9_$]{0,80}$/.test(name)) {
    return rmCalendarJson_({ ok: false, status: 'invalid_callback' });
  }
  return ContentService
    .createTextOutput(name + '(' + JSON.stringify(obj) + ');')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}
