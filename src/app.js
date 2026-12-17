import { $, calendarIconSvg, esc, nowStamp, pad, photoIconSvg, subjTagClass, todayStr, toast, uid } from "./shared.js";
import { SAMPLE_CN, SAMPLE_EN, SAMPLE_MATH, guessSubjectByText, parseHomeworkText } from "./homework-parser.js";
import { addTaskPhoto, addTaskRecording, canChildCompleteOnDate, clearTaskPhotos, clearTaskRecording, completeTask, firstTaskDate, formatRecordDuration, formatTaskScheduleLabel, getAllTaskPhotos, getAllTaskRecordings, getPhotoUnavailableReason, getRecordingUnavailableReason, getTaskAwardedPoints, getTaskDuration, getTaskPhotos, getTaskRecordings, getTaskStatus, getTodayEarnedPoints, HOMEWORK_FREQUENCIES, isPhotoExpired, isReadingTask, isReadingText, isRecordingExpired, isWritingTask, isWritingText, markPhotoPurged, markRecordingAudioPurged, PHOTO_MAX_PER_TASK_DAY, pruneExpiredRecordings, recordPointMutation, recordTaskDuration, removeTaskPhoto, removeTaskRecording, tasksForDate, uncompleteTask, updateTaskPoints, updateTaskSchedule, WEEKDAY_LABELS } from "./ledger.js";
import { applyDailyPetDecay, awardPetFocusBonus, canAffordPetAction, claimDailyWish, pagePets, performFreePoke, performPetAction, PET_SPECIES, PET_WARDROBE, playPetSound, previewShibaFit, renderFocusPetCompanion, renderPetSVG, setShibaRoomItem, spawnScrubBubble, startPetAdoption, tapHatchEgg, toggleShibaWear, triggerPetAnimation } from "./pets.js";
import { CURRENT_SCHEMA_VERSION, isParentPin, makeDefaultState, makeInitialChild, makeParentAccount, readBackupState, readBackupStateWithMeta, readChildPreferences, SCHOOL_GRADES, schoolGradeValue } from "./model.js";
import { pagePoints } from "./points-view.js";
import { openStorage, requestPersistentStorage, registerOfflineWorker } from "./storage.js";
import { clearCloudSyncConfig, decodeSyncBundle, deleteRecordingFromCloud, encodeSyncBundle, ensurePhotoBlobCached, ensureRecordingBlobCached, isCloudSyncConfigured, loadCloudSyncConfig, performCloudSync, saveCloudSyncConfig, syncAudioAssetsInBackground, testCloudSyncConnection } from "./cloud-sync.js";


function renderAvatarInner(child){
  const img = child && child.avatarImage;
  if(typeof img === 'string' && img.startsWith('data:image/')){
    return `<img class="avatar-img" src="${esc(img)}" alt="${esc(child.name||'avatar')}">`;
  }
  return esc((child && child.avatar) || '👦');
}

function compressAvatarFile(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不支持'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = Math.floor((img.width - minSide) / 2);
        const sy = Math.floor((img.height - minSide) / 2);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function compressHomeworkPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不支持'));
      img.onload = () => {
        const maxSide = 1280;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const finishFromDataUrl = () => {
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          const bin = atob(dataUrl.split(',')[1] || '');
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const blob = new Blob([bytes], { type: 'image/jpeg' });
          resolve({ blob, width, height, mimeType: 'image/jpeg', sizeBytes: blob.size });
        };
        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob(blob => {
            if (blob) resolve({ blob, width, height, mimeType: 'image/jpeg', sizeBytes: blob.size });
            else finishFromDataUrl();
          }, 'image/jpeg', 0.78);
        } else {
          finishFromDataUrl();
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

let S = null;
let storage;
let snapshots = [];
let migrationBackups = [];
let currentRevision = 0;
let saveChain = Promise.resolve(true);
let swRegistration = null;
let updateAvailable = false;
let applyingAppUpdate = false;
const appBuildLabel = document.querySelector('meta[name=app-build]')?.content.slice(0, 7);
let rescueRecord = null;
let pendingImport = null;
let replacingState = false;
let expandedDetails = {};
let timerState = { seconds: 1500, running: false, round: 1 };
let timerHandle = null;
let focusTaskId = '';
let lotteryTimeout = null;
let settingsSection = '';
let preferencesChildId = '';
let petUiState = { bathScrubActive: false, bathScrubCount: 0, lampOn: null, sleeping: false, adoptionDrafts: new Map() };
let petDecayTimer = null;
let lastScrubPoint = null;
const CLOUD_SYNC_LOGS_KEY = 'chandler26-ipad-motivation-pwa:cloud-sync-logs';
let cloudSyncCfg = loadCloudSyncConfig();
let cloudSyncStatus = isCloudSyncConfigured(cloudSyncCfg) ? 'idle' : 'off';
let cloudSyncError = '';
let syncPassVisible = false;
let syncDebounceTimer = null;
let syncInFlight = false;
let activeSyncPromise = null;
let applyingCloudMerge = false;
let audioSyncInFlight = false;
let audioSyncRerunQueued = false;
let activeRecordModal = null;
let recordModalTokenSeq = 0;
let activePhotoModal = null;
let photoModalTokenSeq = 0;
let dpState = null;

function loadCloudSyncLogs() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const parsed = JSON.parse(localStorage.getItem(CLOUD_SYNC_LOGS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
  } catch {
    return [];
  }
}

let cloudSyncLogs = loadCloudSyncLogs();

function appendCloudSyncLog(entry) {
  cloudSyncLogs = [{
    at: nowStamp(),
    ok: Boolean(entry?.ok),
    version: Number(entry?.version || 0),
    detail: String(entry?.detail || '')
  }, ...cloudSyncLogs].slice(0, 10);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CLOUD_SYNC_LOGS_KEY, JSON.stringify(cloudSyncLogs));
    }
  } catch {}
}

function maskCloudKey(key) {
  const k = String(key || '').trim();
  if (!k) return '';
  if (k.length <= 12) return '••••••••';
  return `${k.slice(0, 6)}••••••${k.slice(-5)}`;
}

async function copyPlainText(text) {
  const value = String(text || '');
  if (!value) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

const wideViewport = matchMedia('(min-width: 900px)');
const appFrame = $('#appFrame');

function syncViewportLayout() {
  const portrait = !wideViewport.matches;
  appFrame.classList.toggle('is-portrait', portrait);
  appFrame.classList.toggle('is-landscape', !portrait);
}
wideViewport.addEventListener('change', syncViewportLayout);
syncViewportLayout();

function resetFocusTimer(child, keepTask = false) {
  clearInterval(timerHandle);
  timerHandle = null;
  timerState = { seconds: child.focusConfig.minutes * 60, running: false, round: 1 };
  if (!keepTask) focusTaskId = '';
}

function downloadJsonFile(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showStaleRevisionModal() {
  openModal('⚠️ 数据同步提醒', `
    <div class="warn-box" style="margin-bottom:14px">
      检测到本机另一个页面已保存更新的数据。为避免旧页面覆盖新记录，当前写入已暂停。
    </div>
    <div class="btn-row">
      <button class="btn btn-pri" data-a="reloadapp">刷新同步最新数据</button>
    </div>
  `);
}

function saveSnapshotEntry(state, list, label, kind) {
  return [{
    id: 'snap_' + uid(),
    day: todayStr(),
    kind,
    label,
    createdAt: nowStamp(),
    data: JSON.stringify(state)
  }, ...list].slice(0, 14);
}

function saveState() {
  const task = async () => {
    const day = todayStr();
    const serialized = JSON.stringify(S);
    if (!snapshots.some(entry => entry.day === day && entry.kind === 'daily') &&
        (!snapshots.length || snapshots[0].data !== serialized)) {
      snapshots = saveSnapshotEntry(S, snapshots, `每日自动快照 (${day})`, 'daily');
    }
    try {
      const nextRev = await storage.save({ state: S, snapshots }, currentRevision);
      if (Number.isInteger(nextRev)) currentRevision = nextRev;
      if (!applyingCloudMerge) scheduleCloudSync();
      return true;
    } catch (error) {
      if (error?.message === 'STALE_REVISION') {
        showStaleRevisionModal();
        return false;
      }
      console.error('Could not save workspace', error);
      toast('本机保存失败，请导出备份后重试');
      return false;
    }
  };
  saveChain = saveChain.then(task, task);
  return saveChain;
}

function scheduleCloudSync() {
  if (!isCloudSyncConfigured(cloudSyncCfg)) return;
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => {
    runCloudSync(false);
  }, 1400);
}

async function runCloudSync(manual = false) {
  if (!S || !isCloudSyncConfigured(cloudSyncCfg)) return false;
  if (syncInFlight && activeSyncPromise) {
    if (!manual) return false;
    await activeSyncPromise.catch(() => {});
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    cloudSyncStatus = 'offline';
    if (manual) toast('当前离线，恢复联网后会自动同步');
    render();
    return false;
  }
  syncInFlight = true;
  cloudSyncStatus = 'syncing';
  cloudSyncError = '';
  if (manual) render();
  const job = (async () => {
    try {
      const res = await performCloudSync({
        config: cloudSyncCfg,
        getLocalState: () => S,
        applyMergedState: async mergedState => {
          applyingCloudMerge = true;
          S = mergedState;
          S.children.forEach(child => applyDailyPetDecay(child,todayStr()));
          try { await saveState(); } finally { applyingCloudMerge = false; }
        },
        storage
      });
      if (res?.config) {
        cloudSyncCfg = res.config;
        storage?.saveCloudConfig?.(cloudSyncCfg).catch(() => {});
      }
      cloudSyncStatus = 'synced';
      appendCloudSyncLog({
        ok: true,
        version: res?.serverVersion || cloudSyncCfg?.serverVersion || 0,
        detail: res?.uploadedAudioCount
          ? `同步成功 · 上传 ${res.uploadedAudioCount} 段录音`
          : (res?.changed ? '同步成功 · 已合并更新' : '同步成功 · 已是最新')
      });
      render();
      if (manual) {
        toast(res?.uploadedAudioCount ? `云同步完成，已上传 ${res.uploadedAudioCount} 条录音` : '云同步完成');
      }
      void triggerBackgroundAudioSync();
      return true;
    } catch (error) {
      cloudSyncStatus = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error';
      cloudSyncError = error?.message || '同步失败';
      appendCloudSyncLog({
        ok: false,
        version: cloudSyncCfg?.serverVersion || 0,
        detail: cloudSyncError
      });
      render();
      if (manual) toast('同步失败：' + cloudSyncError);
      return false;
    } finally {
      syncInFlight = false;
      if (activeSyncPromise === job) activeSyncPromise = null;
    }
  })();
  activeSyncPromise = job;
  return job;
}

async function triggerBackgroundAudioSync(options = {}) {
  if (!S || !storage) return { expiredCount: 0, uploadedCount: 0, prefetchedCount: 0, purgedRemoteCount: 0 };
  if (audioSyncInFlight) {
    audioSyncRerunQueued = true;
    return null;
  }
  audioSyncInFlight = true;
  try {
    const res = await syncAudioAssetsInBackground({
      config: cloudSyncCfg,
      getLocalState: () => S,
      applyAudioStateMutation: async ({ needsCloudSync } = {}) => {
        await saveState();
        render();
        if (needsCloudSync && isCloudSyncConfigured(cloudSyncCfg)) {
          scheduleCloudSync();
        }
      },
      storage,
      onClipUpdate: (blobId, status, media) => {
        refreshOpenRecordModalSlot(blobId, status, media);
        refreshOpenPhotoModalSlot(blobId, status, media);
      },
      ...options
    });
    if (res && (res.uploadedCount > 0 || res.prefetchedCount > 0 || res.expiredCount > 0 || res.purgedRemoteCount > 0)) {
      const parts = [];
      if (res.uploadedCount > 0) parts.push(`上传 ${res.uploadedCount}`);
      if (res.prefetchedCount > 0) parts.push(`缓存 ${res.prefetchedCount}`);
      if (res.expiredCount > 0) parts.push(`清理过期 ${res.expiredCount}`);
      if (res.purgedRemoteCount > 0) parts.push(`云端已删 ${res.purgedRemoteCount}`);
      appendCloudSyncLog({
        ok: true,
        version: cloudSyncCfg?.serverVersion || 0,
        detail: `音频后台同步 · ${parts.join(' / ')}`
      });
    }
    return res;
  } catch {
    return null;
  } finally {
    audioSyncInFlight = false;
    if (audioSyncRerunQueued) {
      audioSyncRerunQueued = false;
      setTimeout(() => { void triggerBackgroundAudioSync(); }, 250);
    }
  }
}

async function saveParentUpdate(changes, message) {
  const previous = S;
  replacingState = true;
  S = { ...S, ...changes };
  try {
    if (await saveState()) {
      closeModal();
      render();
      toast(message);
    } else {
      S = previous;
    }
  } finally {
    replacingState = false;
  }
}

async function replaceState(next, label, message) {
  replacingState = true;
  const nextSnapshots = saveSnapshotEntry(S, snapshots, label, 'rollback');
  try {
    const nextRev = await storage.save({ state: next, snapshots: nextSnapshots }, currentRevision);
    if (Number.isInteger(nextRev)) currentRevision = nextRev;
    S = next;
    snapshots = nextSnapshots;
    resetFocusTimer(activeChild());
    expandedDetails = {};
    closeModal();
    render();
    toast(message);
  } catch (error) {
    if (error?.message === 'STALE_REVISION') {
      showStaleRevisionModal();
      return;
    }
    console.error('Could not replace workspace', error);
    toast('本机保存失败，当前资料保留');
  } finally {
    replacingState = false;
  }
}

function activeChild(){ return S.children.find(c => c.id === S.activeChildId) || S.children[0]; }
function activeParent(){ return S.parents.find(parent => parent.id === S.activeParentId) || S.parents[0]; }
function monthCompletedDays(child){
  const now = new Date();
  const prefix = todayStr().slice(0, 8);
  let cnt = 0;
  const days = now.getDate();
  for(let i=1; i<=days; i++){
    const ds = prefix + pad(i);
    const list = tasksForDate(child, ds);
    if(list.length && list.every(t => getTaskStatus(t, ds) === 'done')) cnt++;
  }
  return cnt;
}

function habitStreak(h){
  let n = 0; const d = new Date();
  for(let i=0; i<365; i++){
    const ds = d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
    if(h.dates.includes(ds)){ n++; d.setDate(d.getDate()-1); }
    else if(i === 0){ d.setDate(d.getDate()-1); }
    else break;
  }
  return n;
}

function speakText(text){
  if(!('speechSynthesis' in window)){ toast('当前浏览器不支持语音读题'); return; }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.rate = S.settings.ttsRate || 0.95;
  window.speechSynthesis.speak(u);
  toast('🔊 正在朗读');
}

/* ===== 通用组件 ===== */
function renderCalendarCard(expanded, toggleAction, dayStatusFn){
  const first = new Date(S.year, S.month, 1).getDay();
  const days = new Date(S.year, S.month+1, 0).getDate();
  const off = (first + 6) % 7;
  const today = todayStr();
  const badgeFor = ds => {
    const status = dayStatusFn(ds);
    if (typeof status === 'number') {
      return status ? `<span class="cal-badge ${ds > today ? 'future' : ''}">${status}</span>` : '';
    }
    if (!status || !status.total) return '';
    if (status.pending === 0) return '<span class="cal-badge done">✓</span>';
    return `<span class="cal-badge ${ds > today ? 'future' : ''}">${status.pending}</span>`;
  };
  let cells = '';
  if(expanded){
    for(let i=0;i<off;i++) cells += '<div></div>';
    for(let i=1;i<=days;i++){
      const ds = S.year+'-'+pad(S.month+1)+'-'+pad(i);
      cells += `<div class="cal-day ${ds===today?'is-today':''} ${ds===S.date?'sel':''}" data-a="pickdate" data-v="${ds}">${i}${badgeFor(ds)}</div>`;
    }
  } else {
    let baseDay = 1;
    if(S.date.slice(0,8) === S.year+'-'+pad(S.month+1)+'-') baseDay = parseInt(S.date.slice(8,10),10) || 1;
    const base = new Date(S.year, S.month, baseDay);
    const wd = (base.getDay() + 6) % 7;
    const monday = new Date(S.year, S.month, baseDay - wd);
    for(let k=0; k<7; k++){
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate()+k);
      const ds = d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
      cells += `<div class="cal-day ${ds===today?'is-today':''} ${ds===S.date?'sel':''} ${d.getMonth()!==S.month?'dim':''}" data-a="pickdate" data-v="${ds}">${d.getDate()}${badgeFor(ds)}</div>`;
    }
  }
  const head = expanded
    ? `<div class="cal-head"><div class="cal-nav"><button class="cal-ico-btn" data-a="prem">‹</button><span>${S.year}年${S.month+1}月</span><button class="cal-ico-btn" data-a="nxtm">›</button></div><button class="cal-help" data-a="calhelp" aria-label="日历图例">?</button></div>`
    : `<div class="cal-head"><span></span><span>${S.year}年${S.month+1}月</span><button class="cal-help" data-a="calhelp" aria-label="日历图例">?</button></div>`;
  return `<div class="card">${head}<div class="cal-grid">${['一','二','三','四','五','六','日'].map(w=>`<div class="cal-wd">${w}</div>`).join('')}${cells}</div><div class="cal-toggle" data-a="${toggleAction}">${expanded?'收起日历 ⌃':'展开完整日历 ⌄'}</div></div>`;
}

function taskListHTML(child, list, dateStr, options = {}){
  if(!list.length){
    return `<div class="empty"><div class="ei">📖</div><p>${esc(options.emptyText || `暂无${S.subjectFilter==='全部'?'':S.subjectFilter}作业`)}</p></div>`;
  }
  const isParent = S.role === 'parent';
  const canComplete = !isParent;
  const mayComplete = canChildCompleteOnDate(child, dateStr);
  const today = todayStr();
  return list.map((t, idx) => {
    const st = getTaskStatus(t, dateStr);
    const isDone = st === 'done';
    const points = isDone ? getTaskAwardedPoints(t, dateStr) : t.points;
    const dur = getTaskDuration(t, dateStr);
    let right = '';
    if(!isDone && canComplete){
      right = mayComplete
        ? `<button class="btn btn-pri btn-sm" data-a="complete" data-v="${t.id}">完成</button>`
        : `<span class="tag gray">${dateStr > today ? '未到日期' : '未开启补卡'}</span>`;
    } else if(isDone) {
      right = `<span class="tag g">+${points}</span>`;
    }
    if(options.focusList && !isDone){
      right += `<button class="btn ${focusTaskId === t.id ? 'btn-pri' : 'btn-gho'} btn-sm" data-a="pickfocustask" data-v="${t.id}">${focusTaskId === t.id ? '🍅 专注中' : '🍅 专注'}</button>`;
    }
    if(isParent && !options.focusList && !isDone){
      right += `<button class="btn btn-gho btn-sm" data-a="edittask" data-v="${t.id}" aria-label="编辑作业" title="编辑">✎</button><button class="btn btn-gray btn-sm" data-a="deltask" data-v="${t.id}" aria-label="删除作业" title="删除">✕</button>`;
    }

    const openDetail = !!expandedDetails[t.id];
    const hasDetail = !!(t.detail && t.detail.trim());
    const recs = getTaskRecordings(t, dateStr);
    const totalRecSec = recs.reduce((sum, item) => sum + (Number(item.durationSec) || 0), 0);
    const allPurged = recs.length > 0 && recs.every(item => item.audioPurged || isRecordingExpired(item, dateStr));
    const recLabel = allPurged
      ? (recs.length > 1
        ? `🎧 已录音·已清理 (${recs.length}段 · ${formatRecordDuration(totalRecSec)})`
        : `🎧 已录音·已清理 ${formatRecordDuration(recs[0].durationSec)}`)
      : (recs.length > 1
        ? `🎧 听录音 (${recs.length}段 · ${formatRecordDuration(totalRecSec)})`
        : (recs.length === 1 ? `🎧 听录音 ${formatRecordDuration(recs[0].durationSec)}` : '🎙️ 录音'));
    const showRec = recs.length > 0 || isReadingTask(t);
    const photos = getTaskPhotos(t, dateStr);
    const allPhotosPurged = photos.length > 0 && photos.every(item => item.photoPurged || isPhotoExpired(item, dateStr));
    const showPhoto = photos.length > 0 || isWritingTask(t);
    const photoLabel = allPhotosPurged
      ? `${photoIconSvg(13)}<span>已清理</span>`
      : (photos.length ? `${photoIconSvg(13)}<span>${photos.length}</span>` : photoIconSvg(14));
    const photoAria = allPhotosPurged
      ? `查看作业照片状态（${photos.length}张已清理）`
      : (photos.length ? `查看作业照片（${photos.length}张）` : '作业拍照');
    const canUncomplete = isDone && (isParent || mayComplete);
    return `<div class="task-item">
      <div class="task-row">
        ${!isDone && canComplete && mayComplete
          ? `<button class="chk" data-a="complete" data-v="${t.id}" aria-label="完成作业"></button>`
          : (canUncomplete
            ? `<button class="chk done" data-a="uncomplete" data-v="${t.id}" aria-label="取消完成" title="点击取消完成">✓</button>`
            : `<span class="chk ${isDone?'done':''}" role="img" aria-label="${isDone?'已完成':'未完成'}">${isDone?'✓':''}</span>`)}
        <div class="task-body">
          <div class="task-title ${isDone?'finished':''}">${idx+1}. ${esc(t.title)}</div>
          <div class="task-meta">
            <span class="tag ${subjTagClass(t.subject)}">${esc(t.subject)}</span>
            <span>+${points} 分</span>
            ${dur ? `<span class="tag gray">⏱ ${dur}分钟</span>` : ''}
            ${t.repeat && (t.endDate !== t.date || t.frequency !== 'daily')
              ? `<button class="tag b task-frequency" data-a="taskscheduleinfo" data-v="${t.id}" aria-label="查看作业排期">${esc(formatTaskScheduleLabel(t))}</button>` : ''}
            ${t.read?`<button class="read-btn" data-a="readtask" data-v="${t.id}">📖 读题</button>`:''}
            ${showRec?`<button class="rec-btn ${allPurged?'rec-purged':(recs.length?'has-rec':'')}" data-a="openrecordmodal" data-v="${esc(t.id)}" data-date="${esc(dateStr)}">${recLabel}</button>`:''}
            ${showPhoto?`<button class="photo-btn ${allPhotosPurged?'rec-purged':(photos.length?'has-photo':'')}" data-a="openphotomodal" data-v="${esc(t.id)}" data-date="${esc(dateStr)}" aria-label="${esc(photoAria)}" title="${esc(photoAria)}">${photoLabel}</button>`:''}
            ${hasDetail?`<button class="detail-btn" data-a="toggledetail" data-v="${t.id}">${openDetail?'收起详情 ⌃':'展开详情 ⌄'}</button>`:''}
          </div>
        </div>
        <div class="task-right">${right}</div>
      </div>
      ${hasDetail && openDetail ? `<div class="task-detail">${esc(t.detail)}</div>` : ''}
    </div>`;
  }).join('');
}

