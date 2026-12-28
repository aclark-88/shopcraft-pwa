import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import * as THREE from 'three';
import type { CabinetBuildResult, CutPart } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { getCustomGeometryMetrics } from '../engine/cabinetEngine';

export interface SelectedPartInfo {
  cabinetLabel: string;
  cabinetName: string;
  partName: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  materialLabel: string;
  edgeBandingText: string;
  millingNotes: string[];
  partId?: string;
}

interface Cabinet3DModelProps {
  build: CabinetBuildResult;
  specs: ShopSpecs;
  /** World X position (mm) of the cabinet's left outer edge (including left filler) in its wall frame */
  worldXMm: number;
  /** World Z position (mm) of the cabinet's back face (flush against wall) */
  worldZMm?: number;
  /** Wall rotation around Y axis in radians */
  rotationY?: number;
  /** True when this cabinet overlaps another cabinet on the same wall */
  isColliding?: boolean;
  /** True while this cabinet is actively picked up via long-press / drag mode */
  isDragging?: boolean;
  /** True when another dragged cabinet is hovering this cabinet to swap places */
  isSwapTarget?: boolean;
  selected: boolean;
  selectedPartId: string | null;
  hideDoors: boolean;
  exploded: boolean;
  clayMode: boolean;
  onSelectCabinet: (cabinetId: string) => void;
  onSelectPart: (info: SelectedPartInfo) => void;
  onPointerDownCabinet?: (cabinetId: string, e: ThreeEvent<PointerEvent>) => void;
}

const S = 0.001; // mm -> meters

function formatEdgeSides(part?: CutPart): string {
  if (!part) return 'Front edge';
  const sides: string[] = [];
  if (part.edgeBanding.length1) sides.push('Front (L1)');
  if (part.edgeBanding.length2) sides.push('Back (L2)');
  if (part.edgeBanding.width1) sides.push('End 1 (W1)');
  if (part.edgeBanding.width2) sides.push('End 2 (W2)');
  return sides.length > 0 ? sides.join(', ') : 'None';
}

interface BoxPartProps {
  id: string;
  pos: [number, number, number];
  size: [number, number, number];
  color: string;
  selected: boolean;
  edgeColor?: string;
  opacity?: number;
  transparent?: boolean;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
}

function BoxPart({
  pos,
  size,
  color,
  selected,
  edgeColor,
  opacity = 1,
  transparent = false,
  onClick,
}: BoxPartProps) {
  if (size[0] <= 0 || size[1] <= 0 || size[2] <= 0) return null;
  return (
    <mesh
      position={[pos[0] * S, pos[1] * S, pos[2] * S]}
      castShadow
      receiveShadow
      onClick={onClick}
    >
      <boxGeometry args={[size[0] * S, size[1] * S, size[2] * S]} />
      <meshStandardMaterial
        color={selected ? '#18181b' : color}
        roughness={0.74}
        metalness={0.02}
        opacity={opacity}
        transparent={transparent}
      />
      {!transparent && (
        <Edges threshold={15} color={selected ? '#ffffff' : (edgeColor ?? '#3f3f46')} />
      )}
    </mesh>
  );
}

