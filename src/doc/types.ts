// The city document: the unit of saving, undo and export. Plain JSON.
// Every region is a volume (a terrain-hugging slab); see the foundation design.

import type { PlaceStem } from '../naming/places.js';
import type { Declarations, Declared, Decisions, Shape } from '../levels/types.js';

export type SettingValue = number | string | boolean;
export type Settings = Record<string, SettingValue>;

/** A ground point, [x, z], in meters. */
export type Point2 = [number, number];
export type Ring = Point2[];
/** [outer ring (CCW), ...holes (CW)] */
export type Polygon = Ring[];
export type MultiPolygon = Polygon[];

/** Meters above the ground beneath each point. `high: null` = open to the sky. */
export interface HeightRange { ref: 'ground'; low: number; high: number | null }

export interface Slab { type: 'slab'; footprint: MultiPolygon; height: HeightRange }

export type Geometry = Slab;

/** A region's own triangulated ground: absolute elevations (m above sea level). The
 *  triangles exactly cover the region's footprint in plan view. */
export interface GroundSurface {
  points: [number, number, number][];      // x, z, elevation
  triangles: [number, number, number][];   // indices into points
}

/** Bulky per-region data a stage may attach (to its own regions, or to existing ones). */
export interface RegionData {
  ground?: GroundSurface;
  /** a centerline, e.g. a river's course from source to mouth */
  course?: Point2[];
  /** a district's: the cells it grew over, each with its step of density (0–9); `seed`: it grew from this one */
  cells?: { footprint: MultiPolygon; step: number; seed?: true }[];
  /** a street's piece: the roads it's made of, each with how many of the footprint's polygons are its land, in
   *  order; `points`: its line, where the site doesn't list it (those along sub-districts' borders) */
  along?: { road: string; polys: number; points?: Point2[] }[];
  /** a value per course point, e.g. the river's surface elevation (m above sea level) */
  profile?: number[];
  /** numbers a stage reports about a region (e.g. the terrain's pondsPlaced) */
  stats?: Record<string, number>;
  /** road centerlines a stage laid (arterials, on the site); later stages branch off them */
  roads?: { id: string; points: Point2[]; exit: boolean; /** how it was laid (through, border, tee, join, …): for diagnosis */ how?: string;
    /** the route it belongs to (its first piece's id) and the route's name */ route?: string; name?: string }[];
  /** collector and local streets; segments of one street carried on across roads share `route` (the first segment's id) */
  streets?: { id: string; points: Point2[]; category: 'C' | 'L'; width: number; route?: string; name?: string; /** the first of the streets cut as one with it, carried on across roads */ cut?: string }[];
  /** the blocks stage's numbers (kept apart from `stats`, which the arterials stage owns on the site) */
  blockStats?: Record<string, number>;
  /** the sub-districts stage's numbers */
  subdistrictStats?: Record<string, number>;
  /** a lot's layout: the decisions its layout made (a description: the pieces rebuild from them) */
  layout?: Decisions;
  /** a lot's layout as drawn without what users declared, where that differs: what an edit keeps to, and
   *  its buildings too */
  drawn?: Decisions;
  /** a lot's: what its buildings share (style, wall and roof color), as the first of them drew it */
  alike?: Decisions;
  /** users' declarations that gave way on this piece (a lot or a building): it was built without them.
   *  "Values held" is worked out; this can't be, since a rebuild replays the decisions that worked */
  gaveWay?: GaveWay[];
  /** a block's: what each stretch of its outline faces, as the rule that laid the streets left it */
  sides?: OutlineSide[];
  /** a block's: the special zone its sub-district set it aside for, if any, and the service it's for (`stages/blocks/aside.ts`) */
  aside?: { zone: 'PK' | 'CV' | 'UT' | 'OS' | 'AG'; use?: string; /** what the place there is called after (`naming/places.ts`) */ stem?: PlaceStem };
  /** a block's: how the ground lies under it, from its lowest point (none where it's level) */
  relief?: GroundSurface;
  /** a block's: a digest of all it was made from, down to its buildings (`pipeline/blocks.ts`) */
  handed?: string;
  /** a block's, and the site's: what each stage had to tell of making it. The city's is the sum (`pipeline/reports.ts`) */
  report?: Record<string, StageReport>;
  /** a lot's: what its use makes usual of its building (`stages/lots/uses.ts`). It counts as declared above all users do, so theirs replace it */
  given?: Decisions;
  /** a block's row (the layout stage's): what its lots are given, party walls, setback, depth, … */
  row?: Decisions;
  /** a building's description (2026-12-12-buildings-stage-design.md): its shape as the layout made it
   *  (in its lot's frame, around `origin`: what each side faces and how far, its doors) and the decisions
   *  its derivation made. What it's given from above is found by the walk down to it (`describe.ts`). Its model is derived from them when
   *  drawn; the ground gives the plinth. */
  building?: { origin: Point2; shape: Shape; decisions: Decisions };
  /** a lot's fences: the strip of each stretch of one, its first side on the lot line, wound as the grammar has it. What they're like is
   *  among the lot's own decisions (`barrier.kind`, …) */
  barrier?: { strips: Point2[][] };
  /** a street's piece: what its roads meet, as the rule that laid the streets left it (a list: keyed by road, thousands of
   *  objects each with keys of its own, copying a city took twice as long) */
  meets?: RoadMeets[];
  /** a street's piece: the cross-section of its roads, the streets stage's; several where it changes along them */
  sections?: StreetSection[];
  /** a street's piece: what was settled on the junctions that are pieces of it, by path (`junction:2`) */
  junctions?: Record<string, Decisions>;
  /** what stands along the streets: on a district, a sub-district or a street's piece */
  furniture?: FurnitureAnswers;
}