/* ===== 5 核心页面 + 设置 ===== */
function pageHome(child){
  const isParent = S.role === 'parent';
  const dayAll = tasksForDate(child, S.date);
  const filtered = S.subjectFilter === '全部' ? dayAll : dayAll.filter(t => t.subject === S.subjectFilter);
  const doneCnt = dayAll.filter(t => getTaskStatus(t, S.date) === 'done').length;
  const pct = dayAll.length ? Math.round(doneCnt / dayAll.length * 100) : 0;

  const portraitBar = `<div class="portrait-child-bar" data-a="openchildpicker">
    <div class="pcb-left">
      <div class="avatar-wrap">
        <div class="avatar">${renderAvatarInner(child)}</div>
        <span class="mode-pill ${isParent?'':'child'}">${isParent?'家长模式':'宝贝模式'}</span>
      </div>
      <div>
        <div style="font-size:15px;font-weight:800">${esc(child.name)} <span style="color:#BBB;font-weight:400">›</span></div>
        <div style="font-size:11px;color:var(--sub)">${esc(child.grade)} · 本月完成 ${monthCompletedDays(child)} 天</div>
      </div>
    </div>
    ${isParent
      ? `<button type="button" class="pcb-right pcb-pts-btn" data-a="openmanualpts" title="点击增减可用积分"><span>可用积分 <b>${child.points.balance}</b> ✎</span></button>`
      : `<div class="pcb-right"><span>可用积分 <b>${child.points.balance}</b></span></div>`}
  </div>`;

  const cal = renderCalendarCard(S.calExpanded, 'togglecal', ds => {
    const list = tasksForDate(child, ds);
    const done = list.filter(t => getTaskStatus(t, ds) === 'done').length;
    return { total: list.length, done, pending: list.length - done };
  });

  const taskCard = `<div class="card">
    <div class="card-h">
      <h2>${Number(S.date.slice(5,7))}月${Number(S.date.slice(8,10))}日作业 <span style="font-size:12px;color:var(--sub);font-weight:500">(${doneCnt}/${dayAll.length})</span></h2>
      <div class="card-actions">
        ${isParent ? `<button class="btn btn-pri btn-sm" data-a="openarrange">＋ 布置作业</button>` : ''}
      </div>
    </div>
    <div class="thin-pbar"><i style="width:${pct}%"></i></div>
    <div class="chips">
      ${['全部', ...child.subjects].map(s => {
        const subTasks = s === '全部' ? dayAll : dayAll.filter(t => t.subject === s);
        const subPending = subTasks.filter(t => getTaskStatus(t, S.date) !== 'done').length;
        const badge = s !== '全部'
          ? (subPending > 0 ? `<span class="chip-badge">${subPending}</span>` : (subTasks.length > 0 ? '<span class="chip-badge done">✓</span>' : ''))
          : '';
        return `<button class="chip ${S.subjectFilter===s?'on':''}" data-a="subfilter" data-v="${esc(s)}">${esc(s)}${badge}</button>`;
      }).join('')}
      ${isParent?'<button class="chip-add" data-a="openaddsubj" title="科目管理" aria-label="科目管理">＋</button>':''}
    </div>
    ${taskListHTML(child, filtered, S.date)}
  </div>`;

  return `${portraitBar}${cal}${taskCard}`;
}

function pageHabit(child){
  const today = todayStr();
  const cal = renderCalendarCard(S.habitCalExpanded, 'togglehabitcal', ds => {
    const total = child.habits.length;
    const done = child.habits.filter(h => h.dates.includes(ds)).length;
    if (!total || (ds > today && done === 0)) return { total: 0, done: 0, pending: 0 };
    return { total, done, pending: Math.max(0, total - done) };
  });
  const done = child.habits.filter(h => h.dates.includes(S.date)).length;
  const mayCheck = S.role === 'parent' ? S.date <= today : canChildCompleteOnDate(child, S.date, today);
  const listCard = `<div class="card">
    <div class="card-h">
      <h2>习惯打卡（${S.date.slice(5)} · ${done}/${child.habits.length}）</h2>
      ${S.role==='parent'?'<button class="btn btn-gho btn-sm" data-a="openhabit">＋ 添加习惯</button>':''}
    </div>
    ${child.habits.length ? child.habits.map(h => {
      const checked = h.dates.includes(S.date);
      return `<div class="habit-item">
        <div class="habit-ic">${h.emoji}</div>
        <div class="habit-main">
          <div class="habit-name">${esc(h.name)}</div>
          <div class="habit-sub">+${h.points} 积分 · 连续坚持 ${habitStreak(h)} 天</div>
        </div>
        <button class="btn btn-sm ${checked?'btn-green':'btn-pri'}" data-a="checkhabit" data-v="${h.id}" ${mayCheck?'':'disabled'}>${checked?'✓ 已打卡':'打卡'}</button>
        ${S.role==='parent'?`<button class="btn btn-gray btn-sm" data-a="delhabit" data-v="${h.id}">删</button>`:''}
      </div>`;
    }).join('') : '<div class="empty"><div class="ei">✅</div><p>暂无习惯</p></div>'}
  </div>`;
  return `<div class="grid-asymm"><div>${cal}</div><div>${listCard}</div></div>`;
}