function PolygonSlab({
  pointsXZ,
  yBottomMm,
  thicknessMm,
  color,
  selected,
  edgeColor,
  onClick,
}: {
  pointsXZ: [number, number][];
  yBottomMm: number;
  thicknessMm: number;
  color: string;
  selected: boolean;
  edgeColor?: string;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const geom = useMemo(() => {
    const shape = new THREE.Shape();
    pointsXZ.forEach(([x, z], idx) => {
      const sx = x * S;
      const sy = -z * S;
      if (idx === 0) shape.moveTo(sx, sy);
      else shape.lineTo(sx, sy);
    });
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, {
      depth: thicknessMm * S,
      bevelEnabled: false,
    });
  }, [pointsXZ, thicknessMm]);

  return (
    <mesh
      geometry={geom}
      position={[0, yBottomMm * S, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      castShadow
      receiveShadow
      onClick={onClick}
    >
      <meshStandardMaterial
        color={selected ? '#18181b' : color}
        roughness={0.74}
        metalness={0.02}
      />
      <Edges threshold={15} color={selected ? '#ffffff' : (edgeColor ?? '#3f3f46')} />
    </mesh>
  );
}

interface ShakerPanel3DProps {
  idPrefix: string;
  centerX: number;
  centerY: number;
  centerZ: number;
  width: number;
  height: number;
  thickness: number;
  stileWidth: number;
  railWidth: number;
  panelThickness: number;
  colorFrame: string;
  colorPanel: string;
  selectedPartId: string | null;
  onSelect: (e: ThreeEvent<MouseEvent>) => void;
}

/**
 * True 5-piece Shaker door/drawer front geometry:
 * 2 vertical stiles + 2 horizontal rails + recessed 1/4" center panel.
 */
function ShakerPanel3D({
  idPrefix,
  centerX,
  centerY,
  centerZ,
  width,
  height,
  thickness,
  stileWidth,
  railWidth,
  panelThickness,
  colorFrame,
  colorPanel,
  selectedPartId,
  onSelect,
}: ShakerPanel3DProps) {
  const innerW = Math.max(10, width - 2 * stileWidth);
  const innerH = Math.max(10, height - 2 * railWidth);
  const isSel = selectedPartId === idPrefix;

  return (
    <group>
      {/* Left Stile */}
      <BoxPart
        id={`${idPrefix}-ls`}
        pos={[centerX - width / 2 + stileWidth / 2, centerY, centerZ]}
        size={[stileWidth, height, thickness]}
        color={colorFrame}
        selected={isSel}
        onClick={onSelect}
      />
      {/* Right Stile */}
      <BoxPart
        id={`${idPrefix}-rs`}
        pos={[centerX + width / 2 - stileWidth / 2, centerY, centerZ]}
        size={[stileWidth, height, thickness]}
        color={colorFrame}
        selected={isSel}
        onClick={onSelect}
      />
      {/* Top Rail */}
      <BoxPart
        id={`${idPrefix}-tr`}
        pos={[centerX, centerY + height / 2 - railWidth / 2, centerZ]}
        size={[innerW, railWidth, thickness]}
        color={colorFrame}
        selected={isSel}
        onClick={onSelect}
      />
      {/* Bottom Rail */}
      <BoxPart
        id={`${idPrefix}-br`}
        pos={[centerX, centerY - height / 2 + railWidth / 2, centerZ]}
        size={[innerW, railWidth, thickness]}
        color={colorFrame}
        selected={isSel}
        onClick={onSelect}
      />
      {/* Recessed Center Panel */}
      <BoxPart
        id={`${idPrefix}-cp`}
        pos={[centerX, centerY, centerZ - (thickness - panelThickness) / 4]}
        size={[innerW + 2, innerH + 2, panelThickness]}
        color={colorPanel}
        selected={isSel}
        onClick={onSelect}
      />
    </group>
  );
}

export function Cabinet3DModel({
  build,
  specs,
  worldXMm,
  worldZMm = 0,
  rotationY = 0,
  isColliding = false,
  isDragging = false,
  isSwapTarget = false,
  selected,
  selectedPartId,
  hideDoors,
  exploded,
  clayMode,
  onSelectCabinet,
  onSelectPart,
  onPointerDownCabinet,
}: Cabinet3DModelProps) {
  const { cabinet } = build;
  const T = specs.carcassThickness;
  const W = cabinet.width;
  const H = cabinet.height;
  const D = cabinet.depth;
  const leftFiller = cabinet.leftFillerWidth ?? 0;
  const rightFiller = cabinet.rightFillerWidth ?? 0;
  const totalSpanW = W + leftFiller + rightFiller;
  const ex = exploded ? 95 : 0;
  const dragLiftY = isDragging ? 22 : 0;

  // Architectural Studio Color Palette (Warm Rift White Oak / Birch CAD Look vs Pure Clay)
  const plyColor = isColliding
    ? '#fecaca'
    : isSwapTarget
      ? '#fde68a'
      : isDragging
        ? '#bbf7d0'
        : clayMode
          ? '#f1f0ec'
          : '#dfc8a4';
  const backColor = isColliding
    ? '#fca5a5'
    : isSwapTarget
      ? '#fcd34d'
      : clayMode
        ? '#e5e3dd'
        : '#d2b78e';
  const mapleColor = clayMode ? '#f7f6f2' : '#ecd9b9';
  const mapleBottomColor = clayMode ? '#e9e7e1' : '#dec59c';
  const shakerFrameColor = isColliding
    ? '#fca5a5'
    : isSwapTarget
      ? '#fbbf24'
      : isDragging
        ? '#86efac'
        : clayMode
          ? '#faf9f7'
          : selected
            ? '#c4a476'
            : '#d5ba92';
  const shakerPanelColor = isColliding
    ? '#f87171'
    : isSwapTarget
      ? '#f59e0b'
      : isDragging
        ? '#4ade80'
        : clayMode
          ? '#eceae4'
          : selected
            ? '#b89668'
            : '#c8ab80';
  const fillerColor = isColliding
    ? '#ef4444'
    : isDragging
      ? '#34d399'
      : clayMode
        ? '#e4e2dc'
        : '#b89b72';
  const toeKickColor = clayMode ? '#d4d4d8' : '#78716c';
  const nicheLinerColor = clayMode ? '#e4e4e7' : '#d6d3d1';
  const edgeTint = isColliding
    ? '#dc2626'
    : isSwapTarget
      ? '#b45309'
      : isDragging
        ? '#047857'
        : '#3f3f46';

  const handleGroupPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!onPointerDownCabinet) return;
    e.stopPropagation();
    onPointerDownCabinet(cabinet.id, e);
  };

  const makeClick =
    (partId: string, fallbackName: string, l: number, w: number, t: number) =>
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onSelectCabinet(cabinet.id);
      const found = build.parts.find((p) => p.id === partId);
      onSelectPart({
        cabinetLabel: cabinet.label,
        cabinetName: cabinet.name,
        partId,
        partName: found?.name ?? fallbackName,
        lengthMm: found?.length ?? l,
        widthMm: found?.width ?? w,
        thicknessMm: found?.thickness ?? t,
        materialLabel: found?.materialLabel ?? `3/4" Carcass Ply (${T}mm)`,
        edgeBandingText: formatEdgeSides(found),
        millingNotes: found?.millingNotes ?? [],
      });
    };

  const isWall = cabinet.type === 'wall';
  const baseElevationY = isWall
    ? cabinet.position?.y > 0
      ? cabinet.position.y
      : 1372
    : Math.max(0, cabinet.position?.y ?? 0);

  // Outer wall-aligned group: local origin (0, 0, 0) = left outer edge (incl. left filler) flush at back wall.
  // Inner carcass group shifts right by (leftFiller + W/2) and forward by (D/2) so all depths align flush to wall Z=0!
  const carcassCenterX = leftFiller + W / 2;
  const carcassCenterZ = D / 2;

  // Undercounter Appliance Opening (Zero Carcass Box)
  if (!build.hasCarcassBox) {
    const cfg = cabinet.undercounterConfig;
    return (
      <group
        position={[worldXMm * S, dragLiftY * S, worldZMm * S]}
        rotation={[0, rotationY, 0]}
        onPointerDown={handleGroupPointerDown}
      >
        <group position={[carcassCenterX * S, 0, carcassCenterZ * S]}>
          {cfg?.leftEndPanel && (
            <BoxPart
              id={`${cabinet.id}-end-panel-left`}
              pos={[-W / 2 - T / 2 - ex, H / 2, 0]}
              size={[T, H, D]}
              color={shakerFrameColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-end-panel-left`}
              onClick={makeClick(`${cabinet.id}-end-panel-left`, 'Left Flanking End Panel', H, D, T)}
            />
          )}
          {cfg?.rightEndPanel && (
            <BoxPart
              id={`${cabinet.id}-end-panel-right`}
              pos={[W / 2 + T / 2 + ex, H / 2, 0]}
              size={[T, H, D]}
              color={shakerFrameColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-end-panel-right`}
              onClick={makeClick(`${cabinet.id}-end-panel-right`, 'Right Flanking End Panel', H, D, T)}
            />
          )}
          {leftFiller > 0 && (
            <BoxPart
              id={`${cabinet.id}-filler-left`}
              pos={[-W / 2 - leftFiller / 2 - ex * 0.6, H / 2, D / 2 - specs.shakerThickness / 2]}
              size={[leftFiller, H, specs.shakerThickness]}
              color={fillerColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-filler-left`}
              onClick={makeClick(
                `${cabinet.id}-filler-left`,
                'Left Wall/Scribe Filler',
                H,
                leftFiller,
                specs.shakerThickness,
              )}
            />
          )}
          {rightFiller > 0 && (
            <BoxPart
              id={`${cabinet.id}-filler-right`}
              pos={[W / 2 + rightFiller / 2 + ex * 0.6, H / 2, D / 2 - specs.shakerThickness / 2]}
              size={[rightFiller, H, specs.shakerThickness]}
              color={fillerColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-filler-right`}
              onClick={makeClick(
                `${cabinet.id}-filler-right`,
                'Right Wall/Scribe Filler',
                H,
                rightFiller,
                specs.shakerThickness,
              )}
            />
          )}
          {/* Translucent beverage fridge clearance volume */}
          <BoxPart
            id={`${cabinet.id}-fridge-zone`}
            pos={[0, (H - 12) / 2, -10]}
            size={[W - 12, H - 12, D - 25]}
            color={isColliding ? '#ef4444' : '#38bdf8'}
            opacity={0.22}
            transparent
            selected={false}
            onClick={(e) => {
              e.stopPropagation();
              onSelectCabinet(cabinet.id);
            }}
          />
        </group>
      </group>
    );
  }

  const tkH = isWall ? 0 : specs.toeKickHeight;
  const boxH = build.boxHeight;
  const boxBottomY = baseElevationY + tkH;
  const boxCenterY = boxBottomY + boxH / 2;
  const openingW = build.openingWidth;
  const backT =
    specs.backStyle === 'full_inset' ? specs.fullBackThickness : specs.thinBackThickness;
  const usesFullTop =
    isWall || cabinet.type === 'tall' || cabinet.type === 'appliance_cabinet';

  // Compute drawer vertical center positions top-to-bottom
  let cursorTopY = boxBottomY + boxH;
  const drawerVisuals = cabinet.drawerStack.map((slot, idx) => {
    const slotH = slot.moduleUnits32mm * specs.systemGrid;
    const centerY = cursorTopY - slotH / 2;
    cursorTopY -= slotH;
    const drawerCalc = build.drawers.find((d) => d.slotId === slot.id);
    const shakerCalc = build.shakerFronts.find((f) => f.id === `${slot.id}-front`);
    return { slot, idx, slotH, centerY, drawerCalc, shakerCalc };
  });

  const doorShaker = build.shakerFronts.find((f) => f.id === 'doors');
  const customGeom = getCustomGeometryMetrics(cabinet);

  // --- Custom Angled-Wall (Tapered Depth) & 45° Diagonal Corner 3D Rendering ---
  if (customGeom.shape !== 'rectangular') {
    const bumper = specs.doorBumperGap ?? 2;
    const isDiag = customGeom.shape === 'diagonal_corner';
    const dL = customGeom.leftDepthMm;
    const dR = customGeom.rightDepthMm;
    const leg = customGeom.returnLegDepthMm;

    const slabPts: [number, number][] = isDiag
      ? [
          [0, 0],
          [W, 0],
          [W, leg],
          [leg, W],
          [0, W],
        ]
      : [
          [0, 0],
          [W, 0],
          [W, dR],
          [0, dL],
        ];

    const tkPts: [number, number][] = isDiag
      ? [
          [10, 10],
          [W - 10, 10],
          [W - 10, Math.max(60, leg - specs.toeKickDepth)],
          [Math.max(60, leg - specs.toeKickDepth), W - 10],
          [10, W - 10],
        ]
      : [
          [10, 10],
          [W - 10, 10],
          [W - 10, Math.max(60, dR - specs.toeKickDepth)],
          [10, Math.max(60, dL - specs.toeKickDepth)],
        ];

    const frontMidX = isDiag ? (leg + W) / 2 : W / 2;
    const frontMidZ = isDiag ? (leg + W) / 2 : (dL + dR) / 2;
    const frontRotY = isDiag ? Math.PI / 4 : Math.atan2(dL - dR, W);
    const doorCenterY =
      doorShaker ? boxBottomY + doorShaker.frontHeight / 2 + specs.revealGap / 2 : boxCenterY;

    return (
      <group
        position={[(worldXMm + leftFiller) * S, dragLiftY * S, worldZMm * S]}
        rotation={[0, rotationY, 0]}
        onPointerDown={handleGroupPointerDown}
      >
        {/* Recessed Toe-Kick */}
        {!isWall && (
          <PolygonSlab
            pointsXZ={tkPts}
            yBottomMm={0}
            thicknessMm={tkH}
            color={toeKickColor}
            selected={selectedPartId === `${cabinet.id}-tk-rails`}
            edgeColor={edgeTint}
            onClick={makeClick(`${cabinet.id}-tk-rails`, 'Angled Toe-Kick Base', W, tkH, T)}
          />
        )}

        {/* Bottom Deck & Top Deck (True Polygon) */}
        <PolygonSlab
          pointsXZ={slabPts}
          yBottomMm={boxBottomY}
          thicknessMm={T}
          color={plyColor}
          selected={selectedPartId === `${cabinet.id}-bottom`}
          edgeColor={edgeTint}
          onClick={makeClick(`${cabinet.id}-bottom`, 'Custom Angled Bottom Deck', W, customGeom.maxDepthMm, T)}
        />
        <PolygonSlab
          pointsXZ={slabPts}
          yBottomMm={boxBottomY + boxH - T + ex * 0.35}
          thicknessMm={T}
          color={plyColor}
          selected={selectedPartId === `${cabinet.id}-top`}
          edgeColor={edgeTint}
          onClick={makeClick(`${cabinet.id}-top`, 'Custom Angled Top Deck', W, customGeom.maxDepthMm, T)}
        />

        {/* Adjustable Interior Shelves */}
        {cabinet.shelfCount > 0 &&
          Array.from({ length: cabinet.shelfCount }).map((_, idx) => {
            const shelfY =
              boxBottomY + T + (build.interiorHeight / (cabinet.shelfCount + 1)) * (idx + 1);
            return (
              <PolygonSlab
                key={`cshelf-${idx}`}
                pointsXZ={slabPts.map(([x, z]) => [
                  Math.max(T + 2, Math.min(W - T - 2, x)),
                  Math.max(backT + 2, z - 25),
                ])}
                yBottomMm={shelfY}
                thicknessMm={T}
                color={plyColor}
                selected={selectedPartId === `${cabinet.id}-adjustable-shelves`}
                edgeColor={edgeTint}
                onClick={makeClick(
                  `${cabinet.id}-adjustable-shelves`,
                  'Custom Angled Shelf',
                  W,
                  customGeom.maxDepthMm,
                  T,
                )}
              />
            );
          })}

        {/* Rear Back Panel(s) */}
        <BoxPart
          id={`${cabinet.id}-back-full`}
          pos={[W / 2, boxCenterY, backT / 2]}
          size={[W, boxH, backT]}
          color={backColor}
          edgeColor={edgeTint}
          selected={selectedPartId === `${cabinet.id}-back-full`}
          onClick={makeClick(`${cabinet.id}-back-full`, 'Rear Back Panel', boxH, W, backT)}
        />
        {isDiag && (
          <BoxPart
            id={`${cabinet.id}-back-left`}
            pos={[backT / 2, boxCenterY, W / 2]}
            size={[backT, boxH, W]}
            color={backColor}
            edgeColor={edgeTint}
            selected={selectedPartId === `${cabinet.id}-back-full`}
            onClick={makeClick(`${cabinet.id}-back-full`, 'Corner Left Back Panel', boxH, W, backT)}
          />
        )}

        {/* Side Gables */}
        {isDiag ? (
          <>
            <BoxPart
              id={`${cabinet.id}-sides`}
              pos={[W - T / 2, boxCenterY, leg / 2]}
              size={[T, boxH, leg]}
              color={plyColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-sides`}
              onClick={makeClick(`${cabinet.id}-sides`, '45° Corner Right Return Side', boxH, leg, T)}
            />
            <BoxPart
              id={`${cabinet.id}-sides-frontleft`}
              pos={[leg / 2, boxCenterY, W - T / 2]}
              size={[leg, boxH, T]}
              color={plyColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-sides`}
              onClick={makeClick(`${cabinet.id}-sides`, '45° Corner Front-Left Return Side', boxH, leg, T)}
            />
          </>
        ) : (
          <>
            <BoxPart
              id={`${cabinet.id}-side-left`}
              pos={[T / 2 - ex, boxCenterY, dL / 2]}
              size={[T, boxH, dL]}
              color={plyColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-side-left`}
              onClick={makeClick(`${cabinet.id}-side-left`, 'Tapered Left Side', boxH, dL, T)}
            />
            <BoxPart
              id={`${cabinet.id}-side-right`}
              pos={[W - T / 2 + ex, boxCenterY, dR / 2]}
              size={[T, boxH, dR]}
              color={plyColor}
              edgeColor={edgeTint}
              selected={selectedPartId === `${cabinet.id}-side-right`}
              onClick={makeClick(`${cabinet.id}-side-right`, 'Tapered Right Side', boxH, dR, T)}
            />
          </>
        )}

        {/* Angled 5-Piece Shaker Door(s) aligned flush to the diagonal/tapered front face */}
        {!hideDoors && doorShaker && cabinet.doorConfig.count > 0 && (
          <group
            position={[frontMidX * S, 0, frontMidZ * S]}
            rotation={[0, frontRotY, 0]}
          >
            {cabinet.doorConfig.count === 1 ? (
              <ShakerPanel3D
                idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                centerX={0}
                centerY={doorCenterY}
                centerZ={specs.shakerThickness / 2 + bumper + ex * 1.4}
                width={doorShaker.frontWidth}
                height={doorShaker.frontHeight}
                thickness={specs.shakerThickness}
                stileWidth={doorShaker.stileWidth}
                railWidth={doorShaker.railWidth}
                panelThickness={specs.shakerPanelThickness}
                colorFrame={shakerFrameColor}
                colorPanel={shakerPanelColor}
                selectedPartId={selectedPartId}
                onSelect={makeClick(
                  `${cabinet.id}-${doorShaker.id}-stiles`,
                  isDiag ? '45° Diagonal Shaker Door' : 'Angled Shaker Door',
                  doorShaker.frontHeight,
                  doorShaker.frontWidth,
                  specs.shakerThickness,
                )}
              />
            ) : (
              <>
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                  centerX={-(doorShaker.frontWidth / 2 + specs.revealGap / 2)}
                  centerY={doorCenterY}
                  centerZ={specs.shakerThickness / 2 + bumper + ex * 1.4}
                  width={doorShaker.frontWidth}
                  height={doorShaker.frontHeight}
                  thickness={specs.shakerThickness}
                  stileWidth={doorShaker.stileWidth}
                  railWidth={doorShaker.railWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(
                    `${cabinet.id}-${doorShaker.id}-stiles`,
                    'Angled Shaker Door (Left)',
                    doorShaker.frontHeight,
                    doorShaker.frontWidth,
                    specs.shakerThickness,
                  )}
                />
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                  centerX={doorShaker.frontWidth / 2 + specs.revealGap / 2}
                  centerY={doorCenterY}
                  centerZ={specs.shakerThickness / 2 + bumper + ex * 1.4}
                  width={doorShaker.frontWidth}
                  height={doorShaker.frontHeight}
                  thickness={specs.shakerThickness}
                  stileWidth={doorShaker.stileWidth}
                  railWidth={doorShaker.railWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(
                    `${cabinet.id}-${doorShaker.id}-stiles`,
                    'Angled Shaker Door (Right)',
                    doorShaker.frontHeight,
                    doorShaker.frontWidth,
                    specs.shakerThickness,
                  )}
                />
              </>
            )}
          </group>
        )}
      </group>
    );
  }

  return (
    <group
      position={[worldXMm * S, dragLiftY * S, worldZMm * S]}
      rotation={[0, rotationY, 0]}
      onPointerDown={handleGroupPointerDown}
    >
      <group position={[carcassCenterX * S, 0, carcassCenterZ * S]}>
        {/* Subtle Architectural Selection Outline on Floor (or Drag / Swap / Collision Alert) */}
        {(selected || isColliding || isDragging || isSwapTarget) && (
          <mesh
            position={[(rightFiller - leftFiller) / 2 * S, (baseElevationY - dragLiftY + 2) * S, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[(totalSpanW + 28) * S, (D + 28) * S]} />
            <meshBasicMaterial
              color={
                isColliding
                  ? '#dc2626'
                  : isSwapTarget
                    ? '#d97706'
                    : isDragging
                      ? '#059669'
                      : '#18181b'
              }
              transparent
              opacity={isColliding || isDragging || isSwapTarget ? 0.3 : 0.1}
            />
          </mesh>
        )}

        {/* 3D Left Wall / Scribe Filler / Faux-Inset Vertical Stile */}
        {(() => {
          const bumper = specs.doorBumperGap ?? 2;
          const faux = Boolean(specs.fauxInsetMode);
          const fillerZ = hideDoors
            ? D / 2 - specs.shakerThickness / 2
            : faux
              ? D / 2 + bumper + specs.shakerThickness / 2
              : D / 2 + specs.shakerThickness / 2;
          const flushTrimColor = faux ? shakerFrameColor : fillerColor;
          const endForwardExt = faux ? specs.shakerThickness + bumper : specs.shakerThickness;
          const skinDepth = faux ? D + specs.shakerThickness + bumper : D;
          const skinZShift = faux ? (specs.shakerThickness + bumper) / 2 : 0;
          const railFrontZ = D / 2 + specs.shakerThickness / 2 + bumper + ex * 1.65;
          const spanCenterX = (rightFiller - leftFiller) / 2;
          const upperTopH = specs.fauxInsetUpperTopRailHeight ?? 38;
          const upperBotH = specs.fauxInsetUpperBottomRailHeight ?? 38;
          const baseRailH = specs.fauxInsetBaseRailHeight ?? 22;

          return (
            <>
              {leftFiller > 0 && (
                <group>
                  <BoxPart
                    id={`${cabinet.id}-filler-left`}
                    pos={[-W / 2 - leftFiller / 2 - ex * 0.65, boxCenterY, fillerZ]}
                    size={[leftFiller, boxH, specs.shakerThickness]}
                    color={flushTrimColor}
                    edgeColor={edgeTint}
                    selected={selectedPartId === `${cabinet.id}-filler-left`}
                    onClick={makeClick(
                      `${cabinet.id}-filler-left`,
                      faux ? 'Left Flush Faux-Inset Stile / Scribe' : 'Left Wall/Scribe Filler',
                      boxH,
                      leftFiller,
                      specs.shakerThickness,
                    )}
                  />
                  {/* Recessed filler return cleat */}
                  <BoxPart
                    id={`${cabinet.id}-filler-left-return`}
                    pos={[-W / 2 - leftFiller / 2 - ex * 0.65, boxCenterY, D / 2 - 42]}
                    size={[Math.max(4, leftFiller - 2), boxH - 4, 65]}
                    color={plyColor}
                    edgeColor={edgeTint}
                    selected={selectedPartId === `${cabinet.id}-filler-left`}
                    onClick={makeClick(
                      `${cabinet.id}-filler-left`,
                      'Left Wall/Scribe Filler',
                      boxH,
                      leftFiller,
                      specs.shakerThickness,
                    )}
                  />
                  {!isWall && (
                    <BoxPart
                      id={`${cabinet.id}-filler-left-tk`}
                      pos={[-W / 2 - leftFiller / 2, tkH / 2, D / 2 - specs.toeKickDepth - T / 2]}
                      size={[leftFiller, tkH, T]}
                      color={toeKickColor}
                      selected={false}
                      onClick={makeClick(
                        `${cabinet.id}-filler-left`,
                        'Left Wall/Scribe Filler',
                        boxH,
                        leftFiller,
                        specs.shakerThickness,
                      )}
                    />
                  )}
                </group>
              )}

              {rightFiller > 0 && (
                <group>
                  <BoxPart
                    id={`${cabinet.id}-filler-right`}
                    pos={[W / 2 + rightFiller / 2 + ex * 0.65, boxCenterY, fillerZ]}
                    size={[rightFiller, boxH, specs.shakerThickness]}
                    color={flushTrimColor}
                    edgeColor={edgeTint}
                    selected={selectedPartId === `${cabinet.id}-filler-right`}
                    onClick={makeClick(
                      `${cabinet.id}-filler-right`,
                      faux ? 'Right Flush Faux-Inset Stile / Scribe' : 'Right Wall/Scribe Filler',
                      boxH,
                      rightFiller,
                      specs.shakerThickness,
                    )}
                  />
                  <BoxPart
                    id={`${cabinet.id}-filler-right-return`}
                    pos={[W / 2 + rightFiller / 2 + ex * 0.65, boxCenterY, D / 2 - 42]}
                    size={[Math.max(4, rightFiller - 2), boxH - 4, 65]}
                    color={plyColor}
                    edgeColor={edgeTint}
                    selected={selectedPartId === `${cabinet.id}-filler-right`}
                    onClick={makeClick(
                      `${cabinet.id}-filler-right`,
                      'Right Wall/Scribe Filler',
                      boxH,
                      rightFiller,
                      specs.shakerThickness,
                    )}
                  />
                  {!isWall && (
                    <BoxPart
                      id={`${cabinet.id}-filler-right-tk`}
                      pos={[W / 2 + rightFiller / 2, tkH / 2, D / 2 - specs.toeKickDepth - T / 2]}
                      size={[rightFiller, tkH, T]}
                      color={toeKickColor}
                      selected={false}
                      onClick={makeClick(
                        `${cabinet.id}-filler-right`,
                        'Right Wall/Scribe Filler',
                        boxH,
                        rightFiller,
                        specs.shakerThickness,
                      )}
                    />
                  )}
                </group>
              )}

              {/* Faux-Inset Horizontal Flush Frame Rails (enclose frameless doors in a crisp 4-sided inset frame) */}
              {faux && !hideDoors && isWall && (
                <group>
                  {upperTopH > 0 && (
                    <BoxPart
                      id={`${cabinet.id}-faux-inset-top-rail`}
                      pos={[spanCenterX, boxBottomY + boxH + upperTopH / 2, railFrontZ]}
                      size={[totalSpanW, upperTopH, specs.shakerThickness]}
                      color={shakerFrameColor}
                      edgeColor={edgeTint}
                      selected={selectedPartId === `${cabinet.id}-faux-inset-top-rail`}
                      onClick={makeClick(
                        `${cabinet.id}-faux-inset-top-rail`,
                        'Faux-Inset Flush Top Frame / Crown Starter Rail',
                        totalSpanW,
                        upperTopH,
                        specs.shakerThickness,
                      )}
                    />
                  )}
                  {upperBotH > 0 && (
                    <BoxPart
                      id={`${cabinet.id}-faux-inset-bottom-rail`}
                      pos={[spanCenterX, boxBottomY - upperBotH / 2, railFrontZ]}
                      size={[totalSpanW, upperBotH, specs.shakerThickness]}
                      color={shakerFrameColor}
                      edgeColor={edgeTint}
                      selected={selectedPartId === `${cabinet.id}-faux-inset-bottom-rail`}
                      onClick={makeClick(
                        `${cabinet.id}-faux-inset-bottom-rail`,
                        'Faux-Inset Flush Bottom Light / Frame Rail',
                        totalSpanW,
                        upperBotH,
                        specs.shakerThickness,
                      )}
                    />
                  )}
                </group>
              )}

              {faux && !hideDoors && !isWall && baseRailH > 0 && (
                <group>
                  {/* Flush Bottom Frame Valance Rail (just above recessed toe-kick) */}
                  <BoxPart
                    id={`${cabinet.id}-faux-inset-base-rails`}
                    pos={[spanCenterX, boxBottomY - baseRailH / 2, railFrontZ]}
                    size={[totalSpanW, baseRailH, specs.shakerThickness]}
                    color={shakerFrameColor}
                    edgeColor={edgeTint}
                    selected={selectedPartId === `${cabinet.id}-faux-inset-base-rails`}
                    onClick={makeClick(
                      `${cabinet.id}-faux-inset-base-rails`,
                      'Faux-Inset Flush Bottom Frame Valance Rail',
                      totalSpanW,
                      baseRailH,
                      specs.shakerThickness,
                    )}
                  />
                  {/* Flush Top Counter Sub-Rail on base units */}
                  {cabinet.type !== 'tall' && cabinet.type !== 'appliance_cabinet' && (
                    <BoxPart
                      id={`${cabinet.id}-faux-inset-base-rails-top`}
                      pos={[spanCenterX, boxBottomY + boxH + baseRailH / 2, railFrontZ]}
                      size={[totalSpanW, baseRailH, specs.shakerThickness]}
                      color={shakerFrameColor}
                      edgeColor={edgeTint}
                      selected={selectedPartId === `${cabinet.id}-faux-inset-base-rails`}
                      onClick={makeClick(
                        `${cabinet.id}-faux-inset-base-rails`,
                        'Faux-Inset Flush Top Frame Sub-Rail',
                        totalSpanW,
                        baseRailH,
                        specs.shakerThickness,
                      )}
                    />
                  )}
                </group>
              )}

              {/* 3D Applied Decorative Shaker End Panels & 1/4" Veneer Skins (Pulled flush with closed doors!) */}
              {cabinet.leftEndTreatment === 'applied_shaker_panel' && (
                <group
                  position={[
                    (-W / 2 - specs.shakerThickness / 2 - ex * 1.35) * S,
                    0,
                    (endForwardExt / 2) * S,
                  ]}
                  rotation={[0, -Math.PI / 2, 0]}
                >
                  <ShakerPanel3D
                    idPrefix={`${cabinet.id}-end-shaker-left-stiles`}
                    centerX={0}
                    centerY={boxCenterY}
                    centerZ={0}
                    width={D + endForwardExt}
                    height={boxH}
                    thickness={specs.shakerThickness}
                    stileWidth={specs.shakerStileWidth}
                    railWidth={specs.shakerRailWidth}
                    panelThickness={specs.shakerPanelThickness}
                    colorFrame={shakerFrameColor}
                    colorPanel={shakerPanelColor}
                    selectedPartId={selectedPartId}
                    onSelect={makeClick(
                      `${cabinet.id}-end-shaker-left-stiles`,
                      'Left Decorative Shaker End Panel',
                      boxH,
                      D + endForwardExt,
                      specs.shakerThickness,
                    )}
                  />
                </group>
              )}
              {cabinet.leftEndTreatment === 'veneer_skin' && (
                <BoxPart
                  id={`${cabinet.id}-end-skin-left`}
                  pos={[
                    -W / 2 - specs.shakerPanelThickness / 2 - ex * 1.25,
                    boxCenterY,
                    skinZShift,
                  ]}
                  size={[specs.shakerPanelThickness, boxH, skinDepth]}
                  color={shakerPanelColor}
                  edgeColor={edgeTint}
                  selected={selectedPartId === `${cabinet.id}-end-skin-left`}
                  onClick={makeClick(
                    `${cabinet.id}-end-skin-left`,
                    'Left 1/4" Finished Veneer Skin',
                    boxH,
                    skinDepth,
                    specs.shakerPanelThickness,
                  )}
                />
              )}
              {cabinet.rightEndTreatment === 'applied_shaker_panel' && (
                <group
                  position={[
                    (W / 2 + specs.shakerThickness / 2 + ex * 1.35) * S,
                    0,
                    (endForwardExt / 2) * S,
                  ]}
                  rotation={[0, Math.PI / 2, 0]}
                >
                  <ShakerPanel3D
                    idPrefix={`${cabinet.id}-end-shaker-right-stiles`}
                    centerX={0}
                    centerY={boxCenterY}
                    centerZ={0}
                    width={D + endForwardExt}
                    height={boxH}
                    thickness={specs.shakerThickness}
                    stileWidth={specs.shakerStileWidth}
                    railWidth={specs.shakerRailWidth}
                    panelThickness={specs.shakerPanelThickness}
                    colorFrame={shakerFrameColor}
                    colorPanel={shakerPanelColor}
                    selectedPartId={selectedPartId}
                    onSelect={makeClick(
                      `${cabinet.id}-end-shaker-right-stiles`,
                      'Right Decorative Shaker End Panel',
                      boxH,
                      D + endForwardExt,
                      specs.shakerThickness,
                    )}
                  />
                </group>
              )}
              {cabinet.rightEndTreatment === 'veneer_skin' && (
                <BoxPart
                  id={`${cabinet.id}-end-skin-right`}
                  pos={[
                    W / 2 + specs.shakerPanelThickness / 2 + ex * 1.25,
                    boxCenterY,
                    skinZShift,
                  ]}
                  size={[specs.shakerPanelThickness, boxH, skinDepth]}
                  color={shakerPanelColor}
                  edgeColor={edgeTint}
                  selected={selectedPartId === `${cabinet.id}-end-skin-right`}
                  onClick={makeClick(
                    `${cabinet.id}-end-skin-right`,
                    'Right 1/4" Finished Veneer Skin',
                    boxH,
                    skinDepth,
                    specs.shakerPanelThickness,
                  )}
                />
              )}
            </>
          );
        })()}

      {/* Toe-Kick Ladder Base */}
      {!isWall && (
        <BoxPart
          id={`${cabinet.id}-tk-rails`}
          pos={[0, tkH / 2 - ex * 0.4, -specs.toeKickDepth / 2]}
          size={[W - 2, tkH, D - specs.toeKickDepth]}
          color={toeKickColor}
          selected={selectedPartId === `${cabinet.id}-tk-rails`}
          onClick={makeClick(`${cabinet.id}-tk-rails`, 'Toe-Kick Base', W, tkH, T)}
        />
      )}

      {/* Left Carcass Side */}
      <BoxPart
        id={`${cabinet.id}-sides`}
        pos={[-W / 2 + T / 2 - ex, boxCenterY, 0]}
        size={[T, boxH, D]}
        color={plyColor}
        selected={selectedPartId === `${cabinet.id}-sides`}
        onClick={makeClick(`${cabinet.id}-sides`, 'Carcass Left Side', boxH, D, T)}
      />

      {/* Right Carcass Side */}
      <BoxPart
        id={`${cabinet.id}-sides-r`}
        pos={[W / 2 - T / 2 + ex, boxCenterY, 0]}
        size={[T, boxH, D]}
        color={plyColor}
        selected={selectedPartId === `${cabinet.id}-sides`}
        onClick={makeClick(`${cabinet.id}-sides`, 'Carcass Right Side', boxH, D, T)}
      />

      {/* Bottom Deck (Butt-jointed between sides) */}
      <BoxPart
        id={`${cabinet.id}-bottom`}
        pos={[0, boxBottomY + T / 2, 0]}
        size={[openingW, T, D]}
        color={cabinet.type === 'island_feeding_niche' ? nicheLinerColor : plyColor}
        selected={selectedPartId === `${cabinet.id}-bottom`}
        onClick={makeClick(`${cabinet.id}-bottom`, 'Carcass Bottom Deck', openingW, D, T)}
      />

      {/* Top Deck OR Front/Rear Top Stretchers */}
      {usesFullTop ? (
        <BoxPart
          id={`${cabinet.id}-top`}
          pos={[0, boxBottomY + boxH - T / 2 + ex * 0.4, 0]}
          size={[openingW, T, D]}
          color={plyColor}
          selected={selectedPartId === `${cabinet.id}-top`}
          onClick={makeClick(`${cabinet.id}-top`, 'Carcass Top Deck', openingW, D, T)}
        />
      ) : (
        <>
          <BoxPart
            id={`${cabinet.id}-top-stretchers`}
            pos={[
              0,
              boxBottomY + boxH - T / 2 + ex * 0.4,
              D / 2 - specs.topStretcherWidth / 2,
            ]}
            size={[openingW, T, specs.topStretcherWidth]}
            color={plyColor}
            selected={selectedPartId === `${cabinet.id}-top-stretchers`}
            onClick={makeClick(
              `${cabinet.id}-top-stretchers`,
              'Front Top Stretcher',
              openingW,
              specs.topStretcherWidth,
              T,
            )}
          />
          <BoxPart
            id={`${cabinet.id}-top-stretchers-r`}
            pos={[
              0,
              boxBottomY + boxH - T / 2 + ex * 0.4,
              -D / 2 + backT + specs.topStretcherWidth / 2,
            ]}
            size={[openingW, T, specs.topStretcherWidth]}
            color={plyColor}
            selected={selectedPartId === `${cabinet.id}-top-stretchers`}
            onClick={makeClick(
              `${cabinet.id}-top-stretchers`,
              'Rear Top Stretcher',
              openingW,
              specs.topStretcherWidth,
              T,
            )}
          />
        </>
      )}

      {/* Back Panel (Split/Ventilated for Appliance Cabinet, Full Inset or 1/4" Captured otherwise) */}
      {cabinet.type === 'appliance_cabinet' && cabinet.applianceConfig?.ventilatedBack ? (
        <>
          <BoxPart
            id={`${cabinet.id}-back-lower`}
            pos={[
              0,
              boxBottomY + T + cabinet.applianceConfig.cutoutElevationFromBottom / 2,
              -D / 2 + backT / 2 - ex,
            ]}
            size={[openingW, Math.max(40, cabinet.applianceConfig.cutoutElevationFromBottom - T), backT]}
            color={backColor}
            selected={selectedPartId === `${cabinet.id}-back-lower`}
            onClick={makeClick(`${cabinet.id}-back-lower`, 'Lower Inset Back', cabinet.applianceConfig.cutoutElevationFromBottom, openingW, backT)}
          />
          <BoxPart
            id={`${cabinet.id}-back-upper`}
            pos={[
              0,
              boxBottomY +
                boxH -
                T -
                Math.max(
                  40,
                  build.interiorHeight -
                    cabinet.applianceConfig.cutoutElevationFromBottom -
                    cabinet.applianceConfig.cutoutHeight,
                ) /
                  2,
              -D / 2 + backT / 2 - ex,
            ]}
            size={[
              openingW,
              Math.max(
                40,
                build.interiorHeight -
                  cabinet.applianceConfig.cutoutElevationFromBottom -
                  cabinet.applianceConfig.cutoutHeight,
              ),
              backT,
            ]}
            color={backColor}
            selected={selectedPartId === `${cabinet.id}-back-upper`}
            onClick={makeClick(`${cabinet.id}-back-upper`, 'Upper Inset Back', 400, openingW, backT)}
          />
        </>
      ) : (
        <BoxPart
          id={specs.backStyle === 'full_inset' ? `${cabinet.id}-back-full` : `${cabinet.id}-back-thin`}
          pos={[0, boxCenterY, -D / 2 + backT / 2 - ex]}
          size={[openingW, build.interiorHeight, backT]}
          color={cabinet.type === 'island_feeding_niche' ? nicheLinerColor : backColor}
          selected={
            selectedPartId === `${cabinet.id}-back-full` ||
            selectedPartId === `${cabinet.id}-back-thin`
          }
          onClick={makeClick(
            specs.backStyle === 'full_inset' ? `${cabinet.id}-back-full` : `${cabinet.id}-back-thin`,
            'Carcass Back Panel',
            build.interiorHeight,
            openingW,
            backT,
          )}
        />
      )}

      {/* Appliance Cabinet Reinforced Shelf & Cutout Header */}
      {cabinet.type === 'appliance_cabinet' && cabinet.applianceConfig && (
        <>
          <BoxPart
            id={`${cabinet.id}-appliance-shelf`}
            pos={[0, boxBottomY + T + cabinet.applianceConfig.cutoutElevationFromBottom, backT / 2]}
            size={[openingW, T, build.interiorDepth]}
            color={plyColor}
            selected={selectedPartId === `${cabinet.id}-appliance-shelf`}
            onClick={makeClick(`${cabinet.id}-appliance-shelf`, 'Reinforced Support Shelf', openingW, build.interiorDepth, T)}
          />
          <BoxPart
            id={`${cabinet.id}-appliance-header-shelf`}
            pos={[
              0,
              boxBottomY +
                T +
                cabinet.applianceConfig.cutoutElevationFromBottom +
                cabinet.applianceConfig.cutoutHeight +
                T,
              backT / 2,
            ]}
            size={[openingW, T, build.interiorDepth]}
            color={plyColor}
            selected={selectedPartId === `${cabinet.id}-appliance-header-shelf`}
            onClick={makeClick(`${cabinet.id}-appliance-header-shelf`, 'Appliance Cutout Top Divider', openingW, build.interiorDepth, T)}
          />
          {/* Appliance Cutout Silhouette */}
          <BoxPart
            id={`${cabinet.id}-appliance-body`}
            pos={[
              0,
              boxBottomY +
                T +
                cabinet.applianceConfig.cutoutElevationFromBottom +
                T / 2 +
                cabinet.applianceConfig.cutoutHeight / 2,
              20,
            ]}
            size={[
              Math.min(openingW - 6, cabinet.applianceConfig.cutoutWidth),
              cabinet.applianceConfig.cutoutHeight - 8,
              build.interiorDepth - 40,
            ]}
            color="#1e293b"
            opacity={0.75}
            transparent
            selected={false}
            onClick={(e) => {
              e.stopPropagation();
              onSelectCabinet(cabinet.id);
            }}
          />
        </>
      )}

      {/* Island Feeding Niche Horizontal Ceiling Divider */}
      {cabinet.type === 'island_feeding_niche' && cabinet.feedingNicheConfig && (
        <BoxPart
          id={`${cabinet.id}-niche-top-deck`}
          pos={[0, boxBottomY + T + cabinet.feedingNicheConfig.nicheHeight, backT / 2]}
          size={[openingW, T, build.interiorDepth]}
          color={nicheLinerColor}
          selected={selectedPartId === `${cabinet.id}-niche-top-deck`}
          onClick={makeClick(`${cabinet.id}-niche-top-deck`, 'Feeding Niche Ceiling Shelf', openingW, build.interiorDepth, T)}
        />
      )}

      {/* Adjustable Shelves */}
      {cabinet.shelfCount > 0 &&
        Array.from({ length: cabinet.shelfCount }).map((_, idx) => {
          const shelfSpacing = build.interiorHeight / (cabinet.shelfCount + 1);
          const shelfY = boxBottomY + T + shelfSpacing * (idx + 1);
          return (
            <BoxPart
              key={`shelf-${idx}`}
              id={`${cabinet.id}-adjustable-shelves`}
              pos={[0, shelfY, -10 + ex * 0.45]}
              size={[openingW - 2, T, Math.max(120, build.interiorDepth - 20)]}
              color={plyColor}
              selected={selectedPartId === `${cabinet.id}-adjustable-shelves`}
              onClick={makeClick(
                `${cabinet.id}-adjustable-shelves`,
                'Adjustable Shelf',
                openingW - 2,
                build.interiorDepth - 20,
                T,
              )}
            />
          );
        })}

      {/* 32mm System Hole Rows (Visible when Hide Doors is ON!) */}
      {hideDoors && build.systemHoles && (
        <group>
          {build.systemHoles.verticalOffsetsFromBottomInside
            .filter((_, idx) => idx % 2 === 0)
            .map((offsetY, i) => (
              <group key={`hole-${i}`}>
                <mesh
                  position={[
                    (-W / 2 + T + 0.6 - ex) * S,
                    (boxBottomY + T + offsetY) * S,
                    (D / 2 - specs.systemHoleSetback) * S,
                  ]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.0025, 0.0025, 0.002, 8]} />
                  <meshBasicMaterial color="#1e293b" />
                </mesh>
                <mesh
                  position={[
                    (W / 2 - T - 0.6 + ex) * S,
                    (boxBottomY + T + offsetY) * S,
                    (D / 2 - specs.systemHoleSetback) * S,
                  ]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.0025, 0.0025, 0.002, 8]} />
                  <meshBasicMaterial color="#1e293b" />
                </mesh>
              </group>
            ))}
        </group>
      )}

      {/* 1/2" Maple Blum Undermount Drawer Boxes */}
      {drawerVisuals.map(({ slot, drawerCalc, centerY }) => {
        if (!drawerCalc) return null;
        const boxW = drawerCalc.outsideWidth;
        const boxHDrawer = Math.max(40, drawerCalc.maxBoxHeight);
        const boxD = drawerCalc.boxDepth;
        const sideT = specs.drawerBoxThickness;
        const zCenter = D / 2 - boxD / 2 - 12 + ex * 1.1;
        const drawerY =
          cabinet.type === 'appliance_cabinet'
            ? boxBottomY + T + (slot.moduleUnits32mm * specs.systemGrid) / 2
            : centerY;

        return (
          <group key={`dbox-${slot.id}`}>
            {/* Left Side */}
            <BoxPart
              id={`${cabinet.id}-${slot.id}-box-sides`}
              pos={[-boxW / 2 + sideT / 2, drawerY, zCenter]}
              size={[sideT, boxHDrawer, boxD]}
              color={mapleColor}
              selected={selectedPartId === `${cabinet.id}-${slot.id}-box-sides`}
              onClick={makeClick(
                `${cabinet.id}-${slot.id}-box-sides`,
                `${drawerCalc.label} — Drawer Sides`,
                boxD,
                boxHDrawer,
                sideT,
              )}
            />
            {/* Right Side */}
            <BoxPart
              id={`${cabinet.id}-${slot.id}-box-sides-r`}
              pos={[boxW / 2 - sideT / 2, drawerY, zCenter]}
              size={[sideT, boxHDrawer, boxD]}
              color={mapleColor}
              selected={selectedPartId === `${cabinet.id}-${slot.id}-box-sides`}
              onClick={makeClick(
                `${cabinet.id}-${slot.id}-box-sides`,
                `${drawerCalc.label} — Drawer Sides`,
                boxD,
                boxHDrawer,
                sideT,
              )}
            />
            {/* Sub-Front */}
            <BoxPart
              id={`${cabinet.id}-${slot.id}-box-front`}
              pos={[0, drawerY, zCenter + boxD / 2 - sideT / 2]}
              size={[drawerCalc.insideWidth, boxHDrawer, sideT]}
              color={mapleColor}
              selected={selectedPartId === `${cabinet.id}-${slot.id}-box-front`}
              onClick={makeClick(
                `${cabinet.id}-${slot.id}-box-front`,
                `${drawerCalc.label} — Sub-Front`,
                drawerCalc.insideWidth,
                boxHDrawer,
                sideT,
              )}
            />
            {/* Back */}
            <BoxPart
              id={`${cabinet.id}-${slot.id}-box-back`}
              pos={[0, drawerY, zCenter - boxD / 2 + sideT / 2]}
              size={[drawerCalc.insideWidth, boxHDrawer, sideT]}
              color={mapleColor}
              selected={selectedPartId === `${cabinet.id}-${slot.id}-box-back`}
              onClick={makeClick(
                `${cabinet.id}-${slot.id}-box-back`,
                `${drawerCalc.label} — Drawer Back (Blum Notched)`,
                drawerCalc.insideWidth,
                boxHDrawer,
                sideT,
              )}
            />
            {/* Recessed 1/4" Drawer Bottom (13mm recess) */}
            <BoxPart
              id={`${cabinet.id}-${slot.id}-box-bottom`}
              pos={[
                0,
                drawerY - boxHDrawer / 2 + drawerCalc.bottomRecess + specs.drawerBottomThickness / 2,
                zCenter,
              ]}
              size={[drawerCalc.insideWidth, specs.drawerBottomThickness, boxD - 2 * sideT]}
              color={mapleBottomColor}
              selected={selectedPartId === `${cabinet.id}-${slot.id}-box-bottom`}
              onClick={makeClick(
                `${cabinet.id}-${slot.id}-box-bottom`,
                `${drawerCalc.label} — Drawer Bottom`,
                drawerCalc.bottomDepth,
                drawerCalc.bottomWidth,
                specs.drawerBottomThickness,
              )}
            />
          </group>
        );
      })}

      {/* 5-Piece Shaker Drawer Fronts & False Fronts */}
      {!hideDoors &&
        drawerVisuals.map(({ slot, shakerCalc, centerY }) => {
          if (!shakerCalc) return null;
          const frontZ = D / 2 + specs.shakerThickness / 2 + 2 + ex * 1.9;
          const yPos =
            cabinet.type === 'appliance_cabinet'
              ? boxBottomY + T + (slot.moduleUnits32mm * specs.systemGrid) / 2
              : centerY;
          return (
            <ShakerPanel3D
              key={`sf-${slot.id}`}
              idPrefix={`${cabinet.id}-${shakerCalc.id}-stiles`}
              centerX={0}
              centerY={yPos}
              centerZ={frontZ}
              width={shakerCalc.frontWidth}
              height={shakerCalc.frontHeight}
              thickness={specs.shakerThickness}
              stileWidth={shakerCalc.stileWidth}
              railWidth={shakerCalc.railWidth}
              panelThickness={specs.shakerPanelThickness}
              colorFrame={shakerFrameColor}
              colorPanel={shakerPanelColor}
              selectedPartId={selectedPartId}
              onSelect={makeClick(
                `${cabinet.id}-${shakerCalc.id}-stiles`,
                shakerCalc.label,
                shakerCalc.frontHeight,
                shakerCalc.frontWidth,
                specs.shakerThickness,
              )}
            />
          );
        })}

      {/* 5-Piece Shaker Doors (1 or 2 doors) */}
      {!hideDoors && doorShaker && cabinet.doorConfig.count > 0 && (
        <group>
          {(() => {
            const count = cabinet.doorConfig.count;
            const frontZ = D / 2 + specs.shakerThickness / 2 + 2 + ex * 1.9;
            const doorCenterY =
              cabinet.type === 'appliance_cabinet'
                ? boxBottomY + boxH - doorShaker.frontHeight / 2 - specs.revealGap / 2
                : boxBottomY + doorShaker.frontHeight / 2 + specs.revealGap / 2;

            if (count === 1) {
              return (
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                  centerX={0}
                  centerY={doorCenterY}
                  centerZ={frontZ}
                  width={doorShaker.frontWidth}
                  height={doorShaker.frontHeight}
                  thickness={specs.shakerThickness}
                  stileWidth={doorShaker.stileWidth}
                  railWidth={doorShaker.railWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(
                    `${cabinet.id}-${doorShaker.id}-stiles`,
                    'Shaker Door',
                    doorShaker.frontHeight,
                    doorShaker.frontWidth,
                    specs.shakerThickness,
                  )}
                />
              );
            }

            const halfShift = doorShaker.frontWidth / 2 + specs.revealGap / 2;
            return (
              <>
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                  centerX={-halfShift}
                  centerY={doorCenterY}
                  centerZ={frontZ}
                  width={doorShaker.frontWidth}
                  height={doorShaker.frontHeight}
                  thickness={specs.shakerThickness}
                  stileWidth={doorShaker.stileWidth}
                  railWidth={doorShaker.railWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(
                    `${cabinet.id}-${doorShaker.id}-stiles`,
                    'Shaker Door (Left)',
                    doorShaker.frontHeight,
                    doorShaker.frontWidth,
                    specs.shakerThickness,
                  )}
                />
                <ShakerPanel3D
                  idPrefix={`${cabinet.id}-${doorShaker.id}-stiles`}
                  centerX={halfShift}
                  centerY={doorCenterY}
                  centerZ={frontZ}
                  width={doorShaker.frontWidth}
                  height={doorShaker.frontHeight}
                  thickness={specs.shakerThickness}
                  stileWidth={doorShaker.stileWidth}
                  railWidth={doorShaker.railWidth}
                  panelThickness={specs.shakerPanelThickness}
                  colorFrame={shakerFrameColor}
                  colorPanel={shakerPanelColor}
                  selectedPartId={selectedPartId}
                  onSelect={makeClick(
                    `${cabinet.id}-${doorShaker.id}-stiles`,
                    'Shaker Door (Right)',
                    doorShaker.frontHeight,
                    doorShaker.frontWidth,
                    specs.shakerThickness,
                  )}
                />
              </>
            );
          })()}
        </group>
      )}
      </group>
    </group>
  );
}
