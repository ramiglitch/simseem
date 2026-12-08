import { hasSameOrigin, jsonError } from "@/lib/http";
import { createServerAuthClient } from "@/server/auth/session";

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return jsonError("Cross-origin logout blocked.", 403);
  }
  try {
    const authClient = await createServerAuthClient();
    await authClient.auth.signOut();
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return jsonError("Déconnexion impossible.", 500);
  }
}
