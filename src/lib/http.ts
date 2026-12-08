import { ZodError } from "zod";

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function parseJson<T>(request: Request, schema: { parse: (value: unknown) => T }): Promise<T> {
  const raw = await request.text();
  if (raw.length > 32_000) throw new Error("Request body is too large");
  let body: unknown;
  try { body = JSON.parse(raw); } catch { throw new Error("Invalid JSON body"); }
  try { return schema.parse(body); } catch (error) {
    if (error instanceof ZodError) throw new Error(error.issues.map((issue) => issue.message).join("; "));
    throw error;
  }
}

export function hasSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

export function clientIp(request: Request) {
  // Only trust headers set by the hosting platform; never accept an arbitrary forwarded IP chain.
  return request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
    ?? request.headers.get("x-real-ip")?.trim() ?? "unknown";
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}
