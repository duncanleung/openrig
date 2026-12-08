---
id: ADR-0011
title: Memory decay — AccessWeightedRetention selected as the delivery filter
status: proposed
date: 2026-12-08
tags: [memory, decay, evaluation, startup]
supersedes: [ADR-0010]
related: [ADR-0009, ADR-0010]
---

# ADR-0011: Memory decay — AccessWeightedRetention selected as the delivery filter

## Context

ADR-0010 (status: proposed) deferred decay pattern selection to a human-gated live evaluation.
RIG-187 delivered that evaluation: the 25-scenario behavioral correction suite
(`packages/daemon/test/eval-correction-suite.test.ts`, merged PR #121) was extended with a
controlled candidate comparison. Both candidate patterns were run against the 5 `DECAY_SCENARIOS`
using `lostCorrections()` as the scorer.

**Evaluation results** (see `describe("RIG-187 decay candidate comparison — evaluation data for ADR-0011")`):

| Candidate | Config | Lost corrections |
|-----------|--------|-----------------|
| `AccessWeightedRetention` | feedback/user: 90d, project/wiki: 60d, bonus 0.5 | 0 |
| `DreamingPromotionGates` | durable feedback/user: 90d, project/wiki: 60d; ephemeral restore-packet: 2d | 0 |

Both candidates scored equally. Selection proceeded on structural grounds.

## Decision

1. Select **AccessWeightedRetention** as the active decay filter, opt-in via `OPENRIG_DECAY_FILTER=access-weighted`.
2. Add `resolveDecayFilter()` to `delivery-decay-filter.ts`. It reads `OPENRIG_DECAY_FILTER` and returns the named filter. Default is `noDecayFilter` (no behavior change when unset).
3. Wire `resolveDecayFilter()` into the `StartupOrchestrator` constructor call in `startup.ts`.
4. Keep decay **off by default**. An operator who wants decay sets the env var. No behavior change to existing deployments.

## Rejected alternatives

### DreamingPromotionGates

Rejected on structural grounds. With v1 mtime-only signals, `accessCount = 0` for all items.
`AccessWeightedRetention` with zero accesses reduces to a plain age cutoff and is easy to reason
about. `DreamingPromotionGates` requires explicit ephemeral/durable surface classification.
A surface not listed in either map defaults to delivery (the fallback `return true` path), but a
misconfigured surface placed in the wrong map (e.g. `feedback` listed as ephemeral) would be
silently dropped after 2 days. The eval tiebreak goes to the pattern that fails open on
unlisted surfaces by design rather than by fallback.

### Enable decay by default

Rejected (consistent with ADR-0010 rationale). No production measurement of access counts means
the AccessWeighted bonus does nothing yet — the filter acts as a plain age cutoff. An aggressive
age cutoff enabled by default on existing deployments is an unvalidated behavior change. Opt-in
via env var is the correct posture until v2 records per-surface access counts.

## Rationale

Both candidates scored 0 lost corrections on the eval scenarios. `AccessWeightedRetention` was
selected because:

1. Its v1 behavior (plain age cutoff with no access bonus) is predictable and auditable.
2. It fails open: a surface not in `ttlDaysBySurface` always delivers, regardless of age.
   Unknown surfaces are never silently dropped.
3. When v2 access count recording ships, the bonus activates without changing the filter
   interface or the startup wiring.

## Consequences

- No behavior change until an operator sets `OPENRIG_DECAY_FILTER=access-weighted`.
- Under v1 (mtime only), accessCount = 0 for all items; the access bonus has no effect.
  `AccessWeightedRetention` acts as a plain age cutoff with the configured TTLs.
- v2 access count recording enables the bonus without changing the interface or wiring.
- `DreamingPromotionGates` remains in `delivery-decay-filter.ts` as a named alternative.
  It is accessible via `OPENRIG_DECAY_FILTER=dreaming-gates` for operators who want it.

## Revisit triggers

- v2 access count recording is added to the daemon.
- Production monitoring shows corrections being dropped under the access-weighted filter.
- A surface is found to be dropped by decay while still needed.
- A new decay candidate outperforms `AccessWeightedRetention` on the extended eval suite.
