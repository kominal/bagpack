import { ENVIRONMENT, readEnvironment } from '@helpers/environment';
import { MailerModule } from '@nestjs-modules/mailer';
import { Module, OnApplicationBootstrap } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { BackupScheduler } from '@schedulers/backup.scheduler';
import { FileService } from '@services/file.service';
import { GitHubService } from '@services/github.service';
import { GitLabService } from '@services/gitlab.service';
import { HealthService } from '@services/health.service';
import { MailService } from '@services/mail.service';
import { MongoDBService } from '@services/mongodb.service';
import { RsyncService } from '@services/rsync.service';
import { TargetService } from '@services/target.service';

@Module({
  imports: [
    // Without mail settings the transport only renders the message; MailService does not send in that case anyway.
    MailerModule.forRoot({ transport: process.env.MAIL_CONNECTION_STRING?.trim() ? process.env.MAIL_CONNECTION_STRING.trim() : { jsonTransport: true } }),
    ScheduleModule.forRoot(),
  ],
  providers: [{ provide: ENVIRONMENT, useFactory: () => readEnvironment() }, TargetService, BackupScheduler, FileService, GitHubService, GitLabService, MongoDBService, RsyncService, MailService, HealthService],
})
export class AppModule implements OnApplicationBootstrap {
  public constructor(private readonly backupScheduler: BackupScheduler) {}

  // A fresh container backs up right away (Marc's decision, Nov 2026); the nightly run follows the cron.
  public onApplicationBootstrap(): void {
    void this.backupScheduler.run();
  }
}
