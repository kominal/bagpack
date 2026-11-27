import { describeError, shellQuote } from '@helpers/format.helper';
import { Health, HealthStatus } from '@models/health.model';
import { Injectable, Logger } from '@nestjs/common';
import { TargetService } from './target.service';

export const DISK_USAGE_WARNING_PERCENT = 80;
export const DISK_USAGE_ERROR_PERCENT = 90;

export function diskUsageStatus(diskUsage: number): HealthStatus {
  if (diskUsage < 0 || diskUsage >= DISK_USAGE_ERROR_PERCENT) {
    return 'ERROR';
  }
  return diskUsage >= DISK_USAGE_WARNING_PERCENT ? 'WARNING' : 'SUCCESS';
}

/** Reads the capacity column of `df -P <directory>` (POSIX format: one header line, one line per file system). */
export function parseDiskUsage(output: string): number {
  const lines = output.trim().split('\n');
  const match = /\s(\d+)%\s/.exec(lines[lines.length - 1] ?? '');
  return match ? parseInt(match[1], 10) : -1;
}

/** How full the file system is that holds the backups. */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  public constructor(private readonly target: TargetService) {}

  public async run(): Promise<Health> {
    this.logger.log('Reading disk usage of the target...');
    try {
      const diskUsage = parseDiskUsage(await this.target.runRemote(`df -P ${shellQuote(this.target.directory)}`));
      if (diskUsage < 0) {
        this.logger.error('The disk usage of the target could not be read from the df output.');
      }
      return { status: diskUsageStatus(diskUsage), diskUsage };
    } catch (error) {
      this.logger.error(`Failed to read the disk usage of the target: ${describeError(error)}`);
      return { status: 'ERROR', diskUsage: -1 };
    }
  }
}
