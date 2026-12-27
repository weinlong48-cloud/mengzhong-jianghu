'use strict';
/* 《梦中江湖》末日生存 · 搜打撤 · 老江湖聊天室外壳
   零依赖单文件，Node >= 18。npm start 启动，监听 PORT || 30815 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 30815;
const DATA_FILE = path.join(__dirname, 'data.json');

/* ---------------- 基础工具 ---------------- */
const rnd = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const chance = p => Math.random() < p;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------------- 游戏配置 ---------------- */
const MAPS = {
  hospital: { id:'hospital', name:'废弃医院', diff:1, desc:'游荡的病患僵尸，药品多，危险低', zombieHp:[30,60], zombieAtk:[4,9], lootBoost:0, expMul:1 },
  subway:   { id:'subway',   name:'地铁站',   diff:2, desc:'黑暗隧道，变异僵尸成群，装备不错', zombieHp:[70,130], zombieAtk:[9,17], lootBoost:8, expMul:1.6 },
  base:     { id:'base',     name:'军事基地', diff:3, desc:'重装僵尸与尸王，传说装备的埋骨地', zombieHp:[150,280], zombieAtk:[17,30], lootBoost:18, expMul:2.6 }
};
const ZOMBIES = {
  1:['游荡僵尸','病患僵尸','护士僵尸','爬行者'],
  2:['变异僵尸','疾跑僵尸','吐酸僵尸','地铁拾荒尸'],
  3:['重装僵尸','特种兵僵尸','尸王·屠夫','装甲变异体']
};
const QUALITIES = [
  { name:'普通', color:'#9aa0a6', mul:1,   weight:52 },
  { name:'优秀', color:'#4caf7d', mul:1.5, weight:27 },
  { name:'稀有', color:'#4a90d9', mul:2.2, weight:13 },
  { name:'史诗', color:'#a05fd6', mul:3.4, weight:6 },
  { name:'传说', color:'#f0a832', mul:5.2, weight:2 }
];
const WEAPONS = ['消防斧','砍刀','棒球棍','撬棍','猎枪','冲锋枪','狙击步枪','电锯','武士刀','火焰喷射器'];
const ARMORS  = ['破旧夹克','防刺背心','防暴盾牌','军用防弹衣','重型护甲','生化防护服'];
const MEDS    = ['绷带','止痛药','急救包','肾上腺素','抗生素'];
const AFFIXES = [
  { key:'crit',  name:'暴击',   unit:'%', range:[3,18] },
  { key:'leech', name:'吸血',   unit:'%', range:[2,12] },
  { key:'speed', name:'攻速',   unit:'%', range:[5,25] },
  { key:'pierce',name:'破甲',   unit:'%', range:[5,30] },
  { key:'hp',    name:'生命',   unit:'',  range:[10,80] },
  { key:'luck',  name:'幸运',   unit:'',  range:[1,10] }
];
const SKILLS = [
  { id:'dual',    name:'双持精通', desc:'攻击 +20%' },
  { id:'headshot',name:'爆头',     desc:'暴击率 +15%，暴击伤害 x2.2' },
  { id:'gale',    name:'疾风连斩', desc:'30% 概率追加一次攻击' },
  { id:'blood',   name:'嗜血本能', desc:'吸血 +8%' },
  { id:'iron',    name:'铁壁',     desc:'防御 +30%' },
  { id:'scav',    name:'拾荒者',   desc:'宝箱品质大幅提升' },
  { id:'medic',   name:'急救专家', desc:'药品治疗效果 +80%，撤离回满血' },
  { id:'berserk', name:'狂暴',     desc:'生命低于 35% 时攻击 +50%' },
  { id:'shadow',  name:'影步',     desc:'25% 概率闪避僵尸攻击' },
  { id:'exec',    name:'处决',     desc:'对生命低于 25% 的僵尸伤害 +60%' }
];

/* ---------------- 数据 ---------------- */
let db = { players: {} }; // name -> player
try {
  if (fs.existsSync(DATA_FILE)) db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  if (!db.players) db = { players: {} };
} catch (e) { console.error('data.json 读取失败，使用空数据', e.message); db = { players: {} }; }

let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    fs.writeFile(DATA_FILE, JSON.stringify(db), err => { if (err) console.error('保存失败', err.message); });
  }, 800);
}

function newPlayer(name) {
  return {
    id: crypto.randomBytes(12).toString('hex'),
    name, level: 1, exp: 0,
    hp: 100, maxHp: 100, baseAtk: 12, baseDef: 3,
    kills: 0, evacuations: 0, deaths: 0, raids: 0,
    onlineSeconds: 0, insight: 0, insightEarned: 0,
    skills: [], inventory: [],
    weapon: null, armor: null,
    createdAt: Date.now(), lastSeen: Date.now()
  };
}
const byId = {};
for (const p of Object.values(db.players)) byId[p.id] = p;
const raids = {};   // playerId -> raid state (内存)
const clients = new Set(); // SSE {res, playerId}

