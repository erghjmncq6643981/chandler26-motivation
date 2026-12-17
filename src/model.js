import { todayStr, uid } from "./shared.js";
import { splitPointBalance } from "./ledger.js";
import { PET_DAILY_EXP_CAP, petLevel } from "./pets.js";

export const CURRENT_SCHEMA_VERSION = 3;

export const SCHOOL_GRADES = {
  幼儿园: ['小班', '中班', '大班', '学前班'],
  小学: ['1年级', '2年级', '3年级', '4年级', '5年级', '6年级'],
  初中: ['1年级', '2年级', '3年级'],
  高中: ['1年级', '2年级', '3年级']
};

export function schoolGradeValue(stage, grade) {
  return stage === '幼儿园' && grade === '学前班' ? grade : stage + '-' + grade;
}

function asPlainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function asPositiveInt(value, fallback, max = 999999) {
  const num = Number(value);
  return Number.isInteger(num) && num >= 1 && num <= max ? num : fallback;
}

function asNonNegInt(value, fallback = 0, max = 999999) {
  const num = Number(value);
  return Number.isInteger(num) && num >= 0 && num <= max ? num : fallback;
}

function asFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function readChildPreferences(value = {}) {
  const integer = (number, min, max, fallback) =>
    Number.isInteger(number) && number >= min && number <= max ? number : fallback;
  return {
    homeworkPoints: integer(value.homeworkPoints, 1, 100, 10),
    petAdoptionPoints: integer(value.petAdoptionPoints, 0, 99999, 50),
    allowMakeupCheckIn: Boolean(value.allowMakeupCheckIn)
  };
}

export function makeInitialChild(name = '小朋友', grade = '小学-1年级', avatar = '👦') {
  return {
    id: 'c_' + uid(),
    name,
    grade,
    avatar,
    avatarImage: '',
    preferences: readChildPreferences(),
    petTreats: 2,
    subjects: ['语文', '数学', '英语', '其他'],
    points: { balance: 0, shortfall: 0, earned: 0, redeemed: 0, today: 0 },
    pointLogs: [],
    tasks: [],
    habits: [],
    rewards: [],
    redemptions: [],
    pets: [],
    petLogs: [],
    tombstones: { tasks: {}, habits: {}, rewards: {} },
    updatedAt: 0,
    focusConfig: { minutes: 25, totalRounds: 4, rewardPoints: 5 },
    focusStats: { rounds: 0, minutes: 0 }
  };
}

export const isParentPin = value => typeof value === 'string' && value.length >= 6 && value.length <= 16 && !/\s/.test(value);
const isStoredParentPin = value => isParentPin(value) || (typeof value === 'string' && /^\d{4}$/.test(value));

export function makeParentAccount(name, pin) {
  return { id: 'p_' + uid(), name, pin, updatedAt: Date.now() };
}

export function makeDefaultState(){
  const c1 = makeInitialChild();
  const parent = makeParentAccount('默认家长', '123456');
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    role: 'parent',
    tab: 'home', // home | habit | focus | points | pets | settings
    pointsSub: 'shop', // stats | history | shop | lottery
    petSub: 'care', // care | wardrobe | archive
    calExpanded: false,
    habitCalExpanded: false,
    date: todayStr(0),
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
    subjectFilter: '全部',
    recordFilter: '全部',
    rewardSort: 'asc',
    focusLinkMode: 'subject',
    focusPickedSubjects: ['语文','数学','英语'],
    dynSubject: '全部',
    dynKey: '',
    activeChildId: c1.id,
    children: [c1],
    parents: [parent],
    activeParentId: parent.id,
    tombstones: { children: {}, parents: {} },
    settings: {
      ttsRate: 0.95,
      petSoundEnabled: true
    }
  };
}

