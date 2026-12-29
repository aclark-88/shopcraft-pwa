import type { BlumSlideSeries, ShopSpecs, StandardBlumSlideLength } from './specs';

export type CabinetType =
  | 'base_door'
  | 'base_drawer_bank'
  | 'sink_base'
  | 'wall'
  | 'tall'
  | 'induction_cooktop_base'
  | 'appliance_cabinet'
  | 'island_feeding_niche'
  | 'undercounter_appliance_opening'
  | 'floating_shelf'
  | 'range_hood';

export type RangeHoodStyle =
  | 'custom_wood_shaker'
  | 'stainless_chimney'
  | 'under_cabinet_insert';

export interface RangeHoodConfig {
  style: RangeHoodStyle;
  finish?: 'plaster_warm' | 'matching_cabinet' | 'stainless' | 'matte_black';
  chimneyToCeiling?: boolean;
  insertCfm?: number;
}

export type FloatingShelfConstruction = 'torsion_box' | 'solid_slab';
export type FloatingShelfBracket = 'hidden_steel_rods' | 'hovr_cleat' | 'french_cleat';
export type ShelfLedZone = 'none' | 'under_front_task' | 'under_back_wash' | 'top_and_under';

export interface FloatingShelfConfig {
  construction: FloatingShelfConstruction;
  bracketType: FloatingShelfBracket;
  /** Visible architectural slab thickness (default 50mm / ~2") */
  shelfThicknessMm: number;
  /** Integrated recessed LED groove option */
  lightingZone: ShelfLedZone;
  /** Groove setback in mm from front (for task) or back wall (for wall wash) */
  grooveSetbackMm?: number;
  /** Straight wall shelf OR 90° mitered L-shaped corner floating shelf */
  shape?: 'straight' | 'l_corner';
  /** Return leg length (mm) along the perpendicular wall when shape === 'l_corner' */
  returnLegLengthMm?: number;
  /** Which end of the primary shelf turns 90° into the corner ('left' or 'right') */
  cornerSide?: 'left' | 'right';
}

export type UnderCabinetLedMode = 'none' | 'front_task' | 'back_wash';
export type InteriorBacklitMode =
  | 'none'
  | 'rear_vertical_pair'
  | 'front_vertical_pair'
  | 'top_rear_wash';

export interface CabinetLightingConfig {
  /** Under-cabinet recessed LED channel routed into bottom panel of uppers */
  underCabinet?: UnderCabinetLedMode;
  /** Backlit interior channels for display / glass-door / bar cabinets */
  interiorBacklit?: InteriorBacklitMode;
  /** Swap solid 1/4" Shaker center panel for clear tempered glass insert (great for backlit uppers!) */
  glassDoorInsert?: boolean;
  /** Recessed/tucked accent LED strip under base/island toe-kick overhang */
  toeKickAccent?: boolean;
  /** Optional custom setback override in mm */
  grooveSetbackOverrideMm?: number;
}

export type WindowStyle = 'picture' | 'double_hung' | 'casement_pair';

export interface RoomWindow {
  id: string;
  label: string;
  name: string;
  /** Distance from left edge of wall to left rough opening / window frame (mm) */
  xMm: number;
  /** Window frame width (mm) */
  widthMm: number;
  /** Window frame height (mm) */
  heightMm: number;
  /** Distance from finished floor to bottom of window frame / sill (mm) */
  sillElevationMm: number;
  /** Exterior casing/trim width around left, right, and top edges (mm, default 89mm / 3.5") */
  casingWidthMm: number;
  style: WindowStyle;
}

export type JoineryMethod = 'screw_staple' | 'domino' | 'zeta_p2';

export type ExposedEndTreatment =
  | 'raw'
  | 'applied_shaker_panel'
  | 'veneer_skin'
  | 'finished_veneer';

export interface DrawerSlotConfig {
  id: string;
  /** Number of 32mm vertical module units (Front Height = moduleUnits32mm * 32 - reveal) */
  moduleUnits32mm: number;
  /** Active drawer with Blum box or fixed false front */
  slotType: 'drawer' | 'false_front';
  /** Optional explicit Blum slide length; otherwise longest fitting standard slide is chosen */
  slideLengthOverride?: StandardBlumSlideLength;
  label?: string;
}