function derived(p) {
  let atk = p.baseAtk + (p.level - 1) * 2;
  let def = p.baseDef + (p.level - 1);
  let maxHp = p.maxHp + (p.level - 1) * 12;
  let crit = 5, leech = 0, speed = 0, pierce = 0, luck = 0;
  for (const item of [p.weapon, p.armor]) {
    if (!item) continue;
    atk += item.atk || 0; def += item.def || 0;
    for (const a of (item.affixes || [])) {
      if (a.key === 'crit') crit += a.value;
      else if (a.key === 'leech') leech += a.value;
      else if (a.key === 'speed') speed += a.value;
      else if (a.key === 'pierce') pierce += a.value;
      else if (a.key === 'hp') maxHp += a.value;
      else if (a.key === 'luck') luck += a.value;
    }
  }
  if (p.skills.includes('dual')) atk = Math.round(atk * 1.2);
  if (p.skills.includes('iron')) def = Math.round(def * 1.3);
  if (p.skills.includes('headshot')) crit += 15;
  if (p.skills.includes('blood')) leech += 8;
  return { atk, def, maxHp, crit, leech, speed, pierce, luck };
}
function publicPlayer(p) {
  const d = derived(p);
  return {
    id: p.id, name: p.name, level: p.level, exp: p.exp, expNeed: p.level * 100,
    hp: Math.min(p.hp, d.maxHp), maxHp: d.maxHp, atk: d.atk, def: d.def,
    crit: d.crit, leech: d.leech, speed: d.speed,
    kills: p.kills, evacuations: p.evacuations, deaths: p.deaths, raids: p.raids,
    onlineSeconds: p.onlineSeconds, insight: p.insight,
    skills: p.skills.map(id => SKILLS.find(s => s.id === id)).filter(Boolean),
    weapon: p.weapon, armor: p.armor,
    inventory: p.inventory.slice(-40),
    inRaid: !!raids[p.id]
  };
}
function leaderboard() {
  const all = Object.values(db.players);
  const fmt = p => ({ name: p.name, level: p.level, kills: p.kills, evacuations: p.evacuations });
  return {
    byKills: all.slice().sort((a, b) => b.kills - a.kills).slice(0, 10).map(fmt),
    byLevel: all.slice().sort((a, b) => b.level - a.level || b.exp - a.exp).slice(0, 10).map(fmt)
  };
}
function onlineCount() {
  const ids = new Set();
  for (const c of clients) if (c.playerId) ids.add(c.playerId);
  return ids.size;
}
function onlineNames() {
  const names = new Set();
  for (const c of clients) if (c.playerId && byId[c.playerId]) names.add(byId[c.playerId].name);
  return [...names];
}

/* ---------------- 广播 ---------------- */
function broadcast(type, data) {
  const msg = 'event: ' + type + '\ndata: ' + JSON.stringify(data) + '\n\n';
  for (const c of clients) { try { c.res.write(msg); } catch (e) {} }
}
function systemSay(text) { broadcast('chat', { system: true, text, time: Date.now() }); }
function presence() { broadcast('presence', { count: onlineCount(), names: onlineNames() }); }

/* 在线时长 -> 领悟点：每在线 60 秒 +1 */
setInterval(() => {
  const ids = new Set();
  for (const c of clients) if (c.playerId) ids.add(c.playerId);
  let changed = false;
  for (const id of ids) {
    const p = byId[id]; if (!p) continue;
    p.onlineSeconds += 10; p.lastSeen = Date.now(); changed = true;
    const earned = Math.floor(p.onlineSeconds / 60);
    if (earned > (p._onlineInsight || 0)) {
      const gain = earned - (p._onlineInsight || 0);
      p._onlineInsight = earned; p.insight += gain; p.insightEarned += gain;
      broadcast('notice', { playerId: id, text: '挂机领悟 + ' + gain + ' 领悟点（当前 ' + p.insight + '）' });
    }
  }
  if (changed) save();
}, 10000);

