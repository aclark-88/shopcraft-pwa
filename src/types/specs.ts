import type { JoineryMethod } from './cabinet';

export type UnitSystem = 'mm' | 'in';

export type DoorStyle = 'shaker' | 'inset' | 'beaded_inset' | 'flat_panel';
export type CabinetFinishType = 'wood_grain' | 'painted';
export type WoodSpecies = 'rift_white_oak' | 'walnut' | 'natural_maple' | 'lakehouse_pine';

export type LedChannelProfile = 'standard_17x8' | 'mini_12x7' | 'corner_45';
export type LedColorTempK = 2700 | 3000 | 4000;

export type CrownMoldingStyle =
  | 'none'
  | 'shaker_fascia'
  | 'modern_cove'
  | 'traditional_stepped';

export type CountertopMaterial =
  | 'white_quartz'
  | 'calacatta_marble'
  | 'calacatta_gold_quartz'
  | 'carrara_mist_quartz'
  | 'taj_mahal_quartzite'
  | 'warm_concrete_quartz'
  | 'soapstone'
  | 'black_granite'
  | 'butcher_block_oak'
  | 'butcher_block_walnut';

export interface CountertopSpec {
  enabled: boolean;
  material: CountertopMaterial;
  /** Optional custom tint/color override (hex) when user picks a custom countertop color */
  customColorHex?: string;
  /** Slab thickness (default 38mm / 1.5" or 30mm / 3cm quartz — factors into 36" finished counter height!) */
  thicknessMm: number;
  /** Front lip overhang past carcass front (default 38mm / 1.5" = ~17mm past closed Shaker doors) */
  frontOverhangMm: number;
  /** Side overhang past open exposed base ends (default 25mm / 1") */
  sideOverhangMm: number;
  /** Optional 4" (102mm) matching stone splash curb along back walls */
  includeBackSplashCurb: boolean;
}

export const COUNTERTOP_MATERIAL_OPTIONS: {
  id: CountertopMaterial;
  category: 'quartz' | 'marble_stone' | 'wood';
  label: string;
  shortLabel: string;
  hex: string;
  veinHex: string;
  roughness: number;
}[] = [
  {
    id: 'white_quartz',
    category: 'quartz',
    label: 'Pure White Quartz',
    shortLabel: 'Pure White',
    hex: '#f5f4f0',
    veinHex: '#e2dfd7',
    roughness: 0.24,
  },
  {
    id: 'calacatta_gold_quartz',
    category: 'quartz',
    label: 'Calacatta Gold Quartz',
    shortLabel: 'Calacatta Gold',
    hex: '#f8f6f1',
    veinHex: '#c6ad86',
    roughness: 0.26,
  },
  {
    id: 'carrara_mist_quartz',
    category: 'quartz',
    label: 'Carrara Mist Quartz',
    shortLabel: 'Carrara Mist',
    hex: '#eeeff0',
    veinHex: '#b4bac2',
    roughness: 0.26,
  },
  {
    id: 'warm_concrete_quartz',
    category: 'quartz',
    label: 'Warm Concrete Quartz',
    shortLabel: 'Warm Concrete',
    hex: '#c7c1b6',
    veinHex: '#a39c90',
    roughness: 0.44,
  },
  {
    id: 'calacatta_marble',
    category: 'marble_stone',
    label: 'Honed Calacatta Marble',
    shortLabel: 'Calacatta Marble',
    hex: '#f7f6f3',
    veinHex: '#9fa3ab',
    roughness: 0.34,
  },
  {
    id: 'taj_mahal_quartzite',
    category: 'marble_stone',
    label: 'Taj Mahal Quartzite',
    shortLabel: 'Taj Mahal',
    hex: '#e9e1d2',
    veinHex: '#bda98b',
    roughness: 0.32,
  },
  {
    id: 'soapstone',
    category: 'marble_stone',
    label: 'Charcoal Soapstone',
    shortLabel: 'Soapstone',
    hex: '#383b40',
    veinHex: '#686e78',
    roughness: 0.52,
  },
  {
    id: 'black_granite',
    category: 'marble_stone',
    label: 'Honed Black Granite',
    shortLabel: 'Black Granite',
    hex: '#222428',
    veinHex: '#3f434a',
    roughness: 0.38,
  },
  {
    id: 'butcher_block_oak',
    category: 'wood',
    label: 'White Oak Butcher Block',
    shortLabel: 'White Oak Top',
    hex: '#cfa875',
    veinHex: '#a37b4b',
    roughness: 0.62,
  },
  {
    id: 'butcher_block_walnut',
    category: 'wood',
    label: 'Walnut Butcher Block',
    shortLabel: 'Walnut Top',
    hex: '#6d4c34',
    veinHex: '#4a311f',
    roughness: 0.58,
  },
];

