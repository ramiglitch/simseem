"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw, Save, MapPin, Phone, User, Package } from "lucide-react";
import type { AdminSession } from "@/server/auth/session";
import { getAllowedNextStatuses, type OrderStatus } from "@/server/modules/orders/order-status.logic";
import { AdminBadge, AdminCard, AdminTableSkeleton, statusLabel, statusTone } from "./ui";

type OrderRecord = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  wilaya_snapshot: string | null;
  commune_snapshot: string | null;
  status: OrderStatus;
  payment_method: string;
  subtotal: number;
  delivery_fee: number;
  discount_amount?: number;
  total: number;
  tracking_number?: string | null;
  shipping_provider?: string | null;
  notes: string | null;
  notification_status: string;
  created_at: string;
};

type OrderItemRecord = {
  id: string;
  product_title_snapshot: string;
  product_author_snapshot: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
};

const money = (v: number) => `${Number(v || 0).toLocaleString("fr-FR")} DA`;

export default function AdminOrderDetailClient({
  orderId,
  session,
}: {
  orderId: string;
  session: AdminSession;
}) {
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [items, setItems] = useState<OrderItemRecord[]>([]);
  const [status, setStatus] = useState<OrderStatus>("pending");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const canEdit = session.permissions.includes("orders:update_status");

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Commande introuvable.");
      setOrder(body.order);
      setItems(body.items ?? []);
      setStatus(body.order.status);
      setTrackingNumber(body.order.tracking_number || "");
      setDeliveryFee(Number(body.order.delivery_fee || 0));
      setNotes(body.order.notes || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement.");
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem("simseem-admin-theme");
        if (saved === "dark" || saved === "light") {
          document.querySelector(".adm-root")?.setAttribute("data-adm-theme", saved);
        }
      } catch {
        // ignore storage errors
      }
      void loadOrder();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadOrder]);

  async function saveChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;
    if (status === "cancelled" && order.status !== "cancelled") {
      if (!window.confirm("Annuler cette commande ? Le stock réservé sera automatiquement restauré.")) {
        return;
      }
    }
    setSaving(true);
    setFeedback("");
    setError("");
    try {
      const res = await fetch(`/api/admin/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          tracking_number: trackingNumber || null,
          delivery_fee: Number(deliveryFee) || 0,
          notes: notes || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Mise à jour refusée.");
      setFeedback("Commande mise à jour avec succès.");
      await loadOrder();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de la sauvegarde.");
    } finally {
      setSaving(false);
    }
  }

  async function retryWhatsapp() {
    if (!order) return;
    setRetrying(true);
    setFeedback("");
    setError("");
    try {
      const res = await fetch(`/api/admin/orders/${order.id}/retry-whatsapp`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Échec de l'envoi WhatsApp.");
      setFeedback("Notification WhatsApp renvoyée avec succès.");
      await loadOrder();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de la relance WhatsApp.");
    } finally {
      setRetrying(false);
    }
  }

  if (loading) {
    return (
      <main className="adm-content">
        <AdminCard title="Chargement de la commande…" padded={false}>
          <AdminTableSkeleton rows={4} cols={4} />
        </AdminCard>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="adm-content">
        <div className="adm-alert adm-alert-danger">{error || "Commande introuvable."}</div>
        <div>
          <Link href="/admin" className="adm-btn adm-btn-secondary">
            <ArrowLeft size={14} /> Retour au tableau de bord
          </Link>
        </div>
      </main>
    );
  }

  const nextStatuses = [order.status, ...getAllowedNextStatuses(order.status)];

  return (
    <div className="adm-main-wrap">
      <header className="adm-topbar">
        <div className="adm-topbar-left">
          <Link href="/admin" className="adm-btn adm-btn-ghost adm-btn-sm">
            <ArrowLeft size={15} /> Commandes
          </Link>
          <span style={{ color: "var(--adm-border-strong)" }}>/</span>
          <strong style={{ fontSize: 14 }}>{order.order_number}</strong>
        </div>
        <div className="adm-topbar-right">
          <AdminBadge tone={statusTone(order.status)}>{statusLabel(order.status)}</AdminBadge>
          {canEdit && (
            <button
              type="button"
              onClick={retryWhatsapp}
              disabled={retrying}
              className="adm-btn adm-btn-secondary adm-btn-sm"
            >
              <RefreshCw size={14} className={retrying ? "adm-spin" : ""} />
              Relancer WhatsApp ({statusLabel(order.notification_status)})
            </button>
          )}
        </div>
      </header>

      <main className="adm-content">
        <div className="adm-page-header">
          <div>
            <h1>Commande {order.order_number}</h1>
            <p>
              Créée le {new Date(order.created_at).toLocaleString("fr-FR")} · {statusLabel(order.payment_method)}
            </p>
          </div>
        </div>

        {feedback && <div className="adm-alert adm-alert-success">{feedback}</div>}
        {error && <div className="adm-alert adm-alert-danger">{error}</div>}

        <div className="adm-grid-aside">
          <AdminCard
            title={`Articles commandés (${items.length})`}
            description="Prix et titres figés au moment de la commande."
            padded={false}
          >
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Livre</th>
                    <th>Quantité</th>
                    <th>Prix unitaire</th>
                    <th style={{ textAlign: "end" }}>Total ligne</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div style={{ fontWeight: 500 }}>{item.product_title_snapshot}</div>
                        {item.product_author_snapshot && (
                          <div style={{ fontSize: 12, color: "var(--adm-ink-muted)" }}>
                            {item.product_author_snapshot}
                          </div>
                        )}
                      </td>
                      <td>× {item.quantity}</td>
                      <td>{money(item.unit_price)}</td>
                      <td style={{ textAlign: "end", fontWeight: 600 }}>{money(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ padding: "18px 20px", borderTop: "1px solid var(--adm-border)", background: "var(--adm-table-footer-bg)" }}>
              <div style={{ maxWidth: 280, marginInlineStart: "auto", display: "flex", flexDirection: "column", gap: 8, fontSize: 13.5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--adm-ink-secondary)" }}>
                  <span>Sous-total livres</span>
                  <span>{money(order.subtotal)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--adm-ink-secondary)" }}>
                  <span>Livraison ({order.shipping_provider || "Yalidine"})</span>
                  <span>{money(order.delivery_fee)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 16, paddingTop: 10, borderTop: "1px solid var(--adm-border)" }}>
                  <span>Total à encaisser</span>
                  <span style={{ color: "var(--adm-accent)" }}>{money(order.total)}</span>
                </div>
              </div>
            </div>
          </AdminCard>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <AdminCard title="Client & Livraison">
              <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13.5 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <User size={15} color="var(--adm-ink-muted)" />
                  <strong>{order.customer_name}</strong>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Phone size={15} color="var(--adm-ink-muted)" />
                  <a href={`tel:${order.customer_phone}`} style={{ color: "var(--adm-accent)", fontWeight: 500 }}>
                    {order.customer_phone}
                  </a>
                </div>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 8, color: "var(--adm-ink-secondary)" }}>
                  <MapPin size={15} color="var(--adm-ink-muted)" style={{ marginTop: 2, flexShrink: 0 }} />
                  <div>
                    <div>{[order.wilaya_snapshot, order.commune_snapshot].filter(Boolean).join(" · ")}</div>
                    <div>{order.delivery_address}</div>
                  </div>
                </div>
                {order.tracking_number && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Package size={15} color="var(--adm-ink-muted)" />
                    <span>Suivi : <strong>{order.tracking_number}</strong></span>
                  </div>
                )}
              </div>
            </AdminCard>

            {canEdit && (
              <AdminCard title="Mettre à jour la commande">
                <form onSubmit={saveChanges} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div className="adm-field">
                    <label className="adm-label" htmlFor="ord-status">Statut</label>
                    <select
                      id="ord-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as OrderStatus)}
                      className="adm-select"
                    >
                      {nextStatuses.map((s) => (
                        <option key={s} value={s}>
                          {statusLabel(s)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="adm-field">
                    <label className="adm-label" htmlFor="ord-track">N° de suivi Yalidine</label>
                    <input
                      id="ord-track"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      placeholder="YAL-15-..."
                      className="adm-input"
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label" htmlFor="ord-fee">Frais de livraison (DA)</label>
                    <input
                      id="ord-fee"
                      type="number"
                      min={0}
                      value={deliveryFee}
                      onChange={(e) => setDeliveryFee(Number(e.target.value))}
                      className="adm-input"
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label" htmlFor="ord-notes">Notes</label>
                    <textarea
                      id="ord-notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="adm-textarea"
                    />
                  </div>

                  <button type="submit" disabled={saving} className="adm-btn adm-btn-primary" style={{ width: "100%" }}>
                    <Save size={15} /> {saving ? "Enregistrement…" : "Enregistrer les modifications"}
                  </button>
                </form>
              </AdminCard>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
