import { uploadArchive } from '@helpers/archive.helper';
import { ENVIRONMENT, Environment } from '@helpers/environment';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { existsSync } from 'fs';
import Client from 'ssh2-sftp-client';
import { ArchiveSource } from './archive-source';
import { TargetService } from './target.service';

/** Zips local directories (`FILE_PATHS`, each `<name>:<path>`) into one archive. */
@Injectable()
export class FileService extends ArchiveSource {
  protected readonly logger = new Logger(FileService.name);
  protected readonly name = 'File';
  protected readonly folder = 'file';
  protected readonly fileExtension = 'zip';

  public constructor(
    target: TargetService,
    @Inject(ENVIRONMENT) private readonly environment: Environment,
  ) {
    super(target);
  }

  protected isEnabled(): boolean {
    return !!this.environment.file;
  }

  protected async createBackup(client: Client, targetFile: string): Promise<string[]> {
    const paths = this.environment.file?.paths ?? [];
    const missing = paths.filter(({ path }) => !existsSync(path));
    const present = paths.filter(({ path }) => existsSync(path));

    if (present.length === 0) {
      throw new Error(`None of the configured paths exists: ${paths.map(({ path }) => path).join(', ')}`);
    }

    await uploadArchive(
      client,
      targetFile,
      present.map(({ name, path }) => ({ directory: path, destination: name })),
      this.logger,
    );

    return missing.map(({ name, path }) => `${name}: ${path} does not exist`);
  }
}