/** What a road meets: the road each end runs onto, if any, and those it crosses midway (told on one of the two). */
export interface RoadMeets { road: string; ends: [string | null, string | null]; crosses?: string[] }

/** The cross-section of a street's piece (2026-12-27-streetscape-design.md): a description, whose
 *  parts are worked out when drawn (`stages/streets/section.ts`). */
export interface StreetSection {
  /** the roads of the piece it holds along, by id */
  roads: string[];
  category: 'A' | 'C' | 'L';
  width: number;
  /** what it's beside: the district type it mostly runs through, the one its route does, and whether it needs sidewalks */
  type: string; routeType: string; sidewalks: boolean;
  decisions: Decisions;
  gaveWay?: GaveWay[];
}

/** What stands along the streets (`stages/furniture/`), as it was settled on a piece: all that's drawn on a district; on a
 *  sub-district, only what differs from that (those on wells); on a street, what's drawn for the whole of it, on each of
 *  its pieces; and `inside` one, by path, only what a user's value made different on a block side. Where things stand
 *  is worked out. */
export interface FurnitureAnswers { decisions?: Decisions; inside?: Record<string, { decisions?: Decisions; gaveWay?: GaveWay[] }> }

/** What a stage tells of making a piece: its counts, and how what users declared fared there. */
export interface StageReport { counts?: Record<string, number>; fared?: Fared[] }
/** How a user's declaration fared: on the piece it was made on (`own`), or above the pieces it reaches. */
export interface Fared { override: string; name: string; own: boolean; held: number; missed: number; value: Declared; kind?: string; why?: string; /** a few of the pieces where it gave way, by id */ places?: string[] }

export interface GaveWay { name: string; /** the edit it came from */ id: string; value: Declared }

export interface RegionNode {
  /** path from the root, e.g. 'site/district:3/block:14' */
  id: string;
  /** last path segment, unique among siblings */
  name: string;
  kind: string;
  /** id of the stage that created this node ('site' for the root) */
  stage: string;
  geometry: Geometry;
  /** what this node *is*: values set on it, including applied overrides */
  attrs: Settings;
  children: RegionNode[];
  data?: RegionData;
  /** which stage wrote each data key, so pruning that stage removes it */
  dataStage?: Partial<Record<keyof RegionData, string>>;
}

/** A stretch of a block's outline and what it faces: a road, by category, or open land (`stages/blocks/sides.ts`). */
export interface OutlineSide { from: Point2; to: Point2; facing: 'A' | 'C' | 'L' | 'open'; /** what's open there is water */ water?: true; /** its route */ road?: string; /** which its lots would rather front, higher first */ rank?: number;
  /** the street's name, and the numbers on this side of it at `from` and `to` */ street?: string; numbers?: [number, number] }

export interface StageState { id: string; seedOffset: number }

export interface Override {
  id: string;
  /** the stage whose output it targets */
  stage: string;
  kind: string;
  /** ground point where the user made it */
  anchor: Point2;
  /** a piece inside the building it's on (`story:2/wall:front`, `levels/parts.ts`), or a block side of the
   *  street it's on (`block:3/side:left`, `stages/furniture/sides.ts`) */
  piece?: string;
  settings: Declarations;
  createdAt: string;
}

export interface CityDoc {
  format: 'proccity/1';
  id: string;
  name: string;
  createdAt: string;
  modifiedAt: string;
  seed: number;
  /** stems: the city's name stems (drawn from the seed where it has none); familiarity 0–1 */
  site: { size: number; stems?: string[]; familiarity?: number };
  /** the top of the tree (docs/architecture.md): what's declared for the whole city, by decision. Only
   *  what a user declared: the rest is undeclared, and each rule supplies its default. */
  parameters: Declarations;
  stages: StageState[];
  /** index of the last generated stage; -1 = none */
  generatedThrough: number;
  overrides: Override[];
  tree: RegionNode;
}

export const FORMAT = 'proccity/1';
export const SITE_ID = 'site';
