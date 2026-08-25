const RM_ADMIN_TIMEZONE = 'Asia/Seoul';
const RM_ADMIN_OWNER_EMAIL = 'ryanmembers.rmhq@gmail.com';
const RM_ADMIN_ALEX_EMAIL = 'popeidiswhat03@naver.com';
const RM_ADMIN_RYAN_EMAIL = 'bat.life.r@gmail.com';
const RM_ADMIN_ALEX_CALENDAR_NAME = 'RM 알렉스';
const RM_ADMIN_DAVID_SOURCE_ID = 'parkdavid0211@gmail.com';
const RM_ADMIN_ALEX_CALENDAR_ID_KEY = 'RM_ALEX_CALENDAR_ID';
const RM_ADMIN_DAVID_BACKUP_CALENDAR_ID_KEY = 'RM_DAVID_BACKUP_CALENDAR_ID_20260825';
const RM_ADMIN_DAVID_BACKUP_FILE_ID_KEY = 'RM_DAVID_BACKUP_FILE_ID_20260825';
const RM_ADMIN_DAVID_BACKUP_COMPLETE_KEY = 'RM_DAVID_BACKUP_COMPLETE_20260825';

/**
 * One-time admin utility for Ryan Members Calendar operations.
 *
 * IMPORTANT
 * - Run this Apps Script while signed in as ryanmembers.rmhq@gmail.com.
 * - That account will become the OWNER of calendars created here.
 * - No existing calendar/event is modified or deleted by these functions.
 */

function rmAdminAssertOwner_() {
  const effective = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (effective !== RM_ADMIN_OWNER_EMAIL.toLowerCase()) {
    throw new Error('Wrong execution account. Run as ' + RM_ADMIN_OWNER_EMAIL + ', current effective user: ' + (effective || '(unknown)'));
  }
  return effective;
}

/**
 * Run once to provision Alex's company-owned calendar.
 * Owner: RMHQ operations account
 * Editor: Alex
 * Viewer: Ryan personal admin account
 *
 * Returns the created/reused calendar ID. The ID is also saved in Script Properties
 * under RM_ALEX_CALENDAR_ID; RM_Calendar_API.gs reads that property dynamically.
 */
