import {
  db,
  ensureInitialData,
  exportDatabaseToJson,
  importDatabaseFromJson,
} from './database';

export const BACKUP_FILENAME = 'shopcraft-backup.json';
const BACKUP_DESCRIPTION = 'ShopCraft Offline Cabinet Designer Backup (Private)';

// In-memory ETag & last-pushed content hash to eliminate redundant API calls & avoid GitHub secondary rate limits
const gistEtagCache = new Map<string, string>();
let lastPushedContentHash: string | null = null;

function fastHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${text.length}:${h >>> 0}`;
}

export class GitHubRateLimitError extends Error {
  retryAfterMs: number;
  resetAt: number;
  isSecondary: boolean;

  constructor(message: string, retryAfterMs: number, isSecondary: boolean) {
    super(message);
    this.name = 'GitHubRateLimitError';
    this.retryAfterMs = retryAfterMs;
    this.resetAt = Date.now() + retryAfterMs;
    this.isSecondary = isSecondary;
  }
}

function throwIfRateLimited(res: Response, errText: string): void {
  if (res.status !== 403 && res.status !== 429) return;
  const lower = errText.toLowerCase();
  const remaining = res.headers.get('x-ratelimit-remaining');
  const retryAfterHdr = res.headers.get('retry-after');
  const resetHdr = res.headers.get('x-ratelimit-reset');
  const isRateLimit =
    res.status === 429 ||
    remaining === '0' ||
    lower.includes('rate limit') ||
    lower.includes('abuse detection') ||
    lower.includes('too many requests');

  if (!isRateLimit) return;

  const isSecondary =
    lower.includes('secondary rate limit') ||
    lower.includes('too quickly') ||
    Boolean(retryAfterHdr);

  let retryAfterMs = 120_000; // safe 2-minute default backoff for secondary limits
  if (retryAfterHdr && Number.isFinite(Number(retryAfterHdr))) {
    retryAfterMs = Math.max(30_000, Number(retryAfterHdr) * 1000);
  } else if (resetHdr && Number.isFinite(Number(resetHdr))) {
    const delta = Number(resetHdr) * 1000 - Date.now();
    if (delta > 0) retryAfterMs = Math.min(3_600_000, Math.max(30_000, delta + 2000));
  }

  const resetTime = new Date(Date.now() + retryAfterMs).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  throw new GitHubRateLimitError(
    isSecondary
      ? `GitHub rapid-save cooldown — auto-sync paused until ${resetTime} (local edits are safely saved on device).`
      : `GitHub hourly API limit reached — auto-sync resumes at ${resetTime} (local edits are safely saved on device).`,
    retryAfterMs,
    isSecondary,
  );
}

interface GistApiResponse {
  id: string;
  html_url: string;
  updated_at?: string;
  public?: boolean;
  files?: Record<string, { filename?: string; content?: string; raw_url?: string }>;
}

export interface AutoSyncResult {
  action: 'pushed' | 'pulled' | 'up_to_date';
  gistId: string;
  remoteUpdatedAt?: string;
  syncedAt: number;
  message: string;
}

/**
 * Automatically locates an existing private ShopCraft backup Gist on the user's
 * GitHub account so they never have to copy-paste a Gist ID between PC and iPad.
 */
export async function findExistingBackupGist(
  token: string,
): Promise<{ gistId: string; updatedAt?: string } | null> {
  const res = await fetch('https://api.github.com/gists?per_page=30', {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token.trim()}`,
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throwIfRateLimited(res, errText);
    throw new Error(`GitHub auth check failed (${res.status}): ${errText.slice(0, 140)}`);
  }

  const list = (await res.json()) as GistApiResponse[];
  const found = list.find(
    (g) => !g.public && g.files && Object.prototype.hasOwnProperty.call(g.files, BACKUP_FILENAME),
  );
  if (!found) return null;
  return { gistId: found.id, updatedAt: found.updated_at };
}

/**
 * Pushes the full local IndexedDB snapshot (excluding local API keys/tokens)
 * to a private GitHub Gist so iPad & desktop stay synced with zero backend server.
 */
