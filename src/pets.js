import { $, esc, nowStamp, todayStr, uid } from "./shared.js";
import { getTaskStatus, recordPointMutation, tasksForDate } from "./ledger.js";
import { SHIBA_ART } from "./pet-art.js";

export const PET_SPECIES = {
  shiba: { key:'shiba', name:'小柴犬', icon:'🐶', favFood:'bone', body:'#F4A950', belly:'#FFF5E4', ear:'#D9822B', cheek:'#FF9A9E' },
  cat:   { key:'cat',   name:'布偶猫', icon:'🐱', favFood:'fish', body:'#F7F3EE', belly:'#FFFFFF', ear:'#A88B75', cheek:'#FFB5C2' },
  bunny: { key:'bunny', name:'垂耳兔', icon:'🐰', favFood:'carrot', body:'#FFF8F5', belly:'#FFFFFF', ear:'#FFCAD4', cheek:'#FF9EB5' },
  panda: { key:'panda', name:'小熊猫', icon:'🐼', favFood:'bamboo', body:'#FFFFFF', belly:'#F4F5F7', ear:'#2F3136', cheek:'#FFA8B8' }
};

export const PET_FOODS = {
  bone:   { key:'bone',   name:'肉骨头',   icon:'🍖', favOf:'shiba' },
  fish:   { key:'fish',   name:'小鱼干',   icon:'🐟', favOf:'cat' },
  carrot: { key:'carrot', name:'脆胡萝卜', icon:'🥕', favOf:'bunny' },
  bamboo: { key:'bamboo', name:'嫩竹笋',   icon:'🎋', favOf:'panda' },
  cake:   { key:'cake',   name:'草莓蛋糕', icon:'🍰', favOf:'' }
};

export const PET_WARDROBE = {
  eggcap:  { key:'eggcap',  slot:'hat',  name:'小蛋壳',   icon:'🥚', desc:'领养后默认拥有' },
  bowtie:  { key:'bowtie',  slot:'neck', name:'红领结',   icon:'🎀', desc:'Lv.2 或完成 2 项作业' },
  glasses: { key:'glasses', slot:'eyes', name:'陪学眼镜', icon:'👓', desc: 'Lv.6 或完成 2 轮番茄专注' },
  cap:     { key:'cap',     slot:'hat',  name:'探险帽',   icon:'🧢', desc:'习惯打卡 5 次或集齐 2 张贴纸' },
  crown:   { key:'crown',   slot:'hat',  name:'小皇冠',   icon:'👑', desc:'Lv.16 或完成 15 项作业' },
  halo:    { key:'halo',    slot:'hat',  name:'大师星环', icon:'✨', desc:'Lv.30 或集齐全部 8 张贴纸' }
};
const SHIBA_WARDROBE = {
  vest: { name:'奶油针织背心', field:'equippedBody' },
  softcap: { name:'红色小软帽', field:'equippedHat' }
};
const SHIBA_ROOM_ITEMS = {
  bed: { name:'鼠尾草狗窝', src:'./assets/pets/bed.webp' },
  'bed-cream': { name:'奶油编织窝', src:'./assets/pets/bed-cream.webp' },
  lamp: { name:'暖光台灯', src:'./assets/pets/lamp.webp' },
  basket: { name:'藤编玩具篮', src:'./assets/pets/basket.webp' },
  rug: { name:'编织地毯', src:'./assets/pets/rug.webp' }
};
const SHIBA_RUG = { x:51, y:78 };
const SHIBA_BED = { x:26, y:56 };
const SHIBA_BED_STEP = { x:36, y:63 };

export const PET_DECOR = {
  plant:     { key:'plant',     name:'绿植盆栽',   icon:'🪴', desc:'照料宠物 2 次' },
  lamp:      { key:'lamp',      name:'暖光台灯',   icon:'🛋️', desc:'完成 1 轮番茄专注' },
  bookshelf: { key:'bookshelf', name:'迷你书堆',   icon:'📚', desc:'累计完成 5 项作业' },
  rug:       { key:'rug',       name:'星星地毯',   icon:'⭐', desc:'集齐 3 张寻宝贴纸' },
  ball:      { key:'ball',      name:'彩虹玩具球', icon:'⚽', desc:'累计习惯打卡 3 次' }
};

export const PET_STICKERS = [
  { key:'clover',   name:'幸运四叶草', icon:'🍀' },
  { key:'acorn',    name:'金色松果',   icon:'🌰' },
  { key:'meteor',   name:'流星碎片',   icon:'🌠' },
  { key:'bookworm', name:'读书小勋章', icon:'📖' },
  { key:'rainbow',  name:'雨后彩虹',   icon:'🌈' },
  { key:'rocket',   name:'小小火箭',   icon:'🚀' },
  { key:'music',    name:'快乐音符',   icon:'🎵' },
  { key:'trophy',   name:'全能小奖杯', icon:'🏆' }
];

export const PET_MAX_LEVEL = 30;
export const PET_DAILY_EXP_CAP = 100;
const PET_FREE_WHEN_CAPPED = new Set(['bath', 'play', 'study', 'rest', 'hug']);

// 1 年期非线性成长经验表（Lv.1 → Lv.30 总计 25,300 EXP，按日均 70–80 EXP 约陪伴 315–360 活跃天）
const PET_LEVEL_STEPS = [
  100, 130, 160, 190,
  240, 280, 320, 360, 400,
  460, 520, 580, 640, 700, 760,
  840, 920, 1000, 1080, 1160, 1240, 1320, 1400,
  1500, 1600, 1700, 1800, 1900, 2000
];
export const PET_LEVEL_THRESHOLDS = PET_LEVEL_STEPS.reduce((acc, step) => {
  acc.push(acc[acc.length - 1] + step);
  return acc;
}, [0]);

export function petLevel(exp){
  const v = Math.max(0, Number(exp) || 0);
  let lv = 1;
  for(let i = 1; i < PET_LEVEL_THRESHOLDS.length; i++){
    if(v >= PET_LEVEL_THRESHOLDS[i]) lv = i + 1;
    else break;
  }
  return Math.min(PET_MAX_LEVEL, lv);
}

export function getPetLevelProgress(exp){
  const currentExp = Math.max(0, Math.round(Number(exp) || 0));
  const level = petLevel(currentExp);
  const isMax = level >= PET_MAX_LEVEL;
  const levelStartExp = PET_LEVEL_THRESHOLDS[level - 1];
  const nextLevelExp = isMax ? PET_LEVEL_THRESHOLDS[PET_MAX_LEVEL - 1] : PET_LEVEL_THRESHOLDS[level];
  const levelSpan = isMax ? 0 : Math.max(1, nextLevelExp - levelStartExp);
  const inLevelExp = isMax ? 0 : Math.max(0, currentExp - levelStartExp);
  const pct = isMax ? 100 : Math.max(0, Math.min(100, Math.round((inLevelExp / levelSpan) * 100)));
  return { level, currentExp, levelStartExp, nextLevelExp, inLevelExp, levelSpan, pct, isMax };
}

export function getPetDailyExpState(pet, today = todayStr()){
  const earned = pet && pet.dailyExpDate === today ? Math.max(0, Math.min(PET_DAILY_EXP_CAP, Math.round(Number(pet.dailyExp) || 0))) : 0;
  const remaining = Math.max(0, PET_DAILY_EXP_CAP - earned);
  return { date: today, earned, cap: PET_DAILY_EXP_CAP, remaining, isFull: remaining <= 0 };
}

function petStage(lv){
  if(lv>=30) return {name:'大师期',acc:'金色星环',idx:4};
  if(lv>=16) return {name:'成年期',acc:'小皇冠',idx:3};
  if(lv>=8) return {name:'成长期',acc:'立耳少年',idx:2};
  if(lv>=2) return {name:'幼崽期',acc:'红领结',idx:1};
  return {name:'新生儿',acc:'小蛋壳',idx:0};
}

function shibaStageLabel(level){
  if (level >= 30) return '大师期';
  if (level >= 16) return '成年期';
  if (level >= 12) return '成长期';
  if (level >= 6) return '开始长个';
  return '幼崽';
}

const PET_SHIBA_SPRITES = {
  lv1:  { src:'./assets/pets/shiba-lv1.webp',  width:1024, height:1024, frames:{ stand:[116,74,297,390], bow:[569,132,403,332], run:[42,585,428,352], sleep:[572,682,383,243] } },
  lv6:  { src:'./assets/pets/shiba-lv6.webp',  width:1024, height:1024, frames:{ stand:[89,62,329,387],  bow:[559,110,419,335], run:[36,587,442,338], sleep:[578,650,369,243] } },
  lv12: { src:'./assets/pets/shiba-lv12.webp', width:1024, height:1024, frames:{ stand:[68,46,333,419],  bow:[551,100,430,360], run:[38,569,442,375], sleep:[569,687,383,231] } }
};

