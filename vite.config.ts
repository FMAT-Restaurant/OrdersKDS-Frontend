import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

// @originjs/vite-plugin-federation ships CJS only. createRequire bridges the
// ESM/CJS boundary so TypeScript's nodenext module resolution stays happy.
const require = createRequire(import.meta.url);
const federation = require('@originjs/vite-plugin-federation') as typeof import('@originjs/vite-plugin-federation')['default'];



const DEFAULT_ALLOWED_PORTS = [
  3000, 4173, 5173, 5174, 5175, 5176, 5177, 5178, 5179, 8000,
] as const;

const LOCAL_FEDERATION_PORTS = [3000, 4173, 5173, 5174, 5175, 5177, 5179] as const;

function buildLocalhostOrigins(ports: readonly number[]): string[] {
  return ports.flatMap((port) => [`http://localhost:${port}`, `http://127.0.0.1:${port}`]);
}

const DEFAULT_ALLOWED_ORIGINS = buildLocalhostOrigins(DEFAULT_ALLOWED_PORTS);
const LOCAL_FEDERATION_ORIGINS = buildLocalhostOrigins(LOCAL_FEDERATION_PORTS);
const DEV_ALLOWED_ROLES = new Set(['admin', 'chef', 'kitchen', 'waiter']);
const DEFAULT_DEV_USER_ID = '00000000-0000-0000-0000-000000000001';
const DEFAULT_DEV_JWT_ISSUER = 'urn:fmat:restaurant:auth';
const DEFAULT_DEV_JWT_AUDIENCE = 'urn:fmat:restaurant';
const UUID_V4_LIKE_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readEnvKeyFromFile(filePath: string, keys: readonly string[]): string | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      if (!keys.includes(key)) continue;
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (val) return val;
    }
  } catch {
    return null;
  }
  return null;
}

function resolveDevJwtSecret(cwd: string, env: Record<string, string>): string | null {
  const fromVite = env.JWT_SECRET?.trim() || env.DEV_JWT_SECRET?.trim();
  if (fromVite) return fromVite;
  const fromProcess = process.env.JWT_SECRET?.trim() || process.env.DEV_JWT_SECRET?.trim();
  if (fromProcess) return fromProcess;

  const candidateFiles = [
    path.resolve(cwd, '.env.local'),
    path.resolve(cwd, '.env'),
    path.resolve(cwd, '..', 'orders-backend', '.env'),
  ];
  for (const filePath of candidateFiles) {
    const found = readEnvKeyFromFile(filePath, ['JWT_SECRET', 'DEV_JWT_SECRET']);
    if (found) return found;
  }
  return null;
}

function encodeBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function signDevJwt(
  role: string,
  userId: string,
  secret: string,
  audience = DEFAULT_DEV_JWT_AUDIENCE,
): { token: string; exp: number } {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const exp = nowSeconds + 3600 * 12;
  const header = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadObj: Record<string, unknown> = {
    iss: DEFAULT_DEV_JWT_ISSUER,
    aud: audience,
    sub: userId,
    user_id: userId,
    role,
    roles: [role],
    iat: nowSeconds,
    exp,
  };
  if (role === 'admin') {
    payloadObj.permissions = ['*'];
  }
  const payload = encodeBase64Url(JSON.stringify(payloadObj));
  const signature = encodeBase64Url(
    createHmac('sha256', secret).update(`${header}.${payload}`).digest(),
  );
  return { token: `${header}.${payload}.${signature}`, exp };
}

function devTokenMiddlewarePlugin(cwd: string, env: Record<string, string>): Plugin {
  return {
    name: 'orders-dev-token-middleware',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev/token', (req, res) => {
        const reqUrl = new URL(req.url || '/', 'http://localhost');
        const requestedRole = reqUrl.searchParams.get('role')?.trim().toLowerCase() || 'admin';
        const role = DEV_ALLOWED_ROLES.has(requestedRole) ? requestedRole : 'admin';
        const requestedUserId = reqUrl.searchParams.get('userId')?.trim() || '';
        const userId = UUID_V4_LIKE_REGEX.test(requestedUserId)
          ? requestedUserId
          : DEFAULT_DEV_USER_ID;
        const secret = resolveDevJwtSecret(cwd, env);
        const audience =
          env.JWT_AUDIENCE?.trim() || process.env.JWT_AUDIENCE?.trim() || DEFAULT_DEV_JWT_AUDIENCE;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        if (!secret) {
          res.statusCode = 503;
          res.end(
            JSON.stringify({
              error: 'JWT_SECRET not configured in .env.local or ../orders-backend/.env',
            }),
          );
          return;
        }
        const { token, exp } = signDevJwt(role, userId, secret, audience);
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            token,
            role,
            userId,
            expiresAt: exp * 1000,
          }),
        );
      });
    },
  };
}

function parseList(value: string | undefined, fallback: readonly string[]): string[] {
  const parsed = value?.split(/[,\s]+/).map((entry) => entry.trim()).filter(Boolean) ?? [];
  return parsed.length > 0 ? parsed : [...fallback];
}

