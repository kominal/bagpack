import { Health, HealthStatus } from '@models/health.model';
import { Result } from '@models/result.model';
import mjml2html from 'mjml';
import { bytesToSize, escapeHtml, msToTime } from './format.helper';

export interface ReportRun {
  health: Health;
  duration: number;
}

export interface ReportRow {
  name: string;
  size: string;
  previousSizes: string;
  status: HealthStatus;
  message?: string;
}

function formatDiskUsage(diskUsage: number): string {
  return diskUsage < 0 ? 'unknown' : `${diskUsage} %`;
}

/** One row per backup source, then the disk usage of the target and the runtime; `previousRuns` is oldest first. */
export function buildReportRows(results: Result[], health: Health, duration: number, previousRuns: ReportRun[]): ReportRow[] {
  const latestFirst = [...previousRuns].reverse();
  return [
    ...results.map((result): ReportRow => ({
      name: result.name,
      size: bytesToSize(result.size),
      previousSizes: result.previousSizes.map(bytesToSize).join(', ') || '-',
      status: result.success ? 'SUCCESS' : 'ERROR',
      message: result.message,
    })),
    {
      name: 'Disk usage',
      size: formatDiskUsage(health.diskUsage),
      previousSizes: latestFirst.map((run) => formatDiskUsage(run.health.diskUsage)).join(', ') || '-',
      status: health.status,
    },
    {
      name: 'Runtime',
      size: msToTime(duration),
      previousSizes: latestFirst.map((run) => msToTime(run.duration)).join(', ') || '-',
      status: 'SUCCESS',
    },
  ];
}

/** The worst status of all rows decides the icon in the subject. */
export function overallStatus(rows: ReportRow[]): HealthStatus {
  if (rows.some((row) => row.status === 'ERROR')) {
    return 'ERROR';
  }
  return rows.some((row) => row.status === 'WARNING') ? 'WARNING' : 'SUCCESS';
}

export function renderReport(rows: ReportRow[]): string {
  const cell = 'padding: 5px 15px 5px 0;';
  const renderedRows = rows.map((row) => {
    const message = row.message ? `<br /><span style="color: #b00020; font-size: 11px;">${escapeHtml(row.message)}</span>` : '';
    return `
          <tr style="border-bottom: 1px solid #e9e9e9;">
            <td style="${cell}">${escapeHtml(row.name)}${message}</td>
            <td style="${cell}">${escapeHtml(row.size)}</td>
            <td style="${cell}">${escapeHtml(row.previousSizes)}</td>
            <td style="${cell}"><img width="24px" alt="${row.status}" src="cid:${row.status.toLowerCase()}.png" /></td>
          </tr>`;
  });

  const template = `<mjml>
  <mj-body width="1000px">
    <mj-section>
      <mj-column>
        <mj-image width="100px" src="cid:logo.png"></mj-image>
        <mj-text align="center" font-weight="bold">Bagpack Backup Report</mj-text>
        <mj-divider border-color="#051b56"></mj-divider>
        <mj-table>
          <tr style="border-bottom: 1px solid #e9e9e9; font-weight: bold;">
            <td style="${cell}">Process</td>
            <td style="${cell}">Size</td>
            <td style="${cell}">Previous (latest first)</td>
            <td style="${cell}">Status</td>
          </tr>${renderedRows.join('')}
        </mj-table>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`;

  return mjml2html(template).html;
}