const PET_ILLUST_PROPS_SVG = {
  ball: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs><radialGradient id="piBallG" cx="35%" cy="28%" r="70%"><stop offset="0%" stop-color="#f3f5be"/><stop offset="48%" stop-color="#a8be6d"/><stop offset="100%" stop-color="#6a8347"/></radialGradient></defs>
    <circle cx="32" cy="32" r="28" fill="url(#piBallG)" stroke="#5c723c" stroke-width="2"/>
    <path d="M12 18 Q26 32 12 46" fill="none" stroke="#f7f5e1" stroke-width="3.2" stroke-linecap="round" opacity=".88"/>
    <path d="M52 18 Q38 32 52 46" fill="none" stroke="#f7f5e1" stroke-width="3.2" stroke-linecap="round" opacity=".88"/>
    <ellipse cx="24" cy="20" rx="6" ry="3.5" transform="rotate(-25 24 20)" fill="#fff" opacity=".32"/>
  </svg>`,
  book: `<svg viewBox="0 0 120 76" aria-hidden="true">
    <path d="M8 58 Q34 51 60 58 Q86 51 112 58 L108 66 Q84 60 60 66 Q36 60 12 66 Z" fill="#9a683e"/>
    <path d="M11 20 Q36 12 60 22 L60 59 Q36 50 11 58 Z" fill="#fff6e0" stroke="#c89e6b" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M109 20 Q84 12 60 22 L60 59 Q84 50 109 58 Z" fill="#fdf0d0" stroke="#c89e6b" stroke-width="2.2" stroke-linejoin="round"/>
    <g stroke="#d2b184" stroke-width="2" stroke-linecap="round" opacity=".75">
      <path d="M21 28 Q37 24 51 29"/><path d="M21 36 Q37 32 51 37"/><path d="M21 44 Q35 41 47 45"/>
      <path d="M69 29 Q83 24 99 28"/><path d="M69 37 Q83 32 99 36"/><path d="M69 45 Q81 41 94 44"/>
    </g>
    <circle cx="84" cy="49" r="3.5" fill="#f4b154" opacity=".65"/>
  </svg>`,
  bowl: `<svg viewBox="0 0 120 76" aria-hidden="true">
    <defs><linearGradient id="piBowlG" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fff4e0"/><stop offset="100%" stop-color="#e3b685"/></linearGradient></defs>
    <g class="bowl-treat">
      <path d="M40 31 C35 28 35 21 41 21 C44 21 46 23 47 25 L73 25 C74 23 76 21 79 21 C85 21 85 28 80 31 C85 34 85 41 79 41 C76 41 74 39 73 37 L47 37 C46 39 44 41 41 41 C35 41 35 34 40 31 Z" fill="#fff7e6" stroke="#c9955c" stroke-width="2.4" stroke-linejoin="round"/>
    </g>
    <ellipse cx="60" cy="36" rx="44" ry="12" fill="#d9a574" stroke="#9e6b3f" stroke-width="2.4"/>
    <ellipse cx="60" cy="37" rx="37" ry="8" fill="#a87042" opacity=".45"/>
    <path d="M16 36 L24 62 Q60 72 96 62 L104 36 Q60 48 16 36 Z" fill="url(#piBowlG)" stroke="#9e6b3f" stroke-width="2.4" stroke-linejoin="round"/>
    <g fill="#c97b3e" opacity=".75">
      <circle cx="60" cy="56" r="4.2"/><circle cx="53.5" cy="50.5" r="2.2"/><circle cx="60" cy="48.5" r="2.2"/><circle cx="66.5" cy="50.5" r="2.2"/>
    </g>
  </svg>`
};

function getShibaVisualGrowth(level){
  const lv = Math.max(1, Math.min(PET_MAX_LEVEL, Number(level) || 1));
  if(lv < 6){
    const fraction = (lv - 1) / 5;
    return { art:'lv1', fraction, volume: 1 + 0.6 * fraction };
  }
  if(lv < 12){
    const fraction = (lv - 6) / 6;
    return { art:'lv6', fraction, volume: 1.6 + 0.9 * fraction };
  }
  const fraction = (lv - 12) / 18;
  return { art:'lv12', fraction, volume: 2.5 + 0.35 * fraction };
}

function shibaArtStyle(atlas, [x, y, w, h]){
  return `background-image:url(${atlas.src});background-size:${atlas.width / w * 100}% ${atlas.height / h * 100}%;background-position:${atlas.width === w ? 0 : x / (atlas.width - w) * 100}% ${atlas.height === h ? 0 : y / (atlas.height - h) * 100}%`;
}

function shibaPaintedLayer(atlas, {crop, placement:[left, top, width, height]}, type){
  return `<span class="shiba-wear shiba-${type}" style="${shibaArtStyle(atlas,crop)};left:${left}%;top:${top}%;width:${width}%;height:${height}%"></span>`;
}

function shibaOutfitFrames(form, role, name){
  const vest = SHIBA_ART.vest.placements[form]?.[role]?.[name];
  const adult = form === 'lv12' && SHIBA_ART.cap.adult.placements[role]?.[name];
  const cap = SHIBA_ART.cap.placements[form]?.[role]?.[name];
  const capLayer = adult ? shibaPaintedLayer(SHIBA_ART.cap.adult, adult, 'cap') : cap
    ? `<span class="shiba-wear shiba-cap shiba-softcap" style="background-image:url(${SHIBA_ART.cap.src});aspect-ratio:${SHIBA_ART.cap.aspect};left:${cap[0]}%;top:${cap[1]}%;width:${cap[2]}%;transform:translate(-50%,-50%) rotate(${cap[3]}deg)"></span>` : '';
  return (vest ? shibaPaintedLayer(SHIBA_ART.vest, vest, 'vest') : '') + capLayer;
}

function shibaFurnitureHTML(pet, interactive = true){
  const decor = pet.shibaRoom ?? ['bed','lamp','basket','rug'];
  const bed = decor.find(item => item === 'bed' || item === 'bed-cream');
  const furniture = (slot, label, style = '') => interactive
    ? `<button class="shiba-furniture shiba-room-${slot}" data-a="pethotspot" data-v="${slot}" aria-label="${label}"${style}></button>`
    : `<span class="shiba-furniture shiba-room-${slot}"${style} aria-hidden="true"></span>`;
  return [
    decor.includes('rug') && '<span class="shiba-furniture shiba-room-rug"></span>',
    bed && furniture('bed','让小柴犬休息或叫醒',` style="background-image:url(${SHIBA_ROOM_ITEMS[bed].src})"`),
    decor.includes('lamp') && furniture('lamp','开关台灯'),
    decor.includes('basket') && furniture('basket','滚球玩耍')
  ].filter(Boolean).join('');
}

function shibaBedRimHTML(pet){
  const bed = (pet.shibaRoom ?? ['bed']).find(item => item === 'bed' || item === 'bed-cream');
  return bed ? `<span class="shiba-furniture shiba-room-bed shiba-bed-rim" aria-hidden="true" style="background-image:url(${SHIBA_ROOM_ITEMS[bed].src})"></span>` : '';
}

export function setShibaRoomItem(pet, item){
  if (pet?.species !== 'shiba' || !Object.hasOwn(SHIBA_ROOM_ITEMS, item)) return false;
  const decor = new Set(pet.shibaRoom ?? ['bed','lamp','basket','rug']);
  if (decor.has(item)) decor.delete(item);
  else {
    if (item === 'bed' || item === 'bed-cream') {
      decor.delete('bed');
      decor.delete('bed-cream');
    }
    decor.add(item);
  }
  pet.shibaRoom = [...decor];
  pet.updatedAt = Date.now();
  return true;
}

export function toggleShibaWear(pet, item){
  if (pet?.species !== 'shiba' || pet.hatched === false || !Object.hasOwn(SHIBA_WARDROBE,item)) return false;
  const field = SHIBA_WARDROBE[item].field;
  pet[field] = pet[field] === item ? '' : item;
  pet.updatedAt = Date.now();
  const stage = $('#petIllustStage');
  stage?.toggleAttribute('data-vest', pet.equippedBody === 'vest');
  stage?.toggleAttribute('data-cap', pet.equippedHat === 'softcap');
  const button = document.querySelector(`[data-a="shibawear"][data-v="${item}"]`);
  const on = pet[field] === item;
  button?.classList.toggle('equipped', on);
  button?.setAttribute('aria-pressed', String(on));
  if (button) button.querySelector('.pi-sub').textContent = on ? '已穿戴' : '试穿';
  return true;
}

function getShibaSpriteStyle(level, pose = 'idle', facing = 1, frame){
  const growth = getShibaVisualGrowth(level);
  const img = frame?.atlas || PET_SHIBA_SPRITES[growth.art];
  const poseName = frame?.name ?? ({ sleep:'sleep', chase:'run', bedtime:'run', returning:'run', bow:'bow', eat:'bow', study:'sleep' }[pose] || 'stand');
  const raw = img.frames[poseName];
  const crop = raw.crop ?? raw;
  const [,,w,h] = crop;
  const aspect = (w / h / (1 + growth.fraction * 0.045)).toFixed(4);
  const furLight = (1 - growth.fraction * 0.032).toFixed(4);
  const furSat = (1 + growth.fraction * 0.1).toFixed(4);
  const puppyScale = [.75,.79,.83,.87,.92][level - 1] ?? 1;
  const fit = 1 - .2 * Math.sqrt(Math.min(1,(growth.volume - 1) / 1.5));
  const baseSize = 31 * growth.volume**.4 * puppyScale * fit * (pose === 'sleep' || pose === 'study' ? 1.25 : 1);
  return {
    growth,
    baseSize,
    outfit: frame && !frame.role ? '' : shibaOutfitFrames(growth.art, frame?.role || 'body', poseName),
    style: `${shibaArtStyle(img,crop)};--sprite-aspect:${aspect};--pet-facing:${facing};--fur-light:${furLight};--fur-saturation:${furSat}`
  };
}

function grantPetExp(pet, rawAmount, today = todayStr()){
  ensurePetState(pet, today);
  const oldLevel = petLevel(pet.exp);
  const oldStage = petStage(oldLevel).idx;
  const remaining = Math.max(0, PET_DAILY_EXP_CAP - (pet.dailyExp || 0));
  const actual = Math.min(Math.max(0, Math.round(rawAmount || 0)), remaining);
  pet.exp = (pet.exp || 0) + actual;
  pet.dailyExp = (pet.dailyExp || 0) + actual;
  pet.dailyExpDate = today;
  pet.level = petLevel(pet.exp);
  const newStage = petStage(pet.level).idx;
  return {
    actual,
    capped: actual < (rawAmount || 0),
    dailyFull: pet.dailyExp >= PET_DAILY_EXP_CAP,
    oldLevel,
    newLevel: pet.level,
    leveledUp: pet.level > oldLevel,
    stageChanged: newStage > oldStage
  };
}

export const PET_ACTIONS = [
  { key:'feed',  name:'喂食', icon:'🍖', cost:10, treatCost:1, exp:10, stat:'hunger',   val:20 },
  { key:'bath',  name:'洗澡', icon:'🛁', cost:20, treatCost:2, exp:20, stat:'clean',    val:30 },
  { key:'rest',  name:'休息', icon:'💤', cost:6,  treatCost:1, exp:6,  stat:'energy',   val:25 },
  { key:'play',  name:'玩耍', icon:'🎾', cost:8,  treatCost:1, exp:8,  stat:'mood',     val:15 },
  { key:'study', name:'陪学', icon:'📚', cost:15, treatCost:1, exp:15, stat:'affinity', val:10 },
  { key:'hug',   name:'拥抱', icon:'🤗', cost:5,  treatCost:1, exp:5,  stat:'affinity', val:10 }
];

function countChildCompletedTasks(child) {
  let total = 0;
  for (const t of child.tasks || []) {
    if (t.repeat) total += Object.values(t.completions || {}).filter(s => s === 'done').length;
    else if (t.status === 'done') total += 1;
  }
  return total;
}

function countChildHabitChecks(child) {
  return (child.habits || []).reduce((sum, h) => sum + (h.dates?.length || 0), 0);
}

function ensurePetState(pet, today = todayStr()) {
  if (!pet) return pet;
  if (pet.hatched === undefined) pet.hatched = true;
  pet.exp = Math.max(0, Math.round(Number(pet.exp) || 0));
  pet.level = petLevel(pet.exp);
  if (pet.dailyExpDate !== today) {
    pet.dailyExpDate = today;
    pet.dailyExp = 0;
  } else {
    pet.dailyExp = Math.max(0, Math.min(PET_DAILY_EXP_CAP, Math.round(Number(pet.dailyExp) || 0)));
  }
  if (!Array.isArray(pet.wardrobeUnlocked)) pet.wardrobeUnlocked = ['eggcap'];
  if (!pet.wardrobeUnlocked.includes('eggcap')) pet.wardrobeUnlocked.push('eggcap');
  if (pet.equippedHat === undefined) pet.equippedHat = (pet.level || 1) >= 16 ? 'crown' : ((pet.level || 1) === 1 ? 'eggcap' : '');
  if (pet.equippedNeck === undefined) pet.equippedNeck = (pet.level || 1) >= 2 ? 'bowtie' : '';
  if (pet.equippedEyes === undefined) pet.equippedEyes = (pet.level || 1) >= 6 ? 'glasses' : '';
  if (!Array.isArray(pet.decorUnlocked)) pet.decorUnlocked = [];
  if (!Array.isArray(pet.equippedDecor)) pet.equippedDecor = [];
  if (!Array.isArray(pet.stickers)) pet.stickers = [];
  if (!pet.dailyWish || pet.dailyWish.date !== today) {
    pet.dailyWish = { date: today, claimed: false, actionsToday: [] };
  }
  if (!Array.isArray(pet.dailyWish.actionsToday)) pet.dailyWish.actionsToday = [];
  if (pet.dailyPokeDate !== today) {
    pet.dailyPokeDate = today;
    pet.dailyPokeCount = 0;
  }
  return pet;
}

export function syncPetUnlocks(child, pet, today = todayStr()) {
  if (!child || !pet) return [];
  ensurePetState(pet, today);
  const doneTasks = countChildCompletedTasks(child);
  const focusRounds = child.focusStats?.rounds || 0;
  const habitChecks = countChildHabitChecks(child);
  const lv = pet.level || 1;
  const feeds = pet.totalFeed || 0;
  const stickerCnt = pet.stickers.length;

  const newlyUnlocked = [];
  const unlockW = (key, cond) => {
    if (cond && !pet.wardrobeUnlocked.includes(key)) {
      pet.wardrobeUnlocked.push(key);
      newlyUnlocked.push(PET_WARDROBE[key].icon + ' ' + PET_WARDROBE[key].name);
    }
  };
  unlockW('eggcap', true);
  unlockW('bowtie', lv >= 2 || doneTasks >= 2);
  unlockW('glasses', lv >= 6 || focusRounds >= 2);
  unlockW('cap', habitChecks >= 5 || stickerCnt >= 2);
  unlockW('crown', lv >= 16 || doneTasks >= 15);
  unlockW('halo', lv >= 30 || stickerCnt >= PET_STICKERS.length);

  const unlockD = (key, cond) => {
    if (cond && !pet.decorUnlocked.includes(key)) {
      pet.decorUnlocked.push(key);
      if (!pet.equippedDecor.includes(key)) pet.equippedDecor.push(key);
      newlyUnlocked.push(PET_DECOR[key].icon + ' ' + PET_DECOR[key].name);
    }
  };
  unlockD('plant', feeds >= 2);
  unlockD('lamp', focusRounds >= 1);
  unlockD('bookshelf', doneTasks >= 5);
  unlockD('rug', stickerCnt >= 3);
  unlockD('ball', habitChecks >= 3);

  return newlyUnlocked;
}

export function applyDailyPetDecay(child, today){
  if(!child || !Array.isArray(child.pets)) return;
  child.pets.forEach(pet => {
    ensurePetState(pet, today);
    if(pet.hatched === false) return;
    if(pet.lastVisitDate && pet.lastVisitDate < today){
      const d1 = new Date(pet.lastVisitDate + 'T00:00:00');
      const d2 = new Date(today + 'T00:00:00');
      const diff = Math.min(5, Math.max(1, Math.round((d2 - d1) / 86400000)));
      pet.hunger = Math.max(20, (pet.hunger ?? 65) - 12 * diff);
      pet.energy = Math.max(20, (pet.energy ?? 80) - 10 * diff);
    }
    pet.lastVisitDate = today;
    syncPetUnlocks(child, pet);
  });
}

function getPetMood(pet, score){
  if((pet.energy ?? 80) < 40) return 'sleepy';
  if((pet.hunger ?? 65) < 40) return 'hungry';
  if(score >= 80) return 'happy';
  return 'normal';
}

function getPetBubbleText(child, pet, score, date, overrideMsg=''){
  if(overrideMsg) return overrideMsg;
  if(!pet.hatched){
    if((pet.eggTaps||0) === 0) return '蛋蛋动了一下！点一点它帮它破壳吧～';
    if(pet.eggTaps === 1) return '哇！出现裂纹啦，再点 2 下就要出来咯！';
    return '马上就要出来了！最后轻点 1 下！';
  }
  const doneToday = tasksForDate(child, date).filter(t => getTaskStatus(t, date) === 'done').length;
  if((pet.hunger ?? 65) < 40) return '肚子咕噜噜叫啦，写完作业拿口粮喂我吧～';
  if((pet.energy ?? 80) < 40) return '好困呀，陪我小睡一会儿补充活力吧 zZ';
  if(doneToday > 0) return `今天已经完成 ${doneToday} 项作业啦，${esc(child.name)}真棒！`;
  if(score >= 85) return '精力满满！今天也要一起加油学习呀 ♪';
  return '摸摸我的头，我会给你加油打气哦！';
}

let _petAudioCtx = null;
export function playPetSound(kind, soundEnabled){
  try {
    if(!soundEnabled) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return;
    if(!_audioCtxReady()) return;
  } catch(e){}
  function _audioCtxReady(){
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!_petAudioCtx) _petAudioCtx = new AC();
    if(_petAudioCtx.state === 'suspended') _petAudioCtx.resume();
    const now = _petAudioCtx.currentTime;
    const playTone = (freq, start, dur, endFreq=freq, vol=0.08) => {
      const osc = _petAudioCtx.createOscillator();
      const gain = _petAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      if(endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(vol, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain); gain.connect(_petAudioCtx.destination);
      osc.start(start); osc.stop(start + dur + 0.02);
    };
    if(kind === 'poke') playTone(520, now, 0.14, 780, 0.07);
    else if(kind === 'egg') playTone(320, now, 0.09, 240, 0.09);
    else if(kind === 'care') { playTone(523, now, 0.12); playTone(659, now + 0.1, 0.16); }
    else if(kind === 'hatch' || kind === 'levelup') {
      playTone(523, now, 0.12); playTone(659, now + 0.1, 0.12);
      playTone(784, now + 0.2, 0.14); playTone(1046, now + 0.32, 0.28);
    }
    return true;
  }
}

function renderEggSVG(taps){
  const crack1 = taps >= 1 ? `<path d="M98 72 L106 86 L95 98 L108 110" fill="none" stroke="#8D5524" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  const crack2 = taps >= 2 ? `<path d="M74 96 L88 104 L82 118" fill="none" stroke="#FFE082" stroke-width="3.5" stroke-linecap="round"/><path d="M124 88 L112 100 L122 116" fill="none" stroke="#FFE082" stroke-width="3.5" stroke-linecap="round"/>` : '';
  return `<svg viewBox="0 0 200 200">
    <ellipse cx="100" cy="174" rx="46" ry="10" fill="rgba(120,70,0,.12)"/>
    <g class="egg-wobble">
      <path d="M100 32 C68 32 48 84 48 124 C48 156 71 174 100 174 C129 174 152 156 152 124 C152 84 132 32 100 32 Z" fill="#FFF7E4" stroke="#F4B254" stroke-width="4"/>
      <circle cx="78" cy="84" r="9" fill="#FFD180" opacity=".75"/>
      <circle cx="122" cy="128" r="12" fill="#FFAB91" opacity=".65"/>
      <circle cx="116" cy="68" r="6" fill="#A5D6A7" opacity=".75"/>
      ${crack1}${crack2}
    </g>
  </svg>`;
}

