import { generateBackupFileName, parseBackupDate, selectBackupsToDelete, selectBackupsToKeep, sortBackups } from './backup-file.helper';

/** A backup taken at 02:00 on each of the `days` days up to and including `last`. */
function dailyBackups(last: Date, days: number): string[] {
  return Array.from({ length: days }, (_, index) => generateBackupFileName('zip', new Date(last.getFullYear(), last.getMonth(), last.getDate() - index, 2, 0, 0)));
}

describe('backup file names', () => {
  it('round-trips the creation time through the name', () => {
    const name = generateBackupFileName('archive.gz', new Date(2026, 10, 27, 2, 0, 5));
    expect(name).toBe('2026-11-27_02-00-05.archive.gz');
    expect(parseBackupDate(name)?.toDate()).toEqual(new Date(2026, 10, 27, 2, 0, 5));
  });

  it('does not treat other files as backups', () => {
    expect(parseBackupDate('notes.txt')).toBeUndefined();
    expect(parseBackupDate('2026-11-27.zip')).toBeUndefined();
    expect(parseBackupDate('2026-13-40_02-00-00.zip')).toBeUndefined();
  });

  it('sorts newest first and leaves out other files', () => {
    expect(sortBackups(['2026-11-25_02-00-00.zip', 'readme.md', '2026-11-27_02-00-00.zip', '2026-11-26_02-00-00.zip'])).toEqual(['2026-11-27_02-00-00.zip', '2026-11-26_02-00-00.zip', '2026-11-25_02-00-00.zip']);
  });
});

describe('retention', () => {
  // Friday, 27 November 2026, one hour after the nightly run.
  const now = new Date(2026, 10, 27, 3, 0, 0);
  const backups = dailyBackups(now, 400);

  it('keeps the last 7 days, 5 Sundays and 12 firsts of the month out of 400 daily backups', () => {
    const keep = [...selectBackupsToKeep(backups, now)].sort().reverse();

    expect(keep).toEqual(
      [
        // last 7 days
        '2026-11-27',
        '2026-11-26',
        '2026-11-25',
        '2026-11-24',
        '2026-11-23',
        '2026-11-22',
        '2026-11-21',
        // further Sundays (22 November is already kept; 1 November is a Sunday and a first of the month)
        '2026-11-15',
        '2026-11-08',
        '2026-11-01',
        '2026-10-25',
        // further firsts of the month
        '2026-10-01',
        '2026-09-01',
        '2026-08-01',
        '2026-07-01',
        '2026-06-01',
        '2026-05-01',
        '2026-04-01',
        '2026-03-01',
        '2026-02-01',
        '2026-01-01',
        '2025-12-01',
      ].map((day) => `${day}_02-00-00.zip`),
    );
    expect(selectBackupsToDelete(backups, now)).toHaveLength(400 - 22);
  });

  it('keeps one backup per Sunday when a Sunday has several', () => {
    const names = ['2026-11-08_02-00-00.zip', '2026-11-08_14-30-00.zip', '2026-11-01_02-00-00.zip'];
    expect([...selectBackupsToKeep(names, now)].sort()).toEqual(['2026-11-01_02-00-00.zip', '2026-11-08_14-30-00.zip']);
    expect(selectBackupsToDelete(names, now)).toEqual(['2026-11-08_02-00-00.zip']);
  });

  it('never selects a file without a backup timestamp for deletion', () => {
    const names = ['authorized_keys', 'old-export.zip', 'sync', '2020-01-02_02-00-00.zip'];
    expect(selectBackupsToDelete(names, now)).toEqual(['2020-01-02_02-00-00.zip']);
  });

  it('deletes nothing while all backups are younger than a week', () => {
    expect(selectBackupsToDelete(dailyBackups(now, 7), now)).toEqual([]);
  });
});
