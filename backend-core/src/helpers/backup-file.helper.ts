import dayjs, { Dayjs } from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';

dayjs.extend(customParseFormat);

/** Backups are named after their local creation time; retention reads the time back from the name. */
export const BACKUP_DATE_FORMAT = 'YYYY-MM-DD_HH-mm-ss';

const DAILY_RETENTION_DAYS = 7;
const WEEKLY_RETENTION_COUNT = 5;
const MONTHLY_RETENTION_COUNT = 12;

export function generateBackupFileName(fileExtension: string, now: Date = new Date()): string {
  return `${dayjs(now).format(BACKUP_DATE_FORMAT)}.${fileExtension}`;
}

/** The creation time encoded in a backup's name, or undefined for any file bagpack did not name itself. */
export function parseBackupDate(fileName: string): Dayjs | undefined {
  const date = dayjs(fileName.split('.')[0], BACKUP_DATE_FORMAT, true);
  return date.isValid() ? date : undefined;
}

interface DatedBackup {
  name: string;
  date: Dayjs;
}

function datedBackups(fileNames: string[]): DatedBackup[] {
  return fileNames
    .map((name) => ({ name, date: parseBackupDate(name) }))
    .filter((entry): entry is DatedBackup => entry.date !== undefined)
    .sort((a, b) => b.date.valueOf() - a.date.valueOf() || b.name.localeCompare(a.name));
}

/** File names that carry a backup timestamp, newest first. */
export function sortBackups(fileNames: string[]): string[] {
  return datedBackups(fileNames).map((entry) => entry.name);
}

/**
 * Retention: every backup of the last 7 days, the newest backup of each of the 5 most recent Sundays and the newest
 * backup of each of the 12 most recent firsts of a month. Everything else among the given names may be deleted.
 *
 * Names without a backup timestamp are never part of the result of {@link selectBackupsToDelete}: a file bagpack did
 * not create is not bagpack's to remove.
 */
export function selectBackupsToKeep(fileNames: string[], now: Date = new Date()): Set<string> {
  const keep = new Set<string>();
  const sundays = new Set<string>();
  const monthStarts = new Set<string>();
  const dailyLimit = dayjs(now).subtract(DAILY_RETENTION_DAYS, 'day');

  for (const { name, date } of datedBackups(fileNames)) {
    const day = date.format('YYYY-MM-DD');

    if (date.isAfter(dailyLimit)) {
      keep.add(name);
    }
    if (date.day() === 0 && !sundays.has(day) && sundays.size < WEEKLY_RETENTION_COUNT) {
      sundays.add(day);
      keep.add(name);
    }
    if (date.date() === 1 && !monthStarts.has(day) && monthStarts.size < MONTHLY_RETENTION_COUNT) {
      monthStarts.add(day);
      keep.add(name);
    }
  }

  return keep;
}

export function selectBackupsToDelete(fileNames: string[], now: Date = new Date()): string[] {
  const keep = selectBackupsToKeep(fileNames, now);
  return sortBackups(fileNames).filter((name) => !keep.has(name));
}
