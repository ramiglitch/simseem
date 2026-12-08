"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, LoaderCircle, Eye, EyeOff, ArrowLeft } from "lucide-react";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error || "Connexion refusée.");
        return;
      }
      router.replace("/admin");
      router.refresh();
    } catch {
      setError("Erreur réseau lors de la connexion.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="adm-login-shell">
      <div className="adm-login-card">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="adm-brand-mark" style={{ width: 40, height: 40, fontSize: 18 }}>
            S
          </span>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--adm-accent)", fontSize: 11.5, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              <Lock size={12} /> Espace Administrateur
            </div>
            <h1 style={{ margin: "2px 0 0", fontSize: 20, fontWeight: 600 }}>Simseem — Librairie Cheikh</h1>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: 13.5, color: "var(--adm-ink-muted)" }}>
          Connectez-vous avec votre compte administrateur pour gérer le catalogue, les stocks et les commandes.
        </p>

        <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="adm-field">
            <label htmlFor="admin-email" className="adm-label">
              Adresse e-mail
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="adm-input"
              placeholder="administrateur@domaine.dz"
            />
          </div>

          <div className="adm-field">
            <label htmlFor="admin-password" className="adm-label">
              Mot de passe
            </label>
            <div style={{ position: "relative" }}>
              <input
                id="admin-password"
                type={showPwd ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="adm-input"
                style={{ paddingInlineEnd: 38 }}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                style={{
                  position: "absolute",
                  insetInlineEnd: 8,
                  top: "50%",
                  transform: "translateY(-50%)",
                  border: 0,
                  background: "transparent",
                  color: "var(--adm-ink-muted)",
                  padding: 4,
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {error && (
            <div role="alert" className="adm-alert adm-alert-danger">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading} className="adm-btn adm-btn-primary adm-btn-lg" style={{ width: "100%" }}>
            {loading ? (
              <>
                <LoaderCircle size={16} className="adm-spin" /> Connexion en cours…
              </>
            ) : (
              "Se connecter"
            )}
          </button>
        </form>

        <div style={{ borderTop: "1px solid var(--adm-border)", paddingTop: 14, textAlign: "center" }}>
          <Link href="/" className="adm-btn adm-btn-ghost adm-btn-sm">
            <ArrowLeft size={14} /> Retourner à la boutique
          </Link>
        </div>
      </div>
    </main>
  );
}