export const ISLAND_PANEL_STYLE_OPTIONS: {
  id: 'none' | 'shaker_wainscot' | 'vertical_v_groove' | 'recessed_slat' | 'flat_veneer';
  label: string;
  shortLabel: string;
  detail: string;
}[] = [
  {
    id: 'shaker_wainscot',
    label: 'Shaker Wainscot Paneling',
    shortLabel: 'Shaker Wainscot',
    detail: 'Continuous balanced 5-piece Shaker panels across the island back & exposed ends',
  },
  {
    id: 'vertical_v_groove',
    label: 'Beaded / V-Groove Paneling',
    shortLabel: 'Beaded / V-Groove',
    detail: 'Classic lakehouse vertical V-groove beadboard wrap around the island seating side & ends',
  },
  {
    id: 'recessed_slat',
    label: 'Modern Fluted / Wood Slats',
    shortLabel: 'Wood Slats',
    detail: 'Architectural vertical slat accent paneling across the island seating back',
  },
  {
    id: 'flat_veneer',
    label: 'Seamless Flat Veneer Panel',
    shortLabel: 'Flat Veneer',
    detail: 'Clean grain-matched continuous plywood/veneer wrap',
  },
  {
    id: 'none',
    label: 'No Island Wrap',
    shortLabel: 'None',
    detail: 'Use individual cabinet backs/ends only',
  },
];

export const CROWN_MOLDING_OPTIONS: {
  id: CrownMoldingStyle;
  label: string;
  shortLabel: string;
  defaultHeightMm: number;
  projectionMm: number;
  detail: string;
}[] = [
  {
    id: 'none',
    label: 'No Crown Molding',
    shortLabel: 'None',
    defaultHeightMm: 0,
    projectionMm: 0,
    detail: 'Clean modern frameless flat-top cabinets',
  },
  {
    id: 'shaker_fascia',
    label: 'Flush Shaker Riser / Ceiling Fascia',
    shortLabel: 'Shaker Fascia',
    defaultHeightMm: 76,
    projectionMm: 22,
    detail: 'Crisp flush vertical fascia + subtle cap — #1 modern lakehouse ceiling scribe',
  },
  {
    id: 'modern_cove',
    label: '2-Piece Stepped Modern Cove',
    shortLabel: 'Modern Cove',
    defaultHeightMm: 89,
    projectionMm: 52,
    detail: '3/4" starter riser cleat (clears door swing) + clean angled cove crown',
  },
  {
    id: 'traditional_stepped',
    label: '3-Piece Traditional Crown',
    shortLabel: 'Stepped Crown',
    defaultHeightMm: 114,
    projectionMm: 72,
    detail: 'Flush starter frieze + bold projecting crown + top architectural cap',
  },
];

export const LED_CHANNEL_PROFILES: {
  id: LedChannelProfile;
  label: string;
  grooveWidthMm: number;
  grooveDepthMm: number;
  detail: string;
}[] = [
  {
    id: 'standard_17x8',
    label: 'Standard Flanged Recessed (17.5 × 8.5mm)',
    grooveWidthMm: 17.5,
    grooveDepthMm: 8.5,
    detail: 'Muzata U103 / Häfele Loox5 2043 — flanges hide router tear-out cleanly; fits 10mm COB tape + milky diffuser',
  },
  {
    id: 'mini_12x7',
    label: 'Slim Flush Recessed (12.5 × 7.5mm)',
    grooveWidthMm: 12.5,
    grooveDepthMm: 7.5,
    detail: 'Ultra-slim 8mm COB tape channel — great for shallow floating shelves & narrow interior stiles',
  },
  {
    id: 'corner_45',
    label: '45° Angled Corner Extrusion (No Dado)',
    grooveWidthMm: 0,
    grooveDepthMm: 0,
    detail: 'Surface-mounted 45° V-channel in inside rear/front corners when you want zero carcass routing',
  },
];

