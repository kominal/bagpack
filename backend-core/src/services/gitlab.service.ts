import { uploadArchive } from '@helpers/archive.helper';
import { ENVIRONMENT, Environment } from '@helpers/environment';
import { errorMessage } from '@helpers/format.helper';
import { getJson } from '@helpers/http.helper';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { mkdirSync } from 'fs';
import simpleGit from 'simple-git';
import Client from 'ssh2-sftp-client';
import { dirSync } from 'tmp';
import { ArchiveSource } from './archive-source';
import { TargetService } from './target.service';

const PAGE_SIZE = 100;
const MAX_PAGES = 1000;

interface GitLabGroup {
  id: number;
  full_path: string;
}

interface GitLabProject {
  path: string;
  http_url_to_repo: string;
}

/** Clones every project of a GitLab group, including all subgroups, and uploads them as one archive. */
@Injectable()
export class GitLabService extends ArchiveSource {
  protected readonly logger = new Logger(GitLabService.name);
  protected readonly name = 'GitLab';
  protected readonly folder = 'gitlab';
  protected readonly fileExtension = 'zip';

  public constructor(
    target: TargetService,
    @Inject(ENVIRONMENT) private readonly environment: Environment,
  ) {
    super(target);
  }

  protected isEnabled(): boolean {
    return !!this.environment.gitlab;
  }

  protected async createBackup(client: Client, targetFile: string): Promise<string[]> {
    const { groupId, accessToken } = this.environment.gitlab as NonNullable<Environment['gitlab']>;

    const problems: string[] = [];
    let cloned = 0;
    const tmpDir = dirSync({ unsafeCleanup: true });

    const cloneAll = async (projects: GitLabProject[], directory: string): Promise<void> => {
      mkdirSync(directory, { recursive: true });
      for (const project of projects) {
        this.logger.log(`Cloning ${directory}/${project.path}...`);
        try {
          await this.clone(project.http_url_to_repo.replace('https://', `https://oauth2:${accessToken}@`), `${directory}/${project.path}`);
          cloned += 1;
        } catch (error) {
          problems.push(`${project.path}: ${errorMessage(error)}`);
        }
      }
    };

    try {
      const rootProjects = await this.listPages<GitLabProject>(`groups/${encodeURIComponent(groupId)}/projects`);
      this.logger.log(`Found ${rootProjects.length} projects in the group. Cloning...`);
      await cloneAll(rootProjects, tmpDir.name);

      const groups = await this.listGroups(groupId);
      this.logger.log(`Found ${groups.length} subgroups. Processing...`);
      for (const group of groups) {
        const projects = await this.listPages<GitLabProject>(`groups/${group.id}/projects`);
        this.logger.log(`Found ${projects.length} projects in ${group.full_path}. Cloning...`);
        await cloneAll(projects, `${tmpDir.name}/${group.full_path}`);
      }

      if (cloned === 0 && problems.length > 0) {
        throw new Error(`No project could be cloned. First error: ${problems[0]}`);
      }

      this.logger.log('Creating archive...');
      await uploadArchive(client, targetFile, [{ directory: tmpDir.name, destination: false }], this.logger, { level: 9 });
    } finally {
      tmpDir.removeCallback();
    }
    return problems;
  }

  /** All subgroups below a group, at any depth. */
  protected async listGroups(groupId: string | number): Promise<GitLabGroup[]> {
    const groups = await this.listPages<GitLabGroup>(`groups/${encodeURIComponent(String(groupId))}/subgroups`);
    const nested: GitLabGroup[] = [];
    for (const group of groups) {
      nested.push(...(await this.listGroups(group.id)));
    }
    return [...groups, ...nested];
  }

  /**
   * Reads a paginated list. GitLab names the next page in `x-next-page` and leaves it empty on the last one; the
   * `x-total` header the old code relied on is omitted for large lists.
   */
  protected async listPages<T>(path: string): Promise<T[]> {
    const { url, accessToken } = this.environment.gitlab as NonNullable<Environment['gitlab']>;
    const items: T[] = [];
    let page = '1';
    for (let requests = 0; page && requests < MAX_PAGES; requests += 1) {
      const response = await getJson<T[]>(`https://${url}/api/v4/${path}?per_page=${PAGE_SIZE}&page=${page}`, { 'PRIVATE-TOKEN': accessToken });
      items.push(...response.data);
      page = response.headers.get('x-next-page') ?? '';
    }
    return items;
  }

  protected async clone(url: string, directory: string): Promise<void> {
    await simpleGit().clone(url, directory);
  }
}
