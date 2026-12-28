import { memo, useMemo } from 'react';
import * as THREE from 'three';
import type { IslandDesignConfig } from '../types/cabinet';
import {
  COUNTERTOP_MATERIAL_OPTIONS,
  type CountertopMaterial,
  type ShopSpecs,
  WOOD_SPECIES_OPTIONS,
} from '../types/specs';
import type {
  CountertopSegment,
  CountertopSinkCutout,
} from '../engine/countertopEngine';
import {
  getCachedBasicMaterial,
  getCachedStandardMaterial,
  NOOP_RAYCAST,
  SharedBoxMm,
  UNIT_BOX_GEO,
  UNIT_CYLINDER_GEO,
} from '../utils/threeShared';

const S = 0.001;
const stoneTextureCache = new Map<string, THREE.CanvasTexture>();

function getCountertopTexture(material: CountertopMaterial): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cached = stoneTextureCache.get(material);
  if (cached) return cached;

  const meta =
    COUNTERTOP_MATERIAL_OPTIONS.find((m) => m.id === material) ??
    COUNTERTOP_MATERIAL_OPTIONS[0];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = meta.hex;
  ctx.fillRect(0, 0, 256, 256);

  if (material.startsWith('butcher_block')) {
    // Edge-grain butcher block staves
    for (let y = 0; y < 256; y += 16) {
      ctx.fillStyle = y % 32 === 0 ? meta.hex : meta.veinHex;
      ctx.globalAlpha = 0.14;
      ctx.fillRect(0, y, 256, 15);
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = meta.veinHex;
      ctx.fillRect(0, y, 256, 1);
    }
  } else {
    // Subtle architectural marble / quartz / quartzite / soapstone organic veining
    ctx.strokeStyle = meta.veinHex;
    const isBoldVein =
      material === 'calacatta_marble' ||
      material === 'calacatta_gold_quartz' ||
      material === 'taj_mahal_quartzite';
    for (let i = 0; i < (isBoldVein ? 16 : 12); i++) {
      ctx.globalAlpha = isBoldVein ? 0.34 : 0.16;
      ctx.lineWidth = isBoldVein && i % 3 === 0 ? 2.8 : 1.0;
      ctx.beginPath();
      const startY = (i * 23) % 256;
      ctx.moveTo(0, startY);
      ctx.bezierCurveTo(
        80,
        startY + Math.sin(i * 1.3) * 34,
        175,
        startY - Math.cos(i * 1.9) * 32,
        256,
        (startY + 42) % 256,
      );
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  stoneTextureCache.set(material, tex);
  return tex;
}

function SinkBasinAndFaucet3D({
  cutout,
  topYMm,
  thicknessMm,
  clayMode,
}: {
  cutout: CountertopSinkCutout;
  topYMm: number;
  thicknessMm: number;
  clayMode: boolean;
}) {
  const W = cutout.endXMm - cutout.startXMm;
  const D = cutout.maxZMm - cutout.minZMm;
  const H = cutout.bowlDepthMm;
  const cx = (cutout.startXMm + cutout.endXMm) / 2;
  const cz = (cutout.minZMm + cutout.maxZMm) / 2;
  const wallT = 14;
  // Undermount rim sits just under stone slab; farmhouse apron projects flush with countertop front
  const rimTopY = topYMm - thicknessMm + 4;
  const floorY = rimTopY - H;
  const centerY = rimTopY - H / 2;

  const sinkPalette =
    cutout.finish === 'white_fireclay'
      ? { color: '#fafaf9', metal: 0.04, rough: 0.18 }
      : cutout.finish === 'matte_black'
        ? { color: '#27272a', metal: 0.12, rough: 0.52 }
        : { color: '#cfd4da', metal: 0.72, rough: 0.26 };

  const faucetColor = clayMode
    ? '#a1a1aa'
    : cutout.faucetFinish === 'matte_black'
      ? '#1f2937'
      : cutout.faucetFinish === 'brushed_brass'
        ? '#c59d45'
        : cutout.faucetFinish === 'chrome'
          ? '#e5e7eb'
          : '#b8bec7';

  const bodyColor = clayMode ? '#e4e4e7' : sinkPalette.color;
  const bodyMetal = clayMode ? 0.04 : sinkPalette.metal;
  const bodyRough = clayMode ? 0.72 : sinkPalette.rough;
  const isFarmhouse = cutout.style === 'apron_farmhouse';
  const isDouble = cutout.style === 'undermount_double';
  const frontSign = cutout.frontSideZ === 'positive' ? 1 : -1;
  // Faucet mounts centered on the stone deck behind the sink basin
  const faucetZ =
    cutout.frontSideZ === 'positive' ? cutout.minZMm - 44 : cutout.maxZMm + 44;

  const faucetMat = getCachedStandardMaterial({
    color: faucetColor,
    metalness: 0.78,
    roughness: 0.24,
  });
  const drainMat = getCachedStandardMaterial({
    color: '#9ca3af',
    metalness: 0.8,
    roughness: 0.22,
  });

  return (
    <group>
      {/* Basin Bottom Floor */}
      <SharedBoxMm
        posMm={[cx, floorY, cz]}
        sizeMm={[W, wallT, D]}
        color={bodyColor}
        metalness={bodyMetal}
        roughness={bodyRough}
        edgeColor={null}
        castShadow={false}
        receiveShadow
      />

      {/* Left, Right, Back & Front Basin Walls */}
      <SharedBoxMm
        posMm={[cutout.startXMm + wallT / 2, centerY, cz]}
        sizeMm={[wallT, H, D]}
        color={bodyColor}
        metalness={bodyMetal}
        roughness={bodyRough}
        edgeColor={null}
        castShadow={false}
      />
      <SharedBoxMm
        posMm={[cutout.endXMm - wallT / 2, centerY, cz]}
        sizeMm={[wallT, H, D]}
        color={bodyColor}
        metalness={bodyMetal}
        roughness={bodyRough}
        edgeColor={null}
        castShadow={false}
      />
      <SharedBoxMm
        posMm={[
          cx,
          centerY,
          cutout.frontSideZ === 'positive'
            ? cutout.minZMm + wallT / 2
            : cutout.maxZMm - wallT / 2,
        ]}
        sizeMm={[W, H, wallT]}
        color={bodyColor}
        metalness={bodyMetal}
        roughness={bodyRough}
        edgeColor={null}
        castShadow={false}
      />

      {isFarmhouse ? (
        /* Iconic Exposed Farmhouse Apron Front (projects proud of cabinet doors & meets countertop flush!) */
        <SharedBoxMm
          posMm={[
            cx,
            topYMm - H / 2 - 4,
            cutout.frontSideZ === 'positive'
              ? cutout.maxZMm + 8
              : cutout.minZMm - 8,
          ]}
          sizeMm={[W + 18, H + thicknessMm - 8, 36]}
          color={bodyColor}
          metalness={bodyMetal}
          roughness={bodyRough}
          edgeColor="#71717a"
        />
      ) : (
        <SharedBoxMm
          posMm={[
            cx,
            centerY,
            cutout.frontSideZ === 'positive'
              ? cutout.maxZMm - wallT / 2
              : cutout.minZMm + wallT / 2,
          ]}
          sizeMm={[W, H, wallT]}
          color={bodyColor}
          metalness={bodyMetal}
          roughness={bodyRough}
          edgeColor={null}
          castShadow={false}
        />
      )}

      {/* Center 50/50 Divider Wall for Double-Bowl Undermount */}
      {isDouble && (
        <SharedBoxMm
          posMm={[cx, floorY + H * 0.42, cz]}
          sizeMm={[22, H * 0.84, D - 24]}
          color={bodyColor}
          metalness={bodyMetal}
          roughness={bodyRough}
          edgeColor="#71717a"
          castShadow={false}
        />
      )}

      {/* Stainless Drain Flange(s) */}
      {(isDouble ? [cx - W * 0.24, cx + W * 0.24] : [cx]).map((dx, i) => (
        <mesh
          key={`drain-${i}`}
          geometry={UNIT_CYLINDER_GEO}
          material={drainMat}
          position={[dx * S, (floorY + wallT / 2 + 2) * S, (cz - frontSign * 30) * S]}
          scale={[44 * S, 4 * S, 44 * S]}
          raycast={NOOP_RAYCAST}
        />
      ))}

      {/* Architectural High-Arc Gooseneck Kitchen Faucet */}
      <group position={[cx * S, topYMm * S, faucetZ * S]}>
        {/* Escutcheon Base */}
        <mesh
          geometry={UNIT_CYLINDER_GEO}
          material={faucetMat}
          position={[0, 12 * S, 0]}
          scale={[26 * S, 24 * S, 26 * S]}
          castShadow
        />
        {/* Vertical Riser Neck */}
        <mesh
          geometry={UNIT_CYLINDER_GEO}
          material={faucetMat}
          position={[0, 140 * S, 0]}
          scale={[12.5 * S, 250 * S, 12.5 * S]}
          castShadow
        />
        {/* Top Gooseneck Arch Bridge */}
        <mesh
          geometry={UNIT_CYLINDER_GEO}
          material={faucetMat}
          position={[0, 265 * S, (frontSign * 95) * S]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[11 * S, 190 * S, 11 * S]}
          castShadow
        />
        {/* Downward Pull-Down Spray Head */}
        <mesh
          geometry={UNIT_CYLINDER_GEO}
          material={faucetMat}
          position={[0, 215 * S, (frontSign * 185) * S]}
          scale={[14.5 * S, 100 * S, 14.5 * S]}
          castShadow
        />
        {/* Side Temperature Lever Handle */}
        <mesh
          geometry={UNIT_CYLINDER_GEO}
          material={faucetMat}
          position={[44 * S, 76 * S, 0]}
          rotation={[0, 0, Math.PI / 2]}
          scale={[6 * S, 68 * S, 6 * S]}
          castShadow
        />
      </group>
    </group>
  );
}

/**
 * Renders a continuous architectural 3D countertop slab (perimeter OR island)
 * with realistic veining texture, true 4-piece framed sink cutouts + 3D recessed sink/faucet,
 * crisp mitered waterfall ends, and optional 4" stone splash curb.
 */
export const CountertopSegment3D = memo(function CountertopSegment3D({
  segment,
  specs,
  clayMode,
}: {
  segment: CountertopSegment;
  specs: ShopSpecs;
  clayMode: boolean;
}) {
  const matId = specs.countertop?.material ?? 'calacatta_marble';
  const customHex = specs.countertop?.customColorHex;
  const matMeta =
    COUNTERTOP_MATERIAL_OPTIONS.find((m) => m.id === matId) ??
    COUNTERTOP_MATERIAL_OPTIONS[0];
  const tex = useMemo(
    () => (clayMode || customHex ? null : getCountertopTexture(matId)),
    [clayMode, customHex, matId],
  );

  const lengthMm = Math.max(10, segment.endXMm - segment.startXMm);
  const depthMm = Math.max(10, segment.maxZMm - segment.minZMm);
  const centerX = (segment.startXMm + segment.endXMm) / 2;
  const centerZ = (segment.minZMm + segment.maxZMm) / 2;
  const centerY = segment.bottomYMm + segment.thicknessMm / 2;
  const topYMm = segment.bottomYMm + segment.thicknessMm;
  const color = clayMode ? '#f4f4f5' : customHex || matMeta.hex;
  const wfThick = segment.thicknessMm;
  const wfHeight = segment.bottomYMm;

  // Build horizontal stone slab pieces cleanly split around any sink cutouts!
  const slabPieces = useMemo(() => {
    const cuts = segment.sinkCutouts ?? [];
    if (cuts.length === 0) {
      return [
        {
          id: 'full',
          x0: segment.startXMm,
          x1: segment.endXMm,
          z0: segment.minZMm,
          z1: segment.maxZMm,
        },
      ];
    }
    const pieces: { id: string; x0: number; x1: number; z0: number; z1: number }[] = [];
    let cursorX = segment.startXMm;
    cuts.forEach((cut, idx) => {
      if (cut.startXMm > cursorX + 4) {
        pieces.push({
          id: `left-${idx}`,
          x0: cursorX,
          x1: cut.startXMm,
          z0: segment.minZMm,
          z1: segment.maxZMm,
        });
      }
      // Back stone strip (faucet deck)
      if (cut.minZMm > segment.minZMm + 4) {
        pieces.push({
          id: `back-${idx}`,
          x0: cut.startXMm,
          x1: cut.endXMm,
          z0: segment.minZMm,
          z1: cut.minZMm,
        });
      }
      // Front stone rail strip (omitted automatically when farmhouse apron extends to front edge)
      if (segment.maxZMm > cut.maxZMm + 4) {
        pieces.push({
          id: `front-${idx}`,
          x0: cut.startXMm,
          x1: cut.endXMm,
          z0: cut.maxZMm,
          z1: segment.maxZMm,
        });
      }
      cursorX = Math.max(cursorX, cut.endXMm);
    });
    if (segment.endXMm > cursorX + 4) {
      pieces.push({
        id: 'right-end',
        x0: cursorX,
        x1: segment.endXMm,
        z0: segment.minZMm,
        z1: segment.maxZMm,
      });
    }
    return pieces;
  }, [segment]);

  return (
    <group>
      {/* Main Horizontal Countertop Slab Pieces (True Open Cutout Around Sinks!) */}
      {slabPieces.map((p) => {
        const pw = Math.max(4, p.x1 - p.x0);
        const pd = Math.max(4, p.z1 - p.z0);
        return (
          <SharedBoxMm
            key={p.id}
            posMm={[(p.x0 + p.x1) / 2, centerY, (p.z0 + p.z1) / 2]}
            sizeMm={[pw, segment.thicknessMm, pd]}
            color={color}
            map={tex}
            roughness={clayMode ? 0.78 : matMeta.roughness}
            metalness={0.04}
            edgeColor="#71717a"
          />
        );
      })}

      {/* 3D Recessed Kitchen Sink Basin(s) & Gooseneck Faucet */}
      {(segment.sinkCutouts ?? []).map((cut) => (
        <SinkBasinAndFaucet3D
          key={`sink-${cut.cabinetId}`}
          cutout={cut}
          topYMm={topYMm}
          thicknessMm={segment.thicknessMm}
          clayMode={clayMode}
        />
      ))}

      {/* Optional 4" (102mm) Matching Backsplash Stone Curb along Perimeter Walls */}
      {!segment.isIsland && specs.countertop?.includeBackSplashCurb && (
        <SharedBoxMm
          posMm={[centerX, segment.bottomYMm + segment.thicknessMm + 51, 10]}
          sizeMm={[lengthMm, 102, 20]}
          color={color}
          map={tex}
          roughness={clayMode ? 0.78 : matMeta.roughness}
          edgeColor="#71717a"
        />
      )}

      {/* Optional Mitered Waterfall Stone End Legs (Island) */}
      {segment.waterfallLeft && (
        <SharedBoxMm
          posMm={[segment.startXMm - wfThick / 2, wfHeight / 2, centerZ]}
          sizeMm={[wfThick, wfHeight + segment.thicknessMm, depthMm]}
          color={color}
          map={tex}
          roughness={clayMode ? 0.78 : matMeta.roughness}
          edgeColor="#71717a"
        />
      )}
      {segment.waterfallRight && (
        <SharedBoxMm
          posMm={[segment.endXMm + wfThick / 2, wfHeight / 2, centerZ]}
          sizeMm={[wfThick, wfHeight + segment.thicknessMm, depthMm]}
          color={color}
          map={tex}
          roughness={clayMode ? 0.78 : matMeta.roughness}
          edgeColor="#71717a"
        />
      )}
    </group>
  );
});

/**
 * Renders continuous architectural island decorative wrap paneling across the island seating back
 * (Shaker Wainscot, Beaded / Vertical V-Groove, Modern Wood Slats, or Seamless Flat Veneer)
 * plus optional decorative support posts under the 12" bar-stool seating overhang.
 */
export const IslandDecorativeWrap3D = memo(function IslandDecorativeWrap3D({
  bounds,
  design,
  specs,
  clayMode,
}: {
  bounds: {
    minX: number;
    maxX: number;
    spanWidthMm: number;
    depthMm: number;
    boxHeightMm: number;
    toeKickHeightMm: number;
    seatingSideZ: 'positive' | 'negative';
  };
  design: IslandDesignConfig;
  specs: ShopSpecs;
  clayMode: boolean;
}) {
  const style = design.panelStyle;
  if (!style || style === 'none') return null;

  const isPainted = specs.finishType === 'painted';
  const woodMeta =
    WOOD_SPECIES_OPTIONS.find((w) => w.id === (specs.woodSpecies ?? 'rift_white_oak')) ??
    WOOD_SPECIES_OPTIONS[0];
  const frameColor = clayMode
    ? '#f4f4f5'
    : isPainted
      ? specs.paintColorHex || '#f3f1ea'
      : woodMeta.frameHex;
  const recessedColor = clayMode
    ? '#e4e4e7'
    : isPainted
      ? '#dcd8ce'
      : woodMeta.panelHex;
  const grooveLineColor = clayMode ? '#a1a1aa' : '#52525b';

  const W = bounds.spanWidthMm;
  const H = bounds.boxHeightMm;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const panelT = 19;
  // Mount flush on the seating/back face of the island
  const backZ =
    bounds.seatingSideZ === 'positive'
      ? bounds.depthMm + panelT / 2
      : -panelT / 2;
  const outwardSign = bounds.seatingSideZ === 'positive' ? 1 : -1;
  const bayCount = Math.max(2, Math.min(5, Math.round(W / 680)));
  const bayWidth = W / bayCount;
  const stileW = 63.5;
  const basePlinthH = bounds.toeKickHeightMm;
  const topRailH = 76;
  const fieldH = Math.max(200, H - basePlinthH - topRailH);
  const fieldCenterY = basePlinthH + fieldH / 2;

  const grooveMat = getCachedBasicMaterial({ color: grooveLineColor });

  return (
    <group>
      {/* Base Plinth Trim (continuous flush baseboard on island seating side) */}
      <SharedBoxMm
        posMm={[centerX, basePlinthH / 2, backZ]}
        sizeMm={[W, basePlinthH, panelT + 4]}
        color={frameColor}
        roughness={0.62}
        edgeColor="#52525b"
      />

      {/* Top Under-Counter Rail */}
      <SharedBoxMm
        posMm={[centerX, H - topRailH / 2, backZ]}
        sizeMm={[W, topRailH, panelT]}
        color={frameColor}
        roughness={0.62}
        edgeColor="#52525b"
      />

      {/* Panel Field by Architectural Style */}
      {style === 'shaker_wainscot' && (
        <group>
          {/* Recessed Backing Panel */}
          <SharedBoxMm
            posMm={[centerX, fieldCenterY, backZ - outwardSign * 4]}
            sizeMm={[W, fieldH, 10]}
            color={recessedColor}
            roughness={0.68}
            edgeColor={null}
            castShadow={false}
          />
          {/* Vertical Balanced Wainscot Stiles */}
          {Array.from({ length: bayCount + 1 }).map((_, idx) => {
            const sx =
              idx === 0
                ? bounds.minX + stileW / 2
                : idx === bayCount
                  ? bounds.maxX - stileW / 2
                  : bounds.minX + idx * bayWidth;
            return (
              <SharedBoxMm
                key={`isl-stile-${idx}`}
                posMm={[sx, fieldCenterY, backZ]}
                sizeMm={[stileW, fieldH, panelT]}
                color={frameColor}
                roughness={0.62}
                edgeColor="#52525b"
              />
            );
          })}
        </group>
      )}

      {style === 'vertical_v_groove' && (() => {
        const plankW = 89; // 3.5" classic lakehouse beaded/V-groove planking
        const plankCount = Math.max(4, Math.round(W / plankW));
        const actualW = W / plankCount;
        return (
          <group>
            <SharedBoxMm
              posMm={[centerX, fieldCenterY, backZ]}
              sizeMm={[W, fieldH, panelT]}
              color={frameColor}
              roughness={0.64}
              edgeColor="#52525b"
            />
            {/* Crisp Vertical V-Groove / Bead Shadow Lines */}
            {Array.from({ length: plankCount - 1 }).map((_, idx) => {
              const gx = bounds.minX + (idx + 1) * actualW;
              return (
                <mesh
                  key={`vg-${idx}`}
                  geometry={UNIT_BOX_GEO}
                  material={grooveMat}
                  position={[gx * S, fieldCenterY * S, (backZ + outwardSign * (panelT / 2 + 0.8)) * S]}
                  scale={[3.5 * S, fieldH * S, 2 * S]}
                  raycast={NOOP_RAYCAST}
                />
              );
            })}
          </group>
        );
      })()}

      {style === 'recessed_slat' && (() => {
        const pitch = 44; // 1.75" modern architectural wood slat rhythm
        const count = Math.max(6, Math.floor(W / pitch));
        const actualPitch = W / count;
        return (
          <group>
            {/* Dark Acoustic / Shadow Backer */}
            <SharedBoxMm
              posMm={[centerX, fieldCenterY, backZ - outwardSign * 4]}
              sizeMm={[W, fieldH, 10]}
              color="#18181b"
              roughness={0.85}
              edgeColor={null}
              castShadow={false}
            />
            {Array.from({ length: count }).map((_, idx) => {
              const sx = bounds.minX + (idx + 0.5) * actualPitch;
              return (
                <SharedBoxMm
                  key={`slat-${idx}`}
                  posMm={[sx, fieldCenterY, backZ + outwardSign * 3]}
                  sizeMm={[actualPitch * 0.62, fieldH, 14]}
                  color={frameColor}
                  roughness={0.6}
                  edgeColor="#52525b"
                  castShadow={false}
                />
              );
            })}
          </group>
        );
      })()}

      {style === 'flat_veneer' && (
        <SharedBoxMm
          posMm={[centerX, fieldCenterY, backZ]}
          sizeMm={[W, fieldH, panelT]}
          color={frameColor}
          roughness={0.6}
          edgeColor="#52525b"
        />
      )}

      {/* Optional Architectural End Support Columns (frame the 12" seating overhang cleanly!) */}
      {design.endSupportColumns && (design.seatingOverhangMm ?? 0) >= 180 && (() => {
        const oh = Math.min(design.seatingOverhangMm ?? 305, 380);
        const colW = 76; // 3" architectural end return leg / post
        const colZ =
          bounds.seatingSideZ === 'positive'
            ? bounds.depthMm + oh - colW / 2 - 20
            : -oh + colW / 2 + 20;
        return (
          <group>
            <SharedBoxMm
              posMm={[bounds.minX + colW / 2, H / 2, colZ]}
              sizeMm={[colW, H, colW]}
              color={frameColor}
              roughness={0.62}
              edgeColor="#52525b"
            />
            <SharedBoxMm
              posMm={[bounds.maxX - colW / 2, H / 2, colZ]}
              sizeMm={[colW, H, colW]}
              color={frameColor}
              roughness={0.62}
              edgeColor="#52525b"
            />
          </group>
        );
      })()}
    </group>
  );
});

/**
 * Renders a finished 90° Architectural Inside-Corner Trim / Appliance Clearance Filler Post
 * (both base L-corner filler with toe-kick return + optional upper L-corner filler) so joined
 * L-shape and U-shape kitchen corners look sealed, crisp, and appliance-handle-safe!
 */
export const InsideCornerTrim3D = memo(function InsideCornerTrim3D({
  cornerXMm,
  cornerZMm,
  xDir,
  zDir,
  baseClearanceMm,
  upperClearanceMm,
  includeBase = true,
  renderBaseLegA = true,
  renderBaseLegB = true,
  includeUpper,
  renderUpperLegA = true,
  renderUpperLegB = true,
  baseBoxHeightMm = 768,
  toeKickHeightMm = 100,
  upperElevationMm = 1372,
  upperHeightMm = 928,
  specs,
  clayMode,
}: {
  cornerXMm: number;
  cornerZMm: number;
  /** Direction along X into the room from the corner (+1 or -1) */
  xDir: 1 | -1;
  /** Direction along Z into the room from the corner (+1 or -1) */
  zDir: 1 | -1;
  /** 76mm (3") standard L-corner filler or 102mm (4") appliance handle-clearance corner filler */
  baseClearanceMm: number;
  upperClearanceMm: number;
  includeBase?: boolean;
  /** Set false when the flanking cabinet on Wall A already renders its own left/right corner filler */
  renderBaseLegA?: boolean;
  /** Set false when the flanking cabinet on Wall B already renders its own left/right corner filler */
  renderBaseLegB?: boolean;
  includeUpper: boolean;
  renderUpperLegA?: boolean;
  renderUpperLegB?: boolean;
  baseBoxHeightMm?: number;
  toeKickHeightMm?: number;
  upperElevationMm?: number;
  upperHeightMm?: number;
  specs: ShopSpecs;
  clayMode: boolean;
}) {
  const isPainted = specs.finishType === 'painted';
  const woodMeta =
    WOOD_SPECIES_OPTIONS.find((w) => w.id === (specs.woodSpecies ?? 'rift_white_oak')) ??
    WOOD_SPECIES_OPTIONS[0];
  const trimColor = clayMode
    ? '#f4f4f5'
    : isPainted
      ? specs.paintColorHex || '#f3f1ea'
      : woodMeta.frameHex;
  const toeKickColor = clayMode ? '#d4d4d8' : '#78716c';
  const fillerThick = specs.shakerThickness || 19;
  const baseDepth = 610;
  const upperDepth = 330;
  const baseCenterY = toeKickHeightMm + baseBoxHeightMm / 2;

  // Base L-corner filler faces meet cleanly at (baseDepth, baseDepth) from the corner wall!
  const legA_X = cornerXMm + xDir * (baseDepth + baseClearanceMm / 2);
  const legA_Z = cornerZMm + zDir * (baseDepth + fillerThick / 2);
  const legB_X = cornerXMm + xDir * (baseDepth + fillerThick / 2);
  const legB_Z = cornerZMm + zDir * (baseDepth + baseClearanceMm / 2);

  return (
    <group>
      {includeBase && (
        <group>
          {/* Base 90° Inside-Corner L-Filler (Leg 1 along X — omitted if cabinet already has its own filler) */}
          {renderBaseLegA && (
            <SharedBoxMm
              posMm={[legA_X, baseCenterY, legA_Z]}
              sizeMm={[baseClearanceMm, baseBoxHeightMm, fillerThick]}
              color={trimColor}
              roughness={0.6}
              edgeColor="#52525b"
            />
          )}
          {/* Base 90° Inside-Corner L-Filler (Leg 2 along Z — omitted if cabinet already has its own filler) */}
          {renderBaseLegB && (
            <SharedBoxMm
              posMm={[legB_X, baseCenterY, legB_Z]}
              sizeMm={[fillerThick, baseBoxHeightMm, baseClearanceMm]}
              color={trimColor}
              roughness={0.6}
              edgeColor="#52525b"
            />
          )}
          {/* Corner Miter Joiner Post (seals the 19×19mm seam where the two perpendicular fillers meet) */}
          <SharedBoxMm
            posMm={[
              cornerXMm + xDir * (baseDepth + fillerThick / 2),
              baseCenterY,
              cornerZMm + zDir * (baseDepth + fillerThick / 2),
            ]}
            sizeMm={[fillerThick, baseBoxHeightMm, fillerThick]}
            color={trimColor}
            roughness={0.6}
            edgeColor="#52525b"
          />
          {/* Recessed Inside-Corner Toe-Kick Return */}
          <SharedBoxMm
            posMm={[
              cornerXMm + xDir * (baseDepth - specs.toeKickDepth / 2 + baseClearanceMm / 2),
              toeKickHeightMm / 2,
              cornerZMm + zDir * (baseDepth - specs.toeKickDepth / 2 + baseClearanceMm / 2),
            ]}
            sizeMm={[baseClearanceMm, toeKickHeightMm, baseClearanceMm]}
            color={toeKickColor}
            roughness={0.75}
            edgeColor={null}
            castShadow={false}
          />
        </group>
      )}

      {/* Upper 90° Inside-Corner L-Filler (ONLY when upper cabinets actually flank BOTH sides of this corner) */}
      {includeUpper && (
        <group>
          {renderUpperLegA && (
            <SharedBoxMm
              posMm={[
                cornerXMm + xDir * (upperDepth + upperClearanceMm / 2),
                upperElevationMm + upperHeightMm / 2,
                cornerZMm + zDir * (upperDepth + fillerThick / 2),
              ]}
              sizeMm={[upperClearanceMm, upperHeightMm, fillerThick]}
              color={trimColor}
              roughness={0.6}
              edgeColor="#52525b"
            />
          )}
          {renderUpperLegB && (
            <SharedBoxMm
              posMm={[
                cornerXMm + xDir * (upperDepth + fillerThick / 2),
                upperElevationMm + upperHeightMm / 2,
                cornerZMm + zDir * (upperDepth + upperClearanceMm / 2),
              ]}
              sizeMm={[fillerThick, upperHeightMm, upperClearanceMm]}
              color={trimColor}
              roughness={0.6}
              edgeColor="#52525b"
            />
          )}
        </group>
      )}
    </group>
  );
});
