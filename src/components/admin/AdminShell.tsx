"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  BookOpen,
  FolderTree,
  Feather,
  Building2,
  Boxes,
  ShoppingCart,
  Users,
  Tag,
  Truck,
  CreditCard,
  ShieldCheck,
  Settings,
  ScrollText,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
  ExternalLink,
  Languages,
  ChevronDown,
  Sun,
  Moon,
} from "lucide-react";
import type { AdminSession } from "@/server/auth/session";
import type { AdminPermission } from "@/server/permissions/rbac";

export type AdminTabKey =
  | "overview"
  | "books"
  | "categories"
  | "authors"
  | "publishers"
  | "inventory"
  | "orders"
  | "customers"
  | "promotions"
  | "shipping"
  | "payments"
  | "admins"
  | "settings"
  | "audit";

export type NavItemDef = {
  key: AdminTabKey;
  label: string;
  section: string;
  icon: React.ComponentType<{ size?: number }>;
  perm?: AdminPermission;
};

export const ADMIN_NAV_GROUPS: { section: string; items: NavItemDef[] }[] = [
  {
    section: "Vue d'ensemble",
    items: [
      { key: "overview", label: "Tableau de bord", section: "Vue d'ensemble", icon: LayoutDashboard, perm: "analytics:read" },
    ],
  },
  {
    section: "Catalogue",
    items: [
      { key: "books", label: "Livres", section: "Catalogue", icon: BookOpen, perm: "products:read" },
      { key: "categories", label: "Catégories", section: "Catalogue", icon: FolderTree, perm: "products:read" },
      { key: "authors", label: "Auteurs", section: "Catalogue", icon: Feather, perm: "products:read" },
      { key: "publishers", label: "Éditeurs", section: "Catalogue", icon: Building2, perm: "products:read" },
      { key: "inventory", label: "Inventaire", section: "Catalogue", icon: Boxes, perm: "inventory:read" },
    ],
  },
  {
    section: "Ventes",
    items: [
      { key: "orders", label: "Commandes", section: "Ventes", icon: ShoppingCart, perm: "orders:read" },
      { key: "customers", label: "Clients", section: "Ventes", icon: Users, perm: "customers:read" },
      { key: "promotions", label: "Promotions & Prix", section: "Ventes", icon: Tag, perm: "pricing:read" },
    ],
  },
  {
    section: "Opérations",
    items: [
      { key: "shipping", label: "Livraison", section: "Opérations", icon: Truck, perm: "orders:read" },
      { key: "payments", label: "Paiements", section: "Opérations", icon: CreditCard, perm: "payments:read" },
    ],
  },
  {
    section: "Administration",
    items: [
      { key: "admins", label: "Administrateurs", section: "Administration", icon: ShieldCheck, perm: "admins:manage" },
      { key: "settings", label: "Paramètres", section: "Administration", icon: Settings, perm: "settings:manage" },
      { key: "audit", label: "Journal d'audit", section: "Administration", icon: ScrollText, perm: "audit:read" },
    ],
  },
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "AD";
}

