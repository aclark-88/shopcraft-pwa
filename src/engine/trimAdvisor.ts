import type {
  ApplianceCategory,
  Cabinet,
  ExposedEndTreatment,
  Room,
} from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { formatDimension, roundMm } from '../utils/units';
import {
  getCabinetLocalBox,
  getNormalizedRotationDeg,
  getWallInsideCornerReserves,
  getWindowOuterBox,
  isElevatedWallUnit,
  isFixedWidthApplianceCabinet,
  isIslandWall,
} from './layoutEngine';
import { computeRoomCountertops } from './countertopEngine';
import { getCabinetEffectiveCrown } from './cabinetEngine';
import { analyzeDynamicClearancesAndWorkflow } from './clearanceEngine';

export type TrimAdviceKind =
  | 'exposed_joinery_end'
  | 'exposed_end_panel'
  | 'wall_scribe_filler'
  | 'small_gap_filler'
  | 'inside_corner_clearance'
  | 'tall_blocks_corner'
  | 'layout_gotcha'
  | 'door_swing_clash'
  | 'handle_clearance'
  | 'appliance_clearance'
  | 'island_panel_wrap'
  | 'countertop_height'
  | 'crown_molding'
  | 'light_rail'
  | 'toe_kick_skin'
  | 'ledgestone_clearance';

export interface Recommendation3DPreview {
  cabinetId?: string;
  wallId: string;
  side?: 'left' | 'right' | 'back' | 'top';
  visualKind:
    | 'add_scribe_filler'
    | 'add_shaker_end'
    | 'remove_conflict'
    | 'corner_clearance'
    | 'tall_corner_trap'
    | 'swing_clash'
    | 'handle_clearance'
    | 'island_wrap';
  /** Width/thickness of proposed trim piece in mm for the glowing 3D preview */
  previewWidthMm?: number;
  /** Plain-English 1-line summary of exactly what changes when applied */
  changeSummary: string;
}

function isFullHeightTallUnit(cab: Cabinet): boolean {
  if (cab.type === 'wall' || cab.type === 'floating_shelf' || cab.type === 'range_hood') return false;
  if (cab.type === 'tall' || cab.type === 'appliance_cabinet') return cab.height >= 1250;
  return cab.height >= 1350; // e.g. full-height refrigerator opening (2134mm)
}

interface ApplianceClearanceProfile {
  isAppliance: boolean;
  category?: ApplianceCategory;
  handleProjectionMm: number;
  wallHingeFillerMm: number;
  isHeatSource: boolean;
  isDropDownDoor: boolean;
}

function getApplianceClearanceProfile(cab: Cabinet): ApplianceClearanceProfile {
  if (cab.type === 'induction_cooktop_base') {
    return {
      isAppliance: true,
      category: 'cooktop',
      handleProjectionMm: 38,
      wallHingeFillerMm: 76,
      isHeatSource: true,
      isDropDownDoor: false,
    };
  }
  if (cab.type === 'appliance_cabinet') {
    const cat = cab.applianceConfig?.applianceCategory ?? 'coffee_machine';
    const isOven = cat === 'wall_oven' || cab.name.toLowerCase().includes('oven');
    return {
      isAppliance: true,
      category: cat,
      handleProjectionMm: isOven ? 76 : 45,
      wallHingeFillerMm: 38,
      isHeatSource: isOven,
      isDropDownDoor: isOven,
    };
  }
  if (cab.type === 'undercounter_appliance_opening') {
    const lower = `${cab.name} ${cab.undercounterConfig?.applianceName ?? ''}`.toLowerCase();
    const cat: ApplianceCategory =
      cab.undercounterConfig?.applianceCategory ??
      (lower.includes('fridge') || lower.includes('refrigerator')
        ? lower.includes('wine') || lower.includes('beverage')
          ? 'wine_fridge'
          : 'refrigerator'
        : lower.includes('dishwasher')
          ? 'dishwasher'
          : lower.includes('range') || lower.includes('stove')
            ? 'range'
            : 'other');
    const panelReady = Boolean(cab.undercounterConfig?.panelReady);

    if (cat === 'refrigerator') {
      return {
        isAppliance: true,
        category: 'refrigerator',
        handleProjectionMm: panelReady ? 42 : 95,
        wallHingeFillerMm: 76, // 3" so French/column doors open past 90° for crisper bins
        isHeatSource: false,
        isDropDownDoor: false,
      };
    }
    if (cat === 'range') {
      return {
        isAppliance: true,
        category: 'range',
        handleProjectionMm: 82, // heavy pro range oven handle projects ~3.25"
        wallHingeFillerMm: 76, // min 3" pot-handle & wall heat clearance
        isHeatSource: true,
        isDropDownDoor: true,
      };
    }
    if (cat === 'dishwasher') {
      return {
        isAppliance: true,
        category: 'dishwasher',
        handleProjectionMm: panelReady ? 36 : 62,
        wallHingeFillerMm: 38,
        isHeatSource: false,
        isDropDownDoor: true,
      };
    }
    if (cat === 'wine_fridge') {
      return {
        isAppliance: true,
        category: 'wine_fridge',
        handleProjectionMm: panelReady ? 36 : 58,
        wallHingeFillerMm: 50,
        isHeatSource: false,
        isDropDownDoor: false,
      };
    }
    return {
      isAppliance: true,
      category: cat,
      handleProjectionMm: 50,
      wallHingeFillerMm: 38,
      isHeatSource: false,
      isDropDownDoor: false,
    };
  }
  return {
    isAppliance: false,
    handleProjectionMm: 38,
    wallHingeFillerMm: 38,
    isHeatSource: false,
    isDropDownDoor: false,
  };
}

function hasActiveDrawers(cab: Cabinet): boolean {
  if (cab.drawerStack.some((d) => d.slotType === 'drawer')) return true;
  // Also catch full-height Trash Pull-Outs, Spice Pull-Outs, and Pantry Pull-Outs!
  const text = `${cab.name} ${cab.notes ?? ''}`.toLowerCase();
  return /trash|pull[\s-]?out|recycle|garbage|spice/.test(text);
}

export interface TrimRecommendation {
  id: string;
  severity: 'action' | 'recommended' | 'info';
  kind: TrimAdviceKind;
  wallId?: string;
  wallName?: string;
  cabinetId?: string;
  cabinetLabel?: string;
  /** Plain-English cabinet name (e.g. '30" 3-Drawer Base') so users never have to decode codes! */
  cabinetName?: string;
  /** Plain-English location badge (e.g. 'Left side · Range Wall') */
  locationHint?: string;
  side?: 'left' | 'right';
  title: string;
  reason: string;
  recommendation: string;
  /** Visual 3D preview payload shown live in the 3D scene when the user clicks this recommendation! */
  preview3D?: Recommendation3DPreview;
  /** Optional 1-tap quick fix actions */
  quickFixes?: {
    label: string;
    patch: Partial<Cabinet>;
  }[];
  /** Optional linear measurement estimate in mm (for crown, light rail, toe-kick skin) */
  estimatedLinearMm?: number;
}

/**
 * Deterministic Kitchen Design, Trim, Corner & Exposed End Advisor (NKBA & Danny Proulx Standards).
 * Uses plain-English cabinet names + visual 3D preview payloads so tapping any recommendation
 * immediately highlights the cabinet & proposed change right in the 3D viewport.
 */
