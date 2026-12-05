"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Certificate,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Globe,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Network,
  RefreshCw,
  Search,
  Server,
  Share2,
  Shield,
  ShieldAlert,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  buildAttackSurface,
  validateAttackSurfaceDomain,
  type AttackSurfaceAsset,
  type AttackSurfaceAssetType,
  type AttackSurfaceFinding,
  type AttackSurfaceRelationship,
  type AttackSurfaceRisk,
  type AttackSurfaceSnapshot,
  type AttackSurfaceSourceStatus,
  type AttackSurfaceStatus,
} from "@/lib/cyber-intel";
import {
  ATTACK_SURFACE_ASSET_TYPES,
  ATTACK_SURFACE_PAGE_SIZES,
  ATTACK_SURFACE_RISKS,
  ATTACK_SURFACE_RISK_COLORS,
  ATTACK_SURFACE_RISK_LABELS,
  ATTACK_SURFACE_TAB_LABELS,
  ATTACK_SURFACE_TABS,
  ATTACK_SURFACE_TYPE_LABELS,
  DEFAULT_ATTACK_SURFACE_FILTERS,
  attackSurfaceFiltersToParams,
  filterAttackSurfaceAssets,
  paginateAttackSurfaceAssets,
  parseAttackSurfaceFilters,
  sortAttackSurfaceAssets,
  type AttackSurfaceFilters,
} from "@/lib/cyber-intel/utils/attack-surface-filters";
import { cn } from "@/lib/utils";

const GRAPH_NODE_LIMIT = 60;

const ASSET_TYPE_COLORS: Record<AttackSurfaceAssetType, string> = {
  "root-domain": "#00ff91",
  subdomain: "#58d7f7",
  "associated-domain": "#bb86fc",
  "ip-address": "#ffca8a",
  certificate: "#ff9a92",
  technology: "#8fd3a5",
};

function formatDate(value: string | null | undefined, includeTime = false): string {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

function truncate(value: string, length = 56): string {
  if (value.length <= length) return value;
  return `${value.slice(0, length)}…`;
}

function statusLabel(status: AttackSurfaceStatus): string {
  const labels: Record<AttackSurfaceStatus, string> = {
    resolved: "Resolved (DNS)",
    observed: "Observed",
    historical: "Historical",
    "valid-window": "Certificate window valid",
    "expiring-soon": "Expiring soon",
    expired: "Expired certificate record",
    review: "Review candidate",
  };
  return labels[status];
}

function assetIcon(type: AttackSurfaceAssetType): ReactNode {
  switch (type) {
    case "root-domain":
      return <Globe size={14} />;
    case "subdomain":
      return <Network size={14} />;
    case "associated-domain":
      return <Share2 size={14} />;
    case "ip-address":
      return <Server size={14} />;
    case "certificate":
      return <Lock size={14} />;
    case "technology":
      return <Activity size={14} />;
  }
}

function Tag({
  label,
  color,
  dot = false,
}: {
  label: string;
  color: string;
  dot?: boolean;
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[.06em]"
      style={{
        color,
        borderColor: `${color}55`,
        backgroundColor: `${color}14`,
      }}
    >
      {dot && <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} />}
      {label}
    </span>
  );
}

function RiskTag({ risk }: { risk: AttackSurfaceRisk }) {
  return (
    <Tag
      label={ATTACK_SURFACE_RISK_LABELS[risk]}
      color={ATTACK_SURFACE_RISK_COLORS[risk]}
      dot
    />
  );
}

function MetricCard({
  label,
  value,
  hint,
  color,
}: {
  label: string;
  value: string | number;
  hint?: string;
  color?: string;
}) {
  return (
    <div className="border border-white/[0.06] bg-black/10 p-4">
      <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">{label}</p>
      <p className="mt-2 text-2xl font-semibold" style={{ color: color ?? "#dfe7e3" }}>
        {value}
      </p>
      {hint && <p className="mt-1 font-mono text-[9px] text-[#77847e]">{hint}</p>}
    </div>
  );
}

function SourceStateTag({ state }: { state: AttackSurfaceSourceStatus["state"] }) {
  const colors: Record<AttackSurfaceSourceStatus["state"], string> = {
    "returned-data": "#00ff91",
    "no-data": "#ffca8a",
    unavailable: "#ff7b72",
    "not-applicable": "#77847e",
  };
  const labels: Record<AttackSurfaceSourceStatus["state"], string> = {
    "returned-data": "Data returned",
    "no-data": "No data",
    unavailable: "Unavailable",
    "not-applicable": "Not applicable",
  };
  return <Tag label={labels[state]} color={colors[state]} dot />;
}

function EmptyState({
  title,
  message,
  onReset,
}: {
  title: string;
  message: string;
  onReset?: () => void;
}) {
  return (
    <div className="border border-white/[0.06] bg-black/10 px-6 py-14 text-center">
      <ShieldAlert className="mx-auto mb-3 text-[#77847e]" size={22} />
      <h3 className="text-sm font-semibold text-[#dfe7e3]">{title}</h3>
      <p className="mx-auto mt-2 max-w-2xl text-xs leading-6 text-[#77847e]">{message}</p>
      {onReset && (
        <button
          type="button"
          onClick={onReset}
          className="mt-5 border border-[#58d7f7]/30 px-4 py-2 font-mono text-[10px] uppercase text-[#58d7f7] transition hover:border-[#58d7f7]"
        >
          Reset filters
        </button>
      )}
    </div>
  );
}

