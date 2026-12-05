import type {
  AttackSurfaceAsset,
  AttackSurfaceAssetType,
  AttackSurfaceRisk,
} from "../types/attack-surface";

export type AttackSurfaceTab =
  | "overview"
  | "inventory"
  | "exposure"
  | "graph"
  | "sources";

export type AttackSurfaceSort =
  | "name"
  | "type"
  | "risk"
  | "firstSeen"
  | "lastSeen"
  | "source";

export interface AttackSurfaceFilters {
  domain: string;
  tab: AttackSurfaceTab;
  q: string;
  type: AttackSurfaceAssetType | "all";
  risk: AttackSurfaceRisk | "all";
  source: string;
  sort: AttackSurfaceSort;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
}

export const ATTACK_SURFACE_TABS: AttackSurfaceTab[] = [
  "overview",
  "inventory",
  "exposure",
  "graph",
  "sources",
];

export const ATTACK_SURFACE_TAB_LABELS: Record<AttackSurfaceTab, string> = {
  overview: "Overview",
  inventory: "Asset inventory",
  exposure: "Exposure & risk",
  graph: "Relationship graph",
  sources: "Sources & scope",
};

export const ATTACK_SURFACE_ASSET_TYPES: AttackSurfaceAssetType[] = [
  "root-domain",
  "subdomain",
  "associated-domain",
  "ip-address",
  "certificate",
  "technology",
];

export const ATTACK_SURFACE_TYPE_LABELS: Record<AttackSurfaceAssetType, string> = {
  "root-domain": "Root domain",
  subdomain: "Subdomain",
  "associated-domain": "Associated domain",
  "ip-address": "IP address",
  certificate: "Certificate",
  technology: "Technology",
};

export const ATTACK_SURFACE_RISKS: AttackSurfaceRisk[] = [
  "high",
  "medium",
  "low",
  "unknown",
];

export const ATTACK_SURFACE_RISK_LABELS: Record<AttackSurfaceRisk, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
  unknown: "Unknown",
};

export const ATTACK_SURFACE_RISK_COLORS: Record<AttackSurfaceRisk, string> = {
  high: "#ff7b72",
  medium: "#ffca8a",
  low: "#00ff91",
  unknown: "#77847e",
};

export const ATTACK_SURFACE_PAGE_SIZES = [10, 25, 50];

export const DEFAULT_ATTACK_SURFACE_FILTERS: AttackSurfaceFilters = {
  domain: "",
  tab: "overview",
  q: "",
  type: "all",
  risk: "all",
  source: "all",
  sort: "risk",
  order: "desc",
  page: 1,
  pageSize: 25,
};

function oneOf<T extends string>(value: string | null, values: readonly T[]): T | null {
  return value && values.includes(value as T) ? (value as T) : null;
}

export function parseAttackSurfaceFilters(params: URLSearchParams): AttackSurfaceFilters {
  const requestedPageSize = Number(params.get("limit"));
  return {
    ...DEFAULT_ATTACK_SURFACE_FILTERS,
    domain: (params.get("domain") ?? "").slice(0, 253),
    tab: oneOf(params.get("tab"), ATTACK_SURFACE_TABS) ?? DEFAULT_ATTACK_SURFACE_FILTERS.tab,
    q: (params.get("q") ?? "").slice(0, 200),
    type:
      oneOf(params.get("type"), ATTACK_SURFACE_ASSET_TYPES) ??
      DEFAULT_ATTACK_SURFACE_FILTERS.type,
    risk:
      oneOf(params.get("risk"), ATTACK_SURFACE_RISKS) ??
      DEFAULT_ATTACK_SURFACE_FILTERS.risk,
    source: (params.get("source") ?? "").slice(0, 120) || "all",
    sort:
      oneOf(params.get("sort"), ["name", "type", "risk", "firstSeen", "lastSeen", "source"] as const) ??
      DEFAULT_ATTACK_SURFACE_FILTERS.sort,
    order: params.get("order") === "asc" ? "asc" : "desc",
    page: Math.max(1, Number(params.get("page")) || 1),
    pageSize: ATTACK_SURFACE_PAGE_SIZES.includes(requestedPageSize)
      ? requestedPageSize
      : DEFAULT_ATTACK_SURFACE_FILTERS.pageSize,
  };
}

export function attackSurfaceFiltersToParams(filters: AttackSurfaceFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.domain) params.set("domain", filters.domain);
  if (filters.tab !== DEFAULT_ATTACK_SURFACE_FILTERS.tab) params.set("tab", filters.tab);
  if (filters.q) params.set("q", filters.q);
  if (filters.type !== "all") params.set("type", filters.type);
  if (filters.risk !== "all") params.set("risk", filters.risk);
  if (filters.source !== "all") params.set("source", filters.source);
  if (filters.sort !== DEFAULT_ATTACK_SURFACE_FILTERS.sort) params.set("sort", filters.sort);
  if (filters.order !== DEFAULT_ATTACK_SURFACE_FILTERS.order) params.set("order", filters.order);
  if (filters.page !== 1) params.set("page", String(filters.page));
  if (filters.pageSize !== DEFAULT_ATTACK_SURFACE_FILTERS.pageSize) {
    params.set("limit", String(filters.pageSize));
  }
  return params;
}

function assetSearchText(asset: AttackSurfaceAsset): string {
  return [
    asset.name,
    asset.value,
    asset.type,
    asset.status,
    ...asset.sources,
    ...asset.tags,
    ...asset.cves,
    ...asset.riskReasons,
    ...asset.evidence.map((item) => `${item.source} ${item.detail}`),
  ]
    .join(" ")
    .toLowerCase();
}

export function filterAttackSurfaceAssets(
  assets: AttackSurfaceAsset[],
  filters: AttackSurfaceFilters,
): AttackSurfaceAsset[] {
  const query = filters.q.trim().toLowerCase();
  return assets.filter((asset) => {
    if (filters.type !== "all" && asset.type !== filters.type) return false;
    if (filters.risk !== "all" && asset.risk !== filters.risk) return false;
    if (filters.source !== "all" && !asset.sources.includes(filters.source)) return false;
    if (query && !assetSearchText(asset).includes(query)) return false;
    return true;
  });
}

const RISK_ORDER: Record<AttackSurfaceRisk, number> = {
  high: 3,
  medium: 2,
  low: 1,
  unknown: 0,
};

function comparable(value: string | null | undefined): string {
  return value ?? "";
}

export function sortAttackSurfaceAssets(
  assets: AttackSurfaceAsset[],
  filters: AttackSurfaceFilters,
): AttackSurfaceAsset[] {
  const direction = filters.order === "asc" ? 1 : -1;
  return [...assets].sort((a, b) => {
    let result = 0;
    switch (filters.sort) {
      case "type":
        result = a.type.localeCompare(b.type) || a.name.localeCompare(b.name);
        break;
      case "risk":
        result = RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || a.name.localeCompare(b.name);
        return result * direction;
      case "firstSeen":
        result = comparable(a.firstSeen).localeCompare(comparable(b.firstSeen));
        break;
      case "lastSeen":
        result = comparable(a.lastSeen).localeCompare(comparable(b.lastSeen));
        break;
      case "source":
        result = a.sources.join(", ").localeCompare(b.sources.join(", "));
        break;
      case "name":
      default:
        result = a.name.localeCompare(b.name);
        break;
    }
    return result * direction;
  });
}

export function paginateAttackSurfaceAssets<T>(
  items: T[],
  page: number,
  pageSize: number,
): { items: T[]; page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page: safePage,
    totalPages,
  };
}