/* ---------------- 装备生成 ---------------- */
function rollQuality(boost) {
  const weights = QUALITIES.map((q, i) => q.weight + (i > 0 ? boost * i * 0.6 : -boost));
  let total = weights.reduce((s, w) => s + Math.max(0.1, w), 0);
  let r = Math.random() * total;
  for (let i = 0; i < QUALITIES.length; i++) {
    r -= Math.max(0.1, weights[i]);
    if (r <= 0) return QUALITIES[i];
  }
  return QUALITIES[0];
}
function genItem(map, player) {
  const boost = map.lootBoost + (player.skills.includes('scav') ? 14 : 0) + derived(player).luck;
  const q = rollQuality(boost);
  const roll = Math.random();
  const affixCount = q.name === '普通' ? (chance(0.3) ? 1 : 0)
    : q.name === '优秀' ? 1 : q.name === '稀有' ? 2 : q.name === '史诗' ? 3 : 4;
  const affixes = [];
  const pool = AFFIXES.slice();
  for (let i = 0; i < affixCount && pool.length; i++) {
    const a = pool.splice(rnd(0, pool.length - 1), 1)[0];
    affixes.push({ key: a.key, name: a.name, value: rnd(a.range[0], a.range[1]), unit: a.unit });
  }
  let item;
  if (roll < 0.45) {
    item = { type: 'weapon', name: pick(WEAPONS), atk: Math.round(rnd(6, 14) * q.mul * map.diff), def: 0 };
  } else if (roll < 0.75) {
    item = { type: 'armor', name: pick(ARMORS), atk: 0, def: Math.round(rnd(3, 8) * q.mul * map.diff) };
  } else {
    item = { type: 'med', name: pick(MEDS), heal: Math.round(rnd(25, 60) * q.mul), atk: 0, def: 0 };
  }
  item.quality = q.name; item.color = q.color; item.affixes = affixes;
  item.id = crypto.randomBytes(6).toString('hex');
  item.label = '【' + q.name + '】' + item.name;
  return item;
}
function itemScore(item) {
  if (!item) return -1;
  return (item.atk || 0) * 2 + (item.def || 0) * 3 + (item.affixes || []).reduce((s, a) => s + a.value, 0);
}
function gainExp(p, amount, logs) {
  p.exp += amount;
  while (p.exp >= p.level * 100) {
    p.exp -= p.level * 100; p.level++;
    const d = derived(p); p.hp = d.maxHp;
    logs.push('★ 升级！你达到了 ' + p.level + ' 级，生命回满！');
    systemSay('★ ' + p.name + ' 升到了 ' + p.level + ' 级！');
  }
}

