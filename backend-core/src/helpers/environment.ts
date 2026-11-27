export const ENVIRONMENT = Symbol('ENVIRONMENT');

/** One `name:path` entry of FILE_PATHS / RSYNC__PATHS. */
export interface NamedPath {
  name: string;
  path: string;
}

export interface TargetEnvironment {
  username: string;
  host: string;
  port: number;
  privateKey: string;
  directory: string;
  /** Public host key of the target (`<type> <base64>`). Without it the host key is not verified. */
  hostKey?: string;
}

export interface Environment {
  /** Prefix of the report mail's subject, usually the name of the server that is backed up. */
  name?: string;
  target: TargetEnvironment;
  mail?: { connectionString: string; sender: string; recipients: string[] };
  file?: { paths: NamedPath[] };
  github?: { organization: string; token: string };
  gitlab?: { url: string; groupId: string; accessToken: string };
  mongodb?: { connectionString: string };
  rsync?: { paths: NamedPath[]; syncOnly: boolean };
}

export class EnvironmentError extends Error {
  public constructor(public readonly problems: string[]) {
    super(`Invalid configuration:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  }
}

function value(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const raw = env[key]?.trim();
  return raw === '' ? undefined : raw;
}

function parseNamedPaths(key: string, raw: string, problems: string[]): NamedPath[] {
  const paths: NamedPath[] = [];
  for (const entry of raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)) {
    const separator = entry.indexOf(':');
    const name = separator > 0 ? entry.slice(0, separator).trim() : '';
    const path = separator > 0 ? entry.slice(separator + 1).trim() : '';
    if (!name || !path) {
      problems.push(`${key}: "${entry}" is not of the form <name>:<path>`);
    } else if (!/^[\w.-]+$/.test(name)) {
      problems.push(`${key}: the name "${name}" may only contain letters, digits, ".", "_" and "-"`);
    } else {
      paths.push({ name, path });
    }
  }
  return paths;
}

function parseTarget(env: NodeJS.ProcessEnv, problems: string[]): TargetEnvironment {
  const connectionString = value(env, 'TARGET_CONNECTION_STRING');
  const privateKey = env.TARGET_SSH_PRIVATE_KEY?.trim() ? env.TARGET_SSH_PRIVATE_KEY : undefined;
  const directory = value(env, 'TARGET_DIRECTORY')?.replace(/\/+$/, '');
  const hostKey = value(env, 'TARGET_HOST_KEY');

  let username = '';
  let host = '';
  let port = 22;

  if (!connectionString) {
    problems.push('TARGET_CONNECTION_STRING is not set (format: <username>@<hostname>[:<port>])');
  } else {
    const match = /^([^@\s]+)@([^@:\s]+)(?::(\d+))?$/.exec(connectionString);
    if (!match) {
      problems.push('TARGET_CONNECTION_STRING must have the format <username>@<hostname>[:<port>]');
    } else {
      username = match[1];
      host = match[2];
      port = match[3] ? parseInt(match[3], 10) : 22;
    }
  }
  if (!privateKey) {
    problems.push('TARGET_SSH_PRIVATE_KEY is not set');
  }
  if (!directory) {
    problems.push('TARGET_DIRECTORY is not set');
  } else if (!directory.startsWith('/')) {
    problems.push('TARGET_DIRECTORY must be an absolute path');
  }
  if (hostKey && !/^\S+ \S+$/.test(hostKey)) {
    problems.push('TARGET_HOST_KEY must have the format "<key type> <base64 key>", e.g. the output of `ssh-keyscan -t ed25519 <host>` without the host name');
  }

  return { username, host, port, privateKey: privateKey ?? '', directory: directory ?? '', hostKey };
}

/**
 * Reads the whole configuration once. A source is switched on by setting all of its variables; a source with only
 * some of them set is reported as a problem instead of being skipped silently.
 */
export function readEnvironment(env: NodeJS.ProcessEnv = process.env): Environment {
  const problems: string[] = [];

  const environment: Environment = { name: value(env, 'NAME'), target: parseTarget(env, problems) };

  const group = (keys: string[]): (string | undefined)[] | undefined => {
    const values = keys.map((key) => value(env, key));
    if (values.every((entry) => entry === undefined)) {
      return undefined;
    }
    const missing = keys.filter((_, index) => values[index] === undefined);
    if (missing.length > 0) {
      problems.push(`${missing.join(', ')} must be set together with ${keys.filter((key) => !missing.includes(key)).join(', ')}`);
      return undefined;
    }
    return values;
  };

  const mail = group(['MAIL_CONNECTION_STRING', 'MAIL_SENDER', 'MAIL_RECIPIENTS']) as string[] | undefined;
  if (mail) {
    const recipients = mail[2]
      .split(',')
      .map((recipient) => recipient.trim())
      .filter(Boolean);
    environment.mail = { connectionString: mail[0], sender: mail[1], recipients };
  }

  const filePaths = value(env, 'FILE_PATHS');
  if (filePaths) {
    environment.file = { paths: parseNamedPaths('FILE_PATHS', filePaths, problems) };
  }

  const github = group(['GITHUB_ORGANIZATION', 'GITHUB_PASSWORD']) as string[] | undefined;
  if (github) {
    environment.github = { organization: github[0], token: github[1] };
  }

  const gitlab = group(['GITLAB_URL', 'GITLAB_GROUP_ID', 'GITLAB_ACCESS_TOKEN']) as string[] | undefined;
  if (gitlab) {
    environment.gitlab = { url: gitlab[0].replace(/^https?:\/\//, '').replace(/\/+$/, ''), groupId: gitlab[1], accessToken: gitlab[2] };
  }

  const mongodb = value(env, 'MONGODB_CONNECTION_STRING');
  if (mongodb) {
    environment.mongodb = { connectionString: mongodb };
  }

  const rsyncPaths = value(env, 'RSYNC__PATHS');
  const rsyncMode = value(env, 'RSYNC__MODE');
  if (rsyncMode && rsyncMode !== 'SYNC_ONLY') {
    problems.push('RSYNC__MODE must be SYNC_ONLY or unset');
  }
  if (rsyncPaths) {
    environment.rsync = { paths: parseNamedPaths('RSYNC__PATHS', rsyncPaths, problems), syncOnly: rsyncMode === 'SYNC_ONLY' };
  }

  if (problems.length > 0) {
    throw new EnvironmentError(problems);
  }
  return environment;
}
