import { generateBackupFileName } from '@helpers/backup-file.helper';
import { runCommand } from '@helpers/command.helper';
import { ENVIRONMENT, Environment, NamedPath } from '@helpers/environment';
import { describeError, errorMessage, shellQuote } from '@helpers/format.helper';
import { Result } from '@models/result.model';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { TargetService } from './target.service';

/**
 * Mirrors local directories (`RSYNC__PATHS`, each `<name>:<path>`) to `<target>/rsync/<name>/sync` and, unless
 * `RSYNC__MODE=SYNC_ONLY`, zips that mirror on the target into a dated archive that takes part in retention.
 *
 * rsync runs without `--delete`: with SYNC_ONLY the mirror is the only copy, and a file removed at the source must
 * not disappear from it.
 */
@Injectable()
export class RsyncService {
  private readonly logger = new Logger(RsyncService.name);

  public constructor(
    private readonly target: TargetService,
    @Inject(ENVIRONMENT) private readonly environment: Environment,
  ) {}

  public async run(): Promise<Result[]> {
    const { rsync } = this.environment;
    if (!rsync) {
      this.logger.log('Rsync is not configured, skipping.');
      return [];
    }

    this.logger.log('Running Rsync backup...');
    const results: Result[] = [];
    for (const path of rsync.paths) {
      const name = `Rsync - ${path.name}`;
      try {
        results.push({ name, ...(await this.backup(path, rsync.syncOnly)) });
      } catch (error) {
        this.logger.error(`${name} failed: ${describeError(error)}`);
        results.push({ name, success: false, size: -1, previousSizes: [], message: errorMessage(error) });
      }
    }
    return results;
  }

  private async backup({ name, path }: NamedPath, syncOnly: boolean): Promise<Omit<Result, 'name'>> {
    const targetPath = `${this.target.directory}/rsync/${name}`;
    const targetSyncPath = `${targetPath}/sync`;

    await this.target.withClient((client) => this.target.ensureDirectory(client, targetSyncPath));

    this.logger.log(`Syncing ${path}...`);
    // rsync splits the -e value at spaces itself; none of the options contains one.
    await runCommand('rsync', ['-e', `ssh ${this.target.sshOptions().join(' ')}`, '-az', path, `${this.target.address}:${targetSyncPath}`]);

    if (syncOnly) {
      return { success: true, size: 0, previousSizes: [] };
    }

    this.logger.log('Zipping the mirror on the target...');
    const targetFile = `${targetPath}/${generateBackupFileName('zip')}`;
    await this.target.runRemote(`zip -qr ${shellQuote(targetFile)} ${shellQuote(targetSyncPath)}`);

    return this.target.withClient(async (client) => {
      const size = await this.target.fileSize(client, targetFile);
      const previousSizes = await this.target.cleanupDirectory(client, targetPath);
      return { success: true, size, previousSizes };
    });
  }
}
