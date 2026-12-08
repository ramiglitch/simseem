import { validateEnvironment } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const envReport = validateEnvironment(process.env, {
    strictProduction: process.env.NODE_ENV === "production",
  });

  let dbOk = false;
  if (envReport.integrations.supabase) {
    try {
      const supabase = createPublicClient();
      const { error } = await supabase
        .from("categories")
        .select("id", { head: true, count: "exact" })
        .limit(1);
      dbOk = !error;
    } catch {
      dbOk = false;
    }
  }

  const healthy = envReport.valid && dbOk;
  return Response.json(
    {
      status: healthy ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      checks: {
        environment: envReport.valid ? "ok" : "invalid",
        database: dbOk ? "ok" : "unreachable",
        whatsapp: envReport.integrations.whatsapp ? "configured" : "unconfigured",
        yalidine: envReport.integrations.yalidine ? "configured" : "unconfigured",
      },
    },
    {
      status: healthy ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