export const DOOR_STYLE_OPTIONS: {
  id: DoorStyle;
  label: string;
  shortLabel: string;
  detail: string;
}[] = [
  {
    id: 'shaker',
    label: '5-Piece Shaker',
    shortLabel: 'Shaker',
    detail: 'Router table tenon & groove stiles/rails + recessed panel',
  },
  {
    id: 'inset',
    label: 'Flush Inset Shaker',
    shortLabel: 'Inset',
    detail: 'Doors framed flush inside crisp surrounding stiles/rails',
  },
  {
    id: 'beaded_inset',
    label: 'Beaded Inset Shaker',
    shortLabel: 'Beaded Inset',
    detail: 'Flush inset with 1/4" quarter-round beaded opening profile',
  },
  {
    id: 'flat_panel',
    label: 'Modern Flat Slab',
    shortLabel: 'Flat Panel',
    detail: '1-piece edge-banded modern slab doors & drawer fronts',
  },
];

export const WOOD_SPECIES_OPTIONS: {
  id: WoodSpecies;
  label: string;
  frameHex: string;
  panelHex: string;
  grainHex: string;
}[] = [
  {
    id: 'rift_white_oak',
    label: 'Rift White Oak',
    frameHex: '#d5ba92',
    panelHex: '#c8ab80',
    grainHex: '#a9895b',
  },
  {
    id: 'walnut',
    label: 'Natural Walnut',
    frameHex: '#7d5b42',
    panelHex: '#6c4d36',
    grainHex: '#4b3322',
  },
  {
    id: 'natural_maple',
    label: 'Clear Hard Maple',
    frameHex: '#e6d2b0',
    panelHex: '#dbc39b',
    grainHex: '#c4a678',
  },
  {
    id: 'lakehouse_pine',
    label: 'Lakehouse Alder / Pine',
    frameHex: '#cfa36e',
    panelHex: '#c2935c',
    grainHex: '#9a6d3b',
  },
];

export const PAINT_COLOR_PRESETS: { name: string; hex: string }[] = [
  { name: 'Alabaster', hex: '#f3f1ea' },
  { name: 'Swiss Coffee', hex: '#eae5d8' },
  { name: 'Dove Gray', hex: '#d3d5d4' },
  { name: 'Warm Putty', hex: '#cfc7b9' },
  { name: 'Greige Taupe', hex: '#b5aa99' },
  { name: 'Sage Green', hex: '#869784' },
  { name: 'Evergreen Fog', hex: '#5f6f65' },
  { name: 'Forest Pine', hex: '#374c41' },
  { name: 'Slate Blue', hex: '#5e7688' },
  { name: 'Lakehouse Slate', hex: '#435869' },
  { name: 'Hale Navy', hex: '#28384a' },
  { name: 'Charcoal Iron', hex: '#2f3237' },
];

export const JOINERY_OPTIONS: {
  id: JoineryMethod;
  label: string;
  shortLabel: string;
  detail: string;
}[] = [
  {
    id: 'screw_staple',
    label: 'Screws & Crown Staples',
    shortLabel: 'Screws/Staples',
    detail: '1-5/8" cabinet screws + 18ga narrow crown staples',
  },
  {
    id: 'domino',
    label: 'Festool Domino',
    shortLabel: 'Domino',
    detail: 'DF 500 floating tenons (6×40mm / 8×40mm)',
  },
  {
    id: 'zeta_p2',
    label: 'Lamello Zeta P2',
    shortLabel: 'Lamello',
    detail: 'P-System connectors (Clamex / Tenso P-14)',
  },
];

export function formatJoineryLabel(method: JoineryMethod): string {
  return JOINERY_OPTIONS.find((o) => o.id === method)?.label ?? 'Screws & Crown Staples';
}

export function formatJoineryShort(method: JoineryMethod): string {
  return JOINERY_OPTIONS.find((o) => o.id === method)?.shortLabel ?? 'Screws/Staples';
}

export type BackPanelStyle = 'full_inset' | 'captured_nailers';

export type CarcassBottomStyle = 'sides_on_bottom' | 'between_sides';

