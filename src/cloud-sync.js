import { readBackupStateWithMeta } from "./model.js";
import { getAllTaskPhotoEntries, getAllTaskRecordingEntries, getRecordingTimestamp, isPhotoExpired, isRecordingExpired, markPhotoPurged, markRecordingAudioPurged, pruneExpiredPhotos, pruneExpiredRecordings } from "./ledger.js";
import { extractSyncPayload, mergeFamilyStates } from "./sync-merge.js";

const CLOUD_SYNC_STORAGE_KEY = 'chandler26-ipad-motivation-pwa:cloud-sync-v1';
const CLOUD_DEVICE_ID_KEY = 'chandler26-ipad-motivation-pwa:device-id';

function cloudGetDeviceId() {
  if (typeof localStorage === 'undefined') return 'dev_node';
  let id = localStorage.getItem(CLOUD_DEVICE_ID_KEY);
  if (!id) {
    id = 'dev_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    localStorage.setItem(CLOUD_DEVICE_ID_KEY, id);
  }
  return id;
}

function normalizeSupabaseUrl(rawUrl) {
  return String(rawUrl || '')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '')
    .replace(/\/+$/, '');
}

export function loadCloudSyncConfig() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = JSON.parse(localStorage.getItem(CLOUD_SYNC_STORAGE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return null;
    return {
      url: normalizeSupabaseUrl(raw.url),
      anonKey: String(raw.anonKey || '').trim(),
      familyKey: String(raw.familyKey || '').trim(),
      enabled: Boolean(raw.enabled),
      serverVersion: Number(raw.serverVersion || 0),
      lastSyncAt: String(raw.lastSyncAt || '')
    };
  } catch {
    return null;
  }
}

export function saveCloudSyncConfig(cfg) {
  if (typeof localStorage === 'undefined') return cfg;
  const clean = {
    url: normalizeSupabaseUrl(cfg?.url),
    anonKey: String(cfg?.anonKey || '').trim(),
    familyKey: String(cfg?.familyKey || '').trim(),
    enabled: Boolean(cfg?.enabled),
    serverVersion: Number(cfg?.serverVersion || 0),
    lastSyncAt: String(cfg?.lastSyncAt || '')
  };
  localStorage.setItem(CLOUD_SYNC_STORAGE_KEY, JSON.stringify(clean));
  return clean;
}

export function clearCloudSyncConfig() {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(CLOUD_SYNC_STORAGE_KEY);
}