export interface DoorConfig {
  count: 0 | 1 | 2;
  swing?: 'left' | 'right' | 'pair';
  /** Optional explicit height in mm (defaults to remaining carcass front height) */
  heightOverride?: number;
}

export type SinkStyle =
  | 'undermount_single'
  | 'undermount_double'
  | 'apron_farmhouse'
  | 'prep_bar';

export type SinkFinish = 'stainless' | 'white_fireclay' | 'matte_black';

export type FaucetFinish =
  | 'brushed_nickel'
  | 'matte_black'
  | 'brushed_brass'
  | 'chrome';

export interface SinkConfig {
  enabled: boolean;
  style: SinkStyle;
  finish: SinkFinish;
  /** Basin cutout width left-to-right (mm, e.g. 762mm / 30" inside a 36" sink base) */
  widthMm: number;
  /** Basin cutout front-to-back depth (mm, default 457mm / 18") */
  depthMm: number;
  /** Interior bowl depth (mm, default 229mm / 9") */
  bowlDepthMm: number;
  faucetFinish?: FaucetFinish;
}

export interface InductionCooktopConfig {
  /** Top zone behind induction cooktop: fixed false drawer front or shallow top drawer */
  topZoneType: 'false_front' | 'shallow_drawer';
  /** Vertical clearance reserved from underside of countertop for induction airflow (mm) */
  airflowClearanceHeight: number;
  /** 4-zone (30") or 5-zone (36") glass induction surface */
  burnerCount?: 4 | 5;
  /** Surface glass width in mm (defaults to standard 30" / 36" fitting cabinet) */
  cooktopWidthMm?: number;
}

export type ApplianceCategory =
  | 'dishwasher'
  | 'refrigerator'
  | 'wine_fridge'
  | 'range'
  | 'cooktop'
  | 'coffee_machine'
  | 'wall_oven'
  | 'microwave_drawer'
  | 'range_hood'
  | 'other';

export type AppliancePanelLayout =
  | 'single'
  | 'french_door'
  | 'bottom_freezer'
  | 'drawer_split';

export interface ApplianceCabinetConfig {
  applianceName: string;
  applianceCategory?: ApplianceCategory;
  brandModel?: string;
  sourceUrl?: string;
  cutoutWidth: number;
  cutoutHeight: number;
  /** Distance from interior bottom deck (or cabinet box bottom) to support shelf top (mm) */
  cutoutElevationFromBottom: number;
  /** Open/ventilated rear panel for power and water access */
  ventilatedBack: boolean;
  /** Reinforced 3/4" (carcassThickness) support shelf under appliance */
  reinforcedShelf: boolean;
  /** Whether a custom matching cabinet panel covers the appliance face */
  panelReady?: boolean;
  panelLayout?: AppliancePanelLayout;
  applianceFinish?: 'stainless' | 'black_stainless' | 'matte_black';
  clearanceNotes?: string;
}

export interface FeedingNicheConfig {
  /** Open lower cubby height for dog food/water bowls (mm) */
  nicheHeight: number;
  /** Whether toe-kick is recessed under the feeding niche */
  recessedToeKick: boolean;
  /** Tag parts in the niche for moisture-resistant finish */
  moistureResistantFinish: boolean;
  /** Optional upper drawer module count (32mm units) above the niche */
  topDrawerUnits32mm?: number;
}

export interface UndercounterApplianceConfig {
  applianceName: string;
  applianceCategory?: ApplianceCategory;
  brandModel?: string;
  sourceUrl?: string;
  /** Include full-height 3/4" flanking left end panel */
  leftEndPanel: boolean;
  /** Include full-height 3/4" flanking right end panel */
  rightEndPanel: boolean;
  /** Optional depth override for end panels (defaults to cabinet depth) */
  endPanelDepth?: number;
  /** Panel-ready custom matching cabinet front over this appliance */
  panelReady?: boolean;
  panelLayout?: AppliancePanelLayout;
  applianceFinish?: 'stainless' | 'black_stainless' | 'matte_black';
  clearanceNotes?: string;
}

