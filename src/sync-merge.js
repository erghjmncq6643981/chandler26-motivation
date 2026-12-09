import { getNetEarnedPoints, getNetSpentPoints } from "./ledger.js";

const SYNC_TOMBSTONE_TTL_MS = 60 * 86400000;

function syncPruneTombstones(map = {}, now = Date.now()) {
  const out = {};
  for (const [id, at] of Object.entries(map || {})) {
    const ts = Number(at) || 0;
    if (ts > 0 && now - ts <= SYNC_TOMBSTONE_TTL_MS) out[id] = ts;
  }
  return out;
}

function syncMergeTombstones(a = {}, b = {}, now = Date.now()) {
  const out = {};
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const key of keys) {
    const ts = Math.max(Number(a?.[key]) || 0, Number(b?.[key]) || 0);
    if (ts > 0 && now - ts <= SYNC_TOMBSTONE_TTL_MS) out[key] = ts;
  }
  return out;
}

function syncLogSortTime(item) {
  if (Number.isFinite(item?.createdAt)) return Number(item.createdAt);
  const ds = String(item?.date || '');
  const ms = Date.parse(ds + 'T00:00:00Z');
  return Number.isFinite(ms) ? ms : 0;
}

function syncMergePointLogs(localLogs = [], remoteLogs = []) {
  const byId = new Map();
  for (const log of [...remoteLogs, ...localLogs]) {
    if (!log || !log.id) continue;
    if (!byId.has(log.id)) byId.set(log.id, { ...log });
  }
  return [...byId.values()].sort((a, b) => syncLogSortTime(b) - syncLogSortTime(a));
}

function syncMergeRedemptions(localList = [], remoteList = []) {
  const rank = status => (status === 'used' || status === 'rejected' ? 2 : 1);
  const byId = new Map();
  for (const item of [...remoteList, ...localList]) {
    if (!item || !item.id) continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, { ...item });
      continue;
    }
    const prevRank = rank(prev.status);
    const nextRank = rank(item.status);
    if (nextRank > prevRank || (nextRank === prevRank && (item.updatedAt || 0) >= (prev.updatedAt || 0))) {
      byId.set(item.id, { ...prev, ...item });
    }
  }
  return [...byId.values()];
}

function syncMergeTask(a, b) {
  const newer = (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a;
  const older = newer === a ? b : a;
  const dates = new Set([
    ...Object.keys(a.completions || {}),
    ...Object.keys(b.completions || {}),
    ...Object.keys(a.completionMeta || {}),
    ...Object.keys(b.completionMeta || {})
  ]);
  const completions = {};
  const completionMeta = {};
  for (const ds of dates) {
    const ma = a.completionMeta?.[ds];
    const mb = b.completionMeta?.[ds];
    const atA = Number(ma?.at) || 0;
    const atB = Number(mb?.at) || 0;
    if (atB > atA) {
      completions[ds] = mb.status || b.completions?.[ds] || 'pending';
      completionMeta[ds] = { ...mb };
    } else if (atA > atB) {
      completions[ds] = ma.status || a.completions?.[ds] || 'pending';
      completionMeta[ds] = { ...ma };
    } else {
      const sa = a.completions?.[ds];
      const sb = b.completions?.[ds];
      const winner = sa === 'done' || sb === 'done' ? 'done' : (sa || sb);
      if (winner) completions[ds] = winner;
      if (ma || mb) completionMeta[ds] = { ...(ma || mb) };
    }
  }

  const awardedPoints = { ...(older.awardedPoints || {}), ...(newer.awardedPoints || {}) };
  for (const [ds, st] of Object.entries(completions)) {
    if (st !== 'done') delete awardedPoints[ds];
  }

  const durations = {};
  for (const ds of new Set([...Object.keys(a.durations || {}), ...Object.keys(b.durations || {})])) {
    durations[ds] = Math.max(Number(a.durations?.[ds]) || 0, Number(b.durations?.[ds]) || 0);
  }

  const recordingTombstones = syncMergeTombstones(a.recordingTombstones, b.recordingTombstones);
  const recDates = new Set([...Object.keys(a.recordings || {}), ...Object.keys(b.recordings || {})]);
  const recordings = {};
  for (const ds of recDates) {
    const deletedAt = Number(recordingTombstones[ds]) || 0;
    const ra = a.recordings?.[ds];
    const rb = b.recordings?.[ds];
    const pick = [ra, rb]
      .filter(Boolean)
      .sort((x, y) => {
        const diff = (Number(y.createdAt) || 0) - (Number(x.createdAt) || 0);
        return diff !== 0 ? diff : String(y.recordedAt || '').localeCompare(String(x.recordedAt || ''));
      })[0];
    if (!pick) continue;
    const recTime = pick.createdAt ? Number(pick.createdAt) : 0;
    if (deletedAt > 0 && recTime > 0 && deletedAt >= recTime) continue;
    if (deletedAt > 0 && !recTime && !(ra && rb)) continue;
    const remotePath = (ra?.blobId === pick.blobId && ra?.remotePath) || (rb?.blobId === pick.blobId && rb?.remotePath) || pick.remotePath || '';
    recordings[ds] = remotePath ? { ...pick, remotePath } : { ...pick };
  }

  return {
    ...older,
    ...newer,
    status: completions[newer.date] || newer.status || 'pending',
    completions,
    completionMeta,
    awardedPoints,
    durations,
    recordings,
    recordingTombstones,
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0)
  };
}

