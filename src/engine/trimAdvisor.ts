import type { Cabinet, ExposedEndTreatment, Room } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { formatDimension, roundMm } from '../utils/units';
import { getCabinetLocalBox, getWallInsideCornerReserves } from './layoutEngine';
import { computeRoomCountertops } from './countertopEngine';

export type TrimAdviceKind =
  | 'exposed_joinery_end'
  | 'exposed_end_panel'
  | 'wall_scribe_filler'
  | 'inside_corner_clearance'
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
    | 'island_wrap';
  /** Width/thickness of proposed trim piece in mm for the glowing 3D preview */
  previewWidthMm?: number;
  /** Plain-English 1-line summary of exactly what changes when applied */
  changeSummary: string;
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
    const isIsland = wall.name.toLowerCase().includes('island');
    const onWall = cabinets.filter((c) => (c.wallId ?? room.walls[0]?.id) === wall.id);
    if (onWall.length === 0) continue;

    const cornerReserves = getWallInsideCornerReserves(room, wall);
    const boxes = onWall.map((c) => ({ cab: c, box: getCabinetLocalBox(c) }));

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
      if (cab.type === 'undercounter_appliance_opening' || cab.type === 'floating_shelf') continue;

      const isWallUpper = cab.type === 'wall';
      const friendlyName = cab.name || cab.label;
      if (isWallUpper) {
        totalUpperLightRailMm += cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0);
        totalCrownMm += cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0);
        maxUpperTopY = Math.max(maxUpperTopY, box.maxY);
      } else {
        totalToeKickSkinMm += cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0);
      }

      // Check real-world 90° Inside Corner Clearance on L/U-shape return walls!
      const neededStartCorner = isWallUpper
        ? cornerReserves.startUpperMm
        : cornerReserves.startBaseMm;
      if (neededStartCorner > 0 && box.minX < neededStartCorner - 80) {
        recs.push({
          id: `corner-start-${cab.id}`,
          severity: 'action',
          kind: 'inside_corner_clearance',
          wallId: wall.id,
          wallName: wall.name,
          cabinetId: cab.id,
          cabinetLabel: cab.label,
          cabinetName: friendlyName,
          locationHint: `Inside 90° Corner · ${wall.name}`,
          side: 'left',
          title: `${friendlyName} sits inside the 90° corner depth`,
          reason: `The intersecting perpendicular wall cabinets extend ${formatDimension(neededStartCorner - 76, u, 0)} into this corner — without a ${isWallUpper ? '2"' : '3"'} L-corner clearance, doors and drawers will crash at 90°.`,
          recommendation: `Shift ${friendlyName} clear of the corner and add a flush ${isWallUpper ? '50mm (2")' : '76mm (3")'} corner filler strip.`,
          preview3D: {
            cabinetId: cab.id,
            wallId: wall.id,
            side: 'left',
            visualKind: 'corner_clearance',
            previewWidthMm: isWallUpper ? 50 : 76,
            changeSummary: `Shifts ${friendlyName} out of the 90° corner & adds a ${isWallUpper ? '2"' : '3"'} corner filler`,
          },
          quickFixes: [
            {
              label: `Shift Clear + ${isWallUpper ? '2"' : '3"'} Corner Filler`,
              patch: {
                position: {
                  ...cab.position,
                  x: Math.max(0, neededStartCorner - (isWallUpper ? 50 : 76)),
                },
                leftFillerWidth: isWallUpper ? 50 : 76,
                leftEndTreatment: 'raw',
              },
            },
          ],
        });
      }

      const checkSide = (side: 'left' | 'right') => {
        const edgeX = side === 'left' ? box.minX : box.maxX;
        const fillerW = side === 'left' ? (cab.leftFillerWidth ?? 0) : (cab.rightFillerWidth ?? 0);
        const currentTreatment: ExposedEndTreatment =
          (side === 'left' ? cab.leftEndTreatment : cab.rightEndTreatment) ?? 'raw';
        const sideLabel = side === 'left' ? 'Left' : 'Right';

        const againstWall =
          !isIsland &&
          ((side === 'left' && edgeX <= tol && neededStartCorner === 0) ||
            (side === 'right' && Math.abs(wall.lengthMm - edgeX) <= tol));

        const neighbor = boxes.find(({ cab: other, box: ob }) => {
          if (other.id === cab.id) return false;
          const touchesEdge =
            side === 'left'
              ? Math.abs(ob.maxX - edgeX) <= tol
              : Math.abs(ob.minX - edgeX) <= tol;
          if (!touchesEdge) return false;
          const coversVertically = ob.minY <= box.minY + 15 && ob.maxY >= box.maxY - 15;
          const coversDepth = ob.maxZ >= box.maxZ - 40;
          return coversVertically && coversDepth;
        });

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

        // Hidden / Wasted End Panel buried against a wall or flush neighbor cabinet
        if (
          (againstWall || neighbor) &&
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
            reason: againstWall
              ? `This ${side} side touches drywall — a decorative end panel will never be visible.`
              : `This ${side} side sits flush against ${neighbor?.cab.name} — an end panel between two flush boxes wastes wood.`,
            recommendation: againstWall
              ? 'Replace with a 1½" wall scribe strip.'
              : 'Remove the hidden end panel.',
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side,
              visualKind: 'remove_conflict',
              previewWidthMm: 19,
              changeSummary: againstWall
                ? `Removes hidden ${side} end panel & adds 1½" wall scribe`
                : `Removes hidden ${side} end panel between flush cabinets`,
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

        // 1. Wall-End Scribe Filler Check (NKBA: 25–38mm against walls)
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

        // 2. Floating Wall Scribe Check (Wide >22mm filler sticking out into open air!)
        if (!againstWall && !neighbor && fillerW > 22 && !(side === 'left' && neededStartCorner > 0)) {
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
              'Wide wall scribe strips belong against drywall or corners — on a freestanding open end, a decorative end panel is cleaner.',
            recommendation: 'Swap the floating filler for a flush Shaker End Panel or clear it.',
            preview3D: {
              cabinetId: cab.id,
              wallId: wall.id,
              side,
              visualKind: 'add_shaker_end',
              previewWidthMm: 19,
              changeSummary: `Replaces ${side} floating filler with a flush 3/4" Shaker End Panel`,
            },
            quickFixes: [
              {
                label: 'Swap to Flush Shaker End',
                patch: {
                  [fillerProp]: 0,
                  [endProp]: 'applied_shaker_panel' as ExposedEndTreatment,
                },
              },
              {
                label: 'Clear Open Filler',
                patch: { [fillerProp]: 0 },
              },
            ],
          });
          return;
        }

        // 3. Exposed Open End Check (ONLY if open end, no neighbor, no filler, and still raw!)
        if (!againstWall && !neighbor && fillerW === 0) {
          if (isWallUpper) {
            totalUpperLightRailMm += cab.depth;
            totalCrownMm += cab.depth;
          } else {
            exposedBaseEndsCount += 1;
            totalToeKickSkinMm += Math.max(0, cab.depth - specs.toeKickDepth);
          }

          if (currentTreatment === 'raw') {
            const isScrewJoinery = cab.joineryMethod === 'screw_staple';
            recs.push({
              id: `exposed-${cab.id}-${side}`,
              severity: isScrewJoinery ? 'action' : 'recommended',
              kind: isScrewJoinery ? 'exposed_joinery_end' : 'exposed_end_panel',
              wallId: wall.id,
              wallName: wall.name,
              cabinetId: cab.id,
              cabinetLabel: cab.label,
              cabinetName: friendlyName,
              locationHint: `${sideLabel} exposed end · ${wall.name}`,
              side,
              title: isScrewJoinery
                ? `Cover exposed ${side} side of ${friendlyName}`
                : `Finish open ${side} end on ${friendlyName}`,
              reason: isScrewJoinery
                ? `${friendlyName} uses Screws & Staples — this open ${side} side will show screw heads and raw plywood plies.`
                : `This ${side} side is visible to the room and currently shows a raw plywood carcass gable.`,
              recommendation: `Adds a matching 3/4" Shaker End Panel (pulled flush with closed doors, screwed from inside so zero fasteners show) or 1/4" veneer skin.`,
              preview3D: {
                cabinetId: cab.id,
                wallId: wall.id,
                side,
                visualKind: 'add_shaker_end',
                previewWidthMm: 19,
                changeSummary: `Applies matching 3/4" Flush Shaker End Panel to ${side} side of ${friendlyName}`,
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
                ...(isScrewJoinery
                  ? [
                      {
                        label: 'Lamello + Veneer',
                        patch: {
                          joineryMethod: 'zeta_p2' as const,
                          [fillerProp]: 0,
                          [endProp]: 'finished_veneer' as ExposedEndTreatment,
                        },
                      },
                    ]
                  : []),
              ],
            });
          }
        }
      };

      checkSide('left');
      checkSide('right');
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
