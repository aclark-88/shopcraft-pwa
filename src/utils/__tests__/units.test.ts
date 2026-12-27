import { describe, expect, it } from 'vitest';
import {
  formatDimension,
  formatImperialFraction,
  parseDimensionInput,
} from '../units';

describe('units utility', () => {
  it('formats imperial fractions to nearest 1/16"', () => {
    expect(formatImperialFraction(25.4)).toBe('1"');
    expect(formatImperialFraction(12.7)).toBe('1/2"');
    expect(formatImperialFraction(19.05)).toBe('3/4"');
    expect(formatImperialFraction(63.5)).toBe('2-1/2"');
    expect(formatImperialFraction(9.525)).toBe('3/8"');
    expect(formatImperialFraction(1.5875)).toBe('1/16"');
    expect(formatImperialFraction(0)).toBe('0"');
  });

  it('formats metric and imperial display strings cleanly', () => {
    expect(formatDimension(18.5, 'mm')).toBe('18.5 mm');
    expect(formatDimension(762, 'mm')).toBe('762 mm');
    expect(formatDimension(762, 'in')).toBe('30"');
  });

  it('parses metric and fractional imperial user inputs into mm', () => {
    expect(parseDimensionInput('18.5', 'mm')).toBe(18.5);
    expect(parseDimensionInput('18.25 mm', 'mm')).toBe(18.25);
    expect(parseDimensionInput('3/4"', 'in')).toBe(19.05);
    expect(parseDimensionInput('2-1/2', 'in')).toBe(63.5);
    expect(parseDimensionInput('2 1/2"', 'in')).toBe(63.5);
    expect(parseDimensionInput('not-a-number', 'mm')).toBeNull();
  });
});
