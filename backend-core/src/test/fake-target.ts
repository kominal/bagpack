import { Environment } from '@helpers/environment';
import { TargetService } from '@services/target.service';
import { Readable } from 'stream';
import Client from 'ssh2-sftp-client';

export const TEST_ENVIRONMENT: Environment = {
  target: { username: 'bagpack', host: 'backup.example.com', port: 22, privateKey: 'key', directory: '/backup' },
};

/** In-memory stand-in for the SFTP client: a map of file paths to sizes. */
export class FakeClient {
  public readonly files = new Map<string, number>();
  public readonly deleted: string[] = [];

  public list(directory: string): Promise<{ type: string; name: string }[]> {
    const entries = [...this.files.keys()].filter((path) => path.startsWith(`${directory}/`) && !path.slice(directory.length + 1).includes('/')).map((path) => ({ type: '-', name: path.slice(directory.length + 1) }));
    return Promise.resolve(entries);
  }

  public exists(): Promise<false | string> {
    return Promise.resolve('d');
  }

  public mkdir(): Promise<string> {
    return Promise.resolve('');
  }

  public stat(path: string): Promise<{ size: number }> {
    const size = this.files.get(path);
    return size === undefined ? Promise.reject(new Error(`No such file: ${path}`)) : Promise.resolve({ size });
  }

  public delete(path: string): Promise<string> {
    this.files.delete(path);
    this.deleted.push(path);
    return Promise.resolve('');
  }

  public async put(input: Readable, path: string): Promise<string> {
    let size = 0;
    this.files.set(path, 0);
    for await (const chunk of input) {
      size += (chunk as Buffer).length;
      this.files.set(path, size);
    }
    return '';
  }
}

/** TargetService whose connections are the given fake client and whose remote commands answer from a callback. */
export class FakeTargetService extends TargetService {
  public readonly client = new FakeClient();
  public readonly remoteCommands: string[] = [];
  public remoteOutput: (command: string) => string = () => '';

  public constructor(environment: Environment = TEST_ENVIRONMENT) {
    super(environment);
  }

  public override withClient<T>(action: (client: Client) => Promise<T>): Promise<T> {
    return action(this.client as unknown as Client);
  }

  public override runRemote(command: string): Promise<string> {
    this.remoteCommands.push(command);
    return new Promise((resolve) => resolve(this.remoteOutput(command)));
  }
}