function Pagination({
  page,
  totalPages,
  pageSize,
  totalItems,
  onPage,
  onPageSize,
}: {
  page: number;
  totalPages: number;
  pageSize: number;
  totalItems: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  return (
    <div className="mt-5 flex flex-col gap-3 border-t border-white/[0.06] pt-4 font-mono text-[9px] uppercase text-[#77847e] sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className="inline-flex items-center gap-1 border border-white/[0.08] px-3 py-1.5 transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft size={13} /> Prev
        </button>
        <span className="px-2">
          Page {page} / {totalPages} · {totalItems} results
        </span>
        <button
          type="button"
          onClick={() => onPage(page + 1)}
          disabled={page >= totalPages}
          className="inline-flex items-center gap-1 border border-white/[0.08] px-3 py-1.5 transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next <ChevronRight size={13} />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <span>Rows</span>
        <select
          value={pageSize}
          onChange={(event) => onPageSize(Number(event.target.value))}
          aria-label="Rows per page"
          className="border border-white/[0.08] bg-[#0d161d] px-2 py-1.5 font-mono text-[9px] uppercase text-[#9ba8a1] outline-none focus:border-[#58d7f7]/40"
        >
          {ATTACK_SURFACE_PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function investigationLinks(asset: AttackSurfaceAsset): Array<{ label: string; href: string }> {
  const links: Array<{ label: string; href: string }> = [];
  if (asset.hostname) {
    links.push({
      label: "Domain Intelligence",
      href: `/domain-intelligence?domain=${encodeURIComponent(asset.hostname)}`,
    });
  }
  if (asset.ipAddress) {
    links.push({
      label: "IP Reputation",
      href: `/ip-reputation?ip=${encodeURIComponent(asset.ipAddress)}`,
    });
  }
  if (asset.type === "certificate") {
    const isFingerprint = /^[a-f0-9]{40,64}$/i.test(asset.value);
    links.push({
      label: "Certificate Inspector",
      href: `/certificate-inspector?${isFingerprint ? "fingerprint" : "hostname"}=${encodeURIComponent(asset.value)}`,
    });
  } else if (asset.hostname) {
    links.push({
      label: "Certificate Inspector",
      href: `/certificate-inspector?hostname=${encodeURIComponent(asset.hostname)}`,
    });
  }
  for (const cve of asset.cves.slice(0, 6)) {
    links.push({
      label: `CVE Explorer · ${cve}`,
      href: `/vulnerabilities?q=${encodeURIComponent(cve)}`,
    });
  }
  const ioc = asset.ipAddress ?? asset.hostname ?? asset.value;
  links.push({
    label: "IOC Enrichment",
    href: `/ioc-enrichment?ioc=${encodeURIComponent(ioc)}`,
  });
  links.push({ label: "Threat Intelligence", href: "/threat-intelligence" });
  return links;
}

function AssetDrawer({
  asset,
  relationships,
  onClose,
}: {
  asset: AttackSurfaceAsset;
  relationships: AttackSurfaceRelationship[];
  onClose: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const related = relationships.filter(
    (relationship) => relationship.from === asset.id || relationship.to === asset.id,
  );
  const links = investigationLinks(asset);

  const rows: Array<[string, ReactNode]> = [
    ["Asset", <span key="asset" className="break-all font-mono text-[#dfe7e3]">{asset.value}</span>],
    ["Type", ATTACK_SURFACE_TYPE_LABELS[asset.type]],
    ["Risk", <RiskTag key="risk" risk={asset.risk} />],
    ["Status", statusLabel(asset.status)],
    ["Sources", asset.sources.join(", ")],
    ["First seen", formatDate(asset.firstSeen)],
    ["Last seen", formatDate(asset.lastSeen)],
    ["CVE references", asset.cves.length > 0 ? asset.cves.join(", ") : "None observed in evidence"],
    ["Tags", asset.tags.length > 0 ? asset.tags.join(", ") : "None"],
  ];

  return (
    <div className="fixed inset-0 z-[70] flex justify-end" role="presentation">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="attack-surface-drawer-title"
        className="relative flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-white/[0.08] bg-[#0a0f14] px-6 py-7 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[9px] uppercase tracking-[.18em] text-[#58d7f7]">
              // asset detail
            </p>
            <h2
              id="attack-surface-drawer-title"
              className="mt-2 break-all text-xl font-semibold text-white"
            >
              {asset.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-white/[0.08] p-2 text-[#77847e] transition hover:border-white/20 hover:text-white"
            aria-label="Close asset details"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-6 space-y-2 border-y border-white/[0.06] py-4 font-mono text-[10px]">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[120px_1fr] gap-3">
              <span className="text-[#77847e]">{label}</span>
              <span className="text-[#bdc8c2]">{value}</span>
            </div>
          ))}
        </div>

        {asset.riskReasons.length > 0 && (
          <section className="mt-6">
            <h3 className="font-mono text-[9px] uppercase tracking-[.15em] text-[#ffca8a]">
              Risk explanation
            </h3>
            <ul className="mt-3 space-y-2">
              {asset.riskReasons.map((reason) => (
                <li key={reason} className="border border-[#ffca8a]/20 bg-[#ffca8a]/[0.04] p-3 text-xs leading-6 text-[#dfe7e3]">
                  {reason}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-6">
          <h3 className="font-mono text-[9px] uppercase tracking-[.15em] text-[#58d7f7]">
            Evidence
          </h3>
          <div className="mt-3 space-y-2">
            {asset.evidence.length > 0 ? (
              asset.evidence.map((item, index) => (
                <div key={`${item.source}-${index}`} className="border border-white/[0.06] bg-black/10 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[9px] uppercase text-[#9ba8a1]">{item.source}</span>
                    {item.observedAt && (
                      <span className="font-mono text-[8px] text-[#77847e]">{formatDate(item.observedAt)}</span>
                    )}
                  </div>
                  <p className="mt-2 break-words font-mono text-[10px] leading-5 text-[#dfe7e3]">{item.detail}</p>
                </div>
              ))
            ) : (
              <p className="font-mono text-[10px] text-[#77847e]">No evidence detail recorded.</p>
            )}
          </div>
        </section>

        {related.length > 0 && (
          <section className="mt-6">
            <h3 className="font-mono text-[9px] uppercase tracking-[.15em] text-[#58d7f7]">
              Relationships
            </h3>
            <ul className="mt-3 space-y-2">
              {related.slice(0, 12).map((relationship) => (
                <li key={relationship.id} className="border border-white/[0.06] bg-black/10 p-3 font-mono text-[10px] text-[#bdc8c2]">
                  <span className="text-[#77847e]">{relationship.label}:</span>{" "}
                  {truncate(relationship.evidence, 140)}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-6 pb-4">
          <h3 className="font-mono text-[9px] uppercase tracking-[.15em] text-[#58d7f7]">
            Continue investigation
          </h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {links.map((link) => (
              <Link
                key={`${link.label}-${link.href}`}
                href={link.href}
                className="inline-flex items-center justify-between gap-2 border border-white/[0.08] px-3 py-2 font-mono text-[10px] text-[#9ba8a1] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
              >
                <span className="truncate">{link.label}</span>
                <ExternalLink size={12} className="shrink-0" />
              </Link>
            ))}
          </div>
        </section>
      </aside>
    </div>
  );
}

function RelationshipGraph({
  snapshot,
  selectedAssetId,
  onSelect,
}: {
  snapshot: AttackSurfaceSnapshot;
  selectedAssetId: string | null;
  onSelect: (assetId: string) => void;
}) {
  const [zoom, setZoom] = useState(1);

  const { nodes, edges } = useMemo(() => {
    const prioritized = [...snapshot.assets].sort((a, b) => {
      const rank: Record<AttackSurfaceRisk, number> = { high: 0, medium: 1, low: 2, unknown: 3 };
      return rank[a.risk] - rank[b.risk] || a.name.localeCompare(b.name);
    });
    const selected = prioritized.slice(0, GRAPH_NODE_LIMIT);
    if (selectedAssetId && !selected.some((asset) => asset.id === selectedAssetId)) {
      const extra = snapshot.assets.find((asset) => asset.id === selectedAssetId);
      if (extra) selected.push(extra);
    }

    const typeOrder: AttackSurfaceAssetType[] = [
      "root-domain",
      "subdomain",
      "associated-domain",
      "ip-address",
      "certificate",
      "technology",
    ];
    const positions = new Map<string, { x: number; y: number }>();
    typeOrder.forEach((type, columnIndex) => {
      const group = selected.filter((asset) => asset.type === type);
      group.forEach((asset, index) => {
        const spacing = Math.min(56, 430 / Math.max(group.length, 1));
        positions.set(asset.id, {
          x: 90 + columnIndex * 165,
          y: 80 + index * spacing + (group.length === 1 ? 200 : 0),
        });
      });
    });

    const cveNodes = snapshot.cveReferences.slice(0, 10);
    cveNodes.forEach((cve, index) => {
      positions.set(`cve:${cve.id}`, {
        x: 1080,
        y: 100 + index * 42,
      });
    });

    const graphNodes = [
      ...selected.map((asset) => ({
        id: asset.id,
        label: asset.name,
        type: asset.type,
        color: ASSET_TYPE_COLORS[asset.type],
        risk: asset.risk,
      })),
      ...cveNodes.map((cve) => ({
        id: `cve:${cve.id}`,
        label: cve.id,
        type: "cve" as const,
        color: cve.inKev ? "#ff7b72" : "#bb86fc",
        risk: cve.inKev ? ("high" as const) : ("medium" as const),
      })),
    ];

    const graphEdges = snapshot.relationships
      .filter((relationship) => positions.has(relationship.from) && positions.has(relationship.to))
      .slice(0, 240);

    return { nodes: graphNodes, edges: graphEdges, positions };
  }, [selectedAssetId, snapshot]);

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    // Recompute positions with the same deterministic algorithm so edges can
    // reference them without duplicating layout logic in the renderer.
    const prioritized = [...snapshot.assets].sort((a, b) => {
      const rank: Record<AttackSurfaceRisk, number> = { high: 0, medium: 1, low: 2, unknown: 3 };
      return rank[a.risk] - rank[b.risk] || a.name.localeCompare(b.name);
    });
    const selected = prioritized.slice(0, GRAPH_NODE_LIMIT);
    if (selectedAssetId && !selected.some((asset) => asset.id === selectedAssetId)) {
      const extra = snapshot.assets.find((asset) => asset.id === selectedAssetId);
      if (extra) selected.push(extra);
    }
    const typeOrder: AttackSurfaceAssetType[] = [
      "root-domain",
      "subdomain",
      "associated-domain",
      "ip-address",
      "certificate",
      "technology",
    ];
    typeOrder.forEach((type, columnIndex) => {
      const group = selected.filter((asset) => asset.type === type);
      group.forEach((asset, index) => {
        const spacing = Math.min(56, 430 / Math.max(group.length, 1));
        map.set(asset.id, {
          x: 90 + columnIndex * 165,
          y: 80 + index * spacing + (group.length === 1 ? 200 : 0),
        });
      });
    });
    snapshot.cveReferences.slice(0, 10).forEach((cve, index) => {
      map.set(`cve:${cve.id}`, { x: 1080, y: 100 + index * 42 });
    });
    return map;
  }, [selectedAssetId, snapshot]);

  const edgeColors: Record<AttackSurfaceRelationship["kind"], string> = {
    "resolves-to": "#58d7f7",
    "certificate-coverage": "#ff9a92",
    "dns-alias": "#bb86fc",
    "mail-exchange": "#ffca8a",
    nameserver: "#8fd3a5",
    "hosting-provider": "#00ff91",
    "cve-reference": "#ff7b72",
  };

  if (snapshot.assets.length === 0) {
    return (
      <EmptyState
        title="No assets to graph"
        message="Run an investigation and wait for at least one passive asset observation to build the relationship map."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Asset relationship graph</h2>
          <p className="mt-1 font-mono text-[10px] text-[#77847e]">
            {nodes.length} nodes · {edges.length} edges · passive evidence only
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((value) => Math.max(0.6, Number((value - 0.2).toFixed(2))))}
            className="grid size-8 place-items-center border border-white/[0.08] text-[#9ba8a1] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
            aria-label="Zoom out graph"
          >
            <ZoomOut size={14} />
          </button>
          <span className="w-12 text-center font-mono text-[10px] text-[#77847e]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((value) => Math.min(1.6, Number((value + 0.2).toFixed(2))))}
            className="grid size-8 place-items-center border border-white/[0.08] text-[#9ba8a1] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
            aria-label="Zoom in graph"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="border border-white/[0.08] px-3 py-1.5 font-mono text-[9px] uppercase text-[#77847e] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
          >
            Reset
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-white/[0.06] bg-black/10">
        <svg
          viewBox="0 0 1180 540"
          className="h-[540px] min-w-[900px] w-full"
          role="img"
          aria-label="Attack surface asset relationship graph"
        >
          <g transform={`translate(${590 * (1 - zoom)} ${270 * (1 - zoom)}) scale(${zoom})`}>
            {edges.map((relationship) => {
              const from = positions.get(relationship.from);
              const to = positions.get(relationship.to);
              if (!from || !to) return null;
              return (
                <line
                  key={relationship.id}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={edgeColors[relationship.kind]}
                  strokeOpacity={0.28}
                  strokeWidth={1.2}
                />
              );
            })}
            {nodes.map((node) => {
              const position = positions.get(node.id);
              if (!position) return null;
              const isSelected = selectedAssetId === node.id;
              const isCve = node.id.startsWith("cve:");
              return (
                <g
                  key={node.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${node.label}, ${isCve ? "CVE" : ATTACK_SURFACE_TYPE_LABELS[node.type as AttackSurfaceAssetType]}`}
                  onClick={() => {
                    if (!isCve) onSelect(node.id);
                  }}
                  onKeyDown={(event) => {
                    if (!isCve && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      onSelect(node.id);
                    }
                  }}
                  className={isCve ? "cursor-default" : "cursor-pointer"}
                >
                  <circle
                    cx={position.x}
                    cy={position.y}
                    r={isSelected ? 10 : 7}
                    fill={node.color}
                    fillOpacity={0.22}
                    stroke={node.color}
                    strokeWidth={isSelected ? 2.5 : 1.2}
                  />
                  <text
                    x={position.x + 12}
                    y={position.y + 4}
                    fill={isSelected ? "#ffffff" : "#bdc8c2"}
                    fontSize="10"
                    fontFamily="var(--font-mono), monospace"
                  >
                    {truncate(node.label, 28)}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <div className="flex flex-wrap gap-3">
        {[
          ...ATTACK_SURFACE_ASSET_TYPES.map((type) => ({ label: ATTACK_SURFACE_TYPE_LABELS[type], color: ASSET_TYPE_COLORS[type] })),
          { label: "CVE reference", color: "#bb86fc" },
        ].map((item) => (
          <span key={item.label} className="inline-flex items-center gap-2 font-mono text-[9px] text-[#77847e]">
            <span className="size-2 rounded-full" style={{ backgroundColor: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
      <p className="font-mono text-[9px] leading-5 text-[#77847e]">
        Graph nodes are limited to the highest-priority 60 assets for readability. CVE nodes represent explicit CVE references found in collected evidence; they do not indicate a confirmed vulnerable asset.
      </p>
    </div>
  );
}

export function AttackSurfaceDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const [filters, setFilters] = useState<AttackSurfaceFilters>(DEFAULT_ATTACK_SURFACE_FILTERS);
  const [domainInput, setDomainInput] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [snapshot, setSnapshot] = useState<AttackSurfaceSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const initialized = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const parsed = parseAttackSurfaceFilters(new URLSearchParams(window.location.search));
    setFilters(parsed);
    setDomainInput(parsed.domain);
    initialized.current = true;
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!initialized.current) return;
    const query = attackSurfaceFiltersToParams(filters).toString();
    void router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false });
  }, [filters, pathname, router]);

  const applyFilters = useCallback((updates: Partial<AttackSurfaceFilters>) => {
    setFilters((previous) => ({
      ...previous,
      ...updates,
      page: updates.page ?? 1,
    }));
  }, []);

  const runInvestigation = useCallback(
    async (requestedDomain?: string) => {
      const validation = validateAttackSurfaceDomain(requestedDomain ?? domainInput);
      if (validation.error || !validation.domain) {
        setError(validation.error ?? "Invalid domain");
        return;
      }
      if (!authorized) {
        setError("Confirm that you own or are authorized to assess this domain before investigating.");
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);
      setSelectedAssetId(null);

      try {
        const result = await buildAttackSurface(validation.domain, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setSnapshot(result);
        setDomainInput(result.domain);
        applyFilters({ domain: result.domain, page: 1 });
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to build attack surface snapshot.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [applyFilters, authorized, domainInput],
  );

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void runInvestigation();
    },
    [runInvestigation],
  );

  const handleRefresh = useCallback(() => {
    if (!snapshot) return;
    void runInvestigation(snapshot.domain);
  }, [runInvestigation, snapshot]);

  const handleExport = useCallback(() => {
    if (!snapshot) return;
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `attack-surface-${snapshot.domain}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [snapshot]);

  const resetFilters = useCallback(() => {
    setFilters((previous) => ({
      ...DEFAULT_ATTACK_SURFACE_FILTERS,
      domain: previous.domain,
    }));
  }, []);

  const filteredAssets = useMemo(() => {
    if (!snapshot) return [];
    return sortAttackSurfaceAssets(
      filterAttackSurfaceAssets(snapshot.assets, filters),
      filters,
    );
  }, [filters, snapshot]);

  const pagination = useMemo(
    () => paginateAttackSurfaceAssets(filteredAssets, filters.page, filters.pageSize),
    [filteredAssets, filters.page, filters.pageSize],
  );

  const sourceOptions = useMemo(() => {
    if (!snapshot) return [];
    return Array.from(new Set(snapshot.assets.flatMap((asset) => asset.sources))).sort();
  }, [snapshot]);

  const selectedAsset = useMemo(
    () => snapshot?.assets.find((asset) => asset.id === selectedAssetId) ?? null,
    [selectedAssetId, snapshot],
  );

  const orderedFindings = useMemo(() => {
    if (!snapshot) return [];
    const rank: Record<AttackSurfaceRisk, number> = { high: 0, medium: 1, low: 2, unknown: 3 };
    return [...snapshot.findings].sort(
      (a, b) => rank[a.risk] - rank[b.risk] || a.title.localeCompare(b.title),
    );
  }, [snapshot]);

  const riskCounts = useMemo(() => {
    const counts: Record<AttackSurfaceRisk, number> = { high: 0, medium: 0, low: 0, unknown: 0 };
    for (const asset of snapshot?.assets ?? []) counts[asset.risk] += 1;
    return counts;
  }, [snapshot]);

  return (
    <section className="min-h-screen px-5 pb-24 pt-28 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-[.18em] text-[#58d7f7]">
              // 13 — attack surface management
            </p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight text-white">
              Attack Surface Management
            </h1>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-[#9ba8a1]">
              Passive, evidence-only visibility into publicly observable domains, DNS,
              certificates, and resolved addresses. Every finding is attributed to a
              source; no active scanning or vulnerability claims are generated.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Tag label="Passive OSINT" color="#00ff91" dot />
            <Tag label="No active scanning" color="#58d7f7" />
            <Tag label="Evidence-based risk" color="#ffca8a" />
          </div>
        </div>

        <div className="premium-card glass-panel p-5 sm:p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <label htmlFor="attack-surface-domain" className="sr-only">
                  Authorized root domain
                </label>
                <Search
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#77847e]"
                  size={16}
                />
                <input
                  id="attack-surface-domain"
                  type="text"
                  value={domainInput}
                  onChange={(event) => {
                    setDomainInput(event.target.value);
                    setAuthorized(false);
                    setError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  placeholder="Enter an authorized domain (e.g., example.com)"
                  className="h-12 w-full border border-white/[0.08] bg-[#0d161d]/80 pl-11 pr-4 font-mono text-xs text-[#dfe7e3] outline-none placeholder:text-[#77847e] focus:border-[#58d7f7]/40"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <button
                type="submit"
                disabled={loading || !domainInput.trim()}
                className="inline-flex h-12 items-center justify-center gap-2 border border-[#00ff91]/30 bg-[#00ff91]/[0.08] px-6 font-mono text-[10px] uppercase tracking-[.1em] text-[#00ff91] transition hover:border-[#00ff91] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                {loading ? "Correlating…" : "Discover assets"}
              </button>
            </div>
            <label className="flex cursor-pointer items-start gap-3 font-mono text-[10px] leading-5 text-[#9ba8a1]">
              <input
                type="checkbox"
                checked={authorized}
                onChange={(event) => setAuthorized(event.target.checked)}
                className="mt-0.5 size-4 accent-[#00ff91]"
              />
              <span>
                I confirm that I own or am authorized to assess this domain. This tool performs
                passive OSINT only and does not scan or probe discovered assets.
              </span>
            </label>
            {error && (
              <div className="flex items-start gap-2 border border-[#ff7b72]/30 bg-[#ff7b72]/[0.06] p-3 font-mono text-[10px] leading-5 text-[#ff9a92]">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                {error}
              </div>
            )}
          </form>

          {snapshot && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-5">
              <div className="font-mono text-[10px] text-[#77847e]">
                Scope: <span className="text-[#dfe7e3]">{snapshot.domain}</span> · root{" "}
                <span className="text-[#dfe7e3]">{snapshot.rootDomain}</span> · observed{" "}
                {formatDate(snapshot.fetchedAt, true)}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={loading}
                  className="inline-flex items-center gap-2 border border-white/[0.08] px-3 py-2 font-mono text-[9px] uppercase text-[#9ba8a1] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7] disabled:opacity-40"
                >
                  <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Refresh
                </button>
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex items-center gap-2 border border-white/[0.08] px-3 py-2 font-mono text-[9px] uppercase text-[#9ba8a1] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
                >
                  <Download size={12} /> Export JSON
                </button>
              </div>
            </div>
          )}
        </div>

        {loading && !snapshot && (
          <div className="premium-card glass-panel mt-8 px-6 py-20 text-center">
            <Loader2 className="mx-auto mb-4 animate-spin text-[#58d7f7]" size={26} />
            <h2 className="text-lg font-semibold text-white">
              Building attack surface snapshot
            </h2>
            <p className="mx-auto mt-2 max-w-xl font-mono text-[10px] leading-6 text-[#77847e]">
              Querying DNS over HTTPS, RDAP, and Certificate Transparency, then correlating
              explicit CVE references with NVD, EPSS, and CISA KEV.
            </p>
          </div>
        )}

        {!loading && !snapshot && !error && (
          <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div className="premium-card glass-panel p-6">
              <p className="font-mono text-[9px] uppercase tracking-[.18em] text-[#58d7f7]">
                // investigation workflow
              </p>
              <ol className="mt-5 space-y-4">
                {[
                  "Enter a domain you own or are authorized to assess.",
                  "Confirm authorization and validate the domain format.",
                  "Collect DNS, RDAP, and public Certificate Transparency observations.",
                  "Normalize assets into domains, IPs, certificates, and DNS-derived hints.",
                  "Correlate only explicit CVE references with NVD, EPSS, and CISA KEV.",
                  "Review attributed evidence, then open existing investigation modules.",
                ].map((step, index) => (
                  <li key={step} className="flex gap-4">
                    <span className="grid size-7 shrink-0 place-items-center border border-[#58d7f7]/25 bg-[#58d7f7]/[0.06] font-mono text-[10px] text-[#58d7f7]">
                      {index + 1}
                    </span>
                    <p className="pt-1 text-sm leading-6 text-[#bdc8c2]">{step}</p>
                  </li>
                ))}
              </ol>
            </div>
            <div className="premium-card glass-panel p-6">
              <p className="font-mono text-[9px] uppercase tracking-[.18em] text-[#ffca8a]">
                // defensive scope
              </p>
              <div className="mt-5 space-y-4">
                {[
                  ["Passive sources", "DoH, RDAP, and public CT logs only."],
                  ["No active checks", "No port scans, HTTP probes, banners, or exploitation."],
                  ["No invented data", "Dates, CVEs, and risk reasons require source evidence."],
                  ["Partial coverage", "CT and DNS are not exhaustive asset inventories."],
                ].map(([title, detail]) => (
                  <div key={title} className="border-l-2 border-[#ffca8a]/40 pl-4">
                    <p className="font-mono text-[10px] uppercase text-[#dfe7e3]">{title}</p>
                    <p className="mt-1 text-xs leading-6 text-[#77847e]">{detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {snapshot && (
          <>
            <div className="mt-8 flex flex-wrap gap-1 border-b border-white/[0.06]" role="tablist" aria-label="Attack surface sections">
              {ATTACK_SURFACE_TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={filters.tab === tab}
                  onClick={() => applyFilters({ tab })}
                  className={cn(
                    "border-b-2 px-4 py-3 font-mono text-[10px] uppercase tracking-[.08em] transition",
                    filters.tab === tab
                      ? "border-[#00ff91] text-[#00ff91]"
                      : "border-transparent text-[#77847e] hover:text-[#58d7f7]",
                  )}
                >
                  {ATTACK_SURFACE_TAB_LABELS[tab]}
                </button>
              ))}
            </div>

            <div className="mt-6" role="tabpanel" aria-label={ATTACK_SURFACE_TAB_LABELS[filters.tab]}>
              {filters.tab === "overview" && (
                <div className="space-y-6">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                    <MetricCard label="Assets" value={snapshot.counts.assets} hint="normalized observations" />
                    <MetricCard label="Subdomains" value={snapshot.counts.subdomains} hint="CT / DNS derived" color="#58d7f7" />
                    <MetricCard label="IP addresses" value={snapshot.counts.ips} hint="from A / AAAA records" color="#ffca8a" />
                    <MetricCard label="Certificates" value={snapshot.counts.certificates} hint="public CT records" color="#ff9a92" />
                    <MetricCard label="CVE refs" value={snapshot.counts.cves} hint="explicit evidence only" color="#bb86fc" />
                    <MetricCard label="High risk" value={snapshot.counts.highRisk} hint="explained findings" color="#ff7b72" />
                    <MetricCard label="Findings" value={snapshot.counts.findings} hint="attributed observations" />
                  </div>

                  <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
                    <div className="border border-white/[0.06] bg-black/10 p-5">
                      <div className="flex items-center gap-2">
                        <Activity size={14} className="text-[#58d7f7]" />
                        <h2 className="text-sm font-semibold text-white">Risk distribution</h2>
                      </div>
                      <div className="mt-5 space-y-3">
                        {ATTACK_SURFACE_RISKS.map((risk) => {
                          const total = Math.max(snapshot.assets.length, 1);
                          const percentage = Math.round((riskCounts[risk] / total) * 100);
                          return (
                            <div key={risk}>
                              <div className="flex items-center justify-between font-mono text-[9px] uppercase text-[#77847e]">
                                <span style={{ color: ATTACK_SURFACE_RISK_COLORS[risk] }}>
                                  {ATTACK_SURFACE_RISK_LABELS[risk]}
                                </span>
                                <span>{riskCounts[risk]} · {percentage}%</span>
                              </div>
                              <div className="mt-1 h-1.5 w-full bg-white/[0.05]">
                                <div
                                  className="h-full"
                                  style={{
                                    width: `${percentage}%`,
                                    backgroundColor: ATTACK_SURFACE_RISK_COLORS[risk],
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <p className="mt-4 font-mono text-[9px] leading-5 text-[#77847e]">
                        Risk labels are derived from attributed findings only. “Unknown” means
                        the source did not provide enough evidence to classify exposure.
                      </p>
                    </div>

                    <div className="border border-white/[0.06] bg-black/10 p-5">
                      <div className="flex items-center gap-2">
                        <Info size={14} className="text-[#ffca8a]" />
                        <h2 className="text-sm font-semibold text-white">Scope & limitations</h2>
                      </div>
                      <ul className="mt-4 space-y-2">
                        {snapshot.limitations.map((item) => (
                          <li key={item} className="flex gap-2 font-mono text-[9px] leading-5 text-[#9ba8a1]">
                            <span className="mt-1 size-1 shrink-0 rounded-full bg-[#ffca8a]" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
                    <div className="border border-white/[0.06] bg-black/10">
                      <div className="border-b border-white/[0.06] px-5 py-4">
                        <h2 className="text-sm font-semibold text-white">Priority findings</h2>
                      </div>
                      {orderedFindings.length === 0 ? (
                        <div className="px-5 py-10 text-center font-mono text-[10px] text-[#77847e]">
                          No attributed findings were produced from the collected evidence.
                        </div>
                      ) : (
                        <div className="divide-y divide-white/[0.05]">
                          {orderedFindings.slice(0, 6).map((finding) => (
                            <FindingRow
                              key={finding.id}
                              finding={finding}
                              onOpen={() => finding.assetId && setSelectedAssetId(finding.assetId)}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="border border-white/[0.06] bg-black/10">
                      <div className="border-b border-white/[0.06] px-5 py-4">
                        <h2 className="text-sm font-semibold text-white">DNS-derived service hints</h2>
                        <p className="mt-1 font-mono text-[9px] text-[#77847e]">
                          Not port scans; no service availability verified.
                        </p>
                      </div>
                      {snapshot.serviceHints.length === 0 ? (
                        <div className="px-5 py-10 text-center font-mono text-[10px] text-[#77847e]">
                          No DNS service hints returned.
                        </div>
                      ) : (
                        <div className="divide-y divide-white/[0.05]">
                          {snapshot.serviceHints.slice(0, 8).map((hint) => (
                            <div key={hint.id} className="px-5 py-4">
                              <p className="font-mono text-[10px] uppercase text-[#dfe7e3]">{hint.service}</p>
                              <p className="mt-1 break-all font-mono text-[9px] text-[#9ba8a1]">{hint.detail}</p>
                              <p className="mt-1 font-mono text-[8px] text-[#77847e]">{hint.note}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {filters.tab === "inventory" && (
                <div className="space-y-5">
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
                    <FilterInput
                      label="Search"
                      value={filters.q}
                      placeholder="Asset, CVE, source…"
                      onChange={(value) => applyFilters({ q: value })}
                    />
                    <FilterSelect
                      label="Type"
                      value={filters.type}
                      options={[
                        { value: "all", label: "All types" },
                        ...ATTACK_SURFACE_ASSET_TYPES.map((type) => ({
                          value: type,
                          label: ATTACK_SURFACE_TYPE_LABELS[type],
                        })),
                      ]}
                      onChange={(value) => applyFilters({ type: value as AttackSurfaceFilters["type"] })}
                    />
                    <FilterSelect
                      label="Risk"
                      value={filters.risk}
                      options={[
                        { value: "all", label: "All risks" },
                        ...ATTACK_SURFACE_RISKS.map((risk) => ({
                          value: risk,
                          label: ATTACK_SURFACE_RISK_LABELS[risk],
                        })),
                      ]}
                      onChange={(value) => applyFilters({ risk: value as AttackSurfaceFilters["risk"] })}
                    />
                    <FilterSelect
                      label="Source"
                      value={filters.source}
                      options={[
                        { value: "all", label: "All sources" },
                        ...sourceOptions.map((source) => ({ value: source, label: source })),
                      ]}
                      onChange={(value) => applyFilters({ source: value })}
                    />
                    <FilterSelect
                      label="Sort"
                      value={filters.sort}
                      options={[
                        { value: "risk", label: "Risk" },
                        { value: "name", label: "Name" },
                        { value: "type", label: "Type" },
                        { value: "firstSeen", label: "First seen" },
                        { value: "lastSeen", label: "Last seen" },
                        { value: "source", label: "Source" },
                      ]}
                      onChange={(value) => applyFilters({ sort: value as AttackSurfaceFilters["sort"] })}
                    />
                    <FilterSelect
                      label="Order"
                      value={filters.order}
                      options={[
                        { value: "desc", label: "Descending" },
                        { value: "asc", label: "Ascending" },
                      ]}
                      onChange={(value) => applyFilters({ order: value as "asc" | "desc" })}
                    />
                  </div>

                  {pagination.items.length === 0 ? (
                    <EmptyState
                      title="No assets match these filters"
                      message="Adjust the asset type, risk, source, or search query to see more observations from this investigation."
                      onReset={resetFilters}
                    />
                  ) : (
                    <div className="overflow-x-auto border border-white/[0.06] bg-black/10">
                      <table className="w-full min-w-[1050px] border-collapse text-left">
                        <caption className="sr-only">Normalized attack surface asset inventory</caption>
                        <thead>
                          <tr className="border-b border-white/[0.06] font-mono text-[9px] uppercase tracking-[.1em] text-[#77847e]">
                            <th scope="col" className="px-4 py-3 font-normal">Asset</th>
                            <th scope="col" className="px-4 py-3 font-normal">Type</th>
                            <th scope="col" className="px-4 py-3 font-normal">Value / IP</th>
                            <th scope="col" className="px-4 py-3 font-normal">Discovery source</th>
                            <th scope="col" className="px-4 py-3 font-normal">First seen</th>
                            <th scope="col" className="px-4 py-3 font-normal">Last seen</th>
                            <th scope="col" className="px-4 py-3 font-normal">Risk</th>
                            <th scope="col" className="px-4 py-3 font-normal">Status</th>
                            <th scope="col" className="px-4 py-3 font-normal">CVEs</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05]">
                          {pagination.items.map((asset) => (
                            <tr key={asset.id} className="font-mono text-[10px] transition hover:bg-white/[0.02]">
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => setSelectedAssetId(asset.id)}
                                  className="inline-flex max-w-[240px] items-center gap-2 truncate text-left text-[#dfe7e3] hover:text-[#58d7f7]"
                                >
                                  <span style={{ color: ASSET_TYPE_COLORS[asset.type] }}>
                                    {assetIcon(asset.type)}
                                  </span>
                                  <span className="truncate">{asset.name}</span>
                                </button>
                              </td>
                              <td className="px-4 py-3 text-[#9ba8a1]">{ATTACK_SURFACE_TYPE_LABELS[asset.type]}</td>
                              <td className="max-w-[220px] truncate px-4 py-3 text-[#bdc8c2]" title={asset.value}>
                                {asset.value}
                              </td>
                              <td className="max-w-[220px] truncate px-4 py-3 text-[#9ba8a1]" title={asset.sources.join(", ")}>
                                {asset.sources.join(", ")}
                              </td>
                              <td className="px-4 py-3 text-[#77847e]">{formatDate(asset.firstSeen)}</td>
                              <td className="px-4 py-3 text-[#77847e]">{formatDate(asset.lastSeen)}</td>
                              <td className="px-4 py-3"><RiskTag risk={asset.risk} /></td>
                              <td className="px-4 py-3 text-[#9ba8a1]">{statusLabel(asset.status)}</td>
                              <td className="px-4 py-3 text-[#bb86fc]">
                                {asset.cves.length > 0 ? asset.cves.slice(0, 2).join(", ") : "—"}
                                {asset.cves.length > 2 ? ` +${asset.cves.length - 2}` : ""}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <Pagination
                    page={pagination.page}
                    totalPages={pagination.totalPages}
                    pageSize={filters.pageSize}
                    totalItems={filteredAssets.length}
                    onPage={(page) => applyFilters({ page })}
                    onPageSize={(pageSize) => applyFilters({ pageSize })}
                  />
                </div>
              )}

              {filters.tab === "exposure" && (
                <div className="space-y-6">
                  <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
                    <div className="border border-white/[0.06] bg-black/10 p-5">
                      <div className="flex items-center gap-2">
                        <ShieldAlert size={14} className="text-[#ff7b72]" />
                        <h2 className="text-sm font-semibold text-white">High-risk internet-facing assets</h2>
                      </div>
                      {snapshot.counts.highRisk === 0 ? (
                        <p className="mt-4 font-mono text-[10px] leading-6 text-[#77847e]">
                          No high-risk assets were produced from the collected evidence. Clean
                          reputation or absent data is not treated as proof of safety.
                        </p>
                      ) : (
                        <div className="mt-4 space-y-2">
                          {snapshot.assets
                            .filter((asset) => asset.risk === "high")
                            .slice(0, 10)
                            .map((asset) => (
                              <button
                                key={asset.id}
                                type="button"
                                onClick={() => setSelectedAssetId(asset.id)}
                                className="flex w-full items-center justify-between gap-3 border border-[#ff7b72]/20 bg-[#ff7b72]/[0.04] px-3 py-3 text-left transition hover:border-[#ff7b72]/50"
                              >
                                <span className="min-w-0">
                                  <span className="block truncate font-mono text-[10px] text-[#dfe7e3]">{asset.name}</span>
                                  <span className="block truncate font-mono text-[9px] text-[#77847e]">
                                    {asset.riskReasons[0] ?? asset.sources.join(", ")}
                                  </span>
                                </span>
                                <ChevronRight size={14} className="shrink-0 text-[#ff7b72]" />
                              </button>
                            ))}
                        </div>
                      )}
                    </div>

                    <div className="border border-white/[0.06] bg-black/10 p-5">
                      <div className="flex items-center gap-2">
                        <KeyRound size={14} className="text-[#bb86fc]" />
                        <h2 className="text-sm font-semibold text-white">KEV-linked vulnerabilities</h2>
                      </div>
                      {snapshot.cveReferences.filter((cve) => cve.inKev).length === 0 ? (
                        <p className="mt-4 font-mono text-[10px] leading-6 text-[#77847e]">
                          No CVE reference in the collected passive evidence appears in CISA KEV.
                          No software-to-CVE inference was attempted.
                        </p>
                      ) : (
                        <div className="mt-4 space-y-2">
                          {snapshot.cveReferences
                            .filter((cve) => cve.inKev)
                            .map((cve) => (
                              <div key={cve.id} className="border border-[#ff7b72]/25 bg-[#ff7b72]/[0.04] p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <Link
                                    href={`/vulnerabilities?q=${encodeURIComponent(cve.id)}`}
                                    className="font-mono text-[11px] text-[#ff9a92] hover:text-white"
                                  >
                                    {cve.id}
                                  </Link>
                                  <span className="font-mono text-[9px] text-[#77847e]">
                                    KEV added {formatDate(cve.kevDateAdded)}
                                  </span>
                                </div>
                                <p className="mt-2 font-mono text-[9px] leading-5 text-[#9ba8a1]">
                                  Observed in {cve.observedIn}. Catalog membership is not proof of
                                  asset-level exploitation.
                                </p>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="border border-white/[0.06] bg-black/10">
                    <div className="border-b border-white/[0.06] px-5 py-4">
                      <h2 className="text-sm font-semibold text-white">All attributed findings</h2>
                    </div>
                    {orderedFindings.length === 0 ? (
                      <EmptyState
                        title="No findings from collected evidence"
                        message="The sources returned data but no explainable exposure indicators. This is not a clean bill of health; it only reflects the available passive evidence."
                      />
                    ) : (
                      <div className="divide-y divide-white/[0.05]">
                        {orderedFindings.map((finding) => (
                          <FindingRow
                            key={finding.id}
                            finding={finding}
                            onOpen={() => finding.assetId && setSelectedAssetId(finding.assetId)}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
                    <div className="border border-white/[0.06] bg-black/10 p-5">
                      <div className="flex items-center gap-2">
                        <Certificate size={14} className="text-[#ff9a92]" />
                        <h2 className="text-sm font-semibold text-white">Certificate status</h2>
                      </div>
                      {(() => {
                        const certs = snapshot.assets.filter((asset) => asset.type === "certificate");
                        const expired = certs.filter((asset) => asset.status === "expired").length;
                        const expiring = certs.filter((asset) => asset.status === "expiring-soon").length;
                        const valid = certs.filter((asset) => asset.status === "valid-window").length;
                        if (certs.length === 0) {
                          return (
                            <p className="mt-4 font-mono text-[10px] leading-6 text-[#77847e]">
                              Certificate Transparency returned no certificate records for this scope.
                            </p>
                          );
                        }
                        return (
                          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                            <div><p className="font-mono text-2xl text-[#ff7b72]">{expired}</p><p className="font-mono text-[9px] uppercase text-[#77847e]">Expired</p></div>
                            <div><p className="font-mono text-2xl text-[#ffca8a]">{expiring}</p><p className="font-mono text-[9px] uppercase text-[#77847e]">Expiring</p></div>
                            <div><p className="font-mono text-2xl text-[#00ff91]">{valid}</p><p className="font-mono text-[9px] uppercase text-[#77847e]">In window</p></div>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="border border-white/[0.06] bg-black/10 p-5">
                      <div className="flex items-center gap-2">
                        <FileText size={14} className="text-[#58d7f7]" />
                        <h2 className="text-sm font-semibold text-white">Vulnerable software associations</h2>
                      </div>
                      {snapshot.cveReferences.length === 0 ? (
                        <p className="mt-4 font-mono text-[10px] leading-6 text-[#77847e]">
                          No explicit CVE identifier was observed in DNS, RDAP, CT, hosting, or
                          reputation evidence. No association is claimed.
                        </p>
                      ) : (
                        <div className="mt-4 space-y-2">
                          {snapshot.cveReferences.map((cve) => (
                            <div key={cve.id} className="flex flex-wrap items-center justify-between gap-2 border border-white/[0.06] p-3">
                              <Link
                                href={`/vulnerabilities?q=${encodeURIComponent(cve.id)}`}
                                className="font-mono text-[10px] text-[#58d7f7] hover:text-white"
                              >
                                {cve.id}
                              </Link>
                              <div className="flex flex-wrap gap-2 font-mono text-[9px] text-[#77847e]">
                                <span>CVSS: {cve.severity ?? "not reported"}</span>
                                <span>EPSS: {cve.epssScore !== null ? cve.epssScore.toFixed(4) : "n/a"}</span>
                                <span>KEV: {cve.inKev ? "listed" : "not listed"}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {filters.tab === "graph" && (
                <RelationshipGraph
                  snapshot={snapshot}
                  selectedAssetId={selectedAssetId}
                  onSelect={setSelectedAssetId}
                />
              )}

              {filters.tab === "sources" && (
                <div className="space-y-6">
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {snapshot.sources.map((source) => (
                      <div key={source.id} className="border border-white/[0.06] bg-black/10 p-5">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-sm font-semibold text-[#dfe7e3]">{source.label}</h3>
                          <SourceStateTag state={source.state} />
                        </div>
                        <p className="mt-3 font-mono text-[9px] leading-5 text-[#9ba8a1]">
                          Scope: {source.scope}
                        </p>
                        <p className="mt-2 font-mono text-[9px] leading-5 text-[#77847e]">{source.detail}</p>
                        <div className="mt-4 border-t border-white/[0.06] pt-3">
                          <p className="font-mono text-[8px] uppercase tracking-[.12em] text-[#ffca8a]">Limitation</p>
                          <p className="mt-1 font-mono text-[9px] leading-5 text-[#77847e]">{source.limitation}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="border border-white/[0.06] bg-black/10 p-5">
                    <h2 className="text-sm font-semibold text-white">Reused investigation modules</h2>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {[
                        ["Domain Intelligence", "/domain-intelligence"],
                        ["IP Reputation", "/ip-reputation"],
                        ["Certificate Inspector", "/certificate-inspector"],
                        ["CVE Explorer", "/vulnerabilities"],
                        ["KEV Intelligence", "/kev"],
                        ["Zero-Day Tracker", "/zero-day-tracker"],
                        ["IOC Enrichment", "/ioc-enrichment"],
                        ["Threat Intelligence", "/threat-intelligence"],
                      ].map(([label, href]) => (
                        <Link
                          key={href}
                          href={href}
                          className="inline-flex items-center justify-between border border-white/[0.08] px-3 py-2 font-mono text-[10px] text-[#9ba8a1] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
                        >
                          {label} <ExternalLink size={12} />
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {selectedAsset && snapshot && (
        <AssetDrawer
          asset={selectedAsset}
          relationships={snapshot.relationships}
          onClose={() => setSelectedAssetId(null)}
        />
      )}
    </section>
  );
}

function FindingRow({
  finding,
  onOpen,
}: {
  finding: AttackSurfaceFinding;
  onOpen: () => void;
}) {
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <RiskTag risk={finding.risk} />
            {finding.cveId && (
              <Link
                href={`/vulnerabilities?q=${encodeURIComponent(finding.cveId)}`}
                className="font-mono text-[9px] text-[#bb86fc] hover:text-white"
              >
                {finding.cveId}
              </Link>
            )}
            <span className="font-mono text-[8px] uppercase tracking-[.1em] text-[#77847e]">
              {finding.source}
            </span>
          </div>
          <p className="mt-2 text-sm font-medium text-[#dfe7e3]">{finding.title}</p>
          <p className="mt-1 text-xs leading-6 text-[#9ba8a1]">{finding.detail}</p>
          <p className="mt-2 break-words font-mono text-[9px] leading-5 text-[#77847e]">
            Evidence: {finding.evidence}
          </p>
        </div>
        {finding.assetId && (
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex shrink-0 items-center gap-1 border border-white/[0.08] px-3 py-1.5 font-mono text-[9px] uppercase text-[#77847e] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
          >
            Asset <ChevronRight size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

function FilterInput({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-2 block font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">{label}</span>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#77847e]"
          size={13}
        />
        <input
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="h-10 w-full border border-white/[0.08] bg-[#0d161d] pl-9 pr-3 font-mono text-[10px] text-[#dfe7e3] outline-none placeholder:text-[#77847e] focus:border-[#58d7f7]/40"
        />
      </div>
    </label>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-2 block font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full border border-white/[0.08] bg-[#0d161d] px-3 font-mono text-[10px] text-[#dfe7e3] outline-none focus:border-[#58d7f7]/40"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