export function isCloudSyncConfigured(cfg) {
  return Boolean(cfg && cfg.enabled && /^https?:\/\//i.test(cfg.url) && cfg.anonKey && cfg.familyKey);
}

export function encodeSyncBundle(cfg) {
  const payload = JSON.stringify({
    url: normalizeSupabaseUrl(cfg?.url),
    anonKey: String(cfg?.anonKey || '').trim(),
    familyKey: String(cfg?.familyKey || '').trim()
  });
  const bytes = new TextEncoder().encode(payload);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return 'MOTIVSYNC1:' + btoa(binary);
}

function tryDecodeBase64Json(b64Token) {
  let b64 = String(b64Token || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  if (!b64) return null;
  const rem = b64.length % 4;
  if (rem === 2) b64 += '==';
  else if (rem === 3) b64 += '=';
  else if (rem === 1) return null;
  const binary = atob(b64);
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function decodeSyncBundle(rawText) {
  const txt = String(rawText || '').replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '').trim();
  if (!txt) throw new Error('请先粘贴绑定码');
  let parsed = null;
  const match = txt.match(/MOTIVSYNC1\s*[:：]\s*([A-Za-z0-9+/=_\-\s]+)/i);
  if (match) {
    const tokens = match[1].trim().split(/\s+/).filter(Boolean);
    for (let end = 1; end <= tokens.length; end++) {
      try {
        const candidate = tryDecodeBase64Json(tokens.slice(0, end).join(''));
        if (candidate && typeof candidate === 'object') {
          parsed = candidate;
          break;
        }
      } catch {}
    }
    if (!parsed) throw new Error('绑定码内容不完整或已损坏，请重新整段复制');
  } else if (txt.startsWith('{')) {
    try {
      parsed = JSON.parse(txt);
    } catch {
      throw new Error('绑定码 JSON 格式无效');
    }
  } else {
    throw new Error('绑定码格式无效（应包含 MOTIVSYNC1:）');
  }
  const url = normalizeSupabaseUrl(parsed.url);
  const anonKey = String(parsed.anonKey || '').trim();
  const familyKey = String(parsed.familyKey || '').trim();
  if (!/^https?:\/\//i.test(url) || !anonKey || !familyKey) {
    throw new Error('绑定码缺少必要配置字段');
  }
  return { url, anonKey, familyKey };
}

async function cloudFamilyFolder(familyKey) {
  const bytes = new TextEncoder().encode(String(familyKey || ''));
  if (globalThis.crypto?.subtle?.digest) {
    const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
  }
  let acc = 2166136261;
  for (const b of bytes) acc = Math.imul(acc ^ b, 16777619);
  return 'fam_' + (acc >>> 0).toString(16).padStart(8, '0');
}

function cloudHeaders(cfg, extra = {}) {
  const key = String(cfg?.anonKey || '').trim();
  const base = key.startsWith('sb_publishable_')
    ? { apikey: key }
    : { apikey: key, Authorization: 'Bearer ' + key };
  return { ...base, ...extra };
}

async function cloudRpc(cfg, fnName, params) {
  const resp = await fetch(`${cfg.url}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: cloudHeaders(cfg, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params)
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`云服务请求失败 (${resp.status})${errText ? ': ' + errText.slice(0, 120) : ''}`);
  }
  return resp.json();
}

export async function testCloudSyncConnection(cfg) {
  try {
    const res = await cloudRpc(cfg, 'pull_family_state', { p_family_key: cfg.familyKey });
    return { ok: true, exists: Boolean(res?.exists), serverVersion: Number(res?.version || 0) };
  } catch (error) {
    return { ok: false, error: error?.message || '连接失败' };
  }
}

export async function uploadRecordingToCloud(cfg, blobEntry, existingPath = '') {
  if (!isCloudSyncConfigured(cfg) || !(blobEntry?.blob instanceof Blob)) return existingPath || '';
  const folder = await cloudFamilyFolder(cfg.familyKey);
  const path = existingPath || `${folder}/${blobEntry.id}`;
  const resp = await fetch(`${cfg.url}/storage/v1/object/reading-audio/${path}`, {
    method: 'POST',
    headers: cloudHeaders(cfg, {
      'Content-Type': blobEntry.mimeType || blobEntry.blob.type || 'audio/mp4',
      'x-upsert': 'true'
    }),
    body: blobEntry.blob
  });
  if (!resp.ok) {
    throw new Error(`录音上传失败 (${resp.status})`);
  }
  return path;
}

export async function downloadRecordingFromCloud(cfg, remotePath) {
  if (!isCloudSyncConfigured(cfg) || !remotePath) throw new Error('未配置云同步或录音路径为空');
  const resp = await fetch(`${cfg.url}/storage/v1/object/reading-audio/${remotePath}`, {
    method: 'GET',
    headers: cloudHeaders(cfg)
  });
  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    const isNotFound = resp.status === 404 || (resp.status === 400 && /not[_\s-]?found|no such|object not found/i.test(errBody));
    if (isNotFound) {
      const err = new Error('云端录音文件不存在');
      err.code = 'AUDIO_NOT_FOUND';
      err.status = resp.status;
      throw err;
    }
    const err = new Error(`录音下载失败 (${resp.status})`);
    err.code = 'AUDIO_DOWNLOAD_FAILED';
    err.status = resp.status;
    throw err;
  }
  return resp.blob();
}

export async function deleteRecordingFromCloud(cfg, remotePath) {
  if (!isCloudSyncConfigured(cfg) || !remotePath) return;
  await fetch(`${cfg.url}/storage/v1/object/reading-audio/${remotePath}`, {
    method: 'DELETE',
    headers: cloudHeaders(cfg)
  }).catch(() => {});
}

const cloudAudioDownloads = new Map();

async function cloudEnsureMediaCached(config, meta, storage, fallbackMime, extraFields = {}) {
  const blobId = meta?.blobId || '';
  if (!blobId) return { ok: false, notFound: false, error: '文件标识缺失' };
  const cached = await storage?.getMediaBlob?.(blobId).catch(() => null);
  if (cached?.blob instanceof Blob || cached?.dataUrl) {
    return { ok: true, media: cached, fromCache: true };
  }
  if (!meta?.remotePath || !isCloudSyncConfigured(config)) {
    return { ok: false, notFound: false, error: '' };
  }
  if (cloudAudioDownloads.has(blobId)) {
    return cloudAudioDownloads.get(blobId);
  }
  const job = (async () => {
    try {
      const blob = await downloadRecordingFromCloud(config, meta.remotePath);
      const mimeType = meta.mimeType || blob?.type || fallbackMime;
      const entry = {
        id: blobId,
        blob,
        mimeType,
        createdAt: meta.recordedAt || meta.capturedAt || '',
        ...extraFields
      };
      const media = storage?.saveMediaBlob ? await storage.saveMediaBlob(entry) : entry;
      return { ok: true, media, fromCache: false };
    } catch (err) {
      return {
        ok: false,
        notFound: err?.code === 'AUDIO_NOT_FOUND',
        error: err?.message || '下载失败'
      };
    } finally {
      cloudAudioDownloads.delete(blobId);
    }
  })();
  cloudAudioDownloads.set(blobId, job);
  return job;
}

export async function ensureRecordingBlobCached({ config, rec, storage }) {
  return cloudEnsureMediaCached(config, rec, storage, 'audio/mp4', { durationSec: rec?.durationSec || 0 });
}

export async function ensurePhotoBlobCached({ config, photo, storage }) {
  return cloudEnsureMediaCached(config, photo, storage, 'image/jpeg', { width: photo?.width || 0, height: photo?.height || 0 });
}

function cloudFindLiveMedia(state, field, childId, taskId, dateStr, blobId) {
  const child = (state?.children || []).find(c => c.id === childId);
  const task = child ? (child.tasks || []).find(t => t.id === taskId) : null;
  if (!task) return null;
  const raw = task[field]?.[dateStr];
  const list = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? [raw] : []);
  const item = list.find(x => x && x.blobId === blobId) || null;
  if (!item) return null;
  return { child, task, item };
}

async function cloudRunWithConcurrency(items, limit, worker) {
  if (!items.length) return;
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await worker(current);
    }
  });
  await Promise.all(workers);
}

export async function syncAudioAssetsInBackground({
  config,
  getLocalState,
  applyAudioStateMutation,
  storage,
  onClipUpdate,
  now = Date.now(),
  skipPrefetch = false
}) {
  const state = getLocalState?.();
  if (!state) return { expiredCount: 0, uploadedCount: 0, prefetchedCount: 0, purgedRemoteCount: 0 };

  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  const cloudReady = isCloudSyncConfigured(config) && online;

  const recPrune = pruneExpiredRecordings(state, now);
  const photoPrune = pruneExpiredPhotos(state, now);
  const purgedBlobIds = [...new Set([...recPrune.purgedBlobIds, ...photoPrune.purgedBlobIds])];
  const expiredItems = [...recPrune.expiredItems, ...photoPrune.expiredItems];
  const expiredCount = recPrune.changedCount + photoPrune.changedCount;

  for (const id of purgedBlobIds) {
    await storage?.deleteMediaBlob?.(id).catch(() => {});
  }
  if (cloudReady) {
    for (const item of expiredItems) {
      if (item.remotePath) {
        await deleteRecordingFromCloud(config, item.remotePath);
      }
    }
  }
  if (expiredCount > 0) {
    await applyAudioStateMutation?.({ needsCloudSync: cloudReady });
  }

  let uploadedCount = 0;
  let prefetchedCount = 0;
  let purgedRemoteCount = 0;

  if (!cloudReady || !storage?.getMediaBlob) {
    return { expiredCount, uploadedCount, prefetchedCount, purgedRemoteCount };
  }

  const uploadCandidates = [];
  for (const child of getLocalState()?.children || []) {
    for (const task of child?.tasks || []) {
      for (const { dateStr, rec } of getAllTaskRecordingEntries(task)) {
        if (!rec || !rec.blobId || rec.remotePath || rec.audioPurged || isRecordingExpired(rec, dateStr, now)) continue;
        uploadCandidates.push({ kind: 'rec', field: 'recordings', childId: child.id, taskId: task.id, dateStr, meta: rec, ts: getRecordingTimestamp(rec, dateStr) });
      }
      for (const { dateStr, photo } of getAllTaskPhotoEntries(task)) {
        if (!photo || !photo.blobId || photo.remotePath || photo.photoPurged || isPhotoExpired(photo, dateStr, now)) continue;
        uploadCandidates.push({ kind: 'photo', field: 'photos', childId: child.id, taskId: task.id, dateStr, meta: photo, ts: getRecordingTimestamp(photo, dateStr) });
      }
    }
  }
  uploadCandidates.sort((a, b) => b.ts - a.ts);

  for (const entry of uploadCandidates) {
    const media = await storage.getMediaBlob(entry.meta.blobId).catch(() => null);
    if (!(media?.blob instanceof Blob)) continue;
    try {
      const remotePath = await uploadRecordingToCloud(config, {
        id: entry.meta.blobId,
        blob: media.blob,
        mimeType: entry.meta.mimeType || media.mimeType
      });
      if (!remotePath) continue;
      const live = cloudFindLiveMedia(getLocalState(), entry.field, entry.childId, entry.taskId, entry.dateStr, entry.meta.blobId);
      const purgedFlag = entry.kind === 'photo' ? live?.item?.photoPurged : live?.item?.audioPurged;
      if (live && !purgedFlag) {
        live.item.remotePath = remotePath;
        const stamp = Date.now();
        live.task.updatedAt = Math.max(Number(live.task.updatedAt) || 0, stamp);
        live.child.updatedAt = Math.max(Number(live.child.updatedAt) || 0, stamp);
        uploadedCount += 1;
        onClipUpdate?.(entry.meta.blobId, 'uploaded');
      }
    } catch {}
  }

  if (uploadedCount > 0) {
    await applyAudioStateMutation?.({ needsCloudSync: true });
  }

  const saveData = Boolean(typeof navigator !== 'undefined' && navigator.connection?.saveData);
  if (!skipPrefetch && !saveData) {
    const seenBlobs = new Set();
    const prefetchCandidates = [];
    for (const child of getLocalState()?.children || []) {
      for (const task of child?.tasks || []) {
        for (const { dateStr, rec } of getAllTaskRecordingEntries(task)) {
          if (!rec || !rec.blobId || !rec.remotePath || rec.audioPurged || isRecordingExpired(rec, dateStr, now)) continue;
          if (seenBlobs.has(rec.blobId)) continue;
          seenBlobs.add(rec.blobId);
          prefetchCandidates.push({ kind: 'rec', field: 'recordings', childId: child.id, taskId: task.id, dateStr, meta: rec, ts: getRecordingTimestamp(rec, dateStr) });
        }
        for (const { dateStr, photo } of getAllTaskPhotoEntries(task)) {
          if (!photo || !photo.blobId || !photo.remotePath || photo.photoPurged || isPhotoExpired(photo, dateStr, now)) continue;
          if (seenBlobs.has(photo.blobId)) continue;
          seenBlobs.add(photo.blobId);
          prefetchCandidates.push({ kind: 'photo', field: 'photos', childId: child.id, taskId: task.id, dateStr, meta: photo, ts: getRecordingTimestamp(photo, dateStr) });
        }
      }
    }
    prefetchCandidates.sort((a, b) => b.ts - a.ts);

    await cloudRunWithConcurrency(prefetchCandidates, 2, async entry => {
      const cached = await storage.getMediaBlob(entry.meta.blobId).catch(() => null);
      if (cached?.blob instanceof Blob || cached?.dataUrl) return;
      const res = entry.kind === 'photo'
        ? await ensurePhotoBlobCached({ config, photo: entry.meta, storage })
        : await ensureRecordingBlobCached({ config, rec: entry.meta, storage });
      if (res.ok) {
        prefetchedCount += 1;
        onClipUpdate?.(entry.meta.blobId, 'cached', res.media);
      } else if (res.notFound) {
        const live = cloudFindLiveMedia(getLocalState(), entry.field, entry.childId, entry.taskId, entry.dateStr, entry.meta.blobId);
        if (live) {
          const markRes = entry.kind === 'photo'
            ? markPhotoPurged(live.task, entry.dateStr, entry.meta.blobId, 'cloud_deleted', now)
            : markRecordingAudioPurged(live.task, entry.dateStr, entry.meta.blobId, 'cloud_deleted', now);
          if (markRes.changed) {
            live.child.updatedAt = Math.max(Number(live.child.updatedAt) || 0, now);
            purgedRemoteCount += 1;
          }
        }
        onClipUpdate?.(entry.meta.blobId, 'cloud_deleted');
      }
    });

    if (purgedRemoteCount > 0) {
      await applyAudioStateMutation?.({ needsCloudSync: true });
    }
  }

  return { expiredCount, uploadedCount, prefetchedCount, purgedRemoteCount };
}

export async function performCloudSync({ config, getLocalState, applyMergedState, storage }) {
  if (!isCloudSyncConfigured(config)) return { ok: false, skipped: true };
  const deviceId = cloudGetDeviceId();
  let pullRes = await cloudRpc(config, 'pull_family_state', { p_family_key: config.familyKey });
  let remoteVersion = Number(pullRes?.version || 0);
  let remoteRawState = pullRes?.exists && pullRes?.state_json ? pullRes.state_json : null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const localState = getLocalState();
    let mergedState = localState;
    if (remoteRawState) {
      const normalizedRemote = readBackupStateWithMeta(remoteRawState).state;
      mergedState = mergeFamilyStates(localState, normalizedRemote);
    }

    pruneExpiredRecordings(mergedState);
    pruneExpiredPhotos(mergedState);
    const uploadedAudioCount = 0;
    const localBeforeJson = JSON.stringify(extractSyncPayload(localState));
    const mergedPayload = extractSyncPayload(mergedState);
    const remoteJson = remoteRawState ? JSON.stringify(remoteRawState) : '';
    const mergedJson = JSON.stringify(mergedPayload);

    if (remoteVersion > 0 && mergedJson === remoteJson) {
      if (mergedJson !== localBeforeJson) {
        await applyMergedState(mergedState);
      }
      const nextCfg = saveCloudSyncConfig({
        ...config,
        serverVersion: remoteVersion,
        lastSyncAt: new Date().toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' })
      });
      return { ok: true, serverVersion: remoteVersion, config: nextCfg, changed: mergedJson !== localBeforeJson, uploadedAudioCount };
    }

    const pushRes = await cloudRpc(config, 'push_family_state', {
      p_family_key: config.familyKey,
      p_expected_version: remoteVersion,
      p_state_json: mergedPayload,
      p_device_id: deviceId
    });

    if (pushRes?.ok) {
      if (mergedJson !== localBeforeJson) {
        await applyMergedState(mergedState);
      }
      const newVer = Number(pushRes.version || remoteVersion + 1);
      const nextCfg = saveCloudSyncConfig({
        ...config,
        serverVersion: newVer,
        lastSyncAt: new Date().toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' })
      });
      return { ok: true, serverVersion: newVer, config: nextCfg, changed: mergedJson !== localBeforeJson, uploadedAudioCount };
    }

    remoteVersion = Number(pushRes?.version || remoteVersion);
    remoteRawState = pushRes?.state_json || remoteRawState;
  }

  throw new Error('双端并发冲突过多，请稍后重试');
}
