// Front door for /api/gmart-ai: runs before any body is parsed.
//
// - Every spelling Express would route to an endpoint (any letter case, trailing slashes)
//   maps to one canonical endpoint name, so aliases share one rate-limit bucket.
// - A POST to any other path is answered 404 here: it creates no bucket and its body is
//   never read.
// - Known POST endpoints: 30 requests per 10 minutes per endpoint and client IP (own store,
//   bounded), then a JSON parser with an 8 MB limit for base64 audio and photos.
// - Body parser errors (malformed JSON, too large, bad charset) are answered here with a
//   fixed message and are NOT passed on: the parser's error carries the raw body (err.body)
//   and an excerpt in err.message, and the app-wide error handler would log and return them.
// See server/rate-limit.ts for the limits of an in-process, per-IP limiter.
import express, { type Request, type Response, type NextFunction, type RequestHandler, type ErrorRequestHandler } from "express";
import { rateLimit, type RateLimitStore } from "../rate-limit";

export const GMART_AI_POST_ENDPOINTS = ["transcribe", "chat", "speak", "validate-cart"] as const;
export const GMART_AI_WINDOW_MS = 10 * 60 * 1000;
export const GMART_AI_MAX_REQUESTS = 30;
export const GMART_AI_MAX_BUCKETS = 10000;

/** Canonical endpoint for a path inside the /api/gmart-ai mount, or null if unknown. */
export function gmartAiEndpoint(path: string): (typeof GMART_AI_POST_ENDPOINTS)[number] | null {
  const p = path.toLowerCase().replace(/\/+$/, "");
  const m = /^\/([a-z-]+)$/.exec(p);
  const name = m?.[1];
  return (GMART_AI_POST_ENDPOINTS as readonly string[]).includes(name || "") ? (name as any) : null;
}

export function gmartAiGuard(opts: { store?: RateLimitStore; now?: () => number } = {}): RequestHandler[] {
  const store = opts.store || new Map();
  const limiter = rateLimit(GMART_AI_WINDOW_MS, GMART_AI_MAX_REQUESTS, {
    store,
    now: opts.now,
    maxKeys: GMART_AI_MAX_BUCKETS,
    key: (req) => `${gmartAiEndpoint(req.path)}:${req.ip}`,
  });
  const jsonParser = express.json({ limit: "8mb" });

  const front = (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "POST") return next(); // status (GET) and CORS preflight pass through
    if (!gmartAiEndpoint(req.path)) return res.status(404).json({ message: "Not found." });
    return limiter(req, res, next);
  };
  const body = (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "POST") return next();
    jsonParser(req, res, (err?: unknown) => (err ? sendSafeError(res, err) : next()));
  };
  return [front, body];
}

/** Status for a request error, from its type only (never its message or body). */
export function safeErrorStatus(err: unknown): number {
  const e = err as { type?: string; status?: number; statusCode?: number } | null;
  if (e?.type === "entity.too.large") return 413;
  if (e?.type === "charset.unsupported" || e?.type === "encoding.unsupported") return 415;
  const status = Number(e?.status || e?.statusCode);
  return status >= 400 && status < 500 ? 400 : 500;
}

const SAFE_MESSAGES: Record<number, string> = {
  400: "Invalid request.",
  413: "Request is too large.",
  415: "Unsupported request encoding.",
  500: "Something went wrong. Please try again.",
};

function sendSafeError(res: Response, err: unknown) {
  const status = safeErrorStatus(err);
  if (status === 500) console.error("[gmart-ai] request failed: unexpected_error");
  if (!res.headersSent) res.status(status).json({ message: SAFE_MESSAGES[status] });
}

/** Last-resort error handler for /api/gmart-ai: fixed messages, no request content logged. */
export const gmartAiErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => sendSafeError(res, err);
