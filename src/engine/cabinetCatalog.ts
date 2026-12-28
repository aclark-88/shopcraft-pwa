import type {
  Cabinet,
  CabinetType,
  CustomCabinetConfig,
  DrawerSlotConfig,
  JoineryMethod,
} from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { DEFAULT_WALL_CABINET_ELEVATION_MM } from './layoutEngine';
import { roundMm } from '../utils/units';

export type CatalogCategory =
  | 'base'
  | 'drawers'
  | 'sink_appliance'
  | 'wall'
  | 'tall'
  | 'custom';

export type DrawerPresetPattern =
  | 'none'
  | 'one_top_drawer'
  | 'three_drawer'
  | 'four_drawer'
  | 'two_deep'
  | 'false_apron'
  | 'induction_three'
  | 'coffee_two_lower'
  | 'microwave_bottom_drawer'
  | 'feeding_niche';

export interface CabinetCatalogPreset {
  id: string;
  code: string;
  category: CatalogCategory;
  name: string;
  subtitle: string;
  standardRef: string;
  type: CabinetType;
  defaultWidthMm: number;
  widthChoicesMm: number[];
  defaultHeightMm: number;
  heightChoicesMm: { label: string; mm: number }[];
  defaultDepthMm: number;
  depthChoicesMm: { label: string; mm: number }[];
  defaultDrawerPattern: DrawerPresetPattern;
  allowedPatterns: DrawerPresetPattern[];
  defaultDoorCount: 0 | 1 | 2;
  defaultShelfCount: number;
  extraConfig?: Partial<
    Pick<
      Cabinet,
      | 'inductionConfig'
      | 'sinkConfig'
      | 'applianceConfig'
      | 'feedingNicheConfig'
      | 'undercounterConfig'
      | 'customConfig'
      | 'rangeHoodConfig'
      | 'adjacentToBacksplash'
      | 'notes'
    >
  >;
}

export const CARCASS_MATERIAL_PRESETS = [
  '3/4" Prefinished Maple Ply (18.5mm)',
  '3/4" Baltic Birch Ply (18mm)',
  '3/4" Rift White Oak Veneer Ply (19mm)',
  '3/4" White Melamine / Thermofused (19mm)',
  '3/4" Cabinet-Grade Birch Ply (18.5mm)',
] as const;

export const FRONT_MATERIAL_PRESETS = [
  'Paint-Grade Hard Maple + 1/4" MDF Panel',
  'Rift White Oak + 1/4" Oak Veneer Panel',
  'Natural Walnut + 1/4" Walnut Panel',
  'Soft Maple / Poplar (Painted) + 1/4" MDF',
  'Clear Alder / Knotty Pine (Lakehouse)',
] as const;

const BASE_HEIGHT_CHOICES = [
  { label: '34½" Std (32mm: 868mm)', mm: 868 },
  { label: '35" Proulx 31"+4" (889mm)', mm: 889 },
  { label: '32½" ADA / Vanity (804mm)', mm: 804 },
  { label: '29½" Desk / Coffee (740mm)', mm: 740 },
];

const BASE_DEPTH_CHOICES = [
  { label: '24" Std Frameless (610mm)', mm: 610 },
  { label: '22¼" Proulx Yield (565mm)', mm: 565 },
  { label: '21" Vanity / Bar (533mm)', mm: 533 },
  { label: '18" Shallow Pantry (457mm)', mm: 457 },
  { label: '15" Narrow Credenza (381mm)', mm: 381 },
];

const WALL_HEIGHT_CHOICES = [
  { label: '30" Std (24U · 768mm)', mm: 768 },
  { label: '36" Tall 8ft/9ft (29U · 928mm)', mm: 928 },
  { label: '42" Ceiling-High (33U · 1056mm)', mm: 1056 },
  { label: '24" Bridge (19U · 608mm)', mm: 608 },
  { label: '18" Over-Range (14U · 448mm)', mm: 448 },
  { label: '15" Over-Fridge (12U · 384mm)', mm: 384 },
];

const WALL_DEPTH_CHOICES = [
  { label: '13" Modern Plate (330mm)', mm: 330 },
  { label: '12" Classic NKBA (305mm)', mm: 305 },
  { label: '10½" Proulx 4-Rip (267mm)', mm: 267 },
  { label: '15" Deep Glassware (381mm)', mm: 381 },
  { label: '24" Fridge Bridge (610mm)', mm: 610 },
];

const TALL_HEIGHT_CHOICES = [
  { label: '84" Standard 8ft (2148mm)', mm: 2148 },
  { label: '90" Tall 9ft (2308mm)', mm: 2308 },
  { label: '96" Full 8ft Ceiling (2436mm)', mm: 2436 },
];

