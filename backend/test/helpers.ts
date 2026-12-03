// Shared test helpers: start the real HTTP handler on a random port and call it.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHandler, type AppDeps } from '../src/app.ts';

export type Api = {
  get(path: string): Promise<{ status: number; body: any }>;
  close(): Promise<void>;
};

export async function startApi(deps: AppDeps): Promise<Api> {
  const server: Server = createServer(createHandler(deps));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    async get(path) {
      const response = await fetch(`http://127.0.0.1:${port}${path}`);
      return { status: response.status, body: await response.json() };
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