export function renderPetSVG(pet, mood='normal', action=''){
  const spKey = pet.species && PET_SPECIES[pet.species] ? pet.species : 'shiba';
  const sp = PET_SPECIES[spKey];
  const lv = pet.level || 1;
  const isSleepy = action === 'rest' || mood === 'sleepy';
  const isFavFeed = action === 'feed_fav';
  const isHappy = isFavFeed || action === 'poke' || action === 'play' || action === 'hug' || action === 'levelup' || mood === 'happy';
  const isHungry = !isHappy && !isSleepy && mood === 'hungry';

  let ears = '';
  if(spKey === 'shiba'){
    ears = `<g class="pet-ear-twitch"><polygon points="56,64 42,24 82,48" fill="${sp.ear}"/><polygon points="58,56 50,33 74,48" fill="#FFE0C2"/></g>
            <g class="pet-ear-twitch"><polygon points="144,64 158,24 118,48" fill="${sp.ear}"/><polygon points="142,56 150,33 126,48" fill="#FFE0C2"/></g>`;
  } else if(spKey === 'cat'){
    ears = `<g class="pet-ear-twitch"><polygon points="54,66 44,24 82,46" fill="${sp.ear}"/><polygon points="57,57 50,34 74,47" fill="#FFD1DC"/></g>
            <g class="pet-ear-twitch"><polygon points="146,66 156,24 118,46" fill="${sp.ear}"/><polygon points="143,57 150,34 126,47" fill="#FFD1DC"/></g>`;
  } else if(spKey === 'bunny'){
    ears = `<g class="pet-ear-twitch"><ellipse cx="66" cy="40" rx="14" ry="30" transform="rotate(-14 66 40)" fill="${sp.body}" stroke="#EEDBD4" stroke-width="2"/><ellipse cx="66" cy="42" rx="7" ry="20" transform="rotate(-14 66 42)" fill="${sp.ear}"/></g>
            <g class="pet-ear-twitch"><ellipse cx="134" cy="40" rx="14" ry="30" transform="rotate(14 134 40)" fill="${sp.body}" stroke="#EEDBD4" stroke-width="2"/><ellipse cx="134" cy="42" rx="7" ry="20" transform="rotate(14 134 42)" fill="${sp.ear}"/></g>`;
  } else {
    ears = `<circle cx="58" cy="48" r="16" fill="${sp.ear}"/><circle cx="142" cy="48" r="16" fill="${sp.ear}"/>`;
  }

  let faceMarks = '';
  if(spKey === 'panda'){
    faceMarks = `<ellipse cx="78" cy="86" rx="13" ry="11" transform="rotate(-18 78 86)" fill="#2F3136"/>
                 <ellipse cx="122" cy="86" rx="13" ry="11" transform="rotate(18 122 86)" fill="#2F3136"/>`;
  } else if(spKey === 'shiba'){
    faceMarks = `<ellipse cx="100" cy="102" rx="30" ry="20" fill="${sp.belly}"/>
                 <ellipse cx="80" cy="70" rx="6" ry="3.5" fill="#FFF2DC"/>
                 <ellipse cx="120" cy="70" rx="6" ry="3.5" fill="#FFF2DC"/>`;
  } else if(spKey === 'cat'){
    faceMarks = `<path d="M56 76 Q100 50 144 76 L144 64 Q100 38 56 64 Z" fill="${sp.ear}" opacity=".45"/>`;
  }

  let eyes = '';
  if(isSleepy){
    eyes = `<path d="M70 86 Q78 92 86 86" fill="none" stroke="#3D2B1F" stroke-width="3.2" stroke-linecap="round"/>
            <path d="M114 86 Q122 92 130 86" fill="none" stroke="#3D2B1F" stroke-width="3.2" stroke-linecap="round"/>`;
  } else if(isFavFeed){
    eyes = `<g data-eyes="starry"><text x="69" y="92" font-size="18" fill="#FF9500">★</text><text x="113" y="92" font-size="18" fill="#FF9500">★</text></g>`;
  } else if(isHappy){
    eyes = `<path d="M70 88 Q78 78 86 88" fill="none" stroke="#3D2B1F" stroke-width="3.4" stroke-linecap="round"/>
            <path d="M114 88 Q122 78 130 88" fill="none" stroke="#3D2B1F" stroke-width="3.4" stroke-linecap="round"/>`;
  } else {
    const eyeFill = spKey === 'panda' ? '#FFFFFF' : '#2C1F17';
    const pupilFill = spKey === 'panda' ? '#1E1F22' : '#FFFFFF';
    const r = isHungry ? 7.2 : 6;
    eyes = `<g class="pet-eye-blink">
              <circle cx="78" cy="85" r="${r}" fill="${eyeFill}"/><circle cx="${spKey==='panda'?78:80}" cy="83" r="${spKey==='panda'?3.6:2.2}" fill="${pupilFill}"/>
              <circle cx="122" cy="85" r="${r}" fill="${eyeFill}"/><circle cx="${spKey==='panda'?122:124}" cy="83" r="${spKey==='panda'?3.6:2.2}" fill="${pupilFill}"/>
            </g>`;
  }

  const mouth = isHungry || isFavFeed
    ? `<circle cx="100" cy="105" r="4.8" fill="#D96B6B"/>`
    : `<path d="M93 102 Q100 109 100 101 Q100 109 107 102" fill="none" stroke="#5A3A28" stroke-width="2.5" stroke-linecap="round"/>`;

  const hat = pet.equippedHat !== undefined ? pet.equippedHat : (lv >= 30 ? 'halo' : (lv >= 16 ? 'crown' : (lv === 1 ? 'eggcap' : '')));
  const neck = pet.equippedNeck !== undefined ? pet.equippedNeck : (lv >= 2 ? 'bowtie' : '');
  const glassesOn = (pet.equippedEyes !== undefined ? pet.equippedEyes === 'glasses' : lv >= 6) || action === 'study';

  let acc = '';
  if(hat === 'eggcap'){
    acc += `<g data-acc="eggcap"><path d="M76 46 Q100 22 124 46 L116 52 L106 44 L98 52 L88 45 Z" fill="#FFF8E7" stroke="#F4B254" stroke-width="2.5"/></g>`;
  }
  if(hat === 'cap'){
    acc += `<g data-acc="cap"><path d="M68 48 Q100 22 132 48 Z" fill="#42A5F5" stroke="#1E88E5" stroke-width="2"/><path d="M64 48 L142 50 Q124 55 98 51 Z" fill="#1976D2"/></g>`;
  }
  if(neck === 'bowtie'){
    acc += `<g data-acc="bowtie"><polygon points="100,124 85,117 85,131" fill="#FF5A4E"/><polygon points="100,124 115,117 115,131" fill="#FF5A4E"/><circle cx="100" cy="124" r="4.5" fill="#FFD54F"/></g>`;
  }
  if(glassesOn){
    acc += `<g data-acc="glasses" stroke="#37474F" stroke-width="2.6" fill="rgba(255,255,255,.22)"><circle cx="78" cy="85" r="12.5"/><circle cx="122" cy="85" r="12.5"/><line x1="90.5" y1="85" x2="109.5" y2="85"/></g>`;
  }
  if(hat === 'crown' || (hat === 'halo' && lv >= 16)){
    acc += `<g data-acc="crown"><polygon points="82,45 87,25 100,37 113,25 118,45" fill="#FFD54F" stroke="#F57C00" stroke-width="2" stroke-linejoin="round"/><circle cx="100" cy="39" r="2.6" fill="#FF5252"/></g>`;
  }
  if(hat === 'halo'){
    acc += `<g data-acc="halo"><g class="pet-halo-spin" style="transform-origin:100px 20px"><ellipse cx="100" cy="18" rx="34" ry="8" fill="none" stroke="#FFD54F" stroke-width="3.5"/><text x="64" y="20" font-size="11">✨</text><text x="128" y="20" font-size="11">✨</text></g><circle cx="100" cy="146" r="8" fill="#FFD54F" stroke="#F57C00" stroke-width="1.8"/><text x="95.5" y="150" font-size="9" font-weight="bold" fill="#8D4B00">★</text></g>`;
  }

  return `<svg viewBox="0 0 200 200">
    <ellipse cx="100" cy="176" rx="48" ry="10" fill="rgba(120,70,0,.12)"/>
    <g class="pet-tail-wag"><path d="M138 148 Q166 132 158 114" fill="none" stroke="${sp.ear}" stroke-width="12" stroke-linecap="round"/></g>
    <ellipse cx="100" cy="144" rx="40" ry="30" fill="${sp.body}" stroke="#EAD7C3" stroke-width="2"/>
    <ellipse cx="100" cy="148" rx="24" ry="20" fill="${sp.belly}"/>
    ${ears}
    <ellipse cx="100" cy="86" rx="46" ry="42" fill="${sp.body}" stroke="#EAD7C3" stroke-width="2"/>
    ${faceMarks}
    <ellipse cx="64" cy="98" rx="8" ry="5" fill="${sp.cheek}" opacity=".6"/>
    <ellipse cx="136" cy="98" rx="8" ry="5" fill="${sp.cheek}" opacity=".6"/>
    ${eyes}
    <ellipse cx="100" cy="96" rx="5.5" ry="3.8" fill="#3D2B1F"/>
    ${mouth}
    <ellipse cx="76" cy="166" rx="10" ry="7" fill="${sp.body}" stroke="#EAD7C3" stroke-width="2"/>
    <ellipse cx="124" cy="166" rx="10" ry="7" fill="${sp.body}" stroke="#EAD7C3" stroke-width="2"/>
    ${acc}
  </svg>`;
}