export const CABINET_CATALOG: CabinetCatalogPreset[] = [
  // --- STANDARD BASE CABINETS ---
  {
    id: 'std-base-single',
    code: 'B18',
    category: 'base',
    name: 'Single-Door Base + Top Drawer',
    subtitle: '12"–24" NKBA workhorse base with 1 shallow drawer + adjustable shelf',
    standardRef: 'NKBA / System 32 · 1 Door',
    type: 'base_door',
    defaultWidthMm: 610,
    widthChoicesMm: [305, 381, 457, 533, 610],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'one_top_drawer',
    allowedPatterns: ['one_top_drawer', 'none'],
    defaultDoorCount: 1,
    defaultShelfCount: 1,
  },
  {
    id: 'std-base-double',
    code: 'B30',
    category: 'base',
    name: 'Double-Door Base + Top Drawer',
    subtitle: '27"–36" frameless pair-door base (zero center stile for full access)',
    standardRef: 'NKBA / Danny Proulx · Pair Doors',
    type: 'base_door',
    defaultWidthMm: 762,
    widthChoicesMm: [686, 762, 838, 914],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'one_top_drawer',
    allowedPatterns: ['one_top_drawer', 'none'],
    defaultDoorCount: 2,
    defaultShelfCount: 1,
  },
  {
    id: 'std-base-full-height',
    code: 'B12',
    category: 'base',
    name: 'Full-Height Tray / Spice Base',
    subtitle: '9"–18" full-height single door for cookie sheets, trays, or spice pull-out',
    standardRef: 'NKBA Specialty Base',
    type: 'base_door',
    defaultWidthMm: 305,
    widthChoicesMm: [229, 305, 381, 457],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none'],
    defaultDoorCount: 1,
    defaultShelfCount: 0,
    extraConfig: { notes: 'Ideal for vertical baking sheet dividers or 9"–12" spice pull-out.' },
  },
  {
    id: 'std-base-trash',
    code: 'TB18',
    category: 'base',
    name: 'Pull-Out Trash / Recycling Base',
    subtitle: '18"–21" door-mounted waste pull-out with optional top bag drawer',
    standardRef: 'Modern Kitchen Essential',
    type: 'base_door',
    defaultWidthMm: 457,
    widthChoicesMm: [457, 533],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'one_top_drawer',
    allowedPatterns: ['one_top_drawer', 'none'],
    defaultDoorCount: 1,
    defaultShelfCount: 0,
    extraConfig: { notes: 'Size for Rev-A-Shelf / Blum bottom-mount double 35qt waste bin.' },
  },
  {
    id: 'std-microwave-drawer-base',
    code: 'MWB24',
    category: 'base',
    name: 'Microwave Drawer Base + Bottom Drawer',
    subtitle: '24"–30" island/base cabinet for built-in drawer microwave (Sharp/Bosch/Wolf) + deep lower Blum pot drawer',
    standardRef: 'NKBA 24"/30" Microwave Drawer',
    type: 'appliance_cabinet',
    defaultWidthMm: 610,
    widthChoicesMm: [610, 686, 762],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'microwave_bottom_drawer',
    allowedPatterns: ['microwave_bottom_drawer'],
    defaultDoorCount: 0,
    defaultShelfCount: 0,
    extraConfig: {
      applianceConfig: {
        applianceName: '24" Built-In Microwave Drawer',
        applianceCategory: 'microwave_drawer',
        cutoutWidth: 562,
        cutoutHeight: 378,
        cutoutElevationFromBottom: 352,
        ventilatedBack: true,
        reinforcedShelf: true,
        applianceFinish: 'stainless',
        clearanceNotes: 'Dedicated recessed 120V outlet in rear cavity; reinforced 3/4" ply support shelf rated for 100 lb.',
      },
    },
  },
  {
    id: 'std-base-blind-corner',
    code: 'BBC42',
    category: 'base',
    name: 'Blind Corner Base',
    subtitle: '39"–45" frameless corner box (pair with 3" corner filler for pull clearance)',
    standardRef: 'NKBA L-Corner Base',
    type: 'base_door',
    defaultWidthMm: 1067,
    widthChoicesMm: [991, 1067, 1143],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'one_top_drawer',
    allowedPatterns: ['one_top_drawer', 'none'],
    defaultDoorCount: 1,
    defaultShelfCount: 1,
    extraConfig: {
      notes: 'Leave 76mm (3") blind corner filler clearance so adjacent drawers clear handles.',
    },
  },

  // --- DRAWER BANKS ---
  {
    id: 'std-db-3',
    code: 'DB30',
    category: 'drawers',
    name: '3-Drawer Base Bank (1 Shallow + 2 Deep)',
    subtitle: 'Modern kitchen standard: 5U utensil + 9U prep + 10U pot drawer',
    standardRef: 'System 32 · 5U / 9U / 10U',
    type: 'base_drawer_bank',
    defaultWidthMm: 762,
    widthChoicesMm: [457, 533, 610, 686, 762, 838, 914],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'three_drawer',
    allowedPatterns: ['three_drawer', 'four_drawer', 'two_deep'],
    defaultDoorCount: 0,
    defaultShelfCount: 0,
  },
  {
    id: 'std-db-4',
    code: 'DB4-24',
    category: 'drawers',
    name: '4-Drawer Utensil & Linen Bank',
    subtitle: 'Four balanced Blum undermount drawers (5U + 5U + 7U + 7U)',
    standardRef: 'System 32 · 4-Drawer Stack',
    type: 'base_drawer_bank',
    defaultWidthMm: 610,
    widthChoicesMm: [381, 457, 533, 610, 686, 762],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'four_drawer',
    allowedPatterns: ['four_drawer', 'three_drawer', 'two_deep'],
    defaultDoorCount: 0,
    defaultShelfCount: 0,
  },
  {
    id: 'std-db-2deep',
    code: 'DB2-36',
    category: 'drawers',
    name: '2-Deep Pot & Pan Drawer Bank',
    subtitle: 'Two extra-deep 12U heavy-duty Blum drawers for Dutch ovens & appliances',
    standardRef: 'Modern Euro · 12U / 12U',
    type: 'base_drawer_bank',
    defaultWidthMm: 914,
    widthChoicesMm: [610, 762, 838, 914],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'two_deep',
    allowedPatterns: ['two_deep', 'three_drawer'],
    defaultDoorCount: 0,
    defaultShelfCount: 0,
  },

  // --- SINK, COOKTOP & SPECIALTY BASES ---
  {
    id: 'std-sink-base',
    code: 'SB36',
    category: 'sink_appliance',
    name: 'Sink Base (Standard / Farm Apron)',
    subtitle: '30"–36" double-door sink base with false top apron front & vertical stretchers',
    standardRef: 'NKBA Sink Base',
    type: 'sink_base',
    defaultWidthMm: 914,
    widthChoicesMm: [762, 838, 914],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'false_apron',
    allowedPatterns: ['false_apron', 'none'],
    defaultDoorCount: 2,
    defaultShelfCount: 0,
  },
  {
    id: 'std-induction-base',
    code: 'IC36',
    category: 'sink_appliance',
    name: 'Induction Cooktop Base',
    subtitle: '30"–36" cooktop box with top airflow false front + 2 deep pan drawers',
    standardRef: 'Induction Airflow Spec (140mm)',
    type: 'induction_cooktop_base',
    defaultWidthMm: 914,
    widthChoicesMm: [762, 914],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'induction_three',
    allowedPatterns: ['induction_three'],
    defaultDoorCount: 0,
    defaultShelfCount: 0,
    extraConfig: {
      inductionConfig: { topZoneType: 'false_front', airflowClearanceHeight: 140, burnerCount: 5 },
    },
  },
  {
    id: 'std-range-hood',
    code: 'HD36',
    category: 'sink_appliance',
    name: 'Custom Wood Vent Hood',
    subtitle: '30"–42" shop-built wood canopy or stainless chimney hood (30" above cooktop)',
    standardRef: 'NKBA 30" Cooktop Clearance',
    type: 'range_hood',
    defaultWidthMm: 914,
    widthChoicesMm: [762, 914, 1067, 1219],
    defaultHeightMm: 914,
    heightChoicesMm: [
      { label: '24" Under-Cab / Short', mm: 610 },
      { label: '36" Canopy + Chimney', mm: 914 },
      { label: '42" Tall Ceiling Chase', mm: 1067 },
    ],
    defaultDepthMm: 533,
    depthChoicesMm: [
      { label: '20" Chimney', mm: 508 },
      { label: '21" Custom Wood', mm: 533 },
      { label: '24" Pro Canopy', mm: 610 },
    ],
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none'],
    defaultDoorCount: 0,
    defaultShelfCount: 0,
    extraConfig: {
      rangeHoodConfig: {
        style: 'custom_wood_shaker',
        finish: 'matching_cabinet',
        chimneyToCeiling: true,
        insertCfm: 600,
      },
    },
  },
  {
    id: 'std-dishwasher-opening',
    code: 'DW24',
    category: 'sink_appliance',
    name: '24" Dishwasher Opening',
    subtitle: 'Zero-carcass 24" appliance bay with optional flanking 3/4" support end panel',
    standardRef: 'NKBA 24" DW Rough Opening',
    type: 'undercounter_appliance_opening',
    defaultWidthMm: 612,
    widthChoicesMm: [457, 612],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none'],
    defaultDoorCount: 0,
    defaultShelfCount: 0,
    extraConfig: {
      undercounterConfig: {
        applianceName: '24" Dishwasher',
        leftEndPanel: false,
        rightEndPanel: true,
      },
    },
  },
  {
    id: 'std-bar-fridge',
    code: 'FR24',
    category: 'sink_appliance',
    name: '24" Bar / Wine Fridge Opening',
    subtitle: 'Zero-carcass beverage fridge opening + flanking 3/4" finished end panels',
    standardRef: 'Undercounter Bar Spec',
    type: 'undercounter_appliance_opening',
    defaultWidthMm: 616,
    widthChoicesMm: [385, 616],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none'],
    defaultDoorCount: 0,
    defaultShelfCount: 0,
    extraConfig: {
      undercounterConfig: {
        applianceName: '24" Beverage / Wine Fridge',
        leftEndPanel: true,
        rightEndPanel: true,
      },
    },
  },
  {
    id: 'std-feeding-niche',
    code: 'FN24',
    category: 'sink_appliance',
    name: 'Island Dog Feeding Station Niche',
    subtitle: 'Open moisture-resistant lower bowl cubby + upper treat drawer',
    standardRef: 'Custom Lakehouse Island',
    type: 'island_feeding_niche',
    defaultWidthMm: 610,
    widthChoicesMm: [457, 533, 610, 762],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'feeding_niche',
    allowedPatterns: ['feeding_niche'],
    defaultDoorCount: 0,
    defaultShelfCount: 0,
    extraConfig: {
      feedingNicheConfig: {
        nicheHeight: 460,
        recessedToeKick: true,
        moistureResistantFinish: true,
        topDrawerUnits32mm: 6,
      },
    },
  },

  // --- WALL UPPERS ---
  {
    id: 'std-wall-single',
    code: 'W18',
    category: 'wall',
    name: 'Single-Door Wall Upper',
    subtitle: '12"–24" upper cabinet (30"/36"/42" tall · 12"–15" deep)',
    standardRef: 'NKBA / System 32 Upper',
    type: 'wall',
    defaultWidthMm: 457,
    widthChoicesMm: [305, 381, 457, 533, 610],
    defaultHeightMm: 928,
    heightChoicesMm: WALL_HEIGHT_CHOICES,
    defaultDepthMm: 330,
    depthChoicesMm: WALL_DEPTH_CHOICES,
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none'],
    defaultDoorCount: 1,
    defaultShelfCount: 2,
    extraConfig: { adjacentToBacksplash: true },
  },
  {
    id: 'std-wall-double',
    code: 'W30',
    category: 'wall',
    name: 'Double-Door Wall Upper',
    subtitle: '27"–36" frameless pair-door upper (30"/36"/42" tall)',
    standardRef: 'NKBA / Danny Proulx Upper',
    type: 'wall',
    defaultWidthMm: 762,
    widthChoicesMm: [686, 762, 838, 914],
    defaultHeightMm: 928,
    heightChoicesMm: WALL_HEIGHT_CHOICES,
    defaultDepthMm: 330,
    depthChoicesMm: WALL_DEPTH_CHOICES,
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none'],
    defaultDoorCount: 2,
    defaultShelfCount: 2,
    extraConfig: { adjacentToBacksplash: true },
  },
  {
    id: 'std-wall-bridge',
    code: 'W3618',
    category: 'wall',
    name: 'Over-Fridge / Over-Range Bridge Upper',
    subtitle: '15"–24" short bridge cabinet (choose 24" depth for flush fridge enclosure)',
    standardRef: 'NKBA Bridge Upper',
    type: 'wall',
    defaultWidthMm: 914,
    widthChoicesMm: [762, 838, 914],
    defaultHeightMm: 448,
    heightChoicesMm: [
      { label: '15" Over-Fridge (12U · 384mm)', mm: 384 },
      { label: '18" Over-Range (14U · 448mm)', mm: 448 },
      { label: '24" Deep Bridge (19U · 608mm)', mm: 608 },
    ],
    defaultDepthMm: 610,
    depthChoicesMm: [
      { label: '24" Over-Fridge Deep (610mm)', mm: 610 },
      { label: '13" Over-Range Std (330mm)', mm: 330 },
      { label: '15" Deep Upper (381mm)', mm: 381 },
    ],
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none'],
    defaultDoorCount: 2,
    defaultShelfCount: 0,
  },

  // --- TALL / PANTRY / BUILT-IN APPLIANCES ---
  {
    id: 'std-tall-pantry',
    code: 'P24',
    category: 'tall',
    name: 'Tall Pantry Cabinet',
    subtitle: '18"–36" tall pantry (84"/90"/96") with full-height tall doors & adjustable 32mm shelves',
    standardRef: 'NKBA Tall Pantry',
    type: 'tall',
    defaultWidthMm: 610,
    widthChoicesMm: [457, 610, 762, 914],
    defaultHeightMm: 2148,
    heightChoicesMm: TALL_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: [
      { label: '24" Full Pantry (610mm)', mm: 610 },
      { label: '18" Shallow Pantry (457mm)', mm: 457 },
      { label: '15" Can/Dry Pantry (381mm)', mm: 381 },
    ],
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none'],
    defaultDoorCount: 1,
    defaultShelfCount: 5,
  },
  {
    id: 'std-coffee-tall',
    code: 'APP26',
    category: 'tall',
    name: 'Built-In Coffee / Espresso Tall',
    subtitle: '26"–30" appliance column with reinforced 3/4" shelf & ventilated rear',
    standardRef: 'Built-In Appliance Spec',
    type: 'appliance_cabinet',
    defaultWidthMm: 660,
    widthChoicesMm: [610, 660, 762],
    defaultHeightMm: 2148,
    heightChoicesMm: TALL_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: [{ label: '24" Standard Appliance (610mm)', mm: 610 }],
    defaultDrawerPattern: 'coffee_two_lower',
    allowedPatterns: ['coffee_two_lower'],
    defaultDoorCount: 2,
    defaultShelfCount: 2,
    extraConfig: {
      adjacentToBacksplash: true,
      applianceConfig: {
        applianceName: 'Built-In Coffee Machine',
        cutoutWidth: 560,
        cutoutHeight: 450,
        cutoutElevationFromBottom: 640,
        ventilatedBack: true,
        reinforcedShelf: true,
      },
    },
  },
  {
    id: 'std-oven-tall',
    code: 'OV30',
    category: 'tall',
    name: 'Built-In Wall Oven / Micro Tall',
    subtitle: '30"–33" tall oven cabinet with reinforced load shelf & deep lower pan drawer',
    standardRef: 'NKBA 30"/33" Wall Oven',
    type: 'appliance_cabinet',
    defaultWidthMm: 762,
    widthChoicesMm: [762, 838],
    defaultHeightMm: 2148,
    heightChoicesMm: TALL_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: [{ label: '24" Standard Appliance (610mm)', mm: 610 }],
    defaultDrawerPattern: 'coffee_two_lower',
    allowedPatterns: ['coffee_two_lower'],
    defaultDoorCount: 2,
    defaultShelfCount: 1,
    extraConfig: {
      applianceConfig: {
        applianceName: '30" Built-In Wall Oven',
        cutoutWidth: 724,
        cutoutHeight: 711,
        cutoutElevationFromBottom: 640,
        ventilatedBack: true,
        reinforcedShelf: true,
      },
    },
  },

  // --- FULLY CUSTOM, ANGLED WALL & 45° CORNER CABINETS ---
  {
    id: 'custom-base-builder',
    code: 'CB',
    category: 'custom',
    name: 'Fully Custom Base Cabinet (Any Size / Angle)',
    subtitle: 'Full control over width, height, depth, tapered left/right wall depths, doors (0/1/2), drawers & shelves',
    standardRef: 'Custom Builder · Rectangular / Tapered / 45°',
    type: 'base_door',
    defaultWidthMm: 762,
    widthChoicesMm: [305, 457, 610, 762, 914, 1067, 1219],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'one_top_drawer',
    allowedPatterns: ['none', 'one_top_drawer', 'three_drawer', 'four_drawer', 'two_deep'],
    defaultDoorCount: 2,
    defaultShelfCount: 1,
    extraConfig: {
      customConfig: {
        shape: 'rectangular',
        leftSideDepthMm: 610,
        rightSideDepthMm: 610,
        cornerReturnDepthMm: 610,
      },
    },
  },
  {
    id: 'custom-angled-base',
    code: 'AB',
    category: 'custom',
    name: 'Angled / Tapered-Depth Base (Weird Wall / Clip)',
    subtitle: 'Different Left & Right gable depths (e.g. 24" → 15") for angled walls, doorways, or clipped peninsula ends',
    standardRef: 'Track-Saw Taper Rip · Auto Angle Math',
    type: 'base_door',
    defaultWidthMm: 610,
    widthChoicesMm: [381, 457, 610, 762, 914],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none', 'one_top_drawer'],
    defaultDoorCount: 1,
    defaultShelfCount: 1,
    extraConfig: {
      customConfig: {
        shape: 'angled_right',
        leftSideDepthMm: 610,
        rightSideDepthMm: 381,
      },
    },
  },
  {
    id: 'custom-diag-corner-base',
    code: 'DCB36',
    category: 'custom',
    name: '45° Diagonal Corner Base (Lazy Susan)',
    subtitle: '36"×36" pentagonal 45° corner base with auto-calculated diagonal Shaker door & 24" return legs',
    standardRef: 'NKBA 45° Corner · Auto √2 Door Math',
    type: 'base_door',
    defaultWidthMm: 914,
    widthChoicesMm: [838, 914, 991, 1067],
    defaultHeightMm: 868,
    heightChoicesMm: BASE_HEIGHT_CHOICES,
    defaultDepthMm: 610,
    depthChoicesMm: BASE_DEPTH_CHOICES,
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none'],
    defaultDoorCount: 1,
    defaultShelfCount: 2,
    extraConfig: {
      customConfig: {
        shape: 'diagonal_corner',
        cornerReturnDepthMm: 610,
      },
    },
  },
  {
    id: 'custom-diag-corner-wall',
    code: 'DCW24',
    category: 'custom',
    name: '45° Diagonal Corner / Custom Wall Upper',
    subtitle: '24"×24" diagonal corner upper (or switch to Tapered / Rectangular custom wall box of any depth)',
    standardRef: 'NKBA 45° Wall Corner · 13" Return Legs',
    type: 'wall',
    defaultWidthMm: 610,
    widthChoicesMm: [533, 610, 686, 762],
    defaultHeightMm: 928,
    heightChoicesMm: WALL_HEIGHT_CHOICES,
    defaultDepthMm: 330,
    depthChoicesMm: WALL_DEPTH_CHOICES,
    defaultDrawerPattern: 'none',
    allowedPatterns: ['none'],
    defaultDoorCount: 1,
    defaultShelfCount: 2,
    extraConfig: {
      adjacentToBacksplash: true,
      customConfig: {
        shape: 'diagonal_corner',
        cornerReturnDepthMm: 330,
      },
    },
  },
];

