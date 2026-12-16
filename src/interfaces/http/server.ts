/**
 * Fastify v5 HTTP Server + Swagger UI (/docs) + Static React Web Studio (dist/web).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { type AppContext, createAppContext } from '../../composition-root.js';
import { DomainError } from '../../domain/index.js';
import { registerAiRoutes } from './routes/ai.routes.js';
import { registerAnalyticsRoutes } from './routes/analytics.routes.js';
import { registerModelRoutes } from './routes/models.routes.js';
import { registerSkillRoutes } from './routes/skills.routes.js';

export interface HttpServerOptions {
  modelsDir?: string | undefined;
  skillsDir?: string | undefined;
  webDistDir?: string | undefined;
  openApiPath?: string | undefined;
  logger?: boolean | undefined;
  context?: AppContext | undefined;
}

function resolveProjectRoot(): string {
  // Works from both src/interfaces/http and dist/interfaces/http
  return resolve(import.meta.dirname, '../../..');
}

export async function createHttpServer(
  options?: HttpServerOptions,
): Promise<{ app: FastifyInstance; ctx: AppContext }> {
  const projectRoot = resolveProjectRoot();
  const ctx =
    options?.context ??
    createAppContext({
      modelsDir: options?.modelsDir,
      skillsDir: options?.skillsDir,
    });

  const openApiPath =
    options?.openApiPath ??
    resolve(projectRoot, 'docs/02-system-analysis/openapi.yaml');
  const webDistDir = options?.webDistDir ?? resolve(projectRoot, 'dist/web');

  const app = Fastify({
    logger: options?.logger ?? false,
  });

  await app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  if (existsSync(openApiPath)) {
    await app.register(swagger, {
      mode: 'static',
      specification: {
        path: openApiPath,
        baseDir: dirname(openApiPath),
      },
    });

    await app.register(swaggerUi, {
      routePrefix: '/docs',
      uiConfig: {
        docExpansion: 'list',
        deepLinking: true,
      },
    });
  }

  app.setErrorHandler((err: FastifyError | Error, _request, reply) => {
    if (err instanceof DomainError) {
      const isConflict =
        err.details?.conflict === true ||
        err.message.toLowerCase().includes('already exists');
      const statusCode = isConflict ? 409 : err.statusCode;
      const code = isConflict ? 'MODEL_CONFLICT' : err.code;
      return reply.status(statusCode).send({
        error: {
          code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      });
    }

    const fastifyErr = err as FastifyError;
    if (fastifyErr.statusCode && fastifyErr.statusCode >= 400 && fastifyErr.statusCode < 500) {
      return reply.status(fastifyErr.statusCode).send({
        error: {
          code: fastifyErr.code ?? 'BAD_REQUEST',
          message: fastifyErr.message,
        },
      });
    }

    return reply.status(500).send({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: err.message || 'Internal server error',
      },
    });
  });

  app.get('/health', async () => ({
    status: 'ok',
    version: '1.0.0',
    service: 'bizmodel-studio',
  }));

  await registerModelRoutes(app, ctx);
  await registerAnalyticsRoutes(app, ctx);
  await registerSkillRoutes(app, ctx);
  await registerAiRoutes(app, ctx);

  if (existsSync(webDistDir)) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((request, reply) => {
      const urlPath = request.url.split('?')[0] ?? '';
      if (
        urlPath.startsWith('/api/') ||
        urlPath === '/api' ||
        urlPath.startsWith('/docs') ||
        urlPath === '/health'
      ) {
        return reply.status(404).send({
          error: {
            code: 'NOT_FOUND',
            message: `Route ${request.method} ${request.url} not found`,
          },
        });
      }
      const indexFile = join(webDistDir, 'index.html');
      if (existsSync(indexFile)) {
        return reply.sendFile('index.html');
      }
      return reply.status(404).send({
        error: {
          code: 'NOT_FOUND',
          message: 'Web UI build not found',
        },
      });
    });
  } else {
    app.setNotFoundHandler((request, reply) =>
      reply.status(404).send({
        error: {
          code: 'NOT_FOUND',
          message: `Route ${request.method} ${request.url} not found`,
        },
      }),
    );
  }

  return { app, ctx };
}

export async function startHttpServer(options?: {
  port?: number | undefined;
  host?: string | undefined;
  modelsDir?: string | undefined;
  skillsDir?: string | undefined;
}): Promise<{ app: FastifyInstance; address: string }> {
  const port = options?.port ?? Number(process.env.PORT ?? 4500);
  const host = options?.host ?? process.env.HOST ?? '127.0.0.1';
  const { app } = await createHttpServer({
    modelsDir: options?.modelsDir,
    skillsDir: options?.skillsDir,
  });
  const address = await app.listen({ port, host });
  return { app, address };
}
