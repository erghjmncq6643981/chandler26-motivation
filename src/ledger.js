import { todayStr, nowStamp, uid } from "./shared.js";

function isEarnLog(log) {
  return log.kind
    ? log.kind === 'earn'
    : (log.type === 'earn' && !/^(兑换拒绝退分：|幸运抽奖：再来一次返还)/.test(log.reason || ''));
}

function isRevertEarnLog(log) {
  return log.kind
    ? log.kind === 'revert_earn'
    : (log.type === 'spend' && /^(撤销完成：|取消习惯打卡：)/.test(log.reason || ''));
}

function isSpendLog(log) {
  return log.kind
    ? log.kind === 'spend'
    : (log.type === 'spend' && !/^(撤销完成：|取消习惯打卡：)/.test(log.reason || ''));
}

function isRefundLog(log) {
  return log.kind
    ? log.kind === 'refund'
    : (log.type === 'earn' && /^(兑换拒绝退分：|幸运抽奖：再来一次返还)/.test(log.reason || ''));
}

export function getNetEarnedPoints(child, dateFilter = () => true) {
  const total = child.pointLogs.reduce((sum, log) => {
    if (!dateFilter(log.date)) return sum;
    if (isEarnLog(log)) return sum + log.amount;
    if (isRevertEarnLog(log)) return sum - log.amount;
    return sum;
  }, 0);
  return Math.max(0, total);
}

export function getNetSpentPoints(child, dateFilter = () => true) {
  const total = child.pointLogs.reduce((sum, log) => {
    if (!dateFilter(log.date)) return sum;
    if (isSpendLog(log)) return sum + log.amount;
    if (isRefundLog(log)) return sum - log.amount;
    return sum;
  }, 0);
  return Math.max(0, total);
}

export function getTodayEarnedPoints(child) {
  const today = todayStr();
  return getNetEarnedPoints(child, date => date === today);
}

export function getPointLedgerBalance(child) {
  return child.pointLogs.reduce((net, log) => {
    if (isEarnLog(log) || isRefundLog(log)) return net + log.amount;
    if (isSpendLog(log) || isRevertEarnLog(log)) return net - log.amount;
    return net;
  }, 0);
}

export function getTaskStatus(task, dateStr){ return task.repeat ? ((task.completions && task.completions[dateStr]) || 'pending') : (task.status || 'pending'); }
function setTaskStatus(task, dateStr, status){
  if(task.repeat){ task.completions = task.completions || {}; task.completions[dateStr] = status; }
  else task.status = status;
}
export const HOMEWORK_FREQUENCIES = {
  daily: '每日',
  weekdays: '工作日',
  weekends: '周末',
  weekly: '每周',
  custom: '自选星期',
  ebbinghaus: '艾宾浩斯'
};
export const EBBINGHAUS_OFFSETS = [0, 1, 2, 4, 7, 15];
export const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

function weekday(date) {
  return new Date(date + 'T00:00:00Z').getUTCDay();
}

function dayDiffUTC(fromDate, toDate) {
  const d1 = new Date(fromDate + 'T00:00:00Z');
  const d2 = new Date(toDate + 'T00:00:00Z');
  return Math.round((d2.getTime() - d1.getTime()) / 86400000);
}

export function taskOccursOn(task, date) {
  if (date < task.date) return false;
  if (!task.repeat) return date === task.date;
  if (task.endDate && date > task.endDate) return false;
  if (task.frequency === 'weekly') return weekday(date) === weekday(task.date);
  if (task.frequency === 'weekdays') return weekday(date) >= 1 && weekday(date) <= 5;
  if (task.frequency === 'weekends') return weekday(date) === 0 || weekday(date) === 6;
  if (task.frequency === 'custom') return Array.isArray(task.weekdays) && task.weekdays.includes(weekday(date));
  if (task.frequency === 'ebbinghaus') return EBBINGHAUS_OFFSETS.includes(dayDiffUTC(task.date, date));
  return true;
}

export function formatTaskScheduleLabel(task) {
  if (task.frequency === 'custom' && Array.isArray(task.weekdays) && task.weekdays.length) {
    const order = [1, 2, 3, 4, 5, 6, 0];
    return '自选 ' + order.filter(d => task.weekdays.includes(d)).map(d => '周' + WEEKDAY_LABELS[d]).join('·');
  }
  return HOMEWORK_FREQUENCIES[task.frequency] || HOMEWORK_FREQUENCIES.daily;
}

