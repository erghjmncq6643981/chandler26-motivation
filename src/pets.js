import { $, esc, nowStamp, todayStr, uid } from "./shared.js";
import { getTaskStatus, recordPointMutation, tasksForDate } from "./ledger.js";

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

function petLevel(exp){ return Math.min(30, 1 + Math.floor((exp||0)/100)); }
function petStage(lv){
  if(lv>=30) return {name:'大师期',acc:'金色星环',idx:4};
  if(lv>=16) return {name:'成年期',acc:'小皇冠',idx:3};
  if(lv>=6) return {name:'少年期',acc:'陪学眼镜',idx:2};
  if(lv>=2) return {name:'幼崽期',acc:'红领结',idx:1};
  return {name:'新生儿',acc:'小蛋壳',idx:0};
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

export function syncPetUnlocks(child, pet) {
  if (!child || !pet) return [];
  ensurePetState(pet);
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
    exp: 0, level: 1, adoptedAt: todayStr(0), totalFeed: 0, streak: 1, studyCount: 0,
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

export function canAffordPetAction(child, actionKey) {
  const act = PET_ACTIONS.find(x => x.key === actionKey);
  if (!act) return { ok: false, useTreats: false, costText: '' };
  const treats = child.petTreats || 0;
  if (treats >= act.treatCost) return { ok: true, useTreats: true, costText: `🍪 ${act.treatCost}口粮` };
  if (child.points.balance >= act.cost) return { ok: true, useTreats: false, costText: `◈ ${act.cost}积分` };
  return { ok: false, useTreats: false, costText: `🍪 ${act.treatCost}口粮 / ◈ ${act.cost}积分` };
}

export function performPetAction(child, actionKey, options = {}){
  const pet = child.pets[0], act = PET_ACTIONS.find(x=>x.key===actionKey);
  if(!pet || pet.hatched === false || !act) return { ok:false, msg:'暂无可互动宠物' };
  const today = todayStr(0);
  ensurePetState(pet, today);

  let usedTreats = false;
  if((child.petTreats || 0) >= act.treatCost){
    child.petTreats -= act.treatCost;
    usedTreats = true;
  } else if(child.points.balance >= act.cost){
    recordPointMutation(child, 'spend', act.cost, '宠物照顾：'+act.name, act.icon);
  } else {
    return { ok:false, msg:`口粮与积分都不足（需 ${act.treatCost} 口粮或 ${act.cost} 积分）` };
  }

  let expGain = act.exp;
  let isFavoriteFood = false;
  let food = null;
  if(actionKey === 'feed' && options.foodKey && PET_FOODS[options.foodKey]){
    food = PET_FOODS[options.foodKey];
    if(food.favOf === pet.species){
      isFavoriteFood = true;
      expGain += 5;
      pet.mood = Math.min(100, (pet.mood ?? 80) + 10);
      pet.favFoodDiscovered = true;
    }
  }

  pet[act.stat] = Math.min(100, (pet[act.stat] ?? 60) + act.val);
  if(act.key === 'play') pet.energy = Math.max(20, (pet.energy ?? 80) - 5);
  const oldLevel = pet.level || 1;
  const oldStage = petStage(oldLevel).idx;
  pet.exp = (pet.exp || 0) + expGain;
  pet.level = petLevel(pet.exp);
  const newStage = petStage(pet.level).idx;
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

  const newlyUnlocked = syncPetUnlocks(child, pet);
  const titleSuffix = food ? `（${food.name}${isFavoriteFood ? '·最爱!' : ''}）` : '';
  child.petLogs.unshift({ id:uid(), petId:pet.id, icon:food?food.icon:act.icon, title:act.name + titleSuffix + ' · 状态提升', exp:expGain, ts:nowStamp() });
  const nowTs = Date.now();
  pet.updatedAt = nowTs;
  child.updatedAt = nowTs;
  return {
    ok:true, action:act, usedTreats, expGain, isFavoriteFood, food, newSticker, newlyUnlocked,
    oldLevel, newLevel:pet.level, leveledUp:pet.level > oldLevel, stageChanged:newStage > oldStage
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
  const oldLevel = pet.level || 1;
  pet.exp = (pet.exp || 0) + 25;
  pet.level = petLevel(pet.exp);
  child.petTreats = (child.petTreats || 0) + 1;

  let newSticker = null;
  const nextSticker = PET_STICKERS.find(s => !pet.stickers.includes(s.key));
  if(nextSticker){
    pet.stickers.push(nextSticker.key);
    newSticker = nextSticker;
  }
  const newlyUnlocked = syncPetUnlocks(child, pet);
  child.petLogs.unshift({ id:uid(), petId:pet.id, icon:'🎁', title:'达成今日心愿：'+status.title, exp:25, ts:nowStamp() });
  return { ok:true, exp:25, newSticker, newlyUnlocked, leveledUp: pet.level > oldLevel, newLevel: pet.level };
}

export function awardPetFocusBonus(child){
  child.petTreats = (child.petTreats || 0) + 1;
  const pet = child.pets?.[0];
  if(!pet || pet.hatched === false) return { hasPet:false, leveledUp:false, newlyUnlocked:[] };
  ensurePetState(pet);
  const oldLevel = pet.level || 1;
  pet.exp = (pet.exp || 0) + 10;
  pet.level = petLevel(pet.exp);
  pet.affinity = Math.min(100, (pet.affinity ?? 70) + 8);
  pet.studyCount = (pet.studyCount || 0) + 1;
  const newlyUnlocked = syncPetUnlocks(child, pet);
  child.petLogs.unshift({ id:uid(), petId:pet.id, icon:'🍅', title:'番茄专注陪学联动', exp:10, ts:nowStamp() });
  return { hasPet:true, leveledUp: pet.level > oldLevel, newLevel: pet.level, newlyUnlocked };
}

export function renderFocusPetCompanion(child, running){
  const pet = child?.pets?.[0];
  if(!pet || pet.hatched === false) return '';
  ensurePetState(pet);
  const bubble = running ? '我在戴眼镜陪你专注，加油！' : '完成一轮专注送 1 份免费口粮和 +10 EXP 哦';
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
export function triggerPetAnimation(child, kind, expGain=0, leveledUp=false, extra={}){
  const actor = $('#petActor'), layer = $('#petFxLayer'), card = $('#petStageCard'), bubble = $('#petBubble');
  if(!actor || !layer) return;
  const pet = child.pets[0]; if(!pet) return;
  const score = Math.round((pet.hunger + pet.mood + pet.clean + pet.energy + pet.affinity) / 5);
  const mood = getPetMood(pet, score);

  clearTimeout(_petResetTimer);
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

  const particles = [];
  if(kind === 'poke') particles.push({cls:'fx-heart',text:'💗',style:{left:'42%',top:'36%'}},{cls:'fx-heart',text:'💖',style:{left:'58%',top:'32%'}},{cls:'fx-heart',text:'💕',style:{left:'50%',top:'26%'}});
  if(kind === 'feed') particles.push({cls:'fx-food',text:extra.food?.icon||'🍖',style:{left:'54%',top:'45%'}},{cls:'fx-exp',text:`+${expGain} EXP`,style:{left:'50%',top:'30%'}});
  if(kind === 'feed_fav') particles.push({cls:'fx-food',text:extra.food?.icon||'🍖',style:{left:'54%',top:'45%'}},{cls:'fx-star',text:'★',style:{left:'36%',top:'34%'}},{cls:'fx-star',text:'★',style:{left:'64%',top:'34%'}},{cls:'fx-exp',text:`最爱 +${expGain} EXP`,style:{left:'50%',top:'24%'}});
  if(kind === 'bath') particles.push({cls:'fx-bubble',style:{left:'36%',top:'48%'}},{cls:'fx-bubble',style:{left:'62%',top:'44%'}},{cls:'fx-star',text:'✨',style:{left:'50%',top:'32%'}},{cls:'fx-exp',text:`+${expGain} EXP`,style:{left:'50%',top:'26%'}});
  if(kind === 'rest') particles.push({cls:'fx-zzz',text:'Z',style:{left:'60%',top:'36%'}},{cls:'fx-zzz',text:'z',style:{left:'66%',top:'42%'}},{cls:'fx-exp',text:`+${expGain} EXP`,style:{left:'45%',top:'28%'}});
  if(kind === 'play') particles.push({cls:'fx-ball',text:'🎾',style:{left:'48%',top:'46%'}},{cls:'fx-exp',text:`+${expGain} EXP`,style:{left:'50%',top:'26%'}});
  if(kind === 'study') particles.push({cls:'fx-star',text:'📖',style:{left:'40%',top:'36%'}},{cls:'fx-star',text:'⭐',style:{left:'60%',top:'34%'}},{cls:'fx-exp',text:`+${expGain} EXP`,style:{left:'50%',top:'25%'}});
  if(kind === 'hug') particles.push({cls:'fx-heart',text:'❤️',style:{left:'44%',top:'36%'}},{cls:'fx-heart',text:'🤗',style:{left:'58%',top:'34%'}},{cls:'fx-exp',text:`+${expGain} EXP`,style:{left:'50%',top:'25%'}});
  if(kind === 'wish') particles.push({cls:'fx-star',text:'🎁',style:{left:'44%',top:'32%'}},{cls:'fx-star',text:'✨',style:{left:'58%',top:'30%'}},{cls:'fx-exp',text:`+${expGain} EXP`,style:{left:'50%',top:'22%'}});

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

export function pagePets(child, state, ui = {}){
  const p = child.pets[0];
  const hr = new Date().getHours();
  const skyCls = hr >= 19 || hr < 6 ? 'sky-night' : (hr >= 16 ? 'sky-dusk' : 'sky-day');
  const soundBtn = `<button class="pet-sound-btn" data-a="togglepetsound" title="音效开关">${state.settings.petSoundEnabled?'🔊':'🔇'}</button>`;
  const treats = child.petTreats || 0;

  if(!p){
    window._adoptSpecies = window._adoptSpecies || 'shiba';
    const previewPet = { species: window._adoptSpecies, level: 1 };
    return `<div class="pet-layout">
      <div class="pet-stage-card ${skyCls}">
        <div class="pet-ground"></div>
        <div class="pet-stage-top">
          <span class="pet-stage-pill">🥚 待领养宠物</span>
          <div style="display:flex;align-items:center;gap:6px"><span class="pet-stage-pill">🍪 ${treats}口粮</span>${soundBtn}</div>
        </div>
        <div class="pet-arena">
          <div class="pet-bubble">选一只喜欢的伙伴带回家吧！</div>
          <div class="pet-actor pet-breathe">${renderPetSVG(previewPet, 'happy', '')}</div>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><h2>领养专属陪学伙伴</h2><span class="tag">可用 ${child.points.balance} 积分</span></div>
        <label style="display:block;font-size:12px;font-weight:600;color:var(--sub);margin-bottom:8px">选择小伙伴</label>
        <div class="chips" id="adoptSpeciesChips">
          ${Object.values(PET_SPECIES).map(sp=>`<button class="chip ${window._adoptSpecies===sp.key?'on':''}" data-a="pickspecies" data-v="${sp.key}">${sp.icon} ${sp.name}</button>`).join('')}
        </div>
        <label style="display:block;font-size:12px;font-weight:600;color:var(--sub);margin:10px 0 6px">起个昵称</label>
        <input type="text" id="adoptInlineName" value="小达" style="width:100%;border:1px solid #E2E3E8;border-radius:12px;padding:10px 12px;font-size:14px;background:#FAFAFC;margin-bottom:14px">
        <button class="btn btn-pri btn-block" data-a="saveadopt">🥚 ${child.preferences.petAdoptionPoints ? `花费 ${child.preferences.petAdoptionPoints} 积分领养` : '免费领养'}</button>
      </div>
    </div>`;
  }

  ensurePetState(p);
  syncPetUnlocks(child, p);
  const stage = petStage(p.level);
  const score = Math.round((p.hunger + p.mood + p.clean + p.energy + p.affinity) / 5);
  const mood = getPetMood(p, score);
  const next = p.level*100, prev = (p.level-1)*100;
  const pct = Math.max(0, Math.min(100, Math.round((p.exp - prev)/(next - prev)*100)));
  const logs = child.petLogs.filter(l => l.petId === p.id);
  const spObj = PET_SPECIES[p.species] || PET_SPECIES.shiba;
  const favFoodObj = PET_FOODS[spObj.favFood];
  const scrubProgress = ui.bathScrubActive ? (ui.bathScrubCount || 0) : null;

  const stageCard = `<div class="pet-stage-card ${skyCls}" id="petStageCard">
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
    <div class="pet-stat-strip">
      <div class="pet-stat-head">
        <span>经验 ${p.exp} / ${next} EXP (${pct}%)</span>
        <b style="color:var(--ora-3)">综合 ${score}/100</b>
      </div>
      <div class="pet-stat-pills">
        ${[['🍖','饱食',p.hunger],['💗','心情',p.mood],['💧','清洁',p.clean],['⚡','活力',p.energy],['❤️','亲密',p.affinity]].map(m=>`<div class="pet-stat-pill"><span>${m[0]} ${m[1]}</span><b>${m[2]}%</b><div class="pet-stat-mini-bar"><i style="width:${m[2]}%"></i></div></div>`).join('')}
      </div>
    </div>
  </div>`;

  if(!p.hatched){
    return `<div class="pet-layout">${stageCard}<div class="card" style="text-align:center;padding:34px 20px">
      <div style="font-size:44px;margin-bottom:10px">🥚</div>
      <h2>宠物蛋正在孵化中</h2>
      <p style="font-size:13px;color:var(--sub);margin:8px 0 18px">轻轻点击左侧的宠物蛋 3 下，迎接你的小伙伴破壳！</p>
      <button class="btn btn-pri" data-a="tapegg">👆 点一下宠物蛋 (${p.eggTaps||0}/3)</button>
    </div></div>`;
  }

  const wish = getDailyWishStatus(child, p, todayStr());
  const wishCard = `<div class="card pet-wish-card">
    <div class="card-h" style="margin-bottom:6px">
      <h2>🌟 今日心愿</h2>
      <span class="tag ${wish.claimed?'g':(wish.ready?'':'gray')}">${wish.claimed?'今日已达成':(wish.ready?'可领取奖励':'进行中')}</span>
    </div>
    <div style="font-size:14px;font-weight:700;color:#4E3415">${esc(wish.title)}</div>
    <div style="font-size:12px;color:#8D6E63;margin-top:4px">${wish.studyDone?'✅ 学习完成':'⏳ 待学习'} · ${wish.careDone?'✅ 照料完成':'⏳ 待照料'}</div>
    ${wish.ready ? `<button class="btn btn-pri btn-sm btn-block" style="margin-top:10px" data-a="claimpetwish">🎁 领取 +25 EXP 与寻宝贴纸</button>` : ''}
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
    <div class="card-h"><h2>互动照顾</h2><span style="font-size:12px;color:var(--sub)">优先使用免费口粮 🍪 ${treats}</span></div>
    ${scrubBar}
    <div class="pet-actions">
      ${PET_ACTIONS.map(a => {
        const useTreat = treats >= a.treatCost;
        return `<button class="pet-action" data-a="petact" data-v="${a.key}">
          <div style="font-size:26px">${a.icon}</div>
          <div style="font-size:13px;font-weight:700;margin-top:4px">${a.name}</div>
          <div style="font-size:11px;color:${useTreat?'var(--green)':'var(--ora-3)'};font-weight:700">${useTreat?`🍪 ${a.treatCost}口粮`:`◈ ${a.cost}积分`}</div>
          <div style="font-size:10px;color:var(--green)">+${a.exp} EXP</div>
        </button>`;
      }).join('')}
    </div>
    ${foodTray}
  </div>`;

  const wardrobePanel = `<div class="card">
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

  const archivePanel = `<div class="card">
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
  </div>
  <div class="card">
    <div class="card-h"><h2>成长路线</h2><span class="tag">${stage.name} · ${stage.acc}</span></div>
    <div class="pet-growth">${[['新生儿','Lv.1','🥚'],['幼崽期','Lv.2','🎀'],['少年期','Lv.6','👓'],['成年期','Lv.16','👑'],['大师期','Lv.30','✨']].map((s,i)=>`<div class="pet-stage ${i<=stage.idx?'on':''}"><i></i>${s[2]} ${s[0]}<br>${s[1]}</div>`).join('')}</div>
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
