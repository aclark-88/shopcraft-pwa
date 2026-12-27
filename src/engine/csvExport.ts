import type { CabinetBuildResult } from '../types/cabinet';
import type { ShopSpecs } from '../types/specs';
import { formatDimension } from '../utils/units';

function escapeCsv(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportCutListToCsv(
  results: CabinetBuildResult[],
  specs: ShopSpecs,
): string {
  const headers = [
    'Cabinet',
    'Cabinet Name',
    'Part Name',
    'Category',
    'Material Group',
    'Material',
    'Qty',
    'Length (mm)',
    'Width (mm)',
    'Thickness (mm)',
    `Length (${specs.unit})`,
    `Width (${specs.unit})`,
    'Grain Locked',
    'Edge Banding (mm/pc)',
    'Milling Notes',
    'Finish Tags',
  ];

  const rows: string[] = [headers.map(escapeCsv).join(',')];

  for (const res of results) {
    for (const part of res.parts) {
      rows.push(
        [
          res.cabinet.label,
          res.cabinet.name,
          part.name,
          part.category,
          part.materialGroup,
          part.materialLabel,
          part.quantity,
          part.length,
          part.width,
          part.thickness,
          formatDimension(part.length, specs.unit),
          formatDimension(part.width, specs.unit),
          part.grainLocked ? 'Yes' : 'No',
          part.edgeBandingLinearMm,
          part.millingNotes.join(' | '),
          part.finishTags.join(' | '),
        ]
          .map(escapeCsv)
          .join(','),
      );
    }
  }

  return rows.join('\n');
}