/* ---------------- 搜打撤逻辑 ---------------- */
function raidView(p) {
  const r = raids[p.id];
  if (!r) return null;
  return {
    map: r.map.name, mapId: r.map.id, step: r.step, hp: r.hp, maxHp: r.maxHp,
    loot: r.loot, kills: r.kills,
    enemy: r.enemy ? { name: r.enemy.name, hp: r.enemy.hp, maxHp: r.enemy.maxHp, atk: r.enemy.atk } : null
  };
}
function spawnZombie(r) {
  const m = r.map;
  const boss = m.diff === 3 && chance(0.12);
  const hp = Math.round(rnd(m.zombieHp[0], m.zombieHp[1]) * (boss ? 2.2 : 1) * (1 + r.step * 0.04));
  return {
    name: boss ? '尸王·屠夫' : pick(ZOMBIES[m.diff]),
    hp, maxHp: hp,
    atk: Math.round(rnd(m.zombieAtk[0], m.zombieAtk[1]) * (boss ? 1.5 : 1)),
    def: rnd(0, m.diff * 3), boss
  };
}
function startRaid(p, mapId) {
  if (raids[p.id]) return { error: '你已经在局内了，先撤离或战死再说' };
  const map = MAPS[mapId] || MAPS.hospital;
  const d = derived(p);
  p.raids++;
  raids[p.id] = { map, step: 0, hp: d.maxHp, maxHp: d.maxHp, loot: [], kills: 0, enemy: null };
  save();
  return { logs: ['你推开 ' + map.name + ' 的铁门，腐臭扑面而来……（搜刮找宝箱，打不过就撤，死了本局战利品全掉）'], raid: raidView(p), player: publicPlayer(p) };
}
function explore(p) {
  const r = raids[p.id];
  if (!r) return { error: '还没进图，先选地图出发' };
  if (r.enemy) return { error: '僵尸挡在面前，先战斗或逃跑！' };
  r.step++;
  const logs = [];
  const roll = Math.random();
  if (roll < 0.42) {
    const item = genItem(r.map, p);
    r.loot.push(item);
    logs.push('📦 你撬开一个宝箱，获得 ' + item.label +
      (item.atk ? '（攻击+' + item.atk + '）' : item.def ? '（防御+' + item.def + '）' : '（治疗' + item.heal + '）') +
      (item.affixes.length ? ' 极品属性：' + item.affixes.map(a => a.name + '+' + a.value + a.unit).join('、') : ''));
    if (item.quality === '传说') systemSay('🌟 ' + p.name + ' 在' + r.map.name + '开出了传说装备 ' + item.label + '！能不能活着撤出来？');
    else if (item.quality === '史诗') systemSay('💜 ' + p.name + ' 在' + r.map.name + '开出了史诗装备 ' + item.label + '！');
  } else if (roll < 0.85) {
    r.enemy = spawnZombie(r);
    logs.push('🧟 ' + r.enemy.name + ' 扑了过来！生命 ' + r.enemy.hp + '，攻击 ' + r.enemy.atk + (r.enemy.boss ? ' —— 这是尸王！！' : ''));
  } else if (roll < 0.93) {
    const heal = rnd(10, 30);
    r.hp = clamp(r.hp + heal, 0, r.maxHp);
    logs.push('🍞 你找到半块压缩饼干和水，恢复 ' + heal + ' 点生命（' + r.hp + '/' + r.maxHp + '）');
  } else {
    logs.push('🌫️ 一片死寂，什么都没找到，只听见远处尸吼……');
  }
  return { logs, raid: raidView(p), player: publicPlayer(p) };
}
function playerHit(p, r, logs) {
  const d = derived(p);
  const e = r.enemy;
  let dmg = Math.max(1, Math.round(d.atk * (0.85 + Math.random() * 0.4)) - Math.round(e.def * (1 - d.pierce / 100)));
  let crit = false;
  if (chance(d.crit / 100)) { crit = true; dmg = Math.round(dmg * (p.skills.includes('headshot') ? 2.2 : 1.8)); }
  if (p.skills.includes('berserk') && r.hp < r.maxHp * 0.35) dmg = Math.round(dmg * 1.5);
  if (p.skills.includes('exec') && e.hp < e.maxHp * 0.25) dmg = Math.round(dmg * 1.6);
  e.hp -= dmg;
  logs.push((crit ? '💥 暴击！' : '⚔️ ') + '你一击造成 ' + dmg + ' 点伤害，' + e.name + ' 剩余生命 ' + Math.max(0, e.hp));
  if (d.leech > 0 && dmg > 0) {
    const heal = Math.max(1, Math.round(dmg * d.leech / 100));
    r.hp = clamp(r.hp + heal, 0, r.maxHp);
    logs.push('🩸 吸血恢复 ' + heal + ' 点生命');
  }
  return e.hp <= 0;
}
function attack(p) {
  const r = raids[p.id];
  if (!r || !r.enemy) return { error: '没有敌人，先搜刮探索' };
  const logs = [];
  const d = derived(p);
  let killed = playerHit(p, r, logs);
  if (!killed && chance(d.speed / 200)) { logs.push('⚡ 攻速触发，追加一击！'); killed = playerHit(p, r, logs); }
  if (!killed && p.skills.includes('gale') && chance(0.3)) { logs.push('🌪️ 疾风连斩！'); killed = playerHit(p, r, logs); }

  if (killed) {
    const e = r.enemy; r.enemy = null; r.kills++; p.kills++;
    const exp = Math.round(rnd(18, 35) * r.map.expMul * (e.boss ? 4 : 1));
    logs.push('☠️ 击杀 ' + e.name + '！本局击杀 ' + r.kills + '，总击杀 ' + p.kills + '，经验 +' + exp);
    gainExp(p, exp, logs);
    if (p.kills % 10 === 0) { p.insight++; logs.push('💡 击杀里程碑：领悟点 +1（当前 ' + p.insight + '）'); }
    if (chance(e.boss ? 1 : 0.35)) {
      const item = genItem(r.map, p);
      r.loot.push(item);
      logs.push('🎁 僵尸身上掉落 ' + item.label + (item.affixes.length ? '（' + item.affixes.map(a => a.name + '+' + a.value + a.unit).join('、') + '）' : ''));
      if (item.quality === '传说') systemSay('🌟 ' + p.name + ' 击杀僵尸爆出传说装备 ' + item.label + '！');
    }
    save();
    return { logs, raid: raidView(p), player: publicPlayer(p) };
  }
  // 僵尸反击
  const e = r.enemy;
  if (p.skills.includes('shadow') && chance(0.25)) {
    logs.push('👻 影步闪避！' + e.name + ' 扑了个空');
  } else {
    const dmg = Math.max(1, Math.round(e.atk * (0.8 + Math.random() * 0.5)) - d.def);
    r.hp -= dmg;
    logs.push('🧟 ' + e.name + ' 撕咬你，造成 ' + dmg + ' 点伤害，你剩余生命 ' + Math.max(0, r.hp) + '/' + r.maxHp);
  }
  if (r.hp <= 0) return die(p, logs);
  save();
  return { logs, raid: raidView(p), player: publicPlayer(p) };
}
function die(p, logs) {
  const r = raids[p.id];
  const lost = r ? r.loot.length : 0;
  logs.push('💀 你倒在了' + (r ? r.map.name : '废墟') + '……本局 ' + lost + ' 件战利品全部掉落。');
  systemSay('💀 ' + p.name + ' 死在了' + (r ? r.map.name : '废墟') + '，' + lost + ' 件战利品全掉光了。');
  delete raids[p.id];
  p.deaths++;
  const d = derived(p); p.hp = Math.round(d.maxHp * 0.5);
  save();
  return { logs, raid: null, player: publicPlayer(p), dead: true };
}
function flee(p) {
  const r = raids[p.id];
  if (!r || !r.enemy) return { error: '没有敌人需要逃' };
  const logs = [];
  if (chance(0.65)) {
    logs.push('🏃 你甩开了 ' + r.enemy.name + '，钻进阴影里。');
    r.enemy = null;
  } else {
    const d = derived(p);
    const dmg = Math.max(1, Math.round(r.enemy.atk * 0.8) - d.def);
    r.hp -= dmg;
    logs.push('🧟 逃跑失败！' + r.enemy.name + ' 一爪子挠掉你 ' + dmg + ' 点生命（剩余 ' + Math.max(0, r.hp) + '）');
    if (r.hp <= 0) return die(p, logs);
  }
  return { logs, raid: raidView(p), player: publicPlayer(p) };
}
function useMed(p) {
  const r = raids[p.id];
  if (!r) return { error: '不在局内' };
  const idx = r.loot.findIndex(i => i.type === 'med');
  const invIdx = idx < 0 ? p.inventory.findIndex(i => i.type === 'med') : -1;
  if (idx < 0 && invIdx < 0) return { error: '没有药品（宝箱里能开出）' };
  const item = idx >= 0 ? r.loot.splice(idx, 1)[0] : p.inventory.splice(invIdx, 1)[0];
  const heal = Math.round(item.heal * (p.skills.includes('medic') ? 1.8 : 1));
  r.hp = clamp(r.hp + heal, 0, r.maxHp);
  save();
  return { logs: ['💊 使用' + item.label + '，恢复 ' + heal + ' 点生命（' + r.hp + '/' + r.maxHp + '）'], raid: raidView(p), player: publicPlayer(p) };
}
function evacuate(p) {
  const r = raids[p.id];
  if (!r) return { error: '不在局内' };
  if (r.enemy) return { error: '僵尸缠着你，先打死或逃跑再撤！' };
  const logs = [];
  p.evacuations++;
  let equipped = [];
  for (const item of r.loot) {
    if (item.type === 'weapon' && itemScore(item) > itemScore(p.weapon)) { if (p.weapon) p.inventory.push(p.weapon); p.weapon = item; equipped.push(item.label); }
    else if (item.type === 'armor' && itemScore(item) > itemScore(p.armor)) { if (p.armor) p.inventory.push(p.armor); p.armor = item; equipped.push(item.label); }
    else p.inventory.push(item);
  }
  if (p.inventory.length > 80) p.inventory = p.inventory.slice(-80);
  const exp = Math.round((20 + r.kills * 8 + r.loot.length * 5) * r.map.expMul);
  logs.push('🚁 撤离成功！从' + r.map.name + '带回 ' + r.loot.length + ' 件战利品，击杀 ' + r.kills + ' 只僵尸，经验 +' + exp);
  if (equipped.length) logs.push('🛡️ 自动装备了更好的：' + equipped.join('、'));
  gainExp(p, exp, logs);
  const d = derived(p);
  p.hp = p.skills.includes('medic') ? d.maxHp : clamp(r.hp + Math.round(d.maxHp * 0.3), 1, d.maxHp);
  systemSay('🚁 ' + p.name + ' 从' + r.map.name + '成功撤离，带回 ' + r.loot.length + ' 件战利品！');
  delete raids[p.id];
  save();
  broadcast('leaderboard', leaderboard());
  return { logs, raid: null, player: publicPlayer(p) };
}
function comprehend(p) {
  const COST = 3;
  if (p.insight < COST) return { error: '领悟需要 ' + COST + ' 领悟点，你只有 ' + p.insight + '（在线挂机和击杀僵尸可获得）' };
  const unlearned = SKILLS.filter(s => !p.skills.includes(s.id));
  if (!unlearned.length) return { error: '所有技能都已领悟，你已是末日宗师！' };
  p.insight -= COST;
  if (chance(0.75)) {
    const s = pick(unlearned);
    p.skills.push(s.id);
    save();
    systemSay('💡 ' + p.name + ' 顿悟了技能【' + s.name + '】！');
    return { logs: ['💡 领悟成功！习得【' + s.name + '】：' + s.desc], player: publicPlayer(p) };
  }
  save();
  return { logs: ['🌫️ 冥想良久，灵光一闪又散了……领悟失败（成功率 75%）'], player: publicPlayer(p) };
}

