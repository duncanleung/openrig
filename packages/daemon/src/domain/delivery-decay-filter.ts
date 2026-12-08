// RIG-111/RIG-187 — delivery-time decay filter.
//
// A per-file decision at startup delivery:
//   resolve files -> classify by surface -> FILTER BY DECAY -> partition by phase -> deliver
// This is not a watchdog Policy (policies/types.ts): it runs once per delivered file, not once
// per session on a timer tick. ADR-0011 selected AccessWeightedRetention; decay is off by default.
// Enable via OPENRIG_DECAY_FILTER=access-weighted. Actual surface decay (wiki, LEARNED.md,
// auto-memory) belongs to openrig-memory; this only decides what the daemon delivers at startup.
//
// v1 staleness signal is file mtime. Access count is not tracked yet, so callers pass 0.

export interface DecayItem {
  surface: string;
  path: string;
  lastAccess: Date;
  accessCount: number;
}

export interface DeliveryDecayFilter {
  readonly name: string;
  shouldDeliver(item: DecayItem): boolean;
}

const DAY_MS = 86_400_000;

/** The default: deliver everything. */
export const noDecayFilter: DeliveryDecayFilter = { name: "none", shouldDeliver: () => true };

export interface AccessWeightedRetentionOptions {
  /** Days a surface persists with zero accesses. A surface not listed never decays. */
  ttlDaysBySurface: Record<string, number>;
  /** Each recorded access extends that surface's time-to-live by this fraction of its base. Default 0.5. */
  accessBonus?: number;
  now?: () => Date;
}

/** Candidate 1: surfaces accessed more persist longer; unused surfaces decay on a schedule. */
export class AccessWeightedRetention implements DeliveryDecayFilter {
  readonly name = "access-weighted-retention";
  constructor(private readonly opts: AccessWeightedRetentionOptions) {}

  shouldDeliver(item: DecayItem): boolean {
    const base = this.opts.ttlDaysBySurface[item.surface];
    if (base === undefined) return true;
    const ttlMs = base * (1 + Math.max(0, item.accessCount) * (this.opts.accessBonus ?? 0.5)) * DAY_MS;
    const ageMs = (this.opts.now?.() ?? new Date()).getTime() - item.lastAccess.getTime();
    return ageMs <= ttlMs;
  }
}

export interface DreamingPromotionGatesOptions {
  /** Short-lived surfaces: delivered only while fresh (days). */
  ephemeralTtlDays: Record<string, number>;
  /** Long-lived surfaces: demoted (not delivered) once untouched this many days. */
  durableDemoteAfterDays: Record<string, number>;
  /** An ephemeral item accessed at least this often is a promotion candidate. Default 3. */
  promoteMinAccessCount?: number;
  now?: () => Date;
}

/**
 * Candidate 2: ephemeral knowledge expires; stale durable knowledge is demoted. The daemon only
 * applies the demotion/expiry side at delivery. Promotion is a write to a durable surface, which
 * belongs to openrig-memory, so this class only NAMES candidates (promotionCandidates).
 */
export class DreamingPromotionGates implements DeliveryDecayFilter {
  readonly name = "dreaming-promotion-gates";
  constructor(private readonly opts: DreamingPromotionGatesOptions) {}

  private ageDays(item: DecayItem): number {
    return ((this.opts.now?.() ?? new Date()).getTime() - item.lastAccess.getTime()) / DAY_MS;
  }

  shouldDeliver(item: DecayItem): boolean {
    const ephemeral = this.opts.ephemeralTtlDays[item.surface];
    if (ephemeral !== undefined) return this.ageDays(item) <= ephemeral;
    const durable = this.opts.durableDemoteAfterDays[item.surface];
    if (durable !== undefined) return this.ageDays(item) <= durable;
    return true;
  }

  /** Ephemeral items worth promoting to a durable surface. Pure; performs no write. */
  promotionCandidates(items: DecayItem[]): DecayItem[] {
    const min = this.opts.promoteMinAccessCount ?? 3;
    return items.filter((i) => this.opts.ephemeralTtlDays[i.surface] !== undefined
      && i.accessCount >= min && this.shouldDeliver(i));
  }
}

// ── resolveDecayFilter ────────────────────────────────────────────────────────
// ADR-0011: AccessWeightedRetention selected as the decay filter. Off by default.
// Enable: OPENRIG_DECAY_FILTER=access-weighted  (or dreaming-gates for the other candidate).

/** Conservative TTLs for AccessWeightedRetention. Unknown surfaces always deliver. */
export const DEFAULT_ACCESS_WEIGHTED_TTL: Record<string, number> = {
  feedback: 90,
  user:     90,
  project:  60,
  wiki:     60,
};

/** Conservative durable TTLs for DreamingPromotionGates. */
export const DEFAULT_DREAMING_DURABLE_TTL: Record<string, number> = {
  feedback: 90,
  user:     90,
  project:  60,
  wiki:     60,
};

/** Short-lived surfaces (days) for DreamingPromotionGates. */
export const DEFAULT_DREAMING_EPHEMERAL_TTL: Record<string, number> = {
  "restore-packet": 2,
};

/**
 * Read OPENRIG_DECAY_FILTER and return the matching filter.
 * - "access-weighted" → AccessWeightedRetention (ADR-0011 winner, conservative defaults)
 * - "dreaming-gates"  → DreamingPromotionGates (conservative defaults)
 * - anything else    → noDecayFilter (no behavior change)
 */
export function resolveDecayFilter(
  env: Record<string, string | undefined> = process.env,
): DeliveryDecayFilter {
  const pattern = env["OPENRIG_DECAY_FILTER"] ?? "none";
  if (pattern === "access-weighted") {
    return new AccessWeightedRetention({
      ttlDaysBySurface: DEFAULT_ACCESS_WEIGHTED_TTL,
      accessBonus: 0.5,
    });
  }
  if (pattern === "dreaming-gates") {
    return new DreamingPromotionGates({
      ephemeralTtlDays: DEFAULT_DREAMING_EPHEMERAL_TTL,
      durableDemoteAfterDays: DEFAULT_DREAMING_DURABLE_TTL,
    });
  }
  return noDecayFilter;
}
