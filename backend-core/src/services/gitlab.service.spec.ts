import { uploadArchive } from '@helpers/archive.helper';
import { FakeTargetService, TEST_ENVIRONMENT } from '../test/fake-target';
import { GitLabService } from './gitlab.service';

jest.mock('@helpers/archive.helper');

const ENVIRONMENT = { ...TEST_ENVIRONMENT, gitlab: { url: 'gitlab.example.com', groupId: '1', accessToken: 'glpat-secret' } };

class TestGitLabService extends GitLabService {
  public readonly cloned: string[] = [];
  public failing: string[] = [];

  protected override clone(url: string, directory: string): Promise<void> {
    const relative = directory.split('/').slice(-2).join('/');
    if (this.failing.includes(directory.split('/').pop() ?? '')) {
      return Promise.reject(new Error(`fatal: unable to access '${url}'`));
    }
    this.cloned.push(relative);
    return Promise.resolve();
  }
}

const project = (path: string): { path: string; http_url_to_repo: string } => ({ path, http_url_to_repo: `https://gitlab.example.com/${path}.git` });

/** Answers the API from a table of `path?page` → [items, next page]. */
function mockApi(pages: Record<string, [unknown[], string]>): jest.SpyInstance {
  return jest.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = new URL(input as string);
    const key = `${url.pathname.replace('/api/v4/', '')}?${url.searchParams.get('page') ?? ''}`;
    const [items, next] = pages[key] ?? [[], ''];
    return Promise.resolve(new Response(JSON.stringify(items), { status: 200, headers: { 'x-next-page': next } }));
  });
}

describe('GitLabService', () => {
  let target: FakeTargetService;

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 10, 27, 2, 0, 0), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    target = new FakeTargetService(ENVIRONMENT);
    jest.mocked(uploadArchive).mockImplementation((_client, targetFile) => {
      target.client.files.set(targetFile, 2048);
      return Promise.resolve();
    });
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('follows x-next-page through projects and nested subgroups', async () => {
    const fetchSpy = mockApi({
      'groups/1/projects?1': [[project('a')], '2'],
      'groups/1/projects?2': [[project('b')], ''],
      'groups/1/subgroups?1': [[{ id: 2, full_path: 'root/sub' }], ''],
      'groups/2/subgroups?1': [[{ id: 3, full_path: 'root/sub/deep' }], ''],
      'groups/2/projects?1': [[project('c')], ''],
      'groups/3/projects?1': [[project('d')], ''],
    });
    const service = new TestGitLabService(target, ENVIRONMENT);

    await expect(service.run()).resolves.toEqual({ name: 'GitLab', success: true, size: 2048, previousSizes: [] });
    expect(service.cloned.map((path) => path.split('/').pop())).toEqual(['a', 'b', 'c', 'd']);
    expect(service.cloned.slice(2)).toEqual(['sub/c', 'deep/d']);
    expect(fetchSpy).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: expect.objectContaining({ 'PRIVATE-TOKEN': 'glpat-secret' }) as unknown }));
  });

  it('ends when the server sends no x-next-page header at all', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response(JSON.stringify([]), { status: 200 })));

    await new TestGitLabService(target, ENVIRONMENT).run();

    // One request each for the group's projects and its subgroups.
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('reports a failure when a project cannot be cloned', async () => {
    mockApi({ 'groups/1/projects?1': [[project('a'), project('b')], ''] });
    const service = new TestGitLabService(target, ENVIRONMENT);
    service.failing = ['b'];

    await expect(service.run()).resolves.toEqual({ name: 'GitLab', success: false, size: 2048, previousSizes: [], message: "b: fatal: unable to access 'https://***@gitlab.example.com/b.git'" });
  });
});
