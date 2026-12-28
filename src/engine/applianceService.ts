import { callGeminiResilient, extractJsonFromText } from './geminiService';
import type {
  ApplianceCategory,
  AppliancePanelLayout,
  Cabinet,
  JoineryMethod,
} from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { roundMm } from '../utils/units';

export interface ApplianceSpecPreset {
  id: string;
  name: string;
  brandModel: string;
  category: ApplianceCategory;
  /** 'opening' = zero-carcass appliance bay (DW, Fridge, Wine, Range); 'cabinet_cutout' = tall/base cabinet with built-in cutout */
  installMode: 'opening' | 'cabinet_cutout';
  overallWidthMm: number;
  overallHeightMm: number;
  overallDepthMm: number;
  cutoutWidthMm?: number;
  cutoutHeightMm?: number;
  cutoutElevationMm?: number;
  panelReadyDefault: boolean;
  defaultPanelLayout: AppliancePanelLayout;
  defaultFinish: 'stainless' | 'black_stainless' | 'matte_black';
  clearanceNotes: string;
  sourceUrl?: string;
}

/**
 * Curated offline-ready library of standard North American kitchen & bar appliances
 * (real manufacturer cutout dimensions — works 100% offline in the garage).
 */
export const CURATED_APPLIANCE_PRESETS: ApplianceSpecPreset[] = [
  {
    id: 'app-bosch-dw-panel',
    name: '24" Panel-Ready Dishwasher',
    brandModel: 'Bosch 800 Series SHV78CM3N',
    category: 'dishwasher',
    installMode: 'opening',
    overallWidthMm: 610, // 24"
    overallHeightMm: 868, // 34.2" under counter
    overallDepthMm: 610,
    panelReadyDefault: true,
    defaultPanelLayout: 'single',
    defaultFinish: 'stainless',
    clearanceNotes: '24" rough opening (min 23-5/8"). Custom panel mounts to Bosch hidden door brackets.',
  },
  {
    id: 'app-subzero-36-french',
    name: '36" Integrated French-Door Fridge',
    brandModel: 'Sub-Zero / Thermador 36" Flush Integrated',
    category: 'refrigerator',
    installMode: 'opening',
    overallWidthMm: 914, // 36"
    overallHeightMm: 2134, // 84"
    overallDepthMm: 635, // 25" flush inset depth
    panelReadyDefault: true,
    defaultPanelLayout: 'french_door',
    defaultFinish: 'stainless',
    clearanceNotes: '36" W × 84" H × 25" D flush opening. Includes 2 upper French-door panels + 1 bottom freezer drawer panel.',
  },
  {
    id: 'app-column-30-fridge',
    name: '30" Integrated Fridge / Freezer Column',
    brandModel: 'Thermador / Miele 30" Freedom Column',
    category: 'refrigerator',
    installMode: 'opening',
    overallWidthMm: 762, // 30"
    overallHeightMm: 2134, // 84"
    overallDepthMm: 635,
    panelReadyDefault: true,
    defaultPanelLayout: 'single',
    defaultFinish: 'stainless',
    clearanceNotes: '30" W × 84" H flush niche. Single full-height integrated door panel.',
  },
  {
    id: 'app-wine-24',
    name: '24" Undercounter Wine / Beverage Fridge',
    brandModel: 'Sub-Zero / Zephyr 24" Undercounter',
    category: 'wine_fridge',
    installMode: 'opening',
    overallWidthMm: 616, // 24-1/4"
    overallHeightMm: 868,
    overallDepthMm: 610,
    panelReadyDefault: true,
    defaultPanelLayout: 'single',
    defaultFinish: 'black_stainless',
    clearanceNotes: 'Front-venting grille at toe-kick. Toggle Panel-Ready ON for matching frame door or OFF for glass front.',
  },
  {
    id: 'app-36-induction-cooktop',
    name: '36" Induction Cooktop + 3-Drawer Base',
    brandModel: 'Bosch Benchmark NITP660UC / Wolf CI36560',
    category: 'cooktop',
    installMode: 'cabinet_cutout',
    overallWidthMm: 914, // 36"
    overallHeightMm: 868,
    overallDepthMm: 610,
    cutoutWidthMm: 886,
    cutoutHeightMm: 140,
    panelReadyDefault: false,
    defaultPanelLayout: 'single',
    defaultFinish: 'matte_black',
    clearanceNotes: 'Flush 5-zone black glass induction cooktop over custom 3-drawer base (top false/shallow airflow zone + 2 deep pot drawers).',
  },
  {
    id: 'app-30-induction-cooktop',
    name: '30" Induction Cooktop + 3-Drawer Base',
    brandModel: 'Bosch 800 NIT8060UC / Café CHP9030',
    category: 'cooktop',
    installMode: 'cabinet_cutout',
    overallWidthMm: 762, // 30"
    overallHeightMm: 868,
    overallDepthMm: 610,
    cutoutWidthMm: 733,
    cutoutHeightMm: 140,
    panelReadyDefault: false,
    defaultPanelLayout: 'single',
    defaultFinish: 'matte_black',
    clearanceNotes: '4-zone flush black glass induction cooktop over custom 30" base with underside airflow clearance.',
  },
  {
    id: 'app-36-wood-hood',
    name: '36" Custom Wood Shaker Range Vent Hood',
    brandModel: 'Shop-Built Wood Canopy + 600 CFM Liner Insert',
    category: 'range_hood',
    installMode: 'opening',
    overallWidthMm: 914, // 36"
    overallHeightMm: 914, // 36" canopy + chimney to ceiling
    overallDepthMm: 533, // 21"
    panelReadyDefault: true,
    defaultPanelLayout: 'single',
    defaultFinish: 'stainless',
    clearanceNotes: 'Mounts 30" above cooktop (66" off floor). Drag & drop to snap dead-center over induction cooktop or range.',
  },
  {
    id: 'app-36-stainless-hood',
    name: '36" Stainless Wall-Mount Chimney Vent Hood',
    brandModel: 'Zephyr / Bosch 800 Series 36" Chimney Hood',
    category: 'range_hood',
    installMode: 'opening',
    overallWidthMm: 914, // 36"
    overallHeightMm: 914,
    overallDepthMm: 508, // 20"
    panelReadyDefault: false,
    defaultPanelLayout: 'single',
    defaultFinish: 'stainless',
    clearanceNotes: 'Brushed stainless canopy + telescoping chimney flue. Mounts 30" above cooking surface (66" off floor).',
  },
  {
    id: 'app-36-range',
    name: '36" Induction / Pro Slide-In Range',
    brandModel: 'Bosch / Wolf / Café 36" Slide-In Range',
    category: 'range',
    installMode: 'opening',
    overallWidthMm: 918, // 36-1/8"
    overallHeightMm: 914, // 36"
    overallDepthMm: 660,
    panelReadyDefault: false,
    defaultPanelLayout: 'single',
    defaultFinish: 'stainless',
    clearanceNotes: '36-1/8" clear opening between flanking base cabinets; 240V 50A dedicated outlet recessed behind range.',
  },
  {
    id: 'app-drawer-fridge-24',
    name: '24" Double-Drawer Undercounter Fridge',
    brandModel: 'Sub-Zero / Fisher & Paykel 24" Drawers',
    category: 'wine_fridge',
    installMode: 'opening',
    overallWidthMm: 610,
    overallHeightMm: 868,
    overallDepthMm: 610,
    panelReadyDefault: true,
    defaultPanelLayout: 'drawer_split',
    defaultFinish: 'stainless',
    clearanceNotes: 'Two custom drawer fronts matching adjacent base drawer bank reveal lines.',
  },
  {
    id: 'app-miele-coffee',
    name: 'Built-In Coffee / Espresso Machine Tall',
    brandModel: 'Miele CVA 7845 / Bosch BCM8450UC',
    category: 'coffee_machine',
    installMode: 'cabinet_cutout',
    overallWidthMm: 660, // 26" tall housing
    overallHeightMm: 2148,
    overallDepthMm: 610,
    cutoutWidthMm: 560,
    cutoutHeightMm: 450,
    cutoutElevationMm: 640,
    panelReadyDefault: false,
    defaultPanelLayout: 'single',
    defaultFinish: 'matte_black',
    clearanceNotes: '22-1/16" (560mm) W × 17-3/4" (450mm) H cutout; ventilated open rear for water line & 120V plug.',
  },
  {
    id: 'app-wall-oven-30',
    name: '30" Built-In Single Wall Oven Tall',
    brandModel: 'Bosch 800 / Café 30" Wall Oven',
    category: 'wall_oven',
    installMode: 'cabinet_cutout',
    overallWidthMm: 762, // 30"
    overallHeightMm: 2148,
    overallDepthMm: 610,
    cutoutWidthMm: 724, // 28.5"
    cutoutHeightMm: 711, // 28"
    cutoutElevationMm: 640,
    panelReadyDefault: false,
    defaultPanelLayout: 'single',
    defaultFinish: 'stainless',
    clearanceNotes: 'Reinforced 3/4" load-bearing support shelf rated 200+ lbs + ventilated rear.',
  },
  {
    id: 'app-micro-drawer-24',
    name: '24" Built-In Microwave Drawer Base',
    brandModel: 'Sharp SMD2470AS / Bosch HMD8451UC',
    category: 'microwave_drawer',
    installMode: 'cabinet_cutout',
    overallWidthMm: 686, // 27" base housing for 24" drawer
    overallHeightMm: 868,
    overallDepthMm: 610,
    cutoutWidthMm: 562, // 22-1/8"
    cutoutHeightMm: 376, // 14-13/16"
    cutoutElevationMm: 360,
    panelReadyDefault: false,
    defaultPanelLayout: 'single',
    defaultFinish: 'stainless',
    clearanceNotes: 'Flush mount microwave drawer in island or base run with 120V outlet in adjacent cabinet.',
  },
];

