import { setTimeout as sleep } from 'timers/promises';

/** Pauses before the second, third, ... attempt to connect to the target. */
export const CONNECT_RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000, 120_000];

/**
 * What the OpenSSH client prints when the connection ended before the login. The remote command has not started then,
 * so running it again is safe; an error in the middle of a command does not match.
 */
const CONNECT_FAILURE = /kex_exchange_identification|banner exchange|ssh: connect to host|connection (closed|reset) by \S+ port \d+/i;

/** A refused login or a wrong host key stays wrong; repeating it would only get this server blocked by the target. */
const PERMANENT_FAILURE = /authentication methods failed|permission denied|verification failed|host denied/i;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** For errors of the OpenSSH client and rsync, whose connection and command are one step. */
export function isConnectFailure(error: unknown): boolean {
  return CONNECT_FAILURE.test(messageOf(error)) && !PERMANENT_FAILURE.test(messageOf(error));
}

/** For errors of an attempt that only connects. */
export function isTemporaryFailure(error: unknown): boolean {
  return !PERMANENT_FAILURE.test(messageOf(error));
}

/** Runs `action` again after a pause while `shouldRetry` accepts its error; throws the last error. */
export async function withRetry<T>(action: () => Promise<T>, shouldRetry: (error: unknown) => boolean, onRetry: (error: unknown, delayMs: number) => void, delaysMs: number[] = CONNECT_RETRY_DELAYS_MS): Promise<T> {
  for (const delayMs of delaysMs) {
    try {
      return await action();
    } catch (error) {
      if (!shouldRetry(error)) {
        throw error;
      }
      onRetry(error, delayMs);
      await sleep(delayMs);
    }
  }
  return action();
}