function normalizeTask(task = {}) {
  const validFreqs = ['daily', 'weekdays', 'weekends', 'weekly', 'custom', 'ebbinghaus'];
  const today = todayStr();
  const weekdays = Array.isArray(task.weekdays)
    ? [...new Set(task.weekdays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))]
    : undefined;
  return {
    ...task,
    id: typeof task.id === 'string' && task.id ? task.id : 't_' + uid(),
    subject: typeof task.subject === 'string' && task.subject.trim() ? task.subject.trim() : '其他',
    title: typeof task.title === 'string' ? task.title : '',
    detail: typeof task.detail === 'string' ? task.detail : '',
    points: asPositiveInt(task.points, 10, 10000),
    date: typeof task.date === 'string' && task.date ? task.date : today,
    repeat: Boolean(task.repeat),
    frequency: validFreqs.includes(task.frequency) ? task.frequency : 'daily',
    endDate: typeof task.endDate === 'string' ? task.endDate : '',
    ...(weekdays ? { weekdays } : {}),
    status: task.status === 'done' ? 'done' : 'pending',
    ...(typeof task.needRecording === 'boolean' ? { needRecording: task.needRecording } : {}),
    ...(typeof task.needPhoto === 'boolean' ? { needPhoto: task.needPhoto } : {}),
    completions: asPlainObject(task.completions),
    completionMeta: asPlainObject(task.completionMeta),
    awardedPoints: asPlainObject(task.awardedPoints),
    durations: asPlainObject(task.durations),
    recordings: asPlainObject(task.recordings),
    recordingTombstones: asPlainObject(task.recordingTombstones),
    photos: asPlainObject(task.photos),
    photoTombstones: asPlainObject(task.photoTombstones),
    updatedAt: asNonNegInt(task.updatedAt, 0, Number.MAX_SAFE_INTEGER)
  };
}

function normalizeHabit(habit = {}) {
  return {
    ...habit,
    id: typeof habit.id === 'string' && habit.id ? habit.id : 'h_' + uid(),
    name: typeof habit.name === 'string' ? habit.name : '',
    emoji: typeof habit.emoji === 'string' && habit.emoji ? habit.emoji : '✨',
    points: asPositiveInt(habit.points, 5, 10000),
    dates: Array.isArray(habit.dates) ? [...new Set(habit.dates.filter(d => typeof d === 'string' && d))] : [],
    dateMeta: asPlainObject(habit.dateMeta),
    records: asPlainObject(habit.records),
    updatedAt: asNonNegInt(habit.updatedAt, 0, Number.MAX_SAFE_INTEGER)
  };
}

function normalizeReward(reward = {}) {
  return {
    ...reward,
    id: typeof reward.id === 'string' && reward.id ? reward.id : 'r_' + uid(),
    name: typeof reward.name === 'string' ? reward.name : '',
    icon: typeof reward.icon === 'string' && reward.icon ? reward.icon : '🎁',
    cost: asNonNegInt(reward.cost, 0, 999999),
    category: typeof reward.category === 'string' ? reward.category : '',
    desc: typeof reward.desc === 'string' ? reward.desc : '',
    updatedAt: asNonNegInt(reward.updatedAt, 0, Number.MAX_SAFE_INTEGER)
  };
}

function normalizeRedemption(record = {}) {
  const today = todayStr();
  return {
    ...record,
    id: typeof record.id === 'string' && record.id ? record.id : 'rd_' + uid(),
    name: typeof record.name === 'string' ? record.name : '',
    icon: typeof record.icon === 'string' && record.icon ? record.icon : '🎁',
    cost: asNonNegInt(record.cost, 0, 999999),
    date: typeof record.date === 'string' && record.date ? record.date : today,
    status: ['pending', 'used', 'rejected'].includes(record.status) ? record.status : 'pending',
    updatedAt: asNonNegInt(record.updatedAt, 0, Number.MAX_SAFE_INTEGER)
  };
}

function normalizePointLog(log = {}) {
  const today = todayStr();
  const date = typeof log.date === 'string' && log.date ? log.date : today;
  return {
    ...log,
    id: typeof log.id === 'string' && log.id ? log.id : 'pl_' + uid(),
    date,
    ts: typeof log.ts === 'string' && log.ts ? log.ts : date,
    type: log.type === 'spend' ? 'spend' : 'earn',
    amount: Math.max(0, asFiniteNumber(log.amount, 0)),
    reason: typeof log.reason === 'string' ? log.reason : '',
    icon: typeof log.icon === 'string' && log.icon ? log.icon : '⭐'
  };
}

