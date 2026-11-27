import { buildReportRows, overallStatus, renderReport } from './report.helper';

describe('report', () => {
  const results = [
    { name: 'MongoDB', success: true, size: 2048, previousSizes: [1024, 1024] },
    { name: 'GitHub', success: false, size: -1, previousSizes: [], message: 'No repository could be cloned.' },
  ];

  it('builds one row per source plus disk usage and runtime', () => {
    const rows = buildReportRows(results, { status: 'WARNING', diskUsage: 85 }, 65_000, [
      { health: { status: 'SUCCESS', diskUsage: 70 }, duration: 60_000 },
      { health: { status: 'SUCCESS', diskUsage: 72 }, duration: 61_000 },
    ]);

    expect(rows).toEqual([
      { name: 'MongoDB', size: '2.00 KB', previousSizes: '1.00 KB, 1.00 KB', status: 'SUCCESS', message: undefined },
      { name: 'GitHub', size: '-', previousSizes: '-', status: 'ERROR', message: 'No repository could be cloned.' },
      { name: 'Disk usage', size: '85 %', previousSizes: '72 %, 70 %', status: 'WARNING' },
      { name: 'Runtime', size: '00:01:05', previousSizes: '00:01:01, 00:01:00', status: 'SUCCESS' },
    ]);
  });

  it('lets the disk usage drive its own row and the overall status', () => {
    const healthy = buildReportRows([results[0]], { status: 'SUCCESS', diskUsage: 40 }, 1000, []);
    const nearlyFull = buildReportRows([results[0]], { status: 'WARNING', diskUsage: 85 }, 1000, []);
    const unknown = buildReportRows([results[0]], { status: 'ERROR', diskUsage: -1 }, 1000, []);

    expect(overallStatus(healthy)).toBe('SUCCESS');
    expect(overallStatus(nearlyFull)).toBe('WARNING');
    expect(overallStatus(unknown)).toBe('ERROR');
    expect(unknown[1]).toMatchObject({ name: 'Disk usage', size: 'unknown', status: 'ERROR' });
  });

  it('renders escaped HTML with the status icons', () => {
    const html = renderReport(buildReportRows([{ name: 'Rsync - <data>', success: false, size: -1, previousSizes: [], message: 'rsync failed: "x" & y' }], { status: 'SUCCESS', diskUsage: 10 }, 1000, []));

    expect(html).toContain('Bagpack Backup Report');
    expect(html).toContain('Rsync - &lt;data&gt;');
    expect(html).toContain('rsync failed: &quot;x&quot; &amp; y');
    expect(html).toContain('cid:error.png');
    expect(html).toContain('cid:success.png');
    expect(html).not.toContain('<data>');
  });
});