function syncMergeHabit(a, b) {
  const newer = (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a;
  const older = newer === a ? b : a;
  const allDates = new Set([
    ...(a.dates || []),
    ...(b.dates || []),
    ...Object.keys(a.dateMeta || {}),
    ...Object.keys(b.dateMeta || {})
  ]);
  const dates = [];
  const dateMeta = {};
  for (const ds of allDates) {
    const ma = a.dateMeta?.[ds];
    const mb = b.dateMeta?.[ds];
    const atA = Number(ma?.at) || 0;
    const atB = Number(mb?.at) || 0;
    if (atB > atA) {
      if (mb.checked) dates.push(ds);
      dateMeta[ds] = { ...mb };
    } else if (atA > atB) {
      if (ma.checked) dates.push(ds);
      dateMeta[ds] = { ...ma };
    } else if ((a.dates || []).includes(ds) || (b.dates || []).includes(ds)) {
      dates.push(ds);
      if (ma || mb) dateMeta[ds] = { ...(ma || mb) };
    }
  }
  return {
    ...older,
    ...newer,
    dates: [...new Set(dates)].sort(),
    dateMeta,
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0)
  };
}

function syncMergePet(a, b) {
  const newer = (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a;
  const older = newer === a ? b : a;
  const higherProgress = (b.level || 1) > (a.level || 1) || ((b.level || 1) === (a.level || 1) && (b.exp || 0) >= (a.exp || 0)) ? b : a;
  return {
    ...older,
    ...newer,
    hatched: Boolean(a.hatched || b.hatched),
    eggTaps: Math.max(a.eggTaps || 0, b.eggTaps || 0),
    level: higherProgress.level,
    exp: higherProgress.exp,
    unlockedWardrobe: [...new Set([...(a.unlockedWardrobe || []), ...(b.unlockedWardrobe || [])])],
    unlockedDecor: [...new Set([...(a.unlockedDecor || []), ...(b.unlockedDecor || [])])],
    stickers: [...new Set([...(a.stickers || []), ...(b.stickers || [])])],
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0)
  };
}

function syncMergePetLogs(a = [], b = []) {
  const byId = new Map();
  for (const item of [...b, ...a]) {
    if (item && item.id && !byId.has(item.id)) byId.set(item.id, item);
  }
  return [...byId.values()].slice(0, 80);
}

function syncMergeById(localList = [], remoteList = [], tombstones = {}, mergeFn = (a, b) => ((b.updatedAt || 0) > (a.updatedAt || 0) ? { ...a, ...b } : { ...b, ...a })) {
  const byId = new Map();
  for (const item of localList) {
    if (item && item.id) byId.set(item.id, item);
  }
  for (const item of remoteList) {
    if (!item || !item.id) continue;
    const prev = byId.get(item.id);
    byId.set(item.id, prev ? mergeFn(prev, item) : item);
  }
  const result = [];
  for (const item of byId.values()) {
    const deletedAt = Number(tombstones[item.id]) || 0;
    const updatedAt = Number(item.updatedAt) || 0;
    if (deletedAt > 0 && deletedAt >= updatedAt) continue;
    result.push(item);
  }
  return result;
}

