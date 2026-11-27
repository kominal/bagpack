import { generateBackupFileName } from '@helpers/backup-file.helper';
import { readFileSync } from 'fs';
import Client from 'ssh2-sftp-client';
import { FakeTargetService, TEST_ENVIRONMENT } from '../test/fake-target';

describe('TargetService', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 10, 27, 3, 0, 0) }));
  afterEach(() => jest.useRealTimers());

  it('applies retention, leaves other files alone and reports the three previous sizes', async () => {
    const target = new FakeTargetService();
    for (let index = 0; index < 20; index += 1) {
      target.client.files.set(`/backup/file/${generateBackupFileName('zip', new Date(2026, 10, 27 - index, 2, 0, 0))}`, 1000 - index);
    }
    target.client.files.set('/backup/file/README.txt', 5);
    target.client.files.set('/backup/file/sync/nested.zip', 5);

    const previousSizes = await target.cleanupDirectory(target.client as unknown as Client, '/backup/file');

    expect(previousSizes).toEqual([999, 998, 997]);
    // 20 daily backups from 8 to 27 November: the last 7 days stay, plus the Sundays 8 and 15 November.
    expect(target.client.deleted.map((path) => path.slice('/backup/file/'.length, '/backup/file/'.length + 10)).sort()).toEqual(['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20']);
    expect(target.client.files.has('/backup/file/README.txt')).toBe(true);
    expect(target.client.files.has('/backup/file/sync/nested.zip')).toBe(true);
  });

  it('does not verify the host key unless one is configured', () => {
    const options = new FakeTargetService().sshOptions();
    expect(options).toEqual(expect.arrayContaining(['-p', '22', 'StrictHostKeyChecking=no']));
  });

  it('pins the configured host key for the OpenSSH client', () => {
    const target = new FakeTargetService({ ...TEST_ENVIRONMENT, target: { ...TEST_ENVIRONMENT.target, port: 2222, hostKey: 'ssh-ed25519 AAAAC3Nza' } });
    const options = target.sshOptions();
    const knownHosts = options.find((option) => option.startsWith('UserKnownHostsFile='))?.slice('UserKnownHostsFile='.length);

    expect(options).toEqual(expect.arrayContaining(['-p', '2222', 'StrictHostKeyChecking=yes']));
    expect(knownHosts).toBeDefined();
    expect(readFileSync(knownHosts ?? '', 'utf8')).toBe('[backup.example.com]:2222 ssh-ed25519 AAAAC3Nza\n');
  });
});