export function analyzeRoomTrimAndEnds(
  room: Room | undefined,
  cabinets: Cabinet[],
  specs: ShopSpecs,
): TrimRecommendation[] {
  if (!room || cabinets.length === 0) return [];

  const recs: TrimRecommendation[] = [];
  const MM_PER_FOOT = 304.8;
  const tol = 18;
  const u = specs.unit;

  let totalUpperLightRailMm = 0;
  let totalCrownMm = 0;
  let maxUpperTopY = 0;
  let totalToeKickSkinMm = 0;
  let exposedBaseEndsCount = 0;

  for (const wall of room.walls) {
    const isIsland = isIslandWall(wall);
    const onWall = cabinets.filter((c) => (c.wallId ?? room.walls[0]?.id) === wall.id);
    if (onWall.length === 0) continue;

    const cornerReserves = getWallInsideCornerReserves(room, wall);
    const boxes = onWall.map((c) => ({ cab: c, box: getCabinetLocalBox(c) }));

    // Determine whether an intersecting return wall at the start or end of THIS wall has floor cabinets
    // so we don't emit duplicate generic corner-start/corner-end cards on top of `checkInsideCornerPair`!
    const roomPerimeter = room.walls.filter((w) => !isIslandWall(w));
    const roomLayout =
      room.layoutPreset ??
      (roomPerimeter.length >= 3 ? 'u_shape' : roomPerimeter.length === 2 ? 'l_shape_right' : 'single_wall');
    const wallPerimIdx = roomPerimeter.findIndex((w) => w.id === wall.id);
    const hasFloorCabsOn = (w?: typeof wall) =>
      Boolean(w) &&
      cabinets.some(
        (c) => (c.wallId ?? room.walls[0]?.id) === w!.id && !isElevatedWallUnit(c),
      );
    const joinedStartReturnHasFloor =
      !isIsland &&
      roomLayout !== 'single_wall' &&
      roomLayout !== 'galley' &&
      ((wallPerimIdx === 0 &&
        hasFloorCabsOn(
          roomLayout === 'l_shape_left' ? roomPerimeter[1] : roomPerimeter[2],
        )) ||
        (wallPerimIdx === 1 && roomLayout !== 'l_shape_left' && hasFloorCabsOn(roomPerimeter[0])));
    const joinedEndReturnHasFloor =
      !isIsland &&
      roomLayout !== 'single_wall' &&
      roomLayout !== 'galley' &&
      ((wallPerimIdx === 0 &&
        roomLayout !== 'l_shape_left' &&
        hasFloorCabsOn(roomPerimeter[1])) ||
        (((wallPerimIdx === 1 && roomLayout === 'l_shape_left') || wallPerimIdx === 2) &&
          hasFloorCabsOn(roomPerimeter[0])));

    // Island Decorative Wrap Check (real islands have functional cabinets on work side + decorative paneling on seating side!)
    if (isIsland) {
      const panelStyle = wall.islandDesign?.panelStyle ?? 'none';
      const hasAnyIndividualBack = onWall.some(
        (c) => c.backPanelTreatment && c.backPanelTreatment !== 'raw',
      );
      if (panelStyle === 'none' && !hasAnyIndividualBack) {
        recs.push({
          id: `island-wrap-${wall.id}`,
          severity: 'recommended',
          kind: 'island_panel_wrap',
          wallId: wall.id,
          wallName: wall.name,
          locationHint: `${wall.name} · Seating Back`,
          title: `Add decorative paneling to ${wall.name} back`,
          reason:
            'Most islands have functional drawers/doors on the kitchen work side and decorative Shaker wainscot or beaded V-groove paneling wrapping the exposed seating back.',
          recommendation:
            'Open Room & Island Studio to wrap the island back in Shaker Wainscot, Beaded V-Groove, or Wood Slats with a 12" bar-stool overhang.',
          preview3D: {
            wallId: wall.id,
            side: 'back',
            visualKind: 'island_wrap',
            changeSummary: 'Wraps the exposed island back in continuous decorative paneling',
          },
        });
      }
    }

    for (const { cab, box } of boxes) {
      if (cab.type === 'floating_shelf' || cab.type === 'range_hood') continue;

      const friendlyName = cab.name || cab.label;
      const appProfile = getApplianceClearanceProfile(cab);

      // INTIMATE APPLIANCE-SPECIFIC CLEARANCE CHECKS (Fridges, Ranges, Dishwashers, Wine Coolers!)
      if (cab.type === 'undercounter_appliance_opening') {
        const leftTouchWall = !isIsland && box.minX <= 30 && cornerReserves.startBaseMm === 0;
        const rightTouchWall = !isIsland && Math.abs(wall.lengthMm - box.maxX) <= 30 && cornerReserves.endBaseMm === 0;
        const leftFiller = cab.leftFillerWidth ?? 0;
        const rightFiller = cab.rightFillerWidth ?? 0;

        // 1. Refrigerator / Wine Fridge door hinge swing against a side wall (needs 2"–3" so doors open past 90° & crispers slide out!)
        if (
          (appProfile.category === 'refrigerator' || appProfile.category === 'wine_fridge') &&
          ((leftTouchWall && leftFiller < appProfile.wallHingeFillerMm - 10) ||
            (rightTouchWall && rightFiller < appProfile.wallHingeFillerMm - 10))
        ) {
          const wallSide: 'left' | 'right' = leftTouchWall ? 'left' : 'right';
          const reqMm = appProfile.wallHingeFillerMm;
          recs.push({
            id: `app-wall-hinge-${cab.id}-${wallSide}`,
            severity: 'action',
            kind: 'appliance_clearance',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            cabinetName: friendlyName,
            locationHint: `${wallSide === 'left' ? 'Left' : 'Right'} wall · ${wall.name}`,
            side: wallSide,
            title: `${friendlyName} door will bind against ${wallSide} wall`,
            reason: `Refrigerator & beverage doors swing wide — without ${formatDimension(reqMm, u, 0)} (${reqMm >= 70 ? '3"' : '2"'}) of hinge clearance filler against the ${wallSide} wall, doors hit drywall and crisper drawers/racks cannot pull out.`,
            recommendation: `Add a ${formatDimension(reqMm, u, 0)} hinge-clearance filler strip on the ${wallSide} wall side.`,
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side: wallSide,
              visualKind: 'handle_clearance',
              previewWidthMm: reqMm,
              changeSummary: `Adds ${formatDimension(reqMm, u, 0)} hinge-swing filler so ${friendlyName} doors open past 90°`,
            },
            quickFixes: [
              {
                label: `+ ${reqMm >= 70 ? '3"' : '2"'} Hinge Filler`,
                patch:
                  wallSide === 'left'
                    ? { leftFillerWidth: reqMm }
                    : { rightFillerWidth: reqMm },
              },
            ],
          });
        }

        // 2. Pro Range directly against a wall (pot handles + wall heat safety!)
        if (
          appProfile.category === 'range' &&
          ((leftTouchWall && leftFiller < 76) || (rightTouchWall && rightFiller < 76))
        ) {
          const wallSide: 'left' | 'right' = leftTouchWall ? 'left' : 'right';
          recs.push({
            id: `range-wall-heat-${cab.id}-${wallSide}`,
            severity: 'action',
            kind: 'appliance_clearance',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            cabinetName: friendlyName,
            locationHint: `${wallSide === 'left' ? 'Left' : 'Right'} wall · ${wall.name}`,
            side: wallSide,
            title: `${friendlyName} too close to ${wallSide} wall (pot handles & heat)`,
            reason:
              'Ranges placed tight against a side wall trap pot handles and scorch drywall. NKBA recommends 12" counter landing (or at minimum a 3" clearance filler).',
            recommendation: `Add at least a 3" (76mm) filler strip or place a 12"+ base cabinet on the ${wallSide} side.`,
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side: wallSide,
              visualKind: 'handle_clearance',
              previewWidthMm: 76,
              changeSummary: `Adds 3" (76mm) heat & pot-handle clearance filler beside ${friendlyName}`,
            },
            quickFixes: [
              {
                label: '+ 3" Heat/Handle Filler',
                patch:
                  wallSide === 'left'
                    ? { leftFillerWidth: 76 }
                    : { rightFillerWidth: 76 },
              },
            ],
          });
        }

        // 3. Dishwasher trapped in 90° inside corner OR missing open-end countertop support panel
        if (appProfile.category === 'dishwasher') {
          if (cornerReserves.startBaseMm > 0 && box.minX < cornerReserves.startBaseMm - 30) {
            recs.push({
              id: `dw-corner-${cab.id}`,
              severity: 'action',
              kind: 'appliance_clearance',
              wallId: wall.id,
              wallName: wall.name,
              cabinetId: cab.id,
              cabinetLabel: cab.label,
              cabinetName: friendlyName,
              locationHint: `Inside 90° Corner · ${wall.name}`,
              side: 'left',
              title: `${friendlyName} door will clash in the 90° corner`,
              reason:
                'A dishwasher door drops down 27" when open — tucked tight into an inside corner, the open door hits perpendicular cabinet handles and blocks loading.',
              recommendation: 'Shift the dishwasher clear of the corner with a 3" corner filler.',
              preview3D: {
                cabinetId: cab.id,
                wallId: wall.id,
                side: 'left',
                visualKind: 'corner_clearance',
                previewWidthMm: 76,
                changeSummary: `Shifts ${friendlyName} clear of the 90° corner with 3" filler`,
              },
              quickFixes: [
                {
                  label: 'Shift Clear + 3" Corner Filler',
                  patch: {
                    position: { ...cab.position, x: Math.max(0, cornerReserves.startBaseMm - 76) },
                    leftFillerWidth: 76,
                  },
                },
              ],
            });
          }

          // Open end support check for countertop above dishwasher
          (['left', 'right'] as const).forEach((side) => {
            const edgeX = side === 'left' ? box.minX : box.maxX;
            const atWall =
              !isIsland &&
              (side === 'left' ? edgeX <= 25 : Math.abs(wall.lengthMm - edgeX) <= 25);
            const hasNeighbor = boxes.some(({ cab: o, box: ob }) => {
              if (o.id === cab.id) return false;
              const touches =
                side === 'left'
                  ? Math.abs(ob.maxX - edgeX) <= 25
                  : Math.abs(ob.minX - edgeX) <= 25;
              return touches && ob.minY <= 100 && ob.maxY >= 700;
            });
            const hasPanel =
              side === 'left'
                ? Boolean(cab.undercounterConfig?.leftEndPanel)
                : Boolean(cab.undercounterConfig?.rightEndPanel);
            if (!atWall && !hasNeighbor && !hasPanel && cab.undercounterConfig) {
              recs.push({
                id: `dw-support-${cab.id}-${side}`,
                severity: 'action',
                kind: 'appliance_clearance',
                wallId: wall.id,
                wallName: wall.name,
                cabinetId: cab.id,
                cabinetLabel: cab.label,
                cabinetName: friendlyName,
                locationHint: `${side === 'left' ? 'Left' : 'Right'} open end · ${wall.name}`,
                side,
                title: `${friendlyName} needs a ${side} countertop support panel`,
                reason:
                  'Dishwashers have no cabinet carcass — at an open end of a run, the stone countertop has nothing to rest on without a full-height 3/4" end panel.',
                recommendation: `Enable the 3/4" flanking ${side} end support panel on ${friendlyName}.`,
                preview3D: {
                  cabinetId: cab.id,
                  wallId: wall.id,
                  side,
                  visualKind: 'add_shaker_end',
                  previewWidthMm: 19,
                  changeSummary: `Adds 3/4" structural countertop support panel on ${side} side of ${friendlyName}`,
                },
                quickFixes: [
                  {
                    label: `+ 3/4" ${side === 'left' ? 'Left' : 'Right'} Support Panel`,
                    patch: {
                      undercounterConfig: {
                        ...(cab.undercounterConfig ?? {}),
                        applianceName: cab.undercounterConfig?.applianceName ?? friendlyName,
                        leftEndPanel:
                          side === 'left'
                            ? true
                            : Boolean(cab.undercounterConfig?.leftEndPanel),
                        rightEndPanel:
                          side === 'right'
                            ? true
                            : Boolean(cab.undercounterConfig?.rightEndPanel),
                      },
                    },
                  },
                ],
              });
            }
          });
        }

        // 4. Refrigerator Open-Room Side Panel Check (Real-world built-in look: fridges open to the room get 3/4" decorative end panels!)
        if (appProfile.category === 'refrigerator') {
          (['left', 'right'] as const).forEach((side) => {
            const edgeX = side === 'left' ? box.minX : box.maxX;
            const hasPanel =
              side === 'left'
                ? Boolean(cab.undercounterConfig?.leftEndPanel) ||
                  (cab.leftEndTreatment !== undefined && cab.leftEndTreatment !== 'raw')
                : Boolean(cab.undercounterConfig?.rightEndPanel) ||
                  (cab.rightEndTreatment !== undefined && cab.rightEndTreatment !== 'raw');
            if (hasPanel) return;

            const inCorner =
              !isIsland &&
              ((side === 'left' && cornerReserves.startBaseMm > 0 && edgeX <= cornerReserves.startBaseMm + 250) ||
                (side === 'right' && cornerReserves.endBaseMm > 0 && wall.lengthMm - edgeX <= cornerReserves.endBaseMm + 250));
            const nearWall =
              !isIsland &&
              !inCorner &&
              ((side === 'left' && edgeX <= 150) || (side === 'right' && wall.lengthMm - edgeX <= 150));
            const coveredByTallNeighbor = boxes.some(({ cab: o, box: ob }) => {
              if (o.id === cab.id) return false;
              const touches =
                side === 'left'
                  ? Math.abs(ob.maxX - edgeX) <= 60
                  : Math.abs(ob.minX - edgeX) <= 60;
              return touches && ob.maxY >= box.maxY - 150;
            });
            // Never suggest a decorative Shaker end panel inside a crack between the fridge and another cabinet on the same wall!
            const hasUnitBeyondOnSide = boxes.some(({ cab: o, box: ob }) => {
              if (o.id === cab.id) return false;
              const vertOv = Math.min(box.maxY, ob.maxY) - Math.max(box.minY, ob.minY);
              if (vertOv < 100) return false;
              return side === 'left' ? ob.maxX <= edgeX + 20 : ob.minX >= edgeX - 20;
            });

            if (!inCorner && !nearWall && !coveredByTallNeighbor && !hasUnitBeyondOnSide) {
              recs.push({
                id: `fridge-end-panel-${cab.id}-${side}`,
                severity: 'recommended',
                kind: 'exposed_end_panel',
                wallId: wall.id,
                wallName: wall.name,
                cabinetId: cab.id,
                cabinetLabel: cab.label,
                cabinetName: friendlyName,
                locationHint: `${side === 'left' ? 'Left' : 'Right'} open fridge side · ${wall.name}`,
                side,
                title: `Add decorative ${side} end panel on ${friendlyName}`,
                reason:
                  'Exposed refrigerator sides show unfinished metal casing — in custom built-in kitchens, full-height decorative end panels frame the fridge cleanly.',
                recommendation: `Add a full-height 3/4" decorative ${side} refrigerator end panel.`,
                preview3D: {
                  cabinetId: cab.id,
                  wallId: wall.id,
                  side,
                  visualKind: 'add_shaker_end',
                  previewWidthMm: 19,
                  changeSummary: `Adds decorative ${side} refrigerator enclosure end panel`,
                },
                quickFixes: [
                  {
                    label: `+ Shaker ${side === 'left' ? 'Left' : 'Right'} Fridge Panel`,
                    patch: {
                      ...(side === 'left'
                        ? { leftEndTreatment: 'applied_shaker_panel' as ExposedEndTreatment, leftFillerWidth: 0 }
                        : { rightEndTreatment: 'applied_shaker_panel' as ExposedEndTreatment, rightFillerWidth: 0 }),
                      undercounterConfig: {
                        ...(cab.undercounterConfig ?? {}),
                        applianceName: cab.undercounterConfig?.applianceName ?? friendlyName,
                        leftEndPanel:
                          side === 'left'
                            ? true
                            : Boolean(cab.undercounterConfig?.leftEndPanel),
                        rightEndPanel:
                          side === 'right'
                            ? true
                            : Boolean(cab.undercounterConfig?.rightEndPanel),
                      },
                    },
                  },
                  {
                    label: `+ Flat Veneer ${side === 'left' ? 'Left' : 'Right'} Panel`,
                    patch: {
                      ...(side === 'left'
                        ? { leftEndTreatment: 'finished_veneer' as ExposedEndTreatment, leftFillerWidth: 0 }
                        : { rightEndTreatment: 'finished_veneer' as ExposedEndTreatment, rightFillerWidth: 0 }),
                      undercounterConfig: {
                        ...(cab.undercounterConfig ?? {}),
                        applianceName: cab.undercounterConfig?.applianceName ?? friendlyName,
                        leftEndPanel:
                          side === 'left'
                            ? true
                            : Boolean(cab.undercounterConfig?.leftEndPanel),
                        rightEndPanel:
                          side === 'right'
                            ? true
                            : Boolean(cab.undercounterConfig?.rightEndPanel),
                      },
                    },
                  },
                ],
              });
            }
          });
        }
        continue;
      }

      const isWallUpper = cab.type === 'wall';
      const cabHasCrown = getCabinetEffectiveCrown(cab, specs).enabled;
      if (isWallUpper) {
        totalUpperLightRailMm += cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0);
        maxUpperTopY = Math.max(maxUpperTopY, box.maxY);
      } else {
        totalToeKickSkinMm += cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0);
      }
      if (cabHasCrown) {
        totalCrownMm += cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0);
        maxUpperTopY = Math.max(maxUpperTopY, box.maxY);
      }

      // Check real-world 90° Inside Corner Clearance at BOTH Start (Left) AND End (Right) of joined L/U walls!
      // Keep physical `neededStartCorner`/`neededEndCorner` accurate for `inInsideCorner` & `againstWall` sightline rules,
      // while deferring generic base corner cards to `checkInsideCornerPair` whenever the return wall also has floor cabinets!
      const neededStartCorner = isWallUpper
        ? cornerReserves.startUpperMm
        : cornerReserves.startBaseMm;
      const neededEndCorner = isWallUpper
        ? cornerReserves.endUpperMm
        : cornerReserves.endBaseMm;
      const emitGenericStartCorner = isWallUpper || !joinedStartReturnHasFloor;
      const emitGenericEndCorner = isWallUpper || !joinedEndReturnHasFloor;
      if (emitGenericStartCorner && neededStartCorner > 0 && box.minX < neededStartCorner - 80) {
        const cFiller = isWallUpper ? 50 : 76;
        recs.push({
          id: `corner-start-${cab.id}`,
          severity: 'action',
          kind: 'inside_corner_clearance',
          wallId: wall.id,
          wallName: wall.name,
          cabinetId: cab.id,
          cabinetLabel: cab.label,
          cabinetName: friendlyName,
          locationHint: `Left 90° Corner · ${wall.name}`,
          side: 'left',
          title: `${friendlyName} sits inside the left 90° corner depth`,
          reason: `The intersecting perpendicular wall cabinets extend ${formatDimension(neededStartCorner - cFiller, u, 0)} into this corner — without a ${isWallUpper ? '2"' : '3"'} L-corner filler strip, drawers, trash pull-outs, and doors will crash at 90°.`,
          recommendation: `Shift ${friendlyName} clear of the corner and add a flush ${cFiller}mm (${isWallUpper ? '2"' : '3"'}) corner filler strip.`,
          preview3D: {
            cabinetId: cab.id,
            wallId: wall.id,
            side: 'left',
            visualKind: 'corner_clearance',
            previewWidthMm: cFiller,
            changeSummary: `Shifts ${friendlyName} out of the 90° corner & adds a ${isWallUpper ? '2"' : '3"'} corner filler`,
          },
          quickFixes: [
            {
              label: `Shift Clear + ${isWallUpper ? '2"' : '3"'} Corner Filler`,
              patch: {
                position: {
                  ...cab.position,
                  x: Math.max(0, neededStartCorner - cFiller),
                },
                leftFillerWidth: cFiller,
                leftEndTreatment: 'raw',
              },
            },
          ],
        });
      }
      if (emitGenericEndCorner && neededEndCorner > 0 && wall.lengthMm - box.maxX < neededEndCorner - 80) {
        const cFiller = isWallUpper ? 50 : 76;
        const targetEndX = Math.max(
          0,
          roundMm(wall.lengthMm - neededEndCorner - (cab.width + (cab.leftFillerWidth ?? 0))),
        );
        recs.push({
          id: `corner-end-${cab.id}`,
          severity: 'action',
          kind: 'inside_corner_clearance',
          wallId: wall.id,
          wallName: wall.name,
          cabinetId: cab.id,
          cabinetLabel: cab.label,
          cabinetName: friendlyName,
          locationHint: `Right 90° Corner · ${wall.name}`,
          side: 'right',
          title: `${friendlyName} sits inside the right 90° corner depth`,
          reason: `The intersecting perpendicular wall cabinets extend ${formatDimension(neededEndCorner - cFiller, u, 0)} into this corner — without a ${isWallUpper ? '2"' : '3"'} L-corner filler strip, drawers, trash pull-outs, and doors will crash at 90°.`,
          recommendation: `Shift ${friendlyName} clear of the corner and add a flush ${cFiller}mm (${isWallUpper ? '2"' : '3"'}) right corner filler strip.`,
          preview3D: {
            cabinetId: cab.id,
            wallId: wall.id,
            side: 'right',
            visualKind: 'corner_clearance',
            previewWidthMm: cFiller,
            changeSummary: `Shifts ${friendlyName} clear of the 90° corner & adds a ${isWallUpper ? '2"' : '3"'} corner filler`,
          },
          quickFixes: [
            {
              label: `Shift Clear + ${isWallUpper ? '2"' : '3"'} Corner Filler`,
              patch: {
                position: {
                  ...cab.position,
                  x: targetEndX,
                },
                rightFillerWidth: cFiller,
                rightEndTreatment: 'raw',
              },
            },
          ],
        });
      }

      const cabRot = getNormalizedRotationDeg(cab);

      const checkSide = (side: 'left' | 'right') => {
        // Quarter-turned island end-cap (90°/270°): its left/right gables face front/back Z (handled by island wrap), NOT X neighbors!
        if (cabRot === 90 || cabRot === 270) return;

        // Account for 180° island rotation: when flipped 180° to face the kitchen work aisle,
        // local `left` sits on the +X (maxX) edge and local `right` sits on the -X (minX) edge!
        const worldSide: 'minX' | 'maxX' =
          cabRot === 180 ? (side === 'left' ? 'maxX' : 'minX') : side === 'left' ? 'minX' : 'maxX';
        const edgeX = worldSide === 'minX' ? box.minX : box.maxX;
        const fillerW = side === 'left' ? (cab.leftFillerWidth ?? 0) : (cab.rightFillerWidth ?? 0);
        const currentTreatment: ExposedEndTreatment =
          (side === 'left' ? cab.leftEndTreatment : cab.rightEndTreatment) ?? 'raw';
        const sideLabel =
          cabRot === 180
            ? worldSide === 'minX'
              ? 'Outer Left (Right Side)'
              : 'Outer Right (Left Side)'
            : side === 'left'
              ? 'Left'
              : 'Right';

        const againstWall =
          !isIsland &&
          ((worldSide === 'minX' && edgeX <= tol && neededStartCorner === 0) ||
            (worldSide === 'maxX' && Math.abs(wall.lengthMm - edgeX) <= tol && neededEndCorner === 0));

        // Inside 90° blind corner cavity (NEVER an exposed end — hidden by perpendicular run!)
        const inInsideCorner =
          !isIsland &&
          ((worldSide === 'minX' && neededStartCorner > 0 && edgeX <= neededStartCorner + 250) ||
            (worldSide === 'maxX' && neededEndCorner > 0 && wall.lengthMm - edgeX <= neededEndCorner + 250));

        // Close to a closed side wall (<= 150mm = wall scribe zone, NEVER a decorative end panel!)
        const nearClosedWall =
          !isIsland &&
          !inInsideCorner &&
          ((worldSide === 'minX' && edgeX <= 150) ||
            (worldSide === 'maxX' && wall.lengthMm - edgeX <= 150));

        // Any other cabinet/appliance on the same wall sitting further out on this world side
        // (means this side is an interior seam/alcove between cabinets — NEVER an open room end!)
        const hasUnitBeyondOnSide = boxes.some(({ cab: other, box: ob }) => {
          if (other.id === cab.id) return false;
          const vertOverlap = Math.min(box.maxY, ob.maxY) - Math.max(box.minY, ob.minY);
          if (vertOverlap < 80) return false;
          return worldSide === 'minX'
            ? ob.maxX <= edgeX + tol
            : ob.minX >= edgeX - tol;
        });

        // Collect ALL flush touching neighbors on this world side (base, upper, shorter hood upper, OR tall tower!)
        const touchingNeighbors = boxes.filter(({ cab: other, box: ob }) => {
          if (other.id === cab.id) return false;
          const touchesEdge =
            worldSide === 'minX'
              ? Math.abs(ob.maxX - edgeX) <= tol
              : Math.abs(ob.minX - edgeX) <= tol;
          if (!touchesEdge) return false;
          // Must vertically overlap at least 80mm to count as an adjacent cabinet on this side
          const vertOverlap = Math.min(box.maxY, ob.maxY) - Math.max(box.minY, ob.minY);
          return vertOverlap >= 80;
        });

        // Full covering neighbor: hides the ENTIRE side (e.g. upper flush to tall tower, base to base, island neighbor to island neighbor)
        const neighbor = touchingNeighbors.find(({ box: ob }) => {
          const coversVertically = ob.minY <= box.minY + 15 && ob.maxY >= box.maxY - 15;
          const coversDepth = ob.maxZ >= box.maxZ - 40;
          return coversVertically && coversDepth;
        });

        // Partial step-down neighbor: e.g. 36" upper next to shorter 24" range-hood upper, OR tall cabinet next to base (+ optional upper)!
        const partialNeighbors = !neighbor ? touchingNeighbors : [];
        const partialCoveredHeightMm = partialNeighbors.reduce((acc, { box: ob }) => {
          const ov = Math.max(0, Math.min(box.maxY, ob.maxY) - Math.max(box.minY, ob.minY));
          return acc + ov;
        }, 0);
        const totalSideHeightMm = Math.max(1, box.maxY - box.minY);
        const exposedStepHeightMm = Math.max(0, roundMm(totalSideHeightMm - partialCoveredHeightMm));
        const hasPartialNeighbor = partialNeighbors.length > 0;

        // Check if this side directly faces an architectural window casing (e.g. window-framing upper cheek!)
        const adjacentWindow = isWallUpper
          ? (wall.windows ?? []).find((win) => {
              const wBox = getWindowOuterBox(win, wall.id);
              const vertOv = Math.min(box.maxY, wBox.maxY) - Math.max(box.minY, wBox.minY);
              if (vertOv < 100) return false;
              const dist =
                side === 'left'
                  ? Math.abs(edgeX - wBox.maxX)
                  : Math.abs(wBox.minX - edgeX);
              return dist <= 160;
            })
          : undefined;

        const fillerProp = side === 'left' ? 'leftFillerWidth' : 'rightFillerWidth';
        const endProp = side === 'left' ? 'leftEndTreatment' : 'rightEndTreatment';

        // 0. REDUNDANCY & CONFLICT CHECKS (Never allow both filler + end panel on same side!)
        if (fillerW > 0 && currentTreatment !== 'raw') {
          recs.push({
            id: `conflict-both-${cab.id}-${side}`,
            severity: 'action',
            kind: 'exposed_end_panel',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            cabinetName: friendlyName,
            locationHint: `${sideLabel} side · ${wall.name}`,
            side,
            title: `Overlapping trim on ${friendlyName} (${sideLabel} side)`,
            reason:
              'Both a scribe filler AND an applied end panel are enabled on the same side — in real cabinetry you only ever use one or the other.',
            recommendation: againstWall
              ? 'Keep the wall scribe strip and remove the hidden end panel.'
              : 'Keep the exposed end panel and clear the redundant scribe strip.',
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side,
              visualKind: 'remove_conflict',
              previewWidthMm: fillerW,
              changeSummary: `Resolves overlapping ${side} filler + end panel on ${friendlyName}`,
            },
            quickFixes: [
              {
                label: 'Keep Scribe Only',
                patch: { [endProp]: 'raw' as ExposedEndTreatment },
              },
              {
                label: 'Keep End Panel Only',
                patch: { [fillerProp]: 0 },
              },
            ],
          });
          return;
        }

        // Hidden / Wasted End Panel buried against a wall, inside a 90° corner, flush against a neighbor,
        // OR on an internal cabinet face with another cabinet sitting beyond it on the same wall/island!
        if (
          (againstWall || inInsideCorner || neighbor || hasUnitBeyondOnSide) &&
          (currentTreatment === 'applied_shaker_panel' || currentTreatment === 'veneer_skin')
        ) {
          recs.push({
            id: `redundant-end-${cab.id}-${side}`,
            severity: 'action',
            kind: 'exposed_end_panel',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            cabinetName: friendlyName,
            locationHint: `${sideLabel} side · ${wall.name}`,
            side,
            title: `Hidden ${side} end panel on ${friendlyName}`,
            reason: inInsideCorner
              ? `This ${side} side sits inside a dead 90° inside corner — it is completely hidden behind the perpendicular cabinet run.`
              : againstWall
                ? `This ${side} side touches drywall — a decorative end panel will never be visible.`
                : `This ${side} side sits flush against ${neighbor?.cab.name} — internal joints stay raw carcass ply pulled flush with Domino/Lamello/screws.`,
            recommendation: inInsideCorner
              ? 'Remove the hidden end panel and use a corner filler strip if needed.'
              : againstWall
                ? 'Replace with a 1½" wall scribe strip.'
                : 'Remove the hidden end panel (use flush joinery).',
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side,
              visualKind: 'remove_conflict',
              previewWidthMm: 19,
              changeSummary: againstWall
                ? `Removes hidden ${side} end panel & adds 1½" wall scribe`
                : `Removes hidden ${side} end panel`,
            },
            quickFixes: [
              {
                label: againstWall ? 'Swap to 1½" Wall Scribe' : 'Remove Hidden End Panel',
                patch: againstWall
                  ? { [endProp]: 'raw' as ExposedEndTreatment, [fillerProp]: 38 }
                  : { [endProp]: 'raw' as ExposedEndTreatment },
              },
            ],
          });
          return;
        }

        // Full-Height Applied Shaker Panel on a PARTIALLY COVERED side (e.g. next to a shorter range-hood upper or tall side next to base+upper!)
        if (hasPartialNeighbor && currentTreatment === 'applied_shaker_panel') {
          const pNames = partialNeighbors.map((n) => n.cab.name).join(' & ');
          recs.push({
            id: `partial-shaker-clash-${cab.id}-${side}`,
            severity: 'action',
            kind: 'exposed_end_panel',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            cabinetName: friendlyName,
            locationHint: `${sideLabel} internal step · ${wall.name}`,
            side,
            title: `Full-height Shaker end clashes on ${friendlyName} (${sideLabel})`,
            reason: `${pNames} butts flush against ${formatDimension(partialCoveredHeightMm, u, 0)} of this side — only ${formatDimension(exposedStepHeightMm, u, 0)} is actually visible. A full-height 3/4" Shaker panel doesn't fit here.`,
            recommendation:
              'Use a flat finished veneer gable (Domino/Lamello flush joinery) or raw ply so the adjacent cabinet mates dead-flush.',
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side,
              visualKind: 'remove_conflict',
              previewWidthMm: 19,
              changeSummary: `Replaces oversized full Shaker panel with flat finished side beside ${pNames}`,
            },
            quickFixes: [
              {
                label: 'Switch to Flat Finished Side (Domino/Lamello)',
                patch: { [endProp]: 'finished_veneer' as ExposedEndTreatment },
              },
              {
                label: 'Set Raw (Flush Joinery)',
                patch: { [endProp]: 'raw' as ExposedEndTreatment },
              },
            ],
          });
          return;
        }

        // 1. ERGONOMIC HARDWARE, DOOR SWING & DRAWER PULL WALL-CLEARANCE CHECKS!
        const hasDrawers = hasActiveDrawers(cab);
        const doorOpensTowardWall =
          cab.doorConfig.count > 0 &&
          ((side === 'left' && (cab.doorConfig.swing === 'left' || cab.doorConfig.swing === 'pair' || !cab.doorConfig.swing)) ||
            (side === 'right' && (cab.doorConfig.swing === 'right' || cab.doorConfig.swing === 'pair')));

        // 1A. Door swinging straight into a side wall without hardware handle clearance!
        if (againstWall && doorOpensTowardWall && fillerW < 38) {
          recs.push({
            id: `swing-wall-${cab.id}-${side}`,
            severity: 'action',
            kind: 'door_swing_clash',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            cabinetName: friendlyName,
            locationHint: `${sideLabel} wall · ${wall.name}`,
            side,
            title: `${friendlyName} door handle will hit the ${side} wall`,
            reason: `This door is hinged on the ${side} side against drywall with ${fillerW > 0 ? `only ${formatDimension(fillerW, u, 0)}` : 'zero'} filler — standard pulls/knobs (~1½") will slam into the wall before the door reaches 90°.`,
            recommendation:
              cab.doorConfig.count === 1
                ? `Add a 1½" (38mm) handle-clearance filler on the ${side} edge, OR flip the hinge swing to the opposite side.`
                : `Add a 1½" (38mm) handle-clearance filler strip on the ${side} edge against the wall.`,
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side,
              visualKind: 'swing_clash',
              previewWidthMm: 38,
              changeSummary: `Adds 1½" (38mm) handle-clearance filler on ${side} wall side of ${friendlyName}`,
            },
            quickFixes: [
              {
                label: `+ 1½" Handle Filler`,
                patch:
                  side === 'left'
                    ? { leftFillerWidth: 38, leftEndTreatment: 'raw', againstWallSide: 'left' }
                    : { rightFillerWidth: 38, rightEndTreatment: 'raw', againstWallSide: 'right' },
              },
              ...(cab.doorConfig.count === 1
                ? [
                    {
                      label: `Flip Hinge Swing (${side === 'left' ? 'Right' : 'Left'})`,
                      patch: {
                        doorConfig: {
                          ...cab.doorConfig,
                          swing: (side === 'left' ? 'right' : 'left') as 'left' | 'right',
                        },
                      },
                    },
                  ]
                : []),
            ],
          });
          return;
        }

        // 1B. Drawers pulling out directly against a side wall without pull/casing clearance!
        if (againstWall && hasDrawers && fillerW < 38) {
          recs.push({
            id: `drawer-wall-${cab.id}-${side}`,
            severity: 'action',
            kind: 'handle_clearance',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            cabinetName: friendlyName,
            locationHint: `${sideLabel} wall · ${wall.name}`,
            side,
            title: `${friendlyName} drawers need ${side} wall pull clearance`,
            reason: `Drawers pulling straight out beside a ${side} wall need at least 1½" (38mm) filler so drawer fronts & pulls clear out-of-plumb drywall, baseboard, and window casing.`,
            recommendation: `Add a flush 38mm (1½") filler strip on the ${side} wall edge.`,
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side,
              visualKind: 'handle_clearance',
              previewWidthMm: 38,
              changeSummary: `Adds 1½" (38mm) drawer-pull clearance filler on ${side} wall side of ${friendlyName}`,
            },
            quickFixes: [
              {
                label: `+ 1½" Drawer Clearance Filler`,
                patch:
                  side === 'left'
                    ? { leftFillerWidth: 38, leftEndTreatment: 'raw', againstWallSide: 'left' }
                    : { rightFillerWidth: 38, rightEndTreatment: 'raw', againstWallSide: 'right' },
              },
            ],
          });
          return;
        }

        // 1C. Wall-End Scribe Filler Check for remaining cabinets against walls (NKBA: 25–38mm)
        if (againstWall && fillerW < 25) {
          recs.push({
            id: `scribe-${cab.id}-${side}`,
            severity: 'recommended',
            kind: 'wall_scribe_filler',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            cabinetName: friendlyName,
            locationHint: `${sideLabel} wall end · ${wall.name}`,
            side,
            title: `Add wall scribe on ${friendlyName} (${sideLabel})`,
            reason:
              'Walls are rarely dead-plumb; without a 1½" scribe strip, doors and drawer pulls scrape drywall or door trim.',
            recommendation: `Adds a flush 38mm (1½") vertical wood scribe strip on the ${side} edge against the wall.`,
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side,
              visualKind: 'add_scribe_filler',
              previewWidthMm: 38,
              changeSummary: `Adds 1½" (38mm) flush wall scribe strip on ${side} side of ${friendlyName}`,
            },
            quickFixes: [
              {
                label: `+ 1½" ${sideLabel} Wall Scribe`,
                patch:
                  side === 'left'
                    ? { leftFillerWidth: 38, leftEndTreatment: 'raw', againstWallSide: 'left' }
                    : { rightFillerWidth: 38, rightEndTreatment: 'raw', againstWallSide: 'right' },
              },
            ],
          });
          return;
        }

        // 1D. STRAIGHT-WALL DOOR SWING NEXT TO DEEP-PROJECTING FRIDGE OR WALL OVEN ONLY!
        // Real-world cabinetry rule: base drawers and cabinets butt DEAD-FLUSH against ranges, dishwashers & ovens
        // on a straight wall (drawers pull straight out parallel to the range and never hit its handle!).
        // Only flag when a cabinet door explicitly hinged ON the deep-fridge/oven side would swing past 90° into the protruding box.
        if (neighbor) {
          const nCab = neighbor.cab;
          const nProf = getApplianceClearanceProfile(nCab);
          const isDeepSideProjection =
            (nProf.category === 'refrigerator' || nProf.category === 'wall_oven') &&
            (nCab.depth > cab.depth + 25 || nProf.handleProjectionMm >= 80);
          const combinedGapBetween =
            fillerW + (side === 'left' ? (nCab.rightFillerWidth ?? 0) : (nCab.leftFillerWidth ?? 0));

          if (isDeepSideProjection && doorOpensTowardWall && combinedGapBetween < 25) {
            recs.push({
              id: `app-handle-clash-${cab.id}-${side}`,
              severity: 'recommended',
              kind: 'door_swing_clash',
              wallId: wall.id,
              wallName: wall.name,
              cabinetId: cab.id,
              cabinetLabel: cab.label,
              cabinetName: friendlyName,
              locationHint: `${sideLabel} hinge beside ${nCab.name}`,
              side,
              title: `${friendlyName} door swings into protruding ${nCab.name}`,
              reason: `${nCab.name} projects further forward than ${friendlyName}. Because this door is hinged on the ${side} edge right beside ${nCab.name}, opening it past 90° will knock the door/handle against ${nCab.name}.`,
              recommendation:
                cab.doorConfig.count === 1
                  ? `Flip ${friendlyName}'s hinge swing to the opposite side (best — zero filler needed) or add a 1½" spacer.`
                  : `Add a 1½" (38mm) clearance filler on the ${side} edge beside ${nCab.name}.`,
              preview3D: {
                cabinetId: cab.id,
                wallId: wall.id,
                side,
                visualKind: 'swing_clash',
                previewWidthMm: 38,
                changeSummary: `Prevents ${friendlyName} door from swinging into ${nCab.name}`,
              },
              quickFixes: [
                ...(cab.doorConfig.count === 1
                  ? [
                      {
                        label: `Flip Hinge Swing (${side === 'left' ? 'Right' : 'Left'})`,
                        patch: {
                          doorConfig: {
                            ...cab.doorConfig,
                            swing: (side === 'left' ? 'right' : 'left') as 'left' | 'right',
                          },
                        },
                      },
                    ]
                  : []),
                {
                  label: '+ 1½" Door-Swing Filler',
                  patch:
                    side === 'left'
                      ? { leftFillerWidth: 38, leftEndTreatment: 'raw' }
                      : { rightFillerWidth: 38, rightEndTreatment: 'raw' },
                },
              ],
            });
          }

          // 1E. ADJACENT SINGLE-DOOR SWING CLASH (Right-hinged unit next to Left-hinged unit!)
          if (
            side === 'right' &&
            cab.doorConfig.count === 1 &&
            nCab.doorConfig.count === 1 &&
            cab.doorConfig.swing === 'right' &&
            (nCab.doorConfig.swing === 'left' || !nCab.doorConfig.swing) &&
            combinedGapBetween < 25
          ) {
            recs.push({
              id: `door-clash-${cab.id}-${nCab.id}`,
              severity: 'recommended',
              kind: 'door_swing_clash',
              wallId: wall.id,
              wallName: wall.name,
              cabinetId: cab.id,
              cabinetLabel: cab.label,
              cabinetName: friendlyName,
              locationHint: `Between ${friendlyName} & ${nCab.name}`,
              side: 'right',
              title: `Awkward door swing between ${friendlyName} & ${nCab.name}`,
              reason: `Both doors hinge at the shared seam (${friendlyName} right-hinged, ${nCab.name} left-hinged) — opening both past 90° knocks their outer edges & handles together.`,
              recommendation: `Flip ${friendlyName} to left-hinged (so doors open cleanly away from each other) or add a 1½" divider stile.`,
              preview3D: {
                cabinetId: cab.id,
                wallId: wall.id,
                side: 'right',
                visualKind: 'swing_clash',
                previewWidthMm: 38,
                changeSummary: `Resolves opposing door swing clash between ${friendlyName} & ${nCab.name}`,
              },
              quickFixes: [
                {
                  label: `Flip ${friendlyName} Swing Left`,
                  patch: { doorConfig: { ...cab.doorConfig, swing: 'left' } },
                },
                {
                  label: '+ 1½" Divider Stile',
                  patch: { rightFillerWidth: 38, rightEndTreatment: 'raw' },
                },
              ],
            });
          }
        }

        // 2. Floating Wall Scribe Check (Wide >22mm filler sticking out into open air — NEVER flag 90° corner fillers or wall scribes!)
        if (
          !againstWall &&
          !nearClosedWall &&
          !inInsideCorner &&
          !neighbor &&
          !hasUnitBeyondOnSide &&
          fillerW > 22
        ) {
          const isDecorativeFocalUnit = isIsland || isFullHeightTallUnit(cab);
          recs.push({
            id: `floating-scribe-${cab.id}-${side}`,
            severity: 'recommended',
            kind: 'wall_scribe_filler',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            cabinetName: friendlyName,
            locationHint: `${sideLabel} open end · ${wall.name}`,
            side,
            title: `Open-air ${formatDimension(fillerW, u, 0)} filler on ${friendlyName} (${sideLabel})`,
            reason:
              'Wide wall scribe strips belong against drywall or 90° inside corners — not sticking out into an open doorway or aisle.',
            recommendation: isDecorativeFocalUnit
              ? 'Swap the floating filler for a decorative end panel or clear it.'
              : 'Clear the open-air filler strip.',
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side,
              visualKind: isDecorativeFocalUnit ? 'add_shaker_end' : 'remove_conflict',
              previewWidthMm: 19,
              changeSummary: isDecorativeFocalUnit
                ? `Replaces ${side} floating filler with a flush 3/4" Shaker End Panel`
                : `Removes unused open-air ${side} filler strip`,
            },
            quickFixes: [
              ...(isDecorativeFocalUnit
                ? [
                    {
                      label: 'Swap to Flush Shaker End',
                      patch: {
                        [fillerProp]: 0,
                        [endProp]: 'applied_shaker_panel' as ExposedEndTreatment,
                      },
                    },
                  ]
                : []),
              {
                label: 'Clear Open Filler',
                patch: { [fillerProp]: 0 },
              },
            ],
          });
          return;
        }

        // 3A. Partially Exposed Step-Down Side (e.g. Upper beside shorter Range Hood Upper, OR Tall Cabinet beside Base!)
        // NEVER recommend a bulky full-height 3/4" Shaker panel here — quiet info note ONLY!
        if (!againstWall && !nearClosedWall && !inInsideCorner && !neighbor && hasPartialNeighbor && fillerW === 0) {
          if (currentTreatment === 'raw' && exposedStepHeightMm >= 200) {
            const pNames = partialNeighbors.map((n) => n.cab.name).join(' & ');
            recs.push({
              id: `partial-exposed-${cab.id}-${side}`,
              severity: 'info',
              kind: 'exposed_end_panel',
              wallId: wall.id,
              wallName: wall.name,
              cabinetId: cab.id,
              cabinetLabel: cab.label,
              cabinetName: friendlyName,
              locationHint: `${sideLabel} step-down beside ${pNames}`,
              side,
              title: `Partial ${formatDimension(exposedStepHeightMm, u, 0)} visible on ${friendlyName} (${sideLabel})`,
              reason: `${pNames} hides ${formatDimension(partialCoveredHeightMm, u, 0)} of this side — only ${formatDimension(exposedStepHeightMm, u, 0)} is visible. Never use a full-height Shaker end panel here.`,
              recommendation:
                'Build this gable from matching finished veneer/painted ply joined with Domino/Lamello (flat flush face — no decorative panel needed).',
              quickFixes: [
                {
                  label: 'Use Flat Finished Gable (Domino/Lamello)',
                  patch: {
                    joineryMethod: cab.joineryMethod === 'screw_staple' ? 'domino' : cab.joineryMethod,
                    [fillerProp]: 0,
                    [endProp]: 'finished_veneer' as ExposedEndTreatment,
                  },
                },
              ],
            });
          }
          return;
        }

        // 3B. REAL-WORLD EXPOSED DECORATIVE END PANEL CHECK:
        // In real custom kitchens, decorative 3/4" Shaker end panels belong ONLY on prominent open-room focal ends:
        //   1. Freestanding Island outer ends (360° visible centerpiece)
        //   2. Full-height Tall / Double Oven / Appliance Towers open to the room (NOT against walls, corners, or other units)
        // NEVER spam decorative end panels on sink-wall bases, blind 90° corners, wall-adjacent boxes,
        // interior dishwasher/appliance alcoves, or upper cabinets framing windows/hoods!
        const isTrulyOpenToRoom =
          !againstWall &&
          !nearClosedWall &&
          !inInsideCorner &&
          !neighbor &&
          !hasPartialNeighbor &&
          !hasUnitBeyondOnSide &&
          fillerW === 0;

        if (isTrulyOpenToRoom) {
          if (isWallUpper) {
            totalUpperLightRailMm += cab.depth;
          } else {
            exposedBaseEndsCount += 1;
            totalToeKickSkinMm += Math.max(0, cab.depth - specs.toeKickDepth);
          }
          if (cabHasCrown) {
            totalCrownMm += cab.depth;
          }

          const isProminentFocalEnd = isIsland || isFullHeightTallUnit(cab);
          const isScrewJoinery = cab.joineryMethod === 'screw_staple';

          if (currentTreatment === 'raw' && isProminentFocalEnd) {
            recs.push({
              id: `exposed-${cab.id}-${side}`,
              severity: isScrewJoinery ? 'action' : 'recommended',
              kind: isScrewJoinery ? 'exposed_joinery_end' : 'exposed_end_panel',
              wallId: wall.id,
              wallName: wall.name,
              cabinetId: cab.id,
              cabinetLabel: cab.label,
              cabinetName: friendlyName,
              locationHint: isIsland
                ? `${sideLabel} island end · ${wall.name}`
                : `${sideLabel} open tower end · ${wall.name}`,
              side,
              title: isScrewJoinery
                ? `Cover exposed ${side} end of ${friendlyName}`
                : `Add decorative ${side} end panel on ${friendlyName}`,
              reason: isScrewJoinery
                ? `${friendlyName} is a prominent open end using Screws & Staples — a decorative end panel hides screw heads and matches the doors.`
                : `${friendlyName} has a prominent open ${side} end facing the room — a matching 3/4" decorative end panel gives it a true custom built-in look.`,
              recommendation:
                'Adds a matching 3/4" Decorative Shaker End Panel (pulled flush with closed doors, screwed from inside) or a 1/4" veneer skin.',
              preview3D: {
                cabinetId: cab.id,
                wallId: wall.id,
                side,
                visualKind: 'add_shaker_end',
                previewWidthMm: 19,
                changeSummary: `Applies matching decorative end panel to open ${side} side of ${friendlyName}`,
              },
              quickFixes: [
                {
                  label: '+ Flush Shaker End',
                  patch: {
                    [fillerProp]: 0,
                    [endProp]: 'applied_shaker_panel' as ExposedEndTreatment,
                  },
                },
                {
                  label: '+ 1/4" Veneer Skin',
                  patch: {
                    [fillerProp]: 0,
                    [endProp]: 'veneer_skin' as ExposedEndTreatment,
                  },
                },
                {
                  label: 'Flat Finished Gable (Domino/Lamello)',
                  patch: {
                    joineryMethod: cab.joineryMethod === 'screw_staple' ? 'domino' : cab.joineryMethod,
                    [fillerProp]: 0,
                    [endProp]: 'finished_veneer' as ExposedEndTreatment,
                  },
                },
              ],
            });
          } else if (
            currentTreatment === 'raw' &&
            !isWallUpper &&
            !adjacentWindow &&
            isScrewJoinery
          ) {
            // Non-focal open base end with exposed screw/staple heads: subtle info-only note (never pushes decorative panels!)
            recs.push({
              id: `exposed-${cab.id}-${side}`,
              severity: 'info',
              kind: 'exposed_joinery_end',
              wallId: wall.id,
              wallName: wall.name,
              cabinetId: cab.id,
              cabinetLabel: cab.label,
              cabinetName: friendlyName,
              locationHint: `${sideLabel} open base end · ${wall.name}`,
              side,
              title: `Screw/staple end visible on ${friendlyName} (${sideLabel})`,
              reason:
                'This open base end uses exposed screws & staples — if this side is visible in the room, switch to hidden Domino/Lamello joinery or a plain 1/4" skin (decorative Shaker panel is optional).',
              recommendation:
                'Leave as-is if tucked out of sight, or switch this box to hidden Domino/Lamello joinery with a clean painted/veneered gable.',
              quickFixes: [
                {
                  label: 'Flat Finished Gable (Domino/Lamello)',
                  patch: {
                    joineryMethod: 'domino',
                    [fillerProp]: 0,
                    [endProp]: 'finished_veneer' as ExposedEndTreatment,
                  },
                },
                {
                  label: '+ 1/4" Veneer Skin',
                  patch: {
                    [fillerProp]: 0,
                    [endProp]: 'veneer_skin' as ExposedEndTreatment,
                  },
                },
              ],
            });
          }
        }
      };

      checkSide('left');
      checkSide('right');
    }

    // INTELLIGENT SMALL-GAP DETECTOR (Perimeter Walls — Wall Ends & Between Adjacent Cabinets!)
    // Catches annoying 1/2"–7" gaps at closed side walls or between cabinets and offers real custom-cabinetry fixes:
    // (1) Widen custom cabinet (best — zero ugly filler!), (2) Close with exact real filler strip, or (3) Slide flush.
    if (!isIsland) {
      const floorBoxes = boxes
        .filter(({ cab }) => !isElevatedWallUnit(cab))
        .sort((a, b) => a.box.minX - b.box.minX);

      // A1. Floor / Tall Tier: Left Wall-End Small Gap (12mm..200mm, not a 90° inside corner)
      if (floorBoxes.length > 0 && cornerReserves.startBaseMm === 0) {
        const first = floorBoxes[0];
        const leftGap = roundMm(first.box.minX);
        if (leftGap >= 12 && leftGap <= 200) {
          const curF = first.cab.leftFillerWidth ?? 0;
          const totalToWall = roundMm(leftGap + curF);
          const fName = first.cab.name || first.cab.label;
          const fResizable = !isFixedWidthApplianceCabinet(first.cab);
          const fProf = getApplianceClearanceProfile(first.cab);
          const minWallF =
            fProf.category === 'refrigerator' || fProf.category === 'range' ? 76 : 38;
          const fixes: NonNullable<TrimRecommendation['quickFixes']> = [];

          if (fResizable && totalToWall >= 50) {
            const addBoxW = roundMm(totalToWall - 38);
            fixes.push({
              label: `Widen ${fName} +${formatDimension(addBoxW, u, 0)} & 1½" Scribe`,
              patch: {
                position: { ...first.cab.position, x: 0 },
                width: roundMm(first.cab.width + addBoxW),
                leftFillerWidth: 38,
                leftEndTreatment: 'raw',
                againstWallSide: 'left',
              },
            });
          }
          if (totalToWall <= 127) {
            fixes.push({
              label: `Close Gap with ${formatDimension(totalToWall, u, 0)} Scribe`,
              patch: {
                position: { ...first.cab.position, x: 0 },
                leftFillerWidth: totalToWall,
                leftEndTreatment: 'raw',
                againstWallSide: 'left',
              },
            });
          }
          if (fixes.length === 0 || (!fResizable && totalToWall > 127)) {
            fixes.push({
              label: `Slide ${fName} Flush to Left Wall`,
              patch: {
                position: { ...first.cab.position, x: 0 },
                leftFillerWidth: Math.max(curF, minWallF),
                leftEndTreatment: 'raw',
                againstWallSide: 'left',
              },
            });
          }

          recs.push({
            id: `small-gap-wall-left-${first.cab.id}`,
            severity: 'recommended',
            kind: 'small_gap_filler',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: first.cab.id,
            cabinetLabel: first.cab.label,
            cabinetName: fName,
            locationHint: `Left Wall Gap (${formatDimension(leftGap, u, 0)}) · ${wall.name}`,
            side: 'left',
            title: `Open ${formatDimension(leftGap, u, 0)} gap between ${fName} & left wall`,
            reason: `${fName} sits ${formatDimension(leftGap, u, 0)} off the left wall — too narrow for a cabinet, leaving an unfinished shadow crack.`,
            recommendation: fResizable && totalToWall >= 50
              ? `Best custom fit: widen ${fName} to absorb the extra space with a crisp 1½" scribe, or bridge the exact ${formatDimension(totalToWall, u, 0)} with a wall scribe strip.`
              : `Close the ${formatDimension(leftGap, u, 0)} wall gap cleanly with a flush scribe filler strip (included in Cut List & Material Calculator).`,
            preview3D: {
              cabinetId: first.cab.id,
              wallId: wall.id,
              side: 'left',
              visualKind: 'add_scribe_filler',
              previewWidthMm: Math.min(127, totalToWall),
              changeSummary: `Closes the ${formatDimension(leftGap, u, 0)} left wall gap on ${fName}`,
            },
            quickFixes: fixes,
          });
        }
      }

      // A2. Floor / Tall Tier: Right Wall-End Small Gap (12mm..200mm, not a 90° inside corner)
      if (floorBoxes.length > 0 && cornerReserves.endBaseMm === 0) {
        const last = floorBoxes[floorBoxes.length - 1];
        const rightGap = roundMm(wall.lengthMm - last.box.maxX);
        if (rightGap >= 12 && rightGap <= 200) {
          const curF = last.cab.rightFillerWidth ?? 0;
          const totalToWall = roundMm(rightGap + curF);
          const lName = last.cab.name || last.cab.label;
          const lResizable = !isFixedWidthApplianceCabinet(last.cab);
          const lProf = getApplianceClearanceProfile(last.cab);
          const minWallF =
            lProf.category === 'refrigerator' || lProf.category === 'range' ? 76 : 38;
          const fixes: NonNullable<TrimRecommendation['quickFixes']> = [];

          if (lResizable && totalToWall >= 50) {
            const addBoxW = roundMm(totalToWall - 38);
            fixes.push({
              label: `Widen ${lName} +${formatDimension(addBoxW, u, 0)} & 1½" Scribe`,
              patch: {
                width: roundMm(last.cab.width + addBoxW),
                rightFillerWidth: 38,
                rightEndTreatment: 'raw',
                againstWallSide: 'right',
              },
            });
          }
          if (totalToWall <= 127) {
            fixes.push({
              label: `Close Gap with ${formatDimension(totalToWall, u, 0)} Scribe`,
              patch: {
                rightFillerWidth: totalToWall,
                rightEndTreatment: 'raw',
                againstWallSide: 'right',
              },
            });
          }
          if (fixes.length === 0 || (!lResizable && totalToWall > 127)) {
            const nextF = Math.max(curF, minWallF);
            const targetX = Math.max(
              0,
              roundMm(wall.lengthMm - last.cab.width - (last.cab.leftFillerWidth ?? 0) - nextF),
            );
            fixes.push({
              label: `Slide ${lName} Flush to Right Wall`,
              patch: {
                position: { ...last.cab.position, x: targetX },
                rightFillerWidth: nextF,
                rightEndTreatment: 'raw',
                againstWallSide: 'right',
              },
            });
          }

          recs.push({
            id: `small-gap-wall-right-${last.cab.id}`,
            severity: 'recommended',
            kind: 'small_gap_filler',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: last.cab.id,
            cabinetLabel: last.cab.label,
            cabinetName: lName,
            locationHint: `Right Wall Gap (${formatDimension(rightGap, u, 0)}) · ${wall.name}`,
            side: 'right',
            title: `Open ${formatDimension(rightGap, u, 0)} gap between ${lName} & right wall`,
            reason: `${lName} stops ${formatDimension(rightGap, u, 0)} short of the right wall — leaving an awkward open gap at the end of the run.`,
            recommendation: lResizable && totalToWall >= 50
              ? `Best custom fit: widen ${lName} to absorb the extra space with a crisp 1½" scribe, or close the ${formatDimension(totalToWall, u, 0)} space with a wall scribe strip.`
              : `Close the ${formatDimension(rightGap, u, 0)} right wall gap cleanly with a flush scribe filler strip.`,
            preview3D: {
              cabinetId: last.cab.id,
              wallId: wall.id,
              side: 'right',
              visualKind: 'add_scribe_filler',
              previewWidthMm: Math.min(127, totalToWall),
              changeSummary: `Closes the ${formatDimension(rightGap, u, 0)} right wall gap on ${lName}`,
            },
            quickFixes: fixes,
          });
        }
      }

      // A3. Floor / Tall Tier: Small Gaps Between Adjacent Cabinets (10mm..180mm)
      for (let i = 0; i < floorBoxes.length - 1; i++) {
        const left = floorBoxes[i];
        const right = floorBoxes[i + 1];
        const gap = roundMm(right.box.minX - left.box.maxX);
        if (gap < 10 || gap > 180) continue;

        const leftName = left.cab.name || left.cab.label;
        const rightName = right.cab.name || right.cab.label;
        const leftResizable = !isFixedWidthApplianceCabinet(left.cab);
        const rightResizable = !isFixedWidthApplianceCabinet(right.cab);
        // Prefer applying the fix to a resizable cabinet (so "Widen Cabinet" works with zero filler!)
        const useLeft = leftResizable || !rightResizable;
        const target = useLeft ? left : right;
        const tName = useLeft ? leftName : rightName;
        const tSide: 'left' | 'right' = useLeft ? 'right' : 'left';
        const fixes: NonNullable<TrimRecommendation['quickFixes']> = [];

        if (useLeft) {
          if (leftResizable) {
            fixes.push({
              label: `Widen ${leftName} +${formatDimension(gap, u, 0)} (Seamless)`,
              patch: { width: roundMm(left.cab.width + gap) },
            });
          }
          if (gap <= 127) {
            fixes.push({
              label: `Fill with ${formatDimension(gap, u, 0)} Filler Strip`,
              patch: {
                rightFillerWidth: roundMm((left.cab.rightFillerWidth ?? 0) + gap),
                rightEndTreatment: 'raw',
              },
            });
          }
          fixes.push({
            label: `Slide ${leftName} Flush to ${rightName}`,
            patch: { position: { ...left.cab.position, x: roundMm(left.cab.position.x + gap) } },
          });
        } else {
          if (rightResizable) {
            fixes.push({
              label: `Widen ${rightName} +${formatDimension(gap, u, 0)} (Seamless)`,
              patch: {
                position: { ...right.cab.position, x: roundMm(left.box.maxX) },
                width: roundMm(right.cab.width + gap),
              },
            });
          }
          if (gap <= 127) {
            fixes.push({
              label: `Fill with ${formatDimension(gap, u, 0)} Filler Strip`,
              patch: {
                position: { ...right.cab.position, x: roundMm(left.box.maxX) },
                leftFillerWidth: roundMm((right.cab.leftFillerWidth ?? 0) + gap),
                leftEndTreatment: 'raw',
              },
            });
          }
          fixes.push({
            label: `Slide ${rightName} Flush to ${leftName}`,
            patch: { position: { ...right.cab.position, x: roundMm(left.box.maxX) } },
          });
        }

        recs.push({
          id: `small-gap-between-${left.cab.id}-${right.cab.id}`,
          severity: 'action',
          kind: 'small_gap_filler',
          wallId: wall.id,
          wallName: wall.name,
          cabinetId: target.cab.id,
          cabinetLabel: target.cab.label,
          cabinetName: tName,
          locationHint: `Gap (${formatDimension(gap, u, 0)}) · ${leftName} ↔ ${rightName}`,
          side: tSide,
          title: `Unfilled ${formatDimension(gap, u, 0)} gap between ${leftName} & ${rightName}`,
          reason: `There is an open ${formatDimension(gap, u, 0)} gap between ${leftName} and ${rightName} on ${wall.name}.`,
          recommendation:
            leftResizable || rightResizable
              ? `Widen ${tName} by ${formatDimension(gap, u, 0)} for a seamless custom fit, fill with a ${formatDimension(gap, u, 0)} filler strip, or slide flush.`
              : `Slide flush or bridge the ${formatDimension(gap, u, 0)} gap with a matching filler strip.`,
          preview3D: {
            cabinetId: target.cab.id,
            wallId: wall.id,
            side: tSide,
            visualKind: 'add_scribe_filler',
            previewWidthMm: Math.min(127, gap),
            changeSummary: `Closes the ${formatDimension(gap, u, 0)} gap between ${leftName} & ${rightName}`,
          },
          quickFixes: fixes,
        });
      }

      // B. Primary Wall-Upper Tier Small Gaps (skipping windows, range hoods, tall blockers & over-fridge bridges!)
      const upperBlockers = [
        ...(wall.windows ?? []).map((w) => getWindowOuterBox(w, wall.id)),
        ...boxes
          .filter(({ cab }) => cab.type === 'range_hood' || (!isElevatedWallUnit(cab) && cab.height > 1250))
          .map(({ box }) => box),
      ];
      const isUpperSpanBlocked = (x1: number, x2: number, yMin: number, yMax: number) =>
        upperBlockers.some(
          (b) => b.minX < x2 - 8 && b.maxX > x1 + 8 && b.minY < yMax - 30 && b.maxY > yMin + 30,
        );

      const primaryUppers = boxes
        .filter(({ cab, box }) => {
          if (cab.type !== 'wall') return false;
          // Exclude stacked high transoms (>=2150mm) and short over-fridge bridges sitting over tall units
          if (box.minY >= 2100) return false;
          const sitsOverTall = floorBoxes.some(
            (fl) =>
              fl.cab.height >= 1700 &&
              box.minY >= fl.cab.height - 60 &&
              Math.min(box.maxX, fl.box.maxX) - Math.max(box.minX, fl.box.minX) > cab.width * 0.45,
          );
          return !sitsOverTall;
        })
        .sort((a, b) => a.box.minX - b.box.minX);

      // B1. Upper Left Wall-End Small Gap
      if (primaryUppers.length > 0 && cornerReserves.startUpperMm === 0) {
        const firstU = primaryUppers[0];
        const gap = roundMm(firstU.box.minX);
        if (gap >= 12 && gap <= 180 && !isUpperSpanBlocked(0, firstU.box.minX, firstU.box.minY, firstU.box.maxY)) {
          const curF = firstU.cab.leftFillerWidth ?? 0;
          const totalToWall = roundMm(gap + curF);
          const uName = firstU.cab.name || firstU.cab.label;
          const fixes: NonNullable<TrimRecommendation['quickFixes']> = [];
          if (totalToWall >= 50 && firstU.cab.width + (totalToWall - 38) <= 1067) {
            const addW = roundMm(totalToWall - 38);
            fixes.push({
              label: `Widen ${uName} +${formatDimension(addW, u, 0)} & 1½" Scribe`,
              patch: {
                position: { ...firstU.cab.position, x: 0 },
                width: roundMm(firstU.cab.width + addW),
                leftFillerWidth: 38,
                leftEndTreatment: 'raw',
                againstWallSide: 'left',
              },
            });
          }
          if (totalToWall <= 127) {
            fixes.push({
              label: `Close Gap with ${formatDimension(totalToWall, u, 0)} Scribe`,
              patch: {
                position: { ...firstU.cab.position, x: 0 },
                leftFillerWidth: totalToWall,
                leftEndTreatment: 'raw',
                againstWallSide: 'left',
              },
            });
          }
          if (fixes.length > 0) {
            recs.push({
              id: `small-gap-upper-wall-left-${firstU.cab.id}`,
              severity: 'recommended',
              kind: 'small_gap_filler',
              wallId: wall.id,
              wallName: wall.name,
              cabinetId: firstU.cab.id,
              cabinetLabel: firstU.cab.label,
              cabinetName: uName,
              locationHint: `Left Upper Wall Gap (${formatDimension(gap, u, 0)}) · ${wall.name}`,
              side: 'left',
              title: `Open ${formatDimension(gap, u, 0)} gap between ${uName} & left wall`,
              reason: `${uName} sits ${formatDimension(gap, u, 0)} off the left wall with no window or obstruction in between.`,
              recommendation: `Widen ${uName} to fit cleanly with a 1½" scribe or close the gap with a flush upper wall scribe strip.`,
              preview3D: {
                cabinetId: firstU.cab.id,
                wallId: wall.id,
                side: 'left',
                visualKind: 'add_scribe_filler',
                previewWidthMm: Math.min(127, totalToWall),
                changeSummary: `Closes the ${formatDimension(gap, u, 0)} upper wall gap on ${uName}`,
              },
              quickFixes: fixes,
            });
          }
        }
      }

      // B2. Upper Right Wall-End Small Gap
      if (primaryUppers.length > 0 && cornerReserves.endUpperMm === 0) {
        const lastU = primaryUppers[primaryUppers.length - 1];
        const gap = roundMm(wall.lengthMm - lastU.box.maxX);
        if (gap >= 12 && gap <= 180 && !isUpperSpanBlocked(lastU.box.maxX, wall.lengthMm, lastU.box.minY, lastU.box.maxY)) {
          const curF = lastU.cab.rightFillerWidth ?? 0;
          const totalToWall = roundMm(gap + curF);
          const uName = lastU.cab.name || lastU.cab.label;
          const fixes: NonNullable<TrimRecommendation['quickFixes']> = [];
          if (totalToWall >= 50 && lastU.cab.width + (totalToWall - 38) <= 1067) {
            const addW = roundMm(totalToWall - 38);
            fixes.push({
              label: `Widen ${uName} +${formatDimension(addW, u, 0)} & 1½" Scribe`,
              patch: {
                width: roundMm(lastU.cab.width + addW),
                rightFillerWidth: 38,
                rightEndTreatment: 'raw',
                againstWallSide: 'right',
              },
            });
          }
          if (totalToWall <= 127) {
            fixes.push({
              label: `Close Gap with ${formatDimension(totalToWall, u, 0)} Scribe`,
              patch: {
                rightFillerWidth: totalToWall,
                rightEndTreatment: 'raw',
                againstWallSide: 'right',
              },
            });
          }
          if (fixes.length > 0) {
            recs.push({
              id: `small-gap-upper-wall-right-${lastU.cab.id}`,
              severity: 'recommended',
              kind: 'small_gap_filler',
              wallId: wall.id,
              wallName: wall.name,
              cabinetId: lastU.cab.id,
              cabinetLabel: lastU.cab.label,
              cabinetName: uName,
              locationHint: `Right Upper Wall Gap (${formatDimension(gap, u, 0)}) · ${wall.name}`,
              side: 'right',
              title: `Open ${formatDimension(gap, u, 0)} gap between ${uName} & right wall`,
              reason: `${uName} stops ${formatDimension(gap, u, 0)} short of the right wall with no window or hood in between.`,
              recommendation: `Widen ${uName} to fit cleanly with a 1½" scribe or close the gap with a flush upper wall scribe strip.`,
              preview3D: {
                cabinetId: lastU.cab.id,
                wallId: wall.id,
                side: 'right',
                visualKind: 'add_scribe_filler',
                previewWidthMm: Math.min(127, totalToWall),
                changeSummary: `Closes the ${formatDimension(gap, u, 0)} upper wall gap on ${uName}`,
              },
              quickFixes: fixes,
            });
          }
        }
      }

      // B3. Between Adjacent Wall Uppers Small Gap (ONLY when no window, hood, or tall cabinet sits in between!)
      for (let i = 0; i < primaryUppers.length - 1; i++) {
        const leftU = primaryUppers[i];
        const rightU = primaryUppers[i + 1];
        if (Math.abs(leftU.box.minY - rightU.box.minY) > 100) continue;
        const gap = roundMm(rightU.box.minX - leftU.box.maxX);
        if (gap < 10 || gap > 150) continue;
        if (
          isUpperSpanBlocked(
            leftU.box.maxX,
            rightU.box.minX,
            Math.min(leftU.box.minY, rightU.box.minY),
            Math.max(leftU.box.maxY, rightU.box.maxY),
          )
        ) {
          continue;
        }
        const lName = leftU.cab.name || leftU.cab.label;
        const rName = rightU.cab.name || rightU.cab.label;
        const fixes: NonNullable<TrimRecommendation['quickFixes']> = [];
        if (leftU.cab.width + gap <= 1067) {
          fixes.push({
            label: `Widen ${lName} +${formatDimension(gap, u, 0)} (Seamless)`,
            patch: { width: roundMm(leftU.cab.width + gap) },
          });
        }
        if (gap <= 127) {
          fixes.push({
            label: `Fill with ${formatDimension(gap, u, 0)} Filler Strip`,
            patch: {
              rightFillerWidth: roundMm((leftU.cab.rightFillerWidth ?? 0) + gap),
              rightEndTreatment: 'raw',
            },
          });
        }
        fixes.push({
          label: `Slide ${lName} Flush to ${rName}`,
          patch: { position: { ...leftU.cab.position, x: roundMm(leftU.cab.position.x + gap) } },
        });

        recs.push({
          id: `small-gap-upper-between-${leftU.cab.id}-${rightU.cab.id}`,
          severity: 'recommended',
          kind: 'small_gap_filler',
          wallId: wall.id,
          wallName: wall.name,
          cabinetId: leftU.cab.id,
          cabinetLabel: leftU.cab.label,
          cabinetName: lName,
          locationHint: `Upper Gap (${formatDimension(gap, u, 0)}) · ${lName} ↔ ${rName}`,
          side: 'right',
          title: `Unfilled ${formatDimension(gap, u, 0)} gap between ${lName} & ${rName}`,
          reason: `There is an open ${formatDimension(gap, u, 0)} gap between ${lName} and ${rName} with no window or hood between them.`,
          recommendation: `Widen ${lName} seamlessly to close the gap, slide flush, or add a ${formatDimension(gap, u, 0)} filler strip.`,
          preview3D: {
            cabinetId: leftU.cab.id,
            wallId: wall.id,
            side: 'right',
            visualKind: 'add_scribe_filler',
            previewWidthMm: Math.min(127, gap),
            changeSummary: `Closes the ${formatDimension(gap, u, 0)} gap between ${lName} & ${rName}`,
          },
          quickFixes: fixes,
        });
      }
    }

    // Ledgestone backsplash note on stone walls
    if (
      wall.hasLedgestoneBacksplash &&
      onWall.some((c) => c.type === 'wall' || c.type === 'appliance_cabinet')
    ) {
      recs.push({
        id: `stone-${wall.id}`,
        severity: 'info',
        kind: 'ledgestone_clearance',
        wallId: wall.id,
        wallName: wall.name,
        locationHint: wall.name,
        title: `Ledgestone backsplash clearance (${specs.backsplashAllowance}mm)`,
        reason:
          'Natural stone ledgestone varies 15–25mm thick; keep clearance where stone meets tall appliance sides.',
        recommendation: `Hold ${specs.backsplashAllowance}mm scribe allowance next to ledgestone on ${wall.name}.`,
      });
    }
  }

  // CROSS-WALL 90° INSIDE-CORNER DRAWER PULL-OUT & APPLIANCE HANDLE CLASH DETECTION!
  // Checks whether a drawer or hinged door near the corner on Back Wall will smash into
  // perpendicular cabinet/appliance handles on the intersecting 90° Return Wall (or vice versa).
  const perimeterWalls = room.walls.filter((w) => !isIslandWall(w));
  const layout = room.layoutPreset;
  if (perimeterWalls.length >= 2 && layout !== 'single_wall' && layout !== 'galley') {
    const backWall = perimeterWalls[0];
    const rightReturnWall = layout !== 'l_shape_left' ? perimeterWalls[1] : undefined;
    const leftReturnWall =
      layout === 'l_shape_left' ? perimeterWalls[1] : perimeterWalls[2];

    const checkInsideCornerPair = (
      primaryWall: typeof backWall,
      primarySide: 'right' | 'left',
      returnWall: typeof backWall,
      returnAtStart: boolean,
    ) => {
      const pFloor = cabinets
        .filter((c) => (c.wallId ?? room.walls[0]?.id) === primaryWall.id && c.type !== 'wall' && c.type !== 'floating_shelf' && c.type !== 'range_hood')
        .map((c) => ({ cab: c, box: getCabinetLocalBox(c) }));
      const rFloor = cabinets
        .filter((c) => (c.wallId ?? room.walls[0]?.id) === returnWall.id && c.type !== 'wall' && c.type !== 'floating_shelf' && c.type !== 'range_hood')
        .map((c) => ({ cab: c, box: getCabinetLocalBox(c) }));
      if (pFloor.length === 0 || rFloor.length === 0) return;

      // Closest floor cabinet to corner on Primary Wall
      const pCorner =
        primarySide === 'right'
          ? [...pFloor].sort((a, b) => b.box.maxX - a.box.maxX)[0]
          : [...pFloor].sort((a, b) => a.box.minX - b.box.minX)[0];
      // Closest floor cabinet to corner on Return Wall
      const rCorner = returnAtStart
        ? [...rFloor].sort((a, b) => a.box.minX - b.box.minX)[0]
        : [...rFloor].sort((a, b) => b.box.maxX - a.box.maxX)[0];

      const rProfile = getApplianceClearanceProfile(rCorner.cab);
      const pProfile = getApplianceClearanceProfile(pCorner.cab);
      const rReturnDepth = rCorner.box.maxZ - rCorner.box.minZ;
      const pPrimaryDepth = pCorner.box.maxZ - pCorner.box.minZ;

      // Check 1: TALL CABINET / FRIDGE / APPLIANCE TOWER BLOCKING A 90° INSIDE CORNER!
      // In real kitchens, full-height towers NEVER sit inside an L/U corner where a countertop runs in —
      // they create an unreachable dark cave and crash adjacent doors/uppers. Tall towers anchor outer ends!
      const rIsTall = isFullHeightTallUnit(rCorner.cab);
      const pIsTall = isFullHeightTallUnit(pCorner.cab);
      const rDistFromCorner = returnAtStart
        ? roundMm(rCorner.box.minX)
        : roundMm(returnWall.lengthMm - rCorner.box.maxX);
      const pDistFromCorner =
        primarySide === 'right'
          ? roundMm(primaryWall.lengthMm - pCorner.box.maxX)
          : roundMm(pCorner.box.minX);

      // Case 1A: Tall unit on Return Wall sits right at the 90° corner blocking Primary Wall's countertop!
      if (rIsTall && !pIsTall && rDistFromCorner <= 920) {
        const rName = rCorner.cab.name || rCorner.cab.label;
        const rTotalW = roundMm(rCorner.box.maxX - rCorner.box.minX);
        const outerEndX = returnAtStart
          ? roundMm(Math.max(0, returnWall.lengthMm - rTotalW - 38))
          : 38;
        recs.push({
          id: `tall-blocks-corner-${rCorner.cab.id}`,
          severity: 'action',
          kind: 'tall_blocks_corner',
          wallId: returnWall.id,
          wallName: returnWall.name,
          cabinetId: rCorner.cab.id,
          cabinetLabel: rCorner.cab.label,
          cabinetName: rName,
          locationHint: `90° Corner Trap · ${returnWall.name}`,
          side: returnAtStart ? 'left' : 'right',
          title: `Gotcha: ${rName} blocks the 90° countertop corner`,
          reason: `Placing a full-height tower (${formatDimension(rCorner.cab.height, u, 0)} tall) directly at the inside 90° corner creates a dark, unusable dead cave at the end of ${primaryWall.name}'s countertop and blocks adjacent upper cabinets/doors.`,
          recommendation: `Real-world best practice: move ${rName} to the far outer end of ${returnWall.name} and keep the 90° corner open countertop-to-countertop.`,
          preview3D: {
            cabinetId: rCorner.cab.id,
            wallId: returnWall.id,
            side: returnAtStart ? 'left' : 'right',
            visualKind: 'tall_corner_trap',
            previewWidthMm: 610,
            changeSummary: `Moves ${rName} to the outer end of ${returnWall.name} so the 90° corner stays open & usable`,
          },
          quickFixes: [
            {
              label: `Move ${rName} to Outer End`,
              patch: {
                position: { ...rCorner.cab.position, x: outerEndX },
                ...(returnAtStart
                  ? { leftFillerWidth: 0, rightFillerWidth: 38, rightEndTreatment: 'raw' as ExposedEndTreatment }
                  : { rightFillerWidth: 0, leftFillerWidth: 38, leftEndTreatment: 'raw' as ExposedEndTreatment }),
              },
            },
          ],
        });
      }

      // Case 1B: Tall unit on Primary Back Wall sits right inside the 90° corner blocking Return Wall's countertop!
      if (pIsTall && !rIsTall && pDistFromCorner <= 920) {
        const pName = pCorner.cab.name || pCorner.cab.label;
        const pTotalW = roundMm(pCorner.box.maxX - pCorner.box.minX);
        const outerEndX =
          primarySide === 'right'
            ? 38
            : roundMm(Math.max(0, primaryWall.lengthMm - pTotalW - 38));
        recs.push({
          id: `tall-blocks-corner-${pCorner.cab.id}`,
          severity: 'action',
          kind: 'tall_blocks_corner',
          wallId: primaryWall.id,
          wallName: primaryWall.name,
          cabinetId: pCorner.cab.id,
          cabinetLabel: pCorner.cab.label,
          cabinetName: pName,
          locationHint: `90° Corner Trap · ${primaryWall.name}`,
          side: primarySide,
          title: `Gotcha: ${pName} blocks the 90° inside corner`,
          reason: `Putting a full-height tower (${formatDimension(pCorner.cab.height, u, 0)} tall) tight into the 90° corner blocks ${returnWall.name}'s countertop return and creates an awkward dead pocket.`,
          recommendation: `Move ${pName} to the free outer end of ${primaryWall.name} so both countertops meet cleanly at 90°.`,
          preview3D: {
            cabinetId: pCorner.cab.id,
            wallId: primaryWall.id,
            side: primarySide,
            visualKind: 'tall_corner_trap',
            previewWidthMm: 610,
            changeSummary: `Moves ${pName} to the free outer end of ${primaryWall.name}`,
          },
          quickFixes: [
            {
              label: `Move ${pName} to Outer End`,
              patch: {
                position: { ...pCorner.cab.position, x: outerEndX },
              },
            },
          ],
        });
      }

      // Check 2: Primary Wall's corner cabinet — check BOTH handle/drawer clearance AND sealing the 90° corner gap to meet Return Wall!
      const pDistFromCornerWall =
        primarySide === 'right'
          ? roundMm(primaryWall.lengthMm - pCorner.box.maxX)
          : roundMm(pCorner.box.minX);
      const pCornerFiller =
        primarySide === 'right'
          ? (pCorner.cab.rightFillerWidth ?? 0)
          : (pCorner.cab.leftFillerWidth ?? 0);
      const pNeededClearanceMm = roundMm(
        rReturnDepth + Math.max(76, rProfile.handleProjectionMm + 32),
      );
      const pActualFaceDistFromCorner = roundMm(pDistFromCornerWall + pCornerFiller);
      const pTotalWithoutCornerFiller =
        pCorner.cab.width +
        (primarySide === 'right' ? (pCorner.cab.leftFillerWidth ?? 0) : (pCorner.cab.rightFillerWidth ?? 0));

      const pHasClash =
        !(pIsTall && !rIsTall) &&
        (hasActiveDrawers(pCorner.cab) || pCorner.cab.doorConfig.count > 0) &&
        (pActualFaceDistFromCorner < pNeededClearanceMm ||
          (hasActiveDrawers(pCorner.cab) && hasActiveDrawers(rCorner.cab) && pCornerFiller < 76));
      // Also flag if there is an open visible gap between Return Wall's front (610mm) and Primary Wall's corner cabinet/filler!
      const pHasUnsealedCornerGap =
        !(pIsTall && !rIsTall) &&
        !pHasClash &&
        pDistFromCornerWall > rReturnDepth + 6 &&
        pActualFaceDistFromCorner <= rReturnDepth + 420;

      if (pHasClash || pHasUnsealedCornerGap) {
        const minRecFiller = rProfile.handleProjectionMm >= 60 ? 102 : 76;
        // Exact filler width to bridge dead-flush from cabinet box all the way to Return Wall's 610mm front!
        const exactBridgeFiller = roundMm(
          Math.max(minRecFiller, Math.min(305, pActualFaceDistFromCorner - rReturnDepth)),
        );
        const recFillerMm = pHasUnsealedCornerGap ? exactBridgeFiller : minRecFiller;
        const pName = pCorner.cab.name || pCorner.cab.label;
        const rName = rCorner.cab.name || rCorner.cab.label;
        // Anchor the outer edge of the filler dead-flush at `rReturnDepth` (610mm from corner wall) so BOTH sides meet cleanly!
        const safePShiftX =
          primarySide === 'right'
            ? Math.max(0, roundMm(primaryWall.lengthMm - rReturnDepth - recFillerMm - pTotalWithoutCornerFiller))
            : roundMm(rReturnDepth);

        recs.push({
          id: pHasClash
            ? `corner-pull-clash-${pCorner.cab.id}-${rCorner.cab.id}`
            : `corner-gap-seal-${pCorner.cab.id}-${rCorner.cab.id}`,
          severity: 'action',
          kind: pHasClash ? 'handle_clearance' : 'inside_corner_clearance',
          wallId: primaryWall.id,
          wallName: primaryWall.name,
          cabinetId: pCorner.cab.id,
          cabinetLabel: pCorner.cab.label,
          cabinetName: pName,
          locationHint: `90° Corner next to ${rName}`,
          side: primarySide,
          title: pHasClash
            ? `${pName} ${hasActiveDrawers(pCorner.cab) ? 'pull-out/drawers' : 'door'} will hit ${rName} at 90° corner`
            : `Extend ${primarySide} corner filler on ${pName} to seal 90° gap`,
          reason: pHasClash
            ? `${rName} on ${returnWall.name} extends ${formatDimension(rReturnDepth, u, 0)} deep plus ~${formatDimension(rProfile.handleProjectionMm, u, 1)} handle projection. Pulling out ${pName} with only ${formatDimension(pActualFaceDistFromCorner, u, 0)} corner offset will collide with ${rName}'s front/handles.`
            : `There is an open ${formatDimension(roundMm(pDistFromCornerWall - rReturnDepth), u, 0)} gap between ${pName} and ${returnWall.name}'s front edge — without a real ${formatDimension(recFillerMm, u, 0)} corner filler strip here, the dead corner stays exposed and isn't counted in your Cut List.`,
          recommendation: `Add a real ${formatDimension(recFillerMm, u, 0)} corner filler strip on the ${primarySide} side of ${pName} extending flush to ${returnWall.name} (clickable in 3D & included in Cut List / Material Calculator).`,
          preview3D: {
            cabinetId: pCorner.cab.id,
            wallId: primaryWall.id,
            side: primarySide,
            visualKind: 'handle_clearance',
            previewWidthMm: recFillerMm,
            changeSummary: `Extends real ${formatDimension(recFillerMm, u, 0)} corner filler on ${pName} flush to ${returnWall.name}`,
          },
          quickFixes: [
            {
              label: pHasClash
                ? `+ ${recFillerMm >= 100 ? '4"' : '3"'} Corner Filler (Flush to Corner)`
                : `+ Seal Corner with ${formatDimension(recFillerMm, u, 0)} Filler`,
              patch: {
                position: { ...pCorner.cab.position, x: safePShiftX },
                ...(primarySide === 'right'
                  ? { rightFillerWidth: recFillerMm, rightEndTreatment: 'raw' as ExposedEndTreatment }
                  : { leftFillerWidth: recFillerMm, leftEndTreatment: 'raw' as ExposedEndTreatment }),
              },
            },
          ],
        });
      }

      // Check 2B: Return Wall's corner cabinet — check BOTH handle/drawer clearance AND sealing the 90° corner gap to meet Primary Wall!
      const rDistFromCornerWall = returnAtStart
        ? roundMm(rCorner.box.minX)
        : roundMm(returnWall.lengthMm - rCorner.box.maxX);
      const rCornerFiller = returnAtStart
        ? (rCorner.cab.leftFillerWidth ?? 0)
        : (rCorner.cab.rightFillerWidth ?? 0);
      const rActualFaceDistFromCorner = roundMm(rDistFromCornerWall + rCornerFiller);
      const rNeededClearanceMm = roundMm(
        pPrimaryDepth + Math.max(76, pProfile.handleProjectionMm + 32),
      );
      const rNeedsPullClearance =
        !(rIsTall && !pIsTall) &&
        (hasActiveDrawers(rCorner.cab) || rCorner.cab.doorConfig.count > 0) &&
        (rActualFaceDistFromCorner < rNeededClearanceMm ||
          (hasActiveDrawers(rCorner.cab) && hasActiveDrawers(pCorner.cab) && rCornerFiller < 76));
      const rHasUnsealedCornerGap =
        !(rIsTall && !pIsTall) &&
        !rNeedsPullClearance &&
        rDistFromCornerWall > pPrimaryDepth + 6 &&
        rActualFaceDistFromCorner <= pPrimaryDepth + 420;

      if (rNeedsPullClearance || rHasUnsealedCornerGap) {
        const isDeepApp = pProfile.isAppliance && pProfile.handleProjectionMm >= 55;
        const minRecFiller = isDeepApp ? 102 : 76;
        const exactBridgeFiller = roundMm(
          Math.max(minRecFiller, Math.min(305, rActualFaceDistFromCorner - pPrimaryDepth)),
        );
        const recFillerMm = rHasUnsealedCornerGap ? exactBridgeFiller : minRecFiller;
        const rName = rCorner.cab.name || rCorner.cab.label;
        const pName = pCorner.cab.name || pCorner.cab.label;
        const rSide: 'left' | 'right' = returnAtStart ? 'left' : 'right';
        const rTotalWithoutCornerFiller =
          rCorner.cab.width + (returnAtStart ? (rCorner.cab.rightFillerWidth ?? 0) : (rCorner.cab.leftFillerWidth ?? 0));
        // Anchor outer edge of the filler dead-flush at `pPrimaryDepth` (610mm from corner wall) so BOTH sides meet cleanly!
        const safeShiftX = returnAtStart
          ? roundMm(pPrimaryDepth)
          : Math.max(0, roundMm(returnWall.lengthMm - pPrimaryDepth - recFillerMm - rTotalWithoutCornerFiller));

        recs.push({
          id: rNeedsPullClearance
            ? `${isDeepApp ? 'corner-app-clash' : 'corner-pull-clash'}-${rCorner.cab.id}-${pCorner.cab.id}`
            : `corner-gap-seal-${rCorner.cab.id}-${pCorner.cab.id}`,
          severity: 'action',
          kind: rNeedsPullClearance
            ? isDeepApp
              ? 'appliance_clearance'
              : 'handle_clearance'
            : 'inside_corner_clearance',
          wallId: returnWall.id,
          wallName: returnWall.name,
          cabinetId: rCorner.cab.id,
          cabinetLabel: rCorner.cab.label,
          cabinetName: rName,
          locationHint: `90° Corner facing ${pName}`,
          side: rSide,
          title: rNeedsPullClearance
            ? `${rName} ${hasActiveDrawers(rCorner.cab) ? 'pull-out/drawers' : 'door'} will hit ${pName} at 90° corner`
            : `Extend ${rSide} corner filler on ${rName} to seal 90° gap`,
          reason: rNeedsPullClearance
            ? isDeepApp
              ? `${pName} has a deep ~${formatDimension(pProfile.handleProjectionMm, u, 1)} handle projecting past the 90° corner — standard 3" corner clearance isn't enough when opening ${rName}.`
              : `${rName} and ${pName} meet at a 90° inside corner — without a ${recFillerMm >= 100 ? '4"' : '3"'} (${recFillerMm}mm) corner filler strip on both sides, pulling out drawers/trash bins will smash into the perpendicular pulls.`
            : `There is an open ${formatDimension(roundMm(rDistFromCornerWall - pPrimaryDepth), u, 0)} gap between ${rName} and ${primaryWall.name}'s front edge — add a real ${formatDimension(recFillerMm, u, 0)} corner filler strip so both sides meet cleanly and the lumber is counted in your Cut List.`,
          recommendation: `Add a real ${formatDimension(recFillerMm, u, 0)} corner filler strip on the ${rSide} side of ${rName} extending flush to ${primaryWall.name} (clickable in 3D & included in Cut List / Material Calculator).`,
          preview3D: {
            cabinetId: rCorner.cab.id,
            wallId: returnWall.id,
            side: rSide,
            visualKind: 'handle_clearance',
            previewWidthMm: recFillerMm,
            changeSummary: `Extends real ${formatDimension(recFillerMm, u, 0)} corner filler on ${rName} flush to ${primaryWall.name}`,
          },
          quickFixes: [
            {
              label: rNeedsPullClearance
                ? `+ ${recFillerMm >= 100 ? '4"' : '3"'} Corner Filler (Flush to Corner)`
                : `+ Seal Corner with ${formatDimension(recFillerMm, u, 0)} Filler`,
              patch: {
                position: { ...rCorner.cab.position, x: safeShiftX },
                ...(rSide === 'left'
                  ? { leftFillerWidth: recFillerMm, leftEndTreatment: 'raw' as ExposedEndTreatment }
                  : { rightFillerWidth: recFillerMm, rightEndTreatment: 'raw' as ExposedEndTreatment }),
              },
            },
          ],
        });
      }
    };

    if (rightReturnWall) {
      checkInsideCornerPair(backWall, 'right', rightReturnWall, true);
    }
    if (leftReturnWall) {
      checkInsideCornerPair(backWall, 'left', leftReturnWall, false);
    }
  }

  // REAL-WORLD KITCHEN WORKFLOW & DESIGN GOTCHAS (Tall Splitting Counter, Low Upper Over Cooktop, DW Distance, Tight Island Aisle!)
  for (const wall of room.walls) {
    const isIsland = isIslandWall(wall);
    const onWall = cabinets.filter((c) => (c.wallId ?? room.walls[0]?.id) === wall.id);
    if (onWall.length === 0) continue;

    // 1. Tight Island Walkway Check (< 36" traps open oven/dishwasher doors!)
    if (isIsland) {
      const aisleMm = wall.islandAisleMm ?? 1140;
      if (aisleMm < 914) {
        recs.push({
          id: `tight-aisle-${wall.id}`,
          severity: 'action',
          kind: 'layout_gotcha',
          wallId: wall.id,
          wallName: wall.name,
          locationHint: `${wall.name} · Alleyway`,
          title: `Tight island walkway (${formatDimension(aisleMm, u, 0)} < 36" min)`,
          reason:
            'With less than 36" between perimeter base fronts and the island, opening a 27" dishwasher or oven door completely blocks the walkway.',
          recommendation:
            'Widen the island alleyway to at least 42" (1-cook NKBA) or 48" (2-cook NKBA) in the Island inspector.',
        });
      }
    }

    const wallBoxes = onWall.map((c) => ({ cab: c, box: getCabinetLocalBox(c) }));
    const floorBases = wallBoxes.filter(
      ({ cab }) => cab.type !== 'wall' && cab.type !== 'floating_shelf' && cab.type !== 'range_hood' && !isFullHeightTallUnit(cab),
    );
    const tallUnits = wallBoxes.filter(({ cab }) => isFullHeightTallUnit(cab));
    const wallUppers = wallBoxes.filter(({ cab }) => cab.type === 'wall');

    // 2. Tall Tower / Fridge Awkwardly Splitting a Continuous Countertop Run on the Same Wall
    for (const { cab: tall, box: tBox } of tallUnits) {
      const hasBaseOnLeft = floorBases.some(({ box: b }) => b.maxX <= tBox.minX + 40);
      const hasBaseOnRight = floorBases.some(({ box: b }) => b.minX >= tBox.maxX - 40);
      if (hasBaseOnLeft && hasBaseOnRight) {
        const tName = tall.name || tall.label;
        const tWidth = roundMm(tBox.maxX - tBox.minX);
        recs.push({
          id: `tall-splits-counter-${tall.id}`,
          severity: 'recommended',
          kind: 'layout_gotcha',
          wallId: wall.id,
          wallName: wall.name,
          cabinetId: tall.id,
          cabinetLabel: tall.label,
          cabinetName: tName,
          locationHint: `Mid-wall · ${wall.name}`,
          side: 'right',
          title: `Gotcha: ${tName} chops ${wall.name}'s countertop in half`,
          reason:
            'Placing a full-height cabinet or fridge in the middle of a base run breaks up valuable prep countertop into small disconnected pieces.',
          recommendation: `Real-world best practice: anchor ${tName} at the outer end of ${wall.name} to keep one long uninterrupted prep counter.`,
          preview3D: {
            cabinetId: tall.id,
            wallId: wall.id,
            side: 'right',
            visualKind: 'tall_corner_trap',
            previewWidthMm: 45,
            changeSummary: `Moves ${tName} to the outer end of ${wall.name}`,
          },
          quickFixes: [
            {
              label: `Move ${tName} to Right End`,
              patch: {
                position: { ...tall.position, x: roundMm(Math.max(0, wall.lengthMm - tWidth - 38)) },
              },
            },
          ],
        });
      }
    }

    // 3. Wall Upper Hanging Too Low Over a Range or Induction Cooktop (< 30" / 762mm Fire & Hood Code!)
    const cooktops = wallBoxes.filter(
      ({ cab }) =>
        cab.type === 'induction_cooktop_base' ||
        getApplianceClearanceProfile(cab).category === 'range',
    );
    for (const { cab: cook, box: cBox } of cooktops) {
      for (const { cab: up, box: uBox } of wallUppers) {
        const overlapsX = uBox.minX < cBox.maxX - 25 && uBox.maxX > cBox.minX + 25;
        const minSafeBottomY = 1676; // 36" (914mm) counter + 30" (762mm) NKBA/code clearance
        if (overlapsX && uBox.minY < minSafeBottomY - 15) {
          const upName = up.name || up.label;
          const cookName = cook.name || cook.label;
          recs.push({
            id: `upper-cooktop-low-${up.id}`,
            severity: 'action',
            kind: 'layout_gotcha',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: up.id,
            cabinetLabel: up.label,
            cabinetName: upName,
            locationHint: `Above ${cookName} · ${wall.name}`,
            side: 'left',
            title: `Fire/Hood Gotcha: ${upName} sits too low over ${cookName}`,
            reason: `${upName} hangs at ${formatDimension(uBox.minY, u, 0)} off the floor (only ${formatDimension(Math.max(0, uBox.minY - 914), u, 0)} above cooking surface). NKBA & code require at least 30" (66" off floor) above cooktops/ranges for heat safety and range hood clearance.`,
            recommendation: `Raise ${upName} to 66" (1676mm) off floor (with shorter over-hood height) or move it beside the cooktop.`,
            preview3D: {
              cabinetId: up.id,
              wallId: wall.id,
              side: 'left',
              visualKind: 'tall_corner_trap',
              previewWidthMm: 38,
              changeSummary: `Raises ${upName} to 66" (1676mm) for safe 30" range hood clearance`,
            },
            quickFixes: [
              {
                label: 'Raise to 66" (30" Clearance)',
                patch: {
                  position: { ...up.position, y: 1676 },
                  height: Math.min(up.height, 576),
                },
              },
            ],
          });
        }
      }
    }

    // 4. Dishwasher Far From Sink Base (> 36" / 914mm breaks plumbing & drip-free workflow!)
    const sinks = wallBoxes.filter(({ cab }) => cab.type === 'sink_base');
    const dishwashers = wallBoxes.filter(
      ({ cab }) => getApplianceClearanceProfile(cab).category === 'dishwasher',
    );
    for (const { cab: dw, box: dwBox } of dishwashers) {
      if (sinks.length === 0) continue;
      const nearestGapMm = Math.min(
        ...sinks.map(({ box: sBox }) => {
          if (dwBox.maxX <= sBox.minX) return sBox.minX - dwBox.maxX;
          if (sBox.maxX <= dwBox.minX) return dwBox.minX - sBox.maxX;
          return 0;
        }),
      );
      if (nearestGapMm > 914) {
        const dwName = dw.name || dw.label;
        recs.push({
          id: `dw-far-sink-${dw.id}`,
          severity: 'recommended',
          kind: 'layout_gotcha',
          wallId: wall.id,
          wallName: wall.name,
          cabinetId: dw.id,
          cabinetLabel: dw.label,
          cabinetName: dwName,
          locationHint: `${wall.name} · Plumbing Workflow`,
          title: `Workflow Gotcha: ${dwName} is ${formatDimension(nearestGapMm, u, 0)} from your sink`,
          reason:
            'Dishwashers tie directly into the sink drain/water supply and should sit immediately beside the sink base (NKBA max 36") so you never carry dripping dishes across the floor.',
          recommendation: `Slide ${dwName} directly next to your sink base cabinet.`,
        });
      }
    }
  }

  // Dynamic 3D World-Space Extension, Swing & Workflow Clearance Checks
  // (Fridge doors into adjacent oven/range handles, extended drawers/trash pull-outs hitting perpendicular units,
  //  cross-aisle opposing oven/dishwasher/fridge/island drawer collisions, island stools overhang, landing zones!)
  const dynamicWorkflowRecs = analyzeDynamicClearancesAndWorkflow(room, cabinets, specs);
  const existingCornerCabinetIds = new Set(
    recs
      .filter(
        (r) =>
          r.id.startsWith('corner-pull-clash-') ||
          r.id.startsWith('corner-app-clash-') ||
          r.id.startsWith('corner-gap-seal-') ||
          r.id.startsWith('tall-blocks-corner-'),
      )
      .map((r) => r.cabinetId)
      .filter((id): id is string => Boolean(id)),
  );
  for (const dyn of dynamicWorkflowRecs) {
    // Avoid duplicating a 90° corner clash that already has a 1-tap corner filler / tall-corner quick-fix
    if (
      dyn.id.startsWith('workflow-sweep-hit-') &&
      dyn.cabinetId &&
      existingCornerCabinetIds.has(dyn.cabinetId)
    ) {
      continue;
    }
    recs.push(dyn);
  }

  // Countertop Finished Height & Area Check (~36" NKBA standard)
  const ctSummary = computeRoomCountertops(room, cabinets, specs);
  if (ctSummary.segments.length > 0) {
    recs.push({
      id: `countertop-${room.id}`,
      severity: ctSummary.heightStatus === 'optimal_36' ? 'info' : 'recommended',
      kind: 'countertop_height',
      title: `Countertops: ${ctSummary.totalAreaSqFt} sq ft · ${roundMm(ctSummary.finishedCounterHeightMm / 25.4, 1)}" finished height`,
      reason: ctSummary.heightLabel,
      recommendation:
        ctSummary.heightStatus === 'optimal_36'
          ? 'Right in the NKBA 36" sweet spot (base box + countertop slab).'
          : 'Adjust countertop thickness or base cabinet height in Room & Countertops to hit 36" finished height.',
    });
  }

  // Crown Molding & Upper-to-Ceiling Gap Summary
  if (totalCrownMm > 0 && maxUpperTopY > 0) {
    const ceilingGapMm = roundMm(room.ceilingHeightMm - maxUpperTopY);
    const crownFeet = Math.ceil((totalCrownMm * 1.15) / MM_PER_FOOT);
    if (ceilingGapMm >= 40 && ceilingGapMm <= 180) {
      recs.push({
        id: `crown-${room.id}`,
        severity: 'info',
        kind: 'crown_molding',
        title: `Crown Molding (${formatDimension(ceilingGapMm, u, 1)} to ceiling · ~${crownFeet} lin. ft)`,
        reason: `Wall uppers top out ${formatDimension(ceilingGapMm, u, 1)} below your ${formatDimension(room.ceilingHeightMm, u, 0)} ceiling.`,
        recommendation: `Install crown starter riser + crown molding (~${crownFeet} ft incl. 15% miter waste).`,
        estimatedLinearMm: roundMm(totalCrownMm * 1.15),
      });
    } else if (ceilingGapMm > 180) {
      recs.push({
        id: `crown-tall-${room.id}`,
        severity: 'info',
        kind: 'crown_molding',
        title: `${formatDimension(ceilingGapMm, u, 0)} open gap above uppers`,
        reason: `Your uppers sit ${formatDimension(ceilingGapMm, u, 0)} below your ${formatDimension(room.ceilingHeightMm, u, 0)} ceiling.`,
        recommendation: `Open Room & Ceiling Studio to stack transom uppers or run taller uppers cleanly to the ceiling (~${crownFeet} ft crown).`,
        estimatedLinearMm: roundMm(totalCrownMm * 1.15),
      });
    }
  }

  // Under-Cabinet Light Rail (ONLY when explicitly enabled)
  if (totalUpperLightRailMm > 0 && specs.showUnderCabLightRail) {
    const lrFeet = Math.ceil((totalUpperLightRailMm * 1.15) / MM_PER_FOOT);
    recs.push({
      id: `light-rail-${room.id}`,
      severity: 'info',
      kind: 'light_rail',
      title: `Under-Cabinet Light Rail (~${lrFeet} lin. ft)`,
      reason: 'Under-cabinet light rail molding is enabled in Room / Trim settings.',
      recommendation: `Rip a 28mm (1-1/8") matching hardwood light rail strip (~${lrFeet} ft incl. 15% waste).`,
      estimatedLinearMm: roundMm(totalUpperLightRailMm * 1.15),
    });
  }

  // Continuous 1/4" Toe-Kick Skin
  if (totalToeKickSkinMm > 0) {
    const tkFeet = Math.ceil((totalToeKickSkinMm * 1.15) / MM_PER_FOOT);
    recs.push({
      id: `toekick-skin-${room.id}`,
      severity: 'info',
      kind: 'toe_kick_skin',
      title: `Continuous Toe-Kick Skin (~${tkFeet} lin. ft)`,
      reason: 'Covers ladder-base seams and floor-scribing shims across base & island runs.',
      recommendation: `Cut continuous 1/4" toe-kick strips (${formatDimension(specs.toeKickHeight, u, 0)} tall, ~${tkFeet} ft)${
        exposedBaseEndsCount > 0 ? ` with 45° mitered returns at ${exposedBaseEndsCount} exposed end(s).` : '.'
      }`,
      estimatedLinearMm: roundMm(totalToeKickSkinMm * 1.15),
    });
  }

  return recs;
}
