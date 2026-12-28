import {
  db,
  ensureInitialData,
  exportDatabaseToJson,
  importDatabaseFromJson,
} from './database';

export const BACKUP_FILENAME = 'shopcraft-backup.json';
const BACKUP_DESCRIPTION = 'ShopCraft Offline Cabinet Designer Backup (Private)';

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
): Promise<{ gistId: string; url: string; syncedAt: number; remoteUpdatedAt?: string }> {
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
    throw new Error(`GitHub Gist push failed (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as GistApiResponse;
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

  const res = await fetch(`https://api.github.com/gists/${cleanId}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cleanToken}`,
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub Gist pull failed (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as GistApiResponse;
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
 * - Auto-discovers existing private Gist by filename if no Gist ID is stored on this device.
 * - Pulls automatically when the other device pushed newer edits and this device has no pending local edits.
 * - Pushes automatically when this device has pending local edits.
 * - Creates a new private Gist on the very first sync.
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

  // Check remote Gist timestamp first
  const metaRes = await fetch(`https://api.github.com/gists/${targetGistId}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cleanToken}`,
    },
  });

  if (!metaRes.ok) {
    throw new Error(`Could not check Gist (${metaRes.status}).`);
  }

  const meta = (await metaRes.json()) as GistApiResponse;
  remoteUpdatedAt = meta.updated_at;
  const remoteChanged =
    Boolean(remoteUpdatedAt) &&
    remoteUpdatedAt !== options.lastRemoteGistUpdatedAt;

  if (remoteChanged && !options.hasLocalChanges) {
    const pulled = await pullBackupFromPrivateGist(cleanToken, targetGistId);
    return {
      action: 'pulled',
      gistId: pulled.gistId,
      remoteUpdatedAt: pulled.remoteUpdatedAt,
      syncedAt: Date.now(),
      message: `Synced newer edits from other device (${pulled.cabinets} cabinets).`,
    };
  }

  if (options.hasLocalChanges) {
    const pushed = await pushBackupToPrivateGist(cleanToken, targetGistId);
    return {
      action: 'pushed',
      gistId: pushed.gistId,
      remoteUpdatedAt: pushed.remoteUpdatedAt,
      syncedAt: pushed.syncedAt,
      message: 'Auto-backed up latest edits to Private GitHub Gist.',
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
