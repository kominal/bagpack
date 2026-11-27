import { FakeTargetService } from '../test/fake-target';
import { diskUsageStatus, HealthService, parseDiskUsage } from './health.service';

const DF_OUTPUT = `Filesystem     1024-blocks      Used Available Capacity Mounted on
/dev/sdb1        961301832 778654464 133742056      86% /backup
`;

describe('HealthService', () => {
  it('reads the capacity column of df -P', () => {
    expect(parseDiskUsage(DF_OUTPUT)).toBe(86);
    expect(parseDiskUsage('df: /backup: No such file or directory')).toBe(-1);
  });

  it('maps the usage to a status', () => {
    expect(diskUsageStatus(79)).toBe('SUCCESS');
    expect(diskUsageStatus(80)).toBe('WARNING');
    expect(diskUsageStatus(90)).toBe('ERROR');
    expect(diskUsageStatus(-1)).toBe('ERROR');
  });

  it('asks for the file system of the backup directory, not the root', async () => {
    const target = new FakeTargetService();
    target.remoteOutput = () => DF_OUTPUT;

    await expect(new HealthService(target).run()).resolves.toEqual({ status: 'WARNING', diskUsage: 86 });
    expect(target.remoteCommands).toEqual([`df -P '/backup'`]);
  });

  it('reports an error when the target cannot be asked', async () => {
    const target = new FakeTargetService();
    target.remoteOutput = () => {
      throw new Error('ssh failed: Connection refused');
    };

    await expect(new HealthService(target).run()).resolves.toEqual({ status: 'ERROR', diskUsage: -1 });
  });
});
