import { generateBackupFileName } from '@helpers/backup-file.helper';
import { describeError, errorMessage } from '@helpers/format.helper';
import { Result } from '@models/result.model';
import { Logger } from '@nestjs/common';
import Client from 'ssh2-sftp-client';
import { TargetService } from './target.service';

/**
 * A source that writes one file per run into its own folder on the target (File, GitHub, GitLab, MongoDB).
 * The sequence is the same for all of them: connect, make sure the folder exists, write the backup, apply retention,
 * close the connection.
 */
export abstract class ArchiveSource {
  protected abstract readonly logger: Logger;
  /** Name in the report mail. */
  protected abstract readonly name: string;
  /** Folder below TARGET_DIRECTORY. */
  protected abstract readonly folder: string;
  protected abstract readonly fileExtension: string;

  protected constructor(protected readonly target: TargetService) {}

  /** Whether the source's variables are set. */
  protected abstract isEnabled(): boolean;

  /**
   * Writes the backup to `targetFile`. Returns the problems that left the backup incomplete but still worth keeping
   * (e.g. one repository that could not be cloned); throws when there is nothing worth keeping.
   */
  protected abstract createBackup(client: Client, targetFile: string): Promise<string[]>;

  public async run(): Promise<Result | undefined> {
    if (!this.isEnabled()) {
      this.logger.log(`${this.name} is not configured, skipping.`);
      return undefined;
    }

    this.logger.log(`Running ${this.name} backup...`);
    const directory = `${this.target.directory}/${this.folder}`;
    const targetFile = `${directory}/${generateBackupFileName(this.fileExtension)}`;

    try {
      return await this.target.withClient(async (client) => {
        await this.target.ensureDirectory(client, directory);

        let problems: string[];
        try {
          problems = await this.createBackup(client, targetFile);
        } catch (error) {
          await this.target.removeFile(client, targetFile);
          throw error;
        }

        const size = await this.target.fileSize(client, targetFile);
        // Retention runs only after a new backup exists, so a failing source never loses its old backups.
        const previousSizes = await this.target.cleanupDirectory(client, directory);

        if (problems.length > 0) {
          this.logger.error(`${this.name} backup is incomplete: ${problems.join('; ')}`);
          return { name: this.name, success: false, size, previousSizes, message: problems.join('; ') };
        }
        this.logger.log(`${this.name} backup completed.`);
        return { name: this.name, success: true, size, previousSizes };
      });
    } catch (error) {
      this.logger.error(`${this.name} backup failed: ${describeError(error)}`);
      return { name: this.name, success: false, size: -1, previousSizes: [], message: errorMessage(error) };
    }
  }
}
