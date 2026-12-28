import type { Cabinet, ExposedEndTreatment, Room } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { roundMm } from '../utils/units';
import { getCabinetLocalBox } from './layoutEngine';

export type TrimAdviceKind =
  | 'exposed_joinery_end'
  | 'exposed_end_panel'
  | 'wall_scribe_filler'
  | 'crown_molding'
  | 'light_rail'
  | 'toe_kick_skin'
  | 'ledgestone_clearance';

export interface TrimRecommendation {
  id: string;
  severity: 'action' | 'recommended' | 'info';
  kind: TrimAdviceKind;
  wallId?: string;
  wallName?: string;
  cabinetId?: string;
  cabinetLabel?: string;
  side?: 'left' | 'right';
  title: string;
  reason: string;
  recommendation: string;
  /** Optional 1-tap quick fix actions */
  quickFixes?: {
    label: string;
    patch: Partial<Cabinet>;
  }[];
  /** Optional linear measurement estimate in mm (for crown, light rail, toe-kick skin) */
  estimatedLinearMm?: number;
}

/**
 * Deterministic Kitchen Trim, Exposed End & Joinery Advisor (NKBA & Danny Proulx Standards).
 * Analyzes every cabinet's exact 3D placement along each wall to detect:
 * 1. Exposed carcass ends (and flags visible screw/staple heads when joineryMethod === 'screw_staple'!)
 * 2. Missing wall-end scribe fillers (1"–1½" for out-of-plumb walls & full-overlay handle clearance)
 * 3. Upper-to-ceiling crown molding / riser cleat linear footage
 * 4. Under-cabinet LED light rail molding linear footage
 * 5. Continuous 1/4" toe-kick skin + mitered exposed end returns
 * 6. Ledgestone backsplash scribe notes
 */
