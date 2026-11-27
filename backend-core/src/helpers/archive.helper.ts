import { Logger } from '@nestjs/common';
import archiver from 'archiver';
import Client from 'ssh2-sftp-client';
import { pipeline } from 'stream/promises';
import { ThroughputMeter } from './throughput-meter';

export interface ArchiveEntry {
  /** Local directory to add. */
  directory: string;
  /** Folder inside the archive; `false` puts the directory's content at the archive's root. */
  destination: string | false;
}

export interface ArchiveOptions {
  /** zlib compression level (0-9); archiver's default when omitted. */
  level?: number;
  /** Interval of the progress log lines in milliseconds. */
  reportInterval?: number;
}

/** Zips local directories and streams the archive to a file on the target, without a local copy. */
export async function uploadArchive(client: Client, targetFile: string, entries: ArchiveEntry[], logger: Logger, options: ArchiveOptions = {}): Promise<void> {
  const archive = archiver('zip', options.level === undefined ? {} : { zlib: { level: options.level } });
  const output = client.createWriteStream(targetFile, { highWaterMark: 1024 * 1024 * 100 });

  archive.on('warning', (warning) => logger.warn(`Archive warning: ${warning.message}`));

  for (const entry of entries) {
    archive.directory(entry.directory, entry.destination);
  }

  // finalize() only ends the input; errors of either side reject the pipeline, which destroys all three streams.
  await Promise.all([pipeline(archive, new ThroughputMeter({ reportInterval: options.reportInterval ?? 10000 }), output), archive.finalize()]);
}
