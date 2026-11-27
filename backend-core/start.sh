#!/bin/sh
set -e

# ssh and rsync read the private key from the agent; the SFTP connection gets it from the environment directly.
eval "$(ssh-agent -s)" > /dev/null
printf '%s\n' "${TARGET_SSH_PRIVATE_KEY}" | ssh-add -q -

exec "$@"
