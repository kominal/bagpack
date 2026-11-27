import { bytesToSize, describeError, escapeHtml, msToTime, redactCredentials, shellQuote } from './format.helper';

describe('format helpers', () => {
  it('formats sizes', () => {
    expect(bytesToSize(-1)).toBe('-');
    expect(bytesToSize(0)).toBe('0 Bytes');
    expect(bytesToSize(1536)).toBe('1.50 KB');
    expect(bytesToSize(5 * 1024 ** 3)).toBe('5.00 GB');
  });

  it('formats durations, also beyond a day', () => {
    expect(msToTime(3_723_000)).toBe('01:02:03');
    expect(msToTime(26 * 3_600_000)).toBe('26:00:00');
  });

  it('escapes HTML', () => {
    expect(escapeHtml(`<b>"Tom" & 'Jerry'</b>`)).toBe('&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;');
  });

  it('quotes shell arguments', () => {
    expect(shellQuote('/backup/my folder')).toBe(`'/backup/my folder'`);
    expect(shellQuote(`it's; rm -rf /`)).toBe(`'it'\\''s; rm -rf /'`);
  });

  it('removes credentials from URLs', () => {
    expect(redactCredentials("fatal: unable to access 'https://ghp_secret@github.com/kominal/flow.git/'")).toBe("fatal: unable to access 'https://***@github.com/kominal/flow.git/'");
    expect(redactCredentials('https://oauth2:glpat-secret@gitlab.example.com/a/b.git')).toBe('https://***@gitlab.example.com/a/b.git');
    expect(redactCredentials('mongodb+srv://user:p4ss@cluster.example.com/admin')).toBe('mongodb+srv://***@cluster.example.com/admin');
    expect(redactCredentials('https://github.com/kominal/flow.git')).toBe('https://github.com/kominal/flow.git');
  });

  it('redacts credentials in described errors', () => {
    expect(describeError(new Error('clone of https://token@github.com/a/b.git failed'))).not.toContain('token@');
  });
});
