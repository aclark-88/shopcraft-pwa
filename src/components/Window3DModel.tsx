import type { ThreeEvent } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import type { RoomWindow } from '../types/cabinet';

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
 */
export function Window3DModel({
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
      <mesh position={[0, 0, -0.004]}>
        <boxGeometry args={[W * S, H * S, 0.012]} />
        <meshStandardMaterial
          color={glassColor}
          emissive={clayMode ? '#000000' : '#e0f2fe'}
          emissiveIntensity={clayMode ? 0 : 0.45}
          roughness={0.12}
          metalness={0.15}
        />
        <Edges threshold={15} color="#0284c7" />
      </mesh>

      {/* Inner Window Jamb / Sash Frame */}
      {/* Top Sash Bar */}
      <mesh position={[0, (H / 2 - 18) * S, 0.008]} castShadow>
        <boxGeometry args={[W * S, 36 * S, 24 * S]} />
        <meshStandardMaterial color={sashColor} roughness={0.55} />
        <Edges threshold={15} color={edgeColor} />
      </mesh>
      {/* Bottom Sash Bar */}
      <mesh position={[0, (-H / 2 + 18) * S, 0.008]} castShadow>
        <boxGeometry args={[W * S, 36 * S, 24 * S]} />
        <meshStandardMaterial color={sashColor} roughness={0.55} />
        <Edges threshold={15} color={edgeColor} />
      </mesh>
      {/* Left Sash Bar */}
      <mesh position={[(-W / 2 + 18) * S, 0, 0.008]} castShadow>
        <boxGeometry args={[36 * S, (H - 72) * S, 24 * S]} />
        <meshStandardMaterial color={sashColor} roughness={0.55} />
        <Edges threshold={15} color={edgeColor} />
      </mesh>
      {/* Right Sash Bar */}
      <mesh position={[(W / 2 - 18) * S, 0, 0.008]} castShadow>
        <boxGeometry args={[36 * S, (H - 72) * S, 24 * S]} />
        <meshStandardMaterial color={sashColor} roughness={0.55} />
        <Edges threshold={15} color={edgeColor} />
      </mesh>

      {/* Style Mullions */}
      {win.style === 'double_hung' && (
        <mesh position={[0, 0, 0.012]}>
          <boxGeometry args={[(W - 36) * S, 28 * S, 18 * S]} />
          <meshStandardMaterial color={sashColor} roughness={0.55} />
          <Edges threshold={15} color={edgeColor} />
        </mesh>
      )}
      {win.style === 'casement_pair' && (
        <mesh position={[0, 0, 0.012]}>
          <boxGeometry args={[32 * S, (H - 36) * S, 18 * S]} />
          <meshStandardMaterial color={sashColor} roughness={0.55} />
          <Edges threshold={15} color={edgeColor} />
        </mesh>
      )}

      {/* Perimeter Architectural Casing Trim (Left, Right, Top Header) */}
      {/* Left Casing */}
      <mesh position={[(-W / 2 - trim / 2) * S, 0, 0.01]} castShadow>
        <boxGeometry args={[trim * S, H * S, 20 * S]} />
        <meshStandardMaterial color={casingColor} roughness={0.58} />
        <Edges threshold={15} color={edgeColor} />
      </mesh>
      {/* Right Casing */}
      <mesh position={[(W / 2 + trim / 2) * S, 0, 0.01]} castShadow>
        <boxGeometry args={[trim * S, H * S, 20 * S]} />
        <meshStandardMaterial color={casingColor} roughness={0.58} />
        <Edges threshold={15} color={edgeColor} />
      </mesh>
      {/* Top Header Casing */}
      <mesh position={[0, (H / 2 + trim / 2) * S, 0.012]} castShadow>
        <boxGeometry args={[(W + trim * 2 + 16) * S, trim * S, 24 * S]} />
        <meshStandardMaterial color={casingColor} roughness={0.58} />
        <Edges threshold={15} color={edgeColor} />
      </mesh>

      {/* Projecting Window Sill & Lower Apron */}
      <mesh position={[0, (-H / 2 - 14) * S, 0.022]} castShadow>
        <boxGeometry args={[(W + trim * 2 + 32) * S, 28 * S, 48 * S]} />
        <meshStandardMaterial color={casingColor} roughness={0.52} />
        <Edges threshold={15} color={edgeColor} />
      </mesh>
      <mesh position={[0, (-H / 2 - 42) * S, 0.009]} castShadow>
        <boxGeometry args={[(W + trim * 1.6) * S, 30 * S, 18 * S]} />
        <meshStandardMaterial color={casingColor} roughness={0.58} />
        <Edges threshold={15} color={edgeColor} />
      </mesh>
    </group>
  );
}
