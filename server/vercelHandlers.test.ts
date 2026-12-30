import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import analyseHandler from '../api/brief/analyse.ts';
import clarifyHandler from '../api/brief/clarify.ts';
import finalizeHandler from '../api/brief/finalize.ts';
import healthHandler from '../api/health.ts';
import {
  readJsonBody,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../api/_utils.ts';

interface MockResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  json: () => Record<string, unknown>;
}

function createMockReq(params: {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  raw?: string;
}): ServerlessRequest {
  const source = params.raw !== undefined ? [Buffer.from(params.raw)] : [];
  const stream = Readable.from(source) as unknown as ServerlessRequest;
  stream.method = params.method ?? 'POST';
  stream.headers = Object.fromEntries(
    Object.entries(params.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])
  );
  if (params.body !== undefined) {
    stream.body = params.body;
  }
  return stream;
}

function createMockRes(): { res: ServerlessResponse; out: MockResponse } {
  const headers: Record<string, string> = {};
  const out: MockResponse = {
    statusCode: 200,
    headers,
    body: '',
    json: () => JSON.parse(out.body) as Record<string, unknown>,
  };

  const res = {
    get statusCode() {
      return out.statusCode;
    },
    set statusCode(code: number) {
      out.statusCode = code;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = Array.isArray(value)
        ? value.join(', ')
        : String(value);
      return res;
    },
    end(chunk?: unknown) {
      if (chunk !== undefined) {
        out.body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      }
      return res;
    },
  } as unknown as ServerlessResponse;

  return { res, out };
}

test('GET /api/health returns 200 with non-sensitive runtime status and security headers', () => {
  const req = createMockReq({ method: 'GET' });
  const { res, out } = createMockRes();
  healthHandler(req, res);

  assert.equal(out.statusCode, 200);
  assert.equal(out.headers['x-content-type-options'], 'nosniff');
  assert.equal(out.headers['cache-control'], 'no-store');
  const data = out.json();
  assert.equal(data.ok, true);
  assert.equal(data.runtime, 'vercel-serverless');
  assert.equal(typeof data.geminiConfigured, 'boolean');
  assert.equal(typeof data.firebaseAdminProjectId, 'string');
});

test('POST /api/health returns 405 Method Not Allowed', () => {
  const req = createMockReq({ method: 'POST' });
  const { res, out } = createMockRes();
  healthHandler(req, res);

  assert.equal(out.statusCode, 405);
  assert.equal(out.headers.allow, 'GET');
});

test('All three /api/brief/* Vercel endpoints enforce POST and reject missing or invalid Firebase tokens', async () => {
  const endpoints = [
    { name: 'analyse', handler: analyseHandler },
    { name: 'clarify', handler: clarifyHandler },
    { name: 'finalize', handler: finalizeHandler },
  ];

  for (const { name, handler } of endpoints) {
    // 1. Reject non-POST
    {
      const req = createMockReq({ method: 'GET' });
      const { res, out } = createMockRes();
      await handler(req, res);
      assert.equal(out.statusCode, 405, `${name} should reject GET`);
      assert.equal(out.headers.allow, 'POST');
    }

    // 2. Reject missing Authorization header
    {
      const req = createMockReq({ method: 'POST', body: {} });
      const { res, out } = createMockRes();
      await handler(req, res);
      assert.equal(out.statusCode, 401, `${name} should reject missing auth`);
      assert.equal(out.headers['x-content-type-options'], 'nosniff');
      assert.equal(out.headers['cache-control'], 'no-store');
      assert.equal(out.headers['access-control-allow-origin'], undefined);
    }

    // 3. Reject invalid Bearer token
    {
      const req = createMockReq({
        method: 'POST',
        headers: { authorization: 'Bearer not-a-valid-firebase-jwt' },
        body: {},
      });
      const { res, out } = createMockRes();
      await handler(req, res);
      assert.equal(out.statusCode, 401, `${name} should reject invalid JWT`);
    }
  }
});

test('readJsonBody parses objects, strings, buffers, and streams while enforcing size and JSON validity', async () => {
  assert.deepEqual(
    await readJsonBody(createMockReq({ body: { title: 'Demo' } })),
    { title: 'Demo' }
  );
  assert.deepEqual(
    await readJsonBody(createMockReq({ body: '{"ok":true}' })),
    { ok: true }
  );
  assert.deepEqual(
    await readJsonBody(createMockReq({ body: Buffer.from('{"buf":1}') })),
    { buf: 1 }
  );
  assert.deepEqual(
    await readJsonBody(createMockReq({ raw: '{"streamed":true}' })),
    { streamed: true }
  );

  await assert.rejects(
    () => readJsonBody(createMockReq({ raw: '{not-json' })),
    (err: unknown) =>
      typeof err === 'object' &&
      err !== null &&
      (err as { statusCode?: number }).statusCode === 400
  );

  await assert.rejects(
    () =>
      readJsonBody(
        createMockReq({ raw: JSON.stringify({ data: 'x'.repeat(270_000) }) })
      ),
    (err: unknown) =>
      typeof err === 'object' &&
      err !== null &&
      (err as { statusCode?: number }).statusCode === 413
  );
});
