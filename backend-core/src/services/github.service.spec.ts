import { uploadArchive } from '@helpers/archive.helper';
import { FakeTargetService, TEST_ENVIRONMENT } from '../test/fake-target';
import { GitHubService } from './github.service';

jest.mock('@helpers/archive.helper');

const ENVIRONMENT = { ...TEST_ENVIRONMENT, github: { organization: 'kominal', token: 'ghp_secret' } };

class TestGitHubService extends GitHubService {
  public readonly cloned: string[] = [];
  public failing: string[] = [];

  protected override clone(url: string, directory: string): Promise<void> {
    const name = directory.split('/').pop() ?? '';
    if (this.failing.includes(name)) {
      return Promise.reject(new Error(`fatal: unable to access '${url}'`));
    }
    this.cloned.push(url);
    return Promise.resolve();
  }
}

function mockRepositories(count: number): jest.SpyInstance {
  const repositories = Array.from({ length: count }, (_, index) => ({ name: `repo-${index}`, clone_url: `https://github.com/kominal/repo-${index}.git` }));
  return jest.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const page = parseInt(new URL(input as string).searchParams.get('page') ?? '1', 10);
    return Promise.resolve(new Response(JSON.stringify(repositories.slice((page - 1) * 100, page * 100)), { status: 200 }));
  });
}

describe('GitHubService', () => {
  let target: FakeTargetService;

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 10, 27, 2, 0, 0), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    target = new FakeTargetService(ENVIRONMENT);
    jest.mocked(uploadArchive).mockImplementation((_client, targetFile) => {
      target.client.files.set(targetFile, 4096);
      return Promise.resolve();
    });
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reads every page of the repository list', async () => {
    const fetchSpy = mockRepositories(230);
    const service = new TestGitHubService(target, ENVIRONMENT);

    await expect(service.run()).resolves.toEqual({ name: 'GitHub', success: true, size: 4096, previousSizes: [] });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(service.cloned).toHaveLength(230);
    expect(service.cloned[0]).toBe('https://ghp_secret@github.com/kominal/repo-0.git');
  });

  it('asks for a further page when the last one was full', async () => {
    const fetchSpy = mockRepositories(100);
    await new TestGitHubService(target, ENVIRONMENT).run();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('keeps the archive but reports a failure when a repository cannot be cloned, without leaking the token', async () => {
    mockRepositories(3);
    const service = new TestGitHubService(target, ENVIRONMENT);
    service.failing = ['repo-1'];

    const result = await service.run();

    expect(result).toEqual({ name: 'GitHub', success: false, size: 4096, previousSizes: [], message: "repo-1: fatal: unable to access 'https://***@github.com/kominal/repo-1.git'" });
    expect(service.cloned).toHaveLength(2);
  });

  it('fails without an upload when the API rejects the token', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 401, statusText: 'Unauthorized' }));

    const result = await new TestGitHubService(target, ENVIRONMENT).run();

    expect(result).toMatchObject({ success: false, size: -1 });
    expect(uploadArchive).not.toHaveBeenCalled();
  });
});