export type ToeKickStyle = 'axilo_legs' | 'separate_ladder' | 'integrated_notched';

export type DrawerJoineryMethod = 'pocket_hole' | 'rabbet_staple' | 'butt_staple';

export type BlumSlideSeries = 'tandem_563h' | 'tandem_563f' | 'movento_763';

export type StandardSheetSize = '4x8' | '5x5';

export type StandardBlumSlideLength = 381 | 457 | 533;

export const STANDARD_BLUM_SLIDE_LENGTHS: readonly StandardBlumSlideLength[] = [
  381, // 15"
  457, // 18"
  533, // 21"
] as const;

export interface SheetDimensions {
  id: StandardSheetSize;
  label: string;
  lengthMm: number;
  widthMm: number;
}

export const SHEET_SIZES: Record<StandardSheetSize, SheetDimensions> = {
  '4x8': {
    id: '4x8',
    label: '4×8 ft (1220 × 2440 mm)',
    lengthMm: 2440,
    widthMm: 1220,
  },
  '5x5': {
    id: '5x5',
    label: '5×5 ft Baltic Birch (1525 × 1525 mm)',
    lengthMm: 1525,
    widthMm: 1525,
  },
};

export interface ShopToolItem {
  id: string;
  name: string;
  category: 'saws' | 'joinery' | 'routing' | 'mft_layout' | 'drilling_sanding' | 'dust';
  enabled: boolean;
  notes?: string;
}

export interface MaterialPricing {
  carcassPlySheetUsd: number;
  thinBackSheetUsd: number;
  drawerMapleSheetUsd: number;
  drawerBottomSheetUsd: number;
  shakerPanelSheetUsd: number;
  shakerHardwoodPerBdFtUsd: number;
  edgeBandingPerMeterUsd: number;
  blumSlidePairUsd: number;
  blumHingeWithPlateUsd: number;
  joineryConnectorEachUsd: number;
  wasteContingencyPercent: number;
}

export interface ShopSpecs {
  /** Preferred display unit (canonical math is always mm) */
  unit: UnitSystem;

  // --- Editable Material Thicknesses (Actual Calipered Values in mm) ---
  /** 3/4" nominal carcass plywood (default 18.5mm) */
  carcassThickness: number;
  /** Carcass back construction: 1/4" grooved back + 3/4" inset nailers (default) or full 3/4" inset */
  backStyle: BackPanelStyle;
  /** Carcass bottom construction for floor cabinets: bottom captured between full-height sides (default) vs sides sitting ON TOP of bottom */
  bottomStyle: CarcassBottomStyle;
  /** 1/4" back panel dado groove depth in carcass sides/bottom (default 6mm) */
  backGrooveDepthMm: number;
  /** Rear inset space behind 1/4" grooved back panel for flush 3/4" nailers (default 18.5mm / 3/4") */
  backNailerInsetMm: number;
  /** Optional extra rear scribe recess behind cabinet back/nailers (mm; 0mm flush or 10mm scribe lip) */
  backRecessMm: number;
  /** Default carcass joinery method for new cabinets (also overridable per cabinet) */
  defaultJoineryMethod: JoineryMethod;
  /** Project-wide drawer box assembly method */
  drawerJoineryMethod: DrawerJoineryMethod;
  /** Full-thickness inset back panel thickness (default 18.5mm) */
  fullBackThickness: number;
  /** 1/4" captured back panel thickness (default 6mm) */
  thinBackThickness: number;
  /** 3/4" rear nailer strip width when using captured back (default 80mm) */
  nailerStripWidth: number;
  /** 1/2" Maple drawer box sides/front/back thickness (default 12.7mm) */
  drawerBoxThickness: number;
  /** 1/4" drawer box bottom thickness (default 6mm) */
  drawerBottomThickness: number;
  /** 3/4" Shaker door/drawer front stile & rail thickness (default 19mm) */
  shakerThickness: number;
  /** Shaker door/drawer front stile width (default 63.5mm / 2.5") */
  shakerStileWidth: number;
  /** Shaker door/drawer front rail width (default 63.5mm / 2.5") */
  shakerRailWidth: number;
  /** 1/4" Shaker center panel thickness (default 6mm) */
  shakerPanelThickness: number;
  /** Router-table groove/tenon depth for Shaker cope-and-stick (default 9.5mm / 3/8") */
  shakerGrooveDepth: number;
  /** Total center panel expansion clearance per axis (default 1.5mm total = 0.75mm/side) */
  shakerPanelClearance: number;
  /** Use narrower rails on shallow top drawer fronts */
  useNarrowTopDrawerRails: boolean;
  /** Drawer fronts shorter than this threshold (mm) use narrowRailWidth (default 160mm) */
  shallowDrawerThreshold: number;
  /** Narrow rail width for shallow top drawer fronts (default 45mm) */
  narrowRailWidth: number;
  /** Edge banding thickness (default 1.0mm; editable to 0.5mm, etc.) */
  edgeBandingThickness: number;

