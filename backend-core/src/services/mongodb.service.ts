import { streamCommand } from '@helpers/command.helper';
import { ENVIRONMENT, Environment } from '@helpers/environment';
import { redactCredentials } from '@helpers/format.helper';
import { Inject, Injectable, Logger } from '@nestjs/common';
import Client from 'ssh2-sftp-client';
import { ArchiveSource } from './archive-source';
import { TargetService } from './target.service';

const TIMEOUT = '30m';
// Exit code of coreutils `timeout` when the time limit was reached.
const TIMEOUT_EXIT_CODE = 124;

/** Streams a gzipped `mongodump` archive of the whole deployment to the target. */
@Injectable()
export class MongoDBService extends ArchiveSource {
  protected readonly logger = new Logger(MongoDBService.name);
  protected readonly name = 'MongoDB';
  protected readonly folder = 'mongodb';
  protected readonly fileExtension = 'archive.gz';

  public constructor(
    target: TargetService,
    @Inject(ENVIRONMENT) private readonly environment: Environment,
  ) {
    super(target);
  }

  protected isEnabled(): boolean {
    return !!this.environment.mongodb;
  }

  protected async createBackup(client: Client, targetFile: string): Promise<string[]> {
    const { connectionString } = this.environment.mongodb as NonNullable<Environment['mongodb']>;

    const dump = streamCommand('timeout', ['--kill-after=5s', TIMEOUT, 'mongodump', '--uri', connectionString, '--readPreference=secondary', '--archive', '--gzip']);

    // mongodump reports its normal progress on stderr.
    dump.stderr.on('data', (data: Buffer) => {
      const text = redactCredentials(data.toString().trimEnd());
      if (text) {
        this.logger.log(text);
      }
    });

    // The upload ends when mongodump closes its output, whether it succeeded or not; only the exit code tells.
    const [, exitCode] = await Promise.all([client.put(dump.stdout, targetFile), dump.exit]);

    if (exitCode === TIMEOUT_EXIT_CODE) {
      throw new Error(`mongodump did not finish within ${TIMEOUT}`);
    }
    if (exitCode !== 0) {
      throw new Error(`mongodump exited with ${exitCode === null ? 'a signal' : `code ${exitCode}`}`);
    }
    return [];
  }
}