export async function pushBackupToPrivateGist(
  token: string,
  existingGistId?: string,
  opts?: { forceEvenIfUnchanged?: boolean },
): Promise<{ gistId: string; url: string; syncedAt: number; remoteUpdatedAt?: string; skipped?: boolean }> {
  const cleanToken = token.trim();
  let targetGistId = existingGistId?.trim() || '';

  // Auto-discover existing backup gist if ID isn't saved on this device yet
  if (!targetGistId) {
    const discovered = await findExistingBackupGist(cleanToken);
    if (discovered) {
      targetGistId = discovered.gistId;
    }
  }

  const content = await exportDatabaseToJson();
  const contentHash = fastHash(content);
  if (
    !opts?.forceEvenIfUnchanged &&
    targetGistId &&
    lastPushedContentHash &&
    contentHash === lastPushedContentHash
  ) {
    return {
      gistId: targetGistId,
      url: `https://gist.github.com/${targetGistId}`,
      syncedAt: Date.now(),
      skipped: true,
    };
  }

  const isUpdate = Boolean(targetGistId);
  const endpoint = isUpdate
    ? `https://api.github.com/gists/${targetGistId}`
    : 'https://api.github.com/gists';

  const res = await fetch(endpoint, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cleanToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      description: BACKUP_DESCRIPTION,
      public: false,
      files: {
        [BACKUP_FILENAME]: { content },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throwIfRateLimited(res, errText);
    throw new Error(`GitHub Gist push failed (${res.status}): ${errText.slice(0, 140)}`);
  }

  const etag = res.headers.get('etag');
  const data = (await res.json()) as GistApiResponse;
  if (etag) gistEtagCache.set(data.id, etag);
  lastPushedContentHash = contentHash;

  const syncedAt = Date.now();
  const current = await ensureInitialData();
  await db.settings.put({
    ...current,
    githubGistToken: cleanToken,
    githubGistId: data.id,
    lastGistSyncAt: syncedAt,
    lastRemoteGistUpdatedAt: data.updated_at ?? new Date(syncedAt).toISOString(),
    updatedAt: syncedAt,
  });

  return {
    gistId: data.id,
    url: data.html_url,
    syncedAt,
    remoteUpdatedAt: data.updated_at,
  };
}

/**
 * Pulls the latest backup JSON from a private GitHub Gist and restores IndexedDB.
 */
export async function pullBackupFromPrivateGist(
  token: string,
  gistId?: string,
  prefetchedGist?: GistApiResponse,
): Promise<{
  gistId: string;
  projects: number;
  rooms: number;
  cabinets: number;
  remoteUpdatedAt?: string;
}> {
  const cleanToken = token.trim();
  let cleanId = gistId?.trim() || '';

  if (!cleanId) {
    const discovered = await findExistingBackupGist(cleanToken);
    if (!discovered) {
      throw new Error('No existing ShopCraft backup Gist found on this GitHub account yet. Push from one device first.');
    }
    cleanId = discovered.gistId;
  }

  let data = prefetchedGist;
  if (!data) {
    const res = await fetch(`https://api.github.com/gists/${cleanId}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cleanToken}`,
      },
    });

    if (!res.ok) {
      const errText = await res.text();
      throwIfRateLimited(res, errText);
      throw new Error(`GitHub Gist pull failed (${res.status}): ${errText.slice(0, 140)}`);
    }

    const etag = res.headers.get('etag');
    data = (await res.json()) as GistApiResponse;
    if (etag) gistEtagCache.set(cleanId, etag);
  }

  const file = data.files?.[BACKUP_FILENAME];
  let jsonText = file?.content;
  if (!jsonText && file?.raw_url) {
    const rawRes = await fetch(file.raw_url);
    jsonText = await rawRes.text();
  }
  if (!jsonText) {
    throw new Error(`Gist ${cleanId} does not contain ${BACKUP_FILENAME}.`);
  }

  const summary = await importDatabaseFromJson(jsonText);
  lastPushedContentHash = fastHash(await exportDatabaseToJson());
  const syncedAt = Date.now();
  const current = await ensureInitialData();
  await db.settings.put({
    ...current,
    githubGistToken: cleanToken,
    githubGistId: cleanId,
    lastGistSyncAt: syncedAt,
    lastRemoteGistUpdatedAt: data.updated_at ?? new Date(syncedAt).toISOString(),
    updatedAt: syncedAt,
  });

  return {
    gistId: cleanId,
    ...summary,
    remoteUpdatedAt: data.updated_at,
  };
}

