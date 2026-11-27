export interface Result {
  name: string;
  success: boolean;
  /** Size of the new backup in bytes; -1 when none was written, 0 for a source that only syncs. */
  size: number;
  /** Sizes of up to three previous backups, newest first. */
  previousSizes: number[];
  /** What went wrong, for the report mail. */
  message?: string;
}