export function startPetAdoption(child, speciesKey='shiba', name='小达'){
  const sp = PET_SPECIES[speciesKey] || PET_SPECIES.shiba;
  const cost = child.preferences.petAdoptionPoints;
  if(child.pets.length) return { ok:false, msg:'已有专属宠物' };
  if(child.points.balance < cost) return { ok:false, msg:`积分不足 ${cost} 分` };
  const cleanName = (name||'').trim() || '小达';
  const pid = uid();
  recordPointMutation(child, 'spend', cost, '领养宠物：'+cleanName, sp.icon);
  const pet = {
    id: pid, species: sp.key, name: cleanName, emoji: sp.icon,
    hatched: false, eggTaps: 0,
    hunger: 65, mood: 80, clean: 80, energy: 80, affinity: 70,
    exp: 0, level: 1, dailyExpDate: todayStr(0), dailyExp: 0,
    adoptedAt: todayStr(0), totalFeed: 0, streak: 1, studyCount: 0,
    lastVisitDate: todayStr(0),
    wardrobeUnlocked: ['eggcap'], equippedHat: 'eggcap', equippedNeck: '', equippedEyes: '',
    decorUnlocked: [], equippedDecor: [], stickers: [],
    dailyWish: { date: todayStr(0), claimed: false, actionsToday: [] },
    dailyPokeDate: todayStr(0), dailyPokeCount: 0
  };
  child.pets.unshift(pet);
  child.petLogs.unshift({ id:uid(), petId:pid, icon:'🥚', title:'领养了宠物蛋：'+cleanName, exp:0, ts:nowStamp() });
  syncPetUnlocks(child, pet);
  return { ok:true, pet };
}

export function tapHatchEgg(child){
  const pet = child.pets[0];
  if(!pet || pet.hatched) return { ok:false };
  pet.eggTaps = (pet.eggTaps || 0) + 1;
  if(pet.eggTaps >= 3){
    pet.hatched = true;
    pet.lastVisitDate = todayStr(0);
    ensurePetState(pet, todayStr(0));
    syncPetUnlocks(child, pet);
    child.petLogs.unshift({ id:uid(), petId:pet.id, icon:'🐣', title:pet.name + '破壳而出啦！', exp:0, ts:nowStamp() });
    return { ok:true, hatchedNow:true, taps:pet.eggTaps };
  }
  return { ok:true, hatchedNow:false, taps:pet.eggTaps };
}

export function canAffordPetAction(child, actionKey, today = todayStr()) {
  const act = PET_ACTIONS.find(x => x.key === actionKey);
  if (!act) return { ok: false, useTreats: false, freeCompanion: false, costText: '' };
  const pet = child?.pets?.[0];
  const dailyState = getPetDailyExpState(pet, today);
  if (dailyState.isFull && PET_FREE_WHEN_CAPPED.has(actionKey)) {
    return { ok: true, useTreats: false, freeCompanion: true, costText: '免费陪伴' };
  }
  const treats = child.petTreats || 0;
  if (treats >= act.treatCost) return { ok: true, useTreats: true, freeCompanion: false, costText: `🍪 ${act.treatCost}口粮` };
  if (child.points.balance >= act.cost) return { ok: true, useTreats: false, freeCompanion: false, costText: `◈ ${act.cost}积分` };
  return { ok: false, useTreats: false, freeCompanion: false, costText: `🍪 ${act.treatCost}口粮 / ◈ ${act.cost}积分` };
}

export function performPetAction(child, actionKey, options = {}){
  const pet = child.pets[0], act = PET_ACTIONS.find(x=>x.key===actionKey);
  if(!pet || pet.hatched === false || !act) return { ok:false, msg:'暂无可互动宠物' };
  const today = options.today || todayStr(0);
  ensurePetState(pet, today);
  const dailyBefore = getPetDailyExpState(pet, today);
  const freeCompanion = dailyBefore.isFull && PET_FREE_WHEN_CAPPED.has(actionKey);

  let usedTreats = false;
  if(!freeCompanion){
    if((child.petTreats || 0) >= act.treatCost){
      child.petTreats -= act.treatCost;
      usedTreats = true;
    } else if(child.points.balance >= act.cost){
      recordPointMutation(child, 'spend', act.cost, '宠物照顾：'+act.name, act.icon);
    } else {
      return { ok:false, msg:`口粮与积分都不足（需 ${act.treatCost} 口粮或 ${act.cost} 积分）` };
    }
  }

  let rawExpGain = act.exp;
  let isFavoriteFood = false;
  let food = null;
  if(actionKey === 'feed' && options.foodKey && PET_FOODS[options.foodKey]){
    food = PET_FOODS[options.foodKey];
    if(food.favOf === pet.species){
      isFavoriteFood = true;
      rawExpGain += 5;
      pet.mood = Math.min(100, (pet.mood ?? 80) + 10);
      pet.favFoodDiscovered = true;
    }
  }

  pet[act.stat] = Math.min(100, (pet[act.stat] ?? 60) + act.val);
  if(act.key === 'play') pet.energy = Math.max(20, (pet.energy ?? 80) - 5);
  const expRes = grantPetExp(pet, rawExpGain, today);
  pet.totalFeed = (pet.totalFeed || 0) + 1;
  if(act.key === 'study') pet.studyCount = (pet.studyCount || 0) + 1;

  if(!pet.dailyWish.actionsToday.includes(actionKey)) pet.dailyWish.actionsToday.push(actionKey);

  let newSticker = null;
  if(pet.totalFeed % 3 === 0){
    const nextSticker = PET_STICKERS.find(s => !pet.stickers.includes(s.key));
    if(nextSticker){
      pet.stickers.push(nextSticker.key);
      newSticker = nextSticker;
      child.petLogs.unshift({ id:uid(), petId:pet.id, icon:nextSticker.icon, title:'寻宝发现贴纸：'+nextSticker.name, exp:0, ts:nowStamp() });
    }
  }

  const newlyUnlocked = syncPetUnlocks(child, pet, today);
  const titleSuffix = food ? `（${food.name}${isFavoriteFood ? '·最爱!' : ''}）` : '';
  const logDesc = freeCompanion ? ' · 免费陪伴互动' : ' · 状态提升';
  child.petLogs.unshift({ id:uid(), petId:pet.id, icon:food?food.icon:act.icon, title:act.name + titleSuffix + logDesc, exp:expRes.actual, ts:nowStamp() });
  const nowTs = Date.now();
  pet.updatedAt = nowTs;
  child.updatedAt = nowTs;
  return {
    ok:true, action:act, usedTreats, freeCompanion,
    expGain:expRes.actual, rawExpGain, dailyCapped:expRes.capped, dailyFull:expRes.dailyFull,
    isFavoriteFood, food, newSticker, newlyUnlocked,
    oldLevel:expRes.oldLevel, newLevel:expRes.newLevel, leveledUp:expRes.leveledUp, stageChanged:expRes.stageChanged
  };
}

export function performFreePoke(child, today = todayStr()){
  const pet = child?.pets?.[0];
  if(!pet || pet.hatched === false) return { ok:false, affinityGained:0, pokesToday:0 };
  ensurePetState(pet, today);
  let affinityGained = 0;
  if(pet.dailyPokeCount < 3){
    pet.dailyPokeCount += 1;
    pet.affinity = Math.min(100, (pet.affinity ?? 70) + 2);
    affinityGained = 2;
  }
  return { ok:true, affinityGained, pokesToday: pet.dailyPokeCount };
}

export function getDailyWishStatus(child, pet, today = todayStr()){
  if(!child || !pet) return null;
  ensurePetState(pet, today);
  const dayNum = Math.floor(new Date(today + 'T00:00:00Z').getTime() / 86400000);
  const doneTasks = tasksForDate(child, today).filter(t => getTaskStatus(t, today) === 'done').length;
  const doneHabits = (child.habits || []).filter(h => (h.dates || []).includes(today)).length;
  const focusRounds = child.focusStats?.rounds || 0;
  const actionsToday = pet.dailyWish.actionsToday || [];

  const templates = [
    {
      id: 'wish_hw_feed',
      title: '完成 1 项作业并喂食 1 次',
      desc: '写完作业掉落口粮，喂我吃一口吧',
      studyDone: doneTasks >= 1,
      careDone: actionsToday.includes('feed')
    },
    {
      id: 'wish_habit_hug',
      title: '打卡 1 个习惯并拥抱或玩耍 1 次',
      desc: '坚持好习惯，我们一起开心玩',
      studyDone: doneHabits >= 1 || doneTasks >= 1,
      careDone: actionsToday.includes('hug') || actionsToday.includes('play')
    },
    {
      id: 'wish_study_care',
      title: '专注或完成 1 项任务并照料宠物 1 次',
      desc: '认真学习后别忘了来小屋看看我',
      studyDone: doneTasks >= 1 || focusRounds >= 1,
      careDone: actionsToday.length >= 1
    }
  ];
  const tpl = templates[Math.abs(dayNum) % templates.length];
  const claimed = Boolean(pet.dailyWish.claimed);
  return { ...tpl, ready: tpl.studyDone && tpl.careDone && !claimed, claimed };
}

export function claimDailyWish(child, today = todayStr()){
  const pet = child?.pets?.[0];
  if(!pet || pet.hatched === false) return { ok:false, msg:'尚未孵化宠物' };
  const status = getDailyWishStatus(child, pet, today);
  if(!status.ready || status.claimed) return { ok:false, msg:'今日心愿尚未达成或已领取' };

  pet.dailyWish.claimed = true;
  const expRes = grantPetExp(pet, 25, today);
  child.petTreats = (child.petTreats || 0) + 1;

  let newSticker = null;
  const nextSticker = PET_STICKERS.find(s => !pet.stickers.includes(s.key));
  if(nextSticker){
    pet.stickers.push(nextSticker.key);
    newSticker = nextSticker;
  }
  const newlyUnlocked = syncPetUnlocks(child, pet, today);
  child.petLogs.unshift({ id:uid(), petId:pet.id, icon:'🎁', title:'达成今日心愿：'+status.title, exp:expRes.actual, ts:nowStamp() });
  return { ok:true, exp:expRes.actual, dailyCapped:expRes.capped, newSticker, newlyUnlocked, leveledUp:expRes.leveledUp, newLevel:expRes.newLevel };
}

export function awardPetFocusBonus(child, today = todayStr()){
  child.petTreats = (child.petTreats || 0) + 1;
  const pet = child.pets?.[0];
  if(!pet || pet.hatched === false) return { hasPet:false, leveledUp:false, newlyUnlocked:[] };
  ensurePetState(pet, today);
  const expRes = grantPetExp(pet, 10, today);
  pet.affinity = Math.min(100, (pet.affinity ?? 70) + 8);
  pet.studyCount = (pet.studyCount || 0) + 1;
  const newlyUnlocked = syncPetUnlocks(child, pet, today);
  child.petLogs.unshift({ id:uid(), petId:pet.id, icon:'🍅', title:'番茄专注陪学联动', exp:expRes.actual, ts:nowStamp() });
  return { hasPet:true, exp:expRes.actual, dailyCapped:expRes.capped, leveledUp:expRes.leveledUp, newLevel:expRes.newLevel, newlyUnlocked };
}