export default function AdminShell({
  session,
  activeTab,
  onSelectTab,
  dir,
  onToggleDir,
  onLogout,
  children,
}: {
  session: AdminSession;
  activeTab: AdminTabKey;
  onSelectTab: (tab: AdminTabKey) => void;
  dir: "ltr" | "rtl";
  onToggleDir: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem("simseem-admin-theme");
        if (saved === "dark" || saved === "light") {
          setTheme(saved);
          document.querySelector(".adm-root")?.setAttribute("data-adm-theme", saved);
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.querySelector(".adm-root")?.setAttribute("data-adm-theme", next);
    try {
      localStorage.setItem("simseem-admin-theme", next);
    } catch {
      // ignore storage errors
    }
  }

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const visibleGroups = ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.perm || session.permissions.includes(item.perm)),
  })).filter((group) => group.items.length > 0);

  const currentNav = visibleGroups.flatMap((g) => g.items).find((i) => i.key === activeTab);

  return (
    <div dir={dir} data-adm-theme={theme} className="adm-shell">
      {mobileOpen && (
        <button
          type="button"
          className="adm-mobile-backdrop"
          aria-label="Fermer la navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`adm-sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}
        aria-label="Navigation principale"
      >
        <div className="adm-sidebar-brand">
          <Link href="/" className="adm-brand-link" title="Simseem — Librairie Cheikh">
            <span className="adm-brand-mark">S</span>
            {!collapsed && (
              <span className="adm-brand-text">
                <strong>Simseem</strong>
                <span>Librairie Cheikh</span>
              </span>
            )}
          </Link>

          <button
            type="button"
            className="adm-collapse-btn"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Déplier le menu" : "Réduire le menu"}
            title={collapsed ? "Déplier" : "Réduire"}
          >
            {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>

          {mobileOpen && (
            <button
              type="button"
              className="adm-mobile-menu-btn"
              onClick={() => setMobileOpen(false)}
              aria-label="Fermer le menu"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="adm-sidebar-nav">
          {visibleGroups.map((group) => (
            <div key={group.section} className="adm-nav-group">
              {!collapsed && <div className="adm-nav-group-label">{group.section}</div>}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={collapsed ? item.label : undefined}
                    className={`adm-nav-item ${active ? "is-active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      onSelectTab(item.key);
                      setMobileOpen(false);
                    }}
                  >
                    <Icon size={17} />
                    {!collapsed && <span>{item.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="adm-sidebar-footer">
          <div className="adm-user-mini">
            <span className="adm-avatar">{initials(session.displayName)}</span>
            {!collapsed && (
              <span className="adm-user-meta">
                <strong>{session.displayName}</strong>
                <span>{session.role}</span>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="adm-btn adm-btn-secondary adm-btn-sm"
            style={{ width: "100%" }}
            title="Déconnexion"
          >
            <LogOut size={14} />
            {!collapsed && <span>Déconnexion</span>}
          </button>
        </div>
      </aside>

      <div className="adm-main-wrap">
        <header className="adm-topbar">
          <div className="adm-topbar-left">
            <button
              type="button"
              className="adm-mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Ouvrir le menu"
            >
              <Menu size={18} />
            </button>
            <div className="adm-breadcrumbs" aria-label="Fil d'Ariane">
              <span>Admin</span>
              {currentNav && (
                <>
                  <ChevronRight size={14} />
                  <span>{currentNav.section}</span>
                  <ChevronRight size={14} />
                  <strong>{currentNav.label}</strong>
                </>
              )}
            </div>
          </div>

          <div className="adm-topbar-right">
            <button
              type="button"
              onClick={toggleTheme}
              className="adm-btn adm-btn-secondary adm-btn-sm"
              aria-label={theme === "light" ? "Activer le mode sombre" : "Activer le mode clair"}
              title={theme === "light" ? "Mode sombre" : "Mode clair"}
            >
              {theme === "light" ? <Moon size={14} /> : <Sun size={14} />}
              <span>{theme === "light" ? "Sombre" : "Clair"}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDir}
              className="adm-btn adm-btn-secondary adm-btn-sm"
              title="Basculer Français (LTR) / Arabe (RTL)"
            >
              <Languages size={14} />
              <span>{dir === "ltr" ? "FR · LTR" : "AR · RTL"}</span>
            </button>

            <Link href="/" className="adm-btn adm-btn-ghost adm-btn-sm">
              <ExternalLink size={14} />
              <span>Boutique</span>
            </Link>

            <div className="adm-user-menu-wrap" ref={menuRef}>
              <button
                type="button"
                className="adm-user-trigger"
                onClick={() => setUserMenuOpen((v) => !v)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
              >
                <span className="adm-avatar" style={{ width: 26, height: 26, fontSize: 11 }}>
                  {initials(session.displayName)}
                </span>
                <ChevronDown size={14} />
              </button>

              {userMenuOpen && (
                <div className="adm-dropdown" role="menu">
                  <div className="adm-dropdown-header">
                    <strong>{session.displayName}</strong>
                    <span>{session.email}</span>
                  </div>
                  <Link href="/" className="adm-dropdown-item" role="menuitem">
                    <ExternalLink size={14} /> Voir la boutique
                  </Link>
                  <button
                    type="button"
                    className="adm-dropdown-item is-danger"
                    role="menuitem"
                    onClick={onLogout}
                  >
                    <LogOut size={14} /> Se déconnecter
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="adm-content">{children}</main>
      </div>
    </div>
  );
}
