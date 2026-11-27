import { describeError, msToTime } from '@helpers/format.helper';
import { Result } from '@models/result.model';
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { FileService } from '@services/file.service';
import { GitHubService } from '@services/github.service';
import { GitLabService } from '@services/gitlab.service';
import { HealthService } from '@services/health.service';
import { MailService } from '@services/mail.service';
import { MongoDBService } from '@services/mongodb.service';
import { RsyncService } from '@services/rsync.service';

@Injectable()
export class BackupScheduler {
  private readonly logger = new Logger(BackupScheduler.name);

  private running = false;

  public constructor(
    private readonly fileService: FileService,
    private readonly gitHubService: GitHubService,
    private readonly gitLabService: GitLabService,
    private readonly mongoDBService: MongoDBService,
    private readonly rsyncService: RsyncService,
    private readonly mailService: MailService,
    private readonly healthService: HealthService,
  ) {}

  /**
   * Runs all configured sources one after another and mails the report. Called every night and once when the
   * container starts; a call while a run is in progress is skipped, so two runs never write to the target at once.
   *
   * @returns false when the call was skipped.
   */
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  public async run(): Promise<boolean> {
    if (this.running) {
      this.logger.warn('A backup run is still in progress, skipping this one.');
      return false;
    }
    this.running = true;
    try {
      const start = Date.now();
      this.logger.log('Running backup process...');

      const results: (Result | undefined)[] = [];
      results.push(await this.fileService.run());
      results.push(await this.gitHubService.run());
      results.push(await this.gitLabService.run());
      results.push(await this.mongoDBService.run());
      results.push(...(await this.rsyncService.run()));

      const health = await this.healthService.run();
      const duration = Date.now() - start;
      this.logger.log(`Process completed in ${msToTime(duration)}`);

      await this.mailService.sendResultMail(
        results.filter((result): result is Result => !!result),
        health,
        duration,
      );
    } catch (error) {
      this.logger.error(`Error during backup process: ${describeError(error)}`);
    } finally {
      this.running = false;
    }
    return true;
  }
}
