import { streamCommand } from '@helpers/command.helper';
import { Readable } from 'stream';
import { FakeTargetService, TEST_ENVIRONMENT } from '../test/fake-target';
import { MongoDBService } from './mongodb.service';

jest.mock('@helpers/command.helper');

const ENVIRONMENT = { ...TEST_ENVIRONMENT, mongodb: { connectionString: 'mongodb://user:secret@mongo.example.com/admin' } };

function mockDump(output: string, exitCode: number | null): void {
  jest.mocked(streamCommand).mockReturnValue({ stdout: Readable.from([Buffer.from(output)]), stderr: Readable.from([]), exit: Promise.resolve(exitCode) });
}

describe('MongoDBService', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 10, 27, 2, 0, 0), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] }));
  afterEach(() => jest.useRealTimers());

  it('is skipped without a connection string', async () => {
    await expect(new MongoDBService(new FakeTargetService(), TEST_ENVIRONMENT).run()).resolves.toBeUndefined();
    expect(streamCommand).not.toHaveBeenCalled();
  });

  it('uploads the dump and reports its size', async () => {
    const target = new FakeTargetService(ENVIRONMENT);
    target.client.files.set('/backup/mongodb/2026-11-26_02-00-00.archive.gz', 9);
    mockDump('archive-bytes', 0);

    await expect(new MongoDBService(target, ENVIRONMENT).run()).resolves.toEqual({ name: 'MongoDB', success: true, size: 13, previousSizes: [9] });
    expect(target.client.files.get('/backup/mongodb/2026-11-27_02-00-00.archive.gz')).toBe(13);
    expect(streamCommand).toHaveBeenCalledWith('timeout', ['--kill-after=5s', '30m', 'mongodump', '--uri', 'mongodb://user:secret@mongo.example.com/admin', '--readPreference=secondary', '--archive', '--gzip']);
  });

  it('fails and removes the partial upload when mongodump exits with an error', async () => {
    const target = new FakeTargetService(ENVIRONMENT);
    target.client.files.set('/backup/mongodb/2026-11-01_02-00-00.archive.gz', 9);
    mockDump('partial', 1);

    await expect(new MongoDBService(target, ENVIRONMENT).run()).resolves.toEqual({ name: 'MongoDB', success: false, size: -1, previousSizes: [], message: 'mongodump exited with code 1' });
    expect(target.client.files.has('/backup/mongodb/2026-11-27_02-00-00.archive.gz')).toBe(false);
    // A failed run must not thin out the old backups.
    expect(target.client.files.has('/backup/mongodb/2026-11-01_02-00-00.archive.gz')).toBe(true);
  });

  it('names the timeout when mongodump runs too long', async () => {
    mockDump('', 124);
    const result = await new MongoDBService(new FakeTargetService(ENVIRONMENT), ENVIRONMENT).run();
    expect(result).toMatchObject({ success: false, message: 'mongodump did not finish within 30m' });
  });
});