function shibaStudyFrames(level){
  const atlas = SHIBA_ART.study[getShibaVisualGrowth(level).art];
  return atlas.frames.map(frame => `<span class="shiba-study-frame" style="${shibaArtStyle(atlas,frame.crop)};left:${frame.left}%;bottom:${frame.bottom}%;width:${frame.width}%;aspect-ratio:${frame.crop[2]}/${frame.crop[3]}"></span>`).join('');
}

export function renderFocusPetCompanion(child, state){
  const pet = child?.pets?.[0];
  if(!pet || pet.hatched === false) return '';
  ensurePetState(pet);
  if (pet.species === 'shiba') {
    const sp = getShibaSpriteStyle(pet.level,'sleep');
    const [,,width,height] = PET_SHIBA_SPRITES[sp.growth.art].frames.sleep;
    const caption = { ready:'准备好就一起开始', active:'小柴犬正陪你专注', paused:'休息一下，我等你', done:'完成一轮，真棒！' }[state];
    return `<section class="focus-companion" data-state="${state}">
      <div class="card-h"><b>${esc(pet.name)}陪学</b><span class="tag" role="status">${caption}</span></div>
      <div class="focus-companion-room" aria-hidden="true">
        <i class="pet-illust-prop pet-illust-book">${PET_ILLUST_PROPS_SVG.book}</i>
        <span class="focus-companion-dog" style="width:${Math.min(42,sp.baseSize)}%;aspect-ratio:${width}/${height}">${shibaStudyFrames(pet.level)}</span>
        <span class="focus-companion-finish">✦ ✧ ✦</span>
      </div>
    </section>`;
  }
  const running = state === 'active';
  const bubble = running ? '我在陪你专注，加油！' : '完成一轮专注送 1 份免费口粮和 +10 EXP 哦';
  return `<div class="focus-pet-bar">
    <div class="focus-pet-svg ${running?'pet-breathe':''}">${renderPetSVG(pet, 'normal', running ? 'study' : '')}</div>
    <div style="flex:1;min-width:0;text-align:left">
      <div style="font-size:13px;font-weight:700;color:#6C4415">${esc(pet.name)} 正在陪学</div>
      <div style="font-size:12px;color:#8D6E63;margin-top:2px">${bubble}</div>
    </div>
  </div>`;
}

function renderRoomDecorHTML(pet){
  const items = pet.equippedDecor || [];
  if(!items.length) return '';
  const slots = {
    plant:     { icon:'🪴', cls:'decor-left' },
    lamp:      { icon:'🛋️', cls:'decor-right' },
    bookshelf: { icon:'📚', cls:'decor-top-left' },
    rug:       { icon:'⭐', cls:'decor-floor' },
    ball:      { icon:'⚽', cls:'decor-ball' }
  };
  return `<div class="pet-room-decor">${items.map(k => slots[k] ? `<span class="decor-item ${slots[k].cls}" title="${esc(PET_DECOR[k]?.name||'')}">${slots[k].icon}</span>` : '').join('')}</div>`;
}

function spawnParticles(layer, list){
  if(!layer) return;
  list.forEach(item => {
    const el = document.createElement('div');
    el.className = 'fx-particle ' + item.cls;
    if(item.text) el.textContent = item.text;
    if(item.style) Object.assign(el.style, item.style);
    if(item.vars) Object.entries(item.vars).forEach(([k,val]) => el.style.setProperty(k, val));
    layer.appendChild(el);
    setTimeout(() => el.remove(), item.ttl || 1400);
  });
}

export function spawnScrubBubble(xPct = 50, yPct = 50){
  const layer = $('#petFxLayer');
  if(!layer) return;
  spawnParticles(layer, [{ cls:'fx-bubble', ttl:900, style:{ left:`${xPct}%`, top:`${yPct}%` } }]);
}

let _petResetTimer = null;
let _petChoreoTimers = [];
let _petPokeCombo = 0;
let _petLastPokeTs = 0;
let _petBallLeft = false;

function clearPetChoreoTimers(){
  clearTimeout(_petResetTimer);
  _petResetTimer = null;
  _petChoreoTimers.forEach(t => clearTimeout(t));
  _petChoreoTimers = [];
}

function schedulePetStep(delay, fn){
  const t = setTimeout(fn, delay);
  _petChoreoTimers.push(t);
  return t;
}

function applyShibaStageVisual(stage, pet, opts = {}){
  if(!stage || !pet) return;
  const actor = stage.querySelector('#petActor');
  const sprite = actor?.querySelector('.pet-illust-sprite');
  if(!actor || !sprite) return;
  const scene = opts.scene || stage.dataset.scene || 'home';
  const pose = opts.pose || 'idle';
  const facing = opts.facing ?? 1;
  const x = opts.x ?? SHIBA_RUG.x;
  const y = opts.y ?? SHIBA_RUG.y;
  const level = opts.level || pet.level;
  const sp = getShibaSpriteStyle(level, pose, facing, opts.frame);
  const depth = scene === 'sleep' ? Math.max(0, Math.min(1,(SHIBA_RUG.y-y)/(SHIBA_RUG.y-SHIBA_BED.y))) : 0;
  const atBed = scene === 'sleep' && x === SHIBA_BED.x && y === SHIBA_BED.y;
  const size = atBed && pose === 'sleep' ? Math.min(sp.baseSize * .71, 20 + 3 * Math.min(1,(sp.growth.volume-1)/1.5)) : sp.baseSize * (1 - .29 * depth);
  stage.dataset.scene = scene;
  if(opts.wash !== undefined) stage.dataset.wash = String(opts.wash);
  if(opts.feed !== undefined) stage.dataset.feed = String(opts.feed);
  if(opts.ball !== undefined) stage.dataset.ball = opts.ball;
  stage.dataset.pose = '';
  sprite.setAttribute('style', sp.style);
  sprite.innerHTML = pose === 'study' ? `<span class="shiba-study-active">${shibaStudyFrames(level)}</span>` : sp.outfit;
  if (pose === 'study') sprite.style.backgroundImage = 'none';
  stage.toggleAttribute('data-in-bed', atBed || pose === 'bedExit');
  stage.toggleAttribute('data-bath-front', scene === 'bath' && ['bathExit','dry','washed'].includes(pose));
  void stage.offsetWidth;
  stage.dataset.pose = pose;
  stage.style.setProperty('--pet-x', `${x}%`);
  stage.style.setProperty('--pet-y', `${y}%`);
  stage.style.setProperty('--pet-size', `${size.toFixed(2)}%`);
}

function shibaStageFrames(stage, pet, opts, atlas, sequence, finish){
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frames = still ? [[sequence.at(-1)[0], 460]] : sequence;
  const show = index => {
    if (!stage.isConnected) return;
    const [name,time] = frames[index];
    applyShibaStageVisual(stage, pet, { ...opts, frame:{ atlas, name, role:opts.role } });
    schedulePetStep(time, index + 1 < frames.length ? () => show(index+1) : finish);
  };
  show(0);
}

const SHIBA_TOUCH = [['tilt',155],['nuzzle',240],['wagLeft',125],['wagRight',125],['wagLeft',125],['wagRight',155]];

export function previewShibaFit(pet, level, pose){
  const stage = $('#petIllustStage');
  if (!stage || pet?.species !== 'shiba') return;
  clearPetChoreoTimers();
  const previewLabel = stage.querySelector('.shiba-level-label');
  if (previewLabel) previewLabel.textContent = '试穿 Lv.' + level;
  const standing = getShibaSpriteStyle(level);
  for (const thumb of document.querySelectorAll('.shiba-fitting-thumb')) {
    thumb.setAttribute('style',standing.style);
    thumb.innerHTML = standing.outfit;
  }
  if (pose === 'tilt') {
    const atlas = SHIBA_ART.touch[getShibaVisualGrowth(level).art];
    applyShibaStageVisual(stage, pet, {level, scene:'home', pose:'tilt', frame:{atlas,name:'tilt',role:'touch'}});
    return;
  }
  const bed = stage.querySelector('.shiba-room-bed');
  applyShibaStageVisual(stage, pet, pose === 'sleep'
    ? {level, scene:'sleep', pose:'sleep', facing:-1, ...(bed ? SHIBA_BED : SHIBA_RUG)}
    : {level, scene:'home', pose:'idle', ...SHIBA_RUG});
}

