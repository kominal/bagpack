FROM node:24-bookworm-slim
# mongodump comes from MongoDB's own repository (the database tools work with every supported server version);
# ssh, rsync and git are called as programs by the backup sources.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl gnupg git openssh-client rsync \
  && curl -fsSL https://pgp.mongodb.com/server-8.0.asc | gpg --dearmor -o /usr/share/keyrings/mongodb-server-8.0.gpg \
  && echo "deb [ signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/debian bookworm/mongodb-org/8.0 main" > /etc/apt/sources.list.d/mongodb-org-8.0.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends mongodb-database-tools \
  && apt-get purge -y curl gnupg \
  && apt-get autoremove -y \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /usr/src/app/
ENV NODE_ENV=production
COPY start.sh /usr/start.sh
RUN chmod +x /usr/start.sh
COPY package.json /usr/src/app/
COPY node_modules /usr/src/app/node_modules
COPY dist/ /usr/src/app/

ENTRYPOINT ["/usr/start.sh"]

CMD ["node", "--unhandled-rejections=strict", "main.js"]
