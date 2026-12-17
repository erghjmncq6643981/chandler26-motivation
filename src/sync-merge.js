import { getNetEarnedPoints, getNetSpentPoints, getPointLedgerBalance, splitPointBalance } from "./ledger.js";
import { PET_DAILY_EXP_CAP, petLevel } from "./pets.js";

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

function syncMergeMediaMap(mapA = {}, mapB = {}, tombstones = {}, purgedKey, reasonKey, purgedAtKey, fallbackTimeKey) {
  const dates = new Set([...Object.keys(mapA || {}), ...Object.keys(mapB || {})]);
  const toArr = val => (Array.isArray(val) ? val : (val && typeof val === 'object' && val.blobId ? [val] : []));
  const out = {};
  for (const ds of dates) {
    const dateDeletedAt = Number(tombstones[ds]) || 0;
    const ra = mapA?.[ds];
    const rb = mapB?.[ds];
    const listA = toArr(ra);
    const listB = toArr(rb);
    const idsA = new Set(listA.map(item => item?.blobId).filter(Boolean));
    const idsB = new Set(listB.map(item => item?.blobId).filter(Boolean));
    const byBlob = new Map();
    for (const item of [...listA, ...listB]) {
      if (!item || !item.blobId) continue;
      const prev = byBlob.get(item.blobId);
      if (!prev) {
        byBlob.set(item.blobId, { ...item });
        continue;
      }
      const nextTime = Number(item.createdAt) || 0;
      const prevTime = Number(prev.createdAt) || 0;
      const winner = nextTime >= prevTime ? item : prev;
      const purged = Boolean(prev[purgedKey] || item[purgedKey]);
      if (purged) {
        const reason = (prev[reasonKey] === 'expired_30d' || item[reasonKey] === 'expired_30d')
          ? 'expired_30d'
          : (item[reasonKey] || prev[reasonKey] || 'cloud_deleted');
        const purgedAt = Math.max(Number(prev[purgedAtKey]) || 0, Number(item[purgedAtKey]) || 0);
        byBlob.set(item.blobId, { ...winner, [purgedKey]: true, [reasonKey]: reason, [purgedAtKey]: purgedAt, remotePath: '' });
      } else {
        const remotePath = item.remotePath || prev.remotePath || '';
        byBlob.set(item.blobId, remotePath ? { ...winner, remotePath } : { ...winner });
      }
    }
    const mergedList = [];
    for (const item of byBlob.values()) {
      const itemTime = item.createdAt ? Number(item.createdAt) : 0;
      const clipDeletedAt = Number(tombstones[item.blobId]) || 0;
      if (clipDeletedAt > 0 && (!itemTime || clipDeletedAt >= itemTime)) continue;
      if (dateDeletedAt > 0 && itemTime > 0 && dateDeletedAt >= itemTime) continue;
      if (dateDeletedAt > 0 && !itemTime && !(idsA.has(item.blobId) && idsB.has(item.blobId))) continue;
      mergedList.push(item);
    }
    if (!mergedList.length) continue;
    mergedList.sort((x, y) => {
      const diff = (Number(x.createdAt) || 0) - (Number(y.createdAt) || 0);
      return diff !== 0 ? diff : String(x[fallbackTimeKey] || '').localeCompare(String(y[fallbackTimeKey] || ''));
    });
    if (mergedList.length > 1 || Array.isArray(ra) || Array.isArray(rb)) {
      out[ds] = mergedList;
    } else {
      out[ds] = mergedList[0];
    }
  }
  return out;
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
  const recordings = syncMergeMediaMap(a.recordings, b.recordings, recordingTombstones, 'audioPurged', 'audioPurgedReason', 'audioPurgedAt', 'recordedAt');
  const photoTombstones = syncMergeTombstones(a.photoTombstones, b.photoTombstones);
  const photos = syncMergeMediaMap(a.photos, b.photos, photoTombstones, 'photoPurged', 'photoPurgedReason', 'photoPurgedAt', 'capturedAt');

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
    photos,
    photoTombstones,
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
  const exp = Math.max(a.exp || 0, b.exp || 0);
  const dateA = typeof a.dailyExpDate === 'string' ? a.dailyExpDate : '';
  const dateB = typeof b.dailyExpDate === 'string' ? b.dailyExpDate : '';
  let dailyExpDate = dateA >= dateB ? dateA : dateB;
  let dailyExp = 0;
  if (dailyExpDate) {
    if (dateA === dailyExpDate && dateB === dailyExpDate) {
      dailyExp = Math.min(PET_DAILY_EXP_CAP, Math.max(a.dailyExp || 0, b.dailyExp || 0));
    } else if (dateA === dailyExpDate) {
      dailyExp = Math.min(PET_DAILY_EXP_CAP, a.dailyExp || 0);
    } else {
      dailyExp = Math.min(PET_DAILY_EXP_CAP, b.dailyExp || 0);
    }
  }
  const wardrobeUnlocked = [...new Set([
    ...(a.wardrobeUnlocked || a.unlockedWardrobe || []),
    ...(b.wardrobeUnlocked || b.unlockedWardrobe || [])
  ])];
  const decorUnlocked = [...new Set([
    ...(a.decorUnlocked || a.unlockedDecor || []),
    ...(b.decorUnlocked || b.unlockedDecor || [])
  ])];
  const equippedDecor = Array.isArray(newer.equippedDecor)
    ? newer.equippedDecor
    : (Array.isArray(older.equippedDecor) ? older.equippedDecor : []);
  return {
    ...older,
    ...newer,
    hatched: Boolean(a.hatched || b.hatched),
    eggTaps: Math.max(a.eggTaps || 0, b.eggTaps || 0),
    exp,
    level: petLevel(exp),
    dailyExpDate,
    dailyExp,
    wardrobeUnlocked,
    decorUnlocked,
    equippedDecor,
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
    ...splitPointBalance(getPointLedgerBalance(child))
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

function syncIsPristineChild(child) {
  if (!child || child.name !== '小朋友') return false;
  if (child.avatarImage) return false;
  if ((child.avatar || '👦') !== '👦') return false;
  if ((child.grade || '小学-1年级') !== '小学-1年级') return false;
  const subjects = Array.isArray(child.subjects) ? child.subjects : [];
  if (
    subjects.length !== 4 ||
    subjects[0] !== '语文' ||
    subjects[1] !== '数学' ||
    subjects[2] !== '英语' ||
    subjects[3] !== '其他'
  ) {
    return false;
  }
  if (
    (child.tasks?.length || 0) > 0 ||
    (child.habits?.length || 0) > 0 ||
    (child.rewards?.length || 0) > 0 ||
    (child.redemptions?.length || 0) > 0 ||
    (child.pointLogs?.length || 0) > 0 ||
    (child.pets?.length || 0) > 0 ||
    (child.petLogs?.length || 0) > 0
  ) {
    return false;
  }
  const pts = child.points || {};
  if (pts.balance || pts.shortfall || pts.earned || pts.redeemed) return false;
  if ((child.focusStats?.rounds || 0) !== 0 || (child.focusStats?.minutes || 0) !== 0) return false;
  const tombstones = child.tombstones || {};
  if (
    Object.keys(tombstones.tasks || {}).length > 0 ||
    Object.keys(tombstones.habits || {}).length > 0 ||
    Object.keys(tombstones.rewards || {}).length > 0
  ) {
    return false;
  }
  return true;
}

function syncIsPristineParent(parent) {
  return Boolean(parent && parent.name === '默认家长' && (parent.pin === '123456' || parent.pin === '1234'));
}

function syncFilterPristinePair(localList = [], remoteList = [], isPristine, tombstoneMap = {}) {
  const localOnlyPristine = localList.length === 1 && isPristine(localList[0]);
  const remoteOnlyPristine = remoteList.length === 1 && isPristine(remoteList[0]);
  const markDropped = (item, keptList) => {
    if (item?.id && !keptList.some(x => x?.id === item.id)) {
      tombstoneMap[item.id] = Math.max(Date.now(), (Number(item.updatedAt) || 0) + 1);
    }
  };

  if (localOnlyPristine && remoteList.length > 0 && !remoteOnlyPristine) {
    markDropped(localList[0], remoteList);
    return { local: [], remote: remoteList };
  }
  if (remoteOnlyPristine && localList.length > 0 && !localOnlyPristine) {
    markDropped(remoteList[0], localList);
    return { local: localList, remote: [] };
  }
  if (localOnlyPristine && remoteOnlyPristine && localList[0].id !== remoteList[0].id) {
    markDropped(localList[0], remoteList);
    return { local: [], remote: remoteList };
  }
  return { local: localList, remote: remoteList };
}

export function mergeFamilyStates(localState, remoteState) {
  if (!remoteState) return localState;
  const tombstones = {
    children: syncMergeTombstones(localState.tombstones?.children, remoteState.tombstones?.children),
    parents: syncMergeTombstones(localState.tombstones?.parents, remoteState.tombstones?.parents)
  };

  const parentPair = syncFilterPristinePair(localState.parents || [], remoteState.parents || [], syncIsPristineParent, tombstones.parents);
  let parents = syncMergeById(parentPair.local, parentPair.remote, tombstones.parents);
  if (!parents.length) parents = (localState.parents || remoteState.parents || []).slice(0, 1);

  const childPair = syncFilterPristinePair(localState.children || [], remoteState.children || [], syncIsPristineChild, tombstones.children);
  let children = syncMergeById(childPair.local, childPair.remote, tombstones.children, syncMergeChild);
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
