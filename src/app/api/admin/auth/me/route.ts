import { jsonError } from "@/lib/http";
import { getAdminSession } from "@/server/auth/session";

export async function GET() {
  const session = await getAdminSession();
  if (!session) return jsonError("Non authentifié.", 401);
  return Response.json({ admin: session }, { headers: { "Cache-Control": "no-store" } });
}
