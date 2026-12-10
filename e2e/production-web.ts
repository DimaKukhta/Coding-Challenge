import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, request } from '@playwright/test';

export const productionWeb = process.env.PLAYWRIGHT_PRODUCTION === '1';

export async function useProductionWeb(
  apiUrl: string,
  use: (appUrl: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'travel-e2e-caddy-'));
  try {
    const config = join(directory, 'Caddyfile');
    const example = JSON.stringify(resolve('deploy/Caddyfile'));
    await writeFile(
      config,
      `{
\tadmin off
\tdefault_bind 127.0.0.1
\thttp_port 8080
\tlocal_certs
\tskip_install_trust
}

import ${example}
`,
    );
    const host = '127.0.0.1:8443';
    const url = `https://${host}`;
    const caddy = spawn('caddy', ['run', '--config', config], {
      stdio: ['ignore', 'ignore', 'pipe'],
      env: {
        ...process.env,
        XDG_CONFIG_HOME: directory,
        XDG_DATA_HOME: directory,
        TRAVEL_WEB_HOST: host,
        TRAVEL_WEB_ROOT: resolve('frontend/dist'),
        TRAVEL_API_PORT: new URL(apiUrl).port,
      },
    });
    let diagnostics = '';
    caddy.stderr.setEncoding('utf8').on('data', (data: string) => {
      diagnostics += data;
    });
    caddy.on('error', (error) => {
      diagnostics += error.message;
    });
    const closed = new Promise<void>((complete) => caddy.once('close', () => complete()));
    try {
      const client = await request.newContext({ ignoreHTTPSErrors: true });
      try {
        await expect
          .poll(
            async () => {
              try {
                const response = await client.get(url, { timeout: 500 });
                return response.status();
              } catch {
                return undefined;
              }
            },
            { timeout: 5000 },
          )
          .toBe(200);
        const redirect = await client.get('http://127.0.0.1:8080/', { maxRedirects: 0 });
        expect(redirect.status()).toBe(308);
        expect(redirect.headers().location).toBe(`${url}/`);
      } catch (error) {
        throw new Error(`Caddy did not serve the built web app over HTTPS.\n${diagnostics}`, {
          cause: error,
        });
      } finally {
        await client.dispose();
      }
      await use(url);
    } finally {
      caddy.kill();
      await closed;
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
