import { isConnectFailure, isTemporaryFailure, withRetry } from './retry.helper';

const RESET = 'rsync failed: kex_exchange_identification: read: Connection reset by peer';

describe('withRetry', () => {
  it('repeats until the action succeeds', async () => {
    const action = jest.fn().mockRejectedValueOnce(new Error(RESET)).mockRejectedValueOnce(new Error(RESET)).mockResolvedValue('done');
    const onRetry = jest.fn();

    await expect(withRetry(action, isConnectFailure, onRetry, [0, 0, 0])).resolves.toBe('done');
    expect(action).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it('throws the last error once the attempts are used up', async () => {
    const action = jest.fn().mockRejectedValue(new Error(RESET));

    await expect(withRetry(action, isConnectFailure, jest.fn(), [0, 0])).rejects.toThrow(RESET);
    expect(action).toHaveBeenCalledTimes(3);
  });

  it('does not repeat an error that is not accepted', async () => {
    const action = jest.fn().mockRejectedValue(new Error('zip failed: disk full'));

    await expect(withRetry(action, isConnectFailure, jest.fn(), [0, 0])).rejects.toThrow('disk full');
    expect(action).toHaveBeenCalledTimes(1);
  });
});

describe('isConnectFailure', () => {
  it.each([RESET, 'ssh failed: Connection closed by 192.0.2.1 port 22', 'ssh failed: ssh: connect to host backup port 22: Connection timed out', 'ssh failed: Connection timed out during banner exchange'])('accepts "%s"', (message) => {
    expect(isConnectFailure(new Error(message))).toBe(true);
  });

  it.each(['ssh failed: client_loop: send disconnect: Broken pipe', 'ssh failed: bagpack@backup: Permission denied (publickey).', 'ssh failed: Host key verification failed.'])('rejects "%s"', (message) => {
    expect(isConnectFailure(new Error(message))).toBe(false);
  });
});

describe('isTemporaryFailure', () => {
  it('accepts a dropped connection but not a refused login or host key', () => {
    expect(isTemporaryFailure(new Error('getConnection: read ECONNRESET'))).toBe(true);
    expect(isTemporaryFailure(new Error('getConnection: All configured authentication methods failed'))).toBe(false);
    expect(isTemporaryFailure(new Error('getConnection: Host denied (verification failed)'))).toBe(false);
  });
});
