/**
 * Vercel Node.js Function (Fluid Compute): Server-side proxy for Gemini.
 *
 * Security properties:
 * - Reads GEMINI_API_KEY strictly from server environment (never VITE_*).
 * - Accepts POST only (all other HTTP methods return 405).
 * - Fixes the upstream model on the server (clients cannot override).
 * - Enforces request byte size limit, contents count cap, and output token cap.
 * - Applies basic per-IP in-memory rate limiting (applies per serverless instance).
 * - Never logs or returns the API key; sends it via x-goog-api-key header.
 */

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_UPSTREAM_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const MAX_REQUEST_BYTES = 32 * 1024; // 32 KB
const MAX_CONTENTS_ITEMS = 16;
const MAX_OUTPUT_TOKENS = 512;

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;

const rateBuckets = new Map<string, number[]>();

function jsonResponse(payload: unknown, status: number, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function getServerApiKey(): string {
  return (process.env.GEMINI_API_KEY || process.env.Gemini_API_KEY || '').trim();
}

function getClientIp(request: Request): string {
  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const existing = rateBuckets.get(ip) ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = active[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateBuckets.set(ip, active);
    return { allowed: false, retryAfterSec };
  }

  active.push(now);
  rateBuckets.set(ip, active);

  // Opportunistic cleanup so the map stays small on warm instances
  if (rateBuckets.size > 500) {
    for (const [key, timestamps] of rateBuckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) rateBuckets.delete(key);
      else rateBuckets.set(key, fresh);
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

function sanitizeErrorText(text: string, apiKey: string): string {
  let clean = text;
  if (apiKey) {
    clean = clean.split(apiKey).join('[REDACTED]');
  }
  return clean.slice(0, 240);
}

function methodNotAllowed(): Response {
  return jsonResponse({ error: 'Method Not Allowed. Use POST.' }, 405, { Allow: 'POST' });
}

export function GET(): Response {
  return methodNotAllowed();
}

export function PUT(): Response {
  return methodNotAllowed();
}

export function PATCH(): Response {
  return methodNotAllowed();
}

export function DELETE(): Response {
  return methodNotAllowed();
}

export async function POST(request: Request): Promise<Response> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES) {
      return jsonResponse({ error: `Request body exceeds ${MAX_REQUEST_BYTES} bytes limit.` }, 413);
    }
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return jsonResponse({ error: 'Unable to read request body.' }, 400);
  }

  const byteLen = new TextEncoder().encode(rawBody).byteLength;
  if (byteLen > MAX_REQUEST_BYTES) {
    return jsonResponse({ error: `Request body exceeds ${MAX_REQUEST_BYTES} bytes limit.` }, 413);
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'Request body must be a JSON object.' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const apiKey = getServerApiKey();

  // Lightweight availability check (does not call Gemini upstream or count against rate limit)
  if (body.action === 'status') {
    return jsonResponse({
      configured: Boolean(apiKey),
      model: GEMINI_MODEL,
    }, 200);
  }

  // Enforce per-IP in-memory rate limit on generate requests
  const ip = getClientIp(request);
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    return jsonResponse(
      { error: 'Rate limit exceeded. Please wait a moment and try again.' },
      429,
      { 'Retry-After': String(limit.retryAfterSec) }
    );
  }

  if (!apiKey) {
    return jsonResponse(
      { error: 'Gemini API key is not configured on the server.', configured: false },
      503
    );
  }

  if (!Array.isArray(body.contents) || body.contents.length === 0) {
    return jsonResponse({ error: 'Request must include a non-empty contents array.' }, 400);
  }

  if (body.contents.length > MAX_CONTENTS_ITEMS) {
    return jsonResponse({ error: `contents array exceeds ${MAX_CONTENTS_ITEMS} items limit.` }, 400);
  }

  const rawGenConfig =
    body.generationConfig && typeof body.generationConfig === 'object' && !Array.isArray(body.generationConfig)
      ? (body.generationConfig as Record<string, unknown>)
      : {};

  const rawTemp = Number(rawGenConfig.temperature);
  const temperature = Number.isFinite(rawTemp) ? Math.min(1, Math.max(0, rawTemp)) : 0.35;

  const rawMaxTokens = Number(rawGenConfig.maxOutputTokens);
  const maxOutputTokens = Number.isFinite(rawMaxTokens)
    ? Math.min(MAX_OUTPUT_TOKENS, Math.max(1, Math.floor(rawMaxTokens)))
    : MAX_OUTPUT_TOKENS;

  const upstreamPayload: Record<string, unknown> = {
    contents: body.contents,
    generationConfig: {
      temperature,
      maxOutputTokens,
    },
  };

  if (body.systemInstruction && typeof body.systemInstruction === 'object') {
    upstreamPayload.systemInstruction = body.systemInstruction;
  }

  if (Array.isArray(body.tools)) {
    upstreamPayload.tools = body.tools;
  }

  try {
    const upstreamResp = await fetch(GEMINI_UPSTREAM_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(upstreamPayload),
    });

    const upstreamText = await upstreamResp.text();

    if (!upstreamResp.ok) {
      console.error(`Gemini upstream error: HTTP ${upstreamResp.status}`);
      return jsonResponse(
        {
          error: `Upstream Gemini API returned HTTP ${upstreamResp.status}.`,
          detail: sanitizeErrorText(upstreamText, apiKey),
        },
        upstreamResp.status >= 400 && upstreamResp.status < 600 ? upstreamResp.status : 502
      );
    }

    return new Response(upstreamText, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Gemini proxy fetch failed:', err instanceof Error ? err.message : 'unknown');
    return jsonResponse({ error: 'Failed to reach upstream Gemini service.' }, 502);
  }
}