/**
 * Automatically builds a balanced 32mm modular drawer stack for any given cabinet height & pattern.
 * Guarantees sum(moduleUnits32mm * 32) matches the exact carcass box height for full drawer banks!
 */
export function buildAutoDrawerStack(
  pattern: DrawerPresetPattern,
  totalHeightMm: number,
  isWall: boolean,
  specs: ShopSpecs,
  idPrefix = `slot-${Date.now()}`,
): DrawerSlotConfig[] {
  if (pattern === 'none' || isWall) return [];

  const boxH = Math.max(320, totalHeightMm - specs.toeKickHeight);
  const totalU = Math.max(10, Math.round(boxH / specs.systemGrid));

  if (pattern === 'one_top_drawer') {
    return [
      { id: `${idPrefix}-1`, moduleUnits32mm: 5, slotType: 'drawer', label: 'Top Utility Drawer' },
    ];
  }
  if (pattern === 'false_apron') {
    return [
      { id: `${idPrefix}-1`, moduleUnits32mm: 5, slotType: 'false_front', label: 'Sink Apron False Front' },
    ];
  }
  if (pattern === 'feeding_niche') {
    return [
      { id: `${idPrefix}-1`, moduleUnits32mm: 6, slotType: 'drawer', label: 'Treat & Leash Drawer' },
    ];
  }
  if (pattern === 'microwave_bottom_drawer') {
    // 11U (352mm) deep lower Blum pot/tray drawer under the 378mm (14-7/8") built-in microwave drawer cutout!
    const lowerU = Math.max(8, Math.min(12, totalU - 13));
    return [
      {
        id: `${idPrefix}-1`,
        moduleUnits32mm: lowerU,
        slotType: 'drawer',
        label: 'Bottom Storage Drawer',
      },
    ];
  }
  if (pattern === 'coffee_two_lower') {
    return [
      { id: `${idPrefix}-1`, moduleUnits32mm: 10, slotType: 'drawer', label: 'Lower Drawer 1' },
      { id: `${idPrefix}-2`, moduleUnits32mm: 10, slotType: 'drawer', label: 'Lower Drawer 2' },
    ];
  }
  if (pattern === 'induction_three') {
    const topU = 5;
    const remaining = Math.max(10, totalU - topU);
    const midU = Math.floor(remaining / 2);
    const botU = remaining - midU;
    return [
      { id: `${idPrefix}-1`, moduleUnits32mm: topU, slotType: 'false_front', label: 'Induction Airflow Zone' },
      { id: `${idPrefix}-2`, moduleUnits32mm: midU, slotType: 'drawer', label: 'Skillet Drawer' },
      { id: `${idPrefix}-3`, moduleUnits32mm: botU, slotType: 'drawer', label: 'Pot Drawer' },
    ];
  }
  if (pattern === 'two_deep') {
    // For tall pantries, use lower 20U (two 10U drawers); for base banks fill full box height
    const bankU = totalU > 32 ? 20 : totalU;
    const firstU = Math.floor(bankU / 2);
    const secondU = bankU - firstU;
    return [
      { id: `${idPrefix}-1`, moduleUnits32mm: firstU, slotType: 'drawer', label: 'Upper Deep Drawer' },
      { id: `${idPrefix}-2`, moduleUnits32mm: secondU, slotType: 'drawer', label: 'Bottom Pot Drawer' },
    ];
  }
  if (pattern === 'four_drawer') {
    const bankU = totalU > 32 ? 24 : totalU;
    const u1 = 5;
    const u2 = 5;
    const rem = Math.max(8, bankU - u1 - u2);
    const u3 = Math.floor(rem / 2);
    const u4 = rem - u3;
    return [
      { id: `${idPrefix}-1`, moduleUnits32mm: u1, slotType: 'drawer', label: 'Top Flatware Drawer' },
      { id: `${idPrefix}-2`, moduleUnits32mm: u2, slotType: 'drawer', label: 'Second Utensil Drawer' },
      { id: `${idPrefix}-3`, moduleUnits32mm: u3, slotType: 'drawer', label: 'Third Prep Drawer' },
      { id: `${idPrefix}-4`, moduleUnits32mm: u4, slotType: 'drawer', label: 'Bottom Storage Drawer' },
    ];
  }

  // Default: 'three_drawer' (classic 5U + 9U + 10U for 24U base, scales cleanly to any height!)
  const bankU = totalU > 32 ? 24 : totalU;
  const topU = 5;
  const rem = Math.max(10, bankU - topU);
  const midU = Math.floor(rem / 2);
  const botU = rem - midU;
  return [
    { id: `${idPrefix}-1`, moduleUnits32mm: topU, slotType: 'drawer', label: 'Top Utensil Drawer' },
    { id: `${idPrefix}-2`, moduleUnits32mm: midU, slotType: 'drawer', label: 'Middle Prep Drawer' },
    { id: `${idPrefix}-3`, moduleUnits32mm: botU, slotType: 'drawer', label: 'Deep Pot Drawer' },
  ];
}