export type CustomCabinetShape =
  | 'rectangular'
  | 'angled_left'
  | 'angled_right'
  | 'diagonal_corner';

export interface CustomCabinetConfig {
  shape: CustomCabinetShape;
  /** Left gable depth in mm (used on angled_left / angled_right tapered cabinets) */
  leftSideDepthMm?: number;
  /** Right gable depth in mm (used on angled_left / angled_right tapered cabinets) */
  rightSideDepthMm?: number;
  /** Return leg depth for 45° diagonal corner cabinets (e.g. 610mm base / 330mm wall) */
  cornerReturnDepthMm?: number;
  /** Optional explicit door count override (0, 1, or 2) */
  explicitDoorCount?: 0 | 1 | 2;
  /** Custom shop geometry/scribing note */
  customGeometryNotes?: string;
}

export interface CabinetPosition {
  x: number;
  y: number;
  z: number;
  rotationY: number;
}

export interface Cabinet {
  id: string;
  roomId: string;
  /** Short shop code, e.g., B1, DB1, W1, IC1, APP1, FN1, FR1 */
  label: string;
  name: string;
  type: CabinetType;
  /** Overall exterior width in mm (or opening width for undercounter appliance opening) */
  width: number;
  /** Total height in mm (includes toe-kick for floor cabinets; box height only for wall cabinets) */
  height: number;
  /** Carcass exterior depth in mm */
  depth: number;
  position: CabinetPosition;
  wallId?: string;
  doorConfig: DoorConfig;
  drawerStack: DrawerSlotConfig[];
  shelfCount: number;
  joineryMethod: JoineryMethod;
  leftFillerWidth?: number;
  rightFillerWidth?: number;
  /** End panel / finish treatment on exposed left or right carcass gable */
  leftEndTreatment?: ExposedEndTreatment;
  rightEndTreatment?: ExposedEndTreatment;
  /** Decorative finished back panel treatment (essential for exposed island cabinet backs!) */
  backPanelTreatment?: ExposedEndTreatment;
  /** Optional per-cabinet material / finish override labels */
  carcassMaterialNote?: string;
  frontMaterialNote?: string;
  /** Per-cabinet crown molding override (undefined inherits room crown setting; false = off, true = on) */
  crownMolding?: boolean;
  /** True when adjacent to thick natural stone ledgestone backsplash */
  adjacentToBacksplash?: boolean;
  /** True when directly next to a wall without filler (used for clearance checks) */
  againstWallSide?: 'left' | 'right' | 'both' | 'none';
  inductionConfig?: InductionCooktopConfig;
  sinkConfig?: SinkConfig;
  applianceConfig?: ApplianceCabinetConfig;
  feedingNicheConfig?: FeedingNicheConfig;
  undercounterConfig?: UndercounterApplianceConfig;
  customConfig?: CustomCabinetConfig;
  floatingShelfConfig?: FloatingShelfConfig;
  rangeHoodConfig?: RangeHoodConfig;
  lightingConfig?: CabinetLightingConfig;
  notes?: string;
}

export type IslandPanelStyle =
  | 'none'
  | 'shaker_wainscot'
  | 'vertical_v_groove'
  | 'recessed_slat'
  | 'flat_veneer';

export interface IslandDesignConfig {
  /** Decorative paneling wrapping the seating back & exposed ends of the island */
  panelStyle: IslandPanelStyle;
  /** Countertop overhang on the seating/back side of the island (mm, default 305mm / 12") */
  seatingOverhangMm: number;
  /** Optional mitered stone waterfall end on left/right island ends */
  waterfallLeft?: boolean;
  waterfallRight?: boolean;
  /** Flush decorative end posts supporting the seating overhang */
  endSupportColumns?: boolean;
}

export type RoomLayoutPreset =
  | 'single_wall'
  | 'l_shape_right'
  | 'l_shape_left'
  | 'u_shape'
  | 'galley';

export type WallPlacementZone = 'perimeter_wall' | 'freestanding_island';

