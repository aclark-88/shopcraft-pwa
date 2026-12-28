import { describe, expect, it } from 'vitest';
import { dataUrlToFileSync } from '../ipadShare';

describe('iPadOS Share & Photos Utilities', () => {
  it('synchronously decodes a base64 PNG data URL into a valid File with zero async lag', () => {
    // Minimal 1x1 transparent PNG data URL
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const file = dataUrlToFileSync(tinyPng, 'kitchen-render.png');
    expect(file.name).toBe('kitchen-render.png');
    expect(file.type).toBe('image/png');
    expect(file.size).toBeGreaterThan(50);
  });

  it('throws cleanly on malformed data URLs', () => {
    expect(() => dataUrlToFileSync('not-a-data-url', 'bad.png')).toThrow();
  });
});