export function canChildCompleteOnDate(child, dateStr, today = todayStr()) {
  if (dateStr > today) return false;
  if (dateStr === today) return true;
  return Boolean(child?.preferences?.allowMakeupCheckIn);
}

export function getTaskDuration(task, dateStr) {
  return task.durations?.[dateStr] || 0;
}

export function recordTaskDuration(task, dateStr, minutes) {
  const mins = Math.round(Number(minutes) || 0);
  if (mins <= 0) return 0;
  task.durations ??= {};
  task.durations[dateStr] = (task.durations[dateStr] || 0) + mins;
  return task.durations[dateStr];
}

export function isReadingText(text) {
  return /(朗读|阅读|背诵|读课文|读单词|拼读|跟读|早读|诵读|默读|绘本|古诗|故事|read|reading)/i.test(String(text || ''));
}

export function isReadingTask(task) {
  if (task?.needRecording === true) return true;
  if (task?.needRecording === false) return false;
  return isReadingText((task?.title || '') + ' ' + (task?.detail || ''));
}

export const RECORDING_RETENTION_DAYS = 30;
export const RECORDING_RETENTION_MS = RECORDING_RETENTION_DAYS * 86400000;

function normalizeRecordingList(raw) {
  if (Array.isArray(raw)) return raw.filter(item => item && typeof item === 'object' && item.blobId);
  if (raw && typeof raw === 'object' && raw.blobId) return [raw];
  return [];
}

export function getTaskRecordings(task, dateStr) {
  return normalizeRecordingList(task?.recordings?.[dateStr]);
}

export function getAllTaskRecordingEntries(task) {
  const entries = [];
  for (const [dateStr, val] of Object.entries(task?.recordings || {})) {
    for (const rec of normalizeRecordingList(val)) {
      entries.push({ dateStr, rec });
    }
  }
  return entries;
}

export function getAllTaskRecordings(task) {
  const list = [];
  for (const val of Object.values(task?.recordings || {})) {
    list.push(...normalizeRecordingList(val));
  }
  return list;
}

