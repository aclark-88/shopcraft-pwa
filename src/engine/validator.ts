import type { CabinetBuildResult, Room, ValidationIssue } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { roundMm } from '../utils/units';
import { detectWallCollisions, isElevatedWallUnit } from './layoutEngine';

/**
 * Runs room-level validation (wall run lengths, ledgestone walls, 3D collisions) and aggregates all cabinet issues.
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

  // Check wall run lengths and 3D physical collisions per wall
  for (const wall of room.walls) {
    const onWall = results.filter((r) => r.cabinet.wallId === wall.id);
    const winMap = wall.windows?.length ? new Map([[wall.id, wall.windows]]) : undefined;
    const collisions = detectWallCollisions(
      onWall.map((r) => r.cabinet),
      winMap,
    );
    for (const col of collisions) {
      const isWinCol = col.cabinetBLabel.includes('(Window)');
      issues.push({
        id: `collision-${col.cabinetAId}-${col.cabinetBId}`,
        severity: 'error',
        code: isWinCol ? 'WINDOW_COLLISION' : 'CABINET_COLLISION',
        cabinetId: col.cabinetAId,
        cabinetLabel: col.cabinetALabel,
        message: `${wall.name}: ${col.message}`,
        suggestion: isWinCol
          ? 'Slide the cabinet/shelf clear of the window trim casing or run "Optimize Wall & Fillers".'
          : 'Move one of the cabinets along the wall or run "Optimize Wall & Fillers" in the 3D Model tab.',
      });
    }

    const floorRun = onWall.filter((r) => !isElevatedWallUnit(r.cabinet));
    const upperRun = onWall.filter((r) => isElevatedWallUnit(r.cabinet));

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
