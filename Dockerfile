# Multi-stage Dockerfile for bizmodel-studio
# Author: zallfm <16577717+zallfm@users.noreply.github.com>

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.build.json vite.config.ts ./
COPY src ./src
COPY docs ./docs
COPY models ./models
COPY skills ./skills

RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4500
ENV HOST=0.0.0.0
ENV MODELS_DIR=/app/models
ENV SKILLS_DIR=/app/skills

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/models ./models
COPY --from=builder /app/skills ./skills
COPY --from=builder /app/docs/02-system-analysis/openapi.yaml ./docs/02-system-analysis/openapi.yaml

EXPOSE 4500

CMD ["node", "dist/interfaces/cli/index.js", "ui", "--port", "4500", "--host", "0.0.0.0"]