function rmAdminProvisionAlexCalendar() {
  rmAdminAssertOwner_();
  const props = PropertiesService.getScriptProperties();
  let calendar = null;
  const savedId = String(props.getProperty(RM_ADMIN_ALEX_CALENDAR_ID_KEY) || '').trim();

  if (savedId) {
    calendar = CalendarApp.getCalendarById(savedId);
  }

  if (!calendar) {
    const owned = CalendarApp.getOwnedCalendarsByName(RM_ADMIN_ALEX_CALENDAR_NAME) || [];
    if (owned.length > 1) {
      throw new Error('Duplicate owned calendars named "' + RM_ADMIN_ALEX_CALENDAR_NAME + '". Resolve duplicates before provisioning.');
    }
    calendar = owned[0] || CalendarApp.createCalendar(RM_ADMIN_ALEX_CALENDAR_NAME, {
      description: 'Ryan Members instructor lesson calendar - Alex. Company-owned operational source calendar.',
      timeZone: RM_ADMIN_TIMEZONE
    });
  }

  // A non-Gmail address can still be a Google Account. addEditor will fail clearly
  // if Google cannot grant Calendar access to this identity.
  calendar.addEditor(RM_ADMIN_ALEX_EMAIL);
  calendar.addViewer(RM_ADMIN_RYAN_EMAIL);

  props.setProperty(RM_ADMIN_ALEX_CALENDAR_ID_KEY, calendar.getId());

  const result = {
    ok: true,
    calendarName: calendar.getName(),
    calendarId: calendar.getId(),
    owner: Session.getEffectiveUser().getEmail(),
    alexEditor: RM_ADMIN_ALEX_EMAIL,
    ryanViewer: RM_ADMIN_RYAN_EMAIL,
    nextStep: 'Deploy the updated RM_Calendar_API.gs Web App version; the scheduler will then read Alex by instructor id.'
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

/**
 * Creates a company-owned point-in-time snapshot of David's shared original calendar.
 *
 * Snapshot strategy:
 * - Read-only source: David primary calendar shared to the operations account.
 * - Destination: a NEW company-owned backup calendar.
 * - Range: 2020-01-01 through 2027-12-31 (exclusive end 2028-01-01).
 * - Recurring events are intentionally flattened into concrete occurrences. This makes
 *   the archive independent of David's future edits/deletions or loss of share access.
 * - Guest lists are NOT copied and no invitations are sent.
 * - Title, description, location, start/end and all-day status are preserved.
 * - A JSON snapshot/index is additionally written to the executing account's Drive.
 *
 * The function is idempotent after a completed snapshot. If a previous run stopped
 * midway, it reports the incomplete archive instead of silently treating it as done.
 */
function rmAdminBackupDavidCalendar() {
  rmAdminAssertOwner_();
  const props = PropertiesService.getScriptProperties();
  const existingCalendarId = String(props.getProperty(RM_ADMIN_DAVID_BACKUP_CALENDAR_ID_KEY) || '').trim();
  const existingFileId = String(props.getProperty(RM_ADMIN_DAVID_BACKUP_FILE_ID_KEY) || '').trim();
  const existingComplete = String(props.getProperty(RM_ADMIN_DAVID_BACKUP_COMPLETE_KEY) || '') === '1';
  if (existingCalendarId) {
    const existing = CalendarApp.getCalendarById(existingCalendarId);
    if (existing && existingComplete) {
      const result = {
        ok: true,
        alreadyBackedUp: true,
        backupCalendarId: existingCalendarId,
        backupFileId: existingFileId || null,
        backupCalendarName: existing.getName()
      };
      Logger.log(JSON.stringify(result, null, 2));
      return result;
    }
    if (existing && !existingComplete) {
      throw new Error('A previous David backup stopped before completion. Incomplete archive: ' + existing.getName() + ' (' + existingCalendarId + '). Inspect it before retrying so events are not duplicated.');
    }
  }

  const source = CalendarApp.getCalendarById(RM_ADMIN_DAVID_SOURCE_ID);
  if (!source) {
    throw new Error('David source calendar is not accessible: ' + RM_ADMIN_DAVID_SOURCE_ID);
  }

  const stamp = Utilities.formatDate(new Date(), RM_ADMIN_TIMEZONE, 'yyyy-MM-dd HHmm');
  const backupName = 'BACKUP 데이빗 강사소유 원본 ' + stamp;
  const dest = CalendarApp.createCalendar(backupName, {
    description: 'Point-in-time archive copied from David shared original calendar. Created by Ryan Members operations.',
    timeZone: RM_ADMIN_TIMEZONE
  });

  props.setProperty(RM_ADMIN_DAVID_BACKUP_CALENDAR_ID_KEY, dest.getId());
  props.deleteProperty(RM_ADMIN_DAVID_BACKUP_COMPLETE_KEY);

  // Ryan personal account gets read access to the company-owned archive.
  dest.addViewer(RM_ADMIN_RYAN_EMAIL);

  const from = new Date(2020, 0, 1, 0, 0, 0, 0);
  const to = new Date(2028, 0, 1, 0, 0, 0, 0);
  const events = source.getEvents(from, to);
  const index = [];
  let copied = 0;
  let failed = 0;

  events.forEach(function(ev) {
    try {
      const title = ev.getTitle() || '(제목 없음)';
      const description = ev.getDescription() || '';
      const location = ev.getLocation() || '';
      const options = {
        description: description,
        location: location
      };
      let created;

      if (ev.isAllDayEvent()) {
        created = dest.createAllDayEvent(
          title,
          ev.getAllDayStartDate(),
          ev.getAllDayEndDate(),
          options
        );
      } else {
        created = dest.createEvent(
          title,
          ev.getStartTime(),
          ev.getEndTime(),
          options
        );
      }

      index.push({
        sourceEventId: ev.getId(),
        backupEventId: created.getId(),
        title: title,
        allDay: ev.isAllDayEvent(),
        start: Utilities.formatDate(ev.getStartTime(), RM_ADMIN_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX"),
        end: Utilities.formatDate(ev.getEndTime(), RM_ADMIN_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX")
      });
      copied++;
    } catch (err) {
      failed++;
      index.push({
        sourceEventId: (function(){ try { return ev.getId(); } catch (_) { return null; } })(),
        title: (function(){ try { return ev.getTitle(); } catch (_) { return null; } })(),
        error: err && err.message ? err.message : String(err)
      });
    }
  });

  const snapshot = {
    schema: 'rm-calendar-backup-v1',
    createdAt: Utilities.formatDate(new Date(), RM_ADMIN_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX"),
    createdBy: Session.getEffectiveUser().getEmail(),
    sourceCalendarId: RM_ADMIN_DAVID_SOURCE_ID,
    sourceCalendarName: source.getName(),
    range: { from: '2020-01-01', toExclusive: '2028-01-01' },
    backupCalendarId: dest.getId(),
    backupCalendarName: dest.getName(),
    recurringPolicy: 'flattened-occurrences',
    guestsCopied: false,
    copied: copied,
    failed: failed,
    events: index
  };

  const jsonName = 'RM_David_Calendar_Backup_' + Utilities.formatDate(new Date(), RM_ADMIN_TIMEZONE, 'yyyyMMdd_HHmm') + '.json';
  const file = DriveApp.createFile(jsonName, JSON.stringify(snapshot, null, 2), MimeType.PLAIN_TEXT);

  props.setProperty(RM_ADMIN_DAVID_BACKUP_FILE_ID_KEY, file.getId());
  props.setProperty(RM_ADMIN_DAVID_BACKUP_COMPLETE_KEY, '1');

  const result = {
    ok: failed === 0,
    copied: copied,
    failed: failed,
    backupCalendarId: dest.getId(),
    backupCalendarName: dest.getName(),
    backupFileId: file.getId(),
    backupFileName: file.getName()
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

/**
 * One-click wrapper. David backup is deliberately attempted first and both steps are
 * isolated, so an invalid Alex Google identity cannot prevent David's archive.
 */
function rmAdminProvisionAlexAndBackupDavid() {
  const result = {};
  try {
    result.davidBackup = rmAdminBackupDavidCalendar();
  } catch (err) {
    result.davidBackup = { ok: false, error: err && err.message ? err.message : String(err) };
  }
  try {
    result.alex = rmAdminProvisionAlexCalendar();
  } catch (err) {
    result.alex = { ok: false, error: err && err.message ? err.message : String(err) };
  }
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}
