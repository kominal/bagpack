import { Logger } from '@nestjs/common';
import { Transform, TransformCallback } from 'stream';

/** Pass-through stream that logs how much data went through it, so long uploads show progress in the log. */
export class ThroughputMeter extends Transform {
  private readonly logger = new Logger(ThroughputMeter.name);

  private totalBytes = 0;
  private readonly startTime = Date.now();
  private lastReportTime = this.startTime;
  private lastBytesReported = 0;
  private readonly intervalId: NodeJS.Timeout;

  public constructor(options: { reportInterval?: number } = {}) {
    super();
    this.intervalId = setInterval(() => this.reportProgress(), options.reportInterval ?? 2000);
    this.intervalId.unref();
  }

  public override _transform(chunk: Buffer | string, _encoding: BufferEncoding, callback: TransformCallback): void {
    this.totalBytes += chunk.length;
    callback(null, chunk);
  }

  public override _flush(callback: TransformCallback): void {
    this.reportProgress();
    clearInterval(this.intervalId);
    callback();
  }

  // Also reached when the pipeline fails, where _flush never runs.
  public override _destroy(error: Error | null, callback: (error?: Error | null) => void): void {
    clearInterval(this.intervalId);
    callback(error);
  }

  private reportProgress(): void {
    const currentTime = Date.now();
    const elapsedSeconds = (currentTime - this.startTime) / 1000;
    const secondsSinceLastReport = Math.max((currentTime - this.lastReportTime) / 1000, 0.001);
    const totalMegabytes = this.totalBytes / (1024 * 1024);
    const rate = (this.totalBytes - this.lastBytesReported) / (1024 * 1024) / secondsSinceLastReport;

    this.logger.log(`Elapsed: ${elapsedSeconds.toFixed(2)}s, total: ${totalMegabytes.toFixed(2)} MB, rate: ${rate.toFixed(2)} MB/s`);

    this.lastReportTime = currentTime;
    this.lastBytesReported = this.totalBytes;
  }
}