  // --- 32mm System & Frameless Carcass Rules ---
  /** 32mm system pitch (default 32mm) */
  systemGrid: number;
  /** System hole diameter (default 5mm) */
  systemHoleDiameter: number;
  /** System hole front edge setback (default 37mm) */
  systemHoleSetback: number;
  /** Door/drawer reveal gap (default 3mm total; 1.5mm per side at cabinet edges) */
  revealGap: number;
  /** Warning threshold for Blum Clip Top Blumotion 110° full-overlay hinge (default 17.5mm) */
  maxHingeOverlay: number;
  /** Base cabinet top front/rear stretcher width (default 100mm) */
  topStretcherWidth: number;
  /** Toe-kick height (default 100mm) */
  toeKickHeight: number;
  /** Toe-kick depth setback (default 75mm) */
  toeKickDepth: number;
  /** Separate ladder base vs integrated notched sides */
  toeKickStyle: ToeKickStyle;
  /** Configurable wall-offset/scribe allowance for natural stone ledgestone backsplash (15-25mm) */
  backsplashAllowance: number;

  // --- Faux-Inset Illusion System (Frameless boxes framed flush with door faces) ---
  /** Enable Faux-Inset trim geometry (fillers, end panels & top/bottom frame rails flush with closed doors) */
  fauxInsetMode: boolean;
  /** Door bumper standoff gap behind closed doors (default 2mm — flush depth = box + door + bumper) */
  doorBumperGap: number;
  /** Flush top rail height on uppers / crown starter (default 38mm / 1.5") */
  fauxInsetUpperTopRailHeight: number;
  /** Flush bottom light/frame rail height on uppers (default 38mm / 1.5") */
  fauxInsetUpperBottomRailHeight: number;
  /** Flush top/bottom framing rail height on base & tall units (default 22mm / 7/8") */
  fauxInsetBaseRailHeight: number;

  // --- Door Style & Finish Look (Live 3D + Cut List) ---
  /** Active door & drawer front architectural profile */
  doorStyle: DoorStyle;
  /** Wood grain vs painted enamel finish */
  finishType: CabinetFinishType;
  /** Wood species when finishType === 'wood_grain' */
  woodSpecies: WoodSpecies;
  /** Paint color hex when finishType === 'painted' */
  paintColorHex: string;

  // --- Custom Recessed LED Lighting & Groove Specs ---
  /** Standard recessed aluminum extrusion channel profile */
  ledChannelProfile: LedChannelProfile;
  /** Routed dado/groove width in mm (default 17.5mm for standard flanged channel) */
  ledGrooveWidthMm: number;
  /** Routed dado/groove depth in mm (default 8.5mm — keep <= 50% of carcass thickness!) */
  ledGrooveDepthMm: number;
  /** 24V COB LED color temperature (2700K warm, 3000K architectural warm white, 4000K crisp) */
  ledColorTempK: LedColorTempK;
  /** Toggle live 3D glowing cabinet lighting preview */
  ledPreviewOn: boolean;

  // --- Architectural Crown Molding & Ceiling Scribe ---
  /** Active crown molding profile rendered along upper & tall cabinets */
  crownMoldingStyle: CrownMoldingStyle;
  /** Vertical crown + riser height above upper/tall cabinet box (mm, e.g. 76mm / 3" or 102mm / 4") */
  crownMoldingHeightMm: number;
  /** Optional subtle under-cabinet light rail valance (only when explicitly desired; off by default) */
  showUnderCabLightRail: boolean;

  // --- Architectural Countertops (36" Finished Height System) ---
  countertop: CountertopSpec;