function pageFocus(child){
  const totalSec = (child.focusConfig.minutes || 25) * 60;
  const ratio = Math.max(0, Math.min(1, timerState.seconds / totalSec));
  const circ = 640.9;
  const offset = circ * (1 - ratio);
  const dayTasks = tasksForDate(child, S.date);
  if (focusTaskId && !dayTasks.some(t => t.id === focusTaskId)) focusTaskId = '';
  const linkedTask = focusTaskId ? dayTasks.find(t => t.id === focusTaskId) : null;
  const doneCnt = dayTasks.filter(t => getTaskStatus(t, S.date) === 'done').length;
  const elapsedMin = Math.floor((totalSec - timerState.seconds) / 60);
  const pickedSubjs = S.focusPickedSubjects.filter(s => child.subjects.includes(s));
  const subjectTasks = pickedSubjs.length ? dayTasks.filter(t => pickedSubjs.includes(t.subject)) : dayTasks;

  const left = `<div class="focus-wrap">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <span style="font-size:13px;font-weight:700;color:#8D5524">每轮奖励 +${child.focusConfig.rewardPoints} 积分</span>
      ${S.role === 'parent' ? '<button class="link-btn" data-a="openfocuscfg">⚙️ 设置番茄专注</button>' : ''}
    </div>
    <div class="ring">
      <svg viewBox="0 0 236 236" width="236" height="236">
        <circle cx="118" cy="118" r="102" fill="none" stroke="#FFE9C6" stroke-width="14"/>
        <circle id="tCircle" cx="118" cy="118" r="102" fill="none" stroke="#FF9500" stroke-width="14" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 118 118)" style="transition:stroke-dashoffset .4s"/>
      </svg>
      <div class="ring-txt">
        <div class="t" id="tTime">${pad(Math.floor(timerState.seconds/60))}:${pad(timerState.seconds%60)}</div>
        <div class="s" id="tState">${timerState.running?'专注中':(timerState.seconds<totalSec?'已暂停':'待开始')}</div>
      </div>
    </div>
    <div style="font-size:16px;font-weight:700;color:#E67E00">第 ${timerState.round} / ${child.focusConfig.totalRounds} 轮</div>
    <div style="font-size:12px;color:#8D6E63;margin:4px 0 12px">累计完成 ${child.focusStats.rounds} 轮 · ${child.focusStats.minutes} 分钟</div>
    ${renderFocusPetCompanion(child, timerState.running ? 'active' : timerState.completed ? 'done' : timerState.seconds < totalSec ? 'paused' : 'ready')}
    ${linkedTask ? `<div class="focus-task-bar">
      <span class="tag ${subjTagClass(linkedTask.subject)}">${esc(linkedTask.subject)}</span>
      <span style="flex:1;text-align:left;font-size:13px;font-weight:700;overflow-wrap:anywhere">${esc(linkedTask.title)}</span>
      ${elapsedMin >= 1 ? `<button class="btn btn-gho btn-sm" data-a="recordfocusduration">⏱ 记入 ${elapsedMin} 分钟</button>` : ''}
      <button class="btn btn-gray btn-sm" data-a="pickfocustask" data-v="${esc(linkedTask.id)}" title="取消关联">✕</button>
    </div>` : ''}
    <div class="btn-row">
      <button class="btn btn-pri" data-a="toggletimer">${timerState.running?'⏸ 暂停':'▷ 开始'}</button>
      <button class="btn btn-gho" data-a="resettimer">↺ 重置</button>
    </div>
  </div>`;

  const right = `<div class="card">
    <div class="card-h">
      <div><h2>当日任务 (${doneCnt}/${dayTasks.length})</h2></div>
      <div class="seg2" style="width:166px">
        <button class="${S.focusLinkMode==='subject'?'on':''}" data-a="focusmode" data-v="subject">按科目</button>
        <button class="${S.focusLinkMode==='list'?'on':''}" data-a="focusmode" data-v="list">清单</button>
      </div>
    </div>
    ${S.focusLinkMode==='subject'
      ? `<div class="chips">${child.subjects.map(s=>`<button class="chip ${S.focusPickedSubjects.includes(s)?'on':''}" data-a="focuspicksubj" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
         ${taskListHTML(child, subjectTasks, S.date, { focusList: true, emptyText: pickedSubjs.length ? '所选科目今日暂无作业' : '今日暂无作业' })}`
      : taskListHTML(child, dayTasks, S.date, { focusList: true, emptyText: '今日暂无作业' })}
  </div>`;

  return `<div class="grid-2">${left}<div>${right}</div></div>`;
}

function pageAccountMode() {
  const isP = S.role === 'parent';
  return `<div class="card">
    <div class="card-h"><h2>当前模式</h2></div>
    <div class="settings-current"><strong>${isP ? '👩 家长模式' : '🧒 宝贝模式'}</strong>
      <span>${isP ? esc(activeParent().name) : '完成作业、查看积分和兑换奖励'}</span></div>
    <div class="settings-mode-actions">
      <button class="btn ${isP?'btn-pri':'btn-gho'}" aria-pressed="${isP}" data-a="switchrole" data-v="parent">👩 家长模式</button>
      <button class="btn ${!isP?'btn-pri':'btn-gho'}" aria-pressed="${!isP}" data-a="switchrole" data-v="child">🧒 宝贝模式</button>
    </div>
  </div>
  <div class="card">
    <div class="card-h"><h2>密码设置</h2></div>
    ${isP ? '<button class="grp-item settings-entry" data-a="openpwd"><span class="gt">修改家长密码</span><span class="gv" aria-hidden="true">›</span></button>' : ''}
    <p class="settings-note">切换到家长账号需要该账号的密码。</p>
  </div>`;
}

function pagePreferences() {
  const child = preferenceChild();
  const prefs = child.preferences;
  const editable = S.role === 'parent';
  return `<div class="card">
    <div class="card-h"><h2>宝贝偏好</h2>${editable ? '' : '<span class="settings-note">仅查看</span>'}</div>
    <div class="chips settings-children" role="group" aria-label="选择宝贝">
      ${S.children.map(item => `<button class="chip ${item.id === child.id ? 'on' : ''}" data-a="preferenceschild" data-v="${esc(item.id)}" aria-pressed="${item.id === child.id}">${esc(item.name)}</button>`).join('')}
    </div>
    <fieldset id="preferencesFields" ${editable ? '' : 'disabled'}>
      <label class="preferences-row">任务默认积分 <span><input id="prefPoints" type="number" min="1" max="100" step="1" value="${prefs.homeworkPoints}"> 分</span></label>
      <label class="preferences-row">宠物领养积分 <span><input id="prefPetPoints" type="number" min="0" max="99999" step="1" value="${prefs.petAdoptionPoints}"> 分</span></label>
      <label class="preferences-row">允许宝贝补打历史作业 <input id="prefMakeup" type="checkbox" ${prefs.allowMakeupCheckIn ? 'checked' : ''}></label>
      ${editable ? '<div class="btn-row"><button class="btn btn-pri" data-a="savepreferences">保存偏好</button></div>' : ''}
    </fieldset>
  </div>`;
}

function preferenceChild() {
  return S.children.find(child => child.id === preferencesChildId) || activeChild();
}

function pageCloudSync() {
  const configured = isCloudSyncConfigured(cloudSyncCfg);
  if (!configured) {
    return `<div class="card">
      <div class="card-h">
        <h2>☁️ 家庭云同步</h2>
        <span class="tag gray">未连接</span>
      </div>
      <div class="empty" style="padding:20px 12px 16px">
        <div class="ei">☁️</div>
        <p>连接 Supabase 免费云端后，iPad 与家人手机可自动合并作业、积分与朗读录音。</p>
      </div>
      <div class="btn-row" style="justify-content:center">
        <button class="btn btn-pri" data-a="opensynccfgmodal">＋ 配置云同步</button>
        <button class="btn btn-gho" data-a="pastesyncbundle">📥 粘贴绑定码</button>
      </div>
    </div>`;
  }

  const badgeClass = cloudSyncStatus === 'error'
    ? 'gray'
    : (cloudSyncStatus === 'syncing' ? 'b' : (cloudSyncStatus === 'offline' ? 'gray' : 'g'));
  const statusText = cloudSyncStatus === 'syncing'
    ? '同步中…'
    : (cloudSyncStatus === 'offline'
      ? '离线等待联网'
      : (cloudSyncStatus === 'error' ? '同步异常' : '已连接'));

  const logsHtml = cloudSyncLogs.length
    ? cloudSyncLogs.map(log => `<div class="sync-log-row">
        <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1">
          <span>${log.ok ? '✅' : '⚠️'}</span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:${log.ok ? 'var(--txt)' : '#C62828'}">${esc(log.detail || (log.ok ? '同步完成' : '同步失败'))}</span>
          ${log.version ? `<span class="tag gray">v${log.version}</span>` : ''}
        </div>
        <span style="color:var(--muted);flex-shrink:0">${esc(log.at || '')}</span>
      </div>`).join('')
    : '<div class="empty" style="padding:18px"><p>暂无同步记录</p></div>';

  return `<div class="card">
    <div class="card-h">
      <div style="display:flex;align-items:center;gap:8px">
        <h2>☁️ 家庭云同步</h2>
        <span class="tag ${badgeClass}">${statusText}</span>
      </div>
      <button class="btn btn-pri btn-sm" data-a="syncnow">🔄 立即同步</button>
    </div>
    ${cloudSyncStatus === 'error' && cloudSyncError ? `<div class="warn-box" style="margin-bottom:12px;background:#FFF5F5;border-color:#FECACA;color:#C62828">${esc(cloudSyncError)}</div>` : ''}
    <div class="sync-info-list">
      <div class="sync-info-row">
        <span class="sync-info-k">云端地址</span>
        <div class="sync-info-v"><span class="sync-mono">${esc(cloudSyncCfg.url)}</span></div>
      </div>
      <div class="sync-info-row">
        <span class="sync-info-k">Anon Key</span>
        <div class="sync-info-v">
          <span class="sync-mono">${esc(maskCloudKey(cloudSyncCfg.anonKey))}</span>
          <span class="tag gray">已隐藏</span>
        </div>
      </div>
      <div class="sync-info-row">
        <span class="sync-info-k">家庭口令</span>
        <div class="sync-info-v">
          <span class="sync-mono">${syncPassVisible ? esc(cloudSyncCfg.familyKey) : '••••••••'}</span>
          <button type="button" class="btn btn-gray btn-sm" data-a="togglesyncpass" aria-label="${syncPassVisible ? '隐藏口令' : '显示口令'}">${syncPassVisible ? '🙈' : '👁'}</button>
          <button type="button" class="btn btn-gho btn-sm" data-a="copyfamilykey">📋 复制</button>
        </div>
      </div>
      <div class="sync-info-row">
        <span class="sync-info-k">版本与时间</span>
        <div class="sync-info-v">
          <span style="font-size:12px;color:var(--sub)">v${cloudSyncCfg.serverVersion || 0}${cloudSyncCfg.lastSyncAt ? ' · 上次 ' + esc(cloudSyncCfg.lastSyncAt) : ''}</span>
        </div>
      </div>
    </div>
    <div class="sync-actions">
      <button class="btn btn-gho btn-sm" data-a="copysyncbundle">📋 复制绑定码</button>
      <button class="btn btn-gho btn-sm" data-a="opensynccfgmodal">✏️ 修改配置</button>
      <button class="btn btn-gho btn-sm" data-a="pastesyncbundle">📥 粘贴绑定码</button>
      <button class="btn btn-danger btn-sm" data-a="disablesync">🔌 断开同步</button>
    </div>
  </div>
  <div class="card">
    <div class="card-h">
      <h2>最近同步记录</h2>
      <span style="font-size:12px;color:var(--sub)">${cloudSyncLogs.length} 条</span>
    </div>
    ${logsHtml}
  </div>`;
}

function pageSettings(){
  if (settingsSection === 'account') return pageAccountMode();
  if (settingsSection === 'preferences') return pagePreferences();
  if (settingsSection === 'members' && S.role === 'parent') return pageFamilyMembers();
  if (settingsSection === 'sync' && S.role === 'parent') return pageCloudSync();
  const isP = S.role === 'parent';
  const child = activeChild();
  const accountCard = `<div class="card settings-account">
    <span class="brand-ic" aria-hidden="true">🌟</span>
    <div><h2>${isP ? esc(activeParent().name) : '本机家庭'}</h2><p>${isP ? '家长模式' : '宝贝模式'} · ${S.children.length} 位宝贝</p></div>
  </div>`;
  const childCard = `<section class="card settings-child-card">
    <div class="card-h"><h2>我家宝贝</h2>
      <button class="link-btn" data-a="openchildpicker">${isP ? '切换／管理' : '切换宝贝'}</button></div>
    <div class="settings-child-profile">
      <span class="avatar avatar-lg">${renderAvatarInner(child)}</span>
      <div class="settings-child-name"><strong>${esc(child.name)}</strong><span>${esc(child.grade)}</span></div>
      <button class="btn btn-gho btn-sm" data-a="childactivity">查看作业历史</button>
    </div>
    <div class="stats-strip settings-child-stats">
      <div class="stat-box"><b>${getTodayEarnedPoints(child)}</b><span>今日积分</span></div>
      ${isP
        ? `<button type="button" class="stat-box stat-box-btn" data-a="openmanualpts" title="点击增减可用积分"><b>${child.points.balance}</b><span>可用积分 ✎</span></button>`
        : `<div class="stat-box"><b>${child.points.balance}</b><span>可用积分</span></div>`}
      <div class="stat-box"><b>${child.points.earned}</b><span>累计积分</span></div>
      <div class="stat-box"><b>${monthCompletedDays(child)}<small> 天</small></b><span>本月完成</span></div>
    </div>
  </section>`;
  const generalCard = `<div class="card">
    <div class="card-h"><h2>家庭管理</h2></div>
    ${isP ? `<button class="grp-item settings-entry" data-a="settingssection" data-v="members"><span class="gi">👥</span><span class="gt">家庭成员管理</span><span class="gv">${S.parents.length} 位家长 ›</span></button>` : ''}
    ${isP ? `<button class="grp-item settings-entry" data-a="settingssection" data-v="sync"><span class="gi">☁️</span><span class="gt">家庭云同步</span><span class="gv">${isCloudSyncConfigured(cloudSyncCfg) ? (cloudSyncStatus==='error'?'异常':'已开启') : '未配置'} ›</span></button>` : ''}
    <button class="grp-item settings-entry" data-a="settingssection" data-v="account"><span class="gi">🔐</span><span class="gt">账号模式</span><span class="gv">${isP?'家长模式':'宝贝模式'} ›</span></button>
    <button class="grp-item settings-entry" data-a="settingssection" data-v="preferences"><span class="gi">⚙️</span><span class="gt">偏好设置</span><span class="gv" aria-hidden="true">›</span></button>
  </div>`;

  const backupCard = `<div class="card">
    <div class="card-h"><h2>💾 本地备份与恢复</h2></div>
    <div class="grp-item" data-a="${updateAvailable ? 'applyswupdate' : 'checkswupdate'}"><span class="gi">🔄</span><span class="gt">${updateAvailable ? '发现新版本，立即安全更新' : '检查应用更新'}</span><span class="gv">${appBuildLabel ? '应用 ' + appBuildLabel + ' · ' : ''}数据 v${CURRENT_SCHEMA_VERSION} ›</span></div>
    ${isP ? `
    <div class="grp-item" data-a="exportjson"><span class="gi">📤</span><span class="gt">导出本地备份（JSON）</span><span class="gv">存至文件 ›</span></div>
    <div class="grp-item" data-a="triggerimport"><span class="gi">📥</span><span class="gt">从备份文件恢复</span><span class="gv">先预览后覆盖 ›</span></div>
    <div class="grp-item" data-a="opensnapshots"><span class="gi">🕒</span><span class="gt">自动快照历史</span><span class="gv">${snapshots.length + migrationBackups.length} 份 ›</span></div>
    <div class="grp-item" data-a="openreset"><span class="gi">♻️</span><span class="gt" style="color:var(--red)">清空本机数据</span><span class="gv">›</span></div>
    <input type="file" id="importFileInput" accept=".json,application/json" style="display:none">
    ` : '<div class="empty" style="padding:16px"><p>切换到家长模式后管理备份与恢复</p></div>'}
  </div>`;

  return `${accountCard}${childCard}<div class="grid-2">${generalCard}${backupCard}</div>`;
}

/* ===== 主渲染 ===== */
const TAB_TITLES = { home:'作业小达人', habit:'习惯打卡', focus:'专注番茄钟', points:'积分中心', pets:'宠物陪学', settings:'设置' };

const NAV_ICON_PATHS = {
  home: '<rect class="ico-fill" x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8.5 9h7M8.5 13h7M8.5 17h4.5"/>',
  habit: '<rect class="ico-fill" x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.5 12.2l2.4 2.4 4.8-5"/>',
  focus: '<circle class="ico-fill" cx="12" cy="13" r="7.5"/><path d="M9.5 3h5M12 3v2.5M12 10v3.2l2.2 1.4"/>',
  points: '<path class="ico-fill" d="M7.5 4.5h9v5.2a4.5 4.5 0 0 1-9 0V4.5Z"/><path d="M7.5 6.5H5a2 2 0 0 0 0 4h2.5M16.5 6.5H19a2 2 0 0 1 0 4h-2.5M12 14.2v4.3M8.5 19.5h7"/>',
  pets: '<path class="ico-fill" d="M12 12.5c-2.6 0-4.6 2-4.6 4.2 0 1.4 1.1 2.3 2.5 2.3.8 0 1.4-.3 2.1-.3s1.3.3 2.1.3c1.4 0 2.5-.9 2.5-2.3 0-2.2-2-4.2-4.6-4.2Z"/><circle class="ico-fill" cx="6.5" cy="10.2" r="1.7"/><circle class="ico-fill" cx="10" cy="7.2" r="1.7"/><circle class="ico-fill" cx="14" cy="7.2" r="1.7"/><circle class="ico-fill" cx="17.5" cy="10.2" r="1.7"/>',
  settings: '<path class="ico-fill" d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/><circle cx="12" cy="12" r="3"/>'
};

function navIcon(key) {
  return `<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV_ICON_PATHS[key] || ''}</svg>`;
}

function render(){
  const child = activeChild();
  const isP = S.role === 'parent';
  const coreNav = [
    { k:'home', ic: navIcon('home'), n:'作业' },
    { k:'habit', ic: navIcon('habit'), n:'习惯' },
    { k:'focus', ic: navIcon('focus'), n:'专注' },
    { k:'points', ic: navIcon('points'), n:'积分' },
    { k:'pets', ic: navIcon('pets'), n:'宠物' }
  ];

  $('#sidebar').innerHTML = `
    <div class="brand">
      <div class="brand-ic">🌟</div>
      <div><div class="brand-t">作业小达人</div><div class="brand-s">iPad 离线激励助手</div></div>
    </div>
    <button class="side-child" data-a="openchildpicker">
      <div class="avatar-wrap">
        <div class="avatar">${renderAvatarInner(child)}</div>
        <span class="mode-pill ${isP?'':'child'}">${isP?'家长模式':'宝贝模式'}</span>
      </div>
      <div class="sc-meta">
        <div class="sc-name">${esc(child.name)} <span style="color:#BBB;font-weight:400">⇄</span></div>
        <div class="sc-sub">${esc(child.grade)} · ${child.points.balance} 积分</div>
      </div>
    </button>
    <div class="nav-list">
      ${coreNav.map(x=>`<button class="nav-item ${S.tab===x.k?'on':''}" data-a="gotab" data-v="${x.k}"><span class="ni">${x.ic}</span><span>${x.n}</span></button>`).join('')}
    </div>
    <div class="side-bottom">
      <button class="nav-item ${S.tab==='settings'?'on':''}" data-a="gotab" data-v="settings"><span class="ni">${navIcon('settings')}</span><span>设置</span></button>
      ${isCloudSyncConfigured(cloudSyncCfg)
        ? `<button type="button" class="offline-chip offline-chip-btn ${cloudSyncStatus==='error'?'is-err':(cloudSyncStatus==='syncing'?'is-busy':'')}" data-a="syncnow" title="点击立即同步"><span class="offline-dot"></span><span>${cloudSyncStatus==='syncing'?'☁️ 同步中…':(cloudSyncStatus==='offline'?'☁️ 离线待同步':(cloudSyncStatus==='error'?'☁️ 同步异常（点重试）':`☁️ 云同步${cloudSyncCfg.lastSyncAt?' · '+cloudSyncCfg.lastSyncAt:''}`))}</span></button>`
        : '<div class="offline-chip"><span class="offline-dot"></span><span>本地离线 · 数据存本机</span></div>'}
    </div>
  `;

  const sectionTitle = S.tab === 'settings' && { account: '账号模式', preferences: '偏好设置', members: '家庭成员管理', sync: '家庭云同步' }[settingsSection];
  $('#topHeader').innerHTML = sectionTitle
    ? `<div class="settings-heading"><button class="th-gear settings-back" data-a="settingssection" aria-label="返回设置">‹</button><h1>${sectionTitle}</h1></div>`
    : `<h1>${TAB_TITLES[S.tab] || '作业小达人'}</h1>
       <button class="th-gear" data-a="gotab" data-v="settings">${navIcon('settings')}<span>设置</span></button>`;

  let pageHTML = '';
  if(S.tab === 'home') pageHTML = pageHome(child);
  else if(S.tab === 'habit') pageHTML = pageHabit(child);
  else if(S.tab === 'focus') pageHTML = pageFocus(child);
  else if(S.tab === 'points') pageHTML = pagePoints(child, S);
  else if(S.tab === 'pets') pageHTML = pagePets(child, S, petUiState);
  else pageHTML = pageSettings();

  const updateBar = updateAvailable
    ? `<div class="update-banner"><span>✨ 发现新版本，更新前会自动备份</span><button type="button" class="btn btn-pri btn-sm" data-a="applyswupdate">立即安全更新</button></div>`
    : '';
  $('#contentScroll').innerHTML = updateBar + pageHTML;
  $('#tabbar').innerHTML = coreNav.map(t=>`<button class="tab-btn ${S.tab===t.k?'on':''}" data-a="gotab" data-v="${t.k}"><span class="ic">${t.ic}</span><span>${t.n}</span></button>`).join('');
}

/* ===== 弹窗：选择/编辑宝贝（支持上传头像） ===== */
let activeRecState = null;
let activeAudioUrls = [];
let activePhotoUrls = [];

function revokeActiveAudioUrl() {
  for (const url of activeAudioUrls) URL.revokeObjectURL(url);
  activeAudioUrls = [];
}

function revokeActivePhotoUrls() {
  for (const url of activePhotoUrls) URL.revokeObjectURL(url);
  activePhotoUrls = [];
}

function cancelActiveRecording() {
  if (!activeRecState) return;
  const st = activeRecState;
  activeRecState = null;
  if (st.timerId) clearInterval(st.timerId);
  try {
    if (st.mediaRecorder && st.mediaRecorder.state !== 'inactive') {
      st.mediaRecorder.ondataavailable = null;
      st.mediaRecorder.onstop = null;
      st.mediaRecorder.stop();
    }
  } catch {}
  try { st.stream?.getTracks().forEach(t => t.stop()); } catch {}
}

function pickSupportedAudioMime() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  const candidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  return candidates.find(m => MediaRecorder.isTypeSupported(m)) || '';
}

function resolveMediaToAudioSrc(media) {
  if (media?.blob instanceof Blob) {
    const objUrl = URL.createObjectURL(media.blob);
    activeAudioUrls.push(objUrl);
    return objUrl;
  }
  if (media?.dataUrl) return media.dataUrl;
  return '';
}

function buildRecordingClipSlotHtml(taskId, dateStr, rec, slotState) {
  if (slotState.status === 'ready' && slotState.audioSrc) {
    return `<audio controls playsinline preload="metadata" src="${esc(slotState.audioSrc)}"></audio>`;
  }
  if (slotState.status === 'loading') {
    return `<div class="rec-loading-box">⏳ 正在从云端同步录音…</div>`;
  }
  const reason = getRecordingUnavailableReason(rec, dateStr, {
    cloudConfigured: isCloudSyncConfigured(cloudSyncCfg),
    downloadError: slotState.error || ''
  });
  return `<div class="rec-unavailable-box">
    <div>${esc(reason.message)}</div>
    ${reason.canRetry ? `<button class="btn btn-gho btn-sm" data-a="retryrecordingclip" data-v="${esc(taskId)}" data-date="${esc(dateStr)}" data-blob="${esc(rec.blobId)}">🔄 重新检查</button>` : ''}
  </div>`;
}

function findOpenClipSlotEl(blobId) {
  return Array.from(document.querySelectorAll('[data-clip-slot]')).find(el => el.dataset.clipSlot === blobId) || null;
}

function findLiveRecordingClip(childId, taskId, dateStr, blobId) {
  const child = S?.children?.find(c => c.id === childId);
  const task = child?.tasks?.find(t => t.id === taskId);
  const rec = task ? getTaskRecordings(task, dateStr).find(r => r.blobId === blobId) : null;
  return { child, task, rec };
}

function refreshOpenRecordModalSlot(blobId, status, media) {
  if (!activeRecordModal || !S) return;
  const { childId, taskId, dateStr } = activeRecordModal;
  const slotEl = findOpenClipSlotEl(blobId);
  if (!slotEl) return;
  const { rec } = findLiveRecordingClip(childId, taskId, dateStr, blobId);
  if (!rec) return;
  if (status === 'cached' && media) {
    const audioSrc = resolveMediaToAudioSrc(media);
    if (audioSrc) {
      slotEl.innerHTML = buildRecordingClipSlotHtml(taskId, dateStr, rec, { status: 'ready', audioSrc });
    }
  } else if (status === 'cloud_deleted') {
    slotEl.innerHTML = buildRecordingClipSlotHtml(taskId, dateStr, rec, { status: 'unavailable' });
  }
}

async function hydrateRecordModalClip(childId, taskId, dateStr, rec, token) {
  const res = await ensureRecordingBlobCached({ config: cloudSyncCfg, rec, storage });
  if (res.notFound) {
    const live = findLiveRecordingClip(childId, taskId, dateStr, rec.blobId);
    if (live.task) {
      const markRes = markRecordingAudioPurged(live.task, dateStr, rec.blobId, 'cloud_deleted');
      if (markRes.changed && live.child) {
        live.child.updatedAt = Math.max(Number(live.child.updatedAt) || 0, Date.now());
        await saveState();
        render();
        if (isCloudSyncConfigured(cloudSyncCfg)) scheduleCloudSync();
      }
    }
  }
  if (!activeRecordModal || activeRecordModal.token !== token) return;
  const slotEl = findOpenClipSlotEl(rec.blobId);
  if (!slotEl) return;
  const live = findLiveRecordingClip(childId, taskId, dateStr, rec.blobId);
  const currentRec = live.rec || rec;
  if (res.ok && res.media) {
    const audioSrc = resolveMediaToAudioSrc(res.media);
    if (audioSrc) {
      slotEl.innerHTML = buildRecordingClipSlotHtml(taskId, dateStr, currentRec, { status: 'ready', audioSrc });
      return;
    }
  }
  slotEl.innerHTML = buildRecordingClipSlotHtml(taskId, dateStr, currentRec, {
    status: 'unavailable',
    error: res.notFound ? '' : (res.error || '下载失败')
  });
}

async function openRecordModal(child, task, dateStr) {
  cancelActiveRecording();
  revokeActiveAudioUrl();
  const token = ++recordModalTokenSeq;
  activeRecordModal = { childId: child.id, taskId: task.id, dateStr, token };
  const recs = getTaskRecordings(task, dateStr);

  const clipViews = await Promise.all(recs.map(async rec => {
    if (rec.audioPurged || isRecordingExpired(rec, dateStr)) {
      if (rec?.blobId && storage?.deleteMediaBlob) {
        storage.deleteMediaBlob(rec.blobId).catch(() => {});
      }
      return { rec, slot: { status: 'unavailable' } };
    }
    if (rec?.blobId && storage?.getMediaBlob) {
      const media = await storage.getMediaBlob(rec.blobId).catch(() => null);
      if (media) {
        const audioSrc = resolveMediaToAudioSrc(media);
        if (audioSrc) return { rec, slot: { status: 'ready', audioSrc } };
      }
    }
    if (rec?.remotePath && isCloudSyncConfigured(cloudSyncCfg)) {
      return { rec, slot: { status: 'loading' } };
    }
    return { rec, slot: { status: 'unavailable' } };
  }));

  const canCheckIn = S.role === 'child' && dateStr === S.date && getTaskStatus(task, dateStr) !== 'done' && canChildCompleteOnDate(child, dateStr);
  const clipsHtml = clipViews.length
    ? `<div class="rec-clip-list">${clipViews.map(({ rec, slot }, i) => `<div class="rec-audio-box">
        <div class="rec-clip-head">
          <span><b style="color:var(--txt)">第 ${i + 1} 段</b> · ${esc(rec.recordedAt || '')} · ${formatRecordDuration(rec.durationSec)}</span>
          <button class="btn btn-gray btn-sm" data-a="deleterecording" data-v="${esc(task.id)}" data-date="${esc(dateStr)}" data-blob="${esc(rec.blobId)}">🗑 删除</button>
        </div>
        <div class="rec-clip-body" data-clip-slot="${esc(rec.blobId)}">
          ${buildRecordingClipSlotHtml(task.id, dateStr, rec, slot)}
        </div>
      </div>`).join('')}</div>`
    : '<div style="font-size:13px;color:var(--sub);margin:12px 0">支持同一任务录制多段朗读音频，家长可逐段回听确认。</div>';
  openModal(`🎙️ 朗读录音${clipViews.length ? `（${clipViews.length}段）` : ''}`, `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
      <span class="tag ${subjTagClass(task.subject)}">${esc(task.subject)}</span>
      <span style="font-size:12px;color:var(--sub)">${esc(dateStr)}</span>
    </div>
    <div style="font-size:15px;font-weight:800;overflow-wrap:anywhere">${esc(task.title)}</div>
    ${clipsHtml}
    <div id="recStatusBox">
      <div class="btn-row" style="margin-top:12px">
        <button class="btn btn-pri" data-a="startrecording" data-v="${esc(task.id)}" data-date="${esc(dateStr)}">🎙️ ${clipViews.length ? '继续录一段' : '开始录音'}</button>
        ${clipViews.length > 1 ? `<button class="btn btn-gray" data-a="deleterecording" data-v="${esc(task.id)}" data-date="${esc(dateStr)}">🗑 清空全部</button>` : ''}
        ${clipViews.length && canCheckIn ? `<button class="btn btn-green" data-a="completefromrec" data-v="${esc(task.id)}">✅ 打卡完成</button>` : ''}
      </div>
    </div>
  `);

  for (const { rec, slot } of clipViews) {
    if (slot.status === 'loading') {
      void hydrateRecordModalClip(child.id, task.id, dateStr, rec, token);
    }
  }
}

function completeHomeworkTask(child, taskId) {
  if (!canChildCompleteOnDate(child, S.date)) {
    toast(S.date > todayStr() ? '未到日期暂不可提前打卡' : '家长暂未开启历史补打卡');
    return;
  }
  const pts = completeTask(child, taskId, S.date);
  if (!pts) return;
  saveState();
  render();
  const dayTasks = tasksForDate(child, S.date);
  const allCleared = dayTasks.length > 0 && dayTasks.every(t => getTaskStatus(t, S.date) === 'done');
  const pet = child.pets?.[0];
  if (allCleared && pet && pet.hatched !== false) {
    const praise = `${child.name}太棒啦！今天的作业全部通关，快去宠物小屋用免费口粮喂我吧！`;
    openModal('🎉 今日作业全部通关！', `
      <div style="text-align:center;padding:8px 0 6px">
        <div style="width:150px;height:150px;margin:0 auto" class="anim-jump">${renderPetSVG(pet, 'happy', 'levelup')}</div>
        <p style="font-size:14px;font-weight:700;color:#4E3415;margin:8px 0 6px">${esc(praise)}</p>
        <p style="font-size:12px;color:var(--sub)">已获得 +${pts} 积分与 🍪 1 份免费口粮</p>
      </div>
      <div class="btn-row">
        <button class="btn btn-gho" data-a="closemodal">留在这里</button>
        <button class="btn btn-pri" data-a="gotopethome">🐾 去宠物小屋找它</button>
      </div>
    `);
  } else {
    toast(`已完成！+${pts} 积分 · 🍪 +1 口粮`);
  }
}

function resolveMediaToPhotoUrl(media) {
  if (media?.blob instanceof Blob) {
    const objUrl = URL.createObjectURL(media.blob);
    activePhotoUrls.push(objUrl);
    return objUrl;
  }
  if (media?.dataUrl) return media.dataUrl;
  return '';
}

function buildPhotoSlotHtml(taskId, dateStr, photo, slotState) {
  if (slotState.status === 'ready' && slotState.photoSrc) {
    return `<button type="button" class="photo-thumb-btn" data-a="zoomhomeworkphoto" data-src="${esc(slotState.photoSrc)}" aria-label="点击查看大图">
      <img class="photo-thumb" src="${esc(slotState.photoSrc)}" alt="作业照片" loading="lazy">
    </button>`;
  }
  if (slotState.status === 'loading') {
    return `<div class="rec-loading-box">⏳ 正在从云端同步照片…</div>`;
  }
  const reason = getPhotoUnavailableReason(photo, dateStr, {
    cloudConfigured: isCloudSyncConfigured(cloudSyncCfg),
    downloadError: slotState.error || ''
  });
  return `<div class="rec-unavailable-box">
    <div>${esc(reason.message)}</div>
    ${reason.canRetry ? `<button class="btn btn-gho btn-sm" data-a="retryphotoclip" data-v="${esc(taskId)}" data-date="${esc(dateStr)}" data-blob="${esc(photo.blobId)}">🔄 重新检查</button>` : ''}
  </div>`;
}

function findOpenPhotoSlotEl(blobId) {
  return Array.from(document.querySelectorAll('[data-photo-slot]')).find(el => el.dataset.photoSlot === blobId) || null;
}

function findLiveTaskPhoto(childId, taskId, dateStr, blobId) {
  const child = S?.children?.find(c => c.id === childId);
  const task = child?.tasks?.find(t => t.id === taskId);
  const photo = task ? getTaskPhotos(task, dateStr).find(p => p.blobId === blobId) : null;
  return { child, task, photo };
}

function refreshOpenPhotoModalSlot(blobId, status, media) {
  if (!activePhotoModal || !S) return;
  const { childId, taskId, dateStr } = activePhotoModal;
  const slotEl = findOpenPhotoSlotEl(blobId);
  if (!slotEl) return;
  const { photo } = findLiveTaskPhoto(childId, taskId, dateStr, blobId);
  if (!photo) return;
  if (status === 'cached' && media) {
    const photoSrc = resolveMediaToPhotoUrl(media);
    if (photoSrc) {
      slotEl.innerHTML = buildPhotoSlotHtml(taskId, dateStr, photo, { status: 'ready', photoSrc });
    }
  } else if (status === 'cloud_deleted') {
    slotEl.innerHTML = buildPhotoSlotHtml(taskId, dateStr, photo, { status: 'unavailable' });
  }
}

async function hydratePhotoModalItem(childId, taskId, dateStr, photo, token) {
  const res = await ensurePhotoBlobCached({ config: cloudSyncCfg, photo, storage });
  if (res.notFound) {
    const live = findLiveTaskPhoto(childId, taskId, dateStr, photo.blobId);
    if (live.task) {
      const markRes = markPhotoPurged(live.task, dateStr, photo.blobId, 'cloud_deleted');
      if (markRes.changed && live.child) {
        live.child.updatedAt = Math.max(Number(live.child.updatedAt) || 0, Date.now());
        await saveState();
        render();
        if (isCloudSyncConfigured(cloudSyncCfg)) scheduleCloudSync();
      }
    }
  }
  if (!activePhotoModal || activePhotoModal.token !== token) return;
  const slotEl = findOpenPhotoSlotEl(photo.blobId);
  if (!slotEl) return;
  const live = findLiveTaskPhoto(childId, taskId, dateStr, photo.blobId);
  const currentPhoto = live.photo || photo;
  if (res.ok && res.media) {
    const photoSrc = resolveMediaToPhotoUrl(res.media);
    if (photoSrc) {
      slotEl.innerHTML = buildPhotoSlotHtml(taskId, dateStr, currentPhoto, { status: 'ready', photoSrc });
      return;
    }
  }
  slotEl.innerHTML = buildPhotoSlotHtml(taskId, dateStr, currentPhoto, {
    status: 'unavailable',
    error: res.notFound ? '' : (res.error || '下载失败')
  });
}

async function openPhotoModal(child, task, dateStr) {
  revokeActivePhotoUrls();
  const token = ++photoModalTokenSeq;
  activePhotoModal = { childId: child.id, taskId: task.id, dateStr, token };
  const photos = getTaskPhotos(task, dateStr);

  const photoViews = await Promise.all(photos.map(async photo => {
    if (photo.photoPurged || isPhotoExpired(photo, dateStr)) {
      if (photo?.blobId && storage?.deleteMediaBlob) {
        storage.deleteMediaBlob(photo.blobId).catch(() => {});
      }
      return { photo, slot: { status: 'unavailable' } };
    }
    if (photo?.blobId && storage?.getMediaBlob) {
      const media = await storage.getMediaBlob(photo.blobId).catch(() => null);
      if (media) {
        const photoSrc = resolveMediaToPhotoUrl(media);
        if (photoSrc) return { photo, slot: { status: 'ready', photoSrc } };
      }
    }
    if (photo?.remotePath && isCloudSyncConfigured(cloudSyncCfg)) {
      return { photo, slot: { status: 'loading' } };
    }
    return { photo, slot: { status: 'unavailable' } };
  }));

  const canCheckIn = S.role === 'child' && dateStr === S.date && getTaskStatus(task, dateStr) !== 'done' && canChildCompleteOnDate(child, dateStr);
  const gridHtml = photoViews.length
    ? `<div class="photo-grid">${photoViews.map(({ photo, slot }, i) => `<div class="photo-card">
        <div class="rec-clip-head">
          <span><b style="color:var(--txt)">第 ${i + 1} 张</b> · ${esc(photo.capturedAt || '')}</span>
          <button class="btn btn-gray btn-sm" data-a="deletephoto" data-v="${esc(task.id)}" data-date="${esc(dateStr)}" data-blob="${esc(photo.blobId)}">🗑 删除</button>
        </div>
        <div data-photo-slot="${esc(photo.blobId)}">
          ${buildPhotoSlotHtml(task.id, dateStr, photo, slot)}
        </div>
      </div>`).join('')}</div>`
    : '<div style="font-size:13px;color:var(--sub);margin:12px 0">书写作业完成后可拍照留存，家长在手机端可随时查看字迹与完成情况（最多 5 张）。</div>';

  openModal(`<span style="display:inline-flex;align-items:center;gap:6px">${photoIconSvg(17)}<span>作业照片${photoViews.length ? `（${photoViews.length}张）` : ''}</span></span>`, `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
      <span class="tag ${subjTagClass(task.subject)}">${esc(task.subject)}</span>
      <span style="font-size:12px;color:var(--sub)">${esc(dateStr)}</span>
    </div>
    <div style="font-size:15px;font-weight:800;overflow-wrap:anywhere">${esc(task.title)}</div>
    ${gridHtml}
    <input type="file" id="photoCameraInput" accept="image/*" capture="environment" style="display:none">
    <input type="file" id="photoAlbumInput" accept="image/*" multiple style="display:none">
    <div id="photoStatusBox">
      <div class="btn-row" style="margin-top:12px;flex-wrap:wrap">
        <button class="btn btn-pri" data-a="pickphotocamera" data-v="${esc(task.id)}" data-date="${esc(dateStr)}" style="display:inline-flex;align-items:center;justify-content:center;gap:6px">${photoIconSvg(15)}<span>拍照</span></button>
        <button class="btn btn-gho" data-a="pickphotoalbum" data-v="${esc(task.id)}" data-date="${esc(dateStr)}">🖼 选照片</button>
        ${photoViews.length > 1 ? `<button class="btn btn-gray" data-a="deletephoto" data-v="${esc(task.id)}" data-date="${esc(dateStr)}">🗑 清空</button>` : ''}
        ${photoViews.length && canCheckIn ? `<button class="btn btn-green" data-a="completefromphoto" data-v="${esc(task.id)}">✅ 打卡完成</button>` : ''}
      </div>
    </div>
  `);

  for (const { photo, slot } of photoViews) {
    if (slot.status === 'loading') {
      void hydratePhotoModalItem(child.id, task.id, dateStr, photo, token);
    }
  }
}

function openPhotoLightbox(src) {
  closePhotoLightbox();
  const box = document.createElement('div');
  box.id = 'photoLightbox';
  box.className = 'photo-lightbox';
  box.dataset.a = 'closephotolightbox';
  box.innerHTML = `<button type="button" class="photo-lightbox-close" data-a="closephotolightbox" aria-label="关闭大图">×</button><img src="${esc(src)}" alt="作业大图">`;
  document.body.appendChild(box);
}

function closePhotoLightbox() {
  const box = document.getElementById('photoLightbox');
  if (box) box.remove();
}

function openModal(title, bodyHTML, wide=false){
  $('#modalRoot').innerHTML = `<div class="mask"><div class="modal ${wide?'wide':''}"><div class="modal-h"><h3>${title}</h3><button class="modal-x" data-a="closemodal">×</button></div>${bodyHTML}</div></div>`;
}
function closeModal(){
  closePhotoLightbox();
  dpState = null;
  activeRecordModal = null;
  recordModalTokenSeq += 1;
  activePhotoModal = null;
  photoModalTokenSeq += 1;
  cancelActiveRecording();
  revokeActiveAudioUrl();
  revokeActivePhotoUrls();
  $('#modalRoot').innerHTML = '';
}

function addDaysUTC(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dpFormatDisplay(dateStr) {
  if (!dateStr) return '不限截止';
  return String(dateStr).replace(/-/g, '/');
}

function dpParseYearMonth(dateStr) {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(dateStr || ''));
  if (m) return { year: Number(m[1]), month: Number(m[2]) - 1 };
  const today = todayStr();
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 };
}

function renderDatePickerPanel() {
  const host = $('#taskDatePickerHost');
  if (!host) return;
  if (!dpState) {
    host.innerHTML = '';
    return;
  }
  const startVal = $('#taskStartDate')?.value || '';
  const endVal = $('#taskEndDate')?.value || '';
  const today = todayStr();
  const { target, year, month, allowOpenEnd } = dpState;
  const activeVal = target === 'start' ? startVal : endVal;

  const firstDay = new Date(year, month, 1).getDay();
  const offset = (firstDay + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let cells = '';
  for (let i = 0; i < offset; i++) cells += '<span class="dp-empty" aria-hidden="true"></span>';
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${year}-${pad(month + 1)}-${pad(d)}`;
    const isDisabled = target === 'end' && Boolean(startVal) && ds < startVal;
    const isSelected = ds === activeVal;
    const isEdge = ds === startVal || ds === endVal;
    const isInRange = Boolean(startVal && endVal && ds > startVal && ds < endVal);
    const isToday = ds === today;
    const cls = [
      'dp-day',
      isSelected ? 'is-selected' : '',
      !isSelected && isEdge ? 'is-edge' : '',
      isInRange ? 'is-in-range' : '',
      isToday ? 'is-today' : '',
      isDisabled ? 'is-disabled' : ''
    ].filter(Boolean).join(' ');
    cells += `<button type="button" class="${cls}" data-a="dppickday" data-v="${ds}" ${isDisabled ? 'disabled' : ''}>${d}</button>`;
  }

  const baseDate = startVal || today;
  const shortcuts = target === 'start'
    ? [
      { label: '今天', val: today },
      { label: '明天', val: addDaysUTC(today, 1) }
    ]
    : [
      { label: '仅当天', val: baseDate },
      { label: '一周', val: addDaysUTC(baseDate, 6) },
      { label: '两周', val: addDaysUTC(baseDate, 13) },
      { label: '一月', val: addDaysUTC(baseDate, 29) },
      ...(allowOpenEnd ? [{ label: '不限', val: '' }] : [])
    ];

  host.innerHTML = `<div class="dp-panel" role="dialog" aria-label="${target === 'start' ? '选择开始日期' : '选择结束日期'}">
    <div class="dp-head">
      <span class="dp-title">${target === 'start' ? '选择开始日期' : '选择结束日期'}</span>
      <div class="dp-nav">
        <button type="button" class="dp-nav-btn" data-a="dpprevmonth" aria-label="上个月">‹</button>
        <span class="dp-ym">${year}年${month + 1}月</span>
        <button type="button" class="dp-nav-btn" data-a="dpnextmonth" aria-label="下个月">›</button>
        <button type="button" class="dp-close-btn" data-a="dpclose">收起</button>
      </div>
    </div>
    <div class="dp-shortcuts">
      ${shortcuts.map(s => `<button type="button" class="chip ${s.val === activeVal ? 'on' : ''}" data-a="dpquick" data-v="${esc(s.val)}">${s.label}</button>`).join('')}
    </div>
    <div class="dp-grid">
      ${['一', '二', '三', '四', '五', '六', '日'].map(w => `<div class="dp-wd">${w}</div>`).join('')}
      ${cells}
    </div>
  </div>`;
}

