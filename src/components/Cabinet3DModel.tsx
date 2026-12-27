import type { ThreeEvent } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import type { CabinetBuildResult, CutPart } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';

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
  offsetXMm: number;
  selected: boolean;
  selectedPartId: string | null;
  hideDoors: boolean;
  exploded: boolean;
  clayMode: boolean;
  onSelectCabinet: (cabinetId: string) => void;
  onSelectPart: (info: SelectedPartInfo) => void;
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
  opacity?: number;
  transparent?: boolean;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
}

function BoxPart({
  pos,
  size,
  color,
  selected,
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
      {!transparent && <Edges threshold={15} color={selected ? '#ffffff' : '#3f3f46'} />}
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
  offsetXMm,
  selected,
  selectedPartId,
  hideDoors,
  exploded,
  clayMode,
  onSelectCabinet,
  onSelectPart,
}: Cabinet3DModelProps) {
  const { cabinet } = build;
  const T = specs.carcassThickness;
  const W = cabinet.width;
  const H = cabinet.height;
  const D = cabinet.depth;
  const ex = exploded ? 95 : 0;

  // Architectural Studio Color Palette (Warm Rift White Oak / Birch CAD Look vs Pure Clay)
  const plyColor = clayMode ? '#f1f0ec' : '#dfc8a4';
  const backColor = clayMode ? '#e5e3dd' : '#d2b78e';
  const mapleColor = clayMode ? '#f7f6f2' : '#ecd9b9';
  const mapleBottomColor = clayMode ? '#e9e7e1' : '#dec59c';
  const shakerFrameColor = clayMode ? '#faf9f7' : selected ? '#c4a476' : '#d5ba92';
  const shakerPanelColor = clayMode ? '#eceae4' : selected ? '#b89668' : '#c8ab80';
  const toeKickColor = clayMode ? '#d4d4d8' : '#78716c';
  const nicheLinerColor = clayMode ? '#e4e4e7' : '#d6d3d1';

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
  const baseElevationY = isWall ? 1372 : 0; // 54" wall cabinet mount height

  // Undercounter Appliance Opening (Zero Carcass Box)
  if (!build.hasCarcassBox) {
    const cfg = cabinet.undercounterConfig;
    return (
      <group position={[(offsetXMm + W / 2) * S, 0, 0]}>
        {cfg?.leftEndPanel && (
          <BoxPart
            id={`${cabinet.id}-end-panel-left`}
            pos={[-W / 2 - T / 2 - ex, H / 2, 0]}
            size={[T, H, D]}
            color={shakerFrameColor}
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
            selected={selectedPartId === `${cabinet.id}-end-panel-right`}
            onClick={makeClick(`${cabinet.id}-end-panel-right`, 'Right Flanking End Panel', H, D, T)}
          />
        )}
        {/* Translucent beverage fridge clearance volume */}
        <BoxPart
          id={`${cabinet.id}-fridge-zone`}
          pos={[0, (H - 12) / 2, -10]}
          size={[W - 12, H - 12, D - 25]}
          color="#38bdf8"
          opacity={0.18}
          transparent
          selected={false}
          onClick={(e) => {
            e.stopPropagation();
            onSelectCabinet(cabinet.id);
          }}
        />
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

  return (
    <group position={[(offsetXMm + W / 2) * S, 0, 0]}>
      {/* Subtle Architectural Selection Outline on Floor */}
      {selected && (
        <mesh position={[0, (baseElevationY + 2) * S, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[(W + 28) * S, (D + 28) * S]} />
          <meshBasicMaterial color="#18181b" transparent opacity={0.1} />
        </mesh>
      )}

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
  );
}
