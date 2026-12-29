FROM node:26-alpine AS base
WORKDIR /app
RUN npm install -g corepack@0.37.0 && corepack enable && corepack prepare yarn@4.19.0 --activate
COPY package.json yarn.lock .yarnrc.yml ./

FROM base AS build
RUN yarn install --immutable
COPY tsconfig.json ./
COPY src ./src
RUN yarn build

FROM base AS dependencies
RUN yarn workspaces focus --production

FROM node:26-alpine
ENV NODE_ENV=production
WORKDIR /app
RUN mkdir data && chown node:node data
COPY package.json ./
COPY bosses ./bosses
COPY overlay ./overlay
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/index.js"]