export function getRecordingTimestamp(rec, dateStr = '') {
  const created = Number(rec?.createdAt) || 0;
  if (created > 0) return created;
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const parsed = new Date(dateStr + 'T23:59:59').getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function isRecordingExpired(rec, dateStr = '', now = Date.now()) {
  if (rec?.audioPurged && rec?.audioPurgedReason === 'expired_30d') return true;
  const ts = getRecordingTimestamp(rec, dateStr);
  return ts > 0 && (now - ts) > RECORDING_RETENTION_MS;
}

export function markRecordingAudioPurged(task, dateStr, blobId, reason = 'expired_30d', now = Date.now()) {
  const raw = task?.recordings?.[dateStr];
  if (!raw || !blobId) return { changed: false, oldRemotePath: '', blobId: blobId || '' };
  const isArr = Array.isArray(raw);
  const list = normalizeRecordingList(raw);
  const idx = list.findIndex(item => item.blobId === blobId);
  if (idx < 0) return { changed: false, oldRemotePath: '', blobId };

  const target = list[idx];
  const oldRemotePath = target.remotePath || '';
  const changed = !target.audioPurged || target.audioPurgedReason !== reason || Boolean(oldRemotePath);
  const updatedItem = {
    ...target,
    audioPurged: true,
    audioPurgedReason: reason,
    audioPurgedAt: Number(target.audioPurgedAt) || now,
    remotePath: ''
  };

  if (isArr) {
    const nextList = raw.map(item => (item && item.blobId === blobId ? updatedItem : item));
    task.recordings[dateStr] = nextList;
  } else {
    task.recordings[dateStr] = updatedItem;
  }

  if (changed) {
    task.updatedAt = Math.max(Number(task.updatedAt) || 0, now);
  }
  return { changed, oldRemotePath, blobId };
}

export function pruneExpiredRecordings(state, now = Date.now()) {
  let changedCount = 0;
  const expiredItems = [];
  const purgedBlobIds = [];
  for (const child of state?.children || []) {
    let childTouched = false;
    for (const task of child?.tasks || []) {
      for (const { dateStr, rec } of getAllTaskRecordingEntries(task)) {
        if (isRecordingExpired(rec, dateStr, now)) {
          if (!rec.audioPurged || rec.remotePath) {
            const res = markRecordingAudioPurged(task, dateStr, rec.blobId, 'expired_30d', now);
            if (res.changed) {
              changedCount += 1;
              childTouched = true;
              expiredItems.push({ blobId: rec.blobId, remotePath: res.oldRemotePath });
            }
          }
          if (rec.audioPurged && rec.blobId) {
            purgedBlobIds.push(rec.blobId);
          } else if (isRecordingExpired(rec, dateStr, now) && rec.blobId) {
            purgedBlobIds.push(rec.blobId);
          }
        } else if (rec?.audioPurged === true && rec.blobId) {
          purgedBlobIds.push(rec.blobId);
        }
      }
    }
    if (childTouched) {
      child.updatedAt = Math.max(Number(child.updatedAt) || 0, now);
    }
  }
  return { changedCount, expiredItems, purgedBlobIds: [...new Set(purgedBlobIds)] };
}

export function getRecordingUnavailableReason(rec, dateStr = '', options = {}) {
  const { cloudConfigured = false, downloadError = '', now = Date.now() } = options;
  if (rec?.audioPurgedReason === 'expired_30d' || isRecordingExpired(rec, dateStr, now)) {
    return { code: 'expired_30d', message: '录音文件已超过 30 天保留期自动清理，仅保留朗读记录（无法放音）', canRetry: false };
  }
  if (rec?.audioPurgedReason === 'cloud_deleted') {
    return { code: 'cloud_deleted', message: '云端录音文件已被清理或不存在，仅保留朗读记录（无法放音）', canRetry: false };
  }
  if (rec?.audioPurged) {
    return { code: 'purged', message: '录音文件已被清理，仅保留朗读记录（无法放音）', canRetry: false };
  }
  if (downloadError) {
    return { code: 'download_failed', message: `云端录音加载失败（${downloadError}），请检查网络后重试`, canRetry: true };
  }
  if (!rec?.remotePath && cloudConfigured) {
    return { code: 'pending_upload', message: '录音尚未从原设备上传到云端，请等待原设备自动同步后再听', canRetry: true };
  }
  if (!rec?.remotePath && !cloudConfigured) {
    return { code: 'local_missing', message: '本机录音文件已被浏览器清理或丢失（未开启云同步，无法放音）', canRetry: false };
  }
  return { code: 'not_cached', message: '本机暂未缓存该录音，点击可立即从云端同步', canRetry: true };
}

export function getTaskRecording(task, dateStr) {
  const list = getTaskRecordings(task, dateStr);
  return list[list.length - 1] || null;
}

export function addTaskRecording(task, dateStr, meta) {
  task.recordings ??= {};
  const list = normalizeRecordingList(task.recordings[dateStr]).map(item => ({ ...item }));
  const idx = list.findIndex(item => item.blobId === meta.blobId);
  if (idx >= 0) list[idx] = { ...meta };
  else list.push({ ...meta });
  task.recordings[dateStr] = list;
  if (task.recordingTombstones) {
    delete task.recordingTombstones[dateStr];
    if (meta?.blobId) delete task.recordingTombstones[meta.blobId];
  }
  task.updatedAt = Date.now();
  return list;
}

export function removeTaskRecording(task, dateStr, blobId) {
  const list = normalizeRecordingList(task?.recordings?.[dateStr]);
  const target = list.find(item => item.blobId === blobId) || null;
  if (!target) return null;
  const remaining = list.filter(item => item.blobId !== blobId);
  if (remaining.length) task.recordings[dateStr] = remaining;
  else if (task.recordings) delete task.recordings[dateStr];
  const recAt = Number(target.createdAt) || 0;
  task.recordingTombstones ??= {};
  task.recordingTombstones[blobId] = Math.max(Date.now(), recAt + 1);
  task.updatedAt = Math.max(Date.now(), recAt + 1);
  return target;
}

export function setTaskRecording(task, dateStr, meta) {
  task.recordings ??= {};
  const prev = getTaskRecording(task, dateStr);
  const previousId = prev?.blobId || '';
  task.recordings[dateStr] = meta;
  if (task.recordingTombstones) {
    delete task.recordingTombstones[dateStr];
    if (meta?.blobId) delete task.recordingTombstones[meta.blobId];
  }
  task.updatedAt = Date.now();
  return previousId;
}

export function clearTaskRecording(task, dateStr) {
  const list = getTaskRecordings(task, dateStr);
  const last = list[list.length - 1] || null;
  const previousId = last?.blobId || '';
  const maxAt = list.reduce((mx, item) => Math.max(mx, Number(item?.createdAt) || 0), 0);
  if (task?.recordings) delete task.recordings[dateStr];
  const stamp = Math.max(Date.now(), maxAt + 1);
  task.recordingTombstones ??= {};
  task.recordingTombstones[dateStr] = stamp;
  for (const item of list) {
    if (item?.blobId) task.recordingTombstones[item.blobId] = stamp;
  }
  task.updatedAt = stamp;
  return previousId;
}

export const PHOTO_MAX_PER_TASK_DAY = 5;

export function isWritingText(text) {
  return /(写|抄|练字|字帖|生字|听写|默写|口算|计算|算术|竖式|应用题|练习|练习册|作业本|试卷|卷子|填空|造句|作文|日记|看图写话|手抄报|画|涂色|描红|书写|笔算|订正|改错|write|writing|copy)/i.test(String(text || ''));
}

export function isWritingTask(task) {
  if (task?.needPhoto === true) return true;
  if (task?.needPhoto === false) return false;
  return isWritingText((task?.title || '') + ' ' + (task?.detail || ''));
}

export function getTaskPhotos(task, dateStr) {
  return normalizeRecordingList(task?.photos?.[dateStr]);
}

export function getAllTaskPhotoEntries(task) {
  const entries = [];
  for (const [dateStr, val] of Object.entries(task?.photos || {})) {
    for (const photo of normalizeRecordingList(val)) {
      entries.push({ dateStr, photo });
    }
  }
  return entries;
}

export function getAllTaskPhotos(task) {
  const list = [];
  for (const val of Object.values(task?.photos || {})) {
    list.push(...normalizeRecordingList(val));
  }
  return list;
}

export function addTaskPhoto(task, dateStr, meta) {
  task.photos ??= {};
  const list = normalizeRecordingList(task.photos[dateStr]).map(item => ({ ...item }));
  const idx = list.findIndex(item => item.blobId === meta.blobId);
  if (idx >= 0) list[idx] = { ...meta };
  else list.push({ ...meta });
  task.photos[dateStr] = list;
  if (task.photoTombstones) {
    delete task.photoTombstones[dateStr];
    if (meta?.blobId) delete task.photoTombstones[meta.blobId];
  }
  task.updatedAt = Date.now();
  return list;
}

export function removeTaskPhoto(task, dateStr, blobId) {
  const list = normalizeRecordingList(task?.photos?.[dateStr]);
  const target = list.find(item => item.blobId === blobId) || null;
  if (!target) return null;
  const remaining = list.filter(item => item.blobId !== blobId);
  if (remaining.length) task.photos[dateStr] = remaining;
  else if (task.photos) delete task.photos[dateStr];
  const photoAt = Number(target.createdAt) || 0;
  task.photoTombstones ??= {};
  task.photoTombstones[blobId] = Math.max(Date.now(), photoAt + 1);
  task.updatedAt = Math.max(Date.now(), photoAt + 1);
  return target;
}

export function clearTaskPhotos(task, dateStr) {
  const list = getTaskPhotos(task, dateStr);
  const last = list[list.length - 1] || null;
  const previousId = last?.blobId || '';
  const maxAt = list.reduce((mx, item) => Math.max(mx, Number(item?.createdAt) || 0), 0);
  if (task?.photos) delete task.photos[dateStr];
  const stamp = Math.max(Date.now(), maxAt + 1);
  task.photoTombstones ??= {};
  task.photoTombstones[dateStr] = stamp;
  for (const item of list) {
    if (item?.blobId) task.photoTombstones[item.blobId] = stamp;
  }
  task.updatedAt = stamp;
  return previousId;
}

export function isPhotoExpired(photo, dateStr = '', now = Date.now()) {
  if (photo?.photoPurged && photo?.photoPurgedReason === 'expired_30d') return true;
  const ts = getRecordingTimestamp(photo, dateStr);
  return ts > 0 && (now - ts) > RECORDING_RETENTION_MS;
}

export function markPhotoPurged(task, dateStr, blobId, reason = 'expired_30d', now = Date.now()) {
  const raw = task?.photos?.[dateStr];
  if (!raw || !blobId) return { changed: false, oldRemotePath: '', blobId: blobId || '' };
  const isArr = Array.isArray(raw);
  const list = normalizeRecordingList(raw);
  const idx = list.findIndex(item => item.blobId === blobId);
  if (idx < 0) return { changed: false, oldRemotePath: '', blobId };

  const target = list[idx];
  const oldRemotePath = target.remotePath || '';
  const changed = !target.photoPurged || target.photoPurgedReason !== reason || Boolean(oldRemotePath);
  const updatedItem = {
    ...target,
    photoPurged: true,
    photoPurgedReason: reason,
    photoPurgedAt: Number(target.photoPurgedAt) || now,
    remotePath: ''
  };

  if (isArr) {
    task.photos[dateStr] = raw.map(item => (item && item.blobId === blobId ? updatedItem : item));
  } else {
    task.photos[dateStr] = updatedItem;
  }

  if (changed) {
    task.updatedAt = Math.max(Number(task.updatedAt) || 0, now);
  }
  return { changed, oldRemotePath, blobId };
}

export function pruneExpiredPhotos(state, now = Date.now()) {
  let changedCount = 0;
  const expiredItems = [];
  const purgedBlobIds = [];
  for (const child of state?.children || []) {
    let childTouched = false;
    for (const task of child?.tasks || []) {
      for (const { dateStr, photo } of getAllTaskPhotoEntries(task)) {
        if (isPhotoExpired(photo, dateStr, now)) {
          if (!photo.photoPurged || photo.remotePath) {
            const res = markPhotoPurged(task, dateStr, photo.blobId, 'expired_30d', now);
            if (res.changed) {
              changedCount += 1;
              childTouched = true;
              expiredItems.push({ blobId: photo.blobId, remotePath: res.oldRemotePath });
            }
          }
          if (photo.blobId) purgedBlobIds.push(photo.blobId);
        } else if (photo?.photoPurged === true && photo.blobId) {
          purgedBlobIds.push(photo.blobId);
        }
      }
    }
    if (childTouched) {
      child.updatedAt = Math.max(Number(child.updatedAt) || 0, now);
    }
  }
  return { changedCount, expiredItems, purgedBlobIds: [...new Set(purgedBlobIds)] };
}

export function getPhotoUnavailableReason(photo, dateStr = '', options = {}) {
  const { cloudConfigured = false, downloadError = '', now = Date.now() } = options;
  if (photo?.photoPurgedReason === 'expired_30d' || isPhotoExpired(photo, dateStr, now)) {
    return { code: 'expired_30d', message: '作业照片已超过 30 天保留期自动清理，仅保留拍照记录（无法查看）', canRetry: false };
  }
  if (photo?.photoPurgedReason === 'cloud_deleted') {
    return { code: 'cloud_deleted', message: '云端作业照片已被清理或不存在，仅保留拍照记录（无法查看）', canRetry: false };
  }
  if (photo?.photoPurged) {
    return { code: 'purged', message: '作业照片已被清理，仅保留拍照记录（无法查看）', canRetry: false };
  }
  if (downloadError) {
    return { code: 'download_failed', message: `云端照片加载失败（${downloadError}），请检查网络后重试`, canRetry: true };
  }
  if (!photo?.remotePath && cloudConfigured) {
    return { code: 'pending_upload', message: '照片尚未从原设备上传到云端，请等待原设备自动同步后再看', canRetry: true };
  }
  if (!photo?.remotePath && !cloudConfigured) {
    return { code: 'local_missing', message: '本机照片文件已被浏览器清理或丢失（未开启云同步，无法查看）', canRetry: false };
  }
  return { code: 'not_cached', message: '本机暂未缓存该照片，点击可立即从云端同步', canRetry: true };
}

export function formatRecordDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function firstTaskDate(schedule) {
  const start = new Date(schedule.date + 'T00:00:00Z');
  if (!Number.isFinite(start.getTime())) return null;
  for (let offset = 0; offset < 7; offset++) {
    const day = start.toISOString().slice(0, 10);
    if (schedule.endDate && day > schedule.endDate) break;
    if (taskOccursOn(schedule, day)) return day;
    start.setUTCDate(start.getUTCDate() + 1);
  }
  return null;
}

export function updateTaskSchedule(task, schedule) {
  if (!task.repeat && task.status === 'done') {
    task.completions ??= {};
    task.completions[task.date] = 'done';
  }
  Object.assign(task, schedule);
}

export function tasksForDate(child, date) {
  return child.tasks.filter(task => taskOccursOn(task, date) || task.completions?.[date] === 'done');
}

export function getTaskAwardedPoints(task, dateStr) {
  return task.awardedPoints?.[dateStr] ?? task.points;
}

export function updateTaskPoints(task, points) {
  if (points === task.points) return;
  // Older records contain completion status only. Capture their awards before changing the configured value.
  const completedDates = task.repeat
    ? Object.keys(task.completions || {}).filter(date => task.completions[date] === 'done')
    : (task.status === 'done' ? [task.date] : []);
  for (const date of completedDates) {
    task.awardedPoints ??= {};
    task.awardedPoints[date] ??= task.points;
  }
  task.points = points;
}

export function splitPointBalance(net) {
  return { balance: Math.max(0, net), shortfall: Math.max(0, -net) };
}

export function recordPointMutation(child, type, amount, reason, icon='⭐', opt={}){
  const abs = Math.abs(Number(amount));
  if (!Number.isFinite(abs)) return false;
  if (!abs) return true;
  const credits = type === 'earn' || type === 'refund';
  if (!credits && ((type !== 'spend' && type !== 'revert_earn') || child.points.balance < abs)) return false;
  const net = child.points.balance - (child.points.shortfall || 0);
  Object.assign(child.points, splitPointBalance(net + (credits ? abs : -abs)));
  const ds = todayStr(0);
  if(type === 'earn'){
    child.points.earned += abs; child.points.today += abs;
  } else if(type === 'spend'){
    child.points.redeemed += abs;
  } else if(type === 'refund'){
    child.points.redeemed = Math.max(0, child.points.redeemed - abs);
  } else if(type === 'revert_earn'){
    child.points.earned = Math.max(0, child.points.earned - abs);
    if(opt.date === ds) child.points.today = Math.max(0, child.points.today - abs);
  }
  const logType = credits ? 'earn' : 'spend';
  child.pointLogs.unshift({ id:uid(), date:ds, ts:nowStamp(), createdAt:Date.now(), type:logType, kind:type, amount:abs, reason, icon });
  return true;
}

export function completeTask(child, taskId, dateStr){
  const t = tasksForDate(child, dateStr).find(x => x.id === taskId);
  if(!t || getTaskStatus(t, dateStr) === 'done') return 0;
  const now = Date.now();
  setTaskStatus(t, dateStr, 'done');
  t.completionMeta ??= {};
  t.completionMeta[dateStr] = { status: 'done', at: now };
  t.updatedAt = now;
  t.awardedPoints ??= {};
  t.awardedPoints[dateStr] = t.points;
  recordPointMutation(child, 'earn', t.points, '完成作业：' + t.title, '✅');
  child.petTreats = (child.petTreats || 0) + 1;
  child.updatedAt = now;
  return t.points;
}

export function uncompleteTask(child, taskId, dateStr){
  const t = tasksForDate(child, dateStr).find(x => x.id === taskId);
  if(!t || getTaskStatus(t, dateStr) !== 'done') return 0;
  const now = Date.now();
  const points = getTaskAwardedPoints(t, dateStr);
  if (!recordPointMutation(child, 'revert_earn', points, '撤销完成：' + t.title, '↩️', { date: dateStr })) return 0;
  setTaskStatus(t, dateStr, 'pending');
  t.completionMeta ??= {};
  t.completionMeta[dateStr] = { status: 'pending', at: now };
  t.updatedAt = now;
  if (t.awardedPoints) delete t.awardedPoints[dateStr];
  child.petTreats = Math.max(0, (child.petTreats || 0) - 1);
  child.updatedAt = now;
  return points;
}