function addUrlOrigin(sources: Set<string>, value: string | undefined): void {
  if (!value || value.toLowerCase() === 'auto') return;
  try {
    const url = new URL(value);
    if (['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) {
      sources.add(`${url.protocol}//${url.host}`);
      if (url.protocol === 'http:') sources.add(`ws://${url.host}`);
      if (url.protocol === 'https:') sources.add(`wss://${url.host}`);
    }
  } catch {
    return;
  }
}

function buildContentSecurityPolicy(
  env: Record<string, string>,
  defaultPort: number,
  isDevelopment: boolean,
): string {
  const connectSources = new Set([
    "'self'",
    'http://localhost:8000',
    'http://127.0.0.1:8000',
    'ws://localhost:8000',
    'ws://127.0.0.1:8000',
    `ws://localhost:${defaultPort}`,
    `ws://127.0.0.1:${defaultPort}`,
    ...parseList(env.VITE_CSP_CONNECT_SRC, []),
  ]);
  addUrlOrigin(connectSources, env.VITE_API_URL);
  addUrlOrigin(connectSources, env.VITE_API_BASE_URL);
  addUrlOrigin(connectSources, env.VITE_WS_URL);

  const federationSources = [
    ...LOCAL_FEDERATION_ORIGINS,
    ...parseList(env.VITE_CSP_FEDERATION_SRC, []),
  ].join(' ');
  const scriptSources = [
    "'self'",
    ...(isDevelopment ? ["'unsafe-inline'"] : []),
    federationSources,
  ].join(' ');
  const styleSources = [
    "'self'",
    ...(isDevelopment ? ["'unsafe-inline'"] : []),
    federationSources,
  ].join(' ');

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src ${scriptSources}`,
    `style-src ${styleSources}`,
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${[...connectSources].join(' ')}`,
    "worker-src 'self' blob:",
  ].join('; ');
}

const sharedProxy = {
  '/orders': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/kds': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/ws': {
    target: 'ws://127.0.0.1:8000',
    ws: true,
  },
};

export default defineConfig(({ command, mode }) => {
  const cwd = process.cwd();
  const env = loadEnv(mode, cwd, '');
  const allowedOrigins = parseList(env.VITE_CORS_ALLOWED_ORIGINS, DEFAULT_ALLOWED_ORIGINS);
  if (allowedOrigins.includes('*')) {
    throw new Error('VITE_CORS_ALLOWED_ORIGINS must not contain a wildcard origin.');
  }

  const isCocina = mode === 'cocina' || env.VITE_FEDERATION_NAME === 'cocinaApp';
  const federationName = isCocina
    ? 'cocinaApp'
    : (env.VITE_FEDERATION_NAME || 'ordenesApp');
  const defaultPort = isCocina ? 5179 : 5177;
  const outDir = isCocina ? 'dist-cocina' : 'dist';
  const sharedHeaders = {
    'Content-Security-Policy': buildContentSecurityPolicy(
      env,
      defaultPort,
      mode === 'development',
    ),
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  };

  return {
    plugins: [
      react(),
      federation({
        name: federationName,
        filename: 'remoteEntry.js',
        exposes: {
          './App': './src/App.tsx',
          './KdsApp': './src/KdsApp.tsx',
          './IntermediateDishesApp': './src/IntermediateDishesApp.tsx',
          './OrderTicketWidget': './src/OrderTicketWidget.tsx',
          './ReadyOrdersAlert': './src/ReadyOrdersAlert.tsx',
        },
        shared: ['react', 'react-dom'],
      }),
      ...(command === 'serve' ? [devTokenMiddlewarePlugin(cwd, env)] : []),
    ],
    test: {
      globals: true,
      environment: 'jsdom',
      testTimeout: 10000,
      setupFiles: ['./src/setupTests.ts'],
      typecheck: {
        tsconfig: './tsconfig.vitest.json',
      },
      include: ['src/**/*.{test,spec}.{ts,tsx}', 'tests/unit/**/*.{test,spec}.{ts,tsx}'],
      reporters: ['default', 'junit'],
      outputFile: 'reports/junit.xml',
      exclude: ['**/node_modules/**', '**/e2e/**'],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'lcov', 'cobertura'],
        exclude: ['src/main.tsx', 'src/vite-env.d.ts', '.eslintrc.cjs', 'src/setupTests.ts'],
      },
    },
    build: {
      outDir,
      modulePreload: false,
      target: 'esnext',
      minify: false,
      cssCodeSplit: false,
    },
    server: {
      port: defaultPort,
      strictPort: true,
      cors: { origin: allowedOrigins },
      host: '0.0.0.0',
      headers: sharedHeaders,
      proxy: sharedProxy,
    },
    preview: {
      cors: { origin: allowedOrigins },
      port: defaultPort,
      strictPort: true,
      host: '0.0.0.0',
      headers: sharedHeaders,
      proxy: sharedProxy,
    },
  };
});
