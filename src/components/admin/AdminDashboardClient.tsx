"use client";
/* eslint react/no-unescaped-entities: off */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Toaster, toast } from "sonner";
import {
  ShoppingCart,
  BookOpen,
  Plus,
  Search,
  Trash2,
  Upload,
  Boxes,
  Users,
  Tag,
  Truck,
  CreditCard,
  ScrollText,
  ArrowRight,
  Pencil,
  Save,
  Download,
} from "lucide-react";
import type { AdminSession } from "@/server/auth/session";
import type { AdminPermission, AdminRole } from "@/server/permissions/rbac";
import { ADMIN_ROLES } from "@/server/permissions/rbac";
import AdminShell, { ADMIN_NAV_GROUPS, type AdminTabKey } from "./AdminShell";
import {
  AdminBadge,
  AdminCard,
  AdminDonutBreakdown,
  AdminEmptyState,
  AdminModal,
  AdminRevenueAreaChart,
  AdminSparklineKpiCard,
  AdminTableSkeleton,
  statusLabel,
  statusTone,
} from "./ui";

type BookRow = {
  id: string;
  title: string;
  slug: string;
  author: string | null;
  publisher: string | null;
  isbn: string | null;
  description: string | null;
  price: number | null;
  stock_quantity: number | null;
  availability: "available" | "out_of_stock" | "unavailable" | "preorder";
  cover_image_url: string | null;
  cover_storage_path: string | null;
  category_id: string | null;
  is_featured: boolean;
  is_new: boolean;
  is_published: boolean;
  archived_at: string | null;
  created_at: string;
};

type AnalyticsData = {
  summary: {
    totalOrders: number;
    pendingOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    totalRevenue: number;
    totalProducts: number;
    lowStockProducts: number;
    totalCustomers: number;
    topSellingBooks: { product_id: string; title: string; units_sold: number; revenue: number }[];
    salesTrend: { day: string; orders: number; revenue: number }[];
  };
  recentOrders: {
    id: string;
    order_number: string;
    customer_name: string;
    status: string;
    total: number;
    created_at: string;
    notification_status: string;
  }[];
  lowStockBooks: { id: string; title: string; stock_quantity: number | null; price: number | null }[];
};

const money = (v?: number | null) =>
  v !== undefined && v !== null ? `${Number(v).toLocaleString("fr-FR")} DA` : "—";