function normalizePet(pet = {}) {
  const clampStat = (val, fallback) => Math.max(0, Math.min(100, Math.round(asFiniteNumber(val, fallback))));
  const exp = asNonNegInt(pet.exp, 0, 9999999);
  const today = todayStr();
  const dailyExpDate = typeof pet.dailyExpDate === 'string' && pet.dailyExpDate ? pet.dailyExpDate : today;
  const dailyExp = dailyExpDate === today ? asNonNegInt(pet.dailyExp, 0, PET_DAILY_EXP_CAP) : 0;
  const wardrobeUnlocked = Array.isArray(pet.wardrobeUnlocked)
    ? [...new Set(pet.wardrobeUnlocked.filter(x => typeof x === 'string'))]
    : (Array.isArray(pet.unlockedWardrobe) ? [...new Set(pet.unlockedWardrobe.filter(x => typeof x === 'string'))] : ['eggcap']);
  const decorUnlocked = Array.isArray(pet.decorUnlocked)
    ? [...new Set(pet.decorUnlocked.filter(x => typeof x === 'string'))]
    : (Array.isArray(pet.unlockedDecor) ? [...new Set(pet.unlockedDecor.filter(x => typeof x === 'string'))] : []);
  const equippedDecor = Array.isArray(pet.equippedDecor)
    ? [...new Set(pet.equippedDecor.filter(x => typeof x === 'string'))]
    : [];
  const shibaRoom = Array.isArray(pet.shibaRoom)
    ? pet.shibaRoom.filter(item => ['bed','bed-cream','lamp','basket','rug'].includes(item))
    : ['bed','lamp','basket','rug'];
  return {
    ...pet,
    id: typeof pet.id === 'string' && pet.id ? pet.id : 'pet_' + uid(),
    species: typeof pet.species === 'string' && pet.species ? pet.species : 'shiba',
    name: typeof pet.name === 'string' && pet.name ? pet.name : '小伙伴',
    hatched: Boolean(pet.hatched),
    eggTaps: asNonNegInt(pet.eggTaps, 0, 100),
    exp,
    level: petLevel(exp),
    dailyExpDate,
    dailyExp,
    hunger: clampStat(pet.hunger, 80),
    energy: clampStat(pet.energy, 80),
    mood: clampStat(pet.mood, 80),
    clean: clampStat(pet.clean, 80),
    affinity: clampStat(pet.affinity, 60),
    wardrobeUnlocked,
    decorUnlocked,
    equippedDecor,
    equippedBody: pet.equippedBody === 'vest' ? 'vest' : '',
    shibaRoom: [...new Set(shibaRoom.includes('bed-cream') ? shibaRoom.filter(item => item !== 'bed') : shibaRoom)],
    stickers: Array.isArray(pet.stickers) ? [...new Set(pet.stickers.filter(x => typeof x === 'string'))] : [],
    lastVisitDate: typeof pet.lastVisitDate === 'string' && pet.lastVisitDate ? pet.lastVisitDate : today,
    updatedAt: asNonNegInt(pet.updatedAt, 0, Number.MAX_SAFE_INTEGER)
  };
}

function normalizeChild(child = {}) {
  const rawSubjects = Array.isArray(child.subjects)
    ? child.subjects.map(s => (typeof s === 'string' ? s.trim() : '')).filter(Boolean)
    : [];
  const subjects = [...new Set(rawSubjects)];
  if (!subjects.length) subjects.push('语文', '数学', '英语', '其他');
  else if (!subjects.includes('其他')) subjects.push('其他');

  const pts = asPlainObject(child.points);
  const pointBalance = splitPointBalance(asFiniteNumber(pts.balance, 0) - Math.max(0, asFiniteNumber(pts.shortfall, 0)));
  const pointLogs = child.pointLogs.map(normalizePointLog);
  if (pointBalance.shortfall && !pointLogs.length) {
    const date = todayStr();
    pointLogs.push({
      id: 'legacy-point-shortfall-' + child.id, date, ts: date, type: 'spend', kind: 'spend',
      amount: pointBalance.shortfall, reason: '旧版积分结转', icon: '↩️'
    });
  }
  const cfg = asPlainObject(child.focusConfig);
  const stats = asPlainObject(child.focusStats);

  return {
    ...child,
    avatar: typeof child.avatar === 'string' && child.avatar ? child.avatar : '👦',
    avatarImage: typeof child.avatarImage === 'string' ? child.avatarImage : '',
    grade: typeof child.grade === 'string' && child.grade ? child.grade : '小学-1年级',
    petTreats: asNonNegInt(child.petTreats, 0, 99999),
    preferences: readChildPreferences(child.preferences || {}),
    subjects,
    points: {
      ...pointBalance,
      earned: Math.max(0, asFiniteNumber(pts.earned, 0)),
      redeemed: Math.max(0, asFiniteNumber(pts.redeemed, 0)),
      today: Math.max(0, asFiniteNumber(pts.today, 0))
    },
    focusConfig: {
      minutes: asPositiveInt(cfg.minutes, 25, 90),
      totalRounds: asPositiveInt(cfg.totalRounds, 4, 12),
      rewardPoints: asPositiveInt(cfg.rewardPoints, 5, 50)
    },
    focusStats: {
      rounds: asNonNegInt(stats.rounds, 0, 999999),
      minutes: asNonNegInt(stats.minutes, 0, 9999999)
    },
    tasks: child.tasks.map(normalizeTask),
    habits: child.habits.map(normalizeHabit),
    rewards: child.rewards.map(normalizeReward),
    redemptions: child.redemptions.map(normalizeRedemption),
    pointLogs,
    pets: child.pets.map(normalizePet),
    petLogs: child.petLogs.filter(x => x && typeof x === 'object'),
    tombstones: {
      tasks: asPlainObject(child.tombstones?.tasks),
      habits: asPlainObject(child.tombstones?.habits),
      rewards: asPlainObject(child.tombstones?.rewards)
    },
    updatedAt: asNonNegInt(child.updatedAt, 0, Number.MAX_SAFE_INTEGER)
  };
}