export interface RoomWall {
  id: string;
  name: string;
  /** Explicit placement context: against a perimeter wall vs freestanding center island in the floor */
  zone?: WallPlacementZone;
  lengthMm: number;
  hasLedgestoneBacksplash?: boolean;
  /** Perpendicular alleyway/walkway clearance (mm) between perimeter base fronts and an island run */
  islandAisleMm?: number;
  /** Architectural windows mounted on this wall (checked for collisions against uppers & shelves) */
  windows?: RoomWindow[];
  /** Island-only decorative wrap, seating overhang & waterfall styling */
  islandDesign?: IslandDesignConfig;
}

export interface Room {
  id: string;
  projectId: string;
  name: string;
  ceilingHeightMm: number;
  /** Architectural room wall layout preset (joins perimeter walls flush at 90° with zero corner gaps!) */
  layoutPreset?: RoomLayoutPreset;
  walls: RoomWall[];
  notes?: string;
  updatedAt: number;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SketchData {
  id: string;
  roomId: string;
  strokesJson: string;
  wallsJson: string;
  calloutsJson: string;
  photosJson: string;
  updatedAt: number;
}

export interface ChecklistPartState {
  id: string;
  cabinetId: string;
  partId: string;
  cut: boolean;
  milled: boolean;
  assembled: boolean;
  updatedAt: number;
}

export interface AppSettingsRecord {
  id: 'singleton';
  shopSpecs: ShopSpecs;
  theme: 'dark' | 'light';
  geminiApiKey: string;
  githubGistToken?: string;
  githubGistId?: string;
  autoSyncEnabled?: boolean;
  lastGistSyncAt?: number;
  lastRemoteGistUpdatedAt?: string;
  activeProjectId?: string;
  activeRoomId?: string;
  updatedAt: number;
}

// --- Deterministic Cut-List & Engine Output Types ---

export type MaterialGroup =
  | 'carcass_ply'
  | 'carcass_back_thin'
  | 'drawer_box_maple'
  | 'drawer_bottom_ply'
  | 'shaker_frame_hardwood'
  | 'shaker_panel';

export type PartCategory =
  | 'carcass'
  | 'toe_kick'
  | 'drawer_box'
  | 'shaker_front'
  | 'filler_panel';

export interface EdgeBandingSides {
  /** Edge along length #1 (front edge for sides/shelves/decks) */
  length1: boolean;
  /** Edge along length #2 (back edge) */
  length2: boolean;
  /** Edge along width #1 (top/left end) */
  width1: boolean;
  /** Edge along width #2 (bottom/right end) */
  width2: boolean;
}

export interface CutPart {
  id: string;
  cabinetId: string;
  cabinetLabel: string;
  name: string;
  category: PartCategory;
  materialGroup: MaterialGroup;
  materialLabel: string;
  /** Finished cut length (grain direction if grainLocked) in mm */
  length: number;
  /** Finished cut width (cross-grain) in mm */
  width: number;
  /** Calipered thickness in mm */
  thickness: number;
  quantity: number;
  grainLocked: boolean;
  edgeBanding: EdgeBandingSides;
  /** Linear mm of edge banding per single piece */
  edgeBandingLinearMm: number;
  millingNotes: string[];
  finishTags: string[];
}

export interface BlumDrawerCalculation {
  slotId: string;
  slotIndex: number;
  label: string;
  moduleUnits32mm: number;
  frontHeight: number;
  openingWidth: number;
  openingHeight: number;
  insideWidth: number;
  /** Official Blum Inside Drawer Width deduction applied (42mm for 563H/763; 49mm for 563F) */
  insideWidthDeduction: number;
  outsideWidth: number;
  maxBoxHeight: number;
  boxDepth: number;
  slideLength: StandardBlumSlideLength;
  slideSeries: BlumSlideSeries;
  slideLabel: string;
  bottomRecess: number;
  bottomWidth: number;
  bottomDepth: number;
  rearNotchWidth: number;
  rearNotchHeight: number;
  rearHookBore: {
    diameter: number;
    depth: number;
    heightFromBottomUnderside: number;
    insetFromInsideSide: number;
  };
  /** 1-indexed drawer position counting UP from bottom of cabinet (1 = bottom drawer, 2 = 2nd from bottom, etc.) */
  drawerIndexFromBottom: number;
  /** Exact vertical mounting height to the BOTTOM EDGE of the metal Blum runner, measured UP from inside top of cabinet bottom deck (0mm for bottom drawer) */
  slideBottomFromInsideDeckMm: number;
  /** Exact vertical mounting height to the BOTTOM EDGE of the metal Blum runner, measured UP from bottom outer edge of carcass side (+18.5mm for captured bottom) */
  slideBottomFromSideBottomMm: number;
  /** Exact vertical height to the UPPER 32mm screw row (+37mm above runner bottom per Blum PDF), measured UP from inside bottom deck */
  slideScrewLineFromInsideDeckMm: number;
  /** Exact vertical height to the UPPER 32mm screw row (+37mm above runner bottom per Blum PDF), measured UP from bottom outer edge of carcass side */
  slideScrewLineFromSideBottomMm: number;
  /** Vertical drop of drawer front bottom edge below drawer box bottom (uniform across stack for crisp 3mm reveals) */
  frontDropBelowBoxBottomMm: number;
  depthExceedsCarcass: boolean;
}

export interface ShakerFrontCalculation {
  id: string;
  label: string;
  kind: 'door' | 'drawer_front' | 'false_front';
  frontWidth: number;
  frontHeight: number;
  stileLength: number;
  stileWidth: number;
  railLength: number;
  railWidth: number;
  usedNarrowRail: boolean;
  centerPanelWidth: number;
  centerPanelHeight: number;
  visiblePanelWidth: number;
  visiblePanelHeight: number;
  frameThickness: number;
  panelThickness: number;
  hasRailConflict: boolean;
}

export interface SystemHoleLayout {
  holeDiameter: number;
  frontSetback: number;
  rearSetback: number;
  pitch: number;
  verticalOffsetsFromBottomInside: number[];
}

export interface HardwareSummary {
  hingesCount: number;
  hingePlatesCount: number;
  blumSlidesByLength: Record<StandardBlumSlideLength, number>;
  blumSlideSeries: BlumSlideSeries;
  shelfPinsCount: number;
  estimatedJoineryConnectors: number;
  joineryMethod: JoineryMethod;
  totalEdgeBandingLinearMm: number;
}

export type ValidationSeverity = 'error' | 'warning' | 'info';

export interface ValidationIssue {
  id: string;
  severity: ValidationSeverity;
  code:
    | 'HINGE_OVERLAY_EXCEEDED'
    | 'SLIDE_DEPTH_EXCEEDED'
    | 'SHALLOW_DRAWER_RAIL_CONFLICT'
    | 'APPLIANCE_CUTOUT_TOO_WIDE'
    | 'APPLIANCE_CUTOUT_TOO_TALL'
    | 'DRAWER_STACK_HEIGHT_MISMATCH'
    | 'INDUCTION_CLEARANCE_LOW'
    | 'BACKSPLASH_CLEARANCE_NOTE'
    | 'MISSING_WALL_FILLER'
    | 'WALL_RUN_EXCEEDED'
    | 'CABINET_COLLISION'
    | 'WINDOW_COLLISION'
    | 'LED_GROOVE_TOO_DEEP'
    | 'NARROW_DRAWER_BOX'
    | 'DRAWER_SIDE_THICKNESS_EXCEEDED';
  cabinetId?: string;
  cabinetLabel?: string;
  message: string;
  suggestion: string;
}

export interface CabinetBuildResult {
  cabinet: Cabinet;
  hasCarcassBox: boolean;
  boxHeight: number;
  openingWidth: number;
  interiorHeight: number;
  interiorDepth: number;
  calculatedDoorOverlay: number;
  hingeOverlayExceeded: boolean;
  parts: CutPart[];
  drawers: BlumDrawerCalculation[];
  shakerFronts: ShakerFrontCalculation[];
  systemHoles: SystemHoleLayout | null;
  hardware: HardwareSummary;
  issues: ValidationIssue[];
}