export default function AdminDashboardClient({ session }: { session: AdminSession }) {
  const router = useRouter();
  const can = useCallback((p: AdminPermission) => session.permissions.includes(p), [session.permissions]);

  const firstAllowedTab: AdminTabKey =
    ADMIN_NAV_GROUPS.flatMap((g) => g.items).find((i) => !i.perm || can(i.perm))?.key ?? "books";

  const [tab, setTab] = useState<AdminTabKey>(firstAllowedTab);
  const [dir, setDir] = useState<"ltr" | "rtl">("ltr");
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  // Overview
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState<7 | 30 | 365>(30);

  // Books
  const [books, setBooks] = useState<BookRow[]>([]);
  const [booksPage, setBooksPage] = useState(1);
  const [booksTotalPages, setBooksTotalPages] = useState(1);
  const [booksSearch, setBooksSearch] = useState("");
  const [booksStatus, setBooksStatus] = useState("active");
  const [booksSort, setBooksSort] = useState("created_desc");
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);
  const [bookModal, setBookModal] = useState<Partial<BookRow> | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadError, setUploadError] = useState("");

  // Pricing & Promotions
  const [promotions, setPromotions] = useState<Record<string, unknown>[]>([]);
  const [priceHistory, setPriceHistory] = useState<Record<string, unknown>[]>([]);
  const [promoForm, setPromoForm] = useState({
    name: "",
    code: "",
    discount_type: "percentage",
    discount_value: 10,
    min_order_amount: 0,
  });

  // Inventory
  const [invProducts, setInvProducts] = useState<Record<string, unknown>[]>([]);
  const [invMovements, setInvMovements] = useState<Record<string, unknown>[]>([]);
  const [invAdjust, setInvAdjust] = useState({ productId: "", delta: 1, reason: "Réapprovisionnement" });

  // Orders
  const [orders, setOrders] = useState<Record<string, unknown>[]>([]);
  const [ordersSearch, setOrdersSearch] = useState("");
  const [ordersStatus, setOrdersStatus] = useState("");
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersTotalPages, setOrdersTotalPages] = useState(1);

  // Customers
  const [customers, setCustomers] = useState<Record<string, unknown>[]>([]);
  const [customersSearch, setCustomersSearch] = useState("");

  // Taxonomy (Categories, Authors, Publishers)
  const [categories, setCategories] = useState<{ id: string; name: string; slug: string; display_order: number }[]>([]);
  const [authors, setAuthors] = useState<{ id: string; name: string; bio?: string }[]>([]);
  const [publishers, setPublishers] = useState<{ id: string; name: string; website?: string }[]>([]);
  const [newTaxName, setNewTaxName] = useState("");

  // Shipping & Payments
  const [shippingRates, setShippingRates] = useState<Record<string, unknown>[]>([]);
  const [yalidineInfo, setYalidineInfo] = useState<{ configured: boolean; notes: string } | null>(null);
  const [rateForm, setRateForm] = useState({ wilaya_code: "15", wilaya_name: "Tizi Ouzou", domicile_fee: 500, stop_desk_fee: 400 });
  const [paymentProviders, setPaymentProviders] = useState<Record<string, unknown>[]>([]);
  const [paymentTx, setPaymentTx] = useState<Record<string, unknown>[]>([]);

  // Admins, Settings, Audit
  const [adminsList, setAdminsList] = useState<Record<string, unknown>[]>([]);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [auditLogs, setAuditLogs] = useState<Record<string, unknown>[]>([]);

  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      setLoading(true);
      try {
        if (tab === "overview") {
          const res = await fetch(`/api/admin/analytics?days=${analyticsDays}`, { cache: "no-store" });
          if (res.ok && alive) setAnalytics(await res.json());
        } else if (tab === "books") {
          const params = new URLSearchParams({
            page: String(booksPage),
            limit: "20",
            status: booksStatus,
            sort: booksSort,
          });
          if (booksSearch.trim()) params.set("search", booksSearch.trim());
          const [booksRes, taxRes] = await Promise.all([
            fetch(`/api/admin/books?${params}`, { cache: "no-store" }),
            fetch("/api/admin/taxonomy", { cache: "no-store" }),
          ]);
          if (booksRes.ok && alive) {
            const b = await booksRes.json();
            setBooks(b.books ?? []);
            setBooksTotalPages(b.pagination?.totalPages ?? 1);
          }
          if (taxRes.ok && alive) {
            const t = await taxRes.json();
            setCategories(t.categories ?? []);
          }
        } else if (tab === "categories" || tab === "authors" || tab === "publishers") {
          const res = await fetch("/api/admin/taxonomy", { cache: "no-store" });
          if (res.ok && alive) {
            const d = await res.json();
            setCategories(d.categories ?? []);
            setAuthors(d.authors ?? []);
            setPublishers(d.publishers ?? []);
          }
        } else if (tab === "promotions") {
          const res = await fetch("/api/admin/pricing", { cache: "no-store" });
          if (res.ok && alive) {
            const d = await res.json();
            setPromotions(d.promotions ?? []);
            setPriceHistory(d.priceHistory ?? []);
          }
        } else if (tab === "inventory") {
          const res = await fetch("/api/admin/inventory", { cache: "no-store" });
          if (res.ok && alive) {
            const d = await res.json();
            setInvProducts(d.products ?? []);
            setInvMovements(d.movements ?? []);
          }
        } else if (tab === "orders") {
          const params = new URLSearchParams({ page: String(ordersPage), limit: "20" });
          if (ordersStatus) params.set("status", ordersStatus);
          if (ordersSearch.trim()) params.set("search", ordersSearch.trim());
          const res = await fetch(`/api/admin/orders?${params}`, { cache: "no-store" });
          if (res.ok && alive) {
            const d = await res.json();
            setOrders(d.orders ?? []);
            setOrdersTotalPages(d.pagination?.totalPages ?? 1);
          }
        } else if (tab === "customers") {
          const params = new URLSearchParams();
          if (customersSearch.trim()) params.set("search", customersSearch.trim());
          const res = await fetch(`/api/admin/customers?${params}`, { cache: "no-store" });
          if (res.ok && alive) {
            const d = await res.json();
            setCustomers(d.customers ?? []);
          }
        } else if (tab === "shipping") {
          const res = await fetch("/api/admin/shipping", { cache: "no-store" });
          if (res.ok && alive) {
            const d = await res.json();
            setShippingRates(d.rates ?? []);
            setYalidineInfo(d.yalidine ?? null);
          }
        } else if (tab === "payments") {
          const res = await fetch("/api/admin/payments", { cache: "no-store" });
          if (res.ok && alive) {
            const d = await res.json();
            setPaymentProviders(d.providers ?? []);
            setPaymentTx(d.transactions ?? []);
          }
        } else if (tab === "admins") {
          const res = await fetch("/api/admin/admins", { cache: "no-store" });
          if (res.ok && alive) {
            const d = await res.json();
            setAdminsList(d.admins ?? []);
          }
        } else if (tab === "settings") {
          const res = await fetch("/api/admin/settings", { cache: "no-store" });
          if (res.ok && alive) {
            const d = await res.json();
            setSettings(d.settings ?? {});
          }
        } else if (tab === "audit") {
          const res = await fetch("/api/admin/audit", { cache: "no-store" });
          if (res.ok && alive) {
            const d = await res.json();
            setAuditLogs(d.logs ?? []);
          }
        }
      } catch {
        if (alive) toast.error("Erreur lors du chargement des données.");
      } finally {
        if (alive) setLoading(false);
      }
    };
    const timer = window.setTimeout(() => {
      void run();
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [tab, analyticsDays, booksPage, booksStatus, booksSort, booksSearch, ordersPage, ordersStatus, ordersSearch, customersSearch, refreshTick]);

  async function logout() {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    router.replace("/admin/login");
    router.refresh();
  }

  async function saveBook(e: React.FormEvent) {
    e.preventDefault();
    if (!bookModal) return;
    const isEdit = Boolean(bookModal.id);
    const url = isEdit ? `/api/admin/books/${bookModal.id}` : "/api/admin/books";
    const res = await fetch(url, {
      method: isEdit ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: bookModal.title || "",
        author: bookModal.author || null,
        publisher: bookModal.publisher || null,
        isbn: bookModal.isbn || null,
        description: bookModal.description || null,
        category_id: bookModal.category_id || null,
        price: bookModal.price !== undefined && bookModal.price !== null ? Number(bookModal.price) : null,
        stock_quantity: bookModal.stock_quantity !== undefined && bookModal.stock_quantity !== null ? Number(bookModal.stock_quantity) : null,
        availability: bookModal.availability || "available",
        is_published: bookModal.is_published ?? true,
        is_new: bookModal.is_new ?? false,
        is_featured: bookModal.is_featured ?? false,
        cover_image_url: bookModal.cover_image_url || null,
        cover_storage_path: bookModal.cover_storage_path || null,
      }),
    });
    const body = await res.json();
    if (!res.ok) return toast.error(body.error || "Erreur lors de l'enregistrement.");
    toast.success(isEdit ? "Livre mis à jour." : "Livre ajouté au catalogue.");
    setBookModal(null);
    reload();
  }

  async function uploadCover(file: File) {
    setUploadingCover(true);
    setUploadError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (bookModal?.id) fd.append("productId", bookModal.id);
      const res = await fetch("/api/admin/uploads/cover", { method: "POST", body: fd });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Téléversement refusé.");
      setBookModal((prev) =>
        prev ? { ...prev, cover_image_url: body.publicUrl, cover_storage_path: body.storagePath } : prev
      );
      toast.success("Couverture téléversée.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur d'upload.";
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setUploadingCover(false);
    }
  }

  async function deleteBook(book: BookRow) {
    if (!window.confirm(`Supprimer définitivement « ${book.title} » ? L'historique des commandes est préservé.`)) return;
    const res = await fetch(`/api/admin/books/${book.id}`, { method: "DELETE" });
    const body = await res.json();
    if (!res.ok) return toast.error(body.error || "Suppression refusée.");
    toast.success("Livre supprimé.");
    reload();
  }

  async function runBulkAction(action: "publish" | "unpublish" | "delete") {
    if (!selectedBookIds.length) return;
    if (action === "delete" && !window.confirm(`Supprimer définitivement ${selectedBookIds.length} livre(s) ?`)) return;
    const res = await fetch("/api/admin/books/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: selectedBookIds, action }),
    });
    const body = await res.json();
    if (!res.ok) return toast.error(body.error || "Action groupée refusée.");
    toast.success(action === "delete" ? `${body.updated} livre(s) supprimé(s).` : `${body.updated} livre(s) mis à jour.`);
    setSelectedBookIds([]);
    reload();
  }

  async function submitInventoryAdjustment(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: invAdjust.productId,
        delta: Number(invAdjust.delta),
        reason: invAdjust.reason,
      }),
    });
    const body = await res.json();
    if (!res.ok) return toast.error(body.error || "Ajustement refusé.");
    toast.success(`Stock mis à jour (${body.adjustment.newQuantity}).`);
    reload();
  }

  async function submitPromotion(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/pricing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "promotion",
        payload: {
          name: promoForm.name,
          code: promoForm.code || null,
          discount_type: promoForm.discount_type,
          discount_value: Number(promoForm.discount_value),
          min_order_amount: Number(promoForm.min_order_amount) || 0,
          applies_to: "all",
          is_active: true,
        },
      }),
    });
    const body = await res.json();
    if (!res.ok) return toast.error(body.error || "Création refusée.");
    toast.success("Promotion créée.");
    setPromoForm({ name: "", code: "", discount_type: "percentage", discount_value: 10, min_order_amount: 0 });
    reload();
  }

  async function submitTaxonomy(kind: "category" | "author" | "publisher", e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/taxonomy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, payload: { name: newTaxName } }),
    });
    const body = await res.json();
    if (!res.ok) return toast.error(body.error || "Création impossible.");
    toast.success("Élément ajouté.");
    setNewTaxName("");
    reload();
  }

  async function submitShippingRate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/shipping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...rateForm,
        domicile_fee: Number(rateForm.domicile_fee),
        stop_desk_fee: Number(rateForm.stop_desk_fee),
      }),
    });
    const body = await res.json();
    if (!res.ok) return toast.error(body.error || "Enregistrement refusé.");
    toast.success("Tarif de livraison enregistré.");
    reload();
  }

  async function updateAdminAccount(userId: string, patch: { roleSlug?: AdminRole; isActive?: boolean }) {
    const res = await fetch("/api/admin/admins", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, ...patch }),
    });
    const body = await res.json();
    if (!res.ok) return toast.error(body.error || "Modification refusée.");
    toast.success("Compte administrateur mis à jour.");
    reload();
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    const body = await res.json();
    if (!res.ok) return toast.error(body.error || "Sauvegarde impossible.");
    toast.success("Paramètres enregistrés.");
  }

  const nonCancelledOrders = analytics
    ? Math.max(0, analytics.summary.totalOrders - analytics.summary.cancelledOrders)
    : 0;
  const averageOrderValue =
    analytics && nonCancelledOrders > 0
      ? Math.round(analytics.summary.totalRevenue / nonCancelledOrders)
      : 0;
  const inProgressOrders = analytics
    ? Math.max(
        0,
        analytics.summary.totalOrders -
          analytics.summary.completedOrders -
          analytics.summary.pendingOrders -
          analytics.summary.cancelledOrders
      )
    : 0;
  const revSpark = analytics?.summary.salesTrend.map((p) => p.revenue) ?? [0, 0];
  const ordSpark = analytics?.summary.salesTrend.map((p) => p.orders) ?? [0, 0];
  const aovSpark =
    analytics?.summary.salesTrend.map((p) => (p.orders > 0 ? Math.round(p.revenue / p.orders) : 0)) ?? [0, 0];
  const todayLabel = new Date().toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  function exportSummaryCsv() {
    if (!analytics) return;
    const rows = [
      ["Date", "Commandes", "Revenus (DA)"],
      ...analytics.summary.salesTrend.map((r) => [r.day, String(r.orders), String(r.revenue)]),
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `simseem-ventes-${analyticsDays}j.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Export CSV téléchargé.");
  }

  return (
    <AdminShell
      session={session}
      activeTab={tab}
      onSelectTab={(next) => {
        setTab(next);
        setNewTaxName("");
      }}
      dir={dir}
      onToggleDir={() => setDir((d) => (d === "ltr" ? "rtl" : "ltr"))}
      onLogout={logout}
    >
      <Toaster position="top-right" richColors />

      {/* ==================== 1. DASHBOARD OVERVIEW ==================== */}
      {tab === "overview" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Tableau de bord</h1>
              <p>
                Bonjour, {session.displayName.split(" ")[0]}. Voici la situation de Simseem aujourd'hui,{" "}
                {todayLabel}.
              </p>
            </div>
            <div className="adm-page-actions">
              <button
                type="button"
                className="adm-btn adm-btn-secondary"
                disabled={!analytics}
                onClick={exportSummaryCsv}
              >
                <Download size={14} /> Exporter
              </button>
              {can("products:create") && (
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  onClick={() => {
                    setTab("books");
                    setBookModal({ availability: "available", is_published: true, is_new: true, is_featured: false });
                  }}
                >
                  <Plus size={15} /> Nouveau livre
                </button>
              )}
            </div>
          </div>

          {loading || !analytics ? (
            <AdminCard padded={false}>
              <AdminTableSkeleton rows={4} cols={4} />
            </AdminCard>
          ) : (
            <>
              <div className="adm-kpi-grid-4">
                <AdminSparklineKpiCard
                  label="Chiffre d'affaires"
                  value={money(analytics.summary.totalRevenue)}
                  sub="Hors commandes annulées"
                  badge={`${analyticsDays}j`}
                  badgeTone="teal"
                  sparkData={revSpark}
                  strokeColor="#6366f1"
                />
                <AdminSparklineKpiCard
                  label="Commandes"
                  value={analytics.summary.totalOrders.toLocaleString("fr-FR")}
                  sub={`${analytics.summary.pendingOrders} en attente`}
                  badge={analytics.summary.pendingOrders > 0 ? `${analytics.summary.pendingOrders} à traiter` : "À jour"}
                  badgeTone={analytics.summary.pendingOrders > 0 ? "warning" : "success"}
                  sparkData={ordSpark}
                  strokeColor="#06b6d4"
                />
                <AdminSparklineKpiCard
                  label="Panier moyen"
                  value={money(averageOrderValue)}
                  sub={`Sur ${nonCancelledOrders} commandes`}
                  badge="DZD"
                  badgeTone="success"
                  sparkData={aovSpark}
                  strokeColor="#10b981"
                />
                <AdminSparklineKpiCard
                  label="Catalogue & Stock"
                  value={analytics.summary.totalProducts.toLocaleString("fr-FR")}
                  sub={`${analytics.summary.totalCustomers} clients enregistrés`}
                  badge={`${analytics.summary.lowStockProducts} stock faible`}
                  badgeTone={analytics.summary.lowStockProducts > 0 ? "danger" : "success"}
                  sparkData={[analytics.summary.totalProducts, Math.max(0, analytics.summary.totalProducts - analytics.summary.lowStockProducts)]}
                  strokeColor="#f43f5e"
                />
              </div>

              <div className="adm-grid-aside">
                <AdminCard
                  title="Chiffre d'affaires"
                  description={`Total cumulé : ${money(analytics.summary.totalRevenue)}`}
                  actions={
                    <div className="adm-segmented" role="group" aria-label="Période">
                      <button
                        type="button"
                        className={analyticsDays === 7 ? "is-active" : ""}
                        onClick={() => setAnalyticsDays(7)}
                      >
                        7 jours
                      </button>
                      <button
                        type="button"
                        className={analyticsDays === 30 ? "is-active" : ""}
                        onClick={() => setAnalyticsDays(30)}
                      >
                        30 jours
                      </button>
                      <button
                        type="button"
                        className={analyticsDays === 365 ? "is-active" : ""}
                        onClick={() => setAnalyticsDays(365)}
                      >
                        12 mois
                      </button>
                    </div>
                  }
                >
                  <AdminRevenueAreaChart data={analytics.summary.salesTrend} />
                </AdminCard>

                <AdminCard title="Répartition des commandes" description="Par statut actuel">
                  <AdminDonutBreakdown
                    total={analytics.summary.totalOrders}
                    centerLabel="Commandes"
                    segments={[
                      { label: "Livrées", value: analytics.summary.completedOrders, color: "#10b981" },
                      { label: "En attente", value: analytics.summary.pendingOrders, color: "#f59e0b" },
                      { label: "En cours", value: inProgressOrders, color: "#06b6d4" },
                      { label: "Annulées", value: analytics.summary.cancelledOrders, color: "#f43f5e" },
                    ]}
                  />
                </AdminCard>
              </div>

              <div className="adm-grid-aside">
                <AdminCard
                  title="Commandes récentes"
                  description="Dernières commandes reçues sur la boutique"
                  actions={
                    <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => setTab("orders")}>
                      Tout voir <ArrowRight size={13} />
                    </button>
                  }
                  padded={false}
                >
                  {analytics.recentOrders.length === 0 ? (
                    <AdminEmptyState icon={<ShoppingCart size={20} />} title="Aucune commande récente" />
                  ) : (
                    <div className="adm-table-wrap">
                      <table className="adm-table">
                        <thead>
                          <tr>
                            <th>Commande</th>
                            <th>Client</th>
                            <th>Statut</th>
                            <th style={{ textAlign: "end" }}>Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analytics.recentOrders.map((o) => (
                            <tr key={o.id}>
                              <td>
                                <Link href={`/admin/orders/${o.id}`} style={{ color: "var(--adm-accent)", fontWeight: 600 }}>
                                  {o.order_number}
                                </Link>
                              </td>
                              <td>{o.customer_name}</td>
                              <td>
                                <AdminBadge tone={statusTone(o.status)}>{statusLabel(o.status)}</AdminBadge>
                              </td>
                              <td style={{ textAlign: "end", fontWeight: 600 }}>{money(o.total)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </AdminCard>

                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                  <AdminCard title="Meilleures ventes" description="Titres les plus commandés">
                    {analytics.summary.topSellingBooks.length === 0 ? (
                      <p style={{ margin: 0, fontSize: 13, color: "var(--adm-ink-muted)" }}>Aucune vente enregistrée.</p>
                    ) : (
                      analytics.summary.topSellingBooks.map((b, idx) => (
                        <div key={idx} className="adm-list-row">
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 500, fontSize: 13.5 }}>{b.title}</div>
                            <div style={{ fontSize: 12, color: "var(--adm-ink-muted)" }}>{money(b.revenue)}</div>
                          </div>
                          <AdminBadge tone="teal">{b.units_sold} ex.</AdminBadge>
                        </div>
                      ))
                    )}
                  </AdminCard>

                  <AdminCard
                    title="Alertes inventaire"
                    description="Ouvrages à réapprovisionner"
                    actions={
                      <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => setTab("inventory")}>
                        Gérer
                      </button>
                    }
                  >
                    {analytics.lowStockBooks.length === 0 ? (
                      <p style={{ margin: 0, fontSize: 13, color: "var(--adm-ink-muted)" }}>Tous les stocks sont sains.</p>
                    ) : (
                      analytics.lowStockBooks.map((b) => (
                        <div key={b.id} className="adm-list-row">
                          <span style={{ fontWeight: 500, fontSize: 13.5 }}>{b.title}</span>
                          <AdminBadge tone={(b.stock_quantity ?? 0) === 0 ? "danger" : "warning"}>
                            Stock : {b.stock_quantity ?? 0}
                          </AdminBadge>
                        </div>
                      ))
                    )}
                  </AdminCard>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* ==================== 2. BOOKS MANAGEMENT ==================== */}
      {tab === "books" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Livres</h1>
              <p>Gérez le catalogue, les couvertures, les prix, les ISBN et la visibilité.</p>
            </div>
            <div className="adm-page-actions">
              {can("products:create") && (
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  onClick={() => setBookModal({ availability: "available", is_published: true, is_new: false, is_featured: false })}
                >
                  <Plus size={15} /> Ajouter un livre
                </button>
              )}
            </div>
          </div>

          <AdminCard padded={false}>
            <div className="adm-toolbar">
              <div className="adm-toolbar-group">
                <div className="adm-search-box">
                  <Search size={15} />
                  <input
                    className="adm-input"
                    value={booksSearch}
                    onChange={(e) => {
                      setBooksSearch(e.target.value);
                      setBooksPage(1);
                    }}
                    placeholder="Rechercher titre, auteur, ISBN..."
                  />
                </div>
                <select
                  aria-label="Filtrer par statut"
                  value={booksStatus}
                  onChange={(e) => {
                    setBooksStatus(e.target.value);
                    setBooksPage(1);
                  }}
                  className="adm-select"
                  style={{ width: 150 }}
                >
                  <option value="active">Tous actifs</option>
                  <option value="published">Publiés</option>
                  <option value="draft">Brouillons</option>
                  <option value="archived">Archivés</option>
                </select>
                <select
                  aria-label="Trier les livres"
                  value={booksSort}
                  onChange={(e) => setBooksSort(e.target.value)}
                  className="adm-select"
                  style={{ width: 170 }}
                >
                  <option value="created_desc">Plus récents</option>
                  <option value="price_asc">Prix croissant</option>
                  <option value="price_desc">Prix décroissant</option>
                  <option value="stock_asc">Stock croissant</option>
                </select>
              </div>

              {selectedBookIds.length > 0 && can("products:update") && (
                <div className="adm-toolbar-group">
                  <span style={{ fontSize: 12.5, color: "var(--adm-ink-muted)" }}>
                    {selectedBookIds.length} sélectionné(s)
                  </span>
                  <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" onClick={() => runBulkAction("publish")}>
                    Publier
                  </button>
                  <button type="button" className="adm-btn adm-btn-danger adm-btn-sm" onClick={() => runBulkAction("delete")}>
                    Supprimer
                  </button>
                </div>
              )}
            </div>

            {loading ? (
              <AdminTableSkeleton rows={6} cols={6} />
            ) : books.length === 0 ? (
              <AdminEmptyState
                icon={<BookOpen size={22} />}
                title="Aucun livre trouvé"
                description="Essayez un autre filtre ou ajoutez votre premier ouvrage."
              />
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th style={{ width: 40 }}></th>
                      <th>Livre</th>
                      <th>ISBN</th>
                      <th>Prix</th>
                      <th>Stock</th>
                      <th>Statut</th>
                      <th style={{ textAlign: "end" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {books.map((book) => (
                      <tr key={book.id}>
                        <td>
                          <input
                            type="checkbox"
                            className="adm-checkbox"
                            aria-label={`Sélectionner ${book.title}`}
                            checked={selectedBookIds.includes(book.id)}
                            onChange={(e) =>
                              setSelectedBookIds((prev) =>
                                e.target.checked ? [...prev, book.id] : prev.filter((id) => id !== book.id)
                              )
                            }
                          />
                        </td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <div className="adm-thumb">
                              {book.cover_image_url ? (
                                <Image src={book.cover_image_url} alt="" width={38} height={50} unoptimized />
                              ) : (
                                <BookOpen size={15} />
                              )}
                            </div>
                            <div>
                              <div style={{ fontWeight: 600 }}>{book.title}</div>
                              <div style={{ fontSize: 12, color: "var(--adm-ink-muted)" }}>
                                {book.author || "Auteur non renseigné"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td style={{ fontSize: 12.5, color: "var(--adm-ink-secondary)" }}>{book.isbn || "—"}</td>
                        <td style={{ fontWeight: 600 }}>{money(book.price)}</td>
                        <td>
                          <AdminBadge
                            tone={
                              book.stock_quantity === null
                                ? "neutral"
                                : book.stock_quantity === 0
                                  ? "danger"
                                  : book.stock_quantity <= 5
                                    ? "warning"
                                    : "success"
                            }
                          >
                            {book.stock_quantity ?? "À confirmer"}
                          </AdminBadge>
                        </td>
                        <td>
                          <AdminBadge tone={book.archived_at ? "danger" : book.is_published ? "success" : "warning"}>
                            {book.archived_at ? "Archivé" : book.is_published ? "Publié" : "Brouillon"}
                          </AdminBadge>
                        </td>
                        <td style={{ textAlign: "end", whiteSpace: "nowrap" }}>
                          <div style={{ display: "inline-flex", gap: 6 }}>
                            {can("products:update") && (
                              <button
                                type="button"
                                className="adm-btn adm-btn-secondary adm-btn-sm"
                                onClick={() => setBookModal(book)}
                              >
                                <Pencil size={13} /> Modifier
                              </button>
                            )}
                            {can("products:archive") && (
                              <button
                                type="button"
                                className="adm-btn adm-btn-danger adm-btn-sm"
                                onClick={() => deleteBook(book)}
                              >
                                <Trash2 size={13} /> Supprimer
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="adm-table-footer">
              <span>
                Page {booksPage} sur {booksTotalPages}
              </span>
              <div className="adm-toolbar-group">
                <button
                  type="button"
                  disabled={booksPage <= 1}
                  onClick={() => setBooksPage((p) => p - 1)}
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                >
                  Précédent
                </button>
                <button
                  type="button"
                  disabled={booksPage >= booksTotalPages}
                  onClick={() => setBooksPage((p) => p + 1)}
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                >
                  Suivant
                </button>
              </div>
            </div>
          </AdminCard>
        </>
      )}

      {/* ==================== 3. CATEGORIES / AUTHORS / PUBLISHERS ==================== */}
      {(tab === "categories" || tab === "authors" || tab === "publishers") && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>{tab === "categories" ? "Catégories" : tab === "authors" ? "Auteurs" : "Éditeurs"}</h1>
              <p>Organisez la taxonomie éditoriale de la librairie.</p>
            </div>
          </div>

          <div className="adm-grid-aside">
            <AdminCard
              title={
                tab === "categories"
                  ? `Catégories (${categories.length})`
                  : tab === "authors"
                    ? `Auteurs (${authors.length})`
                    : `Éditeurs (${publishers.length})`
              }
              padded={false}
            >
              {loading ? (
                <AdminTableSkeleton rows={5} cols={2} />
              ) : (
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Nom</th>
                        <th>Détail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tab === "categories" &&
                        categories.map((c) => (
                          <tr key={c.id}>
                            <td style={{ fontWeight: 600 }}>{c.name}</td>
                            <td style={{ color: "var(--adm-ink-muted)", fontSize: 12.5 }}>/{c.slug}</td>
                          </tr>
                        ))}
                      {tab === "authors" &&
                        authors.map((a) => (
                          <tr key={a.id}>
                            <td style={{ fontWeight: 600 }}>{a.name}</td>
                            <td style={{ color: "var(--adm-ink-muted)", fontSize: 12.5 }}>{a.bio || "—"}</td>
                          </tr>
                        ))}
                      {tab === "publishers" &&
                        publishers.map((p) => (
                          <tr key={p.id}>
                            <td style={{ fontWeight: 600 }}>{p.name}</td>
                            <td style={{ color: "var(--adm-ink-muted)", fontSize: 12.5 }}>{p.website || "—"}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminCard>

            {can("products:create") && (
              <AdminCard
                title={
                  tab === "categories"
                    ? "Nouvelle catégorie"
                    : tab === "authors"
                      ? "Nouvel auteur"
                      : "Nouvel éditeur"
                }
              >
                <form
                  onSubmit={(e) =>
                    submitTaxonomy(tab === "categories" ? "category" : tab === "authors" ? "author" : "publisher", e)
                  }
                  style={{ display: "flex", flexDirection: "column", gap: 14 }}
                >
                  <div className="adm-field">
                    <label className="adm-label" htmlFor="tax-name">Nom</label>
                    <input
                      id="tax-name"
                      required
                      value={newTaxName}
                      onChange={(e) => setNewTaxName(e.target.value)}
                      placeholder="Saisir un nom..."
                      className="adm-input"
                    />
                  </div>
                  <button type="submit" className="adm-btn adm-btn-primary">
                    <Plus size={15} /> Ajouter
                  </button>
                </form>
              </AdminCard>
            )}
          </div>
        </>
      )}

      {/* ==================== 4. INVENTORY ==================== */}
      {tab === "inventory" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Inventaire & Mouvements</h1>
              <p>Ajustements transactionnels sécurisés (protection contre les stocks négatifs).</p>
            </div>
          </div>

          <div className="adm-grid-aside">
            <AdminCard title="Historique des mouvements" padded={false}>
              {loading ? (
                <AdminTableSkeleton rows={5} cols={4} />
              ) : invMovements.length === 0 ? (
                <AdminEmptyState icon={<Boxes size={22} />} title="Aucun mouvement enregistré" />
              ) : (
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Livre</th>
                        <th>Raison</th>
                        <th>Variation</th>
                        <th style={{ textAlign: "end" }}>Nouveau stock</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invMovements.map((m) => (
                        <tr key={String(m.id)}>
                          <td style={{ fontWeight: 500 }}>
                            {String((m.products as { title?: string } | null)?.title ?? m.product_id)}
                          </td>
                          <td style={{ color: "var(--adm-ink-secondary)" }}>{String(m.reason)}</td>
                          <td>
                            <AdminBadge tone={Number(m.delta) > 0 ? "success" : "danger"}>
                              {Number(m.delta) > 0 ? `+${m.delta}` : String(m.delta)}
                            </AdminBadge>
                          </td>
                          <td style={{ textAlign: "end", fontWeight: 600 }}>{String(m.new_quantity)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminCard>

            {can("inventory:adjust") && (
              <AdminCard title="Ajuster un stock" description="Utilisez un nombre positif (entrée) ou négatif (sortie).">
                <form onSubmit={submitInventoryAdjustment} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div className="adm-field">
                    <label className="adm-label" htmlFor="inv-book">Livre</label>
                    <select
                      id="inv-book"
                      required
                      value={invAdjust.productId}
                      onChange={(e) => setInvAdjust({ ...invAdjust, productId: e.target.value })}
                      className="adm-select"
                    >
                      <option value="">Sélectionner un livre…</option>
                      {invProducts.map((p) => (
                        <option key={String(p.id)} value={String(p.id)}>
                          {String(p.title)} (Stock : {String(p.stock_quantity ?? 0)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="adm-field">
                    <label className="adm-label" htmlFor="inv-delta">Variation (+ / -)</label>
                    <input
                      id="inv-delta"
                      type="number"
                      required
                      value={invAdjust.delta}
                      onChange={(e) => setInvAdjust({ ...invAdjust, delta: Number(e.target.value) })}
                      className="adm-input"
                    />
                  </div>
                  <div className="adm-field">
                    <label className="adm-label" htmlFor="inv-reason">Motif</label>
                    <input
                      id="inv-reason"
                      required
                      value={invAdjust.reason}
                      onChange={(e) => setInvAdjust({ ...invAdjust, reason: e.target.value })}
                      className="adm-input"
                    />
                  </div>
                  <button type="submit" className="adm-btn adm-btn-primary">
                    <Save size={15} /> Appliquer l'ajustement
                  </button>
                </form>
              </AdminCard>
            )}
          </div>
        </>
      )}

      {/* ==================== 5. ORDERS ==================== */}
      {tab === "orders" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Commandes</h1>
              <p>Suivez les commandes, mettez à jour les statuts et gérez les notifications WhatsApp.</p>
            </div>
          </div>

          <AdminCard padded={false}>
            <div className="adm-toolbar">
              <div className="adm-toolbar-group">
                <div className="adm-search-box">
                  <Search size={15} />
                  <input
                    className="adm-input"
                    value={ordersSearch}
                    onChange={(e) => {
                      setOrdersSearch(e.target.value);
                      setOrdersPage(1);
                    }}
                    placeholder="N° commande, client, téléphone..."
                  />
                </div>
                <select
                  aria-label="Filtrer par statut"
                  value={ordersStatus}
                  onChange={(e) => {
                    setOrdersStatus(e.target.value);
                    setOrdersPage(1);
                  }}
                  className="adm-select"
                  style={{ width: 170 }}
                >
                  <option value="">Tous les statuts</option>
                  <option value="pending">En attente</option>
                  <option value="confirmed">Confirmée</option>
                  <option value="processing">En préparation</option>
                  <option value="shipped">Expédiée</option>
                  <option value="delivered">Livrée</option>
                  <option value="cancelled">Annulée</option>
                </select>
              </div>
            </div>

            {loading ? (
              <AdminTableSkeleton rows={6} cols={6} />
            ) : orders.length === 0 ? (
              <AdminEmptyState icon={<ShoppingCart size={22} />} title="Aucune commande trouvée" />
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>N° Commande</th>
                      <th>Client</th>
                      <th>Wilaya</th>
                      <th>Total</th>
                      <th>Statut</th>
                      <th>WhatsApp</th>
                      <th style={{ textAlign: "end" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={String(o.id)}>
                        <td style={{ fontWeight: 600 }}>{String(o.order_number)}</td>
                        <td>
                          <div style={{ fontWeight: 500 }}>{String(o.customer_name)}</div>
                          <div style={{ fontSize: 12, color: "var(--adm-ink-muted)" }}>{String(o.customer_phone)}</div>
                        </td>
                        <td>{String(o.wilaya_snapshot || "—")}</td>
                        <td style={{ fontWeight: 600 }}>{money(o.total as number)}</td>
                        <td>
                          <AdminBadge tone={statusTone(String(o.status))}>{statusLabel(String(o.status))}</AdminBadge>
                        </td>
                        <td>
                          <AdminBadge tone={statusTone(String(o.notification_status))}>
                            {statusLabel(String(o.notification_status))}
                          </AdminBadge>
                        </td>
                        <td style={{ textAlign: "end" }}>
                          <Link href={`/admin/orders/${o.id}`} className="adm-btn adm-btn-secondary adm-btn-sm">
                            Gérer <ArrowRight size={13} />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="adm-table-footer">
              <span>
                Page {ordersPage} sur {ordersTotalPages}
              </span>
              <div className="adm-toolbar-group">
                <button
                  type="button"
                  disabled={ordersPage <= 1}
                  onClick={() => setOrdersPage((p) => p - 1)}
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                >
                  Précédent
                </button>
                <button
                  type="button"
                  disabled={ordersPage >= ordersTotalPages}
                  onClick={() => setOrdersPage((p) => p + 1)}
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                >
                  Suivant
                </button>
              </div>
            </div>
          </AdminCard>
        </>
      )}

      {/* ==================== 6. CUSTOMERS ==================== */}
      {tab === "customers" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Clients</h1>
              <p>Consultez les coordonnées et l'historique d'achats de vos lecteurs.</p>
            </div>
          </div>

          <AdminCard padded={false}>
            <div className="adm-toolbar">
              <div className="adm-search-box">
                <Search size={15} />
                <input
                  className="adm-input"
                  value={customersSearch}
                  onChange={(e) => setCustomersSearch(e.target.value)}
                  placeholder="Rechercher par nom ou téléphone..."
                />
              </div>
            </div>

            {loading ? (
              <AdminTableSkeleton rows={5} cols={4} />
            ) : customers.length === 0 ? (
              <AdminEmptyState icon={<Users size={22} />} title="Aucun client trouvé" />
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Téléphone</th>
                      <th>Wilaya / Commune</th>
                      <th style={{ textAlign: "end" }}>Commandes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.map((c) => (
                      <tr key={String(c.id)}>
                        <td style={{ fontWeight: 600 }}>{String(c.full_name)}</td>
                        <td style={{ color: "var(--adm-accent)" }}>{String(c.phone)}</td>
                        <td style={{ color: "var(--adm-ink-secondary)" }}>
                          {[c.wilaya, c.commune].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td style={{ textAlign: "end" }}>
                          <AdminBadge tone="teal">{Array.isArray(c.orders) ? c.orders.length : 0} cmd</AdminBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCard>
        </>
      )}

      {/* ==================== 7. PROMOTIONS & PRICING ==================== */}
      {tab === "promotions" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Promotions & Tarification</h1>
              <p>Créez des remises, des codes promotionnels et consultez l'historique des prix.</p>
            </div>
          </div>

          <div className="adm-grid-2">
            {can("pricing:update") && (
              <AdminCard title="Nouvelle promotion / code promo">
                <form onSubmit={submitPromotion} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div className="adm-field">
                    <label className="adm-label" htmlFor="pr-name">Nom de l'offre</label>
                    <input
                      id="pr-name"
                      required
                      placeholder="Ex : Rentrée Littéraire 2026"
                      value={promoForm.name}
                      onChange={(e) => setPromoForm({ ...promoForm, name: e.target.value })}
                      className="adm-input"
                    />
                  </div>
                  <div className="adm-form-grid">
                    <div className="adm-field">
                      <label className="adm-label" htmlFor="pr-code">Code promo (optionnel)</label>
                      <input
                        id="pr-code"
                        placeholder="SIMSEEM15"
                        value={promoForm.code}
                        onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })}
                        className="adm-input"
                      />
                    </div>
                    <div className="adm-field">
                      <label className="adm-label" htmlFor="pr-type">Type de remise</label>
                      <select
                        id="pr-type"
                        value={promoForm.discount_type}
                        onChange={(e) => setPromoForm({ ...promoForm, discount_type: e.target.value })}
                        className="adm-select"
                      >
                        <option value="percentage">Pourcentage (%)</option>
                        <option value="fixed">Montant fixe (DA)</option>
                      </select>
                    </div>
                    <div className="adm-field">
                      <label className="adm-label" htmlFor="pr-val">Valeur</label>
                      <input
                        id="pr-val"
                        type="number"
                        min={1}
                        value={promoForm.discount_value}
                        onChange={(e) => setPromoForm({ ...promoForm, discount_value: Number(e.target.value) })}
                        className="adm-input"
                      />
                    </div>
                    <div className="adm-field">
                      <label className="adm-label" htmlFor="pr-min">Commande min (DA)</label>
                      <input
                        id="pr-min"
                        type="number"
                        min={0}
                        value={promoForm.min_order_amount}
                        onChange={(e) => setPromoForm({ ...promoForm, min_order_amount: Number(e.target.value) })}
                        className="adm-input"
                      />
                    </div>
                  </div>
                  <button type="submit" className="adm-btn adm-btn-primary">
                    <Tag size={15} /> Créer la promotion
                  </button>
                </form>
              </AdminCard>
            )}

            <AdminCard title={`Promotions configurées (${promotions.length})`}>
              {promotions.length === 0 ? (
                <AdminEmptyState icon={<Tag size={20} />} title="Aucune promotion active" />
              ) : (
                promotions.map((p) => (
                  <div key={String(p.id)} className="adm-list-row">
                    <div>
                      <div style={{ fontWeight: 600 }}>{String(p.name)}</div>
                      <div style={{ fontSize: 12, color: "var(--adm-ink-muted)" }}>
                        Code : {String(p.code || "Automatique")}
                      </div>
                    </div>
                    <AdminBadge tone="teal">
                      -{String(p.discount_value)} {p.discount_type === "percentage" ? "%" : "DA"}
                    </AdminBadge>
                  </div>
                ))
              )}
            </AdminCard>
          </div>

          <AdminCard title="Historique des modifications de prix" padded={false}>
            {priceHistory.length === 0 ? (
              <AdminEmptyState icon={<Tag size={20} />} title="Aucun changement de prix enregistré" />
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Livre</th>
                      <th>Ancien prix</th>
                      <th>Nouveau prix</th>
                      <th>Motif</th>
                    </tr>
                  </thead>
                  <tbody>
                    {priceHistory.map((h) => (
                      <tr key={String(h.id)}>
                        <td style={{ fontWeight: 500 }}>
                          {String((h.products as { title?: string } | null)?.title ?? h.product_id)}
                        </td>
                        <td style={{ color: "var(--adm-ink-muted)" }}>{money(h.old_price as number | null)}</td>
                        <td style={{ fontWeight: 600 }}>{money(h.new_price as number | null)}</td>
                        <td style={{ color: "var(--adm-ink-secondary)" }}>{String(h.reason || "—")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCard>
        </>
      )}

      {/* ==================== 8. SHIPPING ==================== */}
      {tab === "shipping" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Livraison & Tarifs par Wilaya</h1>
              <p>Configurez les tarifs Domicile / Stop-Desk et la connexion Yalidine Express.</p>
            </div>
          </div>

          {yalidineInfo && (
            <AdminCard
              title="Prestataire Yalidine Express"
              description={yalidineInfo.notes}
              actions={
                <AdminBadge tone={yalidineInfo.configured ? "success" : "warning"}>
                  {yalidineInfo.configured ? "Connecté" : "Clés API requises"}
                </AdminBadge>
              }
            >
              <div style={{ fontSize: 13, color: "var(--adm-ink-secondary)" }}>
                Endpoint serveur : <code>https://api.yalidine.app/v1</code>
              </div>
            </AdminCard>
          )}

          {can("shipping:manage") && (
            <AdminCard title="Ajouter ou mettre à jour un tarif wilaya">
              <form onSubmit={submitShippingRate} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, alignItems: "end" }}>
                <div className="adm-field">
                  <label className="adm-label">Code</label>
                  <input value={rateForm.wilaya_code} onChange={(e) => setRateForm({ ...rateForm, wilaya_code: e.target.value })} className="adm-input" required />
                </div>
                <div className="adm-field">
                  <label className="adm-label">Wilaya</label>
                  <input value={rateForm.wilaya_name} onChange={(e) => setRateForm({ ...rateForm, wilaya_name: e.target.value })} className="adm-input" required />
                </div>
                <div className="adm-field">
                  <label className="adm-label">Domicile (DA)</label>
                  <input type="number" value={rateForm.domicile_fee} onChange={(e) => setRateForm({ ...rateForm, domicile_fee: Number(e.target.value) })} className="adm-input" required />
                </div>
                <div className="adm-field">
                  <label className="adm-label">Stop-Desk (DA)</label>
                  <input type="number" value={rateForm.stop_desk_fee} onChange={(e) => setRateForm({ ...rateForm, stop_desk_fee: Number(e.target.value) })} className="adm-input" required />
                </div>
                <button type="submit" className="adm-btn adm-btn-primary" style={{ height: 38 }}>
                  <Save size={14} /> Enregistrer
                </button>
              </form>
            </AdminCard>
          )}

          <AdminCard title={`Tarifs configurés (${shippingRates.length})`} padded={false}>
            {shippingRates.length === 0 ? (
              <AdminEmptyState icon={<Truck size={22} />} title="Aucun tarif configuré en base" />
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Wilaya</th>
                      <th>À domicile</th>
                      <th>Stop-Desk</th>
                      <th>Transporteur</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shippingRates.map((r) => (
                      <tr key={String(r.wilaya_code)}>
                        <td><AdminBadge tone="neutral">{String(r.wilaya_code)}</AdminBadge></td>
                        <td style={{ fontWeight: 600 }}>{String(r.wilaya_name)}</td>
                        <td>{money(r.domicile_fee as number)}</td>
                        <td>{money(r.stop_desk_fee as number)}</td>
                        <td>{String(r.provider)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCard>
        </>
      )}

      {/* ==================== 9. PAYMENTS ==================== */}
      {tab === "payments" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Paiements</h1>
              <p>Mode de paiement actif pour la boutique.</p>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {paymentProviders.map((p) => (
              <AdminCard
                key={String(p.key)}
                title={String(p.label)}
                actions={
                  <AdminBadge tone={p.configured ? "success" : "neutral"}>
                    {p.configured ? "Actif" : "Non configuré"}
                  </AdminBadge>
                }
              >
                <p style={{ margin: 0, fontSize: 13, color: "var(--adm-ink-secondary)" }}>{String(p.notes)}</p>
              </AdminCard>
            ))}
          </div>

          <AdminCard title={`Transactions (${paymentTx.length})`} padded={false}>
            {paymentTx.length === 0 && (
              <AdminEmptyState
                icon={<CreditCard size={22} />}
                title="Paiement à la livraison uniquement"
                description="Les encaissements en espèces à la réception (COD) sont suivis directement sur chaque commande."
              />
            )}
          </AdminCard>
        </>
      )}

      {/* ==================== 10. ADMINISTRATORS & RBAC ==================== */}
      {tab === "admins" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Administrateurs & Rôles (RBAC)</h1>
              <p>Gérez les comptes autorisés. La modification de votre propre rôle est bloquée par sécurité.</p>
            </div>
          </div>

          <AdminCard padded={false}>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Administrateur</th>
                    <th>Rôle attribué</th>
                    <th>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {adminsList.map((a) => {
                    const isSelf = String(a.user_id) === session.userId;
                    return (
                      <tr key={String(a.user_id)}>
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {String(a.display_name)}{" "}
                            {isSelf && <AdminBadge tone="teal">Vous</AdminBadge>}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--adm-ink-muted)" }}>
                            {String(a.email || a.user_id)}
                          </div>
                        </td>
                        <td>
                          <select
                            aria-label={`Rôle de ${String(a.display_name)}`}
                            disabled={isSelf}
                            value={String(a.role_slug || "super_admin")}
                            onChange={(e) => updateAdminAccount(String(a.user_id), { roleSlug: e.target.value as AdminRole })}
                            className="adm-select"
                            style={{ maxWidth: 220 }}
                          >
                            {ADMIN_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <label className="adm-check-label">
                            <input
                              type="checkbox"
                              className="adm-checkbox"
                              disabled={isSelf}
                              checked={Boolean(a.is_active)}
                              onChange={(e) => updateAdminAccount(String(a.user_id), { isActive: e.target.checked })}
                            />
                            <span>{a.is_active ? "Actif" : "Désactivé"}</span>
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </AdminCard>
        </>
      )}

      {/* ==================== 11. SETTINGS ==================== */}
      {tab === "settings" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Paramètres de la boutique</h1>
              <p>Informations publiques et politiques commerciales (les clés secrètes restent uniquement côté serveur).</p>
            </div>
          </div>

          <AdminCard title="Configuration générale">
            <form onSubmit={saveSettings} style={{ maxWidth: 640, display: "flex", flexDirection: "column", gap: 16 }}>
              {[
                { key: "store_name", label: "Nom de la boutique" },
                { key: "contact_phone", label: "Téléphone de contact" },
                { key: "contact_email", label: "E-mail de contact" },
                { key: "whatsapp_admin_display", label: "Numéro WhatsApp affiché" },
                { key: "announcement_banner", label: "Bandeau d'annonce" },
                { key: "delivery_policy", label: "Politique de livraison" },
              ].map((f) => (
                <div key={f.key} className="adm-field">
                  <label className="adm-label" htmlFor={`set-${f.key}`}>{f.label}</label>
                  <input
                    id={`set-${f.key}`}
                    value={String(settings[f.key] ?? "")}
                    onChange={(e) => setSettings({ ...settings, [f.key]: e.target.value })}
                    className="adm-input"
                  />
                </div>
              ))}
              <div>
                <button type="submit" className="adm-btn adm-btn-primary">
                  <Save size={15} /> Enregistrer les paramètres
                </button>
              </div>
            </form>
          </AdminCard>
        </>
      )}

      {/* ==================== 12. AUDIT LOGS ==================== */}
      {tab === "audit" && (
        <>
          <div className="adm-page-header">
            <div>
              <h1>Journal d'audit</h1>
              <p>Historique immuable (append-only) de toutes les actions administratives.</p>
            </div>
          </div>

          <AdminCard padded={false}>
            {loading ? (
              <AdminTableSkeleton rows={6} cols={5} />
            ) : auditLogs.length === 0 ? (
              <AdminEmptyState icon={<ScrollText size={22} />} title="Aucun événement enregistré" />
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Administrateur</th>
                      <th>Action</th>
                      <th>Entité</th>
                      <th>IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map((l) => (
                      <tr key={String(l.id)}>
                        <td style={{ whiteSpace: "nowrap", fontSize: 12.5, color: "var(--adm-ink-secondary)" }}>
                          {new Date(String(l.created_at)).toLocaleString("fr-FR")}
                        </td>
                        <td style={{ fontWeight: 500 }}>{String(l.actor_email || l.actor_user_id || "—")}</td>
                        <td><AdminBadge tone="teal">{String(l.action)}</AdminBadge></td>
                        <td style={{ fontSize: 12.5 }}>
                          {String(l.entity_type)} {l.entity_id ? `· ${String(l.entity_id).slice(0, 8)}` : ""}
                        </td>
                        <td style={{ fontSize: 12.5, color: "var(--adm-ink-muted)" }}>{String(l.ip_address || "—")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCard>
        </>
      )}

      {/* ==================== ADD / EDIT BOOK MODAL ==================== */}
      {bookModal && (
        <AdminModal
          title={bookModal.id ? "Modifier le livre" : "Ajouter un livre"}
          onClose={() => setBookModal(null)}
          footer={
            <>
              <button type="button" className="adm-btn adm-btn-secondary" onClick={() => setBookModal(null)}>
                Annuler
              </button>
              <button type="submit" form="book-editor-form" className="adm-btn adm-btn-primary">
                <Save size={14} /> Enregistrer
              </button>
            </>
          }
        >
          <form id="book-editor-form" onSubmit={saveBook} className="adm-form-grid">
            <div className="adm-field adm-col-span-2">
              <label className="adm-label" htmlFor="bk-title">Titre *</label>
              <input
                id="bk-title"
                required
                value={bookModal.title || ""}
                onChange={(e) => setBookModal({ ...bookModal, title: e.target.value })}
                className="adm-input"
              />
            </div>

            <div className="adm-field">
              <label className="adm-label" htmlFor="bk-author">Auteur</label>
              <input
                id="bk-author"
                value={bookModal.author || ""}
                onChange={(e) => setBookModal({ ...bookModal, author: e.target.value })}
                className="adm-input"
              />
            </div>

            <div className="adm-field">
              <label className="adm-label" htmlFor="bk-pub">Éditeur</label>
              <input
                id="bk-pub"
                value={bookModal.publisher || ""}
                onChange={(e) => setBookModal({ ...bookModal, publisher: e.target.value })}
                className="adm-input"
              />
            </div>

            <div className="adm-field">
              <label className="adm-label" htmlFor="bk-isbn">ISBN</label>
              <input
                id="bk-isbn"
                value={bookModal.isbn || ""}
                onChange={(e) => setBookModal({ ...bookModal, isbn: e.target.value })}
                className="adm-input"
              />
            </div>

            <div className="adm-field">
              <label className="adm-label" htmlFor="bk-cat">Catégorie</label>
              <select
                id="bk-cat"
                value={bookModal.category_id || ""}
                onChange={(e) => setBookModal({ ...bookModal, category_id: e.target.value || null })}
                className="adm-select"
              >
                <option value="">Aucune catégorie</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="adm-field">
              <label className="adm-label" htmlFor="bk-price">Prix (DA)</label>
              <input
                id="bk-price"
                type="number"
                min={0}
                value={bookModal.price ?? ""}
                onChange={(e) => setBookModal({ ...bookModal, price: e.target.value === "" ? null : Number(e.target.value) })}
                className="adm-input"
              />
            </div>

            <div className="adm-field">
              <label className="adm-label" htmlFor="bk-stock">Stock</label>
              <input
                id="bk-stock"
                type="number"
                min={0}
                value={bookModal.stock_quantity ?? ""}
                onChange={(e) => setBookModal({ ...bookModal, stock_quantity: e.target.value === "" ? null : Number(e.target.value) })}
                className="adm-input"
              />
            </div>

            <div className="adm-field adm-col-span-2">
              <label className="adm-label" htmlFor="bk-desc">Description</label>
              <textarea
                id="bk-desc"
                rows={3}
                value={bookModal.description || ""}
                onChange={(e) => setBookModal({ ...bookModal, description: e.target.value })}
                className="adm-textarea"
              />
            </div>

            <div className="adm-col-span-2" style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
              <label className="adm-check-label">
                <input
                  type="checkbox"
                  className="adm-checkbox"
                  checked={bookModal.is_published ?? true}
                  onChange={(e) => setBookModal({ ...bookModal, is_published: e.target.checked })}
                />
                Publié sur la boutique
              </label>
              <label className="adm-check-label">
                <input
                  type="checkbox"
                  className="adm-checkbox"
                  checked={bookModal.is_new ?? false}
                  onChange={(e) => setBookModal({ ...bookModal, is_new: e.target.checked })}
                />
                Badge Nouveauté
              </label>
              <label className="adm-check-label">
                <input
                  type="checkbox"
                  className="adm-checkbox"
                  checked={bookModal.is_featured ?? false}
                  onChange={(e) => setBookModal({ ...bookModal, is_featured: e.target.checked })}
                />
                Mettre en vedette
              </label>
            </div>

            <div className="adm-col-span-2 adm-upload-box">
              <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                <div className="adm-thumb">
                  {bookModal.cover_image_url ? (
                    <Image src={bookModal.cover_image_url} alt="" width={38} height={50} unoptimized />
                  ) : (
                    <BookOpen size={15} />
                  )}
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>Couverture du livre</div>
                  <div className="adm-hint">
                    {uploadError ? (
                      <span style={{ color: "var(--adm-danger)" }}>{uploadError}</span>
                    ) : bookModal.cover_image_url ? (
                      "Image prête ✓ (cliquez sur Enregistrer)"
                    ) : (
                      "JPG, PNG ou WebP · max 10 Mo"
                    )}
                  </div>
                </div>
              </div>
              <label className="adm-btn adm-btn-secondary adm-btn-sm">
                <Upload size={14} /> {uploadingCover ? "Envoi…" : "Téléverser"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  style={{ display: "none" }}
                  disabled={uploadingCover}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.currentTarget.value = "";
                    if (f) void uploadCover(f);
                  }}
                />
              </label>
            </div>
          </form>
        </AdminModal>
      )}
    </AdminShell>
  );
}