export function analyzeRoomTrimAndEnds(
  room: Room | undefined,
  cabinets: Cabinet[],
  specs: ShopSpecs,
): TrimRecommendation[] {
  if (!room || cabinets.length === 0) return [];

  const recs: TrimRecommendation[] = [];
  const MM_PER_FOOT = 304.8;
  const tol = 18; // tolerance for "flush touching" neighbor or wall end

  let totalUpperLightRailMm = 0;
  let totalCrownMm = 0;
  let maxUpperTopY = 0;
  let totalToeKickSkinMm = 0;
  let exposedBaseEndsCount = 0;

  for (const wall of room.walls) {
    const isIsland = wall.name.toLowerCase().includes('island');
    const onWall = cabinets.filter((c) => (c.wallId ?? room.walls[0]?.id) === wall.id);
    if (onWall.length === 0) continue;

    const boxes = onWall.map((c) => ({ cab: c, box: getCabinetLocalBox(c) }));

    for (const { cab, box } of boxes) {
      if (cab.type === 'undercounter_appliance_opening' || cab.type === 'floating_shelf') continue;

      const isWallUpper = cab.type === 'wall';
      if (isWallUpper) {
        totalUpperLightRailMm += cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0);
        totalCrownMm += cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0);
        maxUpperTopY = Math.max(maxUpperTopY, box.maxY);
      } else {
        totalToeKickSkinMm += cab.width + (cab.leftFillerWidth ?? 0) + (cab.rightFillerWidth ?? 0);
      }

      const checkSide = (side: 'left' | 'right') => {
        const edgeX = side === 'left' ? box.minX : box.maxX;
        const fillerW = side === 'left' ? (cab.leftFillerWidth ?? 0) : (cab.rightFillerWidth ?? 0);
        const currentTreatment: ExposedEndTreatment =
          (side === 'left' ? cab.leftEndTreatment : cab.rightEndTreatment) ?? 'raw';

        const againstWall =
          !isIsland &&
          ((side === 'left' && edgeX <= tol) ||
            (side === 'right' && Math.abs(wall.lengthMm - edgeX) <= tol));

        // Is another cabinet flush on this side covering at least this cabinet's height & depth?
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

        // 0. REDUNDANCY & REAL-WORLD CONFLICT CHECKS (Never allow both filler + end panel on same side!)
        const fillerProp = side === 'left' ? 'leftFillerWidth' : 'rightFillerWidth';
        const endProp = side === 'left' ? 'leftEndTreatment' : 'rightEndTreatment';

        if (fillerW > 0 && currentTreatment !== 'raw') {
          recs.push({
            id: `conflict-both-${cab.id}-${side}`,
            severity: 'action',
            kind: 'exposed_end_panel',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            side,
            title: `Conflicting trim on ${cab.label} ${side} side: Scribe Filler + End Panel`,
            reason:
              'In real cabinetmaking, a single side NEVER gets both a wall scribe filler and an applied end panel — they occupy the exact same space and conflict.',
            recommendation: againstWall
              ? 'Keep the wall scribe filler and remove the hidden end panel.'
              : 'Keep the exposed decorative end panel and remove the redundant scribe strip.',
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
            side,
            title: `Redundant ${side} end panel on ${cab.label} is hidden`,
            reason: againstWall
              ? `${cab.label}'s ${side} side sits against the wall — a decorative Shaker end panel or veneer skin would never be seen.`
              : `${cab.label}'s ${side} side sits flush against ${neighbor?.cab.label} — an applied end panel between two flush boxes is wasted material and shifts alignment.`,
            recommendation: againstWall
              ? 'Remove the hidden end panel and use a wall scribe filler instead.'
              : 'Remove the hidden end panel (flush boxes screw together directly).',
            quickFixes: [
              {
                label: againstWall ? 'Swap to 38mm Wall Scribe' : 'Remove Hidden End Panel',
                patch: againstWall
                  ? { [endProp]: 'raw' as ExposedEndTreatment, [fillerProp]: 38 }
                  : { [endProp]: 'raw' as ExposedEndTreatment },
              },
            ],
          });
          return;
        }

        // 1. Wall-End Scribe Filler Check (Danny Proulx / NKBA: 25–38mm against walls)
        if (againstWall && fillerW < 25) {
          recs.push({
            id: `scribe-${cab.id}-${side}`,
            severity: 'recommended',
            kind: 'wall_scribe_filler',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            side,
            title: `${cab.label} ${side} side touches ${wall.name} without a scribe filler`,
            reason:
              'Per Danny Proulx & NKBA frameless standards, walls are rarely plumb and full-overlay doors/drawer pulls will strike adjacent walls or door trim without a 1"–1½" filler strip.',
            recommendation: 'Add a 38mm (1½") site-scribed filler strip (never an end panel against drywall).',
            quickFixes: [
              {
                label: `+ 38mm (1½") ${side === 'left' ? 'Left' : 'Right'} Scribe`,
                patch:
                  side === 'left'
                    ? { leftFillerWidth: 38, leftEndTreatment: 'raw', againstWallSide: 'left' }
                    : { rightFillerWidth: 38, rightEndTreatment: 'raw', againstWallSide: 'right' },
              },
            ],
          });
          return;
        }

        // 2. Floating Wall Scribe Check (Wide >22mm filler sticking out into open room with no wall or neighbor!)
        if (!againstWall && !neighbor && fillerW > 22) {
          recs.push({
            id: `floating-scribe-${cab.id}-${side}`,
            severity: 'recommended',
            kind: 'wall_scribe_filler',
            wallId: wall.id,
            wallName: wall.name,
            cabinetId: cab.id,
            cabinetLabel: cab.label,
            side,
            title: `${cab.label} has a ${fillerW}mm ${side} filler on an open end`,
            reason:
              'Wall scribe fillers belong against walls or between boxes — on an open exposed end, a decorative end panel or finished gable is standard real-world practice.',
            recommendation: 'Clear the open-air filler or swap it for a flush Decorative Shaker End Panel.',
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

        // 3. Exposed Open End Check (End of run, island end, tall cheek — ONLY if no filler & raw!)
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
              side,
              title: isScrewJoinery
                ? `Exposed ${side} end on ${cab.label} will show carcass screws/staples`
                : `Exposed ${side} carcass gable on ${cab.label}`,
              reason: isScrewJoinery
                ? `${cab.label} is set to Screws & Crown Staples with an open ${side} end — screw heads and raw plywood plies will be visible to the room.`
                : `In frameless cabinetry, open end gables show raw carcass sides unless covered with a decorative panel, veneer skin, or finished veneer gable.`,
              recommendation: specs.fauxInsetMode
                ? `For the Faux-Inset illusion, apply a matching 3/4" Decorative Shaker End Panel cut +${roundMm(specs.shakerThickness + (specs.doorBumperGap ?? 2))}mm deeper than the box so its front edge sits dead-flush with closed doors (screwed from inside to hide fasteners).`
                : 'Apply a matching 3/4" Decorative Shaker End Panel (screwed from inside to hide all fasteners and match your doors), apply a 1/4" veneer skin, or switch this box to concealed Lamello Zeta P2 / Domino joinery.',
              quickFixes: [
                {
                  label: specs.fauxInsetMode ? '+ Flush Shaker End' : '+ Shaker End Panel',
                  patch: {
                    [fillerProp]: 0,
                    [endProp]: 'applied_shaker_panel' as ExposedEndTreatment,
                  },
                },
                {
                  label: specs.fauxInsetMode ? '+ Flush 1/4" Skin' : '+ 1/4" Veneer Skin',
                  patch: {
                    [fillerProp]: 0,
                    [endProp]: 'veneer_skin' as ExposedEndTreatment,
                  },
                },
                ...(isScrewJoinery
                  ? [
                      {
                        label: 'Use Lamello + Veneer',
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
    if (wall.hasLedgestoneBacksplash && onWall.some((c) => c.type === 'wall' || c.type === 'appliance_cabinet')) {
      recs.push({
        id: `stone-${wall.id}`,
        severity: 'info',
        kind: 'ledgestone_clearance',
        wallId: wall.id,
        wallName: wall.name,
        title: `${wall.name}: Ledgestone Backsplash Scribe Allowance (${specs.backsplashAllowance}mm)`,
        reason:
          'Natural stone ledgestone varies 15–25mm in thickness; scribing or offsetting adjacent tall/upper gables prevents uneven stone gaps.',
        recommendation: `Hold ${specs.backsplashAllowance}mm clearance where stone meets tall appliance sides or scribe a matching filler strip.`,
      });
    }
  }

  // 3. Crown Molding & Upper-to-Ceiling Gap Analysis
  if (totalCrownMm > 0 && maxUpperTopY > 0) {
    const ceilingGapMm = roundMm(room.ceilingHeightMm - maxUpperTopY);
    const crownFeet = Math.ceil((totalCrownMm * 1.15) / MM_PER_FOOT);
    if (ceilingGapMm >= 40 && ceilingGapMm <= 180) {
      recs.push({
        id: `crown-${room.id}`,
        severity: 'recommended',
        kind: 'crown_molding',
        title: `Crown Molding + Nailer Riser (${ceilingGapMm}mm ceiling gap · ~${crownFeet} lin. ft)`,
        reason: `Wall uppers top out at ${maxUpperTopY}mm under your ${room.ceilingHeightMm}mm ceiling, leaving a ${ceilingGapMm}mm (${roundMm(ceilingGapMm / 25.4, 1)}") gap.`,
        recommendation: `Install a 3/4" plywood nailer cleat on top of wall cabinets and bridge to the ceiling with flat cove/shaker crown molding (~${crownFeet} ft incl. 15% miter waste).`,
        estimatedLinearMm: roundMm(totalCrownMm * 1.15),
      });
    } else if (ceilingGapMm > 180) {
      recs.push({
        id: `crown-tall-${room.id}`,
        severity: 'info',
        kind: 'crown_molding',
        title: `Large Gap Above Uppers (${ceilingGapMm}mm / ${roundMm(ceilingGapMm / 25.4, 1)}" to ceiling)`,
        reason: `Standard 36" uppers leave ${roundMm(ceilingGapMm / 25.4, 1)}" open above cabinets in a ${roundMm(room.ceilingHeightMm / 25.4, 0)}" ceiling room.`,
        recommendation: `Either leave clean open-top with simple 2"–3" Shaker crown (~${crownFeet} lin. ft), add a stacked frieze riser, or step wall cabinets up to 42" (1056mm) tall.`,
        estimatedLinearMm: roundMm(totalCrownMm * 1.15),
      });
    }
  }

  // 4. Under-Cabinet Light Rail Molding (ONLY if explicitly enabled — recessed LED grooves don't need a hanging rail!)
  if (totalUpperLightRailMm > 0 && specs.showUnderCabLightRail) {
    const lrFeet = Math.ceil((totalUpperLightRailMm * 1.15) / MM_PER_FOOT);
    recs.push({
      id: `light-rail-${room.id}`,
      severity: 'info',
      kind: 'light_rail',
      title: `Under-Cabinet Light Rail Molding (~${lrFeet} lin. ft)`,
      reason:
        'Under-cabinet light rail is enabled in Room / Trim settings to add a traditional bottom molding profile.',
      recommendation: `Rip a 28mm (1-1/8") matching hardwood light rail strip (~${lrFeet} ft incl. returns & 15% waste).`,
      estimatedLinearMm: roundMm(totalUpperLightRailMm * 1.15),
    });
  }

  // 5. Continuous 1/4" Toe-Kick Skin + Mitered End Returns
  if (totalToeKickSkinMm > 0) {
    const tkFeet = Math.ceil((totalToeKickSkinMm * 1.15) / MM_PER_FOOT);
    recs.push({
      id: `toekick-skin-${room.id}`,
      severity: 'info',
      kind: 'toe_kick_skin',
      title: `Continuous ${specs.toeKickHeight}mm Finished Toe-Kick Skin (~${tkFeet} lin. ft)`,
      reason:
        'Hides separate ladder-base seams and out-of-level floor scribed shims across base & island runs.',
      recommendation: `Cut continuous 1/4" matching toe-kick strips (${specs.toeKickHeight}mm tall, ~${tkFeet} ft total)${
        exposedBaseEndsCount > 0
          ? ` with 45° mitered returns at ${exposedBaseEndsCount} exposed base/island end(s).`
          : '.'
      }`,
      estimatedLinearMm: roundMm(totalToeKickSkinMm * 1.15),
    });
  }

  // 6. Faux-Inset Hinge & Divider Stile Guidance (when Faux-Inset Mode is ON)
  if (specs.fauxInsetMode) {
    const pullForward = roundMm(specs.shakerThickness + (specs.doorBumperGap ?? 2));
    recs.push({
      id: `faux-inset-guide-${room.id}`,
      severity: 'info',
      kind: 'exposed_end_panel',
      title: `Flush Inset End & Stile Trim Active (+${pullForward}mm Depth)`,
      reason:
        'Wall scribe fillers, optional 3/4" vertical divider stiles, and exposed end panels pull forward flush with your closed doors for a crisp custom inset look on 32mm frameless boxes (with zero fake bars around doors).',
      recommendation: `Hold a uniform ${specs.revealGap}mm reveal between hinged door edges and flush vertical stiles/end panels (use Blum 110° Thick-Door or 155° Zero-Protrusion hinges on pull-out/tall boxes).`,
    });
  }

  return recs;
}
