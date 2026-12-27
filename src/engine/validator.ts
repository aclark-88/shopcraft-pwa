import type { CabinetBuildResult, Room, ValidationIssue } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { roundMm } from '../utils/units';

/**
 * Runs room-level validation (wall run lengths, ledgestone walls) and aggregates all cabinet issues.
 */
export function validateRoomBuild(
  room: Room,
  results: CabinetBuildResult[],
  specs: ShopSpecs,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const res of results) {
    issues.push(...res.issues);
  }

  // Check wall run lengths separately for floor cabinets vs wall (upper) cabinets
  for (const wall of room.walls) {
    const onWall = results.filter((r) => r.cabinet.wallId === wall.id);
    const floorRun = onWall.filter((r) => r.cabinet.type !== 'wall');
    const upperRun = onWall.filter((r) => r.cabinet.type === 'wall');

    const computeRunWidth = (items: CabinetBuildResult[]) =>
      roundMm(
        items.reduce(
          (sum, r) =>
            sum +
            r.cabinet.width +
            (r.cabinet.leftFillerWidth ?? 0) +
            (r.cabinet.rightFillerWidth ?? 0),
          0,
        ),
      );

    const floorTotal = computeRunWidth(floorRun);
    if (floorTotal > wall.lengthMm) {
      issues.push({
        id: `wall-floor-run-${wall.id}`,
        severity: 'error',
        code: 'WALL_RUN_EXCEEDED',
        message: `${wall.name}: base/tall cabinet run (${floorTotal}mm including fillers) exceeds wall length (${wall.lengthMm}mm) by ${roundMm(floorTotal - wall.lengthMm)}mm.`,
        suggestion: 'Reduce cabinet or filler widths along this wall.',
      });
    }

    const upperTotal = computeRunWidth(upperRun);
    const backsplashMargin = wall.hasLedgestoneBacksplash ? specs.backsplashAllowance : 0;
    if (upperTotal > wall.lengthMm - backsplashMargin) {
      issues.push({
        id: `wall-upper-run-${wall.id}`,
        severity: 'error',
        code: 'WALL_RUN_EXCEEDED',
        message: `${wall.name}: upper cabinet run (${upperTotal}mm) exceeds usable wall length (${wall.lengthMm - backsplashMargin}mm${backsplashMargin ? ` after ${backsplashMargin}mm ledgestone clearance` : ''}).`,
        suggestion: 'Narrow an upper cabinet or adjust scribe allowance.',
      });
    }
  }

  return issues;
}
