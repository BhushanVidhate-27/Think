FROM node:24-bookworm-slim
RUN npm install -g pnpm@10.34.6
WORKDIR /home/node/think
RUN chown node:node .
USER node
COPY --chown=node:node . .
RUN pnpm install --frozen-lockfile --ignore-scripts && pnpm build:packages
CMD ["pnpm", "test"]
