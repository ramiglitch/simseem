"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

export type BadgeTone = "neutral" | "teal" | "success" | "warning" | "danger";

export function AdminBadge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
}) {
  return <span className={`adm-badge adm-badge-${tone}`}>{children}</span>;
}

export function statusTone(status: string): BadgeTone {
  switch (status) {
    case "delivered":
    case "sent":
    case "paid":
    case "published":
    case "active":
      return "success";
    case "confirmed":
    case "processing":
    case "shipped":
      return "teal";
    case "pending":
    case "draft":
      return "warning";
    case "cancelled":
    case "failed":
    case "archived":
    case "out_of_stock":
      return "danger";
    default:
      return "neutral";
  }
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    pending: "En attente",
    confirmed: "Confirmée",
    processing: "En préparation",
    shipped: "Expédiée",
    delivered: "Livrée",
    cancelled: "Annulée",
    sent: "Envoyé",
    failed: "Échoué",
    cash_on_delivery: "Paiement à la livraison",
  };
  return map[status] ?? status;
}

export function AdminKpiCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
}) {
  return (
    <article className="adm-kpi-card">
      <div className="adm-kpi-top">
        <span className="adm-kpi-label">{label}</span>
        <span className="adm-kpi-icon" aria-hidden="true">
          {icon}
        </span>
      </div>
      <div className="adm-kpi-value">{value}</div>
      {sub && <div className="adm-kpi-sub">{sub}</div>}
    </article>
  );
}

export function AdminCard({
  title,
  description,
  actions,
  children,
  padded = true,
}: {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  padded?: boolean;
}) {
  return (
    <section className="adm-card">
      {(title || actions) && (
        <header className="adm-card-head">
          <div>
            {title && <h2 className="adm-card-title">{title}</h2>}
            {description && <p className="adm-card-desc">{description}</p>}
          </div>
          {actions && <div className="adm-toolbar-group">{actions}</div>}
        </header>
      )}
      {padded ? <div className="adm-card-body">{children}</div> : children}
    </section>
  );
}

export function AdminEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="adm-empty">
      <div className="adm-empty-icon" aria-hidden="true">
        {icon}
      </div>
      <strong>{title}</strong>
      {description && <p style={{ margin: 0, fontSize: 13 }}>{description}</p>}
      {action && <div style={{ marginTop: 10 }}>{action}</div>}
    </div>
  );
}

