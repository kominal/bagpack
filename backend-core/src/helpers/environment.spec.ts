import { EnvironmentError, readEnvironment } from './environment';

const TARGET = { TARGET_CONNECTION_STRING: 'bagpack@backup.example.com:2222', TARGET_SSH_PRIVATE_KEY: '-----BEGIN KEY-----\nabc\n-----END KEY-----\n', TARGET_DIRECTORY: '/backup/kominal01/' };

function problemsOf(env: NodeJS.ProcessEnv): string[] {
  try {
    readEnvironment(env);
  } catch (error) {
    if (error instanceof EnvironmentError) {
      return error.problems;
    }
    throw error;
  }
  return [];
}

describe('readEnvironment', () => {
  it('reads the target and leaves unconfigured sources out', () => {
    const environment = readEnvironment(TARGET);
    expect(environment.target).toEqual({ username: 'bagpack', host: 'backup.example.com', port: 2222, privateKey: TARGET.TARGET_SSH_PRIVATE_KEY, directory: '/backup/kominal01', hostKey: undefined });
    expect(environment.mail).toBeUndefined();
    expect(environment.file).toBeUndefined();
    expect(environment.github).toBeUndefined();
    expect(environment.gitlab).toBeUndefined();
    expect(environment.mongodb).toBeUndefined();
    expect(environment.rsync).toBeUndefined();
  });

  it('defaults to port 22', () => {
    expect(readEnvironment({ ...TARGET, TARGET_CONNECTION_STRING: 'bagpack@backup.example.com' }).target.port).toBe(22);
  });

  it('reads every source', () => {
    const environment = readEnvironment({
      ...TARGET,
      NAME: 'kominal01',
      TARGET_HOST_KEY: 'ssh-ed25519 AAAAC3Nza',
      MAIL_CONNECTION_STRING: 'smtps://user:secret@smtp.example.com',
      MAIL_SENDER: 'backup@example.com',
      MAIL_RECIPIENTS: 'a@example.com, b@example.com',
      FILE_PATHS: 'uploads:/data/uploads,config:/etc/app',
      GITHUB_ORGANIZATION: 'kominal',
      GITHUB_PASSWORD: 'token',
      GITLAB_URL: 'https://gitlab.example.com/',
      GITLAB_GROUP_ID: '42',
      GITLAB_ACCESS_TOKEN: 'glpat',
      MONGODB_CONNECTION_STRING: 'mongodb://user:secret@mongo/admin',
      RSYNC__PATHS: 'data:/data/',
      RSYNC__MODE: 'SYNC_ONLY',
    });

    expect(environment.name).toBe('kominal01');
    expect(environment.target.hostKey).toBe('ssh-ed25519 AAAAC3Nza');
    expect(environment.mail?.recipients).toEqual(['a@example.com', 'b@example.com']);
    expect(environment.file?.paths).toEqual([
      { name: 'uploads', path: '/data/uploads' },
      { name: 'config', path: '/etc/app' },
    ]);
    expect(environment.github).toEqual({ organization: 'kominal', token: 'token' });
    expect(environment.gitlab).toEqual({ url: 'gitlab.example.com', groupId: '42', accessToken: 'glpat' });
    expect(environment.rsync).toEqual({ paths: [{ name: 'data', path: '/data/' }], syncOnly: true });
  });

  it('reports every missing target variable at once', () => {
    expect(problemsOf({})).toEqual(['TARGET_CONNECTION_STRING is not set (format: <username>@<hostname>[:<port>])', 'TARGET_SSH_PRIVATE_KEY is not set', 'TARGET_DIRECTORY is not set']);
  });

  it('rejects a half-configured source instead of skipping it', () => {
    expect(problemsOf({ ...TARGET, GITHUB_ORGANIZATION: 'kominal' })).toEqual(['GITHUB_PASSWORD must be set together with GITHUB_ORGANIZATION']);
    expect(problemsOf({ ...TARGET, MAIL_SENDER: 'backup@example.com' })).toEqual(['MAIL_CONNECTION_STRING, MAIL_RECIPIENTS must be set together with MAIL_SENDER']);
  });

  it('rejects malformed values', () => {
    expect(problemsOf({ ...TARGET, TARGET_CONNECTION_STRING: 'backup.example.com' })).toEqual(['TARGET_CONNECTION_STRING must have the format <username>@<hostname>[:<port>]']);
    expect(problemsOf({ ...TARGET, TARGET_DIRECTORY: 'backup' })).toEqual(['TARGET_DIRECTORY must be an absolute path']);
    expect(problemsOf({ ...TARGET, FILE_PATHS: '/data/uploads' })).toEqual(['FILE_PATHS: "/data/uploads" is not of the form <name>:<path>']);
    expect(problemsOf({ ...TARGET, RSYNC__PATHS: 'my data:/data' })).toEqual(['RSYNC__PATHS: the name "my data" may only contain letters, digits, ".", "_" and "-"']);
    expect(problemsOf({ ...TARGET, RSYNC__MODE: 'MIRROR' })).toEqual(['RSYNC__MODE must be SYNC_ONLY or unset']);
  });
});
