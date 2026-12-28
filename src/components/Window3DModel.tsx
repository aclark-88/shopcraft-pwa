import { memo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import type { RoomWindow } from '../types/cabinet';
import { SharedBoxMm } from '../utils/threeShared';

const S = 0.001;

interface Window3DModelProps {
  win: RoomWindow;
  selected?: boolean;
  clayMode?: boolean;
  onSelect?: (windowId: string) => void;
}

/**
 * Renders a crisp architectural 3D window mounted flush on its parent wall group:
 * - Daylight sky/glass pane
 * - Outer perimeter casing trim (exact casingWidthMm used by collision engine)
 * - Projecting sill & apron
 * - Style mullions (Picture, Double-Hung, or Casement Pair)
 * Uses shared unit box geometry & cached materials to keep iPad WebGL frame times rock-solid.
 */
export const Window3DModel = memo(function Window3DModel({
  win,
  selected = false,
  clayMode = false,
  onSelect,
}: Window3DModelProps) {
  const W = win.widthMm;
  const H = win.heightMm;
  const trim = Math.max(25, win.casingWidthMm ?? 89);
  const sillY = win.sillElevationMm;
  const centerX = win.xMm + W / 2;
  const centerY = sillY + H / 2;

  const casingColor = selected ? '#18181b' : clayMode ? '#f4f4f5' : '#f8f7f4';
  const sashColor = clayMode ? '#e4e4e7' : '#ffffff';
  const glassColor = clayMode ? '#dbeafe' : '#bae6fd';
  const edgeColor = selected ? '#10b981' : '#52525b';

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect?.(win.id);
  };

  return (
    <group position={[centerX * S, centerY * S, 0]} onClick={handleClick}>
      {/* Recessed Window Opening Backer / Daylight Sky Glass */}
      <SharedBoxMm
        posMm={[0, 0, -4]}
        sizeMm={[W, H, 12]}
        color={glassColor}
        emissive={clayMode ? '#000000' : '#e0f2fe'}
        emissiveIntensity={clayMode ? 0 : 0.45}
        roughness={0.12}
        metalness={0.15}
        edgeColor="#0284c7"
        castShadow={false}
      />

      {/* Inner Window Jamb / Sash Frame */}
      <SharedBoxMm
        posMm={[0, H / 2 - 18, 8]}
        sizeMm={[W, 36, 24]}
        color={sashColor}
        roughness={0.55}
        edgeColor={edgeColor}
      />
      <SharedBoxMm
        posMm={[0, -H / 2 + 18, 8]}
        sizeMm={[W, 36, 24]}
        color={sashColor}
        roughness={0.55}
        edgeColor={edgeColor}
      />
      <SharedBoxMm
        posMm={[-W / 2 + 18, 0, 8]}
        sizeMm={[36, H - 72, 24]}
        color={sashColor}
        roughness={0.55}
        edgeColor={edgeColor}
      />
      <SharedBoxMm
        posMm={[W / 2 - 18, 0, 8]}
        sizeMm={[36, H - 72, 24]}
        color={sashColor}
        roughness={0.55}
        edgeColor={edgeColor}
      />

      {/* Style Mullions */}
      {win.style === 'double_hung' && (
        <SharedBoxMm
          posMm={[0, 0, 12]}
          sizeMm={[W - 36, 28, 18]}
          color={sashColor}
          roughness={0.55}
          edgeColor={edgeColor}
          castShadow={false}
        />
      )}
      {win.style === 'casement_pair' && (
        <SharedBoxMm
          posMm={[0, 0, 12]}
          sizeMm={[32, H - 36, 18]}
          color={sashColor}
          roughness={0.55}
          edgeColor={edgeColor}
          castShadow={false}
        />
      )}

      {/* Perimeter Architectural Casing Trim (Left, Right, Top Header) */}
      <SharedBoxMm
        posMm={[-W / 2 - trim / 2, 0, 10]}
        sizeMm={[trim, H, 20]}
        color={casingColor}
        roughness={0.58}
        edgeColor={edgeColor}
      />
      <SharedBoxMm
        posMm={[W / 2 + trim / 2, 0, 10]}
        sizeMm={[trim, H, 20]}
        color={casingColor}
        roughness={0.58}
        edgeColor={edgeColor}
      />
      <SharedBoxMm
        posMm={[0, H / 2 + trim / 2, 12]}
        sizeMm={[W + trim * 2 + 16, trim, 24]}
        color={casingColor}
        roughness={0.58}
        edgeColor={edgeColor}
      />

      {/* Projecting Window Sill & Lower Apron */}
      <SharedBoxMm
        posMm={[0, -H / 2 - 14, 22]}
        sizeMm={[W + trim * 2 + 32, 28, 48]}
        color={casingColor}
        roughness={0.52}
        edgeColor={edgeColor}
      />
      <SharedBoxMm
        posMm={[0, -H / 2 - 42, 9]}
        sizeMm={[W + trim * 1.6, 30, 18]}
        color={casingColor}
        roughness={0.58}
        edgeColor={edgeColor}
      />
    </group>
  );
});