export function triggerPetAnimation(child, kind, expGain=0, leveledUp=false, extra={}){
  const actor = $('#petActor'), layer = $('#petFxLayer'), card = $('#petStageCard'), bubble = $('#petBubble');
  if(!actor || !layer) return;
  const pet = child.pets[0]; if(!pet) return;
  const score = Math.round((pet.hunger + pet.mood + pet.clean + pet.energy + pet.affinity) / 5);
  const mood = getPetMood(pet, score);

  clearPetChoreoTimers();

  const illustStage = $('#petIllustStage');
  if(illustStage && pet.species === 'shiba' && pet.hatched !== false && kind !== 'egg' && kind !== 'hatch'){
    const form = getShibaVisualGrowth(pet.level).art;
    const careArt = SHIBA_ART.care[form];
    const hasBed = Boolean(illustStage.querySelector('.shiba-room-bed'));
    const growthArt = leveledUp && [6,12].includes(pet.level) ? SHIBA_ART.growth[form] : null;
    const settle = () => applyShibaStageVisual(illustStage, pet, {scene:'home', pose:'idle', ...SHIBA_RUG});
    const idle = () => {
      if (!growthArt) return settle();
      setBubble('伸伸腿，小柴犬长大了一点！');
      shibaStageFrames(illustStage, pet, {scene:'home',pose:'grow'}, growthArt, [[0,300],[1,300],[2,420],[3,480]], settle);
    };
    const expBadge = expGain > 0
      ? (kind === 'feed_fav' ? `最爱 +${expGain} EXP` : `+${expGain} EXP`)
      : (extra.dailyCapped ? '今日成长已满' : '');
    const setBubble = text => { if(bubble && text) bubble.textContent = text; };

    if(kind === 'poke'){
      const now = Date.now();
      _petPokeCombo = (now - _petLastPokeTs < 3200) ? Math.min(3, _petPokeCombo + 1) : 1;
      _petLastPokeTs = now;
      shibaStageFrames(illustStage, pet, {scene:'home', pose:'tilt', role:'touch', feed:0,wash:0}, SHIBA_ART.touch[form], SHIBA_TOUCH, idle);
      const lines = [
        '嘿嘿，摸摸头好舒服，今天学习元气满满！',
        '被连着摸头啦，尾巴都快摇成风车了～',
        '最喜欢和你在一起了 ♥'
      ];
      setBubble(lines[_petPokeCombo - 1]);
      const pts = [{ cls:'fx-heart', text:'♥', style:{ left:'56%', top:'38%', color:'#ff7b93' } }];
      if(_petPokeCombo >= 2) pts.push({ cls:'fx-heart', text:'♥', style:{ left:'43%', top:'34%', color:'#ff7b93' } });
      if(_petPokeCombo >= 3) pts.push({ cls:'fx-star', text:'✦', style:{ left:'50%', top:'28%' } });
      spawnParticles(layer, pts);
    } else if(kind === 'feed' || kind === 'feed_fav'){
      applyShibaStageVisual(illustStage, pet, { scene:'feed', pose:'eat', x:45, y:83, facing:1, feed:1, wash:0 });
      setBubble(kind === 'feed_fav'
        ? `哇！！这是我最爱的${extra.food?.name || '肉骨头'} ★ ★`
        : `咔嚓咔嚓！谢谢你的${extra.food?.name || '美味食物'}`);
      const pts = [{ cls:'fx-star', text:'✦', style:{ left:'60%', top:'54%' } }];
      if(expBadge) pts.push({ cls:'fx-exp', text:expBadge, style:{ left:'50%', top:'24%' } });
      spawnParticles(layer, pts);
      shibaStageFrames(illustStage, pet, {scene:'feed',pose:'chew',x:45,y:83,feed:1,wash:0}, careArt.feed,
        [[0,360],[1,330],[2,290],[3,520]], idle);
    } else if(kind === 'play'){
      _petBallLeft = !_petBallLeft;
      const facing = _petBallLeft ? -1 : 1;
      const ballSide = _petBallLeft ? 'left' : 'right';
      applyShibaStageVisual(illustStage, pet, { scene:'play', pose:'bow', x:46, y:83, facing, ball:ballSide, feed:0, wash:0 });
      setBubble('小柴犬压低前爪，盯住滚动的小球！');
      if(expBadge) spawnParticles(layer, [{ cls:'fx-exp', text:expBadge, style:{ left:'50%', top:'24%' } }]);
      schedulePetStep(280, () => {
        const s = $('#petIllustStage');
        if(!s) return;
        const targetX = _petBallLeft ? 35 : 64;
        setBubble('沿着地毯飞奔追球啦！🎾');
        shibaStageFrames(s, pet, {scene:'play', pose:'chase', x:targetX, y:83, facing, ball:ballSide}, SHIBA_ART.run[form], [[0,108],[1,108],[0,108],[1,108],[0,188]], () => {
          const s2 = $('#petIllustStage');
          if(!s2) return;
          applyShibaStageVisual(s2, pet, { scene:'play', pose:'idle', x:targetX, y:83, facing, ball:ballSide });
          setBubble('追到小球啦！真开心 ✦');
          spawnParticles($('#petFxLayer'), [{ cls:'fx-star', text:'✦', style:{ left:`${targetX}%`, top:'40%' } }]);
        });
      });
    } else if(kind === 'bath'){
      applyShibaStageVisual(illustStage, pet, { scene:'bath', pose:'rinse', x:50, y:71, facing:1, wash:0, feed:0 });
      setBubble('哗啦啦，泡沫冲干净啦～');
      const drops = [[44,46],[48,58],[53,48],[57,60],[61,50],[64,62]].map(([x,y]) => ({
        cls:'fx-water-drop', style:{ left:`${x}%`, top:`${y}%` }
      }));
      if(expBadge) drops.push({ cls:'fx-exp', text:expBadge, style:{ left:'50%', top:'24%' } });
      spawnParticles(layer, drops);
      schedulePetStep(680, () => {
        const s = $('#petIllustStage');
        if(!s) return;
        applyShibaStageVisual(s, pet, { scene:'bath', pose:'bathExit', x:54, y:92, wash:0 });
        setBubble('小柴犬跳出浴缸。');
        schedulePetStep(560, () => {
          setBubble('小柴犬在浴缸前甩掉水珠。');
          shibaStageFrames(s, pet, { scene:'bath', pose:'washed', x:54, y:92 }, careArt.shake,
            [[0,170],[1,135],[2,135],[1,135],[2,135],[3,460]], idle);
        });
      });
    } else if(kind === 'rest'){
      applyShibaStageVisual(illustStage, pet, {scene:'sleep', pose:'idle', ...SHIBA_RUG});
      applyShibaStageVisual(illustStage, pet, {scene:'sleep', pose:'bedtime', facing:-1, ...(hasBed ? SHIBA_BED_STEP : {x:42,y:78}), feed:0,wash:0});
      setBubble(hasBed ? '小柴犬朝窗边的小窝跑去。' : '小柴犬找了个舒服的地方。');
      if(expBadge) spawnParticles(layer, [{ cls:'fx-exp', text:expBadge, style:{ left:'50%', top:'24%' } }]);
      schedulePetStep(580, () => {
        const s = $('#petIllustStage');
        if(!s) return;
        const curl = () => {
          applyShibaStageVisual(s, pet, {scene:'sleep', pose:'sleep', facing:-1, ...(hasBed ? SHIBA_BED : {x:42,y:78})});
          setBubble(hasBed ? '小柴犬蜷在窝里睡着了。' : '小柴犬在地板上蜷着睡着了。');
        };
        if (!hasBed) return curl();
        applyShibaStageVisual(s, pet, {scene:'sleep', pose:'bedEnter', facing:-1, ...SHIBA_BED});
        schedulePetStep(340, curl);
      });
    } else if(kind === 'wake'){
      setBubble('小柴犬睁眼、打哈欠，伸长前爪。');
      shibaStageFrames(illustStage, pet, {scene:'sleep', pose:'wake', role:'wake', facing:-1, ...(hasBed ? SHIBA_BED : {x:42,y:78})}, careArt.wake,
        [[0,220],[1,360],[2,420],[3,390]], () => {
        const returnToRug = () => {
          applyShibaStageVisual(illustStage, pet, {scene:'sleep',pose:'returning',...SHIBA_RUG});
          setBubble('小柴犬醒啦，走回地毯。');
          schedulePetStep(580, idle);
        };
        if (!hasBed) return returnToRug();
        applyShibaStageVisual(illustStage, pet, {scene:'sleep',pose:'bedExit',...SHIBA_BED_STEP});
        schedulePetStep(340, returnToRug);
      });
    } else if(kind === 'study'){
      applyShibaStageVisual(illustStage, pet, { scene:'study', pose:'study', x:46, y:77, facing:1, feed:0, wash:0 });
      setBubble('摊开绘本，安安静静陪你学习 📚');
      const pts = [
        { cls:'fx-star', text:'✦', style:{ left:'42%', top:'36%' } },
        { cls:'fx-star', text:'⭐', style:{ left:'58%', top:'34%' } }
      ];
      if(expBadge) pts.push({ cls:'fx-exp', text:expBadge, style:{ left:'50%', top:'24%' } });
      spawnParticles(layer, pts);
      schedulePetStep(5000, () => {
        const s = $('#petIllustStage');
        if(s) applyShibaStageVisual(s, pet, { scene:'home', pose:'idle', x:50, y:83, facing:1 });
      });
    } else {
      applyShibaStageVisual(illustStage, pet, { scene:'home', pose:'greet', x:50, y:83, facing:1, feed:0, wash:0 });
      setBubble(kind === 'wish' ? '心愿达成啦！送你一份寻宝小惊喜 🎁' : '暖暖的拥抱，亲密度 UP ❤️');
      const pts = [
        { cls:'fx-heart', text:kind === 'wish' ? '🎁' : '❤️', style:{ left:'44%', top:'36%' } },
        { cls:'fx-star', text:'✨', style:{ left:'58%', top:'34%' } }
      ];
      if(expBadge) pts.push({ cls:'fx-exp', text:expBadge, style:{ left:'50%', top:'24%' } });
      spawnParticles(layer, pts);
      schedulePetStep(900, () => {
        const s = $('#petIllustStage');
        if(s) applyShibaStageVisual(s, pet, { scene:'home', pose:'idle', x:50, y:83, facing:1 });
      });
    }

    if(leveledUp && card){
      const ban = document.createElement('div');
      ban.className = 'pet-levelup-banner';
      ban.textContent = `🎉 升到 Lv.${pet.level} · ${shibaStageLabel(pet.level)}`;
      card.appendChild(ban);
      setTimeout(() => ban.remove(), 2200);
      spawnParticles(layer, Array.from({ length: 6 }, (_, i) => ({
        cls:'fx-star', text:'🌟', style:{ left:`${24 + i * 10}%`, top:`${28 + (i % 2) * 12}%` }
      })));
    }
    return;
  }

  actor.classList.remove('anim-poke','anim-jump','anim-chew','anim-sway','egg-shake-1','egg-shake-2');
  void actor.offsetWidth;

  if(kind === 'egg'){
    actor.classList.add(pet.eggTaps === 1 ? 'egg-shake-1' : 'egg-shake-2');
    return;
  }
  if(kind === 'hatch'){
    actor.classList.add('anim-jump');
    const colors = ['#FF9500','#FF5252','#4CAF50','#2196F3','#FFD54F','#AB47BC'];
    spawnParticles(layer, Array.from({length:16}, (_,i)=>({
      cls:'fx-confetti', ttl:1200,
      style:{ background:colors[i%colors.length] },
      vars:{ '--tx':`${(Math.random()-0.5)*240}px`, '--ty':`${-40 - Math.random()*130}px` }
    })));
    return;
  }

  actor.innerHTML = renderPetSVG(pet, mood, kind);
  const animMap = { poke:'anim-poke', feed:'anim-chew', feed_fav:'anim-jump', play:'anim-jump', hug:'anim-sway', study:'anim-sway', bath:'anim-jump', rest:'pet-breathe', wish:'anim-jump' };
  actor.classList.add(animMap[kind] || 'anim-poke');
  if(kind === 'rest' && card) card.classList.add('is-resting');

  const bubbleTexts = {
    poke: ['嘿嘿，好舒服～', '摸摸头，今天学习元气满满！', '再戳我一下呀 ♡'][Math.floor(Math.random()*3)],
    feed: `真香呀！谢谢你的${extra.food?.name || '美味食物'}`,
    feed_fav: `哇！！这是我最爱的${extra.food?.name || '美食'} ★ ★`,
    bath: '搓出好多泡泡，洗得闪闪发光！✨',
    rest: '小睡一会儿真舒服… zZ',
    play: '接住球啦！太开心了 🎾',
    study: '戴上小眼镜，陪你认真读书！📚',
    hug: '暖暖的拥抱，亲密度 UP ❤️',
    wish: '心愿达成啦！送你一份寻宝小惊喜 🎁'
  };
  if(bubble && bubbleTexts[kind]) bubble.textContent = bubbleTexts[kind];

  const expText = expGain > 0 ? `+${expGain} EXP` : (extra.dailyCapped ? '今日成长已满' : '');
  const particles = [];
  if(kind === 'poke') particles.push({cls:'fx-heart',text:'💗',style:{left:'42%',top:'36%'}},{cls:'fx-heart',text:'💖',style:{left:'58%',top:'32%'}},{cls:'fx-heart',text:'💕',style:{left:'50%',top:'26%'}});
  if(kind === 'feed') particles.push({cls:'fx-food',text:extra.food?.icon||'🍖',style:{left:'54%',top:'45%'}}, ...(expText ? [{cls:'fx-exp',text:expText,style:{left:'50%',top:'30%'}}] : []));
  if(kind === 'feed_fav') particles.push({cls:'fx-food',text:extra.food?.icon||'🍖',style:{left:'54%',top:'45%'}},{cls:'fx-star',text:'★',style:{left:'36%',top:'34%'}},{cls:'fx-star',text:'★',style:{left:'64%',top:'34%'}}, ...(expText ? [{cls:'fx-exp',text:expGain>0?`最爱 +${expGain} EXP`:expText,style:{left:'50%',top:'24%'}}] : []));
  if(kind === 'bath') particles.push({cls:'fx-bubble',style:{left:'36%',top:'48%'}},{cls:'fx-bubble',style:{left:'62%',top:'44%'}},{cls:'fx-star',text:'✨',style:{left:'50%',top:'32%'}}, ...(expText ? [{cls:'fx-exp',text:expText,style:{left:'50%',top:'26%'}}] : []));
  if(kind === 'rest') particles.push({cls:'fx-zzz',text:'Z',style:{left:'60%',top:'36%'}},{cls:'fx-zzz',text:'z',style:{left:'66%',top:'42%'}}, ...(expText ? [{cls:'fx-exp',text:expText,style:{left:'45%',top:'28%'}}] : []));
  if(kind === 'play') particles.push({cls:'fx-ball',text:'🎾',style:{left:'48%',top:'46%'}}, ...(expText ? [{cls:'fx-exp',text:expText,style:{left:'50%',top:'26%'}}] : []));
  if(kind === 'study') particles.push({cls:'fx-star',text:'📖',style:{left:'40%',top:'36%'}},{cls:'fx-star',text:'⭐',style:{left:'60%',top:'34%'}}, ...(expText ? [{cls:'fx-exp',text:expText,style:{left:'50%',top:'25%'}}] : []));
  if(kind === 'hug') particles.push({cls:'fx-heart',text:'❤️',style:{left:'44%',top:'36%'}},{cls:'fx-heart',text:'🤗',style:{left:'58%',top:'34%'}}, ...(expText ? [{cls:'fx-exp',text:expText,style:{left:'50%',top:'25%'}}] : []));
  if(kind === 'wish') particles.push({cls:'fx-star',text:'🎁',style:{left:'44%',top:'32%'}},{cls:'fx-star',text:'✨',style:{left:'58%',top:'30%'}}, ...(expText ? [{cls:'fx-exp',text:expText,style:{left:'50%',top:'22%'}}] : []));

  if(leveledUp){
    actor.classList.add('anim-jump');
    for(let i=0;i<8;i++) particles.push({ cls:'fx-star', text:'🌟', style:{ left:`${25+i*7}%`, top:`${28+(i%2)*14}%` } });
    if(card){
      const ban = document.createElement('div');
      ban.className = 'pet-levelup-banner';
      ban.textContent = `🎉 升到 Lv.${pet.level} · 解锁 ${petStage(pet.level).name}（${petStage(pet.level).acc}）`;
      card.appendChild(ban);
      setTimeout(() => ban.remove(), 2100);
    }
  }
  spawnParticles(layer, particles);

  _petResetTimer = setTimeout(() => {
    const a = $('#petActor'), c = $('#petStageCard');
    if(a){
      a.classList.remove('anim-poke','anim-jump','anim-chew','anim-sway');
      a.innerHTML = renderPetSVG(pet, mood, '');
    }
    if(c) c.classList.remove('is-resting');
  }, 1600);
}

