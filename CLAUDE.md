# bagpack

Kominal Bagpack: a backup job. It writes files, GitHub organisations, GitLab groups, MongoDB dumps and rsync mirrors to one server over SSH/SFTP and mails a report. No HTTP interface, no database, no frontend.

Single-app repo: NestJS job in `backend-core/`. Part of the `kominal/workspace` root; see the root [`CLAUDE.md`](../../CLAUDE.md) for shared tooling conventions. The README documents every environment variable and the behaviour an operator sees; keep it in step with the code.

## Architecture

- `main.ts` validates the configuration (`helpers/environment.ts`, all problems reported at once) and creates a Nest **application context** — there is no HTTP server. The logger is `CommonLogger`, imported through the deep path `@kominal/common-nestjs/helpers/logger`; do not import the package index, it would pull mongoose, jwks and swagger into the bundle.
- `schedulers/backup.scheduler.ts` runs all sources one after another, then the disk check, then the report mail: every night at 02:00 and once on start (Marc's decision, Nov 2026). A `running` flag skips a run that would overlap.
- `services/archive-source.ts` is the base of the four sources that write one file per run (File, GitHub, GitLab, MongoDB): connect, ensure the folder, write, apply retention, close. `createBackup` returns problems that left the backup incomplete but worth keeping (a repository that could not be cloned) and throws when nothing is worth keeping; the base then removes the partial upload.
- `services/rsync.service.ts` mirrors with rsync and zips the mirror on the target.
- `services/target.service.ts` owns everything about the target: SFTP connections (`withClient` always closes), OpenSSH options, remote commands, retention.
- The environment is read once and injected as `ENVIRONMENT`; services never read `process.env`.

## Rules that must not regress

- **Retention** (`helpers/backup-file.helper.ts`, pure and covered by specs): last 7 days, newest backup of each of the 5 most recent Sundays, newest of each of the 12 most recent firsts of a month. It runs only after a new backup exists. Files without a bagpack timestamp are never deleted.
- **A failed `mongodump` is a failed backup.** The upload ends when the dump closes its output either way; only the exit code tells (`124` = the 30 minute limit).
- **Paging.** GitHub: pages of 100 until a page is not full. GitLab: follow `x-next-page` (the `x-total` header is missing for large lists).
- **No shell.** Local programs run through `helpers/command.helper.ts` with argument arrays. Commands for the target are parsed by its shell: quote with `shellQuote`.
- **No credentials in logs or mails.** Errors go through `describeError`/`errorMessage`, which redact `scheme://credentials@`.
- **rsync runs without `--delete`**: with `RSYNC__MODE=SYNC_ONLY` the mirror is the only copy.
- **Retries only before the login** (`helpers/retry.helper.ts`). Connecting is repeated, the work on an open connection never is. ssh and rsync go through `TargetService.runConnecting`.
- **Host key.** With `TARGET_HOST_KEY` both ssh2 (`hostVerifier`) and the OpenSSH client (generated known_hosts file) pin it; without it nothing is verified and a warning is logged.

## Commands

- Lint/format from this directory: `npm run lint`, `npm run lint:fix`, `npm run format`, `npm run format:check`. These only work inside the `workspace` wrapper.
- Install: `npm install` (root), then `npm run install:backend-core`.
- Tests: `npm --prefix backend-core test` (no network, no SFTP server: `src/test/fake-target.ts` stands in for the target).
- Build: `npm --prefix backend-core run build` (webpack, one `dist/main.js`).
- End-to-end by hand: run `dist/main.js` against a local `sshd` on a high port (it serves SFTP and the `df`/`zip` commands) with a stub `mongodump` on `PATH`; an ssh-agent must hold the key, as `start.sh` arranges in the image.

## Deployment

- **Stage.** Single stage: branch `production`, built against workspace `production`. The workflow publishes `ghcr.io/kominal/bagpack/backend-core:production`; the repo needs `WORKSPACE_READ_TOKEN`.
- **Deployed from the infrastructure repo** (Marc's decision, Nov 2026): service `bagpack` in `docker-compose.kominal01.yml`, secrets `BAGPACK_*` in that repo's `production` environment. Pushing here does not deploy; the new image goes live with the next run of infrastructure's `deployment.kominal01.yml`.
- Every container start runs a backup, so a redeploy that replaces the container triggers one.
- The image needs `mongodump`, `ssh`, `rsync` and `git` (see `backend-core/Dockerfile`); `start.sh` loads the key into an ssh-agent for the OpenSSH client.