export interface FetchedApplianceSpec {
  name: string;
  brandModel: string;
  category: ApplianceCategory;
  installMode: 'opening' | 'cabinet_cutout';
  overallWidthMm: number;
  overallHeightMm: number;
  overallDepthMm: number;
  cutoutWidthMm?: number;
  cutoutHeightMm?: number;
  panelReadyCapable: boolean;
  recommendedPanelLayout: AppliancePanelLayout;
  clearanceNotes: string;
  sourceUrl?: string;
  sourceMethod: 'gemini_live_search' | 'offline_url_parser';
}

/**
 * Smart offline fallback parser when user pastes a Home Depot / Lowe's / manufacturer URL
 * or model query without a Gemini key or while offline in the shop.
 */
export function parseApplianceOfflineFallback(queryOrUrl: string): FetchedApplianceSpec {
  const lower = queryOrUrl.toLowerCase();
  const isUrl = /^https?:\/\//i.test(queryOrUrl.trim());

  // Detect inch width from URL slug or text (e.g., "24-in", "36 in.", "30-inch", "42\"")
  const widthMatch = lower.match(/\b(15|18|24|27|30|33|36|42|48)[\s-]*(in\b|inch|")/);
  const detectedInches = widthMatch ? Number(widthMatch[1]) : null;

  let category: ApplianceCategory = 'other';
  let installMode: 'opening' | 'cabinet_cutout' = 'opening';
  const inchesToStandardMm = (inches: number) => Math.round(inches * 25.4);
  let widthMm = detectedInches ? inchesToStandardMm(detectedInches) : 610;
  let heightMm = 868;
  let depthMm = 610;
  let panelReady = lower.includes('panel') || lower.includes('integrated') || lower.includes('custom');
  let panelLayout: AppliancePanelLayout = 'single';
  let label = 'Custom Appliance';

  if (lower.includes('dishwasher') || lower.includes('shv') || lower.includes('dw')) {
    category = 'dishwasher';
    widthMm = detectedInches ? inchesToStandardMm(detectedInches) : 610;
    heightMm = 868;
    depthMm = 610;
    label = `${detectedInches ?? 24}" Dishwasher`;
  } else if (lower.includes('refrigerator') || lower.includes('fridge') || lower.includes('freezer')) {
    if (lower.includes('wine') || lower.includes('beverage') || lower.includes('undercounter') || lower.includes('bar')) {
      category = 'wine_fridge';
      widthMm = detectedInches ? inchesToStandardMm(detectedInches) : 616;
      heightMm = 868;
      depthMm = 610;
      label = `${detectedInches ?? 24}" Beverage / Wine Fridge`;
    } else {
      category = 'refrigerator';
      widthMm = detectedInches ? inchesToStandardMm(detectedInches) : 914;
      heightMm = 2134;
      depthMm = 635;
      panelLayout = lower.includes('french') || widthMm >= 850 ? 'french_door' : 'single';
      label = `${detectedInches ?? 36}" Refrigerator`;
    }
  } else if (lower.includes('wine') || lower.includes('beverage')) {
    category = 'wine_fridge';
    widthMm = detectedInches ? inchesToStandardMm(detectedInches) : 616;
    heightMm = 868;
    depthMm = 610;
    label = `${detectedInches ?? 24}" Wine / Beverage Cooler`;
  } else if (lower.includes('coffee') || lower.includes('espresso') || lower.includes('cva')) {
    category = 'coffee_machine';
    installMode = 'cabinet_cutout';
    widthMm = 660;
    heightMm = 2148;
    depthMm = 610;
    label = 'Built-In Coffee Machine';
  } else if (lower.includes('wall-oven') || lower.includes('wall oven') || lower.includes('oven')) {
    category = 'wall_oven';
    installMode = 'cabinet_cutout';
    widthMm = detectedInches ? inchesToStandardMm(detectedInches) : 762;
    heightMm = 2148;
    depthMm = 610;
    label = `${detectedInches ?? 30}" Built-In Wall Oven`;
  } else if (lower.includes('microwave')) {
    category = 'microwave_drawer';
    installMode = 'cabinet_cutout';
    widthMm = detectedInches ? inchesToStandardMm(detectedInches + 3) : 686;
    heightMm = 868;
    depthMm = 610;
    label = `${detectedInches ?? 24}" Microwave Drawer`;
  } else if (lower.includes('range') || lower.includes('stove')) {
    category = 'range';
    widthMm = detectedInches ? inchesToStandardMm(detectedInches) : 914;
    heightMm = 914;
    depthMm = 660;
    label = `${detectedInches ?? 36}" Slide-In Range`;
  } else if (lower.includes('cooktop') || lower.includes('induction')) {
    category = 'cooktop';
    widthMm = detectedInches ? inchesToStandardMm(detectedInches) : 914;
    heightMm = 868;
    depthMm = 610;
    label = `${detectedInches ?? 36}" Induction Cooktop`;
  }

  return {
    name: label,
    brandModel: isUrl ? 'Parsed from product link (verify exact spec sheet)' : queryOrUrl.trim().slice(0, 60),
    category,
    installMode,
    overallWidthMm: widthMm,
    overallHeightMm: heightMm,
    overallDepthMm: depthMm,
    cutoutWidthMm: installMode === 'cabinet_cutout' ? roundMm(widthMm - 40) : undefined,
    cutoutHeightMm: installMode === 'cabinet_cutout' ? (category === 'coffee_machine' ? 450 : 711) : undefined,
    panelReadyCapable: panelReady,
    recommendedPanelLayout: panelLayout,
    clearanceNotes:
      'Parsed offline from URL/title. Add your Gemini API key in Shop Specs for live Home Depot / Lowe’s spec-sheet lookup, or verify exact cutout dimensions.',
    sourceUrl: isUrl ? queryOrUrl.trim() : undefined,
    sourceMethod: 'offline_url_parser',
  };
}

/**
 * Fetches real appliance dimensions & cutout specs from Home Depot, Lowe's, AJ Madison,
 * or manufacturer spec sheets using the official @google/genai Interactions API + Google Search grounding.
 */
export async function lookupApplianceSpecs(params: {
  apiKey: string;
  queryOrUrl: string;
}): Promise<FetchedApplianceSpec> {
  const { apiKey, queryOrUrl } = params;
  const cleanQuery = queryOrUrl.trim();
  if (!cleanQuery) {
    throw new Error('Paste a Home Depot / Lowe’s URL or type an appliance brand & model number.');
  }

  if (!apiKey.trim() || !navigator.onLine) {
    return parseApplianceOfflineFallback(cleanQuery);
  }

  const prompt = `Look up the exact installation & cutout dimensions for this kitchen/bar appliance from Home Depot, Lowe's, or the manufacturer spec sheet:
"${cleanQuery}"

Return ONLY a single raw JSON object (no markdown fences, no commentary) with these exact keys (all dimensions converted accurately to integer millimeters):
{
  "name": "Short clean appliance title (e.g. 24\\" Panel-Ready Dishwasher)",
  "brandModel": "Brand + exact model number",
  "category": "dishwasher" | "refrigerator" | "wine_fridge" | "range" | "cooktop" | "coffee_machine" | "wall_oven" | "microwave_drawer" | "range_hood" | "other",
  "installMode": "opening" | "cabinet_cutout",
  "overallWidthMm": 610,
  "overallHeightMm": 868,
  "overallDepthMm": 610,
  "cutoutWidthMm": 560,
  "cutoutHeightMm": 450,
  "panelReadyCapable": true,
  "recommendedPanelLayout": "single" | "french_door" | "bottom_freezer" | "drawer_split",
  "clearanceNotes": "Concise cabinetmaker rough-opening & electrical/ventilation clearance notes",
  "sourceUrl": "Official or retailer URL found"
}`;

  const res = await callGeminiResilient({
    apiKey: apiKey.trim(),
    preferredModel: 'gemini-helium',
    userText: prompt,
    expectJson: true,
    store: false,
  });

  const jsonText = extractJsonFromText(res.text);
  if (!jsonText.startsWith('{')) {
    return parseApplianceOfflineFallback(cleanQuery);
  }

  const parsed = JSON.parse(jsonText) as Partial<FetchedApplianceSpec>;
  const fallback = parseApplianceOfflineFallback(cleanQuery);

  return {
    name: parsed.name || fallback.name,
    brandModel: parsed.brandModel || fallback.brandModel,
    category: parsed.category || fallback.category,
    installMode: parsed.installMode === 'cabinet_cutout' ? 'cabinet_cutout' : 'opening',
    overallWidthMm: roundMm(Math.max(250, Math.min(1800, Number(parsed.overallWidthMm) || fallback.overallWidthMm))),
    overallHeightMm: roundMm(Math.max(300, Math.min(2500, Number(parsed.overallHeightMm) || fallback.overallHeightMm))),
    overallDepthMm: roundMm(Math.max(250, Math.min(1000, Number(parsed.overallDepthMm) || fallback.overallDepthMm))),
    cutoutWidthMm: parsed.cutoutWidthMm ? roundMm(Number(parsed.cutoutWidthMm)) : fallback.cutoutWidthMm,
    cutoutHeightMm: parsed.cutoutHeightMm ? roundMm(Number(parsed.cutoutHeightMm)) : fallback.cutoutHeightMm,
    panelReadyCapable: Boolean(parsed.panelReadyCapable),
    recommendedPanelLayout: parsed.recommendedPanelLayout || fallback.recommendedPanelLayout,
    clearanceNotes: parsed.clearanceNotes || fallback.clearanceNotes,
    sourceUrl: parsed.sourceUrl || fallback.sourceUrl,
    sourceMethod: 'gemini_live_search',
  };
}

/**
 * Converts an Appliance specification into a ShopCraft Cabinet record
 * (either a zero-carcass appliance opening with optional panel-ready custom door(s),
 * or a full built-in appliance housing cabinet with reinforced shelf & cutout).
 */
export function buildCabinetFromAppliance(params: {
  roomId: string;
  wallId: string;
  label: string;
  name: string;
  brandModel?: string;
  sourceUrl?: string;
  category: ApplianceCategory;
  installMode: 'opening' | 'cabinet_cutout';
  widthMm: number;
  heightMm: number;
  depthMm: number;
  cutoutWidthMm?: number;
  cutoutHeightMm?: number;
  leftEndPanel: boolean;
  rightEndPanel: boolean;
  panelReady: boolean;
  panelLayout: AppliancePanelLayout;
  applianceFinish: 'stainless' | 'black_stainless' | 'matte_black';
  clearanceNotes?: string;
  joineryMethod: JoineryMethod;
  specs: ShopSpecs;
}): Cabinet {
  const {
    roomId,
    wallId,
    label,
    name,
    brandModel,
    sourceUrl,
    category,
    installMode,
    widthMm,
    heightMm,
    depthMm,
    cutoutWidthMm,
    cutoutHeightMm,
    leftEndPanel,
    rightEndPanel,
    panelReady,
    panelLayout,
    applianceFinish,
    clearanceNotes,
    joineryMethod,
    specs,
  } = params;

  const id = `cab-app-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  if (category === 'range_hood') {
    return {
      id,
      roomId,
      wallId,
      label,
      name,
      type: 'range_hood',
      width: roundMm(widthMm),
      height: roundMm(heightMm),
      depth: roundMm(Math.min(610, Math.max(330, depthMm))),
      position: { x: 0, y: 1676, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [],
      shelfCount: 0,
      joineryMethod,
      rangeHoodConfig: {
        style: panelReady ? 'custom_wood_shaker' : 'stainless_chimney',
        finish: panelReady ? 'matching_cabinet' : applianceFinish === 'matte_black' ? 'matte_black' : 'stainless',
        chimneyToCeiling: true,
        insertCfm: widthMm >= 900 ? 600 : 400,
      },
      notes: clearanceNotes,
    };
  }

  if (category === 'cooktop') {
    const is36 = widthMm >= 850;
    return {
      id,
      roomId,
      wallId,
      label,
      name,
      type: 'induction_cooktop_base',
      width: roundMm(widthMm),
      height: roundMm(heightMm || 868),
      depth: roundMm(depthMm || 610),
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: { count: 0 },
      drawerStack: [
        { id: `${id}-d1`, moduleUnits32mm: 5, slotType: 'false_front', label: 'Induction Airflow Zone' },
        { id: `${id}-d2`, moduleUnits32mm: 9, slotType: 'drawer', label: 'Mid Utensil / Pan Drawer' },
        { id: `${id}-d3`, moduleUnits32mm: 10, slotType: 'drawer', label: 'Deep Pot Drawer' },
      ],
      shelfCount: 0,
      joineryMethod,
      inductionConfig: {
        topZoneType: 'false_front',
        airflowClearanceHeight: 140,
        burnerCount: is36 ? 5 : 4,
        cooktopWidthMm: roundMm(Math.max(580, widthMm - 28)),
      },
      notes: clearanceNotes,
    };
  }

  if (installMode === 'cabinet_cutout') {
    const isTall = heightMm >= 1600;
    const housingW = roundMm(Math.max(widthMm, (cutoutWidthMm ?? widthMm - 40) + 2 * specs.carcassThickness + 4));
    return {
      id,
      roomId,
      wallId,
      label,
      name,
      type: 'appliance_cabinet',
      width: housingW,
      height: roundMm(heightMm),
      depth: roundMm(depthMm),
      position: { x: 0, y: 0, z: 0, rotationY: 0 },
      doorConfig: isTall ? { count: housingW > 610 ? 2 : 1, swing: housingW > 610 ? 'pair' : 'left' } : { count: 0 },
      drawerStack: isTall
        ? [
            { id: `${id}-d1`, moduleUnits32mm: 10, slotType: 'drawer', label: 'Lower Drawer 1' },
            { id: `${id}-d2`, moduleUnits32mm: 10, slotType: 'drawer', label: 'Lower Drawer 2' },
          ]
        : [{ id: `${id}-d1`, moduleUnits32mm: 10, slotType: 'drawer', label: 'Lower Storage Drawer' }],
      shelfCount: isTall ? 1 : 0,
      joineryMethod,
      applianceConfig: {
        applianceName: brandModel ? `${name} (${brandModel})` : name,
        applianceCategory: category,
        brandModel,
        sourceUrl,
        cutoutWidth: roundMm(cutoutWidthMm ?? housingW - 2 * specs.carcassThickness),
        cutoutHeight: roundMm(cutoutHeightMm ?? 450),
        cutoutElevationFromBottom: isTall ? 640 : 320,
        ventilatedBack: true,
        reinforcedShelf: true,
        panelReady,
        panelLayout,
        applianceFinish,
        clearanceNotes,
      },
      notes: clearanceNotes,
    };
  }

  return {
    id,
    roomId,
    wallId,
    label,
    name,
    type: 'undercounter_appliance_opening',
    width: roundMm(widthMm),
    height: roundMm(heightMm),
    depth: roundMm(depthMm),
    position: { x: 0, y: 0, z: 0, rotationY: 0 },
    doorConfig: { count: 0 },
    drawerStack: [],
    shelfCount: 0,
    joineryMethod,
    undercounterConfig: {
      applianceName: brandModel ? `${name} (${brandModel})` : name,
      applianceCategory: category,
      brandModel,
      sourceUrl,
      leftEndPanel,
      rightEndPanel,
      panelReady,
      panelLayout,
      applianceFinish,
      clearanceNotes,
    },
    notes: clearanceNotes,
  };
}