function shibaWardrobePanel(pet){
  const sp = getShibaSpriteStyle(pet.level);
  const decor = pet.shibaRoom ?? ['bed','lamp','basket','rug'];
  return `<div class="card">
    <div class="card-h"><h2>试穿</h2></div>
    <div class="chips shiba-try-options" aria-label="试穿等级">
      ${[1,6,12].map(level => `<button class="chip" aria-pressed="false" data-a="shibafitlevel" data-v="${level}">Lv.${level}</button>`).join('')}
    </div>
    <div class="pet-wardrobe-grid">
      ${Object.entries(SHIBA_WARDROBE).map(([key,item]) => {
        const on = pet[item.field] === key;
        return `<button class="pet-item-btn ${on?'equipped':''}" aria-pressed="${on}" data-a="shibawear" data-v="${key}">
          <span class="shiba-fitting-thumb" data-item="${key}" style="${sp.style}" aria-hidden="true">${sp.outfit}</span>
          <span class="pi-name">${item.name}</span><span class="pi-sub">${on?'已穿戴':'试穿'}</span>
        </button>`;
      }).join('')}
    </div>
    <div class="chips shiba-try-options" aria-label="试穿姿势">
      ${[['stand','站立'],['tilt','歪头'],['sleep','蜷睡']].map(([pose,name]) => `<button class="chip ${pose==='stand'?'on':''}" aria-pressed="${pose==='stand'}" data-a="shibafitpose" data-v="${pose}">${name}</button>`).join('')}
    </div>
    <div class="card-h"><h2>布置小屋</h2></div>
    <div class="pet-wardrobe-grid">
      ${Object.entries(SHIBA_ROOM_ITEMS).map(([key,{name,src}]) => `<button class="pet-item-btn ${decor.includes(key)?'equipped':''}" aria-pressed="${decor.includes(key)}" data-a="shibaroom" data-v="${key}"><img class="shiba-furniture-thumb" src="${src}" alt=""><span class="pi-name">${name}</span><span class="pi-sub">${decor.includes(key)?'已摆放':'摆放'}</span></button>`).join('')}
    </div>
  </div>`;
}

function renderPetEntryStage(species, label, soundBtn, eggTaps){
  const waiting = eggTaps !== undefined;
  let actor;
  if (waiting) {
    actor = `<button class="pet-illust-pet pet-entry-egg" id="petActor" data-a="tapegg" aria-label="轻点宠物蛋">${renderEggSVG(eggTaps)}</button>`;
  } else if (species.key === 'shiba') {
    const sp = getShibaSpriteStyle(1);
    actor = `<div class="pet-illust-pet pet-entry-preview" aria-hidden="true"><span class="pet-illust-sprite" style="${sp.style}"></span></div>`;
  } else {
    actor = `<div class="pet-illust-pet pet-entry-preview" aria-hidden="true">${renderPetSVG({species:species.key,level:1,equippedHat:''},'happy')}</div>`;
  }
  return `<div class="pet-stage-card pet-illust-card" id="petStageCard">
    <div class="pet-illust-stage pet-entry-stage" style="--pet-x:51%;--pet-y:78%;--pet-size:27%">
      <div class="pet-stage-top pet-illust-top"><span class="pet-stage-pill">${esc(label)}</span>${soundBtn}</div>
      ${shibaFurnitureHTML({},false)}
      ${actor}
      <div class="pet-fx-layer" id="petFxLayer"></div>
    </div>
  </div>`;
}

function renderPetAdoption(child, draft, soundBtn){
  const species = PET_SPECIES[draft?.species] || PET_SPECIES.shiba;
  const cost = child.preferences.petAdoptionPoints;
  const missing = Math.max(0,cost - child.points.balance);
  return `<div class="pet-layout pet-entry-layout">
    ${renderPetEntryStage(species,species.name,soundBtn)}
    <section class="card pet-entry-card" aria-labelledby="adoptTitle">
      <div class="card-h"><h2 id="adoptTitle">领养陪学伙伴</h2><span class="tag">可用 ${child.points.balance} 积分</span></div>
      <div class="pet-entry-species" aria-label="选择小伙伴">
        ${Object.values(PET_SPECIES).map(sp=>`<button type="button" class="pet-item-btn ${species.key===sp.key?'equipped':''}" data-a="pickspecies" data-v="${sp.key}" aria-pressed="${species.key===sp.key}"><span class="pi-ic" aria-hidden="true">${sp.icon}</span><span class="pi-name">${sp.name}</span></button>`).join('')}
      </div>
      <label class="pet-entry-label" for="adoptInlineName">伙伴昵称</label>
      <input class="pet-entry-name" type="text" id="adoptInlineName" maxlength="20" value="${esc(draft?.name ?? '小达')}">
      <button type="button" class="btn btn-pri btn-block" data-a="saveadopt"${missing ? ' disabled aria-describedby="adoptHelp"' : ''}>${cost ? `领养 · ${cost} 积分` : '免费领养'}</button>
      <div class="pet-entry-help" id="adoptHelp">${missing ? `<span>还差 ${missing} 积分</span><button type="button" class="btn btn-gho btn-sm" data-a="gotab" data-v="home">去做作业</button>` : '<span>领养后，轻点宠物蛋 3 次即可孵化。</span>'}</div>
    </section>
  </div>`;
}

