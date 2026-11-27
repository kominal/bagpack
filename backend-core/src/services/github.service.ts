import { uploadArchive } from '@helpers/archive.helper';
import { ENVIRONMENT, Environment } from '@helpers/environment';
import { errorMessage } from '@helpers/format.helper';
import { getJson } from '@helpers/http.helper';
import { Inject, Injectable, Logger } from '@nestjs/common';
import simpleGit from 'simple-git';
import Client from 'ssh2-sftp-client';
import { dirSync } from 'tmp';
import { ArchiveSource } from './archive-source';
import { TargetService } from './target.service';

const PAGE_SIZE = 100;

interface GitHubRepository {
  name: string;
  clone_url?: string;
}

/** Clones every repository of a GitHub organisation and uploads them as one archive. */
@Injectable()
export class GitHubService extends ArchiveSource {
  protected readonly logger = new Logger(GitHubService.name);
  protected readonly name = 'GitHub';
  protected readonly folder = 'github';
  protected readonly fileExtension = 'zip';

  public constructor(
    target: TargetService,
    @Inject(ENVIRONMENT) private readonly environment: Environment,
  ) {
    super(target);
  }

  protected isEnabled(): boolean {
    return !!this.environment.github;
  }

  protected async createBackup(client: Client, targetFile: string): Promise<string[]> {
    const { organization, token } = this.environment.github as NonNullable<Environment['github']>;

    const repositories = await this.listRepositories(organization, token);
    this.logger.log(`Found ${repositories.length} repositories. Cloning...`);

    const problems: string[] = [];
    const tmpDir = dirSync({ unsafeCleanup: true });
    try {
      for (const repository of repositories) {
        if (!repository.clone_url) {
          continue;
        }
        this.logger.log(`Cloning repository ${repository.name}...`);
        try {
          await this.clone(repository.clone_url.replace('https://', `https://${token}@`), `${tmpDir.name}/${repository.name}`);
        } catch (error) {
          problems.push(`${repository.name}: ${errorMessage(error)}`);
        }
      }

      if (repositories.length > 0 && problems.length === repositories.length) {
        throw new Error(`No repository could be cloned. First error: ${problems[0]}`);
      }

      this.logger.log('Creating archive...');
      await uploadArchive(client, targetFile, [{ directory: tmpDir.name, destination: false }], this.logger, { level: 9 });
    } finally {
      tmpDir.removeCallback();
    }
    return problems;
  }

  /** All repositories of the organisation; the API returns at most 100 per page. */
  protected async listRepositories(organization: string, token: string): Promise<GitHubRepository[]> {
    const repositories: GitHubRepository[] = [];
    for (let page = 1; ; page += 1) {
      const { data } = await getJson<GitHubRepository[]>(`https://api.github.com/orgs/${encodeURIComponent(organization)}/repos?type=all&per_page=${PAGE_SIZE}&page=${page}`, {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'bagpack',
      });
      repositories.push(...data);
      if (data.length < PAGE_SIZE) {
        return repositories;
      }
    }
  }

  protected async clone(url: string, directory: string): Promise<void> {
    await simpleGit().clone(url, directory);
  }
}
