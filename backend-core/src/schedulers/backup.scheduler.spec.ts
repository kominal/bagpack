import { Health } from '@models/health.model';
import { Result } from '@models/result.model';
import { BackupScheduler } from './backup.scheduler';

describe('BackupScheduler', () => {
  const health: Health = { status: 'SUCCESS', diskUsage: 40 };
  const mongoResult: Result = { name: 'MongoDB', success: true, size: 10, previousSizes: [] };

  function createScheduler(fileRun: () => Promise<Result | undefined>): { scheduler: BackupScheduler; sendResultMail: jest.Mock } {
    const sendResultMail = jest.fn().mockResolvedValue(undefined);
    const source = (result: Result | undefined): { run: () => Promise<Result | undefined> } => ({ run: () => Promise.resolve(result) });
    const scheduler = new BackupScheduler({ run: fileRun } as never, source(undefined) as never, source(undefined) as never, source(mongoResult) as never, { run: () => Promise.resolve([]) } as never, { sendResultMail } as never, { run: () => Promise.resolve(health) } as never);
    return { scheduler, sendResultMail };
  }

  it('mails the results of the configured sources', async () => {
    const { scheduler, sendResultMail } = createScheduler(() => Promise.resolve(undefined));

    await expect(scheduler.run()).resolves.toBe(true);
    expect(sendResultMail).toHaveBeenCalledWith([mongoResult], health, expect.any(Number));
  });

  it('skips a run that starts while another one is in progress', async () => {
    let release: () => void = () => undefined;
    const blocked = new Promise<undefined>((resolve) => {
      release = () => resolve(undefined);
    });
    const { scheduler, sendResultMail } = createScheduler(() => blocked);

    const first = scheduler.run();
    await expect(scheduler.run()).resolves.toBe(false);
    release();
    await expect(first).resolves.toBe(true);

    expect(sendResultMail).toHaveBeenCalledTimes(1);
    // The guard is released afterwards.
    await expect(scheduler.run()).resolves.toBe(true);
  });

  it('releases the guard when a run throws', async () => {
    const { scheduler } = createScheduler(() => Promise.reject(new Error('boom')));

    await expect(scheduler.run()).resolves.toBe(true);
    await expect(scheduler.run()).resolves.toBe(true);
  });
});