function syncScheduleDateUI() {
  const startVal = $('#taskStartDate')?.value || '';
  const endVal = $('#taskEndDate')?.value || '';
  const startBtn = $('#taskStartDateBtn');
  const endBtn = $('#taskEndDateBtn');
  if (startBtn) {
    const valEl = startBtn.querySelector('.dp-val');
    if (valEl) valEl.textContent = dpFormatDisplay(startVal);
    const open = dpState?.target === 'start';
    startBtn.classList.toggle('is-open', open);
    startBtn.setAttribute('aria-expanded', String(open));
  }
  if (endBtn) {
    const valEl = endBtn.querySelector('.dp-val');
    if (valEl) valEl.textContent = dpFormatDisplay(endVal);
    const open = dpState?.target === 'end';
    endBtn.classList.toggle('is-open', open);
    endBtn.setAttribute('aria-expanded', String(open));
  }
  renderDatePickerPanel();
}

function dpApplyDate(target, val) {
  const startIn = $('#taskStartDate');
  const endIn = $('#taskEndDate');
  const freqIn = $('#taskFrequency');
  if (!startIn || !endIn) return;
  if (target === 'start') {
    if (!val) return;
    startIn.value = val;
    if (endIn.value && endIn.value < val) endIn.value = val;
    if (freqIn?.value === 'ebbinghaus' && endIn.value && endIn.value < addDaysUTC(val, 15)) {
      endIn.value = addDaysUTC(val, 15);
    }
  } else {
    if (val && startIn.value && val < startIn.value) return;
    endIn.value = val;
  }
  dpState = null;
  syncScheduleDateUI();
}

function scheduleFields(start, end, frequency = 'daily', weekdays = [1, 3, 5], allowOpenEnd = false) {
  const activeDays = Array.isArray(weekdays) && weekdays.length ? weekdays : [1, 3, 5];
  const order = [1, 2, 3, 4, 5, 6, 0];
  return `<div class="task-schedule-fields">
    <div>
      <span class="dp-field-label">开始日期</span>
      <input id="taskStartDate" type="hidden" value="${esc(start)}">
      <button type="button" class="dp-trigger" id="taskStartDateBtn" data-a="dpopen" data-v="start" data-open-end="${allowOpenEnd ? '1' : '0'}" aria-expanded="false">
        <span class="dp-val">${esc(dpFormatDisplay(start))}</span>${calendarIconSvg(15)}
      </button>
    </div>
    <div>
      <span class="dp-field-label">结束日期</span>
      <input id="taskEndDate" type="hidden" value="${esc(end)}">
      <button type="button" class="dp-trigger" id="taskEndDateBtn" data-a="dpopen" data-v="end" data-open-end="${allowOpenEnd ? '1' : '0'}" aria-expanded="false">
        <span class="dp-val">${esc(dpFormatDisplay(end))}</span>${calendarIconSvg(15)}
      </button>
    </div>
    <div id="taskDatePickerHost" class="dp-host"></div>
    <label class="task-schedule-freq">频次 <select id="taskFrequency">${Object.entries(HOMEWORK_FREQUENCIES).map(([key, title]) =>
      `<option value="${key}" ${key === frequency ? 'selected' : ''}>${title}</option>`).join('')}</select></label>
    <div id="customWeekdaysRow" class="custom-weekdays-row" style="display:${frequency === 'custom' ? 'block' : 'none'}">
      <div class="chips" style="margin:0">${order.map(d => {
        const on = activeDays.includes(d);
        return `<button type="button" class="chip ${on ? 'on' : ''}" data-a="toggleweekday" data-v="${d}" aria-pressed="${on}">周${WEEKDAY_LABELS[d]}</button>`;
      }).join('')}</div>
    </div>
    <div id="ebbinghausNote" class="ebbinghaus-note" style="display:${frequency === 'ebbinghaus' ? 'block' : 'none'}">艾宾浩斯复习节点：创建后第 0、1、2、4、7、15 天自动出现</div>
  </div>`;
}

function readTaskSchedule(allowOpenEnd = false) {
  const date = $('#taskStartDate').value;
  const endDate = $('#taskEndDate').value;
  const frequency = $('#taskFrequency').value;
  if (!date || (!endDate && !allowOpenEnd) || (endDate && endDate < date)) {
    toast('请选择有效的起止日期');
    return null;
  }
  const weekdays = frequency === 'custom'
    ? [...document.querySelectorAll('#customWeekdaysRow button.on')].map(b => Number(b.dataset.v))
    : undefined;
  if (frequency === 'custom' && (!weekdays || !weekdays.length)) {
    toast('请至少选择 1 个星期');
    return null;
  }
  const schedule = { date, endDate, frequency, weekdays, repeat: true };
  if (!firstTaskDate(schedule)) {
    toast('起止日期内没有符合频次的日期');
    return null;
  }
  return schedule;
}

function openSubjectManagerModal(child) {
  const taskCounts = new Map();
  child.tasks.forEach(t => taskCounts.set(t.subject, (taskCounts.get(t.subject) || 0) + 1));
  openModal('科目管理', `
    <div class="subj-add-row">
      <input type="text" id="newSubjInput" placeholder="输入新科目名称，如：练琴、体育" maxlength="12">
      <button class="btn btn-pri btn-sm" data-a="savenewsubj">＋ 添加科目</button>
    </div>
    ${child.subjects.map((s, idx) => {
      const cnt = taskCounts.get(s) || 0;
      const locked = s === '其他' || child.subjects.length <= 1;
      return `<div class="subj-mgr-row">
        <span class="subj-mgr-name">${esc(s)}</span>
        <span style="font-size:12px;color:var(--sub)">${cnt} 项</span>
        <button class="btn btn-gray btn-sm" data-a="movesubj" data-v="${idx}" data-d="-1" ${idx === 0 ? 'disabled' : ''} aria-label="上移">↑</button>
        <button class="btn btn-gray btn-sm" data-a="movesubj" data-v="${idx}" data-d="1" ${idx === child.subjects.length - 1 ? 'disabled' : ''} aria-label="下移">↓</button>
        <button class="btn btn-danger btn-sm" data-a="delsubj" data-v="${esc(s)}" ${locked ? 'disabled' : ''}>删除</button>
      </div>`;
    }).join('')}
  `);
}

function selectHomeworkDate(date) {
  S.date = date;
  S.year = Number(date.slice(0, 4));
  S.month = Number(date.slice(5, 7)) - 1;
}

function openTaskEditor(child, task) {
  const subjects = [...new Set([...child.subjects, task.subject])];
  openModal('编辑作业', `
    <label for="editTaskTitle">标题</label>
    <input type="text" id="editTaskTitle" value="${esc(task.title)}">
    <label for="editTaskDetail">详情</label>
    <textarea id="editTaskDetail">${esc(task.detail)}</textarea>
    <label id="editTaskSubjectLabel">科目</label>
    <div class="chips" id="editTaskSubjects" role="group" aria-labelledby="editTaskSubjectLabel">${subjects.map(subject => {
      const selected = task.subject === subject;
      return `<button class="chip ${selected ? 'on' : ''}" data-a="editedtasksubject" data-v="${esc(subject)}" aria-pressed="${selected}">${esc(subject)}</button>`;
    }).join('')}</div>
    <label for="editTaskPoints">完成积分</label>
    <input type="number" id="editTaskPoints" value="${task.points}" min="1" max="100" step="1">
    <div style="display:flex;align-items:center;justify-content:space-between;margin:10px 0 4px">
      <span style="font-size:13px;font-weight:600">开启朗读录音（🎙️）</span>
      <button type="button" class="chip ${isReadingTask(task)?'on':''}" id="editTaskRecBtn" data-a="toggleedittaskrec" aria-pressed="${isReadingTask(task)}">${isReadingTask(task)?'已开启':'关闭'}</button>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0 8px">
      <span style="font-size:13px;font-weight:600">开启作业拍照</span>
      <button type="button" class="chip ${isWritingTask(task)?'on':''}" id="editTaskPhotoBtn" data-a="toggleedittaskphoto" aria-pressed="${isWritingTask(task)}">${isWritingTask(task)?'已开启':'关闭'}</button>
    </div>
    ${scheduleFields(task.date, task.endDate ?? (task.repeat ? '' : task.date), task.frequency || 'daily', task.weekdays, Boolean(task.repeat && !task.endDate))}
    <div class="btn-row">
      <button class="btn btn-gho" data-a="closemodal">取消</button>
      <button class="btn btn-pri" data-a="saveedittask" data-v="${task.id}">保存</button>
    </div>
  `, true);
}

function childPickerRows() {
  const active = activeChild();
  return `
    ${S.children.map(c => {
      const days = monthCompletedDays(c);
      const selected = c.id === active.id;
      return `<div class="child-opt ${selected?'on':''}">
        <button class="child-opt-select" data-a="selectchild" data-v="${esc(c.id)}" aria-pressed="${selected}">
          <span class="avatar">${renderAvatarInner(c)}</span>
          <span class="settings-child-name">
            <strong>${esc(c.name)} ${selected ? '<span class="tag">当前宝贝</span>' : ''}</strong>
            <span>${esc(c.grade)} · 本月 ${days} 天 · ${c.points.balance} 积分</span>
          </span>
        </button>
        ${S.role==='parent'?`<button class="btn btn-gray btn-sm" data-a="openeditchild" data-v="${esc(c.id)}" aria-label="编辑${esc(c.name)}">编辑</button>`:''}
      </div>`;
    }).join('')}
    ${S.role==='parent'?'<button class="child-add-dash" data-a="opennewchild">＋ 添加宝贝</button>':''}
  `;
}

function pageFamilyMembers() {
  return `<section class="card">
    <div class="card-h"><h2>家长账号</h2><button class="btn btn-pri btn-sm" data-a="addparent">＋ 添加家长</button></div>
    ${S.parents.map(parent => {
      const current = parent.id === S.activeParentId;
      return `<div class="grp-item">
        <span class="gi" aria-hidden="true">👤</span><span class="gt">${esc(parent.name)}</span>
        ${current
          ? '<span class="tag">当前账号</span><button class="btn btn-gray btn-sm" data-a="renameparent">编辑</button>'
          : `<button class="btn btn-gho btn-sm" data-a="switchparent" data-v="${esc(parent.id)}">切换</button>`}
      </div>`;
    }).join('')}
  </section>`;
}

function openParentUnlock(parentId = S.activeParentId) {
  openModal('切换家长账号', `
    <label for="parentAccountIn">家长账号</label>
    <select id="parentAccountIn">${S.parents.map(parent =>
      `<option value="${esc(parent.id)}" ${parent.id === parentId ? 'selected' : ''}>${esc(parent.name)}</option>`).join('')}</select>
    <label for="pinCheckIn">账号密码</label><input type="password" maxlength="16" id="pinCheckIn" placeholder="输入账号密码">
    <div class="btn-row"><button class="btn btn-gho" data-a="closemodal">取消</button><button class="btn btn-pri" data-a="verifypin">确认切换</button></div>
  `);
}

function openParentEditor(parent = null) {
  openModal(parent ? '编辑家长账号' : '添加家长账号', `
    <label for="parentNameIn">显示名称</label>
    <input type="text" id="parentNameIn" maxlength="30" value="${esc(parent?.name)}" placeholder="例如：妈妈">
    ${parent ? '' : '<label for="createParentPinIn">账号密码（6-16 位）</label><input type="password" maxlength="16" id="createParentPinIn" placeholder="输入 6-16 位密码">'}
    <div class="btn-row"><button class="btn btn-gho" data-a="closemodal">取消</button><button class="btn btn-pri" data-a="saveparent">保存</button></div>
  `);
}

const REWARD_ICONS = [
  ['娱乐', '🎮 游戏,📱 手机,📺 电视,🎬 电影,🎧 音乐,🎤 唱歌,🎲 桌游,🧩 拼图'],
  ['美食', '🍦 冰淇淋,🍰 蛋糕,🍕 披萨,🍔 汉堡,🍿 爆米花,🍫 巧克力,🍩 甜甜圈,🍓 草莓'],
  ['出游', '⛺ 露营,🎡 游乐园,🎢 过山车,🏖️ 海滩,🚲 骑行,🛝 滑梯,🪁 风筝,🚂 火车'],
  ['运动', '⚽ 足球,🏀 篮球,🏸 羽毛球,🏓 乒乓球,🏊 游泳,🛼 轮滑,🛹 滑板,🥋 武术'],
  ['兴趣', '📚 阅读,🎨 画画,🎹 钢琴,🎸 吉他,📷 摄影,🔭 观星,🪴 种植,🧱 积木'],
  ['礼物', '🎁 礼物,🧸 玩偶,🎈 气球,🎀 蝴蝶结,🌟 星星,🏅 奖牌,🏆 奖杯,🐾 宠物']
].map(([name, entries]) => ({ name, icons: entries.split(',').map(entry => entry.split(' ')) }));

function renderRewardIcons(index) {
  const known = REWARD_ICONS.some(group => group.icons.some(([icon]) => icon === window._rIcon));
  const group = REWARD_ICONS[index];
  const icons = !known && index === REWARD_ICONS.length - 1
    ? [[window._rIcon, '原有图标'], ...group.icons] : group.icons;
  return icons.map(([icon, label]) => {
    const selected = window._rIcon === icon;
    return `<button class="chip ${selected?'on':''}" data-a="pickricon" data-v="${esc(icon)}"
      aria-label="${label}" title="${label}" aria-pressed="${selected}">${esc(icon)}</button>`;
  }).join('');
}

function selectRewardIconButton(button) {
  for (const option of button.parentElement.querySelectorAll('button')) {
    const selected = option === button;
    option.classList.toggle('on', selected);
    option.setAttribute('aria-pressed', String(selected));
  }
}

function openChildPickerModal(){
  openModal('选择宝贝', childPickerRows());
}

function updateAvatarPreview(){
  const box = $('#avatarPreviewBox');
  if(box) box.innerHTML = renderAvatarInner({ name: ($('#childNameInput')?.value||'宝贝'), avatar: window._cAvatar, avatarImage: window._cAvatarImg });
  const rmBtn = $('#removeAvatarBtn');
  if(rmBtn) rmBtn.style.display = window._cAvatarImg ? 'inline-flex' : 'none';
}

let childSchoolStage = '';
let childSchoolGrade = '';

function schoolGradeButtons() {
  return (SCHOOL_GRADES[childSchoolStage] || []).map(label => {
    const value = schoolGradeValue(childSchoolStage, label);
    const selected = childSchoolGrade === value;
    return `<button class="chip ${selected?'on':''}" data-a="pickgrade" data-v="${value}" aria-pressed="${selected}">${label}</button>`;
  }).join('');
}

function openEditChildModal(childId){
  const c = childId ? S.children.find(x=>x.id===childId) : null;
  window._editChildId = childId || '';
  childSchoolGrade = c?.grade || '小学-1年级';
  childSchoolStage = Object.keys(SCHOOL_GRADES).find(stage =>
    SCHOOL_GRADES[stage].some(grade => schoolGradeValue(stage, grade) === childSchoolGrade)) || '';
  window._cAvatar = c ? c.avatar : '👦';
  window._cAvatarImg = c ? (c.avatarImage || '') : '';
  openModal(c ? '编辑宝贝档案' : '添加宝贝', `
    <label>头像照片或表情</label>
    <div class="avatar-editor">
      <div class="avatar avatar-lg" id="avatarPreviewBox">${renderAvatarInner({ name:c?.name||'宝贝', avatar:window._cAvatar, avatarImage:window._cAvatarImg })}</div>
      <div class="avatar-editor-actions">
        <button class="btn btn-pri btn-sm" data-a="pickavatarfile">📷 上传头像照片</button>
        <button class="btn btn-gray btn-sm" id="removeAvatarBtn" data-a="removeavatarfile" style="display:${window._cAvatarImg?'inline-flex':'none'}">移除照片</button>
        <input type="file" id="avatarUploadInput" accept="image/*" style="display:none">
      </div>
    </div>
    <div class="chips" id="avatarChips" style="margin-top:10px">
      ${['👦','👧','🧒','👶','🐣','🦁','🐰'].map(a=>`<button class="chip ${!window._cAvatarImg && window._cAvatar===a?'on':''}" data-a="pickavatar" data-v="${a}" style="font-size:20px">${a}</button>`).join('')}
    </div>
    <label>宝贝昵称</label>
    <input type="text" id="childNameInput" value="${c?esc(c.name):''}" placeholder="例如：呈呈">
    <label id="schoolStageLabel">学龄阶段</label>
    <div class="chips" id="schoolStageChips" role="group" aria-labelledby="schoolStageLabel">
      ${Object.keys(SCHOOL_GRADES).map(stage => {
        const selected = stage === childSchoolStage;
        return `<button class="chip ${selected?'on':''}" data-a="pickschoolstage" data-v="${stage}" aria-pressed="${selected}">${stage}</button>`;
      }).join('')}
    </div>
    <label id="schoolGradeLabel">具体年级</label>
    <div class="chips" id="gradeChips" role="group" aria-labelledby="schoolGradeLabel">
      ${schoolGradeButtons() || esc(childSchoolGrade)}
    </div>
    <div class="btn-row">
      <button class="btn btn-gho" data-a="closemodal">取消</button>
      <button class="btn btn-pri" data-a="savechild">保存</button>
    </div>
  `);
}

/* ===== 统一「＋ 布置作业」双标签弹窗（粘贴即解析 | 手动录入） ===== */
let _arrangeTab = 'ai'; // ai | manual
let _aiDraft = { tasks:[], ignored:[] };
let _aiDefaultSubj = 'auto';
let _aiRawText = '';
let _addItems = [];
let _addSubj = '语文';
let _addRead = false;
let _addRecord = false;
let _addPhoto = false;