  // --- Blum Undermount Slide Engine ---
  /** Active Blum slide series */
  blumSlideSeries: BlumSlideSeries;
  /** Enable TIP-ON BLUMOTION (expands Movento rear notch width from 50mm to 125mm) */
  tipOnBlumotion: boolean;
  /** Minimum rear clearance behind Blum slide to cabinet back (default 10mm) */
  slideRearClearance: number;

  // --- Track-Saw & Sheet Nesting ---
  /** Festool track saw blade kerf (default 2.2mm) */
  bladeKerf: number;
  /** Table saw blade kerf (default 3.2mm for 10" full kerf or 2.4mm thin kerf) */
  tableSawKerf: number;
  /** Default plywood sheet size */
  defaultSheetSize: StandardSheetSize;
  /** Factory edge trim margin per sheet edge (mm) */
  sheetTrimMargin: number;
  /** Lock grain direction during guillotine sheet nesting */
  lockGrainDirection: boolean;

  // --- Full Cabinet Shop Tool Inventory (No CNC) ---
  shopTools: ShopToolItem[];

  // --- Material & Hardware Pricing for Material Calculator ---
  pricing: MaterialPricing;
}

export interface BlumSlideSpecValues {
  series: BlumSlideSeries;
  label: string;
  /** Official Blum Inside Drawer Width (IDW) deduction from cabinet opening: 42mm (563H/763) or 49mm (563F) */
  insideWidthDeduction: number;
  /** Official Blum maximum drawer side thickness: 16mm (5/8") for 563H/763, 19mm (3/4") for 563F */
  maxSideThicknessMm: number;
  /** Official Blum minimum inside drawer width for locking devices (170mm / 6-11/16") */
  minInsideWidthMm: number;
  bottomRecess: number;
  verticalClearance: number;
  /** Measured from OUTSIDE of drawer box per Blum spec (e.g. 35mm total = 12.7mm side + 22.3mm min into captured back) */
  rearNotchWidth: number;
  rearNotchHeight: number;
  rearHookBore: {
    diameter: number;
    depth: number;
    heightFromBottomUnderside: number;
    insetFromInsideSide: number;
  };
  standardLengths: readonly StandardBlumSlideLength[];
}

export function getBlumSlideSpec(
  specs: Pick<ShopSpecs, 'blumSlideSeries' | 'tipOnBlumotion'>,
): BlumSlideSpecValues {
  const isMovento = specs.blumSlideSeries === 'movento_763';
  const is563F = specs.blumSlideSeries === 'tandem_563f';
  const rearNotchWidth = isMovento ? (specs.tipOnBlumotion ? 125 : 50) : 35;

  return {
    series: specs.blumSlideSeries,
    label: isMovento
      ? specs.tipOnBlumotion
        ? 'Blum Movento 763/769 + TIP-ON BLUMOTION'
        : 'Blum Movento 763/769'
      : is563F
        ? 'Blum Tandem 563F (5/8"–3/4" Sides)'
        : 'Blum Tandem 563H (1/2"–5/8" Sides)',
    insideWidthDeduction: is563F ? 49 : 42,
    maxSideThicknessMm: is563F ? 19 : 16,
    minInsideWidthMm: 170,
    bottomRecess: 13,
    verticalClearance: isMovento ? 23 : 21,
    rearNotchWidth,
    rearNotchHeight: 13,
    rearHookBore: {
      diameter: 6,
      depth: 10,
      heightFromBottomUnderside: 11,
      insetFromInsideSide: 7,
    },
    standardLengths: STANDARD_BLUM_SLIDE_LENGTHS,
  };
}

