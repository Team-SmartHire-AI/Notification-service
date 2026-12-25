import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type APIRequestContext,
  expect,
  request as playwrightRequest,
  test,
} from '@playwright/test';
import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import {
  API_ROUTES,
  ERROR_CODES,
  HTTP_STATUS,
  RESPONSE_MESSAGES,
} from '../../src/constants/index.js';
import { createContainer } from '../../src/container.js';

const UNKNOWN_ROUTE_PATH = `${API_ROUTES.API_V1_PREFIX}/unknown-route`;

async function withTestServer(
  app: Express,
  fn: (apiContext: APIRequestContext) => Promise<void>,
): Promise<void> {
  let activeServer: Server | undefined;
  let apiContext: APIRequestContext | undefined;

  try {
    const server = await new Promise<Server>((resolve) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    activeServer = server;
    const { port } = server.address() as AddressInfo;
    apiContext = await playwrightRequest.newContext({
      baseURL: `http://127.0.0.1:${port}`,
    });
    await fn(apiContext);
  } finally {
    if (apiContext) {
      await apiContext.dispose();
    }
    if (activeServer) {
      await new Promise<void>((resolve, reject) => {
        activeServer?.close((err) => (err ? reject(err) : resolve()));
      });
    }
  }
}

test.describe('Centralized Error Handling', () => {
  test('returns 404 with standardized error response for unknown routes', async () => {
    const app = createApp();

    await withTestServer(app, async (apiContext) => {
      const response = await apiContext.get(`${UNKNOWN_ROUTE_PATH}?token=super-secret-token`);
      const body = await response.json();

      expect(response.status()).toBe(HTTP_STATUS.NOT_FOUND);
      expect(response.headers()['content-type']).toMatch(/application\/json/);
      expect(body).toEqual({
        success: false,
        message: RESPONSE_MESSAGES.routeNotFound('GET', UNKNOWN_ROUTE_PATH),
        error: {
          code: ERROR_CODES.NOT_FOUND,
        },
      });
      expect(JSON.stringify(body)).not.toContain('super-secret-token');
    });
  });

  test('returns 400 with standardized error response for malformed JSON', async () => {
    const app = createApp();

    await withTestServer(app, async (apiContext) => {
      const response = await apiContext.post(UNKNOWN_ROUTE_PATH, {
        headers: { 'Content-Type': 'application/json' },
        data: '{"invalidJson": ',
      });
      const body = await response.json();

      expect(response.status()).toBe(HTTP_STATUS.BAD_REQUEST);
      expect(body).toEqual({
        success: false,
        message: RESPONSE_MESSAGES.INVALID_JSON,
        error: {
          code: ERROR_CODES.INVALID_JSON,
        },
      });
    });
  });

  test('returns 500 without exposing stack traces or internal details on unexpected errors', async () => {
    const container = createContainer();
    container.apiRouter.get('/unknown-route', () => {
      throw new Error('Sensitive internal database failure');
    });
    const app = createApp(container);

    await withTestServer(app, async (apiContext) => {
      const response = await apiContext.get(UNKNOWN_ROUTE_PATH);
      const body = (await response.json()) as {
        success: boolean;
        message: string;
        error: Record<string, unknown>;
      };

      expect(response.status()).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
      expect(body).toEqual({
        success: false,
        message: RESPONSE_MESSAGES.INTERNAL_SERVER_ERROR,
        error: {
          code: ERROR_CODES.INTERNAL_SERVER_ERROR,
        },
      });
      expect(JSON.stringify(body)).not.toContain('Sensitive internal database failure');
      expect(body).not.toHaveProperty('stack');
      expect(body.error).not.toHaveProperty('stack');
    });
  });
});

test('liveness stays available as delivery readiness changes', async () => {
  let ready = false;
  await withTestServer(
    createApp(createContainer(), async () => ready),
    async (api) => {
      expect((await api.get('/health')).status()).toBe(200);
      expect((await api.get('/ready')).status()).toBe(503);
      ready = true;
      expect((await api.get('/ready')).status()).toBe(200);
    },
  );
});
