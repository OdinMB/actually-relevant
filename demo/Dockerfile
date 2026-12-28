# The demo image (docker-compose.demo.yml): both packages installed, the repository copied in
# without any .env (.dockerignore), started by demo/start.sh. Not a production image: it runs the
# dev servers against the synthetic data set. The Node version is .node-version's
# (server/src/demo.test.ts holds the two together).
FROM node:22.23.4-bookworm-slim

# Prisma's query engine needs OpenSSL; the client's prerender browser is never downloaded
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV PUPPETEER_SKIP_DOWNLOAD=1

WORKDIR /app

# Dependencies first, so editing the code does not reinstall them
COPY server/package.json server/package-lock.json server/
COPY client/package.json client/package-lock.json client/
RUN npm ci --prefix server && npm ci --prefix client

COPY . .

EXPOSE 5173 3001
CMD ["bash", "demo/start.sh"]
