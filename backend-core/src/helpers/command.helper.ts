import { ChildProcessByStdio, execFile, spawn } from 'child_process';
import { Readable } from 'stream';

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;

/**
 * Runs a program with an argument array (never through a shell, so values from the configuration cannot change the
 * command) and resolves with its standard output.
 */
export function runCommand(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { maxBuffer: MAX_OUTPUT_BYTES }, (error, stdout, stderr) => {
      if (error) {
        const details = stderr.trim();
        reject(new Error(`${command} failed: ${details || error.message}`, { cause: error }));
      } else {
        resolve(stdout);
      }
    });
  });
}

export interface StreamingCommand {
  stdout: Readable;
  stderr: Readable;
  /** Resolves with the exit code once the process has ended; null when it was killed by a signal. */
  exit: Promise<number | null>;
}

/** Starts a program whose standard output is consumed as a stream (mongodump writes the archive there). */
export function streamCommand(command: string, args: string[]): StreamingCommand {
  const child: ChildProcessByStdio<null, Readable, Readable> = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const exit = new Promise<number | null>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => resolve(code));
  });
  return { stdout: child.stdout, stderr: child.stderr, exit };
}