/**
 * Smart bidirectional sync for PC <-> iPad:
 * - Uses conditional ETag (`If-None-Match`) checks so 304 Not Modified responses cost ZERO GitHub API rate-limit quota.
 * - Pushes directly in a single PATCH request when local changes are pending (never wastes an extra GET).
 * - Auto-discovers existing private Gist by filename if no Gist ID is stored on this device.
 */
export async function smartSyncWithPrivateGist(options: {
  token: string;
  gistId?: string;
  hasLocalChanges: boolean;
  lastRemoteGistUpdatedAt?: string;
}): Promise<AutoSyncResult> {
  const cleanToken = options.token.trim();
  if (!cleanToken) {
    throw new Error('GitHub token required for cloud sync.');
  }

  let targetGistId = options.gistId?.trim() || '';
  let remoteUpdatedAt: string | undefined;

  if (!targetGistId) {
    const discovered = await findExistingBackupGist(cleanToken);
    if (discovered) {
      targetGistId = discovered.gistId;
      remoteUpdatedAt = discovered.updatedAt;
      // Brand new device linking to an existing backup -> pull first so we don't clobber existing designs!
      const pulled = await pullBackupFromPrivateGist(cleanToken, targetGistId);
      return {
        action: 'pulled',
        gistId: pulled.gistId,
        remoteUpdatedAt: pulled.remoteUpdatedAt,
        syncedAt: Date.now(),
        message: `Linked & pulled ${pulled.projects} project(s), ${pulled.cabinets} cabinet(s) from Private Gist.`,
      };
    }

    // No existing backup on GitHub yet -> create one now
    const created = await pushBackupToPrivateGist(cleanToken);
    return {
      action: 'pushed',
      gistId: created.gistId,
      remoteUpdatedAt: created.remoteUpdatedAt,
      syncedAt: created.syncedAt,
      message: 'Created Private GitHub Gist and backed up all projects.',
    };
  }

  // If this device has local edits, push directly in ONE single PATCH call (saves 50% of API requests!)
  if (options.hasLocalChanges) {
    const pushed = await pushBackupToPrivateGist(cleanToken, targetGistId);
    return {
      action: pushed.skipped ? 'up_to_date' : 'pushed',
      gistId: pushed.gistId,
      remoteUpdatedAt: pushed.remoteUpdatedAt ?? options.lastRemoteGistUpdatedAt,
      syncedAt: pushed.syncedAt,
      message: pushed.skipped
        ? 'Up to date with Private GitHub Gist.'
        : 'Auto-backed up latest edits to Private GitHub Gist.',
    };
  }

  // Otherwise check remote Gist with conditional ETag (`If-None-Match` -> 304 costs ZERO GitHub quota!)
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${cleanToken}`,
  };
  const cachedEtag = gistEtagCache.get(targetGistId);
  if (cachedEtag) {
    headers['If-None-Match'] = cachedEtag;
  }

  const metaRes = await fetch(`https://api.github.com/gists/${targetGistId}`, { headers });

  if (metaRes.status === 304) {
    return {
      action: 'up_to_date',
      gistId: targetGistId,
      remoteUpdatedAt: options.lastRemoteGistUpdatedAt,
      syncedAt: Date.now(),
      message: 'Up to date with Private GitHub Gist.',
    };
  }

  if (!metaRes.ok) {
    const errText = await metaRes.text();
    throwIfRateLimited(metaRes, errText);
    throw new Error(`Could not check Gist (${metaRes.status}): ${errText.slice(0, 120)}`);
  }

  const newEtag = metaRes.headers.get('etag');
  if (newEtag) gistEtagCache.set(targetGistId, newEtag);

  const meta = (await metaRes.json()) as GistApiResponse;
  remoteUpdatedAt = meta.updated_at;
  const remoteChanged =
    Boolean(remoteUpdatedAt) &&
    remoteUpdatedAt !== options.lastRemoteGistUpdatedAt;

  if (remoteChanged) {
    // Reuse the already-fetched Gist response instead of making a second GET request!
    const pulled = await pullBackupFromPrivateGist(cleanToken, targetGistId, meta);
    return {
      action: 'pulled',
      gistId: pulled.gistId,
      remoteUpdatedAt: pulled.remoteUpdatedAt,
      syncedAt: Date.now(),
      message: `Synced newer edits from other device (${pulled.cabinets} cabinets).`,
    };
  }

  return {
    action: 'up_to_date',
    gistId: targetGistId,
    remoteUpdatedAt,
    syncedAt: Date.now(),
    message: 'Up to date with Private GitHub Gist.',
  };
}