export function AdminTableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>
              {Array.from({ length: cols }, (_, c) => (
                <td key={c}>
                  <div className="adm-skeleton" style={{ width: c === 0 ? "70%" : "55%" }} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminModal({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="adm-modal-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="adm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="adm-modal-head">
          <h2>{title}</h2>
          <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={onClose} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>
        <div className="adm-modal-body">{children}</div>
        {footer && <div className="adm-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function AdminSparklineKpiCard({
  label,
  value,
  sub,
  badge,
  badgeTone = "teal",
  sparkData,
  strokeColor = "#1ea4c8",
}: {
  label: string;
  value: string | number;
  sub?: string;
  badge?: string;
  badgeTone?: BadgeTone;
  sparkData: number[];
  strokeColor?: string;
}) {
  const pts = sparkData.length >= 2 ? sparkData : [0, sparkData[0] ?? 1];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const w = 88;
  const h = 34;
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = h - 4 - ((v - min) / span) * (h - 8);
    return { x, y };
  });
  const lineD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaD = `${lineD} L${w},${h} L0,${h} Z`;
  const gradId = `sp-${label.replace(/[^a-zA-Z0-9]/g, "")}`;

  return (
    <article className="adm-kpi-spark-card">
      <div className="adm-kpi-top">
        <span className="adm-kpi-label">{label}</span>
        {badge && <AdminBadge tone={badgeTone}>{badge}</AdminBadge>}
      </div>
      <div className="adm-kpi-spark-bottom">
        <div>
          <div className="adm-kpi-value">{value}</div>
          {sub && (
            <div className="adm-kpi-sub" style={{ marginTop: 6 }}>
              {sub}
            </div>
          )}
        </div>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" style={{ flexShrink: 0 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaD} fill={`url(#${gradId})`} />
          <path d={lineD} fill="none" stroke={strokeColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </article>
  );
}

export function AdminRevenueAreaChart({
  data,
}: {
  data: { day: string; orders: number; revenue: number }[];
}) {
  if (!data.length) {
    return (
      <p style={{ margin: 0, fontSize: 13, color: "var(--adm-ink-muted)" }}>
        Aucune vente enregistrée sur la période sélectionnée.
      </p>
    );
  }

  const width = 680;
  const height = 220;
  const padLeft = 52;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 28;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const maxVal = Math.max(...data.map((d) => d.revenue), 1);
  const niceMax = Math.ceil(maxVal / 1000) * 1000 || maxVal;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  const points = data.map((d, idx) => {
    const x = data.length === 1 ? padLeft + innerW / 2 : padLeft + (idx / (data.length - 1)) * innerW;
    const y = padTop + innerH - (d.revenue / niceMax) * innerH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    points.length > 1
      ? `${linePath} L${points[points.length - 1].x.toFixed(1)},${(padTop + innerH).toFixed(1)} L${points[0].x.toFixed(1)},${(padTop + innerH).toFixed(1)} Z`
      : "";

  return (
    <div className="adm-area-chart-box">
      <svg viewBox={`0 0 ${width} ${height}`} className="adm-area-svg" role="img" aria-label="Courbe des revenus">
        <defs>
          <linearGradient id="admRevAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--adm-accent)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--adm-accent)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {ticks.map((t) => {
          const y = padTop + innerH - t * innerH;
          const val = Math.round(t * niceMax);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="var(--adm-border)"
                strokeDasharray="3 4"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--adm-ink-muted)"
              >
                {val >= 1000 ? `${Math.round(val / 1000)}k` : val}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#admRevAreaGrad)" />}
        <path
          d={linePath}
          fill="none"
          stroke="var(--adm-accent)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((p) => (
          <g key={p.day}>
            <circle cx={p.x} cy={p.y} r="3.6" fill="var(--adm-surface)" stroke="var(--adm-accent)" strokeWidth="2">
              <title>{`${p.day} : ${p.revenue.toLocaleString("fr-FR")} DA (${p.orders} cmd)`}</title>
            </circle>
            <text x={p.x} y={height - 6} textAnchor="middle" fontSize="11" fill="var(--adm-ink-muted)">
              {p.day.slice(5)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function AdminDonutBreakdown({
  total,
  centerLabel,
  segments,
}: {
  total: number;
  centerLabel: string;
  segments: { label: string; value: number; color: string }[];
}) {
  const radius = 68;
  const stroke = 18;
  const circumference = 2 * Math.PI * radius;
  const safeTotal = total > 0 ? total : 1;
  const arcs = segments.reduce<
    { label: string; value: number; color: string; dash: number; offset: number }[]
  >((acc, seg) => {
    const prevOffset = acc.reduce((s, item) => s + item.dash, 0);
    const dash = (seg.value / safeTotal) * circumference;
    acc.push({ ...seg, dash, offset: prevOffset });
    return acc;
  }, []);

  return (
    <div className="adm-donut-layout">
      <div className="adm-donut-wrap">
        <svg width="176" height="176" viewBox="0 0 176 176" style={{ transform: "rotate(-90deg)" }}>
          <circle
            cx="88"
            cy="88"
            r={radius}
            fill="none"
            stroke="var(--adm-surface-subtle)"
            strokeWidth={stroke}
          />
          {total > 0 &&
            arcs.map((seg) => (
              <circle
                key={seg.label}
                cx="88"
                cy="88"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={stroke}
                strokeDasharray={`${seg.dash} ${circumference}`}
                strokeDashoffset={-seg.offset}
              />
            ))}
        </svg>
        <div className="adm-donut-center">
          <strong>{total.toLocaleString("fr-FR")}</strong>
          <span>{centerLabel}</span>
        </div>
      </div>

      <div className="adm-donut-legend">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div key={seg.label} className="adm-donut-legend-row">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="adm-donut-dot" style={{ background: seg.color }} />
                <span style={{ color: "var(--adm-ink-secondary)" }}>{seg.label}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <strong>{seg.value}</strong>
                <span style={{ fontSize: 12, color: "var(--adm-ink-muted)", minWidth: 32, textAlign: "end" }}>
                  {pct}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