/* ---------------- 前端页面 ---------------- */
const HTML = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>梦中江湖 · 末日搜打撤</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0b0e0a;color:#cfd8c3;font-family:"Microsoft YaHei",system-ui,sans-serif}
header{background:linear-gradient(180deg,#1a2013,#0b0e0a);border-bottom:2px solid #5a6b35;padding:10px 16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
h1{margin:0;font-size:24px;color:#e8d44d;letter-spacing:4px;text-shadow:0 0 12px rgba(232,212,77,.35)}
h1 small{font-size:12px;color:#8fa876;letter-spacing:2px}
.wrap{display:grid;grid-template-columns:290px 1fr 330px;gap:12px;padding:12px;max-width:1400px;margin:0 auto}
@media(max-width:1000px){.wrap{grid-template-columns:1fr}}
.panel{background:#141a10;border:1px solid #39451f;border-radius:10px;padding:12px;margin-bottom:12px}
.panel h2{margin:0 0 10px;font-size:15px;color:#e8d44d;border-bottom:1px dashed #39451f;padding-bottom:6px}
button{background:#3d5220;color:#eef3df;border:1px solid #6b8a3a;border-radius:8px;padding:9px 14px;cursor:pointer;font-size:14px;margin:3px 2px}
button:hover{background:#4d6628}button:disabled{opacity:.4;cursor:not-allowed}
button.danger{background:#6e2323;border-color:#a03a3a}button.gold{background:#7a5c14;border-color:#c99a2e}
input,select{background:#0d110a;color:#eef3df;border:1px solid #4a5a2c;border-radius:8px;padding:9px;font-size:14px}
.bar{background:#262d1a;border-radius:6px;height:16px;overflow:hidden;margin:4px 0}
.bar>i{display:block;height:100%;background:linear-gradient(90deg,#7cb342,#c0ca33);transition:width .3s}
.bar.hp>i{background:linear-gradient(90deg,#c62828,#ef6c00)}
.stat{display:flex;justify-content:space-between;padding:3px 0;font-size:13px;border-bottom:1px dotted #2a3319}
#log{height:340px;overflow-y:auto;background:#0a0d07;border:1px solid #2a3319;border-radius:8px;padding:10px;font-size:14px;line-height:1.75}
#chat{height:300px;overflow-y:auto;background:#0a0d07;border:1px solid #2a3319;border-radius:8px;padding:10px;font-size:13px;line-height:1.7}
.sys{color:#e8d44d}.me{color:#9ccc65}
.item{display:inline-block;border:1px solid #4a5a2c;border-radius:6px;padding:2px 8px;margin:2px;font-size:12px;background:#10150b}
.mapbtn{display:block;width:100%;text-align:left;margin:6px 0}
.mapbtn small{display:block;color:#9db38a;font-size:12px}
#joinBox{max-width:420px;margin:60px auto;text-align:center}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:4px;border-bottom:1px dotted #2a3319;text-align:left}
.flex{display:flex;gap:6px}.flex input{flex:1}
.muted{color:#8fa876;font-size:12px}
</style></head><body>
<header><h1>梦中江湖 <small>末日生存 · 搜打撤</small></h1>
<div class="muted">在线幸存者：<b id="online" style="color:#e8d44d">0</b> 人 <span id="onlineNames"></span></div></header>

<div id="joinBox" class="panel">
<h2>☣️ 末日已至，江湖再起</h2>
<p class="muted">搜刮宝箱 · 击杀僵尸 · 活着撤离<br>死了，本局战利品全部掉光</p>
<input id="nick" placeholder="输入你的江湖名号" maxlength="16" style="width:80%">
<br><br><button class="gold" onclick="join()" style="font-size:16px;padding:12px 36px">进入废土</button>
</div>

<div class="wrap" id="game" style="display:none">
<div>
  <div class="panel"><h2>🧍 幸存者档案</h2><div id="profile"></div>
  <button class="gold" onclick="act('insight')">💡 领悟技能（3点）</button>
  <div class="muted">领悟点：在线每分钟+1，每击杀10只僵尸+1</div></div>
  <div class="panel"><h2>🎒 背包 / 装备</h2><div id="bag"></div></div>
</div>
<div>
  <div class="panel"><h2>🗺️ 搜打撤 · 选择地图</h2><div id="maps"></div>
  <div id="raidBar"></div>
  <div style="margin-top:8px">
    <button id="btnExplore" onclick="act('explore')" disabled>🔍 搜刮探索</button>
    <button id="btnAttack" class="danger" onclick="act('attack')" disabled>⚔️ 攻击僵尸</button>
    <button id="btnFlee" onclick="act('flee')" disabled>🏃 逃跑</button>
    <button id="btnMed" onclick="act('med')" disabled>💊 用药品</button>
    <button id="btnEvac" class="gold" onclick="act('evacuate')" disabled>🚁 撤离带走战利品</button>
  </div></div>
  <div class="panel"><h2>📜 废土见闻</h2><div id="log"></div></div>
</div>
<div>
  <div class="panel"><h2>💬 江湖大厅</h2><div id="chat"></div>
  <div class="flex" style="margin-top:8px"><input id="chatInput" placeholder="说点什么…" maxlength="200" onkeydown="if(event.key==='Enter')sendChat()"><button onclick="sendChat()">发送</button></div></div>
  <div class="panel"><h2>🏆 排行榜</h2><div id="board"></div></div>
</div>
</div>
<script>
var me=null, raid=null;
function $(id){return document.getElementById(id)}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function api(path,body){return fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})}).then(function(r){return r.json()})}
function logLine(t,cls){var d=document.createElement('div');if(cls)d.className=cls;d.textContent=t;$('log').appendChild(d);$('log').scrollTop=1e9}
function chatLine(html){var d=document.createElement('div');d.innerHTML=html;$('chat').appendChild(d);$('chat').scrollTop=1e9}
function itemHtml(it){if(!it)return '<span class="muted">无</span>';
 var extra=it.atk?' 攻+'+it.atk:it.def?' 防+'+it.def:it.heal?' 治疗'+it.heal:'';
 var af=(it.affixes||[]).map(function(a){return a.name+'+'+a.value+a.unit}).join(' ');
 return '<span class="item" style="color:'+it.color+';border-color:'+it.color+'">'+esc(it.label)+extra+(af?' · '+esc(af):'')+'</span>'}
function render(){
 if(!me)return;
 var hp=raid?raid.hp:me.hp, maxHp=raid?raid.maxHp:me.maxHp;
 $('profile').innerHTML=
  '<div class="stat"><span>名号</span><b>'+esc(me.name)+' · '+me.level+'级</b></div>'+
  '<div class="muted">生命 '+hp+'/'+maxHp+(raid?'（局内）':'')+'</div><div class="bar hp"><i style="width:'+Math.max(0,hp/maxHp*100)+'%"></i></div>'+
  '<div class="muted">经验 '+me.exp+'/'+me.expNeed+'</div><div class="bar"><i style="width:'+(me.exp/me.expNeed*100)+'%"></i></div>'+
  '<div class="stat"><span>攻击 / 防御</span><b>'+me.atk+' / '+me.def+'</b></div>'+
  '<div class="stat"><span>暴击 / 吸血 / 攻速</span><b>'+me.crit+'% / '+me.leech+'% / '+me.speed+'%</b></div>'+
  '<div class="stat"><span>击杀僵尸</span><b>'+me.kills+'</b></div>'+
  '<div class="stat"><span>撤离成功 / 死亡</span><b>'+me.evacuations+' / '+me.deaths+'</b></div>'+
  '<div class="stat"><span>在线时长</span><b>'+Math.floor(me.onlineSeconds/60)+' 分钟</b></div>'+
  '<div class="stat"><span>领悟点</span><b style="color:#e8d44d">'+me.insight+'</b></div>'+
  '<div style="margin-top:6px">'+(me.skills.length?me.skills.map(function(s){return '<span class="item" title="'+esc(s.desc)+'">💡'+esc(s.name)+'</span>'}).join(''):'<span class="muted">尚未领悟技能</span>')+'</div>';
 $('bag').innerHTML='<div>武器：'+itemHtml(me.weapon)+'</div><div>防具：'+itemHtml(me.armor)+'</div>'+
  '<div style="margin-top:6px">'+(me.inventory.length?me.inventory.map(itemHtml).join(''):'<span class="muted">背包空空，去搜刮吧</span>')+'</div>';
 var inRaid=!!raid, hasEnemy=inRaid&&!!raid.enemy;
 $('btnExplore').disabled=!inRaid||hasEnemy;
 $('btnAttack').disabled=!hasEnemy; $('btnFlee').disabled=!hasEnemy;
 $('btnMed').disabled=!inRaid; $('btnEvac').disabled=!inRaid||hasEnemy;
 document.querySelectorAll('.mapbtn').forEach(function(b){b.disabled=inRaid});
 $('raidBar').innerHTML=inRaid?
  '<div style="margin-top:8px">📍 <b>'+esc(raid.map)+'</b> · 第'+raid.step+'步 · 本局击杀 '+raid.kills+' · 战利品 '+raid.loot.length+' 件</div>'+
  '<div class="bar hp"><i style="width:'+Math.max(0,raid.hp/raid.maxHp*100)+'%"></i></div>'+
  (raid.enemy?'<div>🧟 <b style="color:#ef5350">'+esc(raid.enemy.name)+'</b> 生命 '+raid.enemy.hp+'/'+raid.enemy.maxHp+' 攻击 '+raid.enemy.atk+'</div><div class="bar hp"><i style="width:'+Math.max(0,raid.enemy.hp/raid.enemy.maxHp*100)+'%"></i></div>':'')+
  '<div>'+raid.loot.map(itemHtml).join('')+'</div>'
  :'<div class="muted" style="margin-top:8px">不在局内，选一张地图出发搜刮。</div>';
}
function renderBoard(b){
 function tbl(title,rows,key){return '<div class="muted">'+title+'</div><table>'+rows.map(function(r,i){return '<tr><td>'+(i+1)+'</td><td>'+esc(r.name)+'</td><td>'+r.level+'级</td><td>'+key+' '+r[key==='击杀'?'kills':'evacuations']+'</td></tr>'}).join('')+'</table>'}
 $('board').innerHTML=tbl('击杀榜',b.byKills,'击杀')+tbl('等级榜',b.byLevel,'撤离');
}
function join(){
 var name=$('nick').value.trim()||localStorage.getItem('mzjh_name')||'';
 if(!name){alert('先起个名号');return}
 api('/api/join',{name:name}).then(function(r){
  if(r.error){alert(r.error);return}
  me=r.player; raid=r.raid; localStorage.setItem('mzjh_name',name); localStorage.setItem('mzjh_id',me.id);
  $('joinBox').style.display='none'; $('game').style.display='grid';
  $('maps').innerHTML=r.maps.map(function(m){return '<button class="mapbtn" onclick="startRaid(\\''+m.id+'\\')">'+'★'.repeat(m.diff)+' '+esc(m.name)+'<small>'+esc(m.desc)+'</small></button>'}).join('');
  renderBoard(r.leaderboard); render();
  logLine('欢迎来到废土，'+me.name+'。选地图搜刮，活着撤离才是赢家。','sys');
  connectSSE();
 });
}
function connectSSE(){
 var es=new EventSource('/api/events?id='+me.id);
 es.addEventListener('chat',function(e){var d=JSON.parse(e.data);
  chatLine(d.system?'<span class="sys">【系统】'+esc(d.text)+'</span>':'<b class="'+(me&&d.name===me.name?'me':'')+'">'+esc(d.name)+'：</b>'+esc(d.text))});
 es.addEventListener('presence',function(e){var d=JSON.parse(e.data);$('online').textContent=d.count;$('onlineNames').textContent=d.names.length?'（'+d.names.join('、')+'）':''});
 es.addEventListener('leaderboard',function(e){renderBoard(JSON.parse(e.data))});
 es.addEventListener('notice',function(e){var d=JSON.parse(e.data);if(me&&d.playerId===me.id)logLine(d.text,'sys')});
}
function startRaid(mapId){api('/api/raid/start',{id:me.id,map:mapId}).then(handle)}
function act(kind){api('/api/'+kind,{id:me.id}).then(handle)}
function handle(r){
 if(r.error){logLine('⚠️ '+r.error);return}
 (r.logs||[]).forEach(function(t){logLine(t)});
 if(r.player)me=r.player;
 if('raid' in r)raid=r.raid;
 render();
}
function sendChat(){
 var t=$('chatInput').value.trim(); if(!t)return;
 $('chatInput').value='';
 api('/api/chat',{id:me.id,text:t});
}
window.onload=function(){var n=localStorage.getItem('mzjh_name');if(n){$('nick').value=n;join()}};
</script></body></html>`;

/* ---------------- HTTP 服务 ---------------- */
function sendJson(res, obj, code) {
  const body = JSON.stringify(obj);
  res.writeHead(code || 200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function readBody(req) {
  return new Promise(resolve => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 65536) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}
const chatHistory = [];

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  try {
    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(HTML);
    }
    if (req.method === 'GET' && pathname === '/health') {
      return sendJson(res, { ok: true, game: '梦中江湖', online: onlineCount(), players: Object.keys(db.players).length });
    }
    if (req.method === 'GET' && pathname === '/api/leaderboard') return sendJson(res, leaderboard());
    if (req.method === 'GET' && pathname === '/api/events') {
      const playerId = url.searchParams.get('id') || '';
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write(': connected\n\n');
      const client = { res, playerId };
      clients.add(client);
      for (const m of chatHistory.slice(-30)) res.write('event: chat\ndata: ' + JSON.stringify(m) + '\n\n');
      presence();
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 25000);
      req.on('close', () => { clearInterval(ping); clients.delete(client); presence(); });
      return;
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      if (pathname === '/api/join') {
        const name = String(body.name || '').trim().slice(0, 16);
        if (!name) return sendJson(res, { error: '名号不能为空' }, 400);
        let p = db.players[name];
        const isNew = !p;
        if (!p) { p = newPlayer(name); db.players[name] = p; byId[p.id] = p; }
        p.lastSeen = Date.now(); save();
        if (isNew) systemSay('☣️ 新幸存者 ' + name + ' 踏入废土！');
        return sendJson(res, {
          player: publicPlayer(p), raid: raidView(p),
          maps: Object.values(MAPS).map(m => ({ id: m.id, name: m.name, diff: m.diff, desc: m.desc })),
          leaderboard: leaderboard()
        });
      }
      const p = byId[body.id];
      if (!p) return sendJson(res, { error: '身份失效，请刷新重新进入' }, 401);
      p.lastSeen = Date.now();
      if (pathname === '/api/chat') {
        const text = String(body.text || '').trim().slice(0, 200);
        if (!text) return sendJson(res, { error: '空消息' }, 400);
        const msg = { name: p.name, text, time: Date.now() };
        chatHistory.push(msg); if (chatHistory.length > 100) chatHistory.shift();
        broadcast('chat', msg);
        return sendJson(res, { ok: true });
      }
      if (pathname === '/api/raid/start') return sendJson(res, startRaid(p, body.map));
      if (pathname === '/api/explore') return sendJson(res, explore(p));
      if (pathname === '/api/attack') return sendJson(res, attack(p));
      if (pathname === '/api/flee') return sendJson(res, flee(p));
      if (pathname === '/api/med') return sendJson(res, useMed(p));
      if (pathname === '/api/evacuate') return sendJson(res, evacuate(p));
      if (pathname === '/api/insight') return sendJson(res, comprehend(p));
      if (pathname === '/api/state') return sendJson(res, { player: publicPlayer(p), raid: raidView(p), leaderboard: leaderboard(), online: onlineCount() });
    }
    sendJson(res, { error: 'not found' }, 404);
  } catch (e) {
    console.error(e);
    sendJson(res, { error: '服务器开小差了' }, 500);
  }
});
server.listen(PORT, () => console.log('《梦中江湖》末日搜打撤 已启动，端口 ' + PORT));
