import {
  db,
  ensureInitialData,
  exportDatabaseToJson,
  importDatabaseFromJson,
} from './database';

const BACKUP_FILENAME = 'shopcraft-backup.json';

interface GistApiResponse {
  id: string;
  html_url: string;
  files?: Record<string, { content?: string; raw_url?: string }>;
}

/**
 * Pushes the full local IndexedDB snapshot (excluding local API keys/tokens)
 * to a private GitHub Gist so iPad & desktop stay synced with zero backend server.
 */
export async function pushBackupToPrivateGist(
  token: string,
  existingGistId?: string,
): Promise<{ gistId: string; url: string; syncedAt: number }> {
  const content = await exportDatabaseToJson();
  const isUpdate = Boolean(existingGistId?.trim());
  const endpoint = isUpdate
    ? `https://api.github.com/gists/${existingGistId!.trim()}`
    : 'https://api.github.com/gists';

  const res = await fetch(endpoint, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      description: 'ShopCraft Offline Cabinet Designer Backup (Private)',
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
    githubGistToken: token.trim(),
    githubGistId: data.id,
    lastGistSyncAt: syncedAt,
    updatedAt: syncedAt,
  });

  return { gistId: data.id, url: data.html_url, syncedAt };
}

/**
 * Pulls the latest backup JSON from a private GitHub Gist and restores IndexedDB.
 */
export async function pullBackupFromPrivateGist(
  token: string,
  gistId: string,
): Promise<{ projects: number; rooms: number; cabinets: number }> {
  const cleanId = gistId.trim();
  if (!cleanId) {
    throw new Error('Enter your Gist ID before pulling a backup.');
  }

  const res = await fetch(`https://api.github.com/gists/${cleanId}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token.trim()}`,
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
  const current = await ensureInitialData();
  await db.settings.put({
    ...current,
    githubGistToken: token.trim(),
    githubGistId: cleanId,
    lastGistSyncAt: Date.now(),
    updatedAt: Date.now(),
  });

  return summary;
}