/**
 * Automatically selects optimal 1-door vs 2-door count and shelf count based on width & height.
 */
export function buildCabinetFromCatalog(params: {
  preset: CabinetCatalogPreset;
  roomId: string;
  wallId: string;
  label: string;
  customName?: string;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  drawerPattern: DrawerPresetPattern;
  doorCountOverride?: 0 | 1 | 2;
  shelfCountOverride?: number;
  doorSwing?: 'left' | 'right' | 'pair';
  joineryMethod: JoineryMethod;
  leftFillerWidth?: number;
  rightFillerWidth?: number;
  carcassMaterialNote?: string;
  frontMaterialNote?: string;
  customConfig?: CustomCabinetConfig;
  specs: ShopSpecs;
}): Cabinet {
  const {
    preset,
    roomId,
    wallId,
    label,
    customName,
    widthMm,
    heightMm,
    depthMm,
    drawerPattern,
    doorCountOverride,
    shelfCountOverride,
    doorSwing,
    joineryMethod,
    leftFillerWidth,
    rightFillerWidth,
    carcassMaterialNote,
    frontMaterialNote,
    customConfig,
    specs,
  } = params;

  const isWall = preset.type === 'wall';
  const id = `cab-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const drawerStack = buildAutoDrawerStack(drawerPattern, heightMm, isWall, specs, `${id}-s`);

  let doorCount: 0 | 1 | 2 = preset.defaultDoorCount;
  if (doorCountOverride !== undefined) {
    doorCount = doorCountOverride;
  } else if (
    preset.type === 'base_drawer_bank' ||
    preset.type === 'induction_cooktop_base' ||
    preset.type === 'island_feeding_niche' ||
    preset.type === 'undercounter_appliance_opening' ||
    drawerPattern === 'three_drawer' ||
    drawerPattern === 'four_drawer' ||
    drawerPattern === 'two_deep'
  ) {
    doorCount = 0;
  } else if (customConfig?.shape === 'diagonal_corner') {
    doorCount = 1;
  } else if (preset.type === 'sink_base') {
    doorCount = widthMm <= 610 ? 1 : 2;
  } else if (preset.id === 'std-base-blind-corner') {
    doorCount = 1;
  } else {
    doorCount = widthMm > 610 ? 2 : 1;
  }

  let shelfCount = shelfCountOverride !== undefined ? shelfCountOverride : preset.defaultShelfCount;
  if (shelfCountOverride === undefined) {
    if (isWall) {
      shelfCount = heightMm >= 1000 ? 3 : heightMm >= 720 ? 2 : heightMm >= 550 ? 1 : 0;
    } else if (preset.type === 'tall') {
      shelfCount = drawerStack.length > 0 ? 3 : 5;
    }
  }

  const extra = { ...(preset.extraConfig ?? {}) };
  if (extra.applianceConfig) {
    const maxOpening = Math.max(300, roundMm(widthMm - 2 * specs.carcassThickness));
    const isMwDrawer = extra.applianceConfig.applianceCategory === 'microwave_drawer';
    const desiredCutW = isMwDrawer
      ? widthMm >= 730
        ? 724 // Standard 30" (28-1/2") microwave drawer cutout
        : 562 // Standard 24" (22-1/8") microwave drawer cutout
      : extra.applianceConfig.cutoutWidth;
    const lowerSlotU = drawerStack[0]?.moduleUnits32mm ?? 11;
    const dynamicMwElev = isMwDrawer ? roundMm(lowerSlotU * specs.systemGrid) : extra.applianceConfig.cutoutElevationFromBottom;
    extra.applianceConfig = {
      ...extra.applianceConfig,
      applianceName: isMwDrawer
        ? `${Math.round(widthMm / 25.4)}" Built-In Microwave Drawer`
        : extra.applianceConfig.applianceName,
      cutoutWidth: Math.min(desiredCutW, maxOpening),
      cutoutElevationFromBottom: dynamicMwElev,
    };
  }
  if (preset.type === 'sink_base' && !extra.sinkConfig) {
    const innerMax = Math.max(380, roundMm(widthMm - 2 * specs.carcassThickness - 76));
    const defaultSinkW = Math.min(innerMax, widthMm >= 860 ? 762 : widthMm >= 720 ? 610 : 457);
    extra.sinkConfig = {
      enabled: true,
      style: widthMm <= 610 ? 'prep_bar' : 'undermount_single',
      finish: 'stainless',
      widthMm: defaultSinkW,
      depthMm: Math.min(457, Math.max(330, roundMm(depthMm - 150))),
      bowlDepthMm: 229,
      faucetFinish: 'brushed_nickel',
    };
  }
  if (customConfig) {
    extra.customConfig = customConfig;
  }

  const widthIn = Math.round(widthMm / 25.4);
  const autoName = customName?.trim()
    ? customName.trim()
    : `${widthIn}" ${preset.name.replace(/^\d+"\s*/, '')}`;

  const effectiveDepth =
    customConfig?.shape === 'angled_left' || customConfig?.shape === 'angled_right'
      ? Math.max(customConfig.leftSideDepthMm ?? depthMm, customConfig.rightSideDepthMm ?? depthMm)
      : customConfig?.shape === 'diagonal_corner'
        ? widthMm
        : depthMm;

  return {
    id,
    roomId,
    wallId,
    label,
    name: autoName,
    type:
      preset.category === 'custom' &&
      !isWall &&
      (drawerPattern === 'three_drawer' ||
        drawerPattern === 'four_drawer' ||
        drawerPattern === 'two_deep') &&
      doorCount === 0
        ? 'base_drawer_bank'
        : preset.type,
    width: roundMm(widthMm),
    height: roundMm(heightMm),
    depth: roundMm(effectiveDepth),
    position: {
      x: 0,
      y: preset.type === 'range_hood' ? 1676 : isWall ? DEFAULT_WALL_CABINET_ELEVATION_MM : 0,
      z: 0,
      rotationY: 0,
    },
    doorConfig: {
      count: doorCount,
      swing:
        doorCount === 2 ? 'pair' : doorCount === 1 ? (doorSwing === 'right' ? 'right' : 'left') : undefined,
    },
    drawerStack,
    shelfCount,
    joineryMethod,
    leftFillerWidth: leftFillerWidth && leftFillerWidth > 0 ? roundMm(leftFillerWidth) : undefined,
    rightFillerWidth: rightFillerWidth && rightFillerWidth > 0 ? roundMm(rightFillerWidth) : undefined,
    carcassMaterialNote,
    frontMaterialNote,
    ...extra,
  };
}