export const DEFAULT_SHOP_TOOLS: ShopToolItem[] = [
  {
    id: 'festool-track-saw',
    name: 'Festool Track Saw (TS 55 / TS 60) + Guide Rails + VECTURO OSC 18',
    category: 'saws',
    enabled: true,
    notes: '2.2mm kerf · Primary sheet breakdown, finish rip/crosscuts & jobsite notching/scribing',
  },
  {
    id: 'dewalt-table-saw',
    name: '10" DeWalt Jobsite Table Saw + TSO Upgraded Rip Fence + JessEm Stock Guides + BOW XTENDER',
    category: 'saws',
    enabled: true,
    notes: 'Garage repeatable narrow rips, Shaker stiles/rails, drawer box grooves & stretchers',
  },
  {
    id: 'dewalt-miter-saw',
    name: 'DeWalt DWS779 / DWS780 12" Miter Saw + Rockler Flip-Stop Fence + Inspire Dust Plate',
    category: 'saws',
    enabled: true,
    notes: 'Precision crosscutting for Shaker frames, fillers, trim & ceiling fascia',
  },
  {
    id: 'lamello-zeta-p2',
    name: 'Lamello Zeta P2 + P-System Connector Systainer (Tenso P-14 / Clamex P-14)',
    category: 'joinery',
    enabled: true,
    notes: 'Self-clamping glue joints (Tenso) & flat-pack knockdown (Clamex) frameless carcass joinery',
  },
  {
    id: 'festool-domino',
    name: 'Festool Domino DF 500 Q-Set + Pro Mount (4/5/6/8/10mm Tenons)',
    category: 'joinery',
    enabled: true,
    notes: 'Flush face-aligned end panels, fixed appliance shelves & carcass joinery',
  },
  {
    id: 'festool-of-1400',
    name: 'Festool OF 1400 EQ Plunge Router + 491469 Edge Guide + Extension Table + ToolCurve Anti-Tip',
    category: 'routing',
    enabled: true,
    notes: 'Dust-free recessed LED channel dadoes, back rabbets, template routing & LR 32 ready',
  },
  {
    id: 'dewalt-trim-router',
    name: 'DeWalt 20V Cordless Compact Trim Router',
    category: 'routing',
    enabled: true,
    notes: 'Cordless onsite flush trimming, edge-banding skim cuts, panel scribing & light profiles',
  },
  {
    id: 'dewalt-router-table',
    name: 'DeWalt DW618 2-1/4 HP Router Table + Whiteside 6009 Shaker Set + JessEm/Amana 1/2" Bits',
    category: 'routing',
    enabled: true,
    notes: '5-piece Shaker cope-and-stick rails/stiles, JessEm metric setting gauge & KM brass bushings',
  },
  {
    id: 'thickness-planer',
    name: 'DeWalt Benchtop Thickness Planer + iGaging Digital Readout (Garage)',
    category: 'routing',
    enabled: true,
    notes: 'Milling 4/4 rough hardwood to exact calipered 19mm Shaker stile/rail stock',
  },
  {
    id: 'edge-banding-kit',
    name: 'FastCap Edge Banding Suite (Quad Trimmer, Macro Flush Pliers 80487, SpeedRoller Pro + Iron)',
    category: 'routing',
    enabled: true,
    notes: 'Pre-glued wood veneer banding application & flush trimming onsite or in garage',
  },
  {
    id: 'mft3-benchdog-tso',
    name: 'Festool MFT/3 + TSO Parallel Guides (w/ Narrow Stock Pro) + Benchdog 1150mm MK2 & UJK Parf',
    category: 'mft_layout',
    enabled: true,
    notes: 'Dead-square repeatable panel crosscuts, batch rips & COMBI MAX 160mm / Pica 30402 layout',
  },
  {
    id: 'true-position-hardware-jigs',
    name: 'True Position Tools MAX Hardware & Shelf-Pin Jig + Milescraft 7300 + Kreg/RUITOOL/Rockler Jigs',
    category: 'joinery',
    enabled: true,
    notes: 'Hand-calibrated 32mm shelf pins, long pulls, 35mm Euro hinges, Blum slide & door mounting jigs',
  },
  {
    id: 'hafele-axilo-clamps',
    name: 'Hafele AXILO Leveling Foot System (Adjusting + Extension Tools) + Bessey BES8511 & WEN CL436R',
    category: 'mft_layout',
    enabled: true,
    notes: 'Laser-level base cabinets from the front without toe-kick ladders + cabinet alignment clamps',
  },
  {
    id: 'dewalt-festool-drilling',
    name: 'DeWalt 20V Drills (ATOMIC Multi-Head, DCD1007, DCF850B), 18GA Stapler, 18GA Brad & 23GA Pin Nailers',
    category: 'drilling_sanding',
    enabled: true,
    notes: 'KM Tools 15-pc metric negative-rake brad points, Rockler Forstners & Festool 3.5mm Centrotec',
  },
  {
    id: 'festool-sanding-dust',
    name: 'Festool CT 26 Dust Extractor + Rockler HEPA Extractor (+ Festool 150mm & RTS 400 Sanders)',
    category: 'dust',
    enabled: true,
    notes: 'Tool-activated HEPA dust extraction across track saw, OF 1400, Zeta P2, Domino & miter saw',
  },
];

