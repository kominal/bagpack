export function bytesToSize(bytes: number): string {
  if (bytes < 0) {
    return '-';
  }
  if (bytes === 0) {
    return '0 Bytes';
  }
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), sizes.length - 1);
  return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${sizes[index]}`;
}

export function msToTime(duration: number): string {
  const pad = (part: number): string => String(part).padStart(2, '0');
  const seconds = Math.floor((duration / 1000) % 60);
  const minutes = Math.floor((duration / (1000 * 60)) % 60);
  const hours = Math.floor(duration / (1000 * 60 * 60));
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Quotes one argument for the shell of the target server (remote ssh commands are always parsed by a shell). */
export function shellQuote(argument: string): string {
  return `'${argument.replace(/'/g, `'\\''`)}'`;
}

/**
 * Removes credentials embedded in URLs (`https://<token>@host/…`, `mongodb://user:password@host`) so that clone and
 * dump errors can be logged.
 */
export function redactCredentials(text: string): string {
  return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1***@');
}

export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return redactCredentials(error.stack ?? error.message);
  }
  return redactCredentials(typeof error === 'string' ? error : JSON.stringify(error));
}

export function errorMessage(error: unknown): string {
  return redactCredentials(error instanceof Error ? error.message : String(error));
}
