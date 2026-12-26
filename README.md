# Bagpack

Bagpack backs up files, GitHub organisations, GitLab groups, MongoDB deployments and rsync mirrors to one server over
SSH/SFTP and mails a report after every run. It runs every night at 02:00 (container time) and once when the
container starts.

A source is switched on by setting its environment variables; sources without them are skipped.

## Setup

### Create a user on the target server

```bash
useradd -m bagpack
mkdir -p /backup/<folder>/
chown bagpack:bagpack /backup/<folder>/
```

Add the public key that belongs to `TARGET_SSH_PRIVATE_KEY` to `/home/bagpack/.ssh/authorized_keys`. The rsync source
needs `zip` installed on the target.

### Target and report

| Variable                   | Required | Description                                                                                                                                         |
| -------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TARGET_CONNECTION_STRING` | yes      | `<username>@<hostname>[:<port>]` of the server the backups are written to                                                                           |
| `TARGET_SSH_PRIVATE_KEY`   | yes      | Private SSH key for that user                                                                                                                       |
| `TARGET_DIRECTORY`         | yes      | Absolute directory on the target; every source gets its own folder below it                                                                         |
| `TARGET_HOST_KEY`          | no       | Public host key of the target as `<type> <base64>` (`ssh-keyscan -t ed25519 <host>` without the host name). Without it the host key is not verified |
| `MAIL_CONNECTION_STRING`   | no       | SMTP server for the report, e.g. `smtps://user:password@smtp.example.com`                                                                           |
| `MAIL_SENDER`              | no       | Sender address of the report                                                                                                                        |
| `MAIL_RECIPIENTS`          | no       | Comma separated recipients of the report                                                                                                            |
| `NAME`                     | no       | Prefix of the report's subject, usually the name of the server that is backed up                                                                    |

The three `MAIL_*` variables belong together: set all of them or none. Bagpack refuses to start with an incomplete or
malformed configuration and lists every problem in its log.

## Sources

| Source  | Variables                                                  | Result on the target                                                                                          |
| ------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| File    | `FILE_PATHS` (`<name>:<path>,…`)                           | `file/<timestamp>.zip` with one folder per name                                                               |
| GitHub  | `GITHUB_ORGANIZATION`, `GITHUB_PASSWORD` (a token)         | `github/<timestamp>.zip` with a clone of every repository of the organisation                                 |
| GitLab  | `GITLAB_URL`, `GITLAB_GROUP_ID`, `GITLAB_ACCESS_TOKEN`     | `gitlab/<timestamp>.zip` with a clone of every project of the group and its subgroups                         |
| MongoDB | `MONGODB_CONNECTION_STRING`                                | `mongodb/<timestamp>.archive.gz` (`mongodump --archive --gzip`, 30 minutes at most)                           |
| Rsync   | `RSYNC__PATHS` (`<name>:<path>,…`), optional `RSYNC__MODE` | `rsync/<name>/sync/` mirror plus `rsync/<name>/<timestamp>.zip`; with `RSYNC__MODE=SYNC_ONLY` only the mirror |

Paths of the File and Rsync sources are paths inside the container, so mount the data there.

The rsync mirror is never pruned: a file deleted at the source stays in `sync/`.

## Dropped connections

An SSH server turns away random connections while many others wait to log in (`MaxStartups`), which happens to any server
that is open to the internet. Bagpack then tries again up to five times (after 5, 15, 30, 60 and 120 seconds). A refused
login or a wrong host key is not repeated.

## Retention

After a successful backup, each source keeps

- every backup of the last 7 days,
- the newest backup of each of the 5 most recent Sundays,
- the newest backup of each of the 12 most recent firsts of a month,

and deletes the rest. A source whose backup failed deletes nothing. Files that do not carry a bagpack timestamp
(`YYYY-MM-DD_HH-mm-ss.<extension>`) are never touched.

## Report

One row per source with the size of the new backup and of the three before it, the disk usage of the file system that
holds `TARGET_DIRECTORY` (warning from 80 %, error from 90 %) and the runtime. A failed or incomplete source shows
what went wrong.

## Restore a MongoDB backup

```bash
docker run -p 27017:27017 -v ${PWD}/:/backup --rm --name mongodb mongo:latest
docker exec -it mongodb bash
mongorestore --gzip --archive=/backup/<backup-file>
```

## Development

Bagpack is part of the `kominal/workspace` checkout (`projects/bagpack`) and only builds there.

```bash
npm install                      # in the workspace root and in projects/bagpack
npm run install:backend-core
npm --prefix backend-core test
npm --prefix backend-core run build
npm run lint && npm run format:check
```

## Security

See [SECURITY.md](SECURITY.md).
