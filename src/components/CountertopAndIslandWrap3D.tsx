import { useMemo } from 'react';
import { Edges } from '@react-three/drei';
import * as THREE from 'three';
import type { IslandDesignConfig } from '../types/cabinet';
import {
  COUNTERTOP_MATERIAL_OPTIONS,
  type CountertopMaterial,
  type ShopSpecs,
  WOOD_SPECIES_OPTIONS,
} from '../types/specs';
import type { CountertopSegment } from '../engine/countertopEngine';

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
    // Subtle architectural marble / quartz / soapstone organic veining
    ctx.strokeStyle = meta.veinHex;
    for (let i = 0; i < 14; i++) {
      ctx.globalAlpha = material === 'calacatta_marble' ? 0.28 : 0.14;
      ctx.lineWidth = i % 3 === 0 ? 2.2 : 0.9;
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

/**
 * Renders a continuous architectural 3D countertop slab (perimeter OR island)
 * with realistic veining texture, crisp mitered waterfall ends, and optional 4" stone splash curb.
 */
export function CountertopSegment3D({
  segment,
  specs,
  clayMode,
}: {
  segment: CountertopSegment;
  specs: ShopSpecs;
  clayMode: boolean;
}) {
  const matId = specs.countertop?.material ?? 'calacatta_marble';
  const matMeta =
    COUNTERTOP_MATERIAL_OPTIONS.find((m) => m.id === matId) ??
    COUNTERTOP_MATERIAL_OPTIONS[0];
  const tex = useMemo(
    () => (clayMode ? null : getCountertopTexture(matId)),
    [clayMode, matId],
  );

  const lengthMm = Math.max(10, segment.endXMm - segment.startXMm);
  const depthMm = Math.max(10, segment.maxZMm - segment.minZMm);
  const centerX = (segment.startXMm + segment.endXMm) / 2;
  const centerZ = (segment.minZMm + segment.maxZMm) / 2;
  const centerY = segment.bottomYMm + segment.thicknessMm / 2;
  const color = clayMode ? '#f4f4f5' : matMeta.hex;
  const wfThick = segment.thicknessMm;
  const wfHeight = segment.bottomYMm;

  return (
    <group>
      {/* Main Horizontal Countertop Slab */}
      <mesh
        position={[centerX * S, centerY * S, centerZ * S]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[lengthMm * S, segment.thicknessMm * S, depthMm * S]} />
        <meshStandardMaterial
          color={tex ? '#ffffff' : color}
          map={tex}
          roughness={clayMode ? 0.78 : matMeta.roughness}
          metalness={0.04}
        />
        <Edges threshold={15} color="#71717a" />
      </mesh>

      {/* Optional 4" (102mm) Matching Backsplash Stone Curb along Perimeter Walls */}
      {!segment.isIsland && specs.countertop?.includeBackSplashCurb && (
        <mesh
          position={[
            centerX * S,
            (segment.bottomYMm + segment.thicknessMm + 51) * S,
            10 * S,
          ]}
          castShadow
        >
          <boxGeometry args={[lengthMm * S, 102 * S, 20 * S]} />
          <meshStandardMaterial
            color={tex ? '#ffffff' : color}
            map={tex}
            roughness={clayMode ? 0.78 : matMeta.roughness}
          />
          <Edges threshold={15} color="#71717a" />
        </mesh>
      )}

      {/* Optional Mitered Waterfall Stone End Legs (Island) */}
      {segment.waterfallLeft && (
        <mesh
          position={[(segment.startXMm - wfThick / 2) * S, (wfHeight / 2) * S, centerZ * S]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[wfThick * S, (wfHeight + segment.thicknessMm) * S, depthMm * S]} />
          <meshStandardMaterial
            color={tex ? '#ffffff' : color}
            map={tex}
            roughness={clayMode ? 0.78 : matMeta.roughness}
          />
          <Edges threshold={15} color="#71717a" />
        </mesh>
      )}
      {segment.waterfallRight && (
        <mesh
          position={[(segment.endXMm + wfThick / 2) * S, (wfHeight / 2) * S, centerZ * S]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[wfThick * S, (wfHeight + segment.thicknessMm) * S, depthMm * S]} />
          <meshStandardMaterial
            color={tex ? '#ffffff' : color}
            map={tex}
            roughness={clayMode ? 0.78 : matMeta.roughness}
          />
          <Edges threshold={15} color="#71717a" />
        </mesh>
      )}
    </group>
  );
}

/**
 * Renders continuous architectural island decorative wrap paneling across the island seating back
 * (Shaker Wainscot, Beaded / Vertical V-Groove, Modern Wood Slats, or Seamless Flat Veneer)
 * plus optional decorative support posts under the 12" bar-stool seating overhang.
 */
export function IslandDecorativeWrap3D({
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

  return (
    <group>
      {/* Base Plinth Trim (continuous flush baseboard on island seating side) */}
      <mesh position={[centerX * S, (basePlinthH / 2) * S, backZ * S]} castShadow receiveShadow>
        <boxGeometry args={[W * S, basePlinthH * S, (panelT + 4) * S]} />
        <meshStandardMaterial color={frameColor} roughness={0.62} />
        <Edges threshold={15} color="#52525b" />
      </mesh>

      {/* Top Under-Counter Rail */}
      <mesh
        position={[centerX * S, (H - topRailH / 2) * S, backZ * S]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[W * S, topRailH * S, panelT * S]} />
        <meshStandardMaterial color={frameColor} roughness={0.62} />
        <Edges threshold={15} color="#52525b" />
      </mesh>

      {/* Panel Field by Architectural Style */}
      {style === 'shaker_wainscot' && (
        <group>
          {/* Recessed Backing Panel */}
          <mesh
            position={[centerX * S, fieldCenterY * S, (backZ - outwardSign * 4) * S]}
            receiveShadow
          >
            <boxGeometry args={[W * S, fieldH * S, 10 * S]} />
            <meshStandardMaterial color={recessedColor} roughness={0.68} />
          </mesh>
          {/* Vertical Balanced Wainscot Stiles */}
          {Array.from({ length: bayCount + 1 }).map((_, idx) => {
            const sx =
              idx === 0
                ? bounds.minX + stileW / 2
                : idx === bayCount
                  ? bounds.maxX - stileW / 2
                  : bounds.minX + idx * bayWidth;
            return (
              <mesh
                key={`isl-stile-${idx}`}
                position={[sx * S, fieldCenterY * S, backZ * S]}
                castShadow
              >
                <boxGeometry args={[stileW * S, fieldH * S, panelT * S]} />
                <meshStandardMaterial color={frameColor} roughness={0.62} />
                <Edges threshold={15} color="#52525b" />
              </mesh>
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
            <mesh position={[centerX * S, fieldCenterY * S, backZ * S]} castShadow receiveShadow>
              <boxGeometry args={[W * S, fieldH * S, panelT * S]} />
              <meshStandardMaterial color={frameColor} roughness={0.64} />
              <Edges threshold={15} color="#52525b" />
            </mesh>
            {/* Crisp Vertical V-Groove / Bead Shadow Lines */}
            {Array.from({ length: plankCount - 1 }).map((_, idx) => {
              const gx = bounds.minX + (idx + 1) * actualW;
              return (
                <mesh
                  key={`vg-${idx}`}
                  position={[gx * S, fieldCenterY * S, (backZ + outwardSign * (panelT / 2 + 0.8)) * S]}
                >
                  <boxGeometry args={[3.5 * S, fieldH * S, 2 * S]} />
                  <meshBasicMaterial color={grooveLineColor} />
                </mesh>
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
            <mesh position={[centerX * S, fieldCenterY * S, (backZ - outwardSign * 4) * S]}>
              <boxGeometry args={[W * S, fieldH * S, 10 * S]} />
              <meshStandardMaterial color="#18181b" roughness={0.85} />
            </mesh>
            {Array.from({ length: count }).map((_, idx) => {
              const sx = bounds.minX + (idx + 0.5) * actualPitch;
              return (
                <mesh
                  key={`slat-${idx}`}
                  position={[sx * S, fieldCenterY * S, (backZ + outwardSign * 3) * S]}
                  castShadow
                >
                  <boxGeometry args={[(actualPitch * 0.62) * S, fieldH * S, 14 * S]} />
                  <meshStandardMaterial color={frameColor} roughness={0.6} />
                  <Edges threshold={15} color="#52525b" />
                </mesh>
              );
            })}
          </group>
        );
      })()}

      {style === 'flat_veneer' && (
        <mesh position={[centerX * S, fieldCenterY * S, backZ * S]} castShadow receiveShadow>
          <boxGeometry args={[W * S, fieldH * S, panelT * S]} />
          <meshStandardMaterial color={frameColor} roughness={0.6} />
          <Edges threshold={15} color="#52525b" />
        </mesh>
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
            <mesh position={[(bounds.minX + colW / 2) * S, (H / 2) * S, colZ * S]} castShadow>
              <boxGeometry args={[colW * S, H * S, colW * S]} />
              <meshStandardMaterial color={frameColor} roughness={0.62} />
              <Edges threshold={15} color="#52525b" />
            </mesh>
            <mesh position={[(bounds.maxX - colW / 2) * S, (H / 2) * S, colZ * S]} castShadow>
              <boxGeometry args={[colW * S, H * S, colW * S]} />
              <meshStandardMaterial color={frameColor} roughness={0.62} />
              <Edges threshold={15} color="#52525b" />
            </mesh>
          </group>
        );
      })()}
    </group>
  );
}