export function recalculateChildPoints(child) {
  if (!Array.isArray(child.pointLogs) || !child.pointLogs.length) return child;
  const earned = getNetEarnedPoints(child);
  const spent = getNetSpentPoints(child);
  const redeemedFromOrders = (child.redemptions || [])
    .filter(r => r.status === 'used' || r.status === 'pending')
    .reduce((sum, r) => sum + (Number(r.cost) || 0), 0);
  child.points = {
    ...(child.points || {}),
    earned,
    spent,
    redeemed: Math.max(redeemedFromOrders, child.points?.redeemed || 0),
    balance: earned - spent
  };
  return child;
}

function syncMergeChild(localChild, remoteChild) {
  const newer = (remoteChild.updatedAt || 0) > (localChild.updatedAt || 0) ? remoteChild : localChild;
  const older = newer === localChild ? remoteChild : localChild;
  const tombstones = {
    tasks: syncMergeTombstones(localChild.tombstones?.tasks, remoteChild.tombstones?.tasks),
    habits: syncMergeTombstones(localChild.tombstones?.habits, remoteChild.tombstones?.habits),
    rewards: syncMergeTombstones(localChild.tombstones?.rewards, remoteChild.tombstones?.rewards)
  };
  const merged = {
    ...older,
    ...newer,
    subjects: [...new Set([...(localChild.subjects || []), ...(remoteChild.subjects || []), '其他'])],
    tasks: syncMergeById(localChild.tasks, remoteChild.tasks, tombstones.tasks, syncMergeTask),
    habits: syncMergeById(localChild.habits, remoteChild.habits, tombstones.habits, syncMergeHabit),
    rewards: syncMergeById(localChild.rewards, remoteChild.rewards, tombstones.rewards),
    redemptions: syncMergeRedemptions(localChild.redemptions, remoteChild.redemptions),
    pointLogs: syncMergePointLogs(localChild.pointLogs, remoteChild.pointLogs),
    pets: syncMergeById(localChild.pets, remoteChild.pets, {}, syncMergePet),
    petLogs: syncMergePetLogs(localChild.petLogs, remoteChild.petLogs),
    focusStats: {
      rounds: Math.max(localChild.focusStats?.rounds || 0, remoteChild.focusStats?.rounds || 0),
      minutes: Math.max(localChild.focusStats?.minutes || 0, remoteChild.focusStats?.minutes || 0)
    },
    tombstones,
    updatedAt: Math.max(localChild.updatedAt || 0, remoteChild.updatedAt || 0)
  };
  return recalculateChildPoints(merged);
}

export function extractSyncPayload(state) {
  return {
    schemaVersion: state.schemaVersion,
    children: state.children,
    parents: state.parents,
    settings: state.settings,
    tombstones: {
      children: syncPruneTombstones(state.tombstones?.children),
      parents: syncPruneTombstones(state.tombstones?.parents)
    }
  };
}

export function mergeFamilyStates(localState, remoteState) {
  if (!remoteState) return localState;
  const tombstones = {
    children: syncMergeTombstones(localState.tombstones?.children, remoteState.tombstones?.children),
    parents: syncMergeTombstones(localState.tombstones?.parents, remoteState.tombstones?.parents)
  };

  let parents = syncMergeById(localState.parents || [], remoteState.parents || [], tombstones.parents);
  if (!parents.length) parents = (localState.parents || remoteState.parents || []).slice(0, 1);

  let children = syncMergeById(localState.children || [], remoteState.children || [], tombstones.children, syncMergeChild);
  if (!children.length) children = (localState.children || remoteState.children || []).slice(0, 1);

  const activeChildId = children.some(c => c.id === localState.activeChildId) ? localState.activeChildId : children[0].id;
  const activeParentId = parents.some(p => p.id === localState.activeParentId) ? localState.activeParentId : parents[0].id;

  return {
    ...localState,
    schemaVersion: Math.max(localState.schemaVersion || 3, remoteState.schemaVersion || 3),
    children,
    parents,
    activeChildId,
    activeParentId,
    tombstones,
    settings: {
      ...(remoteState.settings || {}),
      ...(localState.settings || {})
    }
  };
}