export function pagePets(child, state, ui = {}){
  const p = child.pets[0];
  const hr = new Date().getHours();
  const isNightHour = hr >= 19 || hr < 6;
  const skyCls = isNightHour ? 'sky-night' : (hr >= 16 ? 'sky-dusk' : 'sky-day');
  const soundBtn = `<button class="pet-sound-btn" data-a="togglepetsound" title="音效开关">${state.settings.petSoundEnabled?'🔊':'🔇'}</button>`;
  const treats = child.petTreats || 0;

  if (!p) return renderPetAdoption(child, ui.adoptionDrafts?.get(child.id), soundBtn);

  ensurePetState(p);
  if (!p.hatched) {
    const taps = p.eggTaps || 0;
    return `<div class="pet-layout pet-entry-layout">
      ${renderPetEntryStage(PET_SPECIES[p.species] || PET_SPECIES.shiba,p.name,soundBtn,taps)}
      <section class="card pet-entry-card">
        <div class="card-h"><h2>孵化${esc(p.name)}</h2><span class="tag" role="status">${taps} / 3</span></div>
        <progress class="pet-entry-progress" max="3" value="${taps}" aria-label="孵化进度"></progress>
        <p class="pet-entry-label">再轻点宠物蛋 ${3-taps} 次。</p>
        <button type="button" class="btn btn-pri btn-block" data-a="tapegg">轻点宠物蛋</button>
      </section>
    </div>`;
  }
  syncPetUnlocks(child, p);
  const stage = petStage(p.level);
  const score = Math.round((p.hunger + p.mood + p.clean + p.energy + p.affinity) / 5);
  const mood = getPetMood(p, score);
  const prog = getPetLevelProgress(p.exp);
  const dailyExpState = getPetDailyExpState(p);
  const logs = child.petLogs.filter(l => l.petId === p.id);
  const spObj = PET_SPECIES[p.species] || PET_SPECIES.shiba;
  const favFoodObj = PET_FOODS[spObj.favFood];
  const scrubProgress = ui.bathScrubActive ? (ui.bathScrubCount || 0) : null;
  const isIllustShiba = p.hatched && p.species === 'shiba';
  const decor = p.shibaRoom ?? ['bed','lamp','basket','rug'];
  const hasBed = decor.some(key => key === 'bed' || key === 'bed-cream');
  const lampOn = decor.includes('lamp') && Boolean(ui.lampOn);
  const isSleeping = Boolean(ui.sleeping) && scrubProgress === null;

  const statStripHTML = `<div class="pet-stat-strip">
    <div class="pet-stat-head">
      <span>${prog.isMax ? `已满级 · ${prog.currentExp} EXP` : `经验 ${prog.currentExp} / ${prog.nextLevelExp} EXP (${prog.pct}%)`}</span>
      <span class="pet-daily-pill ${dailyExpState.isFull?'full':''}">${dailyExpState.isFull ? '今日成长已满 · 自由陪伴' : `今日成长 ${dailyExpState.earned}/${dailyExpState.cap}`}</span>
    </div>
    <div class="pet-stat-pills">
      ${[['🍖','饱食',p.hunger],['💗','心情',p.mood],['💧','清洁',p.clean],['⚡','活力',p.energy],['❤️','亲密',p.affinity]].map(m=>`<div class="pet-stat-pill"><span>${m[0]} ${m[1]}</span><b>${m[2]}%</b><div class="pet-stat-mini-bar"><i style="width:${m[2]}%"></i></div></div>`).join('')}
    </div>
  </div>`;

  let stageCard = '';
  if(isIllustShiba){
    const initScene = scrubProgress !== null ? 'bath' : (isSleeping ? 'sleep' : 'home');
    const initPose = isSleeping ? 'sleep' : 'idle';
    const initFacing = isSleeping ? -1 : 1;
    const initX = isSleeping ? (hasBed ? SHIBA_BED.x : 42) : SHIBA_RUG.x;
    const initY = isSleeping && hasBed ? SHIBA_BED.y : (scrubProgress !== null ? 71 : SHIBA_RUG.y);
    const sp = getShibaSpriteStyle(p.level, initPose, initFacing);
    const initSize = isSleeping && hasBed ? Math.min(sp.baseSize * .71, 20 + 3 * Math.min(1,(sp.growth.volume-1)/1.5)) : sp.baseSize;
    const initBubble = scrubProgress !== null
      ? `🫧 在小柴犬身上滑一滑搓泡泡 (${scrubProgress}/3)`
      : (isSleeping ? '蜷在窝里呼呼睡着啦… 点我可以叫醒哦 zZ' : (dailyExpState.isFull ? '今天营养吸收满啦，可以免费洗澡、玩球、陪学、摸头或休息哦～' : getPetBubbleText(child, p, score, state.date)));
    const lampBtn = `<button class="pet-sound-btn pet-lamp-btn ${lampOn?'on':''}" data-a="togglepetlamp" title="${lampOn?'切换白天自然光':'点亮暖光台灯'}">${lampOn?'🌙':'☀️'}</button>`;

    stageCard = `<div class="pet-stage-card pet-illust-card" id="petStageCard">
      <div class="pet-illust-stage" id="petIllustStage" data-scene="${initScene}" data-pose="${initPose}" data-wash="${scrubProgress ?? 0}" data-feed="0" data-lamp="${lampOn?'on':'off'}" data-ball="${_petBallLeft?'left':'right'}" ${isSleeping && hasBed?'data-in-bed':''} ${p.equippedBody==='vest'?'data-vest':''} ${p.equippedHat==='softcap'?'data-cap':''} style="--pet-x:${initX}%;--pet-y:${initY}%;--pet-size:${initSize.toFixed(2)}%">
        <div class="pet-stage-top pet-illust-top">
          <span class="pet-stage-pill">${esc(p.name)} · <span class="shiba-level-label">Lv.${p.level} ${shibaStageLabel(p.level)}</span></span>
          <div style="display:flex;align-items:center;gap:6px">
            <span class="pet-stage-pill" title="完成作业/习惯/专注可获免费口粮">🍪 ${treats}</span>
            <span class="pet-stage-pill">◈ ${child.points.balance}</span>
            ${decor.includes('lamp') ? lampBtn : ''}
            ${soundBtn}
          </div>
        </div>
        ${shibaFurnitureHTML(p)}
        <button class="pet-illust-prop pet-illust-ball" data-a="petact" data-v="play" aria-label="滚球">${PET_ILLUST_PROPS_SVG.ball}</button>
        <i class="pet-illust-prop pet-illust-book" aria-hidden="true">${PET_ILLUST_PROPS_SVG.book}</i>
        <button class="pet-illust-prop pet-illust-bowl" data-a="petact" data-v="feed" aria-label="喂食">${PET_ILLUST_PROPS_SVG.bowl}</button>
        <i class="pet-illust-prop pet-illust-tub-front" aria-hidden="true"></i>
        <button class="pet-illust-pet" id="petActor" data-a="${scrubProgress!==null?'petscrubstep':(isSleeping?'petwake':'petpoke')}" aria-label="${isSleeping?'叫醒小柴犬':'摸摸小柴犬'}">
          <span class="pet-illust-sprite" style="${sp.style}" aria-hidden="true">${sp.outfit}</span>
          <span class="pet-illust-zzz" aria-hidden="true"><i>z</i><i>Z</i></span>
          <div class="pet-illust-foam" aria-hidden="true">
            <i style="--x:34%;--y:56%;--w:26%"></i><i style="--x:64%;--y:58%;--w:24%"></i><i style="--x:50%;--y:62%;--w:25%"></i>
            <i style="--x:24%;--y:64%;--w:22%"></i><i style="--x:45%;--y:48%;--w:24%"></i><i style="--x:74%;--y:54%;--w:23%"></i>
            <i style="--x:34%;--y:42%;--w:22%"></i><i style="--x:62%;--y:42%;--w:21%"></i><i style="--x:49%;--y:36%;--w:23%"></i>
          </div>
        </button>
        ${shibaBedRimHTML(p)}
        <div class="pet-fx-layer" id="petFxLayer"></div>
        <div class="pet-illust-toast" id="petBubble">${esc(initBubble)}</div>
      </div>
      ${statStripHTML}
    </div>`;
  } else {
    stageCard = `<div class="pet-stage-card ${skyCls}" id="petStageCard">
      <div class="pet-sky-deco">${skyCls==='sky-night'?'<span style="position:absolute;left:14%;top:18%;font-size:18px;opacity:.75">🌙</span><span style="position:absolute;right:20%;top:24%;font-size:14px;opacity:.7">✨</span>':'<span style="position:absolute;left:12%;top:18%;font-size:24px;opacity:.55">☁️</span><span style="position:absolute;right:16%;top:22%;font-size:20px;opacity:.45">☁️</span>'}</div>
      <div class="pet-ground"></div>
      ${p.hatched ? renderRoomDecorHTML(p) : ''}
      <div class="pet-fx-layer" id="petFxLayer"></div>
      <div class="pet-stage-top">
        <span class="pet-stage-pill">${p.hatched?`${esc(p.name)} · Lv.${p.level} ${stage.name}`:`🥚 ${esc(p.name)}（待破壳 ${p.eggTaps||0}/3）`}</span>
        <div style="display:flex;align-items:center;gap:6px">
          <span class="pet-stage-pill" title="完成作业/习惯/专注可获免费口粮">🍪 ${treats}</span>
          <span class="pet-stage-pill">◈ ${child.points.balance}</span>
          ${soundBtn}
        </div>
      </div>
      <div class="pet-arena">
        <div class="pet-bubble" id="petBubble">${scrubProgress !== null ? `🫧 用手指在宠物身上滑一滑搓泡泡 (${scrubProgress}/3)` : esc(getPetBubbleText(child, p, score, state.date))}</div>
        <div class="pet-actor ${p.hatched?'pet-breathe':''}" id="petActor" data-a="${p.hatched?(scrubProgress!==null?'petscrubstep':'petpoke'):'tapegg'}">
          ${p.hatched ? renderPetSVG(p, mood, '') : renderEggSVG(p.eggTaps||0)}
        </div>
      </div>
      ${statStripHTML}
    </div>`;
  }

  const wish = getDailyWishStatus(child, p, todayStr());
  const wishCard = `<div class="card pet-wish-card">
    <div class="card-h" style="margin-bottom:6px">
      <h2>🌟 今日心愿</h2>
      <span class="tag ${wish.claimed?'g':(wish.ready?'':'gray')}">${wish.claimed?'今日已达成':(wish.ready?'可领取奖励':'进行中')}</span>
    </div>
    <div style="font-size:14px;font-weight:700;color:#4E3415">${esc(wish.title)}</div>
    <div style="font-size:12px;color:#8D6E63;margin-top:4px">${wish.studyDone?'✅ 学习完成':'⏳ 待学习'} · ${wish.careDone?'✅ 照料完成':'⏳ 待照料'}</div>
    ${wish.ready ? `<button class="btn btn-pri btn-sm btn-block" style="margin-top:10px" data-a="claimpetwish">🎁 领取${dailyExpState.isFull ? '免费口粮与寻宝贴纸' : ' +25 EXP 与寻宝贴纸'}</button>` : ''}
  </div>`;

  const foodTray = ui.foodTrayOpen ? `<div class="pet-food-tray">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:12px;font-weight:700;color:#7A5A28">
      <span>选择喂食美味（${p.favFoodDiscovered ? `已知最爱：${favFoodObj.icon} ${favFoodObj.name}` : '猜猜它最爱吃什么？'}）</span>
      <button class="link-btn" data-a="closefoodtray">收起</button>
    </div>
    <div class="chips" style="margin:0">${Object.values(PET_FOODS).map(f =>
      `<button class="chip" data-a="petfeedfood" data-v="${f.key}">${f.icon} ${f.name}</button>`
    ).join('')}</div>
  </div>` : '';

  const scrubBar = ui.bathScrubActive ? `<div class="pet-scrub-bar">
    <span>🫧 滑动宠物身体或点击搓泡泡 (${scrubProgress}/3)</span>
    <div style="display:flex;gap:6px">
      <button class="btn btn-pri btn-sm" data-a="petscrubstep">搓一下</button>
      <button class="btn btn-gray btn-sm" data-a="petscrubcancel">取消</button>
    </div>
  </div>` : '';

  const carePanel = `${wishCard}
  <div class="card">
    <div class="card-h"><h2>互动照顾</h2><span style="font-size:12px;color:var(--sub)">${dailyExpState.isFull ? '今日成长已满 · 免费陪伴畅玩' : `优先使用免费口粮 🍪 ${treats}`}</span></div>
    ${scrubBar}
    <div class="pet-actions">
      ${PET_ACTIONS.map(a => {
        const isFreeComp = dailyExpState.isFull && PET_FREE_WHEN_CAPPED.has(a.key);
        const useTreat = treats >= a.treatCost;
        const costLabel = isFreeComp ? '免费陪伴' : (useTreat ? `🍪 ${a.treatCost}口粮` : `◈ ${a.cost}积分`);
        const expLabel = dailyExpState.isFull ? '陪伴互动' : `+${a.exp} EXP`;
        return `<button class="pet-action" data-a="petact" data-v="${a.key}">
          <div style="font-size:26px">${a.icon}</div>
          <div style="font-size:13px;font-weight:700;margin-top:4px">${a.name}</div>
          <div style="font-size:11px;color:${(isFreeComp||useTreat)?'var(--green)':'var(--ora-3)'};font-weight:700">${costLabel}</div>
          <div style="font-size:10px;color:${dailyExpState.isFull?'var(--sub)':'var(--green)'}">${expLabel}</div>
        </button>`;
      }).join('')}
    </div>
    ${foodTray}
  </div>`;

  const wardrobePanel = isIllustShiba ? shibaWardrobePanel(p) : `<div class="card">
    <div class="card-h"><h2>👕 宠物小衣柜</h2><span style="font-size:12px;color:var(--sub)">${p.wardrobeUnlocked.length}/${Object.keys(PET_WARDROBE).length}</span></div>
    <div class="pet-wardrobe-grid">
      ${Object.values(PET_WARDROBE).map(item => {
        const unlocked = p.wardrobeUnlocked.includes(item.key);
        const equipped = (item.slot === 'hat' && p.equippedHat === item.key) ||
                         (item.slot === 'neck' && p.equippedNeck === item.key) ||
                         (item.slot === 'eyes' && p.equippedEyes === item.key);
        return `<button class="pet-item-btn ${unlocked?'':'locked'} ${equipped?'equipped':''}" data-a="equipwardrobe" data-v="${item.key}" ${unlocked?'':'disabled'}>
          <span class="pi-ic">${item.icon}</span>
          <span class="pi-name">${item.name}</span>
          <span class="pi-sub">${unlocked ? (equipped ? '✓ 已穿戴' : '点击穿戴') : '🔒 ' + item.desc}</span>
        </button>`;
      }).join('')}
    </div>
  </div>
  <div class="card">
    <div class="card-h"><h2>🏡 小屋摆件</h2><span style="font-size:12px;color:var(--sub)">${p.decorUnlocked.length}/${Object.keys(PET_DECOR).length}</span></div>
    <div class="pet-wardrobe-grid">
      ${Object.values(PET_DECOR).map(item => {
        const unlocked = p.decorUnlocked.includes(item.key);
        const equipped = p.equippedDecor.includes(item.key);
        return `<button class="pet-item-btn ${unlocked?'':'locked'} ${equipped?'equipped':''}" data-a="toggledecor" data-v="${item.key}" ${unlocked?'':'disabled'}>
          <span class="pi-ic">${item.icon}</span>
          <span class="pi-name">${item.name}</span>
          <span class="pi-sub">${unlocked ? (equipped ? '✓ 已摆放' : '点击摆放') : '🔒 ' + item.desc}</span>
        </button>`;
      }).join('')}
    </div>
  </div>`;

  const archivePanel = (isIllustShiba ? `<div class="card">
    <div class="card-h"><h2>宠物昵称</h2></div>
    <div class="btn-row"><input id="shibaName" aria-label="宠物昵称" maxlength="20" value="${esc(p.name)}"><button class="btn btn-gho" data-a="renameshiba">保存昵称</button></div>
  </div>` : `<div class="card">
    <div class="card-h"><h2>✨ 寻宝贴纸册</h2><span class="tag">${p.stickers.length}/${PET_STICKERS.length}</span></div>
    <div class="pet-sticker-grid">
      ${PET_STICKERS.map(st => {
        const got = p.stickers.includes(st.key);
        return `<div class="pet-sticker-cell ${got?'got':''}">
          <div class="ps-ic">${got ? st.icon : '❓'}</div>
          <div class="ps-name">${got ? st.name : '未发现'}</div>
        </div>`;
      }).join('')}
    </div>
  </div>`) + `<div class="card">
    <div class="card-h"><h2>成长路线</h2><span class="tag">${isIllustShiba ? shibaStageLabel(p.level) : stage.name + ' · ' + stage.acc}</span></div>
    <div class="pet-growth">${(isIllustShiba
      ? [[1,'幼崽','🐶'],[6,'开始长个','🐕'],[12,'成长期','🐕'],[16,'成年期','🐾'],[30,'大师期','✨']]
      : [[1,'新生儿','🥚'],[2,'幼崽期','🎀'],[8,'成长期','🐕'],[16,'成年期','👑'],[30,'大师期','✨']]
    ).map(([level,name,icon])=>`<div class="pet-stage ${level<=p.level?'on':''}"><i></i>${icon} ${name}<br>Lv.${level}</div>`).join('')}</div>
  </div>
  <div class="card">
    <div class="card-h"><h2>宠物档案</h2></div>
    <div class="pet-archive-row"><span style="color:var(--sub)">昵称与物种</span><b>${esc(p.name)} · ${spObj.name}</b></div>
    <div class="pet-archive-row"><span style="color:var(--sub)">领养日期</span><b>${p.adoptedAt}</b></div>
    <div class="pet-archive-row"><span style="color:var(--sub)">总照料次数</span><b>${p.totalFeed||0} 次（陪学 ${p.studyCount||0} 次）</b></div>
  </div>
  <div class="card">
    <div class="card-h"><h2>互动日志</h2><span style="font-size:12px;color:var(--sub)">${logs.length} 条</span></div>
    ${logs.length ? logs.slice(0,15).map(l=>`<div class="grp-item" style="cursor:default"><span class="gi">${l.icon}</span><div class="gt">${esc(l.title)}<div style="font-size:11px;color:var(--sub);font-weight:400">${l.ts}</div></div><b style="color:var(--green)">${l.exp?`+${l.exp} EXP`:'收获'}</b></div>`).join('') : '<div class="empty"><p>暂无互动日志</p></div>'}
  </div>`;

  return `<div class="pet-layout">
    ${stageCard}
    <div>
      <div class="seg2" style="margin-bottom:14px">
        <button class="${state.petSub==='care'?'on':''}" data-a="petsub" data-v="care">🐾 互动照顾</button>
        <button class="${state.petSub==='wardrobe'?'on':''}" data-a="petsub" data-v="wardrobe">👕 装扮小屋</button>
        <button class="${state.petSub==='archive'?'on':''}" data-a="petsub" data-v="archive">📖 成长档案</button>
      </div>
      ${state.petSub==='care'?carePanel:(state.petSub==='wardrobe'?wardrobePanel:archivePanel)}
    </div>
  </div>`;
}
