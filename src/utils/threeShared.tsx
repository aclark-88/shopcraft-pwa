import { memo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Shared immutable unit geometries — dramatically reduces GPU buffer allocations & GC stalls
 * on iPadOS Safari / WebKit (1 box buffer + 1 edge buffer instead of 400+ separate geometries).
 * Passing these via `geometry={...}` tells R3F they are external resources and must NOT be disposed on unmount.
 */
export const UNIT_BOX_GEO = new THREE.BoxGeometry(1, 1, 1);
export const UNIT_BOX_EDGES_GEO = new THREE.EdgesGeometry(UNIT_BOX_GEO);
export const UNIT_CYLINDER_GEO = new THREE.CylinderGeometry(1, 1, 1, 16);

/** No-op raycast so CAD edge lineSegments never burn CPU time during pointer hit-testing. */
export const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

const standardMatCache = new Map<string, THREE.MeshStandardMaterial>();
const basicMatCache = new Map<string, THREE.MeshBasicMaterial>();
const edgeLineMatCache = new Map<string, THREE.LineBasicMaterial>();

export function getCachedStandardMaterial(opts: {
  color: string;
  map?: THREE.Texture | null;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  transparent?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
}): THREE.MeshStandardMaterial {
  const color = opts.map ? '#ffffff' : opts.color;
  const roughness = opts.roughness ?? 0.72;
  const metalness = opts.metalness ?? 0.02;
  const opacity = opts.opacity ?? 1;
  const transparent = Boolean(opts.transparent || opacity < 1);
  const emissive = opts.emissive ?? '#000000';
  const emissiveIntensity = opts.emissiveIntensity ?? 0;
  const mapId = opts.map ? opts.map.uuid : 'none';

  const key = `${color}|${mapId}|${roughness.toFixed(2)}|${metalness.toFixed(2)}|${opacity.toFixed(2)}|${transparent ? 1 : 0}|${emissive}|${emissiveIntensity.toFixed(2)}`;
  const cached = standardMatCache.get(key);
  if (cached) return cached;

  const mat = new THREE.MeshStandardMaterial({
    color,
    map: opts.map ?? null,
    roughness,
    metalness,
    opacity,
    transparent,
    emissive,
    emissiveIntensity,
  });
  standardMatCache.set(key, mat);
  return mat;
}

export function getCachedBasicMaterial(opts: {
  color: string;
  opacity?: number;
  transparent?: boolean;
  depthWrite?: boolean;
  side?: THREE.Side;
}): THREE.MeshBasicMaterial {
  const opacity = opts.opacity ?? 1;
  const transparent = Boolean(opts.transparent || opacity < 1);
  const depthWrite = opts.depthWrite ?? true;
  const side = opts.side ?? THREE.FrontSide;
  const key = `${opts.color}|${opacity.toFixed(2)}|${transparent ? 1 : 0}|${depthWrite ? 1 : 0}|${side}`;
  const cached = basicMatCache.get(key);
  if (cached) return cached;

  const mat = new THREE.MeshBasicMaterial({
    color: opts.color,
    opacity,
    transparent,
    depthWrite,
    side,
  });
  basicMatCache.set(key, mat);
  return mat;
}

export function getCachedEdgeMaterial(color: string): THREE.LineBasicMaterial {
  const cached = edgeLineMatCache.get(color);
  if (cached) return cached;
  const mat = new THREE.LineBasicMaterial({ color });
  edgeLineMatCache.set(color, mat);
  return mat;
}

const S = 0.001; // mm -> meters

export interface SharedBoxMmProps {
  posMm: [number, number, number];
  sizeMm: [number, number, number];
  color: string;
  map?: THREE.Texture | null;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  transparent?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
  edgeColor?: string | null;
  castShadow?: boolean;
  receiveShadow?: boolean;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}

/**
 * Ultra-fast architectural CAD box using a single shared unit BoxGeometry + shared EdgesGeometry
 * + cached MeshStandardMaterial & LineBasicMaterial. Eliminates hundreds of WebGL buffer/shader
 * allocations and drei <Edges> fat-line overhead that cause iPad Safari freezes.
 */
export const SharedBoxMm = memo(function SharedBoxMm({
  posMm,
  sizeMm,
  color,
  map = null,
  roughness = 0.72,
  metalness = 0.02,
  opacity = 1,
  transparent = false,
  emissive,
  emissiveIntensity,
  edgeColor = '#3f3f46',
  castShadow = true,
  receiveShadow = true,
  onClick,
}: SharedBoxMmProps) {
  if (sizeMm[0] <= 0 || sizeMm[1] <= 0 || sizeMm[2] <= 0) return null;

  const material = getCachedStandardMaterial({
    color,
    map,
    roughness,
    metalness,
    opacity,
    transparent,
    emissive,
    emissiveIntensity,
  });
  const lineMat = !transparent && edgeColor ? getCachedEdgeMaterial(edgeColor) : null;

  return (
    <mesh
      geometry={UNIT_BOX_GEO}
      material={material}
      position={[posMm[0] * S, posMm[1] * S, posMm[2] * S]}
      scale={[sizeMm[0] * S, sizeMm[1] * S, sizeMm[2] * S]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      onClick={onClick}
    >
      {lineMat && (
        <lineSegments
          geometry={UNIT_BOX_EDGES_GEO}
          material={lineMat}
          raycast={NOOP_RAYCAST}
        />
      )}
    </mesh>
  );
});