export const DEFAULT_MATERIAL_PRICING: MaterialPricing = {
  carcassPlySheetUsd: 95,
  thinBackSheetUsd: 42,
  drawerMapleSheetUsd: 78,
  drawerBottomSheetUsd: 45,
  shakerPanelSheetUsd: 42,
  shakerHardwoodPerBdFtUsd: 8.5,
  edgeBandingPerMeterUsd: 0.65,
  blumSlidePairUsd: 38,
  blumHingeWithPlateUsd: 6.5,
  joineryConnectorEachUsd: 0.35,
  wasteContingencyPercent: 10,
};

export const DEFAULT_SHOP_SPECS: ShopSpecs = {
  unit: 'mm',

  // Materials (calipered actuals) & Project-Wide Construction Standards
  carcassThickness: 18.5,
  backStyle: 'captured_nailers',
  bottomStyle: 'between_sides',
  backGrooveDepthMm: 6,
  backNailerInsetMm: 18.5,
  backRecessMm: 0,
  defaultJoineryMethod: 'screw_staple',
  drawerJoineryMethod: 'pocket_hole',
  fullBackThickness: 18.5,
  thinBackThickness: 6,
  nailerStripWidth: 80,
  drawerBoxThickness: 12.7,
  drawerBottomThickness: 6,
  shakerThickness: 19,
  shakerStileWidth: 63.5,
  shakerRailWidth: 63.5,
  shakerPanelThickness: 6,
  shakerGrooveDepth: 9.5,
  shakerPanelClearance: 1.5,
  useNarrowTopDrawerRails: true,
  shallowDrawerThreshold: 160,
  narrowRailWidth: 45,
  edgeBandingThickness: 1.0,

  // 32mm & Frameless rules
  systemGrid: 32,
  systemHoleDiameter: 5,
  systemHoleSetback: 37,
  revealGap: 3,
  maxHingeOverlay: 17.5,
  topStretcherWidth: 100,
  toeKickHeight: 100,
  toeKickDepth: 75,
  toeKickStyle: 'separate_ladder',
  backsplashAllowance: 20,

  // Faux-Inset Illusion System (flush vertical fillers & end panels — zero fake floating door face frames!)
  fauxInsetMode: true,
  doorBumperGap: 2,
  fauxInsetUpperTopRailHeight: 0,
  fauxInsetUpperBottomRailHeight: 0,
  fauxInsetBaseRailHeight: 0,

  // Door style & finish defaults
  doorStyle: 'shaker',
  finishType: 'wood_grain',
  woodSpecies: 'rift_white_oak',
  paintColorHex: '#f3f1ea',

  // Custom recessed LED lighting & groove defaults
  ledChannelProfile: 'standard_17x8',
  ledGrooveWidthMm: 17.5,
  ledGrooveDepthMm: 8.5,
  ledColorTempK: 3000,
  ledPreviewOn: true,

  // Architectural crown molding defaults
  crownMoldingStyle: 'shaker_fascia',
  crownMoldingHeightMm: 76,
  showUnderCabLightRail: false,

  // Architectural countertop defaults (868mm base + 38mm/1.5" slab = 906mm / ~35.7"–36" NKBA standard)
  countertop: {
    enabled: true,
    material: 'calacatta_marble',
    thicknessMm: 38,
    frontOverhangMm: 38,
    sideOverhangMm: 25,
    includeBackSplashCurb: false,
  },

  // Blum slides
  blumSlideSeries: 'tandem_563h',
  tipOnBlumotion: false,
  slideRearClearance: 10,

  // Track saw & table saw
  bladeKerf: 2.2,
  tableSawKerf: 3.2,
  defaultSheetSize: '4x8',
  sheetTrimMargin: 0,
  lockGrainDirection: true,

  // Full shop tools & material calculator pricing
  shopTools: DEFAULT_SHOP_TOOLS,
  pricing: DEFAULT_MATERIAL_PRICING,
};
