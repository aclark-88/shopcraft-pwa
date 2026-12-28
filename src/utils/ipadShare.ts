/**
 * Native iPadOS / Safari PWA Share, Photos & Email utilities.
 *
 * Key iPadOS WebKit rules honored here:
 * 1. `navigator.share({ files })` requires synchronous user activation (~1s window) —
 *    so base64 data URLs are decoded synchronously with `atob` + `Uint8Array` (<5ms)
 *    instead of `await fetch(dataUrl)` which causes lag or `NotAllowedError` on iPad.
 * 2. On iPadOS, `navigator.share({ files: [pngFile] })` pops the native Share Sheet
 *    immediately with "Save Image" (direct to iPad Photos), Mail, Gmail, Messages & AirDrop.
 * 3. On desktop browsers where `canShare({ files })` is false, it falls back cleanly to
 *    fast `Blob` URL downloads (never giant slow `data:` hrefs) or `mailto:` email links.
 */

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled' | 'emailed';

export function isAppleTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/**
 * Synchronously converts a `data:image/png;base64,...` (or any base64 data URL) into a `File`.
 * Runs in <5ms with zero async network/fetch overhead so iPadOS Safari never drops user activation.
 */
export function dataUrlToFileSync(
  dataUrl: string,
  filename: string,
  fallbackMime = 'image/png',
): File {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Invalid image data URL.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;

  const isBase64 = header.includes(';base64');
  let bytes: Uint8Array<ArrayBuffer>;
  if (isBase64) {
    const binary = atob(body);
    bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
  } else {
    const decoded = decodeURIComponent(body);
    bytes = new Uint8Array(new ArrayBuffer(decoded.length));
    for (let i = 0; i < decoded.length; i++) {
      bytes[i] = decoded.charCodeAt(i);
    }
  }

  return new File([bytes], filename, { type: mime, lastModified: Date.now() });
}

/**
 * Triggers a clean Blob download fallback (instant and memory-safe; never uses raw `data:` href).
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Delay revoke slightly so iOS Safari / Firefox finishes reading the blob
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Checks whether the current browser supports attaching `File` objects to the native Share Sheet.
 */
