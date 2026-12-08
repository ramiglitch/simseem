import "server-only";

export type YalidineStatus = {
  provider: "yalidine";
  configured: boolean;
  apiBaseUrl: string;
  notes: string;
};

export function getYalidineStatus(): YalidineStatus {
  const configured = Boolean(process.env.YALIDINE_API_ID && process.env.YALIDINE_API_TOKEN);
  return {
    provider: "yalidine",
    configured,
    apiBaseUrl: "https://api.yalidine.app/v1",
    notes: configured
      ? "Clés API Yalidine configurées côté serveur."
      : "Définissez YALIDINE_API_ID et YALIDINE_API_TOKEN dans .env.local pour activer la création automatique d'étiquettes et le suivi temps réel.",
  };
}
