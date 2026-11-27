import { selectBackupsToDelete, sortBackups } from '@helpers/backup-file.helper';
import { runCommand } from '@helpers/command.helper';
import { ENVIRONMENT, Environment } from '@helpers/environment';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { writeFileSync } from 'fs';
import Client from 'ssh2-sftp-client';
import { fileSync } from 'tmp';

/** Host key algorithms ssh2 may negotiate for a given key type (an RSA key is offered under three names). */
function hostKeyAlgorithms(keyType: string): string[] {
  return keyType === 'ssh-rsa' ? ['rsa-sha2-512', 'rsa-sha2-256', 'ssh-rsa'] : [keyType];
}

/**
 * The server the backups are written to. Files go through SFTP; commands (`df`, `zip`) and rsync go through the
 * OpenSSH client, which reads the private key from the ssh-agent started by `start.sh`.
 */
@Injectable()
export class TargetService {
  private readonly logger = new Logger(TargetService.name);

  private knownHostsFile?: string;
  private warnedAboutHostKey = false;

  public constructor(@Inject(ENVIRONMENT) private readonly environment: Environment) {}

  public get directory(): string {
    return this.environment.target.directory;
  }

  /** `<user>@<host>` as the OpenSSH client and rsync expect it. */
  public get address(): string {
    return `${this.environment.target.username}@${this.environment.target.host}`;
  }

  /** Opens an SFTP connection for the duration of `action` and closes it whatever happens. */
  public async withClient<T>(action: (client: Client) => Promise<T>): Promise<T> {
    const { host, port, username, privateKey, hostKey } = this.environment.target;
    const client = new Client();
    const [keyType, expectedKey] = hostKey ? hostKey.split(' ') : [];

    this.warnAboutMissingHostKey();
    await client.connect({
      host,
      port,
      username,
      privateKey,
      keepaliveInterval: 10000,
      ...(hostKey
        ? {
            algorithms: { serverHostKey: hostKeyAlgorithms(keyType) as never },
            hostVerifier: (key: Buffer): boolean => key.toString('base64') === expectedKey,
          }
        : {}),
    });
    try {
      return await action(client);
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  /** Options for the OpenSSH client: port and host key policy. */
  public sshOptions(): string[] {
    const { host, port, hostKey } = this.environment.target;
    if (!hostKey) {
      this.warnAboutMissingHostKey();
      return ['-p', String(port), '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null', '-o', 'LogLevel=ERROR'];
    }
    if (!this.knownHostsFile) {
      const file = fileSync({ prefix: 'bagpack-known-hosts-' });
      writeFileSync(file.name, `${port === 22 ? host : `[${host}]:${port}`} ${hostKey}\n`);
      this.knownHostsFile = file.name;
    }
    return ['-p', String(port), '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${this.knownHostsFile}`];
  }

  /** Runs a command on the target. The command is parsed by the remote shell, so quote its arguments with `shellQuote`. */
  public runRemote(command: string): Promise<string> {
    return runCommand('ssh', [...this.sshOptions(), this.address, command]);
  }

  public async ensureDirectory(client: Client, directory: string): Promise<void> {
    if (!(await client.exists(directory))) {
      await client.mkdir(directory, true);
    }
  }

  public async fileSize(client: Client, path: string): Promise<number> {
    return (await client.stat(path)).size;
  }

  /** Removes a file that may or may not exist, e.g. the partial upload of a failed backup. */
  public async removeFile(client: Client, path: string): Promise<void> {
    try {
      await client.delete(path, true);
    } catch {
      // The connection may be gone; the leftover is reported through the failed result.
    }
  }

  /**
   * Applies the retention rules to a backup directory and returns the sizes of the three backups before the newest
   * one (newest first), read before anything is deleted.
   */
  public async cleanupDirectory(client: Client, directory: string): Promise<number[]> {
    const names = (await client.list(directory)).filter((file) => file.type === '-').map((file) => file.name);

    const previous = sortBackups(names).slice(1, 4);
    const previousSizes: number[] = [];
    for (const name of previous) {
      previousSizes.push(await this.fileSize(client, `${directory}/${name}`));
    }

    for (const name of selectBackupsToDelete(names)) {
      this.logger.log(`Removing expired backup ${directory}/${name}`);
      await client.delete(`${directory}/${name}`);
    }

    return previousSizes;
  }

  private warnAboutMissingHostKey(): void {
    if (!this.environment.target.hostKey && !this.warnedAboutHostKey) {
      this.warnedAboutHostKey = true;
      this.logger.warn('TARGET_HOST_KEY is not set: the identity of the target server is not verified.');
    }
  }
}