export function canNativeShareFiles(files: File[]): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (typeof navigator.canShare === 'function') {
    try {
      return navigator.canShare({ files });
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Opens the native iPadOS Share Sheet with the file (giving instant 1-tap "Save Image" to Photos,
 * Mail/Gmail attachment, Messages, AirDrop, Files), or falls back to a fast Blob download on desktop.
 */
export async function shareOrDownloadFile(
  file: File,
  options?: { title?: string; text?: string; preferDownloadOnDesktop?: boolean },
): Promise<ShareOutcome> {
  const shouldUseShareSheet =
    canNativeShareFiles([file]) &&
    (isAppleTouchDevice() || !options?.preferDownloadOnDesktop);

  if (shouldUseShareSheet) {
    try {
      const shareData: ShareData = {
        files: [file],
        title: options?.title ?? file.name,
      };
      // Note: On iPadOS, omitting `text` when sharing a pure image keeps "Save Image" (to Photos)
      // front-and-center at the top of the Share Sheet, whereas adding text works best for Mail/Messages!
      if (options?.text) {
        shareData.text = options.text;
      }
      await navigator.share(shareData);
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to direct Blob download if share failed
    }
  }

  downloadBlob(file, file.name);
  return 'downloaded';
}

/**
 * Saves or shares an image from a data URL directly to iPad Photos / Mail / AirDrop
 * with zero async lag before `navigator.share()`.
 */
export async function shareImageDataUrl(
  dataUrl: string,
  filename: string,
  options?: { title?: string; text?: string; mode?: 'photos' | 'email' },
): Promise<ShareOutcome> {
  const file = dataUrlToFileSync(dataUrl, filename, 'image/png');
  // For 'photos' mode on iPad, keep ShareData to `{ files: [file] }` so iOS puts "Save Image" first!
  if (options?.mode === 'photos' && canNativeShareFiles([file])) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }
  return shareOrDownloadFile(file, {
    title: options?.title ?? filename,
    text: options?.text,
    preferDownloadOnDesktop: true,
  });
}

/**
 * Opens Apple Mail / Gmail / default mail client with a pre-filled subject and body.
 * On iPadOS, if an attachment `file` is supplied and native file sharing is supported,
 * opens the iPadOS Share Sheet with both the file AND the email subject/body ready to pick Mail/Gmail!
 */
export async function emailWithOptionalFile(options: {
  subject: string;
  body: string;
  file?: File;
}): Promise<ShareOutcome> {
  if (options.file && canNativeShareFiles([options.file]) && isAppleTouchDevice()) {
    try {
      await navigator.share({
        files: [options.file],
        title: options.subject,
        text: options.body,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall back to mailto below
    }
  }

  // On desktop or text-only email: download attachment if present so user can drag it in, and open mailto
  if (options.file) {
    downloadBlob(options.file, options.file.name);
  }
  openMailto(options.subject, options.body);
  return 'emailed';
}

/**
 * Opens the device's default email app (`mailto:`) safely encoded for iPadOS Mail / Gmail / desktop.
 */
export function openMailto(subject: string, body: string, to = ''): void {
  // Keep mailto URI safely within iOS URL length limits (~6,000 chars)
  const safeBody =
    body.length > 5200
      ? `${body.slice(0, 5100)}\n\n... (truncated — export CSV for complete line-by-line list)`
      : body;
  const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(safeBody)}`;
  window.location.href = href;
}

/**
 * Renders one or more SVG elements (e.g. 2D Front Elevation + Side Cross-Section)
 * onto a crisp high-resolution architectural PNG `File` ready for iPad Photos or Email!
 */
export async function renderSvgsToPngFile(
  svgs: SVGSVGElement[],
  filename: string,
  headerTitle?: string,
  headerSubtitle?: string,
): Promise<File> {
  const validSvgs = svgs.filter(Boolean);
  if (validSvgs.length === 0) {
    throw new Error('No architectural drawings available to export.');
  }

  const serializer = new XMLSerializer();
  const images = await Promise.all(
    validSvgs.map(
      (svg) =>
        new Promise<{ img: HTMLImageElement; w: number; h: number }>((resolve, reject) => {
          const clone = svg.cloneNode(true) as SVGSVGElement;
          const vb = svg.viewBox?.baseVal;
          const w = vb && vb.width > 0 ? vb.width : svg.clientWidth || 800;
          const h = vb && vb.height > 0 ? vb.height : svg.clientHeight || 800;
          clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
          clone.setAttribute('width', String(w));
          clone.setAttribute('height', String(h));

          const svgText = serializer.serializeToString(clone);
          const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => {
            URL.revokeObjectURL(url);
            resolve({ img, w, h });
          };
          img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Failed to rasterize SVG drawing.'));
          };
          img.src = url;
        }),
    ),
  );

  const canvasW = 2000;
  const margin = 64;
  const headerH = headerTitle ? 110 : 24;
  const gap = 48;
  const colCount = images.length;
  const slotW = (canvasW - margin * 2 - gap * (colCount - 1)) / colCount;
  const maxDrawH = 1150;

  let actualMaxH = 0;
  const scaled = images.map(({ img, w, h }) => {
    const scale = Math.min(slotW / w, maxDrawH / h);
    const dw = Math.round(w * scale);
    const dh = Math.round(h * scale);
    actualMaxH = Math.max(actualMaxH, dh);
    return { img, dw, dh };
  });

  const canvasH = headerH + actualMaxH + margin * 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);

  if (headerTitle) {
    ctx.fillStyle = '#18181b';
    ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(headerTitle, margin, margin + 32);
    if (headerSubtitle) {
      ctx.fillStyle = '#52525b';
      ctx.font = '22px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(headerSubtitle, margin, margin + 68);
    }
    ctx.strokeStyle = '#e4e4e7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(margin, margin + 90);
    ctx.lineTo(canvasW - margin, margin + 90);
    ctx.stroke();
  }

  scaled.forEach((item, idx) => {
    const x = margin + idx * (slotW + gap) + (slotW - item.dw) / 2;
    const y = margin + headerH + (actualMaxH - item.dh) / 2;
    ctx.drawImage(item.img, x, y, item.dw, item.dh);
  });

  const pngDataUrl = canvas.toDataURL('image/png');
  return dataUrlToFileSync(pngDataUrl, filename, 'image/png');
}
