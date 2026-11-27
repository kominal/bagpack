import { ENVIRONMENT, Environment } from '@helpers/environment';
import { describeError } from '@helpers/format.helper';
import { ERROR_ICON, LOGO_ICON, SUCCESS_ICON, WARNING_ICON } from '@helpers/mail-icons';
import { buildReportRows, overallStatus, renderReport, ReportRun } from '@helpers/report.helper';
import { Health, HealthStatus } from '@models/health.model';
import { Result } from '@models/result.model';
import { ISendMailOptions, MailerService } from '@nestjs-modules/mailer';
import { Inject, Injectable, Logger } from '@nestjs/common';

const PREVIOUS_RUNS_SHOWN = 3;

const STATUS_ICONS: Record<HealthStatus, { emoji: string; image: string }> = {
  SUCCESS: { emoji: '✅', image: SUCCESS_ICON },
  WARNING: { emoji: '⚠️', image: WARNING_ICON },
  ERROR: { emoji: '❌', image: ERROR_ICON },
};

/** Sends the report mail after every run. */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  // Disk usage and runtime of earlier runs are only known for as long as the process lives; backup sizes are read
  // from the target and survive restarts.
  private previousRuns: ReportRun[] = [];

  public constructor(
    private readonly mailerService: MailerService,
    @Inject(ENVIRONMENT) private readonly environment: Environment,
  ) {}

  public async sendResultMail(results: Result[], health: Health, duration: number): Promise<void> {
    const rows = buildReportRows(results, health, duration, this.previousRuns);
    this.previousRuns = [...this.previousRuns, { health, duration }].slice(-PREVIOUS_RUNS_SHOWN);

    const { mail, name } = this.environment;
    if (!mail) {
      this.logger.warn('MAIL_CONNECTION_STRING, MAIL_SENDER and MAIL_RECIPIENTS are not set, skipping the report mail.');
      return;
    }

    const statuses = [...new Set(rows.map((row) => row.status))];
    const attachments: ISendMailOptions['attachments'] = [
      { filename: 'logo.png', path: LOGO_ICON, cid: 'logo.png', contentDisposition: 'inline' },
      ...statuses.map((status) => ({ filename: `${status.toLowerCase()}.png`, path: STATUS_ICONS[status].image, cid: `${status.toLowerCase()}.png`, contentDisposition: 'inline' as const })),
    ];

    try {
      await this.mailerService.sendMail({
        to: mail.recipients,
        from: `"Bagpack" <${mail.sender}>`,
        subject: `${STATUS_ICONS[overallStatus(rows)].emoji} ${name ? `| ${name} ` : ''}| Bagpack Backup Report`,
        html: renderReport(rows),
        attachments,
      });
      this.logger.log('Report mail sent.');
    } catch (error) {
      this.logger.error(`Failed to send the report mail: ${describeError(error)}`);
    }
  }
}
