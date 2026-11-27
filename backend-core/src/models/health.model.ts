export type HealthStatus = 'SUCCESS' | 'WARNING' | 'ERROR';

export interface Health {
  status: HealthStatus;
  /** Used space of the file system that holds the backups, in percent; -1 when it could not be read. */
  diskUsage: number;
}
