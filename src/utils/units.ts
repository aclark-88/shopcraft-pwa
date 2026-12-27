import type { UnitSystem } from '../types/specs';

export const MM_PER_INCH = 25.4;

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const temp = y;
    y = x % y;
    x = temp;
  }
  return x || 1;
}

export function roundMm(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function mmToInches(mm: number): number {
  return mm / MM_PER_INCH;
}

export function inchesToMm(inches: number): number {
  return inches * MM_PER_INCH;
}

/**
 * Formats millimeters as fractional inches rounded to the nearest 1/16".
 * Examples:
 *  - 25.4   -> 1"
 *  - 12.7   -> 1/2"
 *  - 63.5   -> 2-1/2"
 *  - 19.05  -> 3/4"
 *  - 0      -> 0"
 */
export function formatImperialFraction(mm: number): string {
  if (!Number.isFinite(mm)) return '0"';
  const sign = mm < 0 ? '-' : '';
  const totalSixteenths = Math.round((Math.abs(mm) / MM_PER_INCH) * 16);

  if (totalSixteenths === 0) return '0"';

  const whole = Math.floor(totalSixteenths / 16);
  const remainder = totalSixteenths % 16;

  if (remainder === 0) {
    return `${sign}${whole}"`;
  }

  const divisor = gcd(remainder, 16);
  const num = remainder / divisor;
  const den = 16 / divisor;

  if (whole === 0) {
    return `${sign}${num}/${den}"`;
  }

  return `${sign}${whole}-${num}/${den}"`;
}

/**
 * Formats a metric (mm) value into either metric ("18.5 mm") or imperial ("3/4\"").
 */
export function formatDimension(mm: number, unit: UnitSystem, decimalsMm = 1): string {
  if (!Number.isFinite(mm)) return unit === 'mm' ? '0 mm' : '0"';
  if (unit === 'in') {
    return formatImperialFraction(mm);
  }
  const rounded = roundMm(mm, decimalsMm);
  return `${Number(rounded.toFixed(decimalsMm))} mm`;
}

/**
 * Formats compact dimension without the "mm" suffix when showing W × H × T tables.
 */
export function formatDimensionCompact(mm: number, unit: UnitSystem, decimalsMm = 1): string {
  if (unit === 'in') {
    return formatImperialFraction(mm);
  }
  const rounded = roundMm(mm, decimalsMm);
  return `${Number(rounded.toFixed(decimalsMm))}`;
}

/**
 * Parses a user-entered string in either mm ("18.5") or imperial ("2-1/2", "3/4", "2 1/2", "18.5\"")
 * and returns canonical millimeters.
 */
export function parseDimensionInput(raw: string, unit: UnitSystem): number | null {
  const cleaned = raw.trim().replace(/["”″]/g, '').replace(/mm$/i, '').trim();
  if (!cleaned) return null;

  // Mixed fraction e.g. "2-1/2" or "2 1/2"
  const mixedMatch = cleaned.match(/^(-?\d+)\s*[-\s]\s*(\d+)\s*\/\s*(\d+)$/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const num = Number(mixedMatch[2]);
    const den = Number(mixedMatch[3]);
    if (den === 0) return null;
    const sign = whole < 0 ? -1 : 1;
    const inches = sign * (Math.abs(whole) + num / den);
    return roundMm(inchesToMm(inches), 2);
  }

  // Simple fraction e.g. "3/4"
  const fracMatch = cleaned.match(/^(-?\d+)\s*\/\s*(\d+)$/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    if (den === 0) return null;
    return roundMm(inchesToMm(num / den), 2);
  }

  // Plain decimal number
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;

  return unit === 'in' ? roundMm(inchesToMm(num), 2) : roundMm(num, 2);
}
