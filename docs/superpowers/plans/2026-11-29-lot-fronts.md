# Lot Fronts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lots front, and are cut square to, the highest-order road they may face.

**Architecture:** The lots stage ranks every road (category, route length, id) and passes
`rank(p)` to the cutter and the road ranks to `frontOf`. The cutter splits allowed runs by rank and
tries them highest first.

**Tech Stack:** TypeScript 7, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-lot-fronts-design.md`

## Global Constraints

- Order: category A > C > L, then longer route, then route id.
- Front: highest-order allowed road run along ≥ 0.5 × target frontage; else the longest allowed.
- Minimum-frontage, aspect, spine and open-ground checks unchanged (merged allowed runs).

## Review Focus

- A block with only one allowed road cuts exactly as before (existing cut tests).
- A lot touching a bigger road for a sliver at a corner doesn't front it (faces test).
- Every lot still fronts an allowed road and gets an address (stage tests).

---

### Task 1: `frontOf` by road order

**Files:** `src/stages/lots/faces.ts`, `faces.test.ts`.
`frontOf(lot, roads, allowed, opts?: { rank?: (r: RoadLine) => number; minRun?: number })`.
- [ ] Tests: a corner lot running 20 m on a local road and 10 m on a collector (minRun 6) fronts the
  collector; with 3 m on the collector it fronts the local; two collectors, the higher-ranked wins.
- [ ] Fail, implement, pass, commit.

### Task 2: cutting by road order; the stage's ranking

**Files:** `src/stages/lots/cut.ts` (`LotCtx.rank?: (p) => number`), `cut.test.ts`, `stage.ts`.
- [ ] Test: a 60 × 120 m block, collector along a short side and a local along a long side, both
  allowed: most lots touch the collector side's... (see test) — lots facing the collector outnumber
  those under the old longest-first order; a block with a single allowed road cuts identically with
  and without `rank`.
- [ ] Stage: rank map from `data.roads`/`data.streets` routes; pass to both. Stats `front:A/C/L`.
- [ ] Fail, implement, pass; full suite; seed timings; commit. Docs (CLAUDE.md lots section).