function renderAIResult(){
  const box = $('#aiPreviewBox'); if(!box) return;
  const child = activeChild();
  if(!_aiDraft.tasks.length && !_aiDraft.ignored.length){ box.innerHTML = ''; return; }
  const enabledCnt = _aiDraft.tasks.filter(t => t.enabled).length;
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin:12px 0 8px">
      <b style="font-size:14px">已识别 ${_aiDraft.tasks.length} 项（已选 ${enabledCnt} 项）</b>
      <span style="font-size:11px;color:var(--sub)">点击学科可切换</span>
    </div>
    ${_aiDraft.tasks.map((t,i) => `
      <div class="parse-item ${t.enabled?'':'off'}">
        <div class="parse-top">
          <input type="checkbox" ${t.enabled?'checked':''} data-a="aitoggle" data-i="${i}" style="width:17px;height:17px">
          <button class="tag ${subjTagClass(t.subject)}" style="border:0;cursor:pointer" data-a="aisubjcycle" data-i="${i}">${esc(t.subject)}</button>
          <input class="parse-title" type="text" data-aiidx="${i}" value="${esc(t.title)}">
          <button class="btn btn-gray btn-sm" data-a="aipt" data-i="${i}" data-d="-1">−</button>
          <b style="color:var(--ora-2);min-width:20px;text-align:center">${t.points}</b>
          <button class="btn btn-gray btn-sm" data-a="aipt" data-i="${i}" data-d="1">+</button>
          ${i>0?`<button class="btn btn-gho btn-sm" data-a="aimergeup" data-i="${i}">↑ 并入</button>`:''}
        </div>
        ${t.detail?`<div class="parse-detail">${esc(t.detail)}</div>`:''}
      </div>
    `).join('')}
    ${_aiDraft.ignored.length ? `<div class="ignored-box">
      <div style="font-size:12px;font-weight:700;color:#666;margin-bottom:4px">已过滤元信息 / 表扬行（${_aiDraft.ignored.length}）</div>
      ${_aiDraft.ignored.map((line,idx)=>`<div class="ignored-row"><span>${esc(line)}</span><button class="btn btn-gho btn-sm" data-a="airestore" data-i="${idx}">恢复</button></div>`).join('')}
    </div>` : ''}
    <div class="btn-row">
      <button class="btn btn-gho" data-a="closemodal">取消</button>
      <button class="btn btn-pri" data-a="saveaiparsed" ${enabledCnt?'':'disabled'}>导入（${enabledCnt} 项）</button>
    </div>
  `;
}

function renderManualItems(){
  const box = $('#addItemsBox'); if(!box) return;
  box.innerHTML = _addItems.map((it, i) => `
    <div class="parse-item">
      <div class="parse-top">
        <span style="font-size:12px;color:#888">${i+1}.</span>
        <input class="parse-title" type="text" data-addidx="${i}" data-addfield="title" value="${esc(it.title)}" placeholder="输入作业标题">
        <button class="btn btn-gray btn-sm" data-a="addptminus" data-i="${i}">−</button>
        <b style="color:var(--ora-2);min-width:22px;text-align:center">${it.points}</b>
        <button class="btn btn-gray btn-sm" data-a="addptplus" data-i="${i}">+</button>
        <button class="btn btn-danger btn-sm" data-a="adddelitem" data-i="${i}">删</button>
      </div>
      <textarea data-addidx="${i}" data-addfield="detail" placeholder="可选：补充例句、词表或题目详情" style="min-height:54px;margin-top:8px;font-size:12px">${esc(it.detail||'')}</textarea>
    </div>
  `).join('');
}

function renderArrangeBody(){
  const child = activeChild();
  const body = $('#arrangeBody'); if(!body) return;
  if(_arrangeTab === 'ai'){
    body.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:10px 0 8px">
        <div class="chips" id="aiDefSubjChips" style="margin:0">
          ${['auto', ...child.subjects].map(s=>`<button class="chip ${_aiDefaultSubj===s?'on':''}" data-a="aidefsubj" data-v="${esc(s)}">${s==='auto'?'自动识别':esc(s)}</button>`).join('')}
        </div>
        <div style="display:flex;gap:6px">
          <button class="btn btn-gho btn-sm" data-a="fillaisample" data-v="cn">语文示例</button>
          <button class="btn btn-gho btn-sm" data-a="fillaisample" data-v="en">英语示例</button>
          <button class="btn btn-gho btn-sm" data-a="fillaisample" data-v="math">口算示例</button>
        </div>
      </div>
      <textarea id="aiRawInput" placeholder="直接粘贴老师发的群作业（粘贴后自动识别）…">${esc(_aiRawText)}</textarea>
      <div style="display:flex;justify-content:flex-end;margin-top:8px">
        <button class="btn btn-gho btn-sm" data-a="runaiparse">🔍 重新识别</button>
      </div>
      <div id="aiPreviewBox"></div>
    `;
    renderAIResult();
  } else {
    body.innerHTML = `
      <label>选择科目</label>
      <div class="chips" id="addSubjChips">${child.subjects.map(s=>`<button class="chip ${_addSubj===s?'on':''}" data-a="addpicksubj" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin:8px 0">
        <span style="font-size:13px;font-weight:600">开启语音读题（📖）</span>
        <button class="chip ${_addRead?'on':''}" id="addReadBtn" data-a="addtogread">${_addRead?'已开启':'关闭'}</button>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0 8px">
        <span style="font-size:13px;font-weight:600">开启朗读录音（🎙️）</span>
        <button class="chip ${_addRecord?'on':''}" id="addRecBtn" data-a="addtogrec">${_addRecord?'已开启':'自动识别'}</button>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0 8px">
        <span style="font-size:13px;font-weight:600">开启作业拍照</span>
        <button class="chip ${_addPhoto?'on':''}" id="addPhotoBtn" data-a="addtogphoto">${_addPhoto?'已开启':'自动识别'}</button>
      </div>
      <div id="addItemsBox"></div>
      <button class="btn btn-gho btn-block" data-a="addmoreitem">＋ 再加一条</button>
      <div class="btn-row">
        <button class="btn btn-gho" data-a="closemodal">取消</button>
        <button class="btn btn-pri" data-a="saveaddtasks">保存作业</button>
      </div>
    `;
    renderManualItems();
  }
}

function openArrangeModal(){
  const child = activeChild();
  _arrangeTab = 'ai';
  _aiDefaultSubj = S.subjectFilter !== '全部' ? S.subjectFilter : 'auto';
  _aiRawText = '';
  _aiDraft = { tasks:[], ignored:[] };
  _addSubj = S.subjectFilter !== '全部' ? S.subjectFilter : (child.subjects[0] || '语文');
  _addRead = false;
  _addRecord = false;
  _addPhoto = false;
  _addItems = [{ title:'', detail:'', points:child.preferences.homeworkPoints }];

  const today = todayStr();
  openModal('布置作业', `
    ${scheduleFields(today, today)}
    <div class="seg2" id="arrangeTabs">
      <button class="on" data-a="arrangetab" data-v="ai">✨ 粘贴识别</button>
      <button data-a="arrangetab" data-v="manual">✏️ 手动录入</button>
    </div>
    <div id="arrangeBody"></div>
  `, true);
  renderArrangeBody();
}

function renderRecoveryScreen(error, rawRecord) {
  rescueRecord = rawRecord || null;
  const isNewer = error?.message === 'BACKUP_NEWER_VERSION';
  const hasSnap = Boolean((migrationBackups && migrationBackups.length) || (rawRecord?.snapshots?.length));
  const detail = isNewer
    ? '本机数据由更新版本保存，当前页面版本较旧，已阻止写入以防止旧代码写乱新数据。'
    : '本机数据读取或版本校验失败，已暂停写入以保护原始资料。请先导出原始备份后再尝试恢复。';
  $('#contentScroll').innerHTML = `
    <div class="card rescue-card">
      <div class="card-h"><h2>🛡️ 数据安全保护模式</h2></div>
      <div class="warn-box">${esc(detail)}</div>
      <div style="font-size:12px;color:var(--sub);margin-top:10px">错误信息：${esc(error?.message || '未知错误')}</div>
      <div class="rescue-actions">
        ${rawRecord ? '<button type="button" class="btn btn-pri" data-a="rescueexport">📤 导出原始数据（JSON）</button>' : ''}
        ${hasSnap ? '<button type="button" class="btn btn-gho" data-a="rescuesnap">🕒 从最近有效快照恢复</button>' : ''}
        <button type="button" class="btn btn-gho" data-a="checkswupdate">🔄 检查并更新应用</button>
      </div>
    </div>
  `;
}

/* ===== 事件处理 ===== */
document.addEventListener('click', async e => {
  if (replacingState) return;
  const el = e.target.closest('[data-a]');
  const earlyAction = el?.dataset.a;
  if (earlyAction === 'reloadapp') { location.reload(); return; }
  if (earlyAction === 'rescueexport') {
    if (!rescueRecord) { toast('没有可导出的原始记录'); return; }
    downloadJsonFile(`motivation-raw-rescue-${todayStr(0)}.json`, {
      appId: 'chandler26-ipad-motivation-pwa',
      rescue: true,
      exportedAt: new Date().toISOString(),
      rawRecord: rescueRecord
    });
    toast('已导出原始资料备份');
    return;
  }
  if (earlyAction === 'rescuesnap') {
    const candidates = [
      ...migrationBackups.map(entry => {
        try { return { label: `升级备份 v${entry.fromVersion}→v${entry.toVersion} (${entry.createdAt})`, payload: JSON.parse(entry.rawRecord).state }; }
        catch { return null; }
      }),
      ...((rescueRecord?.snapshots || []).map(sp => {
        try { return { label: `${sp.label} (${sp.createdAt})`, payload: JSON.parse(sp.data) }; }
        catch { return null; }
      }))
    ].filter(Boolean);
    for (const item of candidates) {
      try {
        const res = readBackupStateWithMeta(item.payload);
        const recoveredSnapshots = Array.isArray(rescueRecord?.snapshots) ? rescueRecord.snapshots : [];
        const nextRev = await storage.save({ state: res.state, snapshots: recoveredSnapshots }, null);
        if (Number.isInteger(nextRev)) currentRevision = nextRev;
        toast('已从快照恢复：' + item.label);
        setTimeout(() => location.reload(), 400);
        return;
      } catch {}
    }
    toast('未找到可恢复的有效快照，请先导出原始数据');
    return;
  }
  if (earlyAction === 'checkswupdate') {
    try {
      if (!swRegistration && location.protocol !== 'file:') toast('正在连接应用更新服务…');
      const swController = await ensureOfflineWorker();
      if (!swController.supported) {
        toast(location.protocol === 'file:' ? '离线单文件模式无需在线更新检查' : '当前浏览环境无法检查更新，请从 Safari 打开应用');
        return;
      }
      const status = await swController.checkForUpdate();
      if (status === 'ready' || status === 'reload') {
        toast('发现新版本，点击「立即安全更新」即可升级');
      } else if (status === 'installing') {
        toast('正在下载新版，下载完成后会提示更新');
      } else {
        toast('当前已是最新版本' + (appBuildLabel ? ' · ' + appBuildLabel : ''));
      }
    } catch { toast('检查更新失败，请检查网络连接'); }
    return;
  }
  if (earlyAction === 'applyswupdate') {
    if (applyingAppUpdate) return;
    applyingAppUpdate = true;
    try {
      const swController = await ensureOfflineWorker();
      if (!swController.supported) {
        toast(location.protocol === 'file:' ? '离线单文件模式请直接替换 HTML 文件' : '当前浏览环境无法激活更新，请从 Safari 打开应用');
        return;
      }
      if (['ready','reload'].includes(swController.getUpdateStatus())) {
        if (activeSyncPromise) {
          toast('正在等待云同步完成…');
          await activeSyncPromise.catch(() => {});
        }
        if (['ready','reload'].includes(swController.getUpdateStatus())) {
          if (isCloudSyncConfigured(cloudSyncCfg)) await storage?.saveCloudConfig?.(cloudSyncCfg).catch(() => {});
          if (S) {
            snapshots = saveSnapshotEntry(S, snapshots, '应用更新前快照', 'rollback');
            if (!await saveState()) return;
          }
          if (await swController.applyUpdate()) return;
        }
      }
      const status = swController.getUpdateStatus();
      updateAvailable = status === 'ready' || status === 'reload';
      if (S) render();
      toast(updateAvailable ? '更新尚未完成，请稍后再试' : status === 'installing'
        ? '正在下载新版，下载完成后会提示更新' : '更新状态已刷新，请检查应用版本');
    } catch {
      toast('应用更新失败，请检查网络连接后重试');
    } finally {
      applyingAppUpdate = false;
    }
    return;
  }
  if (!S) return;
  if(e.target.classList.contains('mask')){ closeModal(); return; }
  if(!el) return;
  const a = el.dataset.a, v = el.dataset.v;
  const child = activeChild();

  switch(a){
    case 'closemodal': closeModal(); break;
    case 'gotab': S.tab = v; settingsSection = ''; petUiState = { ...petUiState, bathScrubActive: false, bathScrubCount: 0, sleeping: false }; saveState(); render(); break;
    case 'openchildpicker': openChildPickerModal(); break;
    case 'selectchild': {
      const next = S.children.find(item => item.id === v);
      if (!next) break;
      if (v !== child.id) resetFocusTimer(next);
      S.activeChildId = v; S.subjectFilter = '全部'; expandedDetails = {};
      closeModal(); saveState(); render(); toast('已切换到 ' + activeChild().name); break;
    }
    case 'openeditchild': if (S.role === 'parent' && S.children.some(item => item.id === v)) openEditChildModal(v); break;
    case 'opennewchild': if (S.role === 'parent') openEditChildModal(''); break;
    case 'pickavatarfile': { const inp = $('#avatarUploadInput'); if(inp) inp.click(); break; }
    case 'removeavatarfile': {
      window._cAvatarImg = '';
      document.querySelectorAll('#avatarChips button').forEach(b=>b.classList.toggle('on',b.dataset.v===window._cAvatar));
      updateAvatarPreview(); break;
    }
    case 'pickavatar': {
      window._cAvatar = v;
      window._cAvatarImg = '';
      document.querySelectorAll('#avatarChips button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
      updateAvatarPreview(); break;
    }
    case 'pickschoolstage': {
      if (!Object.hasOwn(SCHOOL_GRADES, v) || v === childSchoolStage) break;
      childSchoolStage = v;
      childSchoolGrade = '';
      $('#schoolStageChips').querySelectorAll('button').forEach(button => {
        const selected = button === el;
        button.classList.toggle('on', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
      $('#gradeChips').innerHTML = schoolGradeButtons();
      break;
    }
    case 'pickgrade': {
      childSchoolGrade = v;
      $('#gradeChips').querySelectorAll('button').forEach(button => {
        const selected = button === el;
        button.classList.toggle('on', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
      break;
    }
    case 'savechild': {
      if (S.role !== 'parent') break;
      const name = ($('#childNameInput').value || '').trim();
      if(!name){ toast('请输入宝贝昵称'); break; }
      if(!childSchoolGrade){ toast('请选择具体年级'); break; }
      if(window._editChildId){
        const c = S.children.find(x=>x.id===window._editChildId);
        if(c){ c.name = name; c.grade = childSchoolGrade; c.avatar = window._cAvatar; c.avatarImage = window._cAvatarImg || ''; c.updatedAt = Date.now(); }
        toast('宝贝档案已更新');
      } else {
        const nc = makeInitialChild(name, childSchoolGrade, window._cAvatar);
        nc.avatarImage = window._cAvatarImg || '';
        nc.updatedAt = Date.now();
        S.children.push(nc); S.activeChildId = nc.id;
        resetFocusTimer(nc);
        toast('已添加宝贝：' + name);
      }
      closeModal(); saveState(); render(); break;
    }

    case 'pickdate': selectHomeworkDate(v); saveState(); render(); break;
    case 'togglecal': S.calExpanded = !S.calExpanded; saveState(); render(); break;
    case 'togglehabitcal': S.habitCalExpanded = !S.habitCalExpanded; saveState(); render(); break;
    case 'prem': S.month--; if(S.month<0){S.month=11;S.year--;} saveState(); render(); break;
    case 'nxtm': S.month++; if(S.month>11){S.month=0;S.year++;} saveState(); render(); break;
    case 'calhelp': {
      openModal('日历图例说明', `
        <div class="cal-legend-row"><div class="cal-legend-demo"><span class="cal-badge done">✓</span>12</div><span>当日作业或习惯已全部完成</span></div>
        <div class="cal-legend-row"><div class="cal-legend-demo"><span class="cal-badge">3</span>12</div><span>今日或历史日期未完成数量</span></div>
        <div class="cal-legend-row"><div class="cal-legend-demo"><span class="cal-badge future">2</span>15</div><span>未来日期已排期未完成数量</span></div>
        <div class="cal-legend-row"><div class="cal-legend-demo" style="box-shadow:inset 0 0 0 1.8px var(--ora-2);color:var(--ora-3)">7</div><span>今日日期高亮边框</span></div>
        <button class="btn btn-gho btn-block" style="margin-top:12px" data-a="closemodal">知道了</button>
      `);
      break;
    }
    case 'subfilter': S.subjectFilter = v; render(); break;
    case 'toggledetail': expandedDetails[v] = !expandedDetails[v]; render(); break;
    case 'readtask': {
      const t = child.tasks.find(x=>x.id===v);
      if(t) speakText(t.title + (t.detail ? '。' + t.detail : ''));
      break;
    }
    case 'complete': {
      if (S.role !== 'child') break;
      completeHomeworkTask(child, v);
      break;
    }
    case 'gotopethome': {
      closeModal(); S.tab = 'pets'; S.petSub = 'care'; saveState(); render(); break;
    }
    case 'uncomplete': {
      const t = tasksForDate(child, S.date).find(x => x.id === v);
      if (!t || getTaskStatus(t, S.date) !== 'done') break;
      if (S.role === 'child') {
        if (!canChildCompleteOnDate(child, S.date)) {
          toast('历史日期已锁定，请联系家长取消');
          break;
        }
      } else if (S.role !== 'parent') {
        break;
      }
      const pts = uncompleteTask(child, v, S.date);
      if (pts) { saveState(); render(); toast(`已取消完成，扣回 ${pts} 积分`); }
      else toast('可用积分不足，无法撤销作业完成');
      break;
    }
    case 'deltask': {
      if(S.role !== 'parent') break;
      const victim = child.tasks.find(x => x.id === v);
      if (!victim) break;
      if (getTaskStatus(victim, S.date) === 'done') {
        toast('已完成的作业需先取消完成才能删除');
        break;
      }
      if (victim.recordings) {
        for (const rec of getAllTaskRecordings(victim)) {
          if (rec?.blobId && storage?.deleteMediaBlob) storage.deleteMediaBlob(rec.blobId).catch(() => {});
          if (rec?.remotePath && isCloudSyncConfigured(cloudSyncCfg)) deleteRecordingFromCloud(cloudSyncCfg, rec.remotePath).catch(() => {});
        }
      }
      if (victim.photos) {
        for (const photo of getAllTaskPhotos(victim)) {
          if (photo?.blobId && storage?.deleteMediaBlob) storage.deleteMediaBlob(photo.blobId).catch(() => {});
          if (photo?.remotePath && isCloudSyncConfigured(cloudSyncCfg)) deleteRecordingFromCloud(cloudSyncCfg, photo.remotePath).catch(() => {});
        }
      }
      child.tombstones ??= { tasks: {}, habits: {}, rewards: {} };
      child.tombstones.tasks[v] = Date.now();
      child.updatedAt = Date.now();
      child.tasks = child.tasks.filter(x=>x.id!==v); saveState(); render(); toast('已删除作业'); break;
    }
    case 'edittask': {
      if (S.role !== 'parent') break;
      const task = child.tasks.find(item => item.id === v);
      if (!task) break;
      if (getTaskStatus(task, S.date) === 'done') {
        toast('已完成的作业需先取消完成才能编辑');
        break;
      }
      openTaskEditor(child, task);
      break;
    }
    case 'taskscheduleinfo': {
      const task = child.tasks.find(item => item.id === v);
      if (!task) break;
      openModal('周期作业信息', `
        <dl class="task-schedule-info">
          <dt>起止日期</dt><dd>${esc(task.date)} 至 ${esc(task.endDate || '无截止日期')}</dd>
          <dt>频次</dt><dd>${esc(formatTaskScheduleLabel(task))}</dd>
          ${task.frequency === 'ebbinghaus' ? '<dt>记忆节点</dt><dd>第 0、1、2、4、7、15 天</dd>' : ''}
        </dl>
        <button class="btn btn-gho btn-block" data-a="closemodal">知道了</button>`);
      break;
    }
    case 'toggleweekday': {
      const pressed = el.classList.toggle('on');
      el.setAttribute('aria-pressed', String(pressed));
      break;
    }
    case 'dpopen': {
      const target = v === 'end' ? 'end' : 'start';
      if (dpState?.target === target) {
        dpState = null;
      } else {
        const curVal = target === 'start' ? $('#taskStartDate')?.value : $('#taskEndDate')?.value;
        const refVal = curVal || $('#taskStartDate')?.value || todayStr();
        dpState = {
          target,
          ...dpParseYearMonth(refVal),
          allowOpenEnd: el.dataset.openEnd === '1'
        };
      }
      syncScheduleDateUI();
      break;
    }
    case 'dpclose': {
      dpState = null;
      syncScheduleDateUI();
      break;
    }
    case 'dpprevmonth': {
      if (!dpState) break;
      dpState.month -= 1;
      if (dpState.month < 0) { dpState.month = 11; dpState.year -= 1; }
      renderDatePickerPanel();
      break;
    }
    case 'dpnextmonth': {
      if (!dpState) break;
      dpState.month += 1;
      if (dpState.month > 11) { dpState.month = 0; dpState.year += 1; }
      renderDatePickerPanel();
      break;
    }
    case 'dppickday':
    case 'dpquick': {
      if (!dpState) break;
      dpApplyDate(dpState.target, v ?? '');
      break;
    }
    case 'editedtasksubject': {
      if (S.role !== 'parent') break;
      $('#editTaskSubjects').querySelectorAll('button').forEach(button => {
        const selected = button === el;
        button.classList.toggle('on', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
      break;
    }
    case 'toggleedittaskrec': {
      const pressed = el.classList.toggle('on');
      el.setAttribute('aria-pressed', String(pressed));
      el.textContent = pressed ? '已开启' : '关闭';
      break;
    }
    case 'toggleedittaskphoto': {
      const pressed = el.classList.toggle('on');
      el.setAttribute('aria-pressed', String(pressed));
      el.textContent = pressed ? '已开启' : '关闭';
      break;
    }
    case 'saveedittask': {
      if (S.role !== 'parent') break;
      const task = child.tasks.find(item => item.id === v);
      if (!task) break;
      if (getTaskStatus(task, S.date) === 'done') {
        toast('已完成的作业需先取消完成才能编辑');
        break;
      }
      const title = $('#editTaskTitle').value.trim();
      const detail = $('#editTaskDetail').value.trim();
      const subject = $('#editTaskSubjects .on')?.dataset.v;
      const points = $('#editTaskPoints').valueAsNumber;
      if (!title) { toast('请输入作业标题'); break; }
      if (subject !== task.subject && !child.subjects.includes(subject)) { toast('请选择科目'); break; }
      if (!Number.isInteger(points) || points < 1 || points > 100) {
        toast('完成积分须为 1–100 的整数');
        break;
      }
      const schedule = readTaskSchedule(task.repeat && !task.endDate);
      if (!schedule) break;
      const needRecording = $('#editTaskRecBtn') ? $('#editTaskRecBtn').classList.contains('on') : isReadingTask(task);
      const needPhoto = $('#editTaskPhotoBtn') ? $('#editTaskPhotoBtn').classList.contains('on') : isWritingTask(task);
      if (S.subjectFilter === task.subject) S.subjectFilter = subject;
      Object.assign(task, { title, detail, subject, needRecording, needPhoto, updatedAt: Date.now() });
      updateTaskPoints(task, points);
      updateTaskSchedule(task, schedule);
      child.updatedAt = Date.now();
      closeModal(); saveState(); render(); toast('作业已更新');
      break;
    }
    case 'openrecordmodal': {
      const task = child.tasks.find(item => item.id === v);
      if (!task) break;
      await openRecordModal(child, task, el.dataset.date || S.date);
      break;
    }
    case 'startrecording': {
      const task = child.tasks.find(item => item.id === v);
      const dateStr = el.dataset.date || S.date;
      if (!task) break;
      if (getTaskRecordings(task, dateStr).length >= 10) {
        toast('单个任务当天最多保留 10 段录音，可先删除旧录音');
        break;
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        toast('当前环境不支持麦克风录音，请使用 HTTPS 或本机地址并允许麦克风权限');
        break;
      }
      cancelActiveRecording();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = pickSupportedAudioMime();
        const mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        const chunks = [];
        mediaRecorder.ondataavailable = ev => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        const st = { mediaRecorder, stream, chunks, timerId: null, seconds: 0, taskId: task.id, dateStr, mimeType };
        activeRecState = st;
        mediaRecorder.start();
        st.timerId = setInterval(() => {
          if (activeRecState !== st) return;
          st.seconds += 1;
          const timerEl = $('#recElapsed');
          if (timerEl) timerEl.textContent = formatRecordDuration(st.seconds);
          if (st.seconds >= 600) {
            document.querySelector('[data-a="stoprecording"]')?.click();
          }
        }, 1000);
        const box = $('#recStatusBox');
        if (box) {
          box.innerHTML = `<div class="rec-live-box">
            <div class="rec-live-status"><span class="rec-dot"></span><span>正在录音 · <span id="recElapsed">0:00</span></span></div>
            <div class="btn-row" style="margin-top:4px">
              <button class="btn btn-pri" data-a="stoprecording">⏹ 停止并保存</button>
              <button class="btn btn-gho" data-a="cancelrecording">取消</button>
            </div>
          </div>`;
        }
      } catch {
        cancelActiveRecording();
        toast('无法开启麦克风，请检查浏览器的麦克风权限设置');
      }
      break;
    }
    case 'cancelrecording': {
      const st = activeRecState;
      cancelActiveRecording();
      const task = st ? child.tasks.find(item => item.id === st.taskId) : null;
      if (task) await openRecordModal(child, task, st.dateStr);
      break;
    }
    case 'stoprecording': {
      const st = activeRecState;
      if (!st || !st.mediaRecorder) break;
      activeRecState = null;
      if (st.timerId) clearInterval(st.timerId);
      const task = child.tasks.find(item => item.id === st.taskId);
      try {
        await new Promise(resolve => {
          if (st.mediaRecorder.state === 'inactive') { resolve(); return; }
          st.mediaRecorder.addEventListener('stop', resolve, { once: true });
          st.mediaRecorder.stop();
        });
      } finally {
        try { st.stream?.getTracks().forEach(t => t.stop()); } catch {}
      }
      if (!task) break;
      const actualMime = st.mediaRecorder.mimeType || st.mimeType || 'audio/mp4';
      const blob = new Blob(st.chunks, { type: actualMime });
      if (!blob.size) {
        toast('录音时间太短，请重试');
        await openRecordModal(child, task, st.dateStr);
        break;
      }
      const durationSec = Math.max(1, st.seconds || 1);
      const blobId = 'rec_' + uid();
      const createdAt = nowStamp();
      try {
        await storage.saveMediaBlob({ id: blobId, blob, mimeType: actualMime, durationSec, createdAt });
      } catch {
        toast('保存录音失败，请重试');
        break;
      }
      const list = addTaskRecording(task, st.dateStr, { blobId, durationSec, mimeType: actualMime, recordedAt: createdAt, createdAt: Date.now() });
      await saveState();
      render();
      await openRecordModal(child, task, st.dateStr);
      toast(`已保存第 ${list.length} 段录音`);
      void triggerBackgroundAudioSync({ skipPrefetch: true });
      break;
    }
    case 'retryrecordingclip': {
      const task = child.tasks.find(item => item.id === v);
      const dateStr = el.dataset.date || S.date;
      const blobId = el.dataset.blob || '';
      if (!task || !blobId) break;
      const rec = getTaskRecordings(task, dateStr).find(r => r.blobId === blobId);
      if (!rec) break;
      if (rec.remotePath && isCloudSyncConfigured(cloudSyncCfg)) {
        const slotEl = findOpenClipSlotEl(blobId);
        if (slotEl) slotEl.innerHTML = buildRecordingClipSlotHtml(task.id, dateStr, rec, { status: 'loading' });
        void hydrateRecordModalClip(child.id, task.id, dateStr, rec, activeRecordModal?.token || recordModalTokenSeq);
      } else {
        if (isCloudSyncConfigured(cloudSyncCfg)) {
          await runCloudSync(true);
        }
        const refreshedChild = activeChild();
        const refreshedTask = refreshedChild?.tasks?.find(item => item.id === v);
        if (refreshedTask && activeRecordModal && activeRecordModal.taskId === v && activeRecordModal.dateStr === dateStr) {
          await openRecordModal(refreshedChild, refreshedTask, dateStr);
        }
      }
      break;
    }
    case 'deleterecording': {
      const task = child.tasks.find(item => item.id === v);
      const dateStr = el.dataset.date || S.date;
      if (!task) break;
      const blobId = el.dataset.blob || '';
      if (blobId) {
        const removed = removeTaskRecording(task, dateStr, blobId);
        if (removed?.blobId && storage?.deleteMediaBlob) storage.deleteMediaBlob(removed.blobId).catch(() => {});
        if (removed?.remotePath && isCloudSyncConfigured(cloudSyncCfg)) deleteRecordingFromCloud(cloudSyncCfg, removed.remotePath).catch(() => {});
      } else {
        const allOld = getTaskRecordings(task, dateStr);
        clearTaskRecording(task, dateStr);
        for (const oldRec of allOld) {
          if (oldRec?.blobId && storage?.deleteMediaBlob) storage.deleteMediaBlob(oldRec.blobId).catch(() => {});
          if (oldRec?.remotePath && isCloudSyncConfigured(cloudSyncCfg)) deleteRecordingFromCloud(cloudSyncCfg, oldRec.remotePath).catch(() => {});
        }
      }
      await saveState();
      render();
      await openRecordModal(child, task, dateStr);
      toast(blobId ? '该段录音已删除' : '当天全部录音已删除');
      break;
    }
    case 'completefromrec': {
      if (S.role !== 'child') break;
      closeModal();
      completeHomeworkTask(child, v);
      break;
    }
    case 'openphotomodal': {
      const task = child.tasks.find(item => item.id === v);
      if (!task) break;
      await openPhotoModal(child, task, el.dataset.date || S.date);
      break;
    }
    case 'pickphotocamera': {
      const task = child.tasks.find(item => item.id === v);
      const dateStr = el.dataset.date || S.date;
      if (!task) break;
      if (getTaskPhotos(task, dateStr).length >= PHOTO_MAX_PER_TASK_DAY) {
        toast(`单个任务当天最多保留 ${PHOTO_MAX_PER_TASK_DAY} 张照片，可先删除旧照片`);
        break;
      }
      const inp = $('#photoCameraInput');
      if (inp) inp.click();
      break;
    }
    case 'pickphotoalbum': {
      const task = child.tasks.find(item => item.id === v);
      const dateStr = el.dataset.date || S.date;
      if (!task) break;
      if (getTaskPhotos(task, dateStr).length >= PHOTO_MAX_PER_TASK_DAY) {
        toast(`单个任务当天最多保留 ${PHOTO_MAX_PER_TASK_DAY} 张照片，可先删除旧照片`);
        break;
      }
      const inp = $('#photoAlbumInput');
      if (inp) inp.click();
      break;
    }
    case 'deletephoto': {
      const task = child.tasks.find(item => item.id === v);
      const dateStr = el.dataset.date || S.date;
      if (!task) break;
      const blobId = el.dataset.blob || '';
      if (blobId) {
        const removed = removeTaskPhoto(task, dateStr, blobId);
        if (removed?.blobId && storage?.deleteMediaBlob) storage.deleteMediaBlob(removed.blobId).catch(() => {});
        if (removed?.remotePath && isCloudSyncConfigured(cloudSyncCfg)) deleteRecordingFromCloud(cloudSyncCfg, removed.remotePath).catch(() => {});
      } else {
        const allOld = getTaskPhotos(task, dateStr);
        clearTaskPhotos(task, dateStr);
        for (const oldPhoto of allOld) {
          if (oldPhoto?.blobId && storage?.deleteMediaBlob) storage.deleteMediaBlob(oldPhoto.blobId).catch(() => {});
          if (oldPhoto?.remotePath && isCloudSyncConfigured(cloudSyncCfg)) deleteRecordingFromCloud(cloudSyncCfg, oldPhoto.remotePath).catch(() => {});
        }
      }
      await saveState();
      render();
      await openPhotoModal(child, task, dateStr);
      toast(blobId ? '该张照片已删除' : '当天全部照片已清空');
      break;
    }
    case 'retryphotoclip': {
      const task = child.tasks.find(item => item.id === v);
      const dateStr = el.dataset.date || S.date;
      const blobId = el.dataset.blob || '';
      if (!task || !blobId) break;
      const photo = getTaskPhotos(task, dateStr).find(p => p.blobId === blobId);
      if (!photo) break;
      if (photo.remotePath && isCloudSyncConfigured(cloudSyncCfg)) {
        const slotEl = findOpenPhotoSlotEl(blobId);
        if (slotEl) slotEl.innerHTML = buildPhotoSlotHtml(task.id, dateStr, photo, { status: 'loading' });
        void hydratePhotoModalItem(child.id, task.id, dateStr, photo, activePhotoModal?.token || photoModalTokenSeq);
      } else {
        if (isCloudSyncConfigured(cloudSyncCfg)) await runCloudSync(true);
        const refreshedChild = activeChild();
        const refreshedTask = refreshedChild?.tasks?.find(item => item.id === v);
        if (refreshedTask && activePhotoModal && activePhotoModal.taskId === v && activePhotoModal.dateStr === dateStr) {
          await openPhotoModal(refreshedChild, refreshedTask, dateStr);
        }
      }
      break;
    }
    case 'zoomhomeworkphoto': {
      if (el.dataset.src) openPhotoLightbox(el.dataset.src);
      break;
    }
    case 'closephotolightbox': {
      closePhotoLightbox();
      break;
    }
    case 'completefromphoto': {
      if (S.role !== 'child') break;
      closeModal();
      completeHomeworkTask(child, v);
      break;
    }

    case 'openaddsubj': {
      if(S.role !== 'parent') break;
      openSubjectManagerModal(child);
      break;
    }
    case 'savenewsubj': {
      if(S.role !== 'parent') break;
      const s = ($('#newSubjInput')?.value || '').trim();
      if(!s){ toast('请输入科目名称'); break; }
      if(child.subjects.includes(s)){ toast('该科目已存在'); break; }
      child.subjects.push(s);
      saveState(); render(); openSubjectManagerModal(child); toast('已添加科目：' + s); break;
    }
    case 'movesubj': {
      if(S.role !== 'parent') break;
      const idx = Number(v), delta = Number(el.dataset.d);
      const nextIdx = idx + delta;
      if(idx < 0 || nextIdx < 0 || nextIdx >= child.subjects.length) break;
      [child.subjects[idx], child.subjects[nextIdx]] = [child.subjects[nextIdx], child.subjects[idx]];
      saveState(); render(); openSubjectManagerModal(child); break;
    }
    case 'delsubj': {
      if(S.role !== 'parent' || v === '其他' || child.subjects.length <= 1) break;
      if(!child.subjects.includes('其他')) child.subjects.push('其他');
      child.tasks.forEach(t => { if(t.subject === v) t.subject = '其他'; });
      child.subjects = child.subjects.filter(s => s !== v);
      if(S.subjectFilter === v) S.subjectFilter = '全部';
      saveState(); render(); openSubjectManagerModal(child); toast(`已删除「${v}」，相关作业已归入其他`); break;
    }

    /* 统一布置作业弹窗 */
    case 'openarrange': if(S.role==='parent') openArrangeModal(); break;
    case 'arrangetab': {
      _arrangeTab = v;
      document.querySelectorAll('#arrangeTabs button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
      renderArrangeBody(); break;
    }
    case 'aidefsubj': {
      _aiDefaultSubj = v;
      document.querySelectorAll('#aiDefSubjChips button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
      if(_aiRawText.trim()){ _aiDraft = parseHomeworkText(_aiRawText, _aiDefaultSubj, child.subjects, child.preferences.homeworkPoints); renderAIResult(); }
      break;
    }
    case 'fillaisample': {
      const inp = $('#aiRawInput'); if(!inp) break;
      if(v==='cn'){ inp.value = SAMPLE_CN; _aiDefaultSubj='auto'; }
      else if(v==='en'){ inp.value = SAMPLE_EN; _aiDefaultSubj='英语'; }
      else { inp.value = SAMPLE_MATH; _aiDefaultSubj='数学'; }
      _aiRawText = inp.value;
      document.querySelectorAll('#aiDefSubjChips button').forEach(b=>b.classList.toggle('on',b.dataset.v===_aiDefaultSubj));
      _aiDraft = parseHomeworkText(_aiRawText, _aiDefaultSubj, child.subjects, child.preferences.homeworkPoints);
      renderAIResult(); break;
    }
    case 'runaiparse': {
      const raw = ($('#aiRawInput')?.value || '').trim();
      if(!raw){ toast('请先粘贴作业文本'); break; }
      _aiRawText = raw;
      _aiDraft = parseHomeworkText(raw, _aiDefaultSubj, child.subjects, child.preferences.homeworkPoints);
      renderAIResult(); break;
    }
    case 'aitoggle': { const i=+el.dataset.i; _aiDraft.tasks[i].enabled = !_aiDraft.tasks[i].enabled; renderAIResult(); break; }
    case 'aisubjcycle': {
      const i=+el.dataset.i, t=_aiDraft.tasks[i];
      const idx = child.subjects.indexOf(t.subject);
      t.subject = child.subjects[(idx + 1) % child.subjects.length];
      renderAIResult(); break;
    }
    case 'aipt': { const i=+el.dataset.i, d=+el.dataset.d; _aiDraft.tasks[i].points=Math.max(1,Math.min(100,_aiDraft.tasks[i].points+d)); renderAIResult(); break; }
    case 'aimergeup': {
      const i=+el.dataset.i; if(i<=0) break;
      const cur=_aiDraft.tasks[i], prev=_aiDraft.tasks[i-1];
      const addPart = cur.title + (cur.detail ? '\n' + cur.detail : '');
      prev.detail = prev.detail ? (prev.detail + '\n' + addPart) : addPart;
      _aiDraft.tasks.splice(i,1);
      renderAIResult(); toast('已并入上一条详情'); break;
    }
    case 'airestore': {
      const idx=+el.dataset.i, line=_aiDraft.ignored.splice(idx,1)[0];
      _aiDraft.tasks.push({ id:uid(), enabled:true, subject:_aiDefaultSubj==='auto'?guessSubjectByText(line,'语文'):_aiDefaultSubj, title:line, detail:'', points:child.preferences.homeworkPoints });
      renderAIResult(); break;
    }
    case 'saveaiparsed': {
      const picked = _aiDraft.tasks.filter(t=>t.enabled && t.title.trim());
      if(!picked.length) break;
      const schedule = readTaskSchedule();
      if (!schedule) break;
      picked.slice().reverse().forEach(t => {
        const text = t.title.trim() + ' ' + (t.detail || '').trim();
        child.tasks.unshift({
          id:uid(), ...schedule, subject:t.subject, title:t.title.trim(), detail:(t.detail||'').trim(),
          points:t.points, read:false, ...(isReadingText(text) ? { needRecording: true } : {}), ...(isWritingText(text) ? { needPhoto: true } : {}), completions:{}, recordings:{}, photos:{}, updatedAt: Date.now()
        });
      });
      selectHomeworkDate(firstTaskDate(schedule));
      closeModal(); saveState(); render(); toast(`成功导入 ${picked.length} 项作业`); break;
    }
    case 'addpicksubj': _addSubj = v; document.querySelectorAll('#addSubjChips button').forEach(b=>b.classList.toggle('on',b.dataset.v===v)); break;
    case 'addtogread': _addRead = !_addRead; el.classList.toggle('on',_addRead); el.textContent = _addRead ? '已开启' : '关闭'; break;
    case 'addtogrec': _addRecord = !_addRecord; el.classList.toggle('on',_addRecord); el.textContent = _addRecord ? '已开启' : '自动识别'; break;
    case 'addtogphoto': _addPhoto = !_addPhoto; el.classList.toggle('on',_addPhoto); el.textContent = _addPhoto ? '已开启' : '自动识别'; break;
    case 'addmoreitem': _addItems.push({title:'',detail:'',points:child.preferences.homeworkPoints}); renderManualItems(); break;
    case 'addptminus': { const i=+el.dataset.i; _addItems[i].points=Math.max(1,_addItems[i].points-1); renderManualItems(); break; }
    case 'addptplus': { const i=+el.dataset.i; _addItems[i].points=Math.min(100,_addItems[i].points+1); renderManualItems(); break; }
    case 'adddelitem': { if(_addItems.length>1) _addItems.splice(+el.dataset.i,1); renderManualItems(); break; }
    case 'saveaddtasks': {
      const valid = _addItems.filter(x=>x.title.trim());
      if(!valid.length){ toast('请填写至少一项作业内容'); break; }
      const schedule = readTaskSchedule();
      if (!schedule) break;
      valid.reverse().forEach(it => {
        child.tasks.unshift({
          id:uid(), ...schedule, subject:_addSubj, title:it.title.trim(), detail:(it.detail||'').trim(),
          points:it.points, read:_addRead, ...(_addRecord ? { needRecording: true } : {}), ...(_addPhoto ? { needPhoto: true } : {}), completions:{}, recordings:{}, photos:{}, updatedAt: Date.now()
        });
      });
      selectHomeworkDate(firstTaskDate(schedule));
      closeModal(); saveState(); render(); toast(`已添加 ${valid.length} 项作业`); break;
    }

    /* 习惯 */
    case 'checkhabit': {
      const today = todayStr();
      const allowed = S.role === 'parent' ? S.date <= today : canChildCompleteOnDate(child, S.date, today);
      if (!allowed) {
        toast(S.date > today ? '未到日期暂不可打卡' : '家长暂未开启历史补打卡');
        break;
      }
      const h = child.habits.find(x=>x.id===v); if(!h) break;
      const idx = h.dates.indexOf(S.date);
      if (idx >= 0 && !recordPointMutation(child, 'revert_earn', h.points, '取消习惯打卡：'+h.name, h.emoji, { date: S.date })) {
        toast('可用积分不足，无法取消打卡');
        break;
      }
      const nowTs = Date.now();
      h.dateMeta ??= {};
      h.updatedAt = nowTs;
      if(idx >= 0){
        h.dates.splice(idx, 1);
        h.dateMeta[S.date] = { checked: false, at: nowTs };
        child.petTreats = Math.max(0, (child.petTreats || 0) - 1);
        toast('已取消打卡');
      } else {
        h.dates.push(S.date);
        h.dateMeta[S.date] = { checked: true, at: nowTs };
        child.petTreats = (child.petTreats || 0) + 1;
        recordPointMutation(child, 'earn', h.points, '习惯打卡：'+h.name, h.emoji);
        toast(`打卡成功 +${h.points} 积分 · 🍪 +1 口粮`);
      }
      saveState(); render(); break;
    }
    case 'openhabit': {
      openModal('添加习惯', `
        <label>习惯名称</label><input type="text" id="hNameIn" placeholder="例如：练字 10 分钟">
        <label>图标</label><div class="chips" id="hIconChips">${['🌅','📚','🎒','✏️','🎹','🏃','🧹'].map((ic,i)=>`<button class="chip ${i===0?'on':''}" data-a="pickhicon" data-v="${ic}" style="font-size:18px">${ic}</button>`).join('')}</div>
        <label>每次奖励积分</label><input type="number" id="hPtsIn" value="5" min="1">
        <div class="btn-row"><button class="btn btn-gho" data-a="closemodal">取消</button><button class="btn btn-pri" data-a="savehabit">保存</button></div>
      `);
      window._hIcon = '🌅'; break;
    }
    case 'pickhicon': window._hIcon=v; document.querySelectorAll('#hIconChips button').forEach(b=>b.classList.toggle('on',b.dataset.v===v)); break;
    case 'savehabit': {
      const n=($('#hNameIn').value||'').trim(); if(!n){ toast('请输入习惯名称'); break; }
      child.habits.unshift({ id:uid(), name:n, emoji:window._hIcon||'🌅', points:Math.max(1,parseInt($('#hPtsIn').value,10)||5), dates:[], dateMeta:{}, updatedAt: Date.now() });
      closeModal(); saveState(); render(); toast('习惯已添加'); break;
    }
    case 'delhabit': {
      if (S.role !== 'parent') break;
      child.tombstones ??= { tasks: {}, habits: {}, rewards: {} };
      child.tombstones.habits[v] = Date.now();
      child.habits = child.habits.filter(h=>h.id!==v);
      saveState(); render(); toast('已删除习惯'); break;
    }

    /* 番茄钟 */
    case 'toggletimer': {
      timerState.running = !timerState.running;
      timerState.completed = false;
      if(timerState.running){
        if(!timerHandle) timerHandle = setInterval(()=>{
          if(!timerState.running) return;
          timerState.seconds--;
          if(timerState.seconds <= 0){
            timerState.running = false;
            timerState.completed = true;
            clearInterval(timerHandle);
            timerHandle = null;
            const c = activeChild();
            timerState.seconds = (c.focusConfig.minutes||25)*60;
            timerState.round = timerState.round >= c.focusConfig.totalRounds ? 1 : timerState.round + 1;
            c.focusStats.rounds++;
            c.focusStats.minutes += c.focusConfig.minutes || 25;
            if (focusTaskId) {
              const linkedTask = tasksForDate(c, S.date).find(t => t.id === focusTaskId);
              if (linkedTask) recordTaskDuration(linkedTask, S.date, c.focusConfig.minutes || 25);
            }
            recordPointMutation(c, 'earn', c.focusConfig.rewardPoints || 5, '完成一轮番茄专注', '🍅');
            const petBonus = awardPetFocusBonus(c);
            saveState(); render();
            toast(`🎉 完成一轮专注！+${c.focusConfig.rewardPoints||5} 积分 · 🍪 +1 口粮${petBonus.hasPet ? ' · 宠物+10 EXP' : ''}`);
            return;
          }
          const t=$('#tTime'); if(t) t.textContent=`${pad(Math.floor(timerState.seconds/60))}:${pad(timerState.seconds%60)}`;
          const cir=$('#tCircle'); if(cir){ const tot=(activeChild().focusConfig.minutes||25)*60; cir.style.strokeDashoffset=(640.9*(1-timerState.seconds/tot)).toFixed(1); }
        }, 1000);
      } else { clearInterval(timerHandle); timerHandle = null; }
      render(); break;
    }
    case 'resettimer': {
      resetFocusTimer(child);
      render(); toast('已重置计时'); break;
    }
    case 'openfocuscfg': {
      if (S.role !== 'parent') break;
      openModal('⚙️ 设置番茄专注', `
        <label>单轮专注时长（分钟）</label><input type="number" id="fMinIn" value="${child.focusConfig.minutes}" min="1" max="90">
        <label>每日目标轮次</label><input type="number" id="fRoundIn" value="${child.focusConfig.totalRounds}" min="1" max="12">
        <label>每轮奖励积分</label><input type="number" id="fPtsIn" value="${child.focusConfig.rewardPoints}" min="1" max="50">
        <div class="btn-row"><button class="btn btn-gho" data-a="closemodal">取消</button><button class="btn btn-pri" data-a="savefocuscfg">保存</button></div>
      `);
      break;
    }
    case 'savefocuscfg': {
      if (S.role !== 'parent') break;
      child.focusConfig.minutes = Math.min(90, Math.max(1, parseInt($('#fMinIn').value,10)||25));
      child.focusConfig.totalRounds = Math.min(12, Math.max(1, parseInt($('#fRoundIn').value,10)||4));
      child.focusConfig.rewardPoints = Math.min(50, Math.max(1, parseInt($('#fPtsIn').value,10)||5));
      resetFocusTimer(child);
      closeModal(); saveState(); render(); toast('番茄设置已更新'); break;
    }
    case 'pickfocustask': {
      focusTaskId = focusTaskId === v ? '' : v;
      render(); break;
    }
    case 'recordfocusduration': {
      const totalSec = (child.focusConfig.minutes || 25) * 60;
      const mins = Math.floor((totalSec - timerState.seconds) / 60);
      const linkedTask = tasksForDate(child, S.date).find(t => t.id === focusTaskId);
      if (!linkedTask || mins < 1) break;
      recordTaskDuration(linkedTask, S.date, mins);
      resetFocusTimer(child, true);
      saveState(); render(); toast(`已为「${linkedTask.title}」记录用时 ${mins} 分钟`);
      break;
    }
    case 'focusmode': S.focusLinkMode = v; saveState(); render(); break;
    case 'focuspicksubj': {
      const idx = S.focusPickedSubjects.indexOf(v);
      if(idx >= 0) S.focusPickedSubjects.splice(idx,1); else S.focusPickedSubjects.push(v);
      saveState(); render(); break;
    }

    /* 积分、作业历史、商城、抽奖 */
    case 'pointssub': S.pointsSub = v; saveState(); render(); break;
    case 'dynsearch': S.dynKey = ($('#dynKeyInput').value || '').trim(); render(); break;
    case 'sortreward': S.rewardSort = S.rewardSort==='asc'?'desc':'asc'; saveState(); render(); break;
    case 'recfilter': S.recordFilter = v; render(); break;
    case 'openmanualpts': {
      if (S.role !== 'parent') break;
      openModal(`手动奖惩调分（${esc(child.name)}）`, `
        <div style="font-size:13px;color:var(--sub);margin-bottom:10px">当前可用积分：<b style="color:var(--ora-2)">${child.points.balance}</b></div>
        <label>调整类型</label>
        <div class="chips" id="adjTypeChips"><button class="chip on" data-a="pickadj" data-v="earn">➕ 奖励加分</button><button class="chip" data-a="pickadj" data-v="spend">➖ 扣减积分</button></div>
        <label>分值</label><input type="number" id="adjValIn" value="10" min="1">
        <label>原因说明</label><input type="text" id="adjReasonIn" placeholder="例如：主动收拾玩具 / 拖拉扣分">
        <div class="btn-row"><button class="btn btn-gho" data-a="closemodal">取消</button><button class="btn btn-pri" data-a="saveadj">确认记录</button></div>
      `);
      window._adjType = 'earn'; break;
    }
    case 'pickadj': {
      if (S.role !== 'parent') break;
      window._adjType = v;
      document.querySelectorAll('#adjTypeChips button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
      break;
    }
    case 'saveadj': {
      if (S.role !== 'parent') break;
      const val = parseInt($('#adjValIn').value, 10) || 0;
      if (val < 1) { toast('请输入大于 0 的积分值'); break; }
      if (window._adjType === 'spend' && child.points.balance < val) {
        toast(`可用积分不足（当前 ${child.points.balance} 分）`);
        break;
      }
      const reason = ($('#adjReasonIn').value||'').trim() || (window._adjType==='earn'?'家长表扬加分':'家长扣减积分');
      recordPointMutation(child, window._adjType, val, reason, window._adjType==='earn'?'🌟':'⚠️');
      closeModal(); saveState(); render(); toast(window._adjType==='earn' ? `已增加 ${val} 积分` : `已扣减 ${val} 积分`); break;
    }
    case 'openreward': {
      const r = v ? child.rewards.find(x=>x.id===v) : null;
      window._editRewardId = v || '';
      window._rCat = r ? r.category : '娱乐时间';
      window._rIcon = r?.icon || '🎁';
      const iconGroup = REWARD_ICONS.findIndex(group => group.icons.some(([icon]) => icon === window._rIcon));
      const selectedGroup = iconGroup < 0 ? REWARD_ICONS.length - 1 : iconGroup;
      openModal(r ? '编辑奖励' : '添加奖励', `
        <label>奖励名称</label><input type="text" id="rNameIn" value="${r?esc(r.name):''}" placeholder="例如：周末游乐场">
        <label>分类</label><div class="chips" id="rCatChips">${['娱乐时间','外出活动','其它'].map(c=>`<button class="chip ${window._rCat===c?'on':''}" data-a="pickrcat" data-v="${c}">${c}</button>`).join('')}</div>
        <label>描述说明</label><input type="text" id="rDescIn" value="${r?esc(r.desc||''):''}" placeholder="简要说明">
        <label>所需积分</label><input type="number" id="rCostIn" value="${r?r.cost:100}" min="1">
        <label id="rewardIconLabel">图标</label>
        <div class="chips" id="rewardIconGroups" role="group" aria-label="图标分类">
          ${REWARD_ICONS.map((group, index) => `<button class="chip ${index===selectedGroup?'on':''}"
            data-a="pickricongroup" data-v="${index}" aria-pressed="${index===selectedGroup}">${group.name}</button>`).join('')}
        </div>
        <div class="reward-icon-grid" id="rIconChips" role="group" aria-labelledby="rewardIconLabel">${renderRewardIcons(selectedGroup)}</div>
        <div class="btn-row"><button class="btn btn-gho" data-a="closemodal">取消</button><button class="btn btn-pri" data-a="savereward">保存</button></div>
      `);
      break;
    }
    case 'pickrcat': window._rCat=v; document.querySelectorAll('#rCatChips button').forEach(b=>b.classList.toggle('on',b.dataset.v===v)); break;
    case 'pickricongroup':
      selectRewardIconButton(el);
      $('#rIconChips').innerHTML = renderRewardIcons(Number(v));
      break;
    case 'pickricon':
      window._rIcon = v;
      selectRewardIconButton(el);
      break;
    case 'savereward': {
      const name=($('#rNameIn').value||'').trim(); if(!name){ toast('请输入奖励名称'); break; }
      const item = { name, category:window._rCat, desc:($('#rDescIn').value||'').trim(), cost:Math.max(1,parseInt($('#rCostIn').value,10)||50), icon:window._rIcon, updatedAt: Date.now() };
      if(window._editRewardId){
        const r=child.rewards.find(x=>x.id===window._editRewardId); if(r) Object.assign(r, item);
      } else child.rewards.unshift(Object.assign({id:uid()}, item));
      closeModal(); saveState(); render(); toast('奖励已保存'); break;
    }
    case 'delreward': {
      if (S.role !== 'parent') break;
      child.tombstones ??= { tasks: {}, habits: {}, rewards: {} };
      child.tombstones.rewards[v] = Date.now();
      child.rewards = child.rewards.filter(r=>r.id!==v);
      saveState(); render(); toast('奖励已删除'); break;
    }
    case 'redeem': {
      const r = child.rewards.find(x=>x.id===v); if(!r) break;
      if(child.points.balance < r.cost){ toast('积分不足'); break; }
      recordPointMutation(child, 'spend', r.cost, '兑换：'+r.name, r.icon);
      child.redemptions.unshift({ id:uid(), name:r.name, icon:r.icon, date:todayStr(0), cost:r.cost, status:'pending', updatedAt: Date.now() });
      saveState(); render(); toast('兑换成功，已加入待使用记录'); break;
    }
    case 'userecord': {
      const rec = child.redemptions.find(x=>x.id===v);
      if(rec && rec.status==='pending'){ rec.status='used'; rec.updatedAt=Date.now(); saveState(); render(); toast('已标记为已使用'); }
      break;
    }
    case 'rejectrecord': {
      const rec = child.redemptions.find(x=>x.id===v);
      if(rec && rec.status==='pending'){
        rec.status = 'rejected';
        rec.updatedAt = Date.now();
        recordPointMutation(child, 'refund', rec.cost, '兑换拒绝退分：'+rec.name, '↩️');
        saveState(); render(); toast(`已拒绝并退回 ${rec.cost} 积分`);
      }
      break;
    }
    case 'dolottery': {
      if (lotteryTimeout !== null) break;
      if(child.points.balance < 20){ toast('积分不足 20'); break; }
      const prizes = [10, 5, 20, 15, 'again', 30];
      const idx = Math.floor(Math.random() * prizes.length);
      const prize = prizes[idx];
      recordPointMutation(child, 'spend', 20, '幸运抽奖消耗', '🎰');
      const message = prize === 'again'
        ? '🔁 再来一次！返还 20 积分' : `🎉 恭喜抽中 +${prize} 积分！`;
      if (prize === 'again') {
        recordPointMutation(child, 'refund', 20, '幸运抽奖：再来一次返还', '🔁');
      } else {
        recordPointMutation(child, 'earn', prize, '幸运抽奖中奖 +' + prize, '🎉');
      }
      saveState();
      const wheel = $('#wheel'); if(wheel) wheel.style.transform = `rotate(${360*5 - idx*60 - 30}deg)`;
      el.disabled = true;
      toast('🎰 抽奖转动中...');
      lotteryTimeout = setTimeout(()=>{
        lotteryTimeout = null;
        if (S.tab === 'points' && S.pointsSub === 'lottery' && child === activeChild()) {
          render();
          toast(message);
        }
      }, 2700);
      break;
    }

    /* 宠物 */
    case 'petsub': S.petSub = v; saveState(); render(); break;
    case 'togglepetsound': S.settings.petSoundEnabled = !S.settings.petSoundEnabled; saveState(); render(); toast(S.settings.petSoundEnabled?'已开启宠物音效':'已静音'); break;
    case 'pickspecies': {
      const name = $('#adoptInlineName')?.value ?? '小达';
      petUiState.adoptionDrafts.set(child.id,{species:v,name});
      render();
      document.querySelector(`[data-a="pickspecies"][data-v="${v}"]`)?.focus({preventScroll:true});
      break;
    }
    case 'saveadopt': {
      const name = ($('#adoptInlineName')?.value || '').trim() || '小达';
      const res = startPetAdoption(child, petUiState.adoptionDrafts.get(child.id)?.species || 'shiba', name);
      if(!res.ok){ toast(res.msg); break; }
      petUiState.adoptionDrafts.delete(child.id);
      playPetSound('care', S.settings.petSoundEnabled); saveState(); render(); toast('领养成功！轻点宠物蛋破壳吧'); break;
    }
    case 'tapegg': {
      const res = tapHatchEgg(child);
      if(!res.ok) break;
      if(res.hatchedNow){
        playPetSound('hatch', S.settings.petSoundEnabled); saveState(); render(); triggerPetAnimation(child, 'hatch');
        toast(`🐣 恭喜！${child.pets[0].name}破壳而出！`);
      } else {
        playPetSound('egg', S.settings.petSoundEnabled); saveState(); render(); triggerPetAnimation(child, 'egg');
      }
      break;
    }
    case 'togglepetlamp': {
      const cur = Boolean(petUiState.lampOn);
      petUiState.lampOn = !cur;
      playPetSound('poke', S.settings.petSoundEnabled);
      render();
      break;
    }
    case 'petwake': {
      petUiState.sleeping = false;
      playPetSound('poke', S.settings.petSoundEnabled);
      render();
      triggerPetAnimation(child, 'wake');
      break;
    }
    case 'pethotspot': {
      if(v === 'lamp'){
        const cur = Boolean(petUiState.lampOn);
        petUiState.lampOn = !cur;
        playPetSound('poke', S.settings.petSoundEnabled);
        render();
        break;
      }
      if(v === 'bed'){
        if(petUiState.sleeping){
          petUiState.sleeping = false;
          playPetSound('poke', S.settings.petSoundEnabled);
          render();
          triggerPetAnimation(child, 'wake');
          break;
        }
        const res = performPetAction(child, 'rest');
        if(!res.ok){ toast(res.msg); break; }
        petUiState.bathScrubActive = false;
        petUiState.sleeping = true;
        playPetSound(res.leveledUp ? 'levelup' : 'care', S.settings.petSoundEnabled);
        saveState(); render();
        triggerPetAnimation(child, 'rest', res.expGain, res.leveledUp, { dailyCapped: res.dailyCapped, freeCompanion: res.freeCompanion });
        break;
      }
      if(v === 'basket'){
        const res = performPetAction(child, 'play');
        if(!res.ok){ toast(res.msg); break; }
        petUiState.bathScrubActive = false;
        petUiState.sleeping = false;
        playPetSound(res.leveledUp ? 'levelup' : 'care', S.settings.petSoundEnabled);
        saveState(); render();
        triggerPetAnimation(child, 'play', res.expGain, res.leveledUp, { dailyCapped: res.dailyCapped, freeCompanion: res.freeCompanion });
        if(res.newSticker) toast(`✨ 寻宝发现新贴纸：${res.newSticker.icon} ${res.newSticker.name}`);
        else if(res.newlyUnlocked?.length) toast(`🎉 解锁新装扮：${res.newlyUnlocked[0]}`);
        break;
      }
      break;
    }
    case 'petpoke': {
      petUiState.sleeping = false;
      const pokeRes = performFreePoke(child);
      if (!pokeRes.ok) break;
      playPetSound('poke', S.settings.petSoundEnabled);
      if(pokeRes.changed) saveState();
      render();
      triggerPetAnimation(child, 'poke');
      break;
    }
    case 'petact': {
      if(v === 'bath'){
        const check = canAffordPetAction(child, 'bath');
        if(!check.ok){ toast('口粮与积分都不足，先去完成任务赚口粮吧'); break; }
        petUiState.sleeping = false;
        petUiState.bathScrubActive = true;
        petUiState.bathScrubCount = 0;
        render(); toast('用手指在宠物身上滑 3 下搓泡泡吧！'); break;
      }
      if(v === 'rest' && petUiState.sleeping){
        petUiState.sleeping = false;
        playPetSound('poke', S.settings.petSoundEnabled);
        render();
        triggerPetAnimation(child, 'wake');
        break;
      }
      const foodKey = v === 'feed' ? PET_SPECIES[child.pets?.[0]?.species]?.favFood : undefined;
      const res = performPetAction(child, v,{foodKey});
      if(!res.ok){ toast(res.msg); break; }
      petUiState.bathScrubActive = false;
      petUiState.sleeping = v === 'rest';
      playPetSound(res.leveledUp ? 'levelup' : 'care', S.settings.petSoundEnabled);
      saveState(); render();
      triggerPetAnimation(child, res.isFavoriteFood ? 'feed_fav' : v, res.expGain, res.leveledUp, { food:res.food, dailyCapped:res.dailyCapped, freeCompanion:res.freeCompanion });
      if(res.newSticker) toast(`✨ 寻宝发现新贴纸：${res.newSticker.icon} ${res.newSticker.name}`);
      else if(res.newlyUnlocked?.length) toast(`🎉 解锁新装扮：${res.newlyUnlocked[0]}`);
      break;
    }
    case 'petscrubcancel': petUiState = { ...petUiState, bathScrubActive: false, bathScrubCount: 0 }; render(); break;
    case 'petscrubstep': {
      if(!petUiState.bathScrubActive) break;
      petUiState.bathScrubCount = (petUiState.bathScrubCount || 0) + 1;
      playPetSound('poke', S.settings.petSoundEnabled);
      if(petUiState.bathScrubCount >= 3){
        petUiState.bathScrubActive = false;
        petUiState.bathScrubCount = 0;
        const res = performPetAction(child, 'bath');
        if(!res.ok){ render(); toast(res.msg); break; }
        playPetSound(res.leveledUp ? 'levelup' : 'care', S.settings.petSoundEnabled);
        saveState(); render();
        triggerPetAnimation(child, 'bath', res.expGain, res.leveledUp, { dailyCapped: res.dailyCapped, freeCompanion: res.freeCompanion });
        if(res.newSticker) toast(`✨ 寻宝发现新贴纸：${res.newSticker.icon} ${res.newSticker.name}`);
      } else {
        render();
        spawnScrubBubble(35 + Math.random()*30, 35 + Math.random()*30);
      }
      break;
    }
    case 'claimpetwish': {
      const res = claimDailyWish(child);
      if(!res.ok){ toast(res.msg); break; }
      playPetSound('hatch', S.settings.petSoundEnabled);
      saveState(); render();
      triggerPetAnimation(child, 'wish', res.exp, res.leveledUp, { dailyCapped: res.dailyCapped });
      const stickerText = res.newSticker ? ` · 获得贴纸 ${res.newSticker.icon}` : '';
      const expMsg = res.exp > 0 ? `+${res.exp} EXP · ` : '今日成长已满 · ';
      toast(`🎁 今日心愿达成！${expMsg}🍪 +1 口粮${stickerText}`);
      break;
    }
    case 'equipwardrobe': {
      const pet = child.pets?.[0];
      const item = PET_WARDROBE[v];
      if(!pet || !item || !pet.wardrobeUnlocked?.includes(v)) break;
      if(item.slot === 'hat') pet.equippedHat = pet.equippedHat === v ? '' : v;
      if(item.slot === 'neck') pet.equippedNeck = pet.equippedNeck === v ? '' : v;
      if(item.slot === 'eyes') pet.equippedEyes = pet.equippedEyes === v ? '' : v;
      playPetSound('poke', S.settings.petSoundEnabled);
      saveState(); render(); break;
    }
    case 'shibawear': {
      if (toggleShibaWear(child.pets?.[0], v)) {
        playPetSound('poke', S.settings.petSoundEnabled);
        saveState();
      }
      break;
    }
    case 'shibafitpose': {
      previewShibaFit(child.pets?.[0], v);
      for (const button of document.querySelectorAll('[data-a=shibafitpose]')) {
        const on = button.dataset.v === v;
        button.classList.toggle('on',on);
        button.setAttribute('aria-pressed',String(on));
      }
      break;
    }
    case 'shibaroom': {
      if (setShibaRoomItem(child.pets?.[0],v)) {
        if (v === 'lamp') petUiState.lampOn = false;
        saveState(); render();
      }
      break;
    }
    case 'toggledecor': {
      const pet = child.pets?.[0];
      if(!pet || !pet.decorUnlocked?.includes(v)) break;
      const idx = pet.equippedDecor.indexOf(v);
      if(idx >= 0) pet.equippedDecor.splice(idx, 1);
      else pet.equippedDecor.push(v);
      playPetSound('poke', S.settings.petSoundEnabled);
      saveState(); render(); break;
    }

    /* 设置 */
    case 'settingssection':
      if ((v === 'members' || v === 'sync') && S.role !== 'parent') break;
      settingsSection = v || '';
      preferencesChildId = child.id;
      render();
      $('#contentScroll').scrollTop = 0;
      break;
    case 'syncnow': {
      if (!isCloudSyncConfigured(cloudSyncCfg)) {
        if (S.role === 'parent') { S.tab = 'settings'; settingsSection = 'sync'; render(); }
        break;
      }
      await runCloudSync(true);
      break;
    }
    case 'opensynccfgmodal': {
      if (S.role !== 'parent') break;
      const isEdit = isCloudSyncConfigured(cloudSyncCfg);
      openModal(isEdit ? '✏️ 修改云同步配置' : '☁️ 配置家庭云同步', `
        <div class="sync-fields">
          <label for="syncUrlIn">Supabase Project URL</label>
          <input type="text" id="syncUrlIn" value="${esc(cloudSyncCfg?.url || '')}" placeholder="https://xxxxxxxx.supabase.co">
          <label for="syncKeyIn">Supabase Anon Key（默认隐藏防泄露）</label>
          <div class="sync-input-wrap">
            <input type="password" id="syncKeyIn" value="${esc(cloudSyncCfg?.anonKey || '')}" placeholder="eyJ... 或 sb_publishable_...">
            <button type="button" class="btn btn-gray btn-sm" data-a="togglepwfield" data-v="syncKeyIn" aria-label="显示或隐藏 Anon Key">👁</button>
          </div>
          <label for="syncFamilyKeyIn">自定义家庭同步口令（建议 8 位以上）</label>
          <div class="sync-input-wrap">
            <input type="password" id="syncFamilyKeyIn" value="${esc(cloudSyncCfg?.familyKey || '')}" placeholder="例如：chengcheng-home-2026">
            <button type="button" class="btn btn-gray btn-sm" data-a="togglepwfield" data-v="syncFamilyKeyIn" aria-label="显示或隐藏口令">👁</button>
          </div>
        </div>
        <div id="syncCfgErr" class="warn-box" style="display:none;margin-top:10px;background:#FFF5F5;border-color:#FECACA;color:#C62828"></div>
        <div class="btn-row" style="margin-top:14px">
          <button class="btn btn-gho" data-a="closemodal">取消</button>
          <button class="btn btn-pri" data-a="savesynccfg">🧪 测试并保存</button>
        </div>
      `);
      break;
    }
    case 'togglepwfield': {
      const inp = document.getElementById(v);
      if (!inp) break;
      const nextShow = inp.type === 'password';
      inp.type = nextShow ? 'text' : 'password';
      el.textContent = nextShow ? '🙈' : '👁';
      break;
    }
    case 'togglesyncpass': {
      if (S.role !== 'parent') break;
      syncPassVisible = !syncPassVisible;
      render();
      break;
    }
    case 'copyfamilykey': {
      if (S.role !== 'parent' || !cloudSyncCfg?.familyKey) break;
      const ok = await copyPlainText(cloudSyncCfg.familyKey);
      if (ok) {
        toast('已复制家庭同步口令');
      } else {
        openModal('📋 复制家庭同步口令', `
          <div class="warn-box" style="margin-bottom:10px">请长按全选下方口令复制：</div>
          <input type="text" readonly value="${esc(cloudSyncCfg.familyKey)}">
          <div class="btn-row"><button class="btn btn-pri" data-a="closemodal">知道了</button></div>
        `);
      }
      break;
    }
    case 'savesynccfg': {
      if (S.role !== 'parent') break;
      const errBox = $('#syncCfgErr');
      const showCfgErr = msg => {
        if (errBox) { errBox.style.display = 'block'; errBox.textContent = msg; }
        toast(msg);
      };
      if (errBox) errBox.style.display = 'none';
      const rawUrl = ($('#syncUrlIn')?.value || '').trim();
      const rawKey = ($('#syncKeyIn')?.value || '').trim();
      const rawFam = ($('#syncFamilyKeyIn')?.value || '').trim();
      let testCfg = null;
      if (/MOTIVSYNC1\s*[:：]/i.test(rawUrl) || /MOTIVSYNC1\s*[:：]/i.test(rawKey)) {
        try {
          const decoded = decodeSyncBundle(/MOTIVSYNC1\s*[:：]/i.test(rawUrl) ? rawUrl : rawKey);
          testCfg = { ...decoded, enabled: true, serverVersion: 0, lastSyncAt: '' };
        } catch (err) {
          showCfgErr(err?.message || '绑定码无效');
          break;
        }
      } else {
        const url = rawUrl.replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
        if (!/^https?:\/\//i.test(url)) { showCfgErr('请输入有效的 Supabase URL'); break; }
        if (!rawKey) { showCfgErr('请输入 Supabase Anon Key'); break; }
        if (rawFam.length < 6) { showCfgErr('家庭同步口令至少需要 6 位字符'); break; }
        testCfg = { url, anonKey: rawKey, familyKey: rawFam, enabled: true, serverVersion: 0, lastSyncAt: '' };
      }
      toast('正在测试云端连接…');
      const check = await testCloudSyncConnection(testCfg);
      if (!check.ok) {
        cloudSyncStatus = 'error';
        cloudSyncError = check.error || '请检查配置与 SQL';
        showCfgErr('连接失败：' + cloudSyncError);
        render();
        break;
      }
      cloudSyncCfg = saveCloudSyncConfig({ ...testCfg, serverVersion: check.serverVersion || 0 });
      storage?.saveCloudConfig?.(cloudSyncCfg).catch(() => {});
      closeModal();
      await runCloudSync(true);
      break;
    }
    case 'copysyncbundle': {
      if (!isCloudSyncConfigured(cloudSyncCfg)) break;
      const code = encodeSyncBundle(cloudSyncCfg);
      const copied = await copyPlainText(code);
      openModal('📋 家庭绑定码', `
        <div class="warn-box" style="margin-bottom:10px">
          ${copied ? '已复制到剪贴板！发微信给家人，在「设置 → 家庭云同步 → 粘贴绑定码」即可一键绑定。' : '请长按全选下方绑定码复制发给家人：'}
        </div>
        <textarea readonly id="syncBundleOut" style="min-height:92px;font-size:12px">${esc(code)}</textarea>
        <div class="btn-row"><button class="btn btn-pri" data-a="closemodal">知道了</button></div>
      `);
      break;
    }
    case 'pastesyncbundle': {
      if (S.role !== 'parent') break;
      openModal('📥 粘贴家庭绑定码', `
        <label for="syncBundleIn">粘贴家人发来的绑定码（MOTIVSYNC1:...）</label>
        <textarea id="syncBundleIn" placeholder="MOTIVSYNC1:..."></textarea>
        <div id="syncBundleErr" class="warn-box" style="display:none;margin-top:10px;background:#FFF5F5;border-color:#FECACA;color:#C62828"></div>
        <div class="btn-row">
          <button class="btn btn-gho" data-a="closemodal">取消</button>
          <button class="btn btn-pri" data-a="applysyncbundle">验证并同步</button>
        </div>
      `);
      break;
    }
    case 'applysyncbundle': {
      if (S.role !== 'parent') break;
      const errBox = $('#syncBundleErr');
      const showBundleErr = msg => {
        if (errBox) { errBox.style.display = 'block'; errBox.textContent = msg; }
        toast(msg);
      };
      if (errBox) errBox.style.display = 'none';
      let decoded;
      try {
        decoded = decodeSyncBundle($('#syncBundleIn')?.value || '');
      } catch (err) {
        showBundleErr(err?.message || '绑定码无效');
        break;
      }
      toast('正在连接并拉取家庭数据…');
      const testCfg = { ...decoded, enabled: true, serverVersion: 0, lastSyncAt: '' };
      const check = await testCloudSyncConnection(testCfg);
      if (!check.ok) {
        showBundleErr('连接失败：' + (check.error || '请检查网络或配置'));
        break;
      }
      cloudSyncCfg = saveCloudSyncConfig({ ...testCfg, serverVersion: check.serverVersion || 0 });
      storage?.saveCloudConfig?.(cloudSyncCfg).catch(() => {});
      closeModal();
      await runCloudSync(true);
      break;
    }
    case 'disablesync': {
      if (S.role !== 'parent') break;
      clearCloudSyncConfig();
      storage?.saveCloudConfig?.(null).catch(() => {});
      cloudSyncCfg = null;
      cloudSyncStatus = 'off';
      cloudSyncError = '';
      syncPassVisible = false;
      render();
      toast('已断开云同步（本机数据已完整保留）');
      break;
    }
    case 'childactivity':
      S.tab = 'points';
      S.pointsSub = 'history';
      S.dynSubject = '全部';
      S.dynKey = '';
      settingsSection = '';
      saveState();
      render();
      $('#contentScroll').scrollTop = 0;
      break;
    case 'preferenceschild':
      if (S.children.some(item => item.id === v)) preferencesChildId = v;
      render();
      break;
    case 'savepreferences': {
      if (S.role !== 'parent' || settingsSection !== 'preferences') break;
      const homeworkPoints = $('#prefPoints').valueAsNumber;
      const petAdoptionPoints = $('#prefPetPoints').valueAsNumber;
      const allowMakeupCheckIn = Boolean($('#prefMakeup')?.checked);
      const next = readChildPreferences({ homeworkPoints, petAdoptionPoints, allowMakeupCheckIn });
      if (homeworkPoints !== next.homeworkPoints || petAdoptionPoints !== next.petAdoptionPoints) {
        toast('任务积分填 1–100，宠物领养积分填 0–99999，均为整数');
        break;
      }
      preferenceChild().preferences = next;
      preferenceChild().updatedAt = Date.now();
      saveState(); render(); toast('偏好已保存');
      break;
    }
    case 'addparent':
      if (S.role === 'parent') openParentEditor();
      break;
    case 'renameparent':
      if (S.role === 'parent') openParentEditor(activeParent());
      break;
    case 'saveparent': {
      if (S.role !== 'parent') break;
      const name = $('#parentNameIn').value.trim();
      const pinInput = $('#createParentPinIn');
      if (!name) { toast('请输入家长名称'); break; }
      const duplicate = S.parents.some(parent => parent.name === name &&
        (pinInput || parent.id !== S.activeParentId));
      if (duplicate) { toast('该家长名称已存在'); break; }
      let parents;
      if (pinInput) {
        if (!isParentPin(pinInput.value)) { toast('请输入 6-16 位密码（不含空格）'); break; }
        parents = [...S.parents, makeParentAccount(name, pinInput.value)];
      } else {
        parents = S.parents.map(parent => parent.id === S.activeParentId ? { ...parent, name, updatedAt: Date.now() } : parent);
      }
      await saveParentUpdate({ parents }, '家长账号已保存');
      break;
    }
    case 'switchparent':
      if (S.role === 'parent' && S.parents.some(parent => parent.id === v)) openParentUnlock(v);
      break;
    case 'switchrole': {
      if(v === S.role) break;
      if (v === 'child') { await saveParentUpdate({ role: 'child' }, '已切换到宝贝模式'); break; }
      if (v === 'parent') openParentUnlock();
      break;
    }
    case 'verifypin': {
      const parent = S.parents.find(item => item.id === $('#parentAccountIn').value);
      if (parent && $('#pinCheckIn').value === parent.pin) {
        await saveParentUpdate({ role: 'parent', activeParentId: parent.id }, '已切换到 ' + parent.name);
      } else toast('账号密码不正确');
      break;
    }
    case 'openpwd': {
      if (S.role !== 'parent') break;
      openModal('修改家长密码', `
        <label for="oldPinIn">当前密码</label><input type="password" maxlength="16" id="oldPinIn" placeholder="输入当前密码">
        <label for="newPinIn">新密码（6-16 位）</label><input type="password" maxlength="16" id="newPinIn" placeholder="输入 6-16 位新密码">
        <div class="btn-row"><button class="btn btn-gho" data-a="closemodal">取消</button><button class="btn btn-pri" data-a="savepin">保存密码</button></div>
      `);
      break;
    }
    case 'savepin': {
      if (S.role !== 'parent') break;
      if(($('#oldPinIn').value||'') !== activeParent().pin){ toast('当前密码错误'); break; }
      const np = $('#newPinIn').value || '';
      if(!isParentPin(np)){ toast('请输入 6-16 位密码（不含空格）'); break; }
      const parents = S.parents.map(parent => parent.id === S.activeParentId ? { ...parent, pin: np, updatedAt: Date.now() } : parent);
      await saveParentUpdate({ parents }, '家长密码已更新');
      break;
    }
    case 'exportjson': {
      const payload = {
        appId: 'chandler26-ipad-motivation-pwa',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        summary: {
          childCount: S.children.length,
          childNames: S.children.map(c=>c.name),
          taskCount: S.children.reduce((n,c)=>n+c.tasks.length,0),
          logCount: S.children.reduce((n,c)=>n+c.pointLogs.length,0)
        },
        data: S
      };
      downloadJsonFile(`motivation-backup-${todayStr(0)}.json`, payload);
      toast('已生成备份文件'); break;
    }
    case 'triggerimport': { const inp = $('#importFileInput'); if(inp) inp.click(); break; }
    case 'confirmimport': {
      if (S.role !== 'parent') break;
      if (pendingImport) {
        await replaceState(pendingImport, '恢复前快照', '已从备份恢复');
      }
      break;
    }
    case 'opensnapshots': {
      const snaps = snapshots;
      const migs = migrationBackups;
      openModal('🕒 快照与升级保护备份', `
        ${migs.length ? `<div style="font-size:12px;font-weight:700;color:var(--sub);margin-bottom:6px">升级前永久保护备份（${migs.length}）</div>` +
          migs.map(mb => `<div class="grp-item" style="cursor:default"><span class="gi">🛡️</span><div class="gt">v${mb.fromVersion} → v${mb.toVersion} 升级前备份<div style="font-size:11px;color:var(--sub);font-weight:400">${esc(mb.createdAt)}</div></div><button class="btn btn-gho btn-sm" data-a="exportmigbackup" data-v="${mb.id}">导出</button><button class="btn btn-gho btn-sm" data-a="restoremigbackup" data-v="${mb.id}">恢复</button></div>`).join('') : ''}
        <div style="font-size:12px;font-weight:700;color:var(--sub);margin:${migs.length?'12px':'0'} 0 6px">日常与操作快照（${snaps.length}）</div>
        ${snaps.length ? snaps.map(sp=>`<div class="grp-item" style="cursor:default"><span class="gi">💾</span><div class="gt">${esc(sp.label)}<div style="font-size:11px;color:var(--sub);font-weight:400">${sp.createdAt}</div></div><button class="btn btn-gho btn-sm" data-a="restoresnap" data-v="${sp.id}">恢复</button></div>`).join('') : '<div class="empty"><p>暂无快照</p></div>'}
      `);
      break;
    }
    case 'restoremigbackup': {
      if (S.role !== 'parent') break;
      const mb = migrationBackups.find(x => x.id === v);
      if (!mb) break;
      try {
        const parsedRaw = JSON.parse(mb.rawRecord);
        const parsed = readBackupState(parsedRaw.state);
        await replaceState(parsed, '回滚前快照', `已恢复至 v${mb.fromVersion}→v${mb.toVersion} 升级前备份`);
      } catch { toast('升级备份损坏，无法恢复'); }
      break;
    }
    case 'exportmigbackup': {
      if (S.role !== 'parent') break;
      const mb = migrationBackups.find(x => x.id === v);
      if (!mb) break;
      try {
        const parsedRaw = JSON.parse(mb.rawRecord);
        downloadJsonFile(`motivation-pre-upgrade-v${mb.fromVersion}-${todayStr(0)}.json`, {
          appId: 'chandler26-ipad-motivation-pwa',
          schemaVersion: mb.fromVersion,
          exportedAt: mb.createdAt,
          data: parsedRaw.state
        });
        toast('已导出升级前备份');
      } catch { toast('导出失败'); }
      break;
    }
    case 'restoresnap': {
      if (S.role !== 'parent') break;
      const sp = snapshots.find(x=>x.id===v);
      if(!sp) break;
      try {
        const parsed = readBackupState(JSON.parse(sp.data));
        await replaceState(parsed, '回滚前快照', '已恢复到快照：' + sp.label);
      } catch(err){ toast('快照损坏，无法恢复'); }
      break;
    }
    case 'openreset': {
      if (S.role !== 'parent') break;
      openModal('清空本机数据', `
        <div class="warn-box" style="margin-bottom:14px">确认清空当前资料吗？重置前会自动保存一份回滚快照。</div>
        <div class="btn-row"><button class="btn btn-gho" data-a="closemodal">取消</button><button class="btn btn-danger" data-a="doreset">确认重置</button></div>
      `);
      break;
    }
    case 'doreset': {
      if (S.role !== 'parent') break;
      await replaceState(makeDefaultState(), '清空前快照', '已清空本机数据');
      break;
    }
  }
});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'shibaNameForm') return;
  e.preventDefault();
  if (!S || replacingState) return;
  const pet = activeChild().pets?.[0];
  const name = $('#shibaName').value.trim().slice(0,20);
  if (pet?.species !== 'shiba' || !name) {
    toast('请输入宠物昵称');
    return;
  }
  pet.name = name;
  pet.updatedAt = Date.now();
  if (await saveState()) {
    render();
    toast('宠物昵称已保存');
  }
});

/* 监听粘贴即自动解析 */
document.addEventListener('paste', e => {
  if(e.target && e.target.id === 'aiRawInput'){
    setTimeout(() => {
      const val = ($('#aiRawInput')?.value || '').trim();
      if(!val) return;
      _aiRawText = val;
      const child = activeChild();
      _aiDraft = parseHomeworkText(val, _aiDefaultSubj, child.subjects, child.preferences.homeworkPoints);
      renderAIResult();
      toast(`已自动识别 ${_aiDraft.tasks.length} 项任务`);
    }, 0);
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'adoptInlineName' && S) {
    const {id} = activeChild();
    const {species = 'shiba'} = petUiState.adoptionDrafts.get(id) || {};
    petUiState.adoptionDrafts.set(id,{species,name:e.target.value});
  }
  if(e.target && e.target.id === 'aiRawInput'){ _aiRawText = e.target.value; return; }
  const addF = e.target.closest('[data-addidx]');
  if(addF){ const i=+addF.dataset.addidx, f=addF.dataset.addfield; if(_addItems[i]) _addItems[i][f]=addF.value; return; }
  const aiF = e.target.closest('[data-aiidx]');
  if(aiF){ const i=+aiF.dataset.aiidx; if(_aiDraft.tasks[i]) _aiDraft.tasks[i].title=aiF.value; }
});

document.addEventListener('change', async e => {
  if(e.target.id === 'dynSubSelect'){ S.dynSubject = e.target.value; render(); return; }
  if(e.target.id === 'taskFrequency'){
    const freq = e.target.value;
    const customRow = $('#customWeekdaysRow');
    const ebbNote = $('#ebbinghausNote');
    if(customRow) customRow.style.display = freq === 'custom' ? 'block' : 'none';
    if(ebbNote) ebbNote.style.display = freq === 'ebbinghaus' ? 'block' : 'none';
    if(freq === 'ebbinghaus'){
      const start = $('#taskStartDate')?.value;
      const endIn = $('#taskEndDate');
      if(start && endIn && endIn.value && endIn.value < addDaysUTC(start, 15)){
        endIn.value = addDaysUTC(start, 15);
      }
    }
    syncScheduleDateUI();
    return;
  }
  if(e.target.id === 'avatarUploadInput'){
    const file = e.target.files && e.target.files[0]; if(!file) return;
    try {
      window._cAvatarImg = await compressAvatarFile(file);
      document.querySelectorAll('#avatarChips button').forEach(b=>b.classList.remove('on'));
      updateAvatarPreview();
      toast('头像已裁剪并准备保存');
    } catch(err){ toast('头像处理失败，请换一张图片'); }
    e.target.value = '';
    return;
  }
  if(e.target.id === 'photoCameraInput' || e.target.id === 'photoAlbumInput'){
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if(!files.length || !S || !activePhotoModal) return;
    const { childId, taskId, dateStr } = activePhotoModal;
    const targetChild = S.children.find(c => c.id === childId);
    const targetTask = targetChild?.tasks?.find(t => t.id === taskId);
    if(!targetChild || !targetTask) return;
    const existingCount = getTaskPhotos(targetTask, dateStr).length;
    const slotsLeft = Math.max(0, PHOTO_MAX_PER_TASK_DAY - existingCount);
    if(!slotsLeft){
      toast(`单个任务当天最多保留 ${PHOTO_MAX_PER_TASK_DAY} 张照片`);
      return;
    }
    const chosen = files.slice(0, slotsLeft);
    let savedCount = 0;
    for(const file of chosen){
      try {
        const compressed = await compressHomeworkPhoto(file);
        const blobId = 'pho_' + uid();
        const capturedAt = nowStamp();
        await storage.saveMediaBlob({
          id: blobId,
          blob: compressed.blob,
          mimeType: compressed.mimeType,
          width: compressed.width,
          height: compressed.height,
          createdAt: capturedAt
        });
        addTaskPhoto(targetTask, dateStr, {
          blobId,
          mimeType: compressed.mimeType,
          width: compressed.width,
          height: compressed.height,
          sizeBytes: compressed.sizeBytes,
          capturedAt,
          createdAt: Date.now()
        });
        savedCount += 1;
      } catch {}
    }
    if(savedCount > 0){
      await saveState();
      render();
      await openPhotoModal(targetChild, targetTask, dateStr);
      const cappedMsg = files.length > slotsLeft ? `（已达 ${PHOTO_MAX_PER_TASK_DAY} 张上限）` : '';
      toast(`已保存 ${savedCount} 张作业照片${cappedMsg}`);
      void triggerBackgroundAudioSync({ skipPrefetch: true });
    } else {
      toast('照片处理失败，请重试');
    }
    return;
  }
  if(e.target.id === 'importFileInput'){
    const file = e.target.files && e.target.files[0]; if(!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const res = readBackupStateWithMeta(parsed);
        const data = res.state;
        pendingImport = data;
        const sum = {
          childCount: data.children.length,
          childNames: data.children.map(c=>c.name),
          taskCount: data.children.reduce((n,c)=>n+(c.tasks?c.tasks.length:0),0),
          logCount: data.children.reduce((n,c)=>n+(c.pointLogs?c.pointLogs.length:0),0)
        };
        const verLine = res.migrated ? `数据版本：v${res.sourceVersion} → 将自动升级为 v${res.targetVersion}<br>` : `数据版本：v${res.targetVersion}<br>`;
        openModal('📥 确认从备份恢复', `
          <div class="warn-box" style="margin-bottom:12px">
            导出时间：${esc(parsed.exportedAt || '未知')}<br>
            ${verLine}
            宝贝：${esc((sum.childNames||[]).join('、'))}（${sum.childCount} 位）· 作业 ${sum.taskCount} 条 · 流水 ${sum.logCount} 条<br>
            覆盖前会自动保留当前数据为回滚快照。
          </div>
          <div class="btn-row"><button class="btn btn-gho" data-a="closemodal">取消</button><button class="btn btn-pri" data-a="confirmimport">确认覆盖恢复</button></div>
        `);
      } catch(err){ toast('备份文件格式错误'); }
      e.target.value = '';
    };
    reader.readAsText(file);
  }
});

let _lastScrubAt = 0;
document.addEventListener('pointermove', e => {
  if(!S || !petUiState.bathScrubActive) return;
  const actor = e.target.closest('#petActor');
  if(!actor) { lastScrubPoint = null; return; }
  const now = Date.now();
  if(lastScrubPoint){
    const dist = Math.hypot(e.clientX - lastScrubPoint.x, e.clientY - lastScrubPoint.y);
    if(dist >= 28 && now - _lastScrubAt >= 260){
      _lastScrubAt = now;
      lastScrubPoint = { x: e.clientX, y: e.clientY };
      const card = $('#petStageCard')?.getBoundingClientRect();
      if(card){
        const xp = Math.max(15, Math.min(85, ((e.clientX - card.left) / card.width) * 100));
        const yp = Math.max(20, Math.min(75, ((e.clientY - card.top) / card.height) * 100));
        spawnScrubBubble(xp, yp);
      }
      const btn = document.querySelector('[data-a="petscrubstep"]');
      if(btn) btn.click();
    }
  } else {
    lastScrubPoint = { x: e.clientX, y: e.clientY };
  }
});

function ensureOfflineWorker() {
  swRegistration ??= registerOfflineWorker(ready => {
    if (updateAvailable === ready) return;
    updateAvailable = ready;
    if (S) render();
    if (ready) toast('发现新版本，可点击「立即安全更新」');
  }).catch(error => {
    swRegistration = null;
    throw error;
  });
  return swRegistration;
}

function refreshPetDecay(){
  if(!S || replacingState) return;
  const today = todayStr();
  const changed = S.children.map(child => applyDailyPetDecay(child,today)).some(Boolean);
  if (!changed) return;
  saveState();
  if (S.tab === 'pets') render();
}

function schedulePetDecay(){
  clearTimeout(petDecayTimer);
  const nextDay = new Date();
  nextDay.setHours(24,0,0,0);
  petDecayTimer = setTimeout(() => {
    refreshPetDecay();
    schedulePetDecay();
  },nextDay.getTime() - Date.now());
}

async function start() {
  let rawRecord = null;
  try {
    storage = await openStorage();
    if (!isCloudSyncConfigured(cloudSyncCfg)) {
      const backedCfg = await storage.loadCloudConfig?.().catch(() => null);
      if (isCloudSyncConfigured(backedCfg)) {
        cloudSyncCfg = saveCloudSyncConfig(backedCfg);
        cloudSyncStatus = 'idle';
      }
    } else {
      storage.saveCloudConfig?.(cloudSyncCfg).catch(() => {});
    }
    migrationBackups = await storage.listMigrationBackups?.().catch(() => []) || [];
    rawRecord = await storage.load();
    let state;
    let migratedInfo = null;
    if (rawRecord) {
      currentRevision = Number.isInteger(rawRecord.revision) ? rawRecord.revision : 0;
      const loaded = readBackupStateWithMeta(rawRecord.state);
      if (loaded.migrated) {
        await storage.saveMigrationBackup?.({
          id: 'mig_' + uid(),
          fromVersion: loaded.sourceVersion,
          toVersion: loaded.targetVersion,
          createdAt: nowStamp(),
          savedAt: Date.now(),
          rawRecord: JSON.stringify(rawRecord)
        });
        migrationBackups = await storage.listMigrationBackups?.().catch(() => migrationBackups) || migrationBackups;
        migratedInfo = loaded;
      }
      state = loaded.state;
      snapshots = Array.isArray(rawRecord.snapshots) ? rawRecord.snapshots : [];
    } else {
      currentRevision = 0;
      state = makeDefaultState();
      snapshots = [];
    }
    state.children.forEach(child => applyDailyPetDecay(child, todayStr()));
    if (!['care', 'wardrobe', 'archive'].includes(state.petSub)) state.petSub = 'care';
    S = state;
    schedulePetDecay();
    timerState.seconds = activeChild().focusConfig.minutes * 60;
    render();
    if (rawRecord || !isCloudSyncConfigured(cloudSyncCfg)) {
      await saveState();
    }
    if (migratedInfo) {
      toast(`数据已安全升级至 v${migratedInfo.targetVersion}，升级前备份已保留`);
    }
  } catch (error) {
    console.error('Could not open workspace', error);
    renderRecoveryScreen(error, rawRecord);
  }
  requestPersistentStorage().catch(error => console.warn('Persistent storage unavailable', error));
  ensureOfflineWorker().catch(error => console.error('Could not register offline worker', error));
  if (isCloudSyncConfigured(cloudSyncCfg)) {
    const syncedOk = await runCloudSync(false);
    if (!syncedOk && !rawRecord && S) {
      await saveState();
    }
    if (!syncedOk && S) {
      void triggerBackgroundAudioSync({ skipPrefetch: true });
    }
  } else if (S) {
    void triggerBackgroundAudioSync({ skipPrefetch: true });
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S) {
    refreshPetDecay();
    schedulePetDecay();
    if (isCloudSyncConfigured(cloudSyncCfg)) runCloudSync(false);
  }
});
window.addEventListener('online', () => {
  if (S && isCloudSyncConfigured(cloudSyncCfg)) {
    runCloudSync(false);
  }
});

for (const ev of ['gesturestart', 'gesturechange']) {
  document.addEventListener(ev, event => event.preventDefault(), { passive: false });
}

start();