function migrateV2ToV3(source) {
  return {
    ...source,
    schemaVersion: 3
  };
}

const MIGRATIONS = {
  2: migrateV2ToV3
};

export function auditStateConsistency(state) {
  const warnings = [];
  const childIds = new Set();
  for (const child of state.children || []) {
    if (childIds.has(child.id)) warnings.push(`存在重复宝贝档案 ID：${child.id}`);
    childIds.add(child.id);
    const taskIds = new Set();
    for (const task of child.tasks || []) {
      if (taskIds.has(task.id)) warnings.push(`「${child.name}」存在重复作业 ID：${task.id}`);
      taskIds.add(task.id);
    }
    const habitIds = new Set();
    for (const habit of child.habits || []) {
      if (habitIds.has(habit.id)) warnings.push(`「${child.name}」存在重复习惯 ID：${habit.id}`);
      habitIds.add(habit.id);
    }
    if ((child.points?.balance ?? 0) < 0) {
      warnings.push(`「${child.name}」当前可用积分为负数（${child.points.balance}）`);
    }
  }
  return warnings;
}

export function readBackupStateWithMeta(value) {
  const raw = value?.appId === 'chandler26-ipad-motivation-pwa' ? value.data : value;
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.schemaVersion)) {
    throw new Error('Invalid backup state');
  }
  if (raw.schemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new Error('BACKUP_NEWER_VERSION');
  }
  if (raw.schemaVersion < 2) {
    throw new Error('Invalid backup state');
  }

  let working = { ...raw };
  while (working.schemaVersion < CURRENT_SCHEMA_VERSION) {
    const step = MIGRATIONS[working.schemaVersion];
    if (typeof step !== 'function') {
      throw new Error('Unsupported schema version: ' + working.schemaVersion);
    }
    working = step(working);
  }

  const lists = ['subjects', 'tasks', 'habits', 'rewards', 'redemptions', 'pets', 'petLogs', 'pointLogs'];
  if (!Array.isArray(working.children) || !working.children.length ||
      !working.children.every(child => child && typeof child.id === 'string' &&
        typeof child.name === 'string' && lists.every(key => Array.isArray(child[key])) &&
        child.points && child.focusConfig && child.focusStats)) {
    throw new Error('Invalid backup state');
  }

  const defaults = makeDefaultState();
  const { parentPin, ttsRate, petSoundEnabled } = working.settings || {};
  let parents = working.parents;
  if (parents === undefined) {
    parents = defaults.parents;
    if (isStoredParentPin(parentPin)) parents[0].pin = parentPin;
  } else if (!Array.isArray(parents) || !parents.length ||
      !parents.every(parent => parent && typeof parent.id === 'string' &&
        typeof parent.name === 'string' && parent.name.trim() && isStoredParentPin(parent.pin)) ||
      new Set(parents.map(parent => parent.id)).size !== parents.length) {
    throw new Error('Invalid parent accounts');
  }
  const activeParentId = parents.some(parent => parent.id === working.activeParentId)
    ? working.activeParentId : parents[0].id;
  const settings = {
    ttsRate: Number.isFinite(ttsRate) ? ttsRate : defaults.settings.ttsRate,
    petSoundEnabled: typeof petSoundEnabled === 'boolean' ? petSoundEnabled : defaults.settings.petSoundEnabled
  };
  const activeChildId = working.children.some(child => child.id === working.activeChildId)
    ? working.activeChildId : working.children[0].id;
  const children = working.children.map(normalizeChild);
  const state = {
    ...defaults,
    ...working,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    children,
    activeChildId,
    parents,
    activeParentId,
    tombstones: {
      children: asPlainObject(working.tombstones?.children),
      parents: asPlainObject(working.tombstones?.parents)
    },
    settings
  };
  return {
    state,
    sourceVersion: raw.schemaVersion,
    targetVersion: CURRENT_SCHEMA_VERSION,
    migrated: raw.schemaVersion !== CURRENT_SCHEMA_VERSION,
    warnings: auditStateConsistency(state)
  };
}

export function readBackupState(value) {
  return readBackupStateWithMeta(value).state;
}
