'use strict';
/* 《梦中江湖》末日生存 · 搜打撤 v3
   零依赖单文件，Node >= 18。npm start 启动，监听 PORT || 30815
   v2: 10装备部位 / 主动技能+能量+瞄准弱点 / 7种怪物+Boss阶段 / 材料货币强化洗练套装
       商店回收+拍卖行 / 7张地图 / 随机偶发事件 / 按战利品价值递增的撤离风险 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 30815;
const DATA_FILE = path.join(__dirname, 'data.json');

const rnd = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const chance = p => Math.random() < p;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => crypto.randomBytes(6).toString('hex');

/* ---------------- 配置 ---------------- */
const MAPS = {

  hospital: { id:'hospital', name:'废弃医院', diff:1, unlock:1, desc:'游荡的病患僵尸，药品多，危险低', hp:[30,60], atk:[4,9], lootBoost:0, expMul:1, types:['normal','normal','normal','fast'], mat:'herb', evac:{type:'signal', name:'点燃信号烟', extraTurns:0}, mission:{type:'item',name:'寻找重要药品箱',desc:'在医院深处找到封存的急救药品箱，带回去救人',target:1,itemName:'封存药品箱'} },

  school:   { id:'school', name:'荒废学校', diff:1, unlock:1, desc:'教室走廊里全是学生僵尸，布料和书包多', hp:[38,72], atk:[5,11], lootBoost:3, expMul:1.2, types:['normal','fast','fast','exploder'], mat:'cloth', evac:{type:'reach', name:'跑到操场撤离点', needStep:3}, mission:{type:'rescue',name:'营救被困学生',desc:'教学楼里还有幸存者呼救，找到他并完成营救对话',target:1} },

  subway:   { id:'subway', name:'地铁站', diff:2, unlock:2, desc:'黑暗隧道，变异僵尸成群，装备不错', hp:[70,130], atk:[9,17], lootBoost:8, expMul:1.6, types:['normal','fast','spitter','tank'], mat:'scrap', evac:{type:'fee', name:'给隧道看守交买路费', fee:60}, mission:{type:'item',name:'回收列车黑匣子',desc:'找到事故列车的黑匣子，里面有撤离路线数据',target:1,itemName:'列车黑匣子'} },

  chemical: { id:'chemical', name:'化工厂', diff:2, unlock:3, desc:'毒雾弥漫，毒爆僵尸遍地，药材与晶核的产地', hp:[85,150], atk:[11,20], lootBoost:12, expMul:1.9, types:['poison','exploder','spitter','normal'], mat:'crystal', evac:{type:'signal', name:'拉闸放毒雾掩护撤离', extraTurns:1}, mission:{type:'collect',name:'采集变异样本',desc:'收集2份变异晶核样本交给研究所',target:2,material:'crystal'} },

  port:     { id:'port', name:'废弃港口', diff:3, unlock:4, desc:'集装箱迷宫，坦克僵尸守着军火箱', hp:[120,210], atk:[14,25], lootBoost:15, expMul:2.3, types:['tank','normal','summoner','fast'], mat:'scrap', evac:{type:'fee', name:'付船老大撤离费', fee:150}, mission:{type:'rescue',name:'营救受伤船员',desc:'集装箱区有船员被困，找到他并完成营救对话',target:1} },

  base:     { id:'base', name:'军事基地', diff:3, unlock:5, desc:'重装僵尸与尸王，传说装备的埋骨地', hp:[150,280], atk:[17,30], lootBoost:18, expMul:2.6, types:['tank','spitter','summoner','normal'], mat:'crystal', evac:{type:'tribute', name:'上交一件战利品买路', tribute:true}, boss:'尸王·屠夫', mission:{type:'item',name:'夺取军事情报',desc:'找到基地指挥部的加密情报文件',target:1,itemName:'加密情报文件'} },

  lab:      { id:'lab', name:'地下实验室', diff:4, unlock:7, desc:'实验体失控，母体在最深处，极品词条的源头', hp:[220,380], atk:[24,40], lootBoost:26, expMul:3.4, types:['summoner','poison','tank','spitter','exploder'], mat:'gem', evac:{type:'tribute', name:'用一件战利品喂饱母体换路', tribute:true}, boss:'实验母体·零号', mission:{type:'item',name:'夺取实验样本',desc:'从实验室深处带出母体实验样本',target:1,itemName:'母体实验样本'} }
};
const MONSTER_TYPES = {
  normal:   { name:'普通僵尸', hpMul:1, atkMul:1, desc:'没什么花样' },
  fast:     { name:'疾跑僵尸', hpMul:0.65, atkMul:0.85, desc:'速度快，可能连咬两口，还会闪避' },
  tank:     { name:'坦克僵尸', hpMul:2.1, atkMul:1.15, desc:'血厚防高，自带肉盾' },
  poison:   { name:'毒爆僵尸', hpMul:0.9, atkMul:0.9, desc:'攻击附带中毒，持续掉血' },
  spitter:  { name:'吐酸僵尸', hpMul:0.8, atkMul:1.25, desc:'远程吐酸，无视大半防御' },
  exploder: { name:'自爆僵尸', hpMul:0.7, atkMul:0.7, desc:'残血会膨胀自爆，防御可减伤' },
  summoner: { name:'尸群召唤者', hpMul:1.3, atkMul:0.8, desc:'会召唤小僵尸助战' }
};
const ZOMBIE_NAMES = {
  normal:['游荡僵尸','病患僵尸','护士僵尸','爬行者','学生僵尸','工人僵尸'],
  fast:['疾跑者','猎手僵尸','四肢着地者'], tank:['重装僵尸','装甲变异体','巨尸'],
  poison:['毒囊僵尸','腐液僵尸'], spitter:['吐酸者','喷吐变异体'],
  exploder:['肿胀僵尸','爆裂者'], summoner:['尸语者','母巢守卫']
};
const QUALITIES = [
  { name:'普通', color:'#9aa0a6', mul:1, weight:52, value:40 },
  { name:'优秀', color:'#4caf7d', mul:1.5, weight:27, value:110 },
  { name:'稀有', color:'#4a90d9', mul:2.2, weight:13, value:300 },
  { name:'史诗', color:'#a05fd6', mul:3.4, weight:6, value:850 },
  { name:'传说', color:'#f0a832', mul:5.2, weight:2, value:2400 }
];
const SLOTS = {
  weapon:{name:'武器',names:['消防斧','砍刀','棒球棍','撬棍','猎枪','冲锋枪','狙击步枪','电锯','武士刀','火焰喷射器'],atk:[7,15],def:[0,0],w:3},
  helmet:{name:'头盔',names:['安全帽','防暴头盔','军用钢盔','生化面罩','夜视头盔'],atk:[0,0],def:[2,5],w:1.5},
  chest:{name:'上衣',names:['破旧夹克','防刺背心','防暴护甲','军用防弹衣','重型护甲','生化防护服'],atk:[0,0],def:[4,9],w:3},
  legs:{name:'裤子',names:['工装裤','防刺长裤','军用长裤','合金护腿'],atk:[0,0],def:[2,6],w:2},
  boots:{name:'鞋子',names:['运动鞋','登山靴','军靴','防刺战靴'],atk:[0,1],def:[1,4],w:1.2},
  gloves:{name:'护手',names:['劳保手套','战术手套','合金拳套','电击手套'],atk:[1,4],def:[1,3],w:0.8},
  necklace:{name:'项链',names:['狗牌项链','幸运吊坠','晶核项链','母体之心'],atk:[1,5],def:[0,2],w:0.3},
  ring:{name:'戒指',names:['铁戒指','银戒指','晶核戒指','尸王之戒'],atk:[1,5],def:[0,2],w:0.2},
  belt:{name:'腰带',names:['帆布腰带','战术腰带','弹药腰带','动力腰带'],atk:[0,2],def:[1,4],w:1},
  backpack:{name:'背包',names:['帆布包','登山包','军用背包','空间折叠包'],atk:[0,0],def:[0,2],w:1,cap:[8,25]}
};
const SLOT_KEYS = Object.keys(SLOTS);
const MEDS = ['绷带','止痛药','急救包','肾上腺素','抗生素','解毒剂'];
const MATERIALS = {
  scrap:{name:'金属零件',price:6}, cloth:{name:'布料',price:5}, herb:{name:'药材',price:8},
  crystal:{name:'变异晶核',price:45}, gem:{name:'强化宝石',price:120}
};
const AFFIXES = [
  {key:'crit',name:'暴击',unit:'%',range:[3,18]},{key:'leech',name:'吸血',unit:'%',range:[2,12]},
  {key:'speed',name:'攻速',unit:'%',range:[5,25]},{key:'pierce',name:'破甲',unit:'%',range:[5,30]},
  {key:'hp',name:'生命',unit:'',range:[10,80]},{key:'luck',name:'幸运',unit:'',range:[1,10]},
  {key:'dodge',name:'闪避',unit:'%',range:[2,12]},{key:'energy',name:'能量回复',unit:'',range:[2,8]}
];
const SETS = {
  legion:{name:'军团套装',slots:['helmet','chest','legs','boots','gloves'],
    bonus2:'防御 +15%，生命 +60',bonus4:'攻击 +20%，暴击 +10%'},
  wasteland:{name:'废土行者',slots:['weapon','boots','belt','backpack','gloves'],
    bonus2:'幸运 +8，负重 +15kg',bonus4:'攻速 +25%，闪避 +12%'},
  bio:{name:'生化套装',slots:['chest','helmet','necklace','ring','belt'],
    bonus2:'吸血 +8%，中毒免疫',bonus4:'生命 +150，能量回复 +6'}
};
const PASSIVE_SKILLS = [
  {id:'dual',name:'双持精通',desc:'攻击 +20%'},{id:'headshot',name:'爆头',desc:'暴击率 +15%，暴击伤害 x2.2'},
  {id:'gale',name:'疾风连斩',desc:'30% 概率追加一次攻击'},{id:'blood',name:'嗜血本能',desc:'吸血 +8%'},
  {id:'iron',name:'铁壁',desc:'防御 +30%'},{id:'scav',name:'拾荒者',desc:'宝箱品质大幅提升'},
  {id:'medic',name:'急救专家',desc:'药品治疗 +80%，撤离回满血'},{id:'berserk',name:'狂暴',desc:'生命低于35%攻击 +50%'},
  {id:'shadow',name:'影步',desc:'闪避 +15%'},{id:'exec',name:'处决',desc:'对残血僵尸伤害 +60%'}
];
const ACTIVE_SKILLS = [
  {id:'heavy',name:'重击',cost:30,cd:2,desc:'180%伤害，50%击晕1回合'},
  {id:'combo3',name:'连环斩',cost:50,cd:3,desc:'连砍3刀，每刀70%伤害，连击数大涨'},
  {id:'drain',name:'生命汲取',cost:40,cd:3,desc:'110%伤害并回复造成伤害60%的生命，解毒'},
  {id:'shock',name:'震荡波',cost:60,cd:4,desc:'140%伤害，破甲3回合，40%击晕'}
];

const ROLES = {
  assault:{id:'assault',name:'突击手',icon:'🔫',desc:'攻击+15%，暴击+5%',passive:'火力压制：普攻连击伤害更高',
    skill:{id:'burst',name:'火力全开',cost:40,cd:3,desc:'220%伤害，必定暴击'}},
  medic:{id:'medic',name:'医疗兵',icon:'⛑️',desc:'药品治疗+60%，感染增长减半',passive:'战地医疗：用药更强，撤离时同伴更安全',
    skill:{id:'heal',name:'战地治疗',cost:40,cd:3,desc:'恢复35%生命，清除中毒，感染-30'}},
  scout:{id:'scout',name:'侦察兵',icon:'🔭',desc:'闪避+10%，幸运+8，警戒增长-30%',passive:'潜行：更不容易惊动尸群',
    skill:{id:'smoke',name:'烟雾弹',cost:35,cd:3,desc:'烟雾掩护：敌人眩晕1回合，你恢复体力'}},
  tank:{id:'tank',name:'重装坦克',icon:'🛡️',desc:'防御+25%，生命+80',passive:'铁壁身躯：替同伴扛伤害，撤离更稳',
    skill:{id:'shieldwall',name:'盾墙冲撞',cost:40,cd:3,desc:'130%伤害+击晕，恢复15%生命'}},
  engineer:{id:'engineer',name:'工程师',icon:'🔧',desc:'材料掉落+50%，强化费用-30%',passive:'巧手：拆解与强化更省材料',
    skill:{id:'taser',name:'电击陷阱',cost:40,cd:3,desc:'150%伤害，破甲并50%击晕'}},
  scavenger:{id:'scavenger',name:'拾荒者',icon:'🎒',desc:'幸运+12，负重+15kg，售价+15%',passive:'废土直觉：搜刮更容易出好东西',
    skill:{id:'distract',name:'声东击西',cost:35,cd:3,desc:'90%伤害并偷取废土币，敌人眩晕'}}
};
const TITLES = [
  {name:'拾荒新手',icon:'🌱',score:0},{name:'废土拾荒者',icon:'🎒',score:120},
  {name:'尸群穿行者',icon:'🧟',score:320},{name:'撤离老手',icon:'🚁',score:600},
  {name:'废土行者',icon:'🌵',score:1000},{name:'尸潮克星',icon:'⚔️',score:1600},
  {name:'末日猎手',icon:'🏹',score:2400},{name:'废土传说',icon:'👑',score:3500},
  {name:'梦中江湖·末日传说',icon:'🌟',score:5000}
];
function gearScore(p){let sc=0;for(const k of SLOT_KEYS){const it=p.equipment[k];if(it)sc+=Math.max(0,itemScore(it))+(it.enhance||0)*15;}return Math.round(sc);}
function titleOf(p){
  const gs=gearScore(p);
  const score=gs+(p.evacuations||0)*40+(p.rescues||0)*25+(p.kills||0)*1;
  let cur=TITLES[0],next=null;
  for(let i=0;i<TITLES.length;i++){if(score>=TITLES[i].score){cur=TITLES[i];next=TITLES[i+1]||null;}}
  return {name:cur.name,icon:cur.icon,gearScore:gs,score,nextName:next?next.name:null,nextScore:next?next.score:null};
}

/* ---------------- 数据与迁移 ---------------- */
let db = { players:{}, market:[] };
try {
  if (fs.existsSync(DATA_FILE)) db = JSON.parse(fs.readFileSync(DATA_FILE,'utf8'));
  if (!db.players) db = { players:{}, market:[] };
  if (!Array.isArray(db.market)) db.market = [];
} catch(e){ console.error('data.json 读取失败，使用空数据',e.message); db={players:{},market:[]}; }
let saveTimer=null;
function save(){ if(saveTimer)return; saveTimer=setTimeout(()=>{saveTimer=null;
  fs.writeFile(DATA_FILE,JSON.stringify(db),err=>{if(err)console.error('保存失败',err.message);});},800); }

function migrateItem(it, fallbackSlot){
  if(!it||typeof it!=='object')return null;
  if(it.type==='med'){ it.heal=it.heal||40; it.weight=0.5; }
  else{
    it.type='equip';
    if(!SLOT_KEYS.includes(it.slot)) it.slot = fallbackSlot || 'weapon';
    it.enhance=it.enhance||0; it.weight=it.weight||SLOTS[it.slot].w;
    it.atk=it.atk||0; it.def=it.def||0; it.cap=it.cap||0;
  }
  it.id=it.id||uid(); it.affixes=it.affixes||[];
  it.quality=it.quality||'普通';
  const q=QUALITIES.find(x=>x.name===it.quality)||QUALITIES[0];
  it.color=it.color||q.color; it.label=it.label||('【'+it.quality+'】'+it.name);
  return it;
}
function migrate(p){
  p.level=p.level||1;p.exp=p.exp||0;p.hp=p.hp==null?100:p.hp;p.maxHp=p.maxHp||100;
  p.baseAtk=p.baseAtk||12;p.baseDef=p.baseDef||3;
  p.kills=p.kills||0;p.evacuations=p.evacuations||0;p.deaths=p.deaths||0;p.raids=p.raids||0;
  p.onlineSeconds=p.onlineSeconds||0;p.insight=p.insight||0;p.insightEarned=p.insightEarned||0;
  p.skills=p.skills||[];p.inventory=p.inventory||[];p.role=p.role||null;p.rescues=p.rescues||0;
  p.coins=p.coins||0;
  p.materials=p.materials||{};
  for(const k of Object.keys(MATERIALS)) p.materials[k]=p.materials[k]||0;
  if(!p.equipment||typeof p.equipment!=='object') p.equipment={};
  if(p.weapon && !p.equipment.weapon) p.equipment.weapon=migrateItem(p.weapon,'weapon');
  if(p.armor && !p.equipment.chest) p.equipment.chest=migrateItem(p.armor,'chest');
  delete p.weapon; delete p.armor;
  for(const k of SLOT_KEYS) p.equipment[k]=p.equipment[k]?migrateItem(p.equipment[k],k):null;
  p.inventory=p.inventory.map(it=>migrateItem(it,it&&it.type==='armor'?'chest':'weapon')).filter(Boolean);
  if(!Array.isArray(p.shopStock)) p.shopStock=null;
  return p;
}
function newPlayer(name){
  const p={id:crypto.randomBytes(12).toString('hex'),name,level:1,exp:0,hp:100,maxHp:100,
    baseAtk:12,baseDef:3,kills:0,evacuations:0,deaths:0,raids:0,onlineSeconds:0,
    insight:0,insightEarned:0,skills:[],inventory:[],equipment:{},coins:100,materials:{},role:null,rescues:0,
    shopStock:null,createdAt:Date.now(),lastSeen:Date.now()};
  return migrate(p);
}
const byId={};
for(const p of Object.values(db.players)){ migrate(p); byId[p.id]=p; }
const raids={}; const clients=new Set(); const chatHistory=[];

function effAtk(it){return it?Math.round((it.atk||0)*(1+(it.enhance||0)*0.12)):0;}
function effDef(it){return it?Math.round((it.def||0)*(1+(it.enhance||0)*0.12)):0;}
function setCounts(p){const c={};for(const k of SLOT_KEYS){const it=p.equipment[k];
  if(it&&it.set&&SETS[it.set]&&SETS[it.set].slots.includes(k))c[it.set]=(c[it.set]||0)+1;}return c;}
function derived(p){
  let atk=p.baseAtk+(p.level-1)*2, def=p.baseDef+(p.level-1), maxHp=p.maxHp+(p.level-1)*12;
  let crit=5,leech=0,speed=0,pierce=0,luck=0,dodge=0,energyRegen=6,capacity=30;
  for(const k of SLOT_KEYS){const it=p.equipment[k];if(!it)continue;
    atk+=effAtk(it);def+=effDef(it);capacity+=it.cap||0;
    for(const a of it.affixes||[]){
      if(a.key==='crit')crit+=a.value;else if(a.key==='leech')leech+=a.value;
      else if(a.key==='speed')speed+=a.value;else if(a.key==='pierce')pierce+=a.value;
      else if(a.key==='hp')maxHp+=a.value;else if(a.key==='luck')luck+=a.value;
      else if(a.key==='dodge')dodge+=a.value;else if(a.key==='energy')energyRegen+=a.value;
    }}
  const sets=setCounts(p);
  if(sets.legion>=2){def=Math.round(def*1.15);maxHp+=60;}
  if(sets.legion>=4){atk=Math.round(atk*1.2);crit+=10;}
  if(sets.wasteland>=2){luck+=8;capacity+=15;}
  if(sets.wasteland>=4){speed+=25;dodge+=12;}
  if(sets.bio>=2)leech+=8;
  if(sets.bio>=4){maxHp+=150;energyRegen+=6;}
  if(p.skills.includes('dual'))atk=Math.round(atk*1.2);
  if(p.skills.includes('iron'))def=Math.round(def*1.3);
  if(p.skills.includes('headshot'))crit+=15;
  if(p.skills.includes('blood'))leech+=8;
  if(p.skills.includes('shadow'))dodge+=15;
  const role=p.role;
  if(role==='assault'){atk=Math.round(atk*1.15);crit+=5;}
  if(role==='scout'){dodge+=10;luck+=8;}
  if(role==='tank'){def=Math.round(def*1.25);maxHp+=80;}
  if(role==='scavenger'){luck+=12;capacity+=15;}
  return {atk,def,maxHp,crit:clamp(crit,0,90),leech,speed,pierce:clamp(pierce,0,80),
    luck,dodge:clamp(dodge,0,60),energyRegen,capacity,sets,
    poisonImmune:(sets.bio>=2)};
}
function itemValue(it){
  if(!it)return 0;
  const q=QUALITIES.find(x=>x.name===it.quality)||QUALITIES[0];
  let v=q.value+(it.atk||0)*8+(it.def||0)*10+(it.heal||0)*2+(it.cap||0)*6;
  v+=(it.affixes||[]).reduce((s,a)=>s+a.value*7,0);
  v*=1+(it.enhance||0)*0.35; if(it.set)v*=1.25;
  return Math.round(v);
}
function sellPrice(it){return Math.max(5,Math.round(itemValue(it)*0.55));}
function itemScore(it){if(!it)return -1;
  return effAtk(it)*2+effDef(it)*3+(it.cap||0)+(it.affixes||[]).reduce((s,a)=>s+a.value,0);}
function publicItem(it){return it?Object.assign({},it,{value:itemValue(it),sellPrice:sellPrice(it),
  slotName:it.slot?SLOTS[it.slot].name:null,setName:it.set?SETS[it.set].name:null}):null;}
function publicPlayer(p){
  const d=derived(p);
  const equipment={};for(const k of SLOT_KEYS)equipment[k]=publicItem(p.equipment[k]);
  return {id:p.id,name:p.name,level:p.level,exp:p.exp,expNeed:p.level*100,
    hp:Math.min(p.hp,d.maxHp),maxHp:d.maxHp,atk:d.atk,def:d.def,crit:d.crit,leech:d.leech,
    speed:d.speed,pierce:d.pierce,luck:d.luck,dodge:d.dodge,capacity:d.capacity,
    coins:p.coins,materials:p.materials,materialDefs:MATERIALS,
    kills:p.kills,evacuations:p.evacuations,deaths:p.deaths,raids:p.raids,
    onlineSeconds:p.onlineSeconds,insight:p.insight,
    skills:p.skills.map(id=>PASSIVE_SKILLS.find(s=>s.id===id)).filter(Boolean),
    role:p.role?ROLES[p.role]:null,roles:Object.values(ROLES),title:titleOf(p),rescues:p.rescues||0,
    activeSkills:ACTIVE_SKILLS,equipment,sets:Object.keys(d.sets).map(k=>({id:k,name:SETS[k].name,count:d.sets[k],
      bonus2:SETS[k].bonus2,bonus4:SETS[k].bonus4})),
    inventory:p.inventory.slice(-80).map(publicItem),inRaid:!!raids[p.id]};
}
function leaderboard(){
  const all=Object.values(db.players);
  const fmt=p=>({name:p.name,level:p.level,kills:p.kills,evacuations:p.evacuations,coins:p.coins||0,title:titleOf(p),role:p.role?ROLES[p.role].name:null});
  return {byKills:all.slice().sort((a,b)=>b.kills-a.kills).slice(0,10).map(fmt),
    byLevel:all.slice().sort((a,b)=>b.level-a.level||b.exp-a.exp).slice(0,10).map(fmt),
    byCoins:all.slice().sort((a,b)=>(b.coins||0)-(a.coins||0)).slice(0,10).map(fmt)};
}
function onlineCount(){const s=new Set();for(const c of clients)if(c.playerId)s.add(c.playerId);return s.size;}
function onlineNames(){const s=new Set();for(const c of clients)if(c.playerId&&byId[c.playerId])s.add(byId[c.playerId].name);return [...s];}
function broadcast(type,data){const m='event: '+type+'\ndata: '+JSON.stringify(data)+'\n\n';
  for(const c of clients){try{c.res.write(m);}catch(e){}}}
function systemSay(t){broadcast('chat',{system:true,text:t,time:Date.now()});}
function presence(){broadcast('presence',{count:onlineCount(),names:onlineNames()});}
setInterval(()=>{
  const ids=new Set();for(const c of clients)if(c.playerId)ids.add(c.playerId);
  let changed=false;
  for(const id of ids){const p=byId[id];if(!p)continue;
    p.onlineSeconds+=10;p.lastSeen=Date.now();changed=true;
    const earned=Math.floor(p.onlineSeconds/60);
    if(earned>(p._onlineInsight||0)){const g=earned-(p._onlineInsight||0);
      p._onlineInsight=earned;p.insight+=g;p.insightEarned+=g;
      broadcast('notice',{playerId:id,text:'挂机领悟 +'+g+' 领悟点（当前 '+p.insight+'）'});}}
  if(changed)save();
},10000);

/* ---------------- 场景叙事 ---------------- */
const SCENES = {
  hospital:[
    {name:'门诊大厅',text:['你踩着碎玻璃走进门诊大厅，挂号窗口后垂着一只干枯的手。消毒水味混着腐臭，墙上的叫号屏还在一闪一闪。','大厅的长椅上躺着几具盖着白布的身体，你屏住呼吸从旁边绕过去，鞋底黏上了什么东西。']},
    {name:'药房',text:['药房的铁栅栏被撬开了一半，你侧身钻进去。货架倒了一地，你蹲下来在一堆空药盒里翻找，手指碰到冰凉的玻璃瓶。','你翻开药房的冷藏柜，里面的药早就变质了，但柜子深处好像还藏着没被搜过的东西。']},
    {name:'住院部走廊',text:['走廊的灯管滋滋作响，一明一暗。你贴着墙往前挪，每扇病房门后都可能有东西，呼叫铃偶尔自己响一声。','你推开一间病房的门，床上的人形轮廓一动不动。窗帘被风吹起，你的心跳漏了一拍。']},
    {name:'手术室',text:['手术无影灯还亮着，手术台上血迹干成了黑褐色。你在器械盘里翻找，金属碰撞的声音在空荡的房间里格外响。','你走进手术室，空气里是福尔马林的味道。墙角的柜子里整齐码着手术包，像是末日来临那天一切戛然而止。']},
    {name:'太平间',text:['太平间的冷气早就停了，抽屉一格格半开着。你强忍着恶心拉开最里面一格——末日里，死人身上往往有好东西。','你站在太平间门口，里面传来细微的抓挠声。不知道是老鼠，还是什么别的东西在抽屉里醒了。']},
    {name:'天台停机坪',text:['你爬上天台，风把血腥味吹散了些。远处城市一片死寂，停机坪上还有没来得及起飞的救援直升机残骸。','天台的风很大，你眺望撤离的方向。楼下街道上，尸群像缓慢流动的黑水。']}
  ],
  school:[
    {name:'校门口',text:['锈死的校门半开着，公告栏上还贴着运动会的海报。你翻过倒塌的保安亭，地上散落着书包和水杯。','你走进校园，操场上野草齐腰。升旗台的旗子破成布条，在风里无声地飘。']},
    {name:'教学楼走廊',text:['走廊墙上是褪色的名人名言，你踩过一地试卷往前走。某间教室里传来桌椅拖动的声音，你停下脚步听了很久。','你贴着教室窗户往里看，黑板上还写着没讲完的题。粉笔灰的味道里，混着一丝腐臭。']},
    {name:'教室',text:['你推开教室门，课桌椅东倒西歪。你挨个翻学生的抽屉，零食、文具、还有藏起来的小刀——孩子们的东西，现在能救命。','讲台上放着没批改完的作业，你翻了翻，最后一页的日期停在末日那天。']},
    {name:'图书馆',text:['图书馆里灰尘在光柱中浮动，你在书架间穿行。角落里有人搭过临时营地，睡袋还在，人却不见了。','你踩着倒塌的书架往里走，旧书的霉味呛得你咳嗽——这一声在安静的图书馆里太响了。']},
    {name:'食堂后厨',text:['食堂的蒸笼早就凉透，你撬开储藏室的门，米面油盐的味道扑面而来。末日里，这里就是金矿。','后厨的冷库门虚掩着，里面黑漆漆的。你打着手电往里照，光柱扫过一排排挂钩。']},
    {name:'体育馆',text:['体育馆的穹顶漏了个洞，光从上面斜射下来，照亮了满地的灰尘。器械室的门被什么东西从里面顶住了。','你在看台下找到幸存者留下的涂鸦：别去体育馆，里面有大家伙。字迹很新。']}
  ],
  subway:[
    {name:'站厅层',text:['你走下熄灭的扶梯，站厅里只有应急灯的绿光。闸机一排排敞着，像张开的嘴。','售票机屏幕还亮着，显示着末日那天的末班车时间。你在站厅的商铺里翻找，货架早被搬空了大半。']},
    {name:'站台',text:['站台边缘的黄线已经剥落，你探头往隧道里看，黑得伸手不见五指，只有滴水声一下一下敲在铁轨上。','广告灯箱碎了一地，你踩着玻璃渣沿站台走。隧道深处传来金属摩擦声，不知道是风，还是列车在动。']},
    {name:'隧道',text:['你贴着隧道壁往前摸，手电的光只能照出几米。脚下是积水和电缆，每一步都得小心。','隧道里闷热潮湿，你听见自己的呼吸声。墙上有人用喷漆写着：往前是死路，回头也是。']},
    {name:'废弃列车',text:['一列地铁停在隧道中间，车门半开。你爬进车厢，座位上散落着行李，行李架上还有没被拿走的包。','车厢里横七竖八倒着座椅，你在驾驶室里翻找。控制台上还插着钥匙，仪表盘的灯微微闪烁。']},
    {name:'设备间',text:['你撬开设备间的门，里面是配电柜和工具墙。扳手、电缆、电池——这些在废土上都是硬通货。','设备间里嗡嗡作响，居然还有电。你在工具柜深处摸索，指尖碰到冰凉的金属。']},
    {name:'通风竖井',text:['你顺着检修梯往上爬，竖井里风声呼啸。从这里能看到地面的一线天光，也是撤离的好位置。','竖井的铁梯锈得厉害，你每踩一格都心惊胆战。下面，尸吼声顺着井筒传上来，越来越近。']}
  ],
  chemical:[
    {name:'厂区大门',text:['化工厂的大门上挂着骷髅标志，空气里是刺鼻的酸味。你戴好面罩，跨过倒塌的警示牌走进去。','你站在厂区门口，几个储罐在远处冒着黄烟。风往这边吹，你赶紧绕到上风口。']},
    {name:'原料仓库',text:['仓库里码着一桶桶化工原料，有些已经泄漏，在地上腐蚀出黑色的坑。你小心地绕开，寻找能用的物资。','你翻开仓库的货单，寻找有价值的东西。角落里一桶密封完好的溶剂，在黑市上能换不少钱。']},
    {name:'反应车间',text:['巨大的反应釜静静矗立，管道像血管一样盘绕。你爬上检修平台，俯瞰整个车间，寻找能带走的东西。','车间里弥漫着甜腻的怪味，你的面罩滤芯在报警。这里的东西值钱，但待久了要命。']},
    {name:'实验室',text:['实验室的玻璃器皿碎了一地，你在实验台下找到密封的样本箱。标签上写着危险二字，你犹豫了一下，还是带上了。','你翻看实验记录，最后几页字迹潦草：样本失控了，封锁整个厂区。日期是末日之前。']},
    {name:'污水处理池',text:['处理池的水面泛着油光，偶尔冒起一个气泡。你沿着池边走，水下似乎有什么东西在跟着你的脚步移动。','你站在池边，腐臭和化学味熏得人睁不开眼。池子对面的泵房里，好像有物资箱。']},
    {name:'中央控制室',text:['控制室的大屏幕还亮着，显示着全厂的工艺流程图。你在控制台下找到值班员的储物柜，锁还完好。','你推开控制室的门，椅子上坐着一具穿工装的骸骨，手还搭在紧急停机按钮上。']}
  ],
  port:[
    {name:'码头栈桥',text:['你走上栈桥，海风带着咸腥味。集装箱像积木一样堆叠，吊车静静地垂着吊臂，像一头睡着的巨兽。','码头上散落着货箱和缆绳，你在集装箱的缝隙间穿行，每一步都踩得铁皮咚咚响。']},
    {name:'集装箱迷宫',text:['你钻进集装箱堆成的迷宫，头顶的光被切割成一条条。有些箱门虚掩着，里面黑洞洞的，不知道装的是货还是尸。','你在集装箱上看到有人画的记号，箭头指向深处。不知道是幸存者的路标，还是陷阱。']},
    {name:'海关仓库',text:['海关仓库的卷帘门被撬开，你弯腰钻进去。里面是查扣的货物，成箱的电子产品和衣物，末日里价值连城。','你翻开一个个货箱，寻找能用的东西。仓库深处传来拖拽声，你立刻熄了手电。']},
    {name:'废弃货轮',text:['你爬上搁浅的货轮，甲板倾斜得厉害。船舱里弥漫着机油味，你在船员舱里翻找私人物品。','货轮的货舱深不见底，你打着手电往下照，光柱消失在黑暗里。下面好像有金属反光。']},
    {name:'冷藏集装箱区',text:['冷藏箱的压缩机早就停了，你打开一个，里面的冻肉早就腐烂，臭气冲天。但隔壁箱子装的是罐头。','你挨个敲冷藏箱的门听回声，寻找装满货物的。敲到第三个，里面传来了敲击声——从里面。']},
    {name:'灯塔',text:['你爬上灯塔，整个港口尽收眼底。海面上漂着废弃的船只，远处有烟柱升起，不知道是幸存者还是火灾。','灯塔的旋转灯还完好，如果点亮它，撤离的船就能找到你——当然，尸群也能。']}
  ],
  base:[
    {name:'基地大门',text:['军事基地的铁丝网被冲开一个大口子，哨塔上还架着机枪。你贴着沙袋工事往里摸，地上全是弹壳。','你跨过基地大门，装甲车横在路中间，车门大开。驾驶座上的人还系着安全带，只剩下骨头。']},
    {name:'营房',text:['营房里一排排铁架床，被褥叠得整整齐齐，像是士兵们只是暂时离开。你翻开储物柜，寻找装备。','你在营房墙上看到战斗的痕迹，弹孔密密麻麻。这里发生过激战，最后防线还是被突破了。']},
    {name:'军械库',text:['军械库的防爆门虚掩着，你推开一条缝侧身进去。枪架上大多空了，但角落里还有没被带走的箱子。','你在军械库里屏住呼吸，空气里是枪油的味道。每一个箱子都可能开出能改变命运的武器。']},
    {name:'指挥部',text:['指挥部的地图墙上钉满了标记，红圈一个个画在城市各处。你在指挥官的办公桌抽屉里翻找。','你翻看作战日志，最后一条写着：弹药耗尽，全体撤离，愿上帝保佑。日期之后再无记录。']},
    {name:'训练场',text:['训练场上障碍物林立，你借着掩体往前推进。远处的靶场上，几个身影在无意识地游荡，穿着军装。','你爬上瞭望塔，俯瞰整个基地。尸群在营区里缓慢移动，你规划着搜刮和撤离的路线。']},
    {name:'地下掩体',text:['你找到地下掩体的入口，厚重的防爆门后是向下的楼梯。空气里有柴油发电机的味道——下面可能还有电。','掩体里储备着应急物资，你在货架间穿行。最深处的门上写着：非授权人员禁止入内。']}
  ],
  lab:[
    {name:'伪装入口',text:['地下实验室的入口藏在一栋废弃办公楼里，你推开伪装的书架，露出向下的电梯井。钢缆断了，只能爬检修梯。','你站在电梯井口往下看，深不见底，只有应急灯的红光一层层亮下去，像通往地狱的路。']},
    {name:'消毒走廊',text:['消毒走廊的喷淋头早就干了，你穿过一道道气密门。墙上的标语写着：你现在进入的区域，法律管不到。','走廊两侧是观察窗，窗后是空荡荡的隔离间。有一间的玻璃从里面被砸碎了，碎玻璃散在走廊里。']},
    {name:'样本冷库',text:['冷库里一排排样本柜，标签上是各种编号。你找到一个还亮着指示灯的柜子，里面的样本保存完好。','你翻开冷库的记录，样本的危险等级一栏全是最高级。这些东西拿出去，有人愿意出天价。']},
    {name:'实验区',text:['实验区的培养舱一排排立着，大多已经破裂，营养液干成了胶状。你从一个完好的舱体旁绕过去，里面的东西好像动了一下。','你在实验台上看到解剖到一半的变异体，记录显示它的再生能力极强。你决定离远点。']},
    {name:'数据中心',text:['数据中心的服务器还在运转，指示灯像星星一样闪烁。你拔下几块硬盘——末日之前的研究数据，现在是无价之宝。','你坐在终端前翻看日志，实验从一开始就是失控的。他们早就知道，却还是继续了下去。']},
    {name:'母体巢穴',text:['最深处的巢穴里，墙壁上覆盖着肉质的菌毯，脉搏一样起伏。你听见沉重的呼吸声，从黑暗深处传来。','你站在巢穴边缘，空气里是浓烈的腥甜味。地上散落着探险者的装备——他们没能走出去，你希望自己不是下一个。']}
  ]
};
function sceneFor(r){
  const list=SCENES[r.map.id]||SCENES.hospital;
  const idx=Math.min(list.length-1,Math.floor((r.step-1)/2));
  const sc=list[idx];
  return {name:sc.name,text:pick(sc.text)};
}

/* ---------------- 装备/掉落生成 ---------------- */
function rollQuality(boost,minIdx){
  const weights=QUALITIES.map((q,i)=>Math.max(0.1,q.weight+(i>0?boost*i*0.6:-boost)));
  let total=0;for(let i=minIdx||0;i<weights.length;i++)total+=weights[i];
  let r=Math.random()*total;
  for(let i=minIdx||0;i<QUALITIES.length;i++){r-=weights[i];if(r<=0)return QUALITIES[i];}
  return QUALITIES[QUALITIES.length-1];
}
function rollAffixes(q){
  const count=q.name==='普通'?(chance(0.3)?1:0):q.name==='优秀'?1:q.name==='稀有'?2:q.name==='史诗'?3:4;
  const pool=AFFIXES.slice(),out=[];
  for(let i=0;i<count&&pool.length;i++){
    const a=pool.splice(rnd(0,pool.length-1),1)[0];
    out.push({key:a.key,name:a.name,value:rnd(a.range[0],a.range[1]),unit:a.unit});
  }
  return out;
}
function genEquip(map,player,opts){
  opts=opts||{};
  const boost=map.lootBoost+(player.skills.includes('scav')?14:0)+derived(player).luck+(opts.boost||0);
  const q=rollQuality(boost,opts.minQuality||0);
  const slot=opts.slot||pick(SLOT_KEYS);
  const def=SLOTS[slot];
  const item={id:uid(),type:'equip',slot,name:pick(def.names),
    atk:def.atk[1]?Math.round(rnd(def.atk[0],def.atk[1])*q.mul*(0.7+map.diff*0.3)):0,
    def:def.def[1]?Math.round(rnd(def.def[0],def.def[1])*q.mul*(0.7+map.diff*0.3)):0,
    cap:def.cap?Math.round(rnd(def.cap[0],def.cap[1])*Math.sqrt(q.mul)):0,
    quality:q.name,color:q.color,affixes:rollAffixes(q),enhance:0,weight:def.w};
  if(chance(0.35)){
    const candidates=Object.keys(SETS).filter(k=>SETS[k].slots.includes(slot));
    if(candidates.length)item.set=pick(candidates);
  }
  item.label='【'+q.name+'】'+item.name+(item.set?'·'+SETS[item.set].name:'');
  return item;
}
function genMed(map,player){
  const q=rollQuality(map.lootBoost+derived(player).luck);
  const name=pick(MEDS);
  return {id:uid(),type:'med',name,heal:Math.round(rnd(25,60)*q.mul),
    quality:q.name,color:q.color,affixes:[],weight:0.5,label:'【'+q.name+'】'+name};
}
function genItem(map,player,opts){
  opts=opts||{};
  if(opts.equipOnly)return genEquip(map,player,opts);
  return chance(0.78)?genEquip(map,player,opts):genMed(map,player);
}
function gainExp(p,amount,logs){
  p.exp+=amount;
  while(p.exp>=p.level*100){p.exp-=p.level*100;p.level++;
    p.hp=derived(p).maxHp;
    logs.push('★ 升级！你达到了 '+p.level+' 级，生命回满，新地图与更强装备在等你！');
    systemSay('★ '+p.name+' 升到了 '+p.level+' 级！');}
}
function lootWeight(r){return Math.round(r.loot.reduce((s,it)=>s+(it.weight||1),0)*10)/10;}
function lootValue(r){
  let v=r.loot.reduce((s,it)=>s+itemValue(it),0)+r.lootCoins;
  for(const k of Object.keys(r.lootMaterials))v+=r.lootMaterials[k]*MATERIALS[k].price;
  return Math.round(v);
}
function addRunMaterial(r,key,n,logs){
  r.lootMaterials[key]=(r.lootMaterials[key]||0)+n;
  if(logs)logs.push('🧰 获得材料 '+MATERIALS[key].name+' x'+n+'（本局累计 '+r.lootMaterials[key]+'）');
}
function dropMaterials(r,logs,elite){
  const keys=Object.keys(MATERIALS);
  const main=r.map.mat;
  if(chance(elite?1:0.55))addRunMaterial(r,main,rnd(1,elite?4:2),logs);
  if(r.role==='engineer'&&chance(0.5))addRunMaterial(r,main,1,logs);
  if(chance(0.3))addRunMaterial(r,pick(keys.slice(0,3)),rnd(1,3),logs);
  if(elite&&chance(0.5))addRunMaterial(r,chance(0.5)?'crystal':'gem',1,logs);
}
function describeItem(it){
  const parts=[];
  if(it.atk)parts.push('攻击+'+it.atk);if(it.def)parts.push('防御+'+it.def);
  if(it.cap)parts.push('负重+'+it.cap+'kg');if(it.heal)parts.push('治疗'+it.heal);
  if(it.slot)parts.push(SLOTS[it.slot].name);
  const af=(it.affixes||[]).map(a=>a.name+'+'+a.value+a.unit).join('、');
  return it.label+'（'+parts.join('，')+(af?'；极品属性：'+af:'')+'；价值约 '+itemValue(it)+' 币）';
}

/* ---------------- 昼夜 / 生存状态 ---------------- */
const PHASES=[
  {name:'清晨',icon:'🌅',hpMul:1,atkMul:1,lootBoost:0,alertMul:1,desc:'天刚亮，尸群活动迟缓'},
  {name:'白天',icon:'☀️',hpMul:1,atkMul:1,lootBoost:0,alertMul:1,desc:'光线充足，搜刮的好时候'},
  {name:'黄昏',icon:'🌇',hpMul:1.15,atkMul:1.1,lootBoost:4,alertMul:1.3,desc:'天色渐暗，尸吼声开始密集'},
  {name:'夜晚',icon:'🌙',hpMul:1.35,atkMul:1.3,lootBoost:9,alertMul:1.7,desc:'夜幕降临，僵尸狂暴了，但好东西也更容易出'},
  {name:'深夜',icon:'🌌',hpMul:1.6,atkMul:1.5,lootBoost:15,alertMul:2.2,desc:'深夜尸潮涌动，撤离难上加难，掉落也最肥'},
  {name:'黎明',icon:'🌄',hpMul:1.1,atkMul:1.05,lootBoost:3,alertMul:0.8,desc:'天边泛白，尸群开始退散'}
];
function phaseOf(r){return PHASES[Math.floor(r.step/4)%PHASES.length];}
const FOODS=[
  {name:'牛肉罐头',hunger:45,thirst:5,heal:10},{name:'压缩饼干',hunger:35,thirst:-5,heal:0},
  {name:'矿泉水',hunger:0,thirst:50,heal:0},{name:'能量饮料',hunger:10,thirst:30,heal:5},
  {name:'巧克力',hunger:20,thirst:0,heal:8},{name:'自热米饭',hunger:60,thirst:10,heal:15}
];
function genFood(){
  const f=pick(FOODS);
  return {id:uid(),type:'food',name:f.name,hunger:f.hunger,thirst:f.thirst,heal:f.heal,
    quality:'普通',color:'#c9a86a',affixes:[],weight:0.6,label:'🍞'+f.name};
}
function survivalTick(p,r,logs,hungerCost,thirstCost){
  r.hunger=clamp(r.hunger-hungerCost,0,100);
  r.thirst=clamp(r.thirst-thirstCost,0,100);
  if(r.hunger<30)logs.push('🍞 肚子咕咕叫，饥饿让你手脚发软（攻击下降，吃点东西吧）');
  if(r.thirst<30)logs.push('💧 喉咙干得冒烟，口渴让你头晕眼花（防御下降，找水喝）');
  if(r.hunger<=0||r.thirst<=0){
    const dmg=rnd(3,7);r.hp-=dmg;
    logs.push('⚠️ '+(r.hunger<=0?'饿':'渴')+'得眼前发黑，生命 -'+dmg);
  }
  if(r.infection>=50){
    const dmg=rnd(2,6);r.hp-=dmg;
    logs.push('🦠 感染在扩散，伤口发黑发烫，生命 -'+dmg+'（抗生素/解毒剂能压制）');
  }
  return r.hp<=0;
}
function survivalFactor(r){
  let atkMul=1,defMul=1;
  if(r.hunger<30)atkMul-=0.2; if(r.hunger<10)atkMul-=0.15;
  if(r.thirst<30)defMul-=0.2; if(r.thirst<10)defMul-=0.15;
  if(r.infection>=70)atkMul-=0.15;
  return {atkMul,defMul};
}

/* ---------------- 怪物生成 ---------------- */
function spawnZombie(r,forceType,elite){
  const m=r.map,ph=phaseOf(r);
  const boss=!!m.boss&&!forceType&&chance(0.1+r.alert/600);
  const type=boss?'tank':(forceType||pick(m.types));
  const t=MONSTER_TYPES[type];
  const stepMul=1+r.step*0.035;
  const hp=Math.round(rnd(m.hp[0],m.hp[1])*t.hpMul*ph.hpMul*stepMul*(boss?2.4:elite?1.7:1));
  return {name:boss?m.boss:(elite?'精英·':'')+pick(ZOMBIE_NAMES[type]),
    type,typeName:t.name,typeDesc:t.desc,hp,maxHp:hp,
    atk:Math.round(rnd(m.atk[0],m.atk[1])*t.atkMul*ph.atkMul*(boss?1.5:elite?1.3:1)),
    def:Math.round(rnd(0,m.diff*3)*(type==='tank'?2.2:1)),
    shield:type==='tank'?Math.round(hp*0.25):0,
    weakness:pick(['head','legs','core']),boss:!!boss,elite:!!elite,
    phase:1,turns:0,adds:0,charging:false,stun:0,bleed:0,armorBreak:0};
}

/* ---------------- v3: 定位/任务/救人/提醒 ---------------- */
const NPCS={hospital:{name:'护士小林',job:'医院护士'},school:{name:'学生阿哲',job:'被困学生'},
 subway:{name:'列车员老周',job:'地铁列车员'},chemical:{name:'研究员沈博士',job:'化工研究员'},
 port:{name:'船员大刘',job:'受伤船员'},base:{name:'通讯兵小赵',job:'基地通讯兵'},
 lab:{name:'实验员小陈',job:'实验室助理'}};
function medCount(p,r){let n=p.inventory.filter(i=>i.type==='med').length;
  if(r)n+=r.loot.filter(i=>i.type==='med').length;return n;}
function warningsFor(p,r){
  const w=[];if(!r)return w;
  const hpPct=r.maxHp?r.hp/r.maxHp:1;
  if(hpPct<0.3)w.push({type:'lowHp',text:'⚠️ 血量危险（'+Math.max(0,Math.round(r.hp))+'/'+r.maxHp+'）！立刻用药品，别硬撑！'});
  else if(hpPct<0.5)w.push({type:'midHp',text:'🩹 血量过半了，注意及时用药。'});
  const mc=medCount(p,r);
  if(mc<2)w.push({type:'lowMed',text:'💊 药品不足：只剩 '+mc+' 个药品（少于2个）！搜刮宝箱、找神秘商人或撤离回商店补给。'});
  if(r.hunger<25)w.push({type:'hunger',text:'🍞 饥饿严重，吃点东西恢复状态。'});
  if(r.thirst<25)w.push({type:'thirst',text:'💧 口渴严重，喝水恢复状态。'});
  if(r.infection>=50)w.push({type:'infection',text:'🦠 感染严重（'+Math.round(r.infection)+'%），用抗生素/解毒剂压制！'});
  return w;
}
function missionView(r){return r.mission?Object.assign({},r.mission):null;}
function checkMission(p,r,logs){
  if(!r.mission||r.mission.done)return;
  const m=r.mission;
  if(m.type==='collect'){
    m.progress=Math.min(m.target,r.lootMaterials[m.material]||0);
    if(m.progress>=m.target){m.done=true;logs.push('✅ 撤离任务完成【'+m.name+'】！样本已收集齐，可以呼叫直升机撤离了。');}
  }else if(m.type==='rescue'){
    if(r.companion||r.rescuedThisRun){m.progress=1;m.done=true;
      logs.push('✅ 撤离任务完成【'+m.name+'】！带着幸存者一起撤离！');}
  }else if(m.type==='item'){
    if(r.step>=5||(r.step>=3&&chance(0.65))){
      m.progress=1;m.done=true;
      const it={id:uid(),type:'mission',name:m.itemName,quality:'史诗',color:'#a05fd6',affixes:[],weight:2,
        label:'🎯【任务物品】'+m.itemName};
      r.loot.push(it);
      logs.push('🎯 你在角落的封存柜里找到了【'+m.itemName+'】！撤离任务【'+m.name+'】完成——但这东西很显眼，背包价值涨了，撤离会更难。');
    }
  }
}
function startDialogue(p,r,logs){
  const npc=NPCS[r.map.id]||NPCS.hospital;
  r.dialogue={npc:npc.name,job:npc.job,stage:0,
    text:'废墟后传来压抑的哭声。你拨开碎石，看见'+npc.name+'（'+npc.job+'）蜷在角落，腿上缠着渗血的布条。看见你，他眼睛一下亮了：「别开枪！我是活人！求你……别丢下我，我知道这附近哪里有物资，也知道直升机撤离点怎么走。」',
    choices:[{id:'ask',text:'「你是谁？这里发生了什么？」'},{id:'help',text:'「别怕，我来救你。」'},{id:'rob',text:'搜走他的物资离开'}]};
  logs.push('🆘 你遇到了幸存者【'+npc.name+'】，触发救人剧情！');
}
function resolveDialogue(p,choiceId){
  const r=raids[p.id];
  if(!r||!r.dialogue)return {error:'没有进行中的对话'};
  if(r.enemy)return {error:'先打退僵尸再说话！'};
  const d=r.dialogue,logs=[];
  const endRescue=(reward)=>{
    r.companion={name:d.npc,job:d.job};r.rescuedThisRun=true;r.dialogue=null;
    logs.push('🤝 '+d.npc+' 跟上了你：「谢谢你……我这条命是你的了。撤离时我帮你盯着后面！」');
    logs.push('👥 同伴加入：撤离尸潮时他会帮忙，成功撤离有额外奖励。');
    if(reward){const it=genItem(r.map,p,{boost:15,minQuality:1});r.loot.push(it);
      logs.push('🎁 '+d.npc+' 掏出藏着的物资：'+describeItem(it));}
    checkMission(p,r,logs);
    if(chance(0.65)){r.enemy=spawnZombie(r,null,chance(0.4));
      logs.push('🧟 话音未落，尸吼炸响——'+r.enemy.name+' 循着人声扑了过来！保护好'+d.npc+'！');}
  };
  if(d.stage===0){
    if(choiceId==='ask'){d.stage=1;
      d.text=d.npc+' 抹了把脸：「尸潮来的时候我躲在这里，已经两天没吃东西了。我的同伴都……」他哽咽了一下，又强打精神，「你带我走，我把藏物资的地方告诉你，直升机来的时候我还能帮你守撤离点。求你了。」';
      d.choices=[{id:'escort',text:'「跟紧我，咱们一起撤出去。」'},{id:'give',text:'给他药品/食物，先处理伤口'},{id:'leave',text:'「对不起，我带不了你。」'}];
      logs.push('💬 你听完了'+d.npc+'的遭遇。');
    }else if(choiceId==='help'){d.stage=1;
      d.text=d.npc+' 眼泪一下涌出来：「真的吗？谢谢……谢谢你！我腿受伤了走不快，但我能帮你看路、守撤离点。我的物资藏在附近，都给你！」';
      d.choices=[{id:'give',text:'给他药品/食物处理伤口，再一起走'},{id:'escort',text:'扶起他，立刻出发'},{id:'leave',text:'改主意，离开'}];
      logs.push('💬 你安抚了'+d.npc+'。');
    }else if(choiceId==='rob'){
      r.dialogue=null;r.lootCoins+=rnd(40,100);r.infection=clamp(r.infection+5,0,100);
      logs.push('你搜走'+d.npc+'的物资转身离开，身后的哭喊声渐渐远了。废土不相信眼泪，但你心里有点堵。');
      if(r.mission&&r.mission.type==='rescue'&&!r.mission.done)
        logs.push('⚠️ 撤离任务【'+r.mission.name+'】还没完成——他还活着，继续探索还能回去救他。');
    }else return {error:'未知对话选项'};
  }else{
    if(choiceId==='escort'){logs.push('你把'+d.npc+'扶起来，他咬着牙跟上你的脚步。');endRescue(true);}
    else if(choiceId==='give'){
      let idx=r.loot.findIndex(i=>i.type==='med'||i.type==='food');let fromInv=false;
      if(idx<0){idx=p.inventory.findIndex(i=>i.type==='med'||i.type==='food');fromInv=true;}
      if(idx>=0){const it=fromInv?p.inventory.splice(idx,1)[0]:r.loot.splice(idx,1)[0];
        logs.push('你把'+it.label+'递给'+d.npc+'，帮他处理好伤口。他脸色好了很多。');}
      else if(p.coins>=50){p.coins-=50;logs.push('你没有药品食物，塞给他50币和半瓶水，他感激地点头。');}
      else logs.push('你摸遍口袋没有药品食物，只能撕下布条帮他重新包扎。');
      endRescue(true);
    }else if(choiceId==='leave'){
      r.dialogue=null;
      logs.push('你转身离开。'+d.npc+' 没有喊，只是把头埋进了膝盖。');
      if(r.mission&&r.mission.type==='rescue'&&!r.mission.done)
        logs.push('⚠️ 撤离任务【'+r.mission.name+'】未完成，继续探索还能回去救他。');
    }else return {error:'未知对话选项'};
  }
  save();
  return {logs,raid:raidView(p),player:publicPlayer(p)};
}
function chooseRole(p,body){
  if(raids[p.id])return {error:'局内不能切换定位，撤离回大厅再换'};
  const role=ROLES[body.role];
  if(!role)return {error:'未知定位'};
  if(p.role===role.id)return {error:'你已经是'+role.name+'了'};
  let cost=0;
  if(p.role){cost=200;if(p.coins<cost)return {error:'切换定位需要200废土币，你只有'+p.coins};}
  p.coins-=cost;p.role=role.id;save();
  systemSay('🎖️ '+p.name+' 选择了定位【'+role.icon+role.name+'】！');
  return {logs:['🎖️ 定位已设为【'+role.icon+role.name+'】：'+role.desc+'。专属技能【'+role.skill.name+'】：'+role.skill.desc+(cost?'（切换花费200币）':'（首次选择免费）')],
    player:publicPlayer(p)};
}

function raidView(p){
  const r=raids[p.id];if(!r)return null;
  const ph=phaseOf(r),d=derived(p);
  const value=lootValue(r),weight=lootWeight(r);
  const evac=evacInfo(p,r);
  return {map:r.map.name,mapId:r.map.id,scene:r.scene||null,step:r.step,
    hp:Math.max(0,r.hp),maxHp:r.maxHp,energy:r.energy,combo:r.combo,
    hunger:Math.round(r.hunger),thirst:Math.round(r.thirst),infection:Math.round(r.infection),
    stamina:Math.round(r.stamina),alert:Math.round(r.alert),
    phase:{name:ph.name,icon:ph.icon,desc:ph.desc,night:ph.name==='夜晚'||ph.name==='深夜'},
    loot:r.loot.map(publicItem),lootCoins:r.lootCoins,lootMaterials:r.lootMaterials,
    lootValue:value,lootWeight:weight,capacity:d.capacity,overweight:weight>d.capacity,
    kills:r.kills,cooldowns:r.cooldowns,evac:evac,evacuating:r.evacuating||null,
    mission:missionView(r),companion:r.companion||null,
    dialogue:r.dialogue?{npc:r.dialogue.npc,job:r.dialogue.job,stage:r.dialogue.stage,text:r.dialogue.text,choices:r.dialogue.choices}:null,
    warnings:warningsFor(p,r),medCount:medCount(p,r),lowHp:r.hp<r.maxHp*0.3,
    event:r.event?{id:r.event.id,title:r.event.title,text:r.event.text,
      choices:r.event.choices.map(c=>({id:c.id,text:c.text}))}:null,
    enemy:r.enemy?{name:r.enemy.name,typeName:r.enemy.typeName,typeDesc:r.enemy.typeDesc,
      hp:Math.max(0,r.enemy.hp),maxHp:r.enemy.maxHp,atk:r.enemy.atk,def:r.enemy.def,
      shield:r.enemy.shield,weakness:r.enemy.weakness,boss:r.enemy.boss,elite:r.enemy.elite,
      adds:r.enemy.adds,charging:r.enemy.charging,stun:r.enemy.stun,bleed:r.enemy.bleed,
      armorBreak:r.enemy.armorBreak,phase:r.enemy.phase}:null};
}
function evacInfo(p,r){
  const value=lootValue(r),weight=lootWeight(r),cap=derived(p).capacity,ph=phaseOf(r);
  const cond=r.map.evac;
  let turns=1+Math.floor(value/900)+(cond.extraTurns||0);
  if(weight>cap)turns+=1;
  turns=clamp(turns,1,5);
  let ambush=0.08+r.alert/400+value/12000;
  if(ph.name==='夜晚')ambush+=0.12; if(ph.name==='深夜')ambush+=0.22;
  if(weight>cap)ambush+=0.1;
  ambush=clamp(ambush,0.05,0.75);
  const success=Math.round(Math.pow(1-ambush,turns)*100);
  return {value,weight,capacity:cap,overweight:weight>cap,turnsNeeded:turns,
    ambushChance:Math.round(ambush*100),successEstimate:success,alert:Math.round(r.alert),
    condition:cond.name,fee:cond.fee||0,tribute:!!cond.tribute,needStep:cond.needStep||0,
    difficulty:value<400?'轻松':value<1200?'有点刺激':value<2500?'危险':'九死一生',
    heliWaves:clamp(turns,2,5),missionDone:!!(r.mission&&r.mission.done),
    missionName:r.mission?r.mission.name:null};
}
function startRaid(p,mapId){
  if(raids[p.id])return {error:'你已经在局内了，先撤离或战死再说'};
  const map=MAPS[mapId]||MAPS.hospital;
  if(p.level<map.unlock)return {error:map.name+' 需要 '+map.unlock+' 级才能进入（你现在 '+p.level+' 级）'};
  const d=derived(p);p.raids++;
  raids[p.id]={map,step:0,scene:'出发点',hp:d.maxHp,maxHp:d.maxHp,loot:[],lootCoins:0,
    lootMaterials:{},kills:0,enemy:null,event:null,energy:30,combo:0,cooldowns:{},
    hunger:100,thirst:100,infection:0,stamina:100,alert:0,poison:0,evacuating:null,ambushed:false,
    mission:map.mission?Object.assign({},map.mission,{progress:0,done:false}):null,role:p.role,
    companion:null,dialogue:null,rescuedThisRun:false,rescueOffered:false};
  save();
  const sc=SCENES[map.id][0];
  return {logs:['🌅 清晨，你背上背包，踏入【'+map.name+'】。'+map.desc+'。',
    '📍 '+sc.name+'：'+pick(sc.text),
    '规则：搜刮带走战利品，死了本局全掉。背包越值钱，撤离越难——贪还是走，你自己掂量。',
    '🎯 本局撤离任务【'+(map.mission?map.mission.name:'无')+'】：'+(map.mission?map.mission.desc:'')+'。完成任务后呼叫直升机，坚守尸潮等直升机到达才能撤离。撤离条件：'+map.evac.name+'。'],
    raid:raidView(p),player:publicPlayer(p)};
}
function die(p,logs){
  const r=raids[p.id];const lost=r?r.loot.length:0;const val=r?lootValue(r):0;
  logs.push('💀 你倒在了'+(r?r.map.name:'废墟')+'……本局 '+lost+' 件战利品（价值约 '+val+' 币）全部掉落，尸群分食了你的背包。');
  systemSay('💀 '+p.name+' 死在了'+(r?r.map.name:'废墟')+'，价值 '+val+' 币的战利品全掉光了。');
  delete raids[p.id];p.deaths++;
  p.hp=Math.round(derived(p).maxHp*0.5);save();
  broadcast('leaderboard',leaderboard());
  return {logs,raid:null,player:publicPlayer(p),dead:true};
}

/* ---------------- 战斗 ---------------- */
function playerStrike(p,r,logs,mult,aim,opts){
  opts=opts||{};
  const d=derived(p),e=r.enemy,sf=survivalFactor(r);
  aim=aim||'core';
  let acc=100,critBonus=0,dmgMul=mult;
  if(aim==='head'){acc=85;critBonus=25;dmgMul*=1.2;}
  if(aim==='legs'){acc=96;dmgMul*=0.8;}
  if(e.type==='fast'&&chance(0.15)){logs.push('💨 '+e.name+' 身形一闪，你这一击落空了！');r.combo=0;return false;}
  if(!chance(acc/100)){logs.push('💨 你瞄准'+(aim==='head'?'头部':'要害')+'的一击擦着 '+e.name+' 过去了，没打中！');r.combo=0;return false;}
  const weakHit=aim===e.weakness;
  let dmg=Math.max(1,Math.round(d.atk*dmgMul*sf.atkMul*(0.85+Math.random()*0.4)*(1+r.combo*0.02))
    -Math.round(Math.max(0,e.def-(e.armorBreak>0?Math.round(e.def*0.6):0))*(1-d.pierce/100)));
  let crit=false;
  if(chance((d.crit+critBonus+(weakHit?20:0))/100)){crit=true;
    dmg=Math.round(dmg*(p.skills.includes('headshot')?2.2:1.8));}
  if(weakHit)dmg=Math.round(dmg*1.35);
  if(p.skills.includes('berserk')&&r.hp<r.maxHp*0.35)dmg=Math.round(dmg*1.5);
  if(p.skills.includes('exec')&&e.hp<e.maxHp*0.25)dmg=Math.round(dmg*1.6);
  if(e.shield>0){const absorbed=Math.min(e.shield,dmg);e.shield-=absorbed;dmg-=absorbed;
    logs.push('🛡️ '+e.name+' 的肉盾吸收了 '+absorbed+' 点伤害'+(e.shield<=0?'，肉盾被打碎了！':'（剩余护盾 '+e.shield+'）'));}
  e.hp-=dmg;r.combo++;
  const aimName=aim==='head'?'爆头':aim==='legs'?'扫腿':'重击躯干';
  logs.push((crit?'💥 暴击！':weakHit?'🎯 命中弱点！':'⚔️ ')+aimName+'造成 '+dmg+' 点伤害'+
    (r.combo>=3?'（'+r.combo+' 连击！）':'')+'，'+e.name+' 剩余生命 '+Math.max(0,e.hp));
  if(aim==='legs'&&chance(0.4)){e.stun=Math.max(e.stun,1);logs.push('🦵 你扫断了它的腿，它踉跄着一时动弹不得！');}
  if(opts.bleed&&chance(0.6)){e.bleed=3;logs.push('🩸 伤口撕裂，'+e.name+' 开始流血。');}
  if(d.leech>0&&dmg>0){const heal=Math.max(1,Math.round(dmg*d.leech/100));
    r.hp=clamp(r.hp+heal,0,r.maxHp);logs.push('🩸 吸血恢复 '+heal+' 点生命');}
  r.energy=clamp(r.energy+8,0,100);
  const w=p.equipment.weapon;
  if(w&&/枪|喷射器|电锯/.test(w.name)){r.alert+=6;
    if(chance(0.4))logs.push('🔊 枪声/轰鸣在废墟里回荡，远处的尸群被惊动了，警戒度上升！');}
  if(e.boss)bossPhaseCheck(p,r,logs);
  return e.hp<=0;
}
function bossPhaseCheck(p,r,logs){
  const e=r.enemy;if(!e||!e.boss)return;
  const ratio=e.hp/e.maxHp;
  if(ratio<0.66&&e.phase===1){e.phase=2;e.atk=Math.round(e.atk*1.25);e.stun=0;e.bleed=0;
    logs.push('👹 '+e.name+' 狂怒了！它撕开身上的束缚，攻击大幅提升，负面状态被清除！');
    systemSay('👹 '+p.name+' 把 '+e.name+' 打进了狂怒阶段！');}
  else if(ratio<0.33&&e.phase===2){e.phase=3;e.atk=Math.round(e.atk*1.2);e.adds+=2;
    e.shield+=Math.round(e.maxHp*0.15);
    logs.push('👹 '+e.name+' 濒死暴走！它召唤了 2 只小僵尸护驾，还长出了一层肉盾！');}
}
function killEnemy(p,r,logs){
  const e=r.enemy;r.enemy=null;r.kills++;p.kills++;r.combo=0;
  const exp=Math.round(rnd(18,35)*r.map.expMul*(e.boss?5:e.elite?2.5:1));
  logs.push('☠️ 击杀 '+e.name+'！本局击杀 '+r.kills+'，总击杀 '+p.kills+'，经验 +'+exp);
  gainExp(p,exp,logs);
  if(p.kills%10===0){p.insight++;logs.push('💡 击杀里程碑：领悟点 +1（当前 '+p.insight+'）');}
  const coins=Math.round(rnd(8,30)*r.map.diff*(e.boss?8:e.elite?3:1));
  r.lootCoins+=coins;logs.push('🪙 从尸体上搜出废土币 +'+coins+'（本局累计 '+r.lootCoins+'）');
  dropMaterials(r,logs,e.boss||e.elite);
  const dropChance=e.boss?1:e.elite?0.85:0.32;
  if(chance(dropChance)){
    const item=genItem(r.map,p,{equipOnly:e.boss||e.elite,
      minQuality:e.boss?2:0,boost:(e.boss?25:e.elite?15:0)+phaseOf(r).lootBoost});
    r.loot.push(item);
    logs.push('🎁 掉落 '+describeItem(item));
    if(item.quality==='传说')systemSay('🌟 '+p.name+' 击杀 '+e.name+' 爆出传说装备 '+item.label+'！背包价值飙升，他还能撤出来吗？');
    else if(e.boss)systemSay('👑 '+p.name+' 击杀了 '+e.name+'，爆出 '+item.label+'！');
  }
  if(chance(0.25)){const f=genFood();r.loot.push(f);logs.push('🍞 还搜到食物：'+f.name);}
  r.alert+=e.boss?15:3;
  if(r.evacuating&&r.evacuating.waveActive){
    r.evacuating.waveActive=false;r.evacuating.wavesCleared++;
    logs.push('🚁 尸潮第 '+r.evacuating.wavesCleared+'/'+r.evacuating.wavesNeeded+' 波被打退！'+
      (r.evacuating.wavesCleared>=r.evacuating.wavesNeeded?'直升机已经悬停在头顶，点「登机撤离」！':'直升机还在路上，继续坚守，点「坚守尸潮」迎接下一波。'));
    if(r.companion)logs.push('🤝 '+r.companion.name+' 在旁边帮你压阵：「撑住，直升机快到了！」');
  }
  save();
}
function enemyTurn(p,r,logs,defending){
  const e=r.enemy;if(!e)return false;
  const d=derived(p),sf=survivalFactor(r);
  e.turns++;
  if(e.bleed>0){const bd=Math.max(2,Math.round(e.maxHp*0.03));e.hp-=bd;e.bleed--;
    logs.push('🩸 '+e.name+' 流血 -'+bd+'（剩余 '+Math.max(0,e.hp)+'）');
    if(e.hp<=0){killEnemy(p,r,logs);return false;}}
  if(e.armorBreak>0)e.armorBreak--;
  if(e.stun>0){e.stun--;logs.push('💫 '+e.name+' 被打懵了，这一回合动弹不得！');return false;}
  if(e.type==='exploder'&&e.charging){
    const dmg=Math.max(1,Math.round(e.atk*3.2*(defending?0.35:1))-Math.round(d.def*0.5));
    r.hp-=dmg;r.alert+=12;
    logs.push('💥 '+e.name+' 膨胀到极限，轰然自爆！'+(defending?'你举盾格挡，':'你被炸个正着，')+'受到 '+dmg+' 点伤害（剩余 '+Math.max(0,r.hp)+'），爆炸声引来了更多僵尸！');
    r.enemy=null;r.kills++;p.kills++;
    return r.hp<=0;
  }
  if(e.type==='exploder'&&e.hp<e.maxHp*0.4&&!e.charging){
    e.charging=true;
    logs.push('⚠️ '+e.name+' 的肚子开始急剧膨胀，皮肤下泛着红光——它要自爆了！下一回合要么打死它，要么防御减伤！');
    return false;
  }
  if(e.type==='summoner'&&e.turns%3===0&&e.adds<3){
    e.adds++;logs.push('🧟🧟 '+e.name+' 仰头发出尸吼，一只小僵尸从阴影里爬出来助战！（小僵尸 x'+e.adds+'）');
  }
  const hits=e.type==='fast'&&chance(0.4)?2:1;
  for(let i=0;i<hits;i++){
    if(chance(d.dodge/100)){logs.push('👻 你侧身闪开，'+e.name+' 扑了个空！');continue;}
    let defEff=Math.round(d.def*sf.defMul);
    if(e.type==='spitter')defEff=Math.round(defEff*0.35);
    let dmg=Math.max(1,Math.round(e.atk*(0.8+Math.random()*0.5))-defEff);
    if(defending)dmg=Math.max(1,Math.round(dmg*0.4));
    r.hp-=dmg;r.energy=clamp(r.energy+10,0,100);r.combo=0;
    logs.push('🧟 '+e.name+(e.type==='spitter'?' 喷出一口酸液':' 撕咬你')+(defending?'（被格挡减伤）':'')+
      '，造成 '+dmg+' 点伤害，你剩余生命 '+Math.max(0,r.hp)+'/'+r.maxHp);
    if(chance(0.35)){r.infection=clamp(r.infection+Math.round(rnd(4,10)*(p.role==='medic'?0.5:1)),0,100);
      logs.push('🦠 伤口被尸毒污染，感染值升至 '+Math.round(r.infection)+'%');}
    if(e.type==='poison'&&!d.poisonImmune){r.poison=3;
      logs.push('☠️ 毒液渗进伤口，你中毒了！接下来几回合持续掉血。');}
    else if(e.type==='poison'&&d.poisonImmune)logs.push('🧬 生化套装免疫了毒液！');
    if(r.hp<=0)return true;
  }
  if(e.adds>0){
    const dmg=Math.max(1,e.adds*rnd(3,7)-Math.round(d.def*0.5));
    r.hp-=dmg;logs.push('🧟 小僵尸们围上来撕咬，造成 '+dmg+' 点伤害（剩余 '+Math.max(0,r.hp)+'）');
    if(r.hp<=0)return true;
  }
  if(r.poison>0){const pd=rnd(4,9);r.hp-=pd;r.poison--;
    logs.push('☠️ 毒性发作，生命 -'+pd+'（剩余 '+Math.max(0,r.hp)+'）');
    if(r.hp<=0)return true;}
  return false;
}
function combat(p,body){
  const r=raids[p.id];
  if(!r||!r.enemy)return {error:'没有敌人，先搜刮探索'};
  if(r.event)return {error:'先处理眼前的突发事件'};
  if(r.dialogue)return {error:'先完成与幸存者的对话'};
  const action=body.action||'attack',aim=body.aim||'core';
  const logs=[];const d=derived(p);
  for(const k of Object.keys(r.cooldowns))if(r.cooldowns[k]>0)r.cooldowns[k]--;
  let killed=false,defending=false;
  if(action==='attack'){
    killed=playerStrike(p,r,logs,1,aim,{bleed:true});
    if(!killed&&chance(d.speed/200)){logs.push('⚡ 攻速触发，追加一击！');killed=playerStrike(p,r,logs,0.8,aim,{});}
    if(!killed&&p.skills.includes('gale')&&chance(0.3)){logs.push('🌪️ 疾风连斩！');killed=playerStrike(p,r,logs,0.9,aim,{});}
  }else if(action==='skill'){
    const sk=ACTIVE_SKILLS.find(s=>s.id===body.skill);
    if(!sk)return {error:'未知技能'};
    if(r.energy<sk.cost)return {error:'能量不足：'+sk.name+' 需要 '+sk.cost+'，你只有 '+r.energy+'（普攻和挨打攒能量，防御攒得更快）'};
    if((r.cooldowns[sk.id]||0)>0)return {error:sk.name+' 冷却中，还剩 '+r.cooldowns[sk.id]+' 回合'};
    if(r.stamina<15)return {error:'体力不足，防御或吃点东西恢复体力'};
    r.energy-=sk.cost;r.stamina-=15;r.cooldowns[sk.id]=sk.cd;
    logs.push('🔥 你释放【'+sk.name+'】！');
    if(sk.id==='heavy'){killed=playerStrike(p,r,logs,1.8,aim,{});
      if(!killed&&r.enemy&&chance(0.5)){r.enemy.stun=1;logs.push('💫 重击把 '+r.enemy.name+' 砸懵了！');}}
    else if(sk.id==='combo3'){for(let i=0;i<3&&!killed;i++)killed=playerStrike(p,r,logs,0.7,aim,{bleed:i===2});}
    else if(sk.id==='drain'){const before=r.enemy.hp;killed=playerStrike(p,r,logs,1.1,aim,{});
      const dealt=before-Math.max(0,r.enemy?r.enemy.hp:0);
      const heal=Math.round(dealt*0.6);r.hp=clamp(r.hp+heal,0,r.maxHp);r.poison=0;
      r.infection=clamp(r.infection-15,0,100);
      logs.push('🩸 生命汲取回复 '+heal+' 点生命，毒素被排出，感染减轻。');}
    else if(sk.id==='shock'){r.alert+=8;killed=playerStrike(p,r,logs,1.4,aim,{});
      if(!killed&&r.enemy){r.enemy.armorBreak=3;
        logs.push('🔨 震荡波震碎了 '+r.enemy.name+' 的防御（破甲3回合），巨响也惊动了尸群！');
        if(chance(0.4)){r.enemy.stun=1;logs.push('💫 它被震得站不稳！');}}}
  }else if(action==='role'){
    const role=p.role?ROLES[p.role]:null;
    if(!role)return {error:'还没选定位，回大厅先选一个定位（突击手/医疗兵/侦察兵/重装坦克/工程师/拾荒者）'};
    const sk=role.skill;
    if(r.energy<sk.cost)return {error:'能量不足：定位技能【'+sk.name+'】需要 '+sk.cost+'，你只有 '+r.energy};
    if((r.cooldowns[sk.id]||0)>0)return {error:'定位技能【'+sk.name+'】冷却中，还剩 '+r.cooldowns[sk.id]+' 回合'};
    r.energy-=sk.cost;r.cooldowns[sk.id]=sk.cd;
    logs.push('🎖️ '+role.icon+role.name+'专属技能【'+sk.name+'】！');
    if(sk.id==='burst'){const before=r.enemy.hp;killed=playerStrike(p,r,logs,2.2,'head',{});
      if(!killed&&r.enemy&&r.enemy.hp===before)killed=playerStrike(p,r,logs,1.6,aim,{});}
    else if(sk.id==='heal'){const heal=Math.round(r.maxHp*0.35);r.hp=clamp(r.hp+heal,0,r.maxHp);
      r.poison=0;r.infection=clamp(r.infection-30,0,100);
      logs.push('⛑️ 战地治疗恢复 '+heal+' 点生命，毒素清除，感染减轻。（'+r.hp+'/'+r.maxHp+'）');}
    else if(sk.id==='smoke'){r.enemy.stun=Math.max(r.enemy.stun,1);r.stamina=100;
      logs.push('💨 烟雾弹炸开，'+r.enemy.name+' 失去目标，体力回满！');}
    else if(sk.id==='shieldwall'){killed=playerStrike(p,r,logs,1.3,aim,{});
      const heal=Math.round(r.maxHp*0.15);r.hp=clamp(r.hp+heal,0,r.maxHp);
      if(!killed&&r.enemy)r.enemy.stun=Math.max(r.enemy.stun,1);
      logs.push('🛡️ 盾墙冲撞恢复 '+heal+' 点生命，敌人被撞懵了！');}
    else if(sk.id==='taser'){killed=playerStrike(p,r,logs,1.5,aim,{});
      if(!killed&&r.enemy){r.enemy.armorBreak=3;if(chance(0.5))r.enemy.stun=1;
        logs.push('⚡ 电击陷阱触发，'+r.enemy.name+' 防御被击穿！');}}
    else if(sk.id==='distract'){killed=playerStrike(p,r,logs,0.9,aim,{});
      const stolen=rnd(30,90);r.lootCoins+=stolen;
      if(!killed&&r.enemy)r.enemy.stun=Math.max(r.enemy.stun,1);
      logs.push('🎒 声东击西得手，顺走废土币 +'+stolen+'，敌人被引开！');}
  }else if(action==='defend'){
    defending=true;r.energy=clamp(r.energy+25,0,100);r.stamina=clamp(r.stamina+20,0,100);
    logs.push('🛡️ 你架起防御姿态，观察 '+r.enemy.name+' 的动作（本回合减伤60%，能量+25，体力恢复）');
  }else return {error:'未知战斗动作'};
  if(survivalTick(p,r,logs,2,3))return die(p,logs);
  if(killed){killEnemy(p,r,logs);checkMission(p,r,logs);save();
    return {logs,raid:raidView(p),player:publicPlayer(p)};}
  if(r.enemy&&enemyTurn(p,r,logs,defending))return die(p,logs);
  r.energy=clamp(r.energy+d.energyRegen,0,100);
  save();
  return {logs,raid:raidView(p),player:publicPlayer(p)};
}
function flee(p){
  const r=raids[p.id];
  if(!r||!r.enemy)return {error:'没有敌人需要逃'};
  const logs=[];
  if(r.stamina<20)return {error:'体力不足20，跑不动了！防御恢复体力或拼死一战'};
  r.stamina-=20;
  const weight=lootWeight(r),cap=derived(p).capacity;
  let chanceFlee=0.65-(r.enemy.type==='fast'?0.2:0)-(weight>cap?0.2:0);
  if(chance(chanceFlee)){
    logs.push('🏃 你甩开 '+r.enemy.name+'，钻进阴影里大口喘气。'+(weight>cap?'背包太重，跑得格外吃力。':''));
    r.enemy=null;r.combo=0;
  }else{
    logs.push('🧟 逃跑失败！'+r.enemy.name+' 一把抓住了你的背包带！');
    if(enemyTurn(p,r,logs,false))return die(p,logs);
  }
  if(survivalTick(p,r,logs,3,4))return die(p,logs);
  save();
  return {logs,raid:raidView(p),player:publicPlayer(p)};
}

/* ---------------- 探索与随机事件 ---------------- */
const EVENTS=[
  {id:'airdrop',title:'🪂 空投补给',text:'头顶传来引擎轰鸣，一个空投箱挂着降落伞缓缓落下，砸在不远处的空地上。红烟升起——不光你看见了，周围的尸群也在往那边涌。抢在它们前面开箱，还是稳妥绕开？',
   choices:[{id:'rush',text:'冲过去抢空投（高收益，可能被围）'},{id:'wait',text:'等尸群散了再捡漏'},{id:'leave',text:'太危险，绕开'}]},
  {id:'merchant',title:'🎩 神秘商人',text:'拐角处，一个裹着斗篷的人推着小车，车上挂满了瓶瓶罐罐。他咧嘴一笑，露出一口金牙：「幸存者，看看货？药品半价，也收你的战利品，价格公道。」',
   choices:[{id:'buy',text:'花80币买药品+食物'},{id:'sell',text:'把背包里最便宜的战利品卖给他'},{id:'leave',text:'摆摆手离开'}]},
  {id:'survivor',title:'🆘 幸存者求救',text:'废墟下传来微弱的呼救声，一个年轻人被压在混凝土板下，腿上全是血。「救救我……我知道一个藏物资的地方……」他的声音越来越弱。',
   choices:[{id:'help',text:'救他（消耗药品或50币，他会报答你）'},{id:'rob',text:'搜走他身上的东西离开'},{id:'leave',text:'自身难保，离开'}]},
  {id:'trap',title:'🪤 猎人陷阱',text:'你脚下一紧——踩中了幸存者布下的捕兽夹！钢齿咬进小腿，剧痛让你冷汗直冒。远处似乎有人听见了动静。',
   choices:[{id:'pry',text:'咬牙用力掰开（受伤但脱困）'},{id:'careful',text:'慢慢拆解机关（耗时，警戒上升）'}]},
  {id:'horde',title:'🧟 尸潮来袭',text:'地面开始震动，街道尽头涌来黑压压的尸群，少说几十只。它们还没发现你，但正朝这个方向移动。躲、跑、还是找个制高点拼一把？',
   choices:[{id:'hide',text:'躲进建筑屏息等待（可能丢东西）'},{id:'fight',text:'占据地利迎战精英尸'},{id:'run',text:'丢下部分负重狂奔'}]},
  {id:'weather',title:'🌧️ 酸雨突至',text:'天空突然阴沉，带着刺鼻气味的酸雨倾盆而下，雨水落在皮肤上火辣辣地疼。附近有个屋檐，但躲雨会耽误时间。',
   choices:[{id:'shelter',text:'躲雨等待（恢复体力，时间推进）'},{id:'push',text:'冒雨前进（感染上升，搜刮加成）'}]},
  {id:'convoy',title:'🚚 坠毁的车队',text:'一支军方车队翻倒在路边，货箱散落一地。驾驶员早就没了气息，但车厢里似乎还有没被搜过的军用物资。',
   choices:[{id:'loot',text:'仔细搜刮车队'},{id:'quick',text:'快速拿几样就走'}]},
  {id:'radio',title:'📻 神秘电台',text:'一台破收音机突然响起，沙沙声里有人在重复坐标和一串数字：「……撤离点……物资……重复……」信号时断时续。',
   choices:[{id:'listen',text:'记下坐标（警戒降低，撤离更容易）'},{id:'ignore',text:'关掉收音机，怕引来僵尸'}]},
  {id:'nest',title:'🥚 变异巢穴',text:'你发现一个由血肉和杂物堆成的巢穴，里面有几枚还在跳动的卵。巢穴深处闪着晶核的光，但母体随时可能回来。',
   choices:[{id:'steal',text:'偷走晶核就跑'},{id:'burn',text:'烧掉巢穴（噪音大，经验多）'},{id:'leave',text:'悄悄退走'}]},
  {id:'shrine',title:'🕯️ 幸存者祭坛',text:'墙角摆着简陋的祭坛，照片、蜡烛和一碗清水。照片里的人在笑。你站了一会儿，心里莫名平静下来。',
   choices:[{id:'pray',text:'默哀片刻（恢复生命与领悟）'},{id:'take',text:'拿走祭品食物'}]}
];
function explore(p){
  const r=raids[p.id];
  if(!r)return {error:'还没进图，先选地图出发'};
  if(r.enemy)return {error:'僵尸挡在面前，先战斗或逃跑！'};
  if(r.event)return {error:'先处理眼前的突发事件'};
  if(r.dialogue)return {error:'先完成与幸存者的对话'};
  if(r.evacuating)return {error:'直升机还没到，坚守尸潮或放弃撤离'};
  r.step++;
  const ph=phaseOf(r);
  const sc=sceneFor(r);r.scene=sc.name;
  const logs=['📍 【'+sc.name+'】'+sc.text];
  if(r.step%4===0)logs.push(ph.icon+' 时间推进：现在是'+ph.name+'。'+ph.desc+'。');
  r.alert+= (2+r.step*0.15)*ph.alertMul*(1+lootValue(r)/6000)*(p.role==='scout'?0.7:1);
  r.stamina=clamp(r.stamina+8,0,100);
  if(survivalTick(p,r,logs,4,6))return die(p,logs);
  const needRescue=r.mission&&r.mission.type==='rescue'&&!r.mission.done;
  if(!r.companion&&((needRescue&&r.step>=2)||(!r.rescueOffered&&r.step>=3&&chance(0.2)))){
    r.rescueOffered=true;startDialogue(p,r,logs);save();
    return {logs,raid:raidView(p),player:publicPlayer(p)};
  }
  const roll=Math.random();
  if(roll<0.16){
    const ev=pick(EVENTS);
    r.event=ev;
    logs.push('⚡ 突发事件【'+ev.title+'】');
    logs.push(ev.text);
    return {logs,raid:raidView(p),player:publicPlayer(p)};
  }else if(roll<0.52){
    const tierRoll=Math.random();
    const tier=tierRoll<0.6?'普通补给箱':tierRoll<0.88?'上锁的军用箱':'✨金色空投箱';
    const boost=(tier.includes('金色')?30:tier.includes('军用')?14:0)+ph.lootBoost;
    const item=genItem(r.map,p,{boost});
    r.loot.push(item);
    logs.push('📦 你在'+sc.name+'发现一个'+tier+'，撬开后获得 '+describeItem(item));
    if(chance(0.5)){const f=genFood();r.loot.push(f);logs.push('🍞 箱子里还有食物：'+f.name+'（饥饿时点吃东西）');}
    dropMaterials(r,logs,tier.includes('金色'));
    if(item.quality==='传说')systemSay('🌟 '+p.name+' 在'+r.map.name+'开出了传说装备 '+item.label+'！背包价值 '+lootValue(r)+' 币，他撤得出来吗？');
    else if(item.quality==='史诗')systemSay('💜 '+p.name+' 在'+r.map.name+'开出了史诗装备 '+item.label+'！');
  }else if(roll<0.86){
    const elite=chance(0.1+r.alert/500);
    r.enemy=spawnZombie(r,null,elite);
    logs.push('🧟 '+r.enemy.name+'（'+r.enemy.typeName+'）从阴影里扑了出来！生命 '+r.enemy.hp+'，攻击 '+r.enemy.atk+'。'+r.enemy.typeDesc+'。它的弱点似乎在'+(r.enemy.weakness==='head'?'头部':r.enemy.weakness==='legs'?'腿部':'躯干核心')+'。'+(r.enemy.boss?'——这是'+r.enemy.name+'！！跑还是拼？':''));
    if(ph.name==='夜晚'||ph.name==='深夜')logs.push('🌙 夜色中它的眼睛泛着红光，比白天凶猛得多！');
  }else if(roll<0.94){
    const f=genFood();r.loot.push(f);
    const coins=rnd(10,50)*r.map.diff;r.lootCoins+=coins;
    logs.push('🎒 你在角落发现一个遗落的背包，里面有'+f.name+'和废土币 +'+coins+'。原主人大概再也用不上了。');
  }else{
    logs.push('🌫️ 你仔细搜了一圈，只找到些破烂。远处传来尸吼，你决定继续深入——或者见好就收。');
  }
  checkMission(p,r,logs);
  save();
  return {logs,raid:raidView(p),player:publicPlayer(p)};
}
function resolveEvent(p,choiceId){
  const r=raids[p.id];
  if(!r||!r.event)return {error:'没有待处理的事件'};
  const ev=r.event;r.event=null;
  const logs=[];const ph=phaseOf(r);
  const giveItem=(boost,minQ)=>{const it=genItem(r.map,p,{boost:(boost||0)+ph.lootBoost,minQuality:minQ||0});
    r.loot.push(it);logs.push('🎁 获得 '+describeItem(it));return it;};
  switch(ev.id+':'+choiceId){
    case 'airdrop:rush':
      logs.push('你全速冲向空投箱，手指刚碰到箱盖，身后尸吼炸响！');
      giveItem(30,1);r.lootCoins+=rnd(80,200);
      if(chance(0.65)){r.enemy=spawnZombie(r,null,true);
        logs.push('🧟 一只精英僵尸带着尸群围了上来——拿了东西就得付出代价，战吧！');}
      else logs.push('你抢在尸群合围前抱起物资，翻墙逃了出去，心脏狂跳。');
      r.alert+=18;break;
    case 'airdrop:wait':
      logs.push('你躲在暗处等了很久，尸群把空投箱撕得稀烂后散去。你捡了些残羹剩饭。');
      r.lootCoins+=rnd(20,60);dropMaterials(r,logs,false);r.step+=2;break;
    case 'airdrop:leave':logs.push('你看了眼红烟，摇摇头绕开了。活着比什么都重要。');break;
    case 'merchant:buy':
      if(r.lootCoins+p.coins<80){logs.push('你摸了摸口袋，钱不够。商人耸耸肩：「下次吧，幸存者。」');break;}
      if(r.lootCoins>=80)r.lootCoins-=80;else{p.coins-=80-r.lootCoins;r.lootCoins=0;}
      r.loot.push(genMed(r.map,p));r.loot.push(genFood());
      logs.push('商人麻利地打包了药品和食物：「承惠80币。记住，废土上人情比子弹贵。」');break;
    case 'merchant:sell':{
      if(!r.loot.length){logs.push('你背包空空，商人失望地摇摇头。');break;}
      let idx=0;r.loot.forEach((it,i)=>{if(itemValue(it)<itemValue(r.loot[idx]))idx=i;});
      const it=r.loot.splice(idx,1)[0];const price=sellPrice(it);r.lootCoins+=price;
      logs.push('商人掂了掂'+it.label+'：「'+price+'币，不能再多了。」你成交了。');break;}
    case 'merchant:leave':logs.push('你摆摆手，商人也不恼，推着小车消失在雾里。');break;
    case 'survivor:help':{
      const medIdx=r.loot.findIndex(i=>i.type==='med');
      if(medIdx>=0)r.loot.splice(medIdx,1);
      else if(p.coins>=50)p.coins-=50;
      else{logs.push('你想救他，却既没药品也没钱，只能眼睁睁看着他的手垂下去……');break;}
      logs.push('你撬开混凝土板，给他包扎伤口。他喘着气指了指墙后：「我藏的物资……都归你了。谢谢你，陌生人。」');
      giveItem(18,1);p.insight+=1;logs.push('💡 善行让你心有所悟，领悟点 +1。');break;}
    case 'survivor:rob':
      logs.push('你搜走他口袋里的东西，头也不回地离开。身后的呼救声渐渐弱了下去。');
      r.lootCoins+=rnd(40,100);r.infection=clamp(r.infection+5,0,100);break;
    case 'survivor:leave':logs.push('你咬咬牙转身离开。废土的规矩：先保住自己的命。');break;
    case 'trap:pry':{
      const dmg=rnd(8,18);r.hp-=dmg;r.infection=clamp(r.infection+8,0,100);
      logs.push('你咬着牙掰开捕兽夹，钢齿带下一块皮肉，生命 -'+dmg+'。你撕下布条包扎，继续前进。');break;}
    case 'trap:careful':
      logs.push('你花了很久慢慢拆解机关，终于无伤脱困，但动静引来了注意，警戒度上升。');
      r.alert+=15;r.step+=1;break;
    case 'horde:hide':
      if(chance(0.5)&&r.loot.length){const it=r.loot.splice(rnd(0,r.loot.length-1),1)[0];
        logs.push('你躲进建筑大气不敢出，尸群擦身而过。等它们走远，你发现'+it.label+'在慌乱中弄丢了。');}
      else logs.push('你屏住呼吸躲了半小时，尸群终于远去。你的后背全是冷汗。');
      r.stamina=clamp(r.stamina+20,0,100);break;
    case 'horde:fight':
      logs.push('你爬上高处，握紧武器。尸群中一只精英僵尸嗅到了你的气味，脱离队伍扑了上来！');
      r.enemy=spawnZombie(r,null,true);break;
    case 'horde:run':{
      const dropped=[];
      while(lootWeight(r)>derived(p).capacity*0.7&&r.loot.length){
        dropped.push(r.loot.splice(rnd(0,r.loot.length-1),1)[0].label);}
      logs.push('你扔下负重狂奔，尸群被甩在身后。'+(dropped.length?'丢掉了：'+dropped.join('、'):'好在背包不重，什么都没丢。'));
      r.stamina=10;break;}
    case 'weather:shelter':
      logs.push('你躲在屋檐下听雨，顺便啃了点干粮。雨停时，天色又暗了一分。');
      r.stamina=100;r.step+=2;break;
    case 'weather:push':
      logs.push('你冒着酸雨搜刮，雨水腐蚀着皮肤，但没人跟你抢物资了。');
      r.infection=clamp(r.infection+12,0,100);giveItem(12,0);break;
    case 'convoy:loot':
      logs.push('你钻进车厢仔细搜刮，军用物资保存完好。');
      giveItem(16,1);dropMaterials(r,logs,true);r.alert+=10;break;
    case 'convoy:quick':
      logs.push('你快速抓了几样东西就撤，稳妥。');
      r.lootCoins+=rnd(30,80);r.loot.push(genFood());break;
    case 'radio:listen':
      logs.push('你记下坐标和撤离暗号。知道捷径，撤离时能少走弯路，警戒度下降。');
      r.alert=Math.max(0,r.alert-25);r.radioBonus=true;break;
    case 'radio:ignore':logs.push('你关掉收音机。末日里，声音就是死亡邀请函。');break;
    case 'nest:steal':
      logs.push('你屏息摸进巢穴，抠下晶核转身就跑。身后传来母体的怒吼，但你已经跑远了！');
      addRunMaterial(r,'crystal',rnd(2,4),logs);r.alert+=20;break;
    case 'nest:burn':
      logs.push('你点燃巢穴，火焰冲天，卵在火中爆裂。经验大涨，但火光和噪音引来了尸群的注意！');
      gainExp(p,60*r.map.diff,logs);r.alert+=30;r.enemy=spawnZombie(r,null,true);break;
    case 'nest:leave':logs.push('你悄悄退走。有些东西，不碰才是明智。');break;
    case 'shrine:pray':{
      const heal=Math.round(r.maxHp*0.25);r.hp=clamp(r.hp+heal,0,r.maxHp);p.insight+=1;
      logs.push('你在祭坛前站了很久，想起末日前的日子。生命恢复 '+heal+'，领悟点 +1。活下去，带着他们的份。');break;}
    case 'shrine:take':
      logs.push('你拿走祭品食物。死人不需要了，活人需要。');
      r.loot.push(genFood());r.loot.push(genFood());break;
    default:logs.push('你做出了选择，继续前进。');
  }
  if(r.hp<=0)return die(p,logs);
  save();
  return {logs,raid:raidView(p),player:publicPlayer(p)};
}

/* ---------------- 撤离（价值越高越难） ---------------- */
function evacuate(p,body){
  body=body||{};
  const r=raids[p.id];
  if(!r)return {error:'不在局内'};
  if(r.enemy)return {error:'僵尸缠着你，先打死或逃跑再撤！'};
  if(r.event)return {error:'先处理眼前的突发事件'};
  if(r.dialogue)return {error:'先完成与幸存者的对话'};
  const logs=[];const cond=r.map.evac;
  if(body.mode==='cancel'){
    if(!r.evacuating)return {error:'还没呼叫直升机'};
    r.evacuating=null;r.alert+=15;
    logs.push('你取消了直升机呼叫，信号烟熄灭。飞行员在电台里骂了一句。警戒度上升——尸群知道你在这了。');
    return {logs,raid:raidView(p),player:publicPlayer(p)};
  }
  if(body.mode==='discard'){
    if(!r.loot.length)return {error:'背包里没东西可丢'};
    let idx=0;r.loot.forEach((it,i)=>{if(itemValue(it)>itemValue(r.loot[idx]))idx=i;});
    const it=r.loot.splice(idx,1)[0];
    r.alert=Math.max(0,r.alert-20);
    logs.push('你咬牙扔掉最值钱的 '+it.label+'（价值 '+itemValue(it)+' 币），背包轻了，尸群被引开了。命比装备重要。');
    if(r.evacuating&&r.evacuating.wavesNeeded>1)r.evacuating.wavesNeeded--;
    checkMission(p,r,logs);
    save();
    return {logs,raid:raidView(p),player:publicPlayer(p)};
  }
  if(!r.evacuating){
    if(r.mission&&!r.mission.done)
      return {error:'撤离任务未完成：【'+r.mission.name+'】'+r.mission.desc+'（进度 '+r.mission.progress+'/'+r.mission.target+'）。先完成任务，直升机才会来接你。'};
    if(cond.needStep&&r.step<cond.needStep)
      return {error:'撤离条件未达成：'+cond.name+'（需要先深入探索至少 '+cond.needStep+' 步，你现在 '+r.step+' 步）'};
    if(cond.fee){
      const total=r.lootCoins+p.coins;
      if(total<cond.fee)return {error:'撤离条件未达成：'+cond.name+' 需要 '+cond.fee+' 币，你只有 '+total+'（多搜刮或卖点战利品）'};
      let pay=cond.fee;
      const fromLoot=Math.min(r.lootCoins,pay);r.lootCoins-=fromLoot;pay-=fromLoot;p.coins-=pay;
      logs.push('🪙 你付了 '+cond.fee+' 币买路费。对方侧身让开通道：「直升机在路上了，守住撤离点！」');
    }
    if(cond.tribute){
      const candidates=r.loot.filter(i=>i.type!=='mission');
      if(!candidates.length)return {error:'撤离条件未达成：'+cond.name+'，但你背包里没有可上交的战利品（任务物品不能交）'};
      let it=candidates[0];candidates.forEach(x=>{if(itemValue(x)<itemValue(it))it=x;});
      r.loot.splice(r.loot.indexOf(it),1);
      logs.push('🎁 你上交了 '+it.label+' 作为买路钱。通道打开了。');
    }
    const info=evacInfo(p,r);
    r.evacuating={phase:'waiting',wavesNeeded:info.heliWaves,wavesCleared:0,waveActive:false,ambushed:false};
    logs.push('🚁 已呼叫直升机！'+cond.name+'。飞行员回复：「收到，'+info.heliWaves+' 波尸潮的时间后到达撤离点，守住！」');
    logs.push('🎒 背包总价值 '+info.value+' 币，负重 '+info.weight+'/'+info.capacity+'kg，警戒度 '+info.alert+'。撤离难度【'+info.difficulty+'】，需要坚守 '+info.heliWaves+' 波尸潮。'+
      (info.value>1200?'你背包里的好东西散发着「味道」，尸群全被引过来了——有了好东西，想走可没那么容易！':''));
    if(r.companion)logs.push('🤝 '+r.companion.name+' 握紧武器站在你身边：「一起守住，等直升机！」');
    logs.push('点「坚守尸潮」迎接第一波；也可以丢弃最贵物品减少波次，或放弃撤离继续搜。');
    save();
    return {logs,raid:raidView(p),player:publicPlayer(p)};
  }
  // 已呼叫直升机
  if(r.evacuating.wavesCleared<r.evacuating.wavesNeeded){
    r.evacuating.waveActive=true;r.evacuating.ambushed=true;
    const wave=r.evacuating.wavesCleared+1;
    r.enemy=spawnZombie(r,null,wave>=2||chance(0.4));
    r.enemy.hp=Math.round(r.enemy.hp*(1+wave*0.18));r.enemy.maxHp=r.enemy.hp;
    r.enemy.atk=Math.round(r.enemy.atk*(1+wave*0.12));
    r.alert+=6*phaseOf(r).alertMul;
    logs.push('🧟🌊 尸潮第 '+wave+'/'+r.evacuating.wavesNeeded+' 波涌向撤离点！'+r.enemy.name+'（'+r.enemy.typeName+'）带头扑来，生命 '+r.enemy.hp+'，攻击 '+r.enemy.atk+'。直升机的轰鸣声越来越近——坚持住！');
    if(r.companion&&chance(0.6)){const dmg=rnd(8,20);r.enemy.hp-=dmg;
      logs.push('🤝 '+r.companion.name+' 从侧面偷袭，造成 '+dmg+' 点伤害！');}
    if(survivalTick(p,r,logs,3,4))return die(p,logs);
    save();
    return {logs,raid:raidView(p),player:publicPlayer(p)};
  }
  // 直升机到达，登机结算
  const info=evacInfo(p,r);
  const perfect=r.hp>r.maxHp*0.4&&!info.overweight;
  const lostItems=[];
  if(!perfect){
    const loseCount=Math.floor(r.loot.length*0.25);
    for(let i=0;i<loseCount;i++)lostItems.push(r.loot.splice(rnd(0,r.loot.length-1),1)[0]);
    if(lostItems.length)logs.push('🏃 仓促登机！慌乱中掉落了 '+lostItems.map(i=>i.label).join('、'));
  }
  const titleBefore=titleOf(p);
  p.evacuations++;
  if(r.companion)p.rescues=(p.rescues||0)+1;
  const broughtItems=r.loot.slice();
  const equipped=[];
  for(const item of r.loot){
    if(item.type==='equip'&&itemScore(item)>itemScore(p.equipment[item.slot])){
      if(p.equipment[item.slot])p.inventory.push(p.equipment[item.slot]);
      p.equipment[item.slot]=item;equipped.push(item.label);
    }else if(item.type!=='mission')p.inventory.push(item);
  }
  if(p.inventory.length>120)p.inventory=p.inventory.slice(-120);
  p.coins+=r.lootCoins;
  for(const k of Object.keys(r.lootMaterials))p.materials[k]=(p.materials[k]||0)+r.lootMaterials[k];
  const bonus=(perfect?Math.round(lootValue(r)*0.05)+30:0)+(r.companion?100:0);
  if(bonus)p.coins+=bonus;
  const exp=Math.round((20+r.kills*8+r.loot.length*5)*r.map.expMul*(perfect?1.3:1)+(r.companion?30:0));
  logs.push('🚁 直升机降下绳梯，你'+(r.companion?'拉着'+r.companion.name+'一起':'')+'爬了上去。舱门关闭，尸群在下方嘶吼——');
  logs.push((perfect?'🌟 完美撤离成功！':'🚁 撤离成功！')+'从'+r.map.name+'带回 '+broughtItems.length+' 件战利品、废土币 '+r.lootCoins+
    (bonus?'，奖励 +'+bonus+' 币':'')+'，击杀 '+r.kills+' 只僵尸，经验 +'+exp);
  if(equipped.length)logs.push('🛡️ 自动装备了更好的：'+equipped.join('、'));
  gainExp(p,exp,logs);
  const d=derived(p);
  p.hp=(p.skills.includes('medic')||p.role==='medic')?d.maxHp:clamp(r.hp+Math.round(d.maxHp*0.3),1,d.maxHp);
  const titleAfter=titleOf(p);
  if(titleAfter.name!==titleBefore.name){
    logs.push('🎖️ 称号晋升！【'+titleBefore.icon+titleBefore.name+'】→【'+titleAfter.icon+titleAfter.name+'】（装备评分 '+titleAfter.gearScore+'，撤离 '+p.evacuations+' 次）');
    systemSay('🎖️ '+p.name+' 称号晋升为【'+titleAfter.icon+titleAfter.name+'】！');
  }
  const settlement={perfect,map:r.map.name,items:broughtItems.map(publicItem),
    lostItems:lostItems.map(publicItem),coins:r.lootCoins,bonus,exp,kills:r.kills,
    materials:Object.assign({},r.lootMaterials),
    mission:r.mission?{name:r.mission.name,done:r.mission.done}:null,
    companion:r.companion?r.companion.name:null,
    titleBefore:titleBefore.name,titleAfter:titleAfter.name,
    totalValue:lootValue(r)};
  systemSay((perfect?'🌟 ':'🚁 ')+p.name+' 从'+r.map.name+(perfect?'完美撤离':'成功撤离')+'，带回价值约 '+settlement.totalValue+' 币的战利品！');
  delete raids[p.id];save();broadcast('leaderboard',leaderboard());
  return {logs,raid:null,player:publicPlayer(p),settlement};
}
function useMed(p){
  const r=raids[p.id];
  if(!r)return {error:'不在局内'};
  let idx=r.loot.findIndex(i=>i.type==='med');
  let fromInv=false;
  if(idx<0){idx=p.inventory.findIndex(i=>i.type==='med');fromInv=true;}
  if(idx<0)return {error:'没有药品（宝箱、商店、神秘商人处可获得）'};
  const item=fromInv?p.inventory.splice(idx,1)[0]:r.loot.splice(idx,1)[0];
  const heal=Math.round((item.heal||40)*(p.skills.includes('medic')?1.8:1)*(p.role==='medic'?1.6:1));
  r.hp=clamp(r.hp+heal,0,r.maxHp);
  const logs=['💊 使用'+item.label+'，恢复 '+heal+' 点生命（'+r.hp+'/'+r.maxHp+'）'];
  if(/抗生素|解毒剂/.test(item.name)){r.infection=clamp(r.infection-50,0,100);r.poison=0;
    logs.push('🦠 感染被压制，感染值降至 '+Math.round(r.infection)+'%，毒素清除。');}
  if(medCount(p,r)<2)logs.push('💊 药品不足提醒：只剩 '+medCount(p,r)+' 个药品了，尽快搜刮或撤离补给！');
  if(r.enemy){logs.push('用药的间隙，僵尸扑了上来！');
    if(enemyTurn(p,r,logs,false))return die(p,logs);}
  save();
  return {logs,raid:raidView(p),player:publicPlayer(p)};
}
function eat(p,body){
  const r=raids[p.id];
  if(!r)return {error:'不在局内（回大厅后自动吃饱）'};
  let idx=body.itemId?r.loot.findIndex(i=>i.id===body.itemId&&i.type==='food'):r.loot.findIndex(i=>i.type==='food');
  let fromInv=false;
  if(idx<0){idx=body.itemId?p.inventory.findIndex(i=>i.id===body.itemId&&i.type==='food'):p.inventory.findIndex(i=>i.type==='food');fromInv=true;}
  if(idx<0)return {error:'没有食物/水（搜刮、商店可获得）'};
  const item=fromInv?p.inventory.splice(idx,1)[0]:r.loot.splice(idx,1)[0];
  r.hunger=clamp(r.hunger+(item.hunger||0),0,100);
  r.thirst=clamp(r.thirst+(item.thirst||0),0,100);
  if(item.heal)r.hp=clamp(r.hp+item.heal,0,r.maxHp);
  r.stamina=clamp(r.stamina+25,0,100);
  const logs=['🍞 你吃下'+item.name+'，饥饿 '+Math.round(r.hunger)+'，口渴 '+Math.round(r.thirst)+'，体力恢复。'];
  if(r.enemy&&chance(0.6)){logs.push('吃东西的动静引来了僵尸的攻击！');
    if(enemyTurn(p,r,logs,false))return die(p,logs);}
  save();
  return {logs,raid:raidView(p),player:publicPlayer(p)};
}
function comprehend(p){
  const COST=3;
  if(p.insight<COST)return {error:'领悟需要 '+COST+' 领悟点，你只有 '+p.insight+'（在线挂机、击杀、事件可获得）'};
  const unlearned=PASSIVE_SKILLS.filter(s=>!p.skills.includes(s.id));
  if(!unlearned.length)return {error:'所有被动技能都已领悟，你已是末日宗师！'};
  p.insight-=COST;
  if(chance(0.75)){const s=pick(unlearned);p.skills.push(s.id);save();
    systemSay('💡 '+p.name+' 顿悟了技能【'+s.name+'】！');
    return {logs:['💡 领悟成功！习得【'+s.name+'】：'+s.desc],player:publicPlayer(p)};}
  save();
  return {logs:['🌫️ 冥想良久，灵光一闪又散了……领悟失败（成功率 75%）'],player:publicPlayer(p)};
}

/* ---------------- 装备操作 / 强化洗练分解 ---------------- */
function findOwned(p,itemId){
  const idx=p.inventory.findIndex(i=>i.id===itemId);
  if(idx>=0)return {item:p.inventory[idx],from:'inventory',idx};
  for(const k of SLOT_KEYS)if(p.equipment[k]&&p.equipment[k].id===itemId)
    return {item:p.equipment[k],from:'equipment',slot:k};
  return null;
}
function equipItem(p,itemId){
  if(raids[p.id])return {error:'局内不能换装，撤离回大厅再换（保命要紧）'};
  const idx=p.inventory.findIndex(i=>i.id===itemId&&i.type==='equip');
  if(idx<0)return {error:'背包里没有这件装备'};
  const item=p.inventory.splice(idx,1)[0];
  const old=p.equipment[item.slot];
  p.equipment[item.slot]=item;
  if(old)p.inventory.push(old);
  save();
  return {logs:['🛡️ 装备了 '+item.label+'（'+SLOTS[item.slot].name+'）'+(old?'，换下 '+old.label:'')],player:publicPlayer(p)};
}
function unequipItem(p,slot){
  if(raids[p.id])return {error:'局内不能卸装备'};
  if(!SLOT_KEYS.includes(slot)||!p.equipment[slot])return {error:'这个部位没装备'};
  p.inventory.push(p.equipment[slot]);
  const name=p.equipment[slot].label;p.equipment[slot]=null;save();
  return {logs:['卸下了 '+name],player:publicPlayer(p)};
}
function decompose(p,itemId){
  if(raids[p.id])return {error:'局内不能分解，撤离后处理'};
  const idx=p.inventory.findIndex(i=>i.id===itemId);
  if(idx<0)return {error:'背包里没有这件东西（已装备的先卸下）'};
  const item=p.inventory.splice(idx,1)[0];
  const qIdx=QUALITIES.findIndex(q=>q.name===item.quality);
  const coins=Math.round(sellPrice(item)*0.7);
  p.coins+=coins;
  const gains={};
  const matKeys=['scrap','cloth','herb'];
  gains[pick(matKeys)]=rnd(1,2+qIdx);
  if(qIdx>=2)gains.crystal=rnd(1,qIdx-1);
  if(qIdx>=4)gains.gem=1;
  for(const k of Object.keys(gains))p.materials[k]+=gains[k];
  save();
  return {logs:['🔨 分解 '+item.label+'，获得废土币 +'+coins+'，'+
    Object.keys(gains).map(k=>MATERIALS[k].name+' x'+gains[k]).join('、')],player:publicPlayer(p)};
}
function enhance(p,itemId){
  if(raids[p.id])return {error:'局内不能强化'};
  const found=findOwned(p,itemId);
  if(!found||found.item.type!=='equip')return {error:'找不到这件装备'};
  const item=found.item;
  if((item.enhance||0)>=10)return {error:'已强化到 +10 满级'};
  const costCoins=Math.round((60+item.enhance*70)*(p.role==='engineer'?0.7:1)),costScrap=Math.max(1,Math.round((2+item.enhance*2)*(p.role==='engineer'?0.7:1)));
  if(p.coins<costCoins)return {error:'强化需要 '+costCoins+' 废土币，你只有 '+p.coins};
  if(p.materials.scrap<costScrap)return {error:'强化需要金属零件 x'+costScrap+'，你只有 '+p.materials.scrap};
  p.coins-=costCoins;p.materials.scrap-=costScrap;
  const successRate=item.enhance<5?1:Math.max(0.45,1-(item.enhance-4)*0.1);
  if(chance(successRate)){item.enhance++;save();
    return {logs:['⚒️ 强化成功！'+item.label+' 升至 +'+item.enhance+'（基础属性 +'+(item.enhance*12)+'%）'],player:publicPlayer(p)};}
  save();
  return {logs:['💔 强化失败，材料损耗，但装备无损（当前 +'+item.enhance+'，成功率 '+Math.round(successRate*100)+'%）'],player:publicPlayer(p)};
}
function reroll(p,itemId){
  if(raids[p.id])return {error:'局内不能洗练'};
  const found=findOwned(p,itemId);
  if(!found||found.item.type!=='equip')return {error:'找不到这件装备'};
  const item=found.item;
  if(p.coins<120)return {error:'洗练需要 120 废土币'};
  if(p.materials.crystal<1)return {error:'洗练需要变异晶核 x1（化工厂/军事基地/分解稀有装备可得）'};
  p.coins-=120;p.materials.crystal-=1;
  const q=QUALITIES.find(x=>x.name===item.quality)||QUALITIES[0];
  item.affixes=rollAffixes(q);
  if(item.affixes.length===0)item.affixes=rollAffixes(QUALITIES[1]);
  save();
  return {logs:['🎲 洗练完成！'+item.label+' 新词条：'+item.affixes.map(a=>a.name+'+'+a.value+a.unit).join('、')],player:publicPlayer(p)};
}

/* ---------------- 商店与拍卖行 ---------------- */
function shopView(p){
  if(!p.shopStock){
    const fakeMap=MAPS[p.level>=5?'base':p.level>=3?'chemical':'subway'];
    p.shopStock=[genEquip(fakeMap,p,{}),genEquip(fakeMap,p,{}),genEquip(fakeMap,p,{boost:10})];
    save();
  }
  return {stock:p.shopStock.map(it=>Object.assign(publicItem(it),{price:Math.round(itemValue(it)*1.15)})),
    meds:[{name:'急救包',price:60,heal:70},{name:'抗生素',price:90,heal:30},{name:'解毒剂',price:70,heal:20}],
    foods:FOODS.map(f=>({name:f.name,price:25,hunger:f.hunger,thirst:f.thirst}))};
}
function shopBuy(p,body){
  if(raids[p.id])return {error:'局内不能逛商店'};
  if(body.kind==='med'||body.kind==='food'){
    const catalog=body.kind==='med'?shopView(p).meds:shopView(p).foods;
    const entry=catalog.find(x=>x.name===body.name);
    if(!entry)return {error:'商店没这货'};
    if(p.coins<entry.price)return {error:'废土币不足，需要 '+entry.price};
    p.coins-=entry.price;
    if(body.kind==='med')p.inventory.push({id:uid(),type:'med',name:entry.name,heal:entry.heal,
      quality:'优秀',color:'#4caf7d',affixes:[],weight:0.5,label:'【优秀】'+entry.name});
    else{const f=FOODS.find(x=>x.name===entry.name);
      p.inventory.push({id:uid(),type:'food',name:f.name,hunger:f.hunger,thirst:f.thirst,heal:f.heal,
        quality:'普通',color:'#c9a86a',affixes:[],weight:0.6,label:'🍞'+f.name});}
    save();
    return {logs:['🛒 购买了 '+entry.name+'，花费 '+entry.price+' 币'],player:publicPlayer(p),shop:shopView(p)};
  }
  if(body.kind==='refresh'){
    if(p.coins<30)return {error:'刷新商店需要 30 币'};
    p.coins-=30;p.shopStock=null;save();
    return {logs:['🔄 商店货架刷新了'],player:publicPlayer(p),shop:shopView(p)};
  }
  const idx=(p.shopStock||[]).findIndex(i=>i.id===body.itemId);
  if(idx<0)return {error:'这件装备已被买走或刷新了'};
  const item=p.shopStock[idx];const price=Math.round(itemValue(item)*1.15);
  if(p.coins<price)return {error:'废土币不足，需要 '+price+'，你只有 '+p.coins+'（卖战利品赚钱）'};
  p.coins-=price;p.shopStock.splice(idx,1);p.inventory.push(item);save();
  return {logs:['🛒 购买了 '+item.label+'，花费 '+price+' 币，已放入背包'],player:publicPlayer(p),shop:shopView(p)};
}
function sellItem(p,body){
  if(raids[p.id])return {error:'局内不能卖东西（神秘商人事件除外）'};
  if(body.material){
    const key=body.material;
    if(!MATERIALS[key])return {error:'未知材料'};
    const n=Math.min(body.count||1,p.materials[key]||0);
    if(n<=0)return {error:'没有这种材料'};
    p.materials[key]-=n;const gain=n*MATERIALS[key].price;p.coins+=gain;save();
    return {logs:['💰 出售 '+MATERIALS[key].name+' x'+n+'，获得 '+gain+' 废土币'],player:publicPlayer(p)};
  }
  const idx=p.inventory.findIndex(i=>i.id===body.itemId);
  if(idx<0)return {error:'背包里没有这件东西（已装备的先卸下再卖）'};
  const item=p.inventory.splice(idx,1)[0];
  const price=Math.round(sellPrice(item)*(p.role==='scavenger'?1.15:1));p.coins+=price;save();
  return {logs:['💰 出售 '+item.label+'，获得 '+price+' 废土币（当前 '+p.coins+'）'+(p.role==='scavenger'?'（拾荒者售价+15%）':'')],player:publicPlayer(p)};
}
function marketView(p){
  return db.market.slice(-60).reverse().map(l=>({id:l.id,seller:l.seller,price:l.price,
    mine:l.seller===p.name,item:publicItem(l.item),time:l.time}));
}
function marketList(p,body){
  if(raids[p.id])return {error:'局内不能上架拍卖'};
  const idx=p.inventory.findIndex(i=>i.id===body.itemId);
  if(idx<0)return {error:'背包里没有这件东西'};
  const price=clamp(Math.round(body.price||0),10,1000000);
  const item=p.inventory.splice(idx,1)[0];
  db.market.push({id:uid(),seller:p.name,item,price,time:Date.now()});
  save();broadcast('market',{});
  return {logs:['🏷️ '+item.label+' 已上架拍卖行，标价 '+price+' 币（参考价 '+itemValue(item)+'）'],
    player:publicPlayer(p),market:marketView(p)};
}
function marketBuy(p,body){
  if(raids[p.id])return {error:'局内不能逛拍卖行'};
  const idx=db.market.findIndex(l=>l.id===body.listingId);
  if(idx<0)return {error:'这件商品已被买走'};
  const listing=db.market[idx];
  if(listing.seller===p.name)return {error:'不能买自己的商品（可下架）'};
  if(p.coins<listing.price)return {error:'废土币不足，需要 '+listing.price};
  p.coins-=listing.price;
  const seller=db.players[listing.seller];
  if(seller)seller.coins=(seller.coins||0)+listing.price;
  p.inventory.push(listing.item);
  db.market.splice(idx,1);save();broadcast('market',{});
  systemSay('🏷️ '+p.name+' 在拍卖行以 '+listing.price+' 币买下了 '+listing.item.label+'！');
  return {logs:['🏷️ 拍下 '+listing.item.label+'，花费 '+listing.price+' 币，已放入背包'],
    player:publicPlayer(p),market:marketView(p)};
}
function marketCancel(p,body){
  const idx=db.market.findIndex(l=>l.id===body.listingId&&l.seller===p.name);
  if(idx<0)return {error:'找不到你的这件上架商品'};
  const listing=db.market.splice(idx,1)[0];
  p.inventory.push(listing.item);save();broadcast('market',{});
  return {logs:['下架了 '+listing.item.label+'，已退回背包'],player:publicPlayer(p),market:marketView(p)};
}

/* ---------------- 前端页面 ---------------- */
const HTML = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>梦中江湖 · 末日搜打撤</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0b0e0a;color:#cfd8c3;font-family:"Microsoft YaHei",system-ui,sans-serif;transition:background 1.2s}
body.phase-夜晚{background:linear-gradient(180deg,#05070f,#0a0d14)}
body.phase-深夜{background:linear-gradient(180deg,#020308,#070510)}
body.phase-黄昏{background:linear-gradient(180deg,#1c1206,#0d0a06)}
body.phase-清晨,body.phase-黎明{background:linear-gradient(180deg,#14202a,#0b0e0a)}
header{background:linear-gradient(180deg,rgba(26,32,19,.95),rgba(11,14,10,.6));border-bottom:2px solid #5a6b35;padding:10px 16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;position:sticky;top:0;z-index:20}
h1{margin:0;font-size:24px;color:#e8d44d;letter-spacing:4px;text-shadow:0 0 14px rgba(232,212,77,.45)}
h1 small{font-size:12px;color:#8fa876;letter-spacing:2px}
.wrap{display:grid;grid-template-columns:310px 1fr 330px;gap:12px;padding:12px;max-width:1440px;margin:0 auto}
@media(max-width:1050px){.wrap{grid-template-columns:1fr}}
.panel{background:rgba(20,26,16,.92);border:1px solid #39451f;border-radius:12px;padding:12px;margin-bottom:12px;box-shadow:0 4px 18px rgba(0,0,0,.45)}
.panel h2{margin:0 0 10px;font-size:15px;color:#e8d44d;border-bottom:1px dashed #39451f;padding-bottom:6px}
button{background:linear-gradient(180deg,#4d6628,#3d5220);color:#eef3df;border:1px solid #6b8a3a;border-radius:8px;padding:9px 13px;cursor:pointer;font-size:14px;margin:3px 2px;transition:transform .1s}
button:hover{filter:brightness(1.15)}button:active{transform:scale(.96)}
button:disabled{opacity:.38;cursor:not-allowed}
button.danger{background:linear-gradient(180deg,#8e2b2b,#6e2323);border-color:#c04a4a}
button.gold{background:linear-gradient(180deg,#9a7418,#7a5c14);border-color:#e0b84a;color:#fff8dd}
button.small{padding:4px 8px;font-size:12px}
input,select{background:#0d110a;color:#eef3df;border:1px solid #4a5a2c;border-radius:8px;padding:9px;font-size:14px}
.bar{background:#262d1a;border-radius:6px;height:15px;overflow:hidden;margin:3px 0 7px;position:relative}
.bar>i{display:block;height:100%;transition:width .5s ease}
.bar.hp>i{background:linear-gradient(90deg,#c62828,#ef6c00)}
.bar.energy>i{background:linear-gradient(90deg,#1565c0,#42a5f5)}
.bar.hunger>i{background:linear-gradient(90deg,#ef6c00,#ffb300)}
.bar.thirst>i{background:linear-gradient(90deg,#0277bd,#29b6f6)}
.bar.stamina>i{background:linear-gradient(90deg,#558b2f,#9ccc65)}
.bar.alert>i{background:linear-gradient(90deg,#6a1b9a,#e53935)}
.bar.infection>i{background:linear-gradient(90deg,#33691e,#c0ca33)}
.bar.evac>i{background:linear-gradient(90deg,#00897b,#26c6da);animation:pulse 1s infinite alternate}
@keyframes pulse{from{filter:brightness(.85)}to{filter:brightness(1.35)}}
.barlabel{display:flex;justify-content:space-between;font-size:12px;color:#a9bd92}
.stat{display:flex;justify-content:space-between;padding:3px 0;font-size:13px;border-bottom:1px dotted #2a3319}
#log{height:360px;overflow-y:auto;background:rgba(10,13,7,.95);border:1px solid #2a3319;border-radius:8px;padding:10px;font-size:14px;line-height:1.8;position:relative}
#chat{height:260px;overflow-y:auto;background:rgba(10,13,7,.95);border:1px solid #2a3319;border-radius:8px;padding:10px;font-size:13px;line-height:1.7}
.sys{color:#e8d44d}.me{color:#9ccc65}.scene{color:#b7d7a8}
.floater{position:absolute;right:18px;font-weight:bold;color:#ff7043;text-shadow:0 0 8px #000;animation:floatUp 1.4s forwards;pointer-events:none;font-size:20px;z-index:5}
.floater.heal{color:#9ccc65}.floater.crit{color:#ffd54f;font-size:26px}
@keyframes floatUp{from{opacity:1;transform:translateY(0)}to{opacity:0;transform:translateY(-70px)}}
.maps{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.mapcard{border-radius:12px;padding:12px;text-align:left;border:1px solid rgba(255,255,255,.18);color:#fff;min-height:96px;position:relative;overflow:hidden}
.mapcard .icon{font-size:30px}.mapcard b{font-size:16px}
.mapcard small{display:block;color:rgba(255,255,255,.82);font-size:12px;line-height:1.5;margin-top:4px}
.mapcard .lock{position:absolute;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font-size:15px}
.equipgrid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.slot{border:1px solid #39451f;border-radius:9px;padding:7px;background:#10150b;min-height:58px}
.slot .slotname{font-size:11px;color:#8fa876}
.slot .empty{color:#5c6b4a;font-size:12px}
.baggrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:6px}
.cell{border:1px solid #4a5a2c;border-radius:9px;padding:7px;background:#10150b;font-size:12px;cursor:pointer;line-height:1.5}
.cell.selected{outline:2px solid #e8d44d}
.cell.legend{box-shadow:0 0 12px rgba(240,168,50,.55);animation:pulse 1.2s infinite alternate}
.cell.epic{box-shadow:0 0 9px rgba(160,95,214,.5)}
.item{display:inline-block;border:1px solid #4a5a2c;border-radius:6px;padding:2px 8px;margin:2px;font-size:12px;background:#10150b}
#joinBox{max-width:440px;margin:60px auto;text-align:center}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:4px;border-bottom:1px dotted #2a3319;text-align:left}
.flex{display:flex;gap:6px}.flex input{flex:1}
.muted{color:#8fa876;font-size:12px}
.tabs button{padding:6px 10px;font-size:13px}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.72);display:none;align-items:center;justify-content:center;z-index:50;padding:16px}
.modal .box{background:linear-gradient(180deg,#202a16,#12180c);border:2px solid #c99a2e;border-radius:16px;max-width:560px;width:100%;padding:22px;box-shadow:0 0 40px rgba(201,154,46,.35)}
.modal h3{color:#e8d44d;margin-top:0;font-size:20px}
.modal p{line-height:1.9;font-size:15px}
.modal button{display:block;width:100%;margin:8px 0;text-align:left;padding:12px}
.enemybox{border:1px solid #7a2b2b;background:rgba(60,12,12,.35);border-radius:10px;padding:10px;margin-top:8px}
.titlebadge{display:inline-block;background:linear-gradient(90deg,#7a5c14,#c99a2e);color:#fff8dd;border-radius:20px;padding:3px 12px;font-weight:bold;font-size:14px;box-shadow:0 0 10px rgba(201,154,46,.5)}
.rolebadge{display:inline-block;background:#2c4a2c;border:1px solid #6b8a3a;border-radius:20px;padding:3px 10px;font-size:13px;margin-left:6px}
.warnbar{background:linear-gradient(90deg,#7a1414,#a51f1f);border:2px solid #ff5252;border-radius:10px;padding:10px 12px;margin:8px 0;font-weight:bold;color:#fff;animation:warnflash .7s infinite alternate;line-height:1.7}
@keyframes warnflash{from{box-shadow:0 0 4px rgba(255,82,82,.4)}to{box-shadow:0 0 18px rgba(255,82,82,.95)}}
button.urgent{background:linear-gradient(180deg,#c62828,#8e1616)!important;border-color:#ff8a80!important;animation:warnflash .6s infinite alternate;font-weight:bold}
#combatPanel{position:sticky;top:64px;z-index:15;border:2px solid #7a2b2b;background:linear-gradient(180deg,rgba(46,14,14,.97),rgba(24,10,10,.97));border-radius:12px;padding:12px;margin-bottom:12px;display:none;box-shadow:0 6px 24px rgba(0,0,0,.6)}
#combatPanel .bar{height:20px}
.missionbox{border:1px dashed #c99a2e;border-radius:10px;padding:9px 11px;margin:8px 0;background:rgba(60,44,8,.35);line-height:1.8;font-size:13px}
.rolegrid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.rolecard{text-align:left;padding:9px;border-radius:10px}
.rolecard.active{outline:2px solid #e8d44d;background:linear-gradient(180deg,#5d7a2e,#435c20)}
.settleitems{max-height:300px;overflow-y:auto;text-align:left}
</style></head><body>
<header><h1>梦中江湖 <small>末日生存 · 搜打撤</small></h1>
<div class="muted"><span id="clock"></span> · 在线幸存者：<b id="online" style="color:#e8d44d">0</b> 人 <span id="onlineNames"></span></div></header>

<div id="joinBox" class="panel">
<h2>☣️ 末日已至，江湖再起</h2>
<p class="muted">搜刮宝箱 · 击杀僵尸 · 活着撤离<br>背包越值钱，撤离越难。死了，本局战利品全部掉光</p>
<input id="nick" placeholder="输入你的江湖名号" maxlength="16" style="width:80%">
<br><br><button class="gold" onclick="join()" style="font-size:16px;padding:12px 36px">进入废土</button>
</div>

<div class="wrap" id="game" style="display:none">
<div>
  <div class="panel"><h2>🧍 幸存者档案</h2><div id="profile"></div>
  <button class="gold" onclick="act('insight')">💡 领悟被动技能（3点）</button>
  <div class="muted">领悟点：在线每分钟+1，每击杀10只+1，事件也可得</div></div>
  <div class="panel"><h2>🎖️ 末日定位（职业）</h2><div id="roleBox"></div>
  <div class="muted">首次选择免费，切换200币；每个定位有专属被动和专属技能</div></div>
  <div class="panel"><h2>🛡️ 装备部位（10部位）</h2><div id="equipment" class="equipgrid"></div>
  <div id="sets" class="muted" style="margin-top:6px"></div></div>
  <div class="panel"><h2>🎒 背包（点选后操作）</h2><div id="bag" class="baggrid"></div>
  <div id="bagOps" style="margin-top:8px"></div>
  <div class="muted">局外可换装/出售/分解/强化/洗练/上架拍卖</div></div>
</div>
<div>
  <div id="combatPanel"></div>
  <div class="panel"><h2>🗺️ 搜打撤 · 选择地图</h2><div id="maps" class="maps"></div>
  <div id="warnBar"></div>
  <div id="raidBar"></div>
  <div id="combatBar" style="margin-top:8px"></div>
  <div style="margin-top:6px">
    <button id="btnExplore" onclick="act('explore')" disabled>🔍 深入搜刮</button>
    <button id="btnMed" onclick="act('med')" disabled>💊 用药品</button>
    <button id="btnEat" onclick="act('eat')" disabled>🍞 吃东西/喝水</button>
    <button id="btnEvac" class="gold" onclick="evac('start')" disabled>🚁 呼叫直升机撤离</button>
    <button id="btnEvacGo" class="gold" onclick="evac('go')" disabled>🌊 坚守尸潮</button>
    <button id="btnDiscard" onclick="evac('discard')" disabled>🎒 丢弃最贵物品降风险</button>
    <button id="btnEvacCancel" onclick="evac('cancel')" disabled>↩️ 放弃撤离</button>
  </div></div>
  <div class="panel"><h2>📜 废土见闻</h2><div id="log"></div></div>
  <div class="panel"><h2>🛒 商店 / 🏷️ 拍卖行</h2>
  <div class="tabs"><button onclick="showTab('shop')">商店回收</button><button onclick="showTab('market')">玩家拍卖行</button></div>
  <div id="shopBox"></div><div id="marketBox" style="display:none"></div></div>
</div>
<div>
  <div class="panel"><h2>💬 江湖大厅</h2><div id="chat"></div>
  <div class="flex" style="margin-top:8px"><input id="chatInput" placeholder="说点什么…" maxlength="200" onkeydown="if(event.key==='Enter')sendChat()"><button onclick="sendChat()">发送</button></div></div>
  <div class="panel"><h2>🏆 排行榜</h2><div id="board"></div></div>
  <div class="panel"><h2>📖 玩法要点</h2><div class="muted" style="line-height:1.9">
  · 夜晚怪物更强、掉落更好，深夜最肥也最危险<br>
  · 饥饿/口渴/感染/体力都要管，吃喝药品别省<br>
  · 战斗选瞄准部位打弱点，攒能量放技能，防御回能量<br>
  · 战利品越值钱撤离读条越长、伏击越多，可丢贵重物品保命<br>
  · 掉落可卖商店或上架拍卖行换废土币，强化/洗练打造极品<br>· 先选定位（突击/医疗/侦察/坦克/工程/拾荒），专属技能保命<br>· 每张地图有撤离任务，完成任务呼叫直升机，坚守尸潮等它到达<br>· 救下幸存者有剧情对话，同伴会帮你守撤离点<br>· 装备评分+撤离次数决定称号，从拾荒新手到末日传说</div></div>
</div>
</div>

<div class="modal" id="eventModal"><div class="box">
<h3 id="eventTitle"></h3><p id="eventText"></p><div id="eventChoices"></div>
</div></div>
<div class="modal" id="dialogueModal"><div class="box">
<h3 id="dialogueTitle"></h3><p id="dialogueText"></p><div id="dialogueChoices"></div>
</div></div>
<div class="modal" id="settlementModal"><div class="box">
<h3 id="settlementTitle"></h3><div id="settlementBody" class="settleitems"></div>
<button class="gold" onclick="document.getElementById('settlementModal').style.display='none'">收下战利品，继续江湖</button>
</div></div>

<script>
var me=null,raid=null,selectedId=null,shopData=null,marketData=[];
var MAP_STYLE={hospital:['🏥','linear-gradient(135deg,#274156,#101c26)'],school:['🏫','linear-gradient(135deg,#4a3a1a,#211a0c)'],
subway:['🚇','linear-gradient(135deg,#2c2c3e,#12121c)'],chemical:['🧪','linear-gradient(135deg,#1d4a2a,#0c2113)'],
port:['⚓','linear-gradient(135deg,#174a5e,#0a2430)'],base:['🎖️','linear-gradient(135deg,#4a2a1a,#241209)'],
lab:['🧬','linear-gradient(135deg,#3d1a4a,#1a0c24)']};
function $(id){return document.getElementById(id)}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function api(path,body){return fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})}).then(function(r){return r.json()})}
function floater(text,cls){var d=document.createElement('div');d.className='floater '+(cls||'');d.textContent=text;
 d.style.top=(30+Math.random()*80)+'px';$('log').appendChild(d);setTimeout(function(){d.remove()},1450)}
function logLine(t,cls){var d=document.createElement('div');if(cls)d.className=cls;d.textContent=t;$('log').appendChild(d);$('log').scrollTop=1e9;
 var m=t.match(/造成 (\\d+) 点伤害/);if(m)floater('-'+m[1],t.indexOf('暴击')>=0?'crit':'');
 var h=t.match(/恢复 (\\d+) 点生命/);if(h)floater('+'+h[1],'heal');}
function chatLine(html){var d=document.createElement('div');d.innerHTML=html;$('chat').appendChild(d);$('chat').scrollTop=1e9}
function itemDesc(it){var p=[];if(it.atk)p.push('攻+'+it.atk);if(it.def)p.push('防+'+it.def);
 if(it.cap)p.push('负重+'+it.cap);if(it.heal)p.push('治疗'+it.heal);
 if(it.hunger)p.push('饱腹+'+it.hunger);if(it.thirst)p.push('解渴+'+it.thirst);
 var af=(it.affixes||[]).map(function(a){return a.name+'+'+a.value+a.unit}).join(' ');
 return p.join(' ')+(af?' · '+af:'')+(it.enhance?' · +'+it.enhance:'')}
function itemCell(it,onclick){var cls=it.quality==='传说'?'legend':it.quality==='史诗'?'epic':'';
 return '<div class="cell '+cls+(selectedId===it.id?' selected':'')+'" style="color:'+it.color+';border-color:'+it.color+'" onclick="'+onclick+'"><b>'+esc(it.label)+'</b><br><span style="color:#cfd8c3">'+esc(itemDesc(it))+'</span><br><span class="muted">价值'+it.value+'币 · 卖'+it.sellPrice+'币</span></div>'}
function bar(label,val,max,cls){return '<div class="barlabel"><span>'+label+'</span><span>'+Math.round(val)+'/'+max+'</span></div><div class="bar '+cls+'"><i style="width:'+Math.max(0,Math.min(100,val/max*100))+'%"></i></div>'}
function render(){
 if(!me)return;
 document.body.className=raid?('phase-'+raid.phase.name):'';
 $('clock').textContent=raid?(raid.phase.icon+' '+raid.phase.name+' · '+raid.map+' · '+raid.scene):'🏠 大厅休整中';
 var hp=raid?raid.hp:me.hp,maxHp=raid?raid.maxHp:me.maxHp;
 var html='<div style="margin-bottom:8px"><span class="titlebadge">'+esc(me.title.icon+' '+me.title.name)+'</span>'+
  (me.role?'<span class="rolebadge">'+esc(me.role.icon+' '+me.role.name)+'</span>':'<span class="rolebadge" style="background:#5a3a14">未选定位</span>')+'</div>'+
  '<div class="stat"><span>名号</span><b>'+esc(me.name)+' · '+me.level+'级</b></div>'+
  '<div class="stat"><span>装备评分 / 称号分</span><b>'+me.title.gearScore+' / '+me.title.score+(me.title.nextName?'（距【'+esc(me.title.nextName)+'】还差 '+(me.title.nextScore-me.title.score)+'）':'（已是最高称号）')+'</b></div>'+
  bar('❤️ 生命',hp,maxHp,'hp')+bar('⭐ 经验',me.exp,me.expNeed,'stamina');
 if(raid){html+=bar('⚡ 能量（放技能）',raid.energy,100,'energy')+
  bar('🍞 饥饿',raid.hunger,100,'hunger')+bar('💧 口渴',raid.thirst,100,'thirst')+
  bar('🏃 体力',raid.stamina,100,'stamina')+bar('🦠 感染',raid.infection,100,'infection')+
  bar('🚨 警戒度',Math.min(100,raid.alert),100,'alert');}
 html+='<div class="stat"><span>攻击 / 防御</span><b>'+me.atk+' / '+me.def+'</b></div>'+
  '<div class="stat"><span>暴击/吸血/攻速/破甲</span><b>'+me.crit+'%/'+me.leech+'%/'+me.speed+'%/'+me.pierce+'%</b></div>'+
  '<div class="stat"><span>闪避 / 幸运 / 负重</span><b>'+me.dodge+'% / '+me.luck+' / '+me.capacity+'kg</b></div>'+
  '<div class="stat"><span>🪙 废土币</span><b style="color:#e8d44d">'+me.coins+'</b></div>'+
  '<div class="stat"><span>材料</span><b>'+Object.keys(me.materials).map(function(k){return me.materialDefs[k].name+'x'+me.materials[k]}).join(' ')+'</b></div>'+
  '<div class="stat"><span>击杀 / 撤离 / 死亡</span><b>'+me.kills+' / '+me.evacuations+' / '+me.deaths+'</b></div>'+
  '<div class="stat"><span>领悟点</span><b style="color:#e8d44d">'+me.insight+'</b></div>'+
  '<div style="margin-top:6px">'+(me.skills.length?me.skills.map(function(s){return '<span class="item" title="'+esc(s.desc)+'">💡'+esc(s.name)+'</span>'}).join(''):'<span class="muted">尚未领悟被动技能</span>')+'</div>';
 $('profile').innerHTML=html;
 $('roleBox').innerHTML='<div class="rolegrid">'+me.roles.map(function(r){
   var active=me.role&&me.role.id===r.id;
   return '<button class="rolecard'+(active?' active':'')+'" onclick="chooseRole(\\''+r.id+'\\')" '+(raid?'disabled':'')+'><b>'+r.icon+' '+esc(r.name)+'</b>'+(active?' ✅':'')+'<br><small>'+esc(r.desc)+'<br>专属技能【'+esc(r.skill.name)+'】'+esc(r.skill.desc)+'</small></button>'}).join('')+'</div>';
 var slotNames={weapon:'⚔️武器',helmet:'⛑️头盔',chest:'🧥上衣',legs:'👖裤子',boots:'🥾鞋子',gloves:'🧤护手',necklace:'📿项链',ring:'💍戒指',belt:'🎗️腰带',backpack:'🎒背包'};
 $('equipment').innerHTML=Object.keys(slotNames).map(function(k){var it=me.equipment[k];
  return '<div class="slot"><div class="slotname">'+slotNames[k]+'</div>'+(it?
   '<b style="color:'+it.color+'">'+esc(it.label)+'</b><br><span class="muted">'+esc(itemDesc(it))+'</span><br><button class="small" onclick="bagOp(\\'unequip\\',\\''+k+'\\')">卸下</button><button class="small" onclick="bagOp(\\'enhance\\',\\''+it.id+'\\')">强化</button><button class="small" onclick="bagOp(\\'reroll\\',\\''+it.id+'\\')">洗练</button>'
   :'<span class="empty">— 空 —</span>')+'</div>'}).join('');
 $('sets').innerHTML=me.sets.length?me.sets.map(function(s){return '套装【'+esc(s.name)+'】'+s.count+'件：2件 '+esc(s.bonus2)+'；4件 '+esc(s.bonus4)}).join('<br>'):'集齐同套装2/4件有套装效果（军团/废土行者/生化）';
 $('bag').innerHTML=me.inventory.length?me.inventory.map(function(it){return itemCell(it,"selectItem('"+it.id+"')")}).join(''):'<span class="muted">背包空空，去搜刮吧</span>';
 var sel=me.inventory.find(function(i){return i.id===selectedId});
 $('bagOps').innerHTML=sel?'<b>'+esc(sel.label)+'</b><br>'+
  (sel.type==='equip'?'<button class="small" onclick="bagOp(\\'equip\\')">穿上</button>':'')+
  '<button class="small gold" onclick="bagOp(\\'sell\\')">卖商店 '+sel.sellPrice+'币</button>'+
  '<button class="small" onclick="bagOp(\\'decompose\\')">分解</button>'+
  (sel.type==='equip'?'<button class="small" onclick="bagOp(\\'enhance\\')">强化</button><button class="small" onclick="bagOp(\\'reroll\\')">洗练</button>':'')+
  '<button class="small" onclick="listAuction()">上架拍卖</button>':'<span class="muted">点选背包物品进行操作；材料出售在商店页</span>';
 var inRaid=!!raid,hasEnemy=inRaid&&!!raid.enemy,hasEvent=inRaid&&!!raid.event,evacuating=inRaid&&!!raid.evacuating;
 $('btnExplore').disabled=!inRaid||hasEnemy||hasEvent||evacuating;
 $('btnMed').disabled=!inRaid;$('btnEat').disabled=!inRaid;
 $('btnEvac').disabled=!inRaid||hasEnemy||hasEvent||evacuating;
 $('btnEvacGo').disabled=!evacuating||hasEnemy||hasEvent;
 $('btnDiscard').disabled=!inRaid||!raid.loot.length;
 $('btnEvacCancel').disabled=!evacuating;
 document.querySelectorAll('.mapcard').forEach(function(b){b.disabled=inRaid});
 $('warnBar').innerHTML=(inRaid&&raid.warnings&&raid.warnings.length)?
  '<div class="warnbar">'+raid.warnings.map(function(w){return esc(w.text)}).join('<br>')+'</div>':'';
 $('btnMed').textContent=inRaid?('💊 用药品（剩'+raid.medCount+'个）'):'💊 用药品';
 $('btnMed').className=(inRaid&&(raid.lowHp||raid.medCount<2))?'urgent':'';
 if(evacuating)$('btnEvacGo').textContent=raid.evacuating.wavesCleared>=raid.evacuating.wavesNeeded?'🚁 登机撤离！':'🌊 坚守尸潮（'+(raid.evacuating.wavesCleared+1)+'/'+raid.evacuating.wavesNeeded+'波）';
 if(inRaid){
  var ev=raid.evac;
  $('raidBar').innerHTML='<div style="margin-top:10px">📍 <b>'+esc(raid.map)+' · '+esc(raid.scene)+'</b> '+raid.phase.icon+raid.phase.name+
   ' · 第'+raid.step+'步 · 本局击杀 '+raid.kills+(raid.combo>=2?' · 🔥'+raid.combo+'连击':'')+'</div>'+
   '<div class="stat"><span>🎒 战利品 '+raid.loot.length+'件 · 总价值</span><b style="color:#e8d44d">'+raid.lootValue+' 币</b></div>'+
   '<div class="stat"><span>负重</span><b style="color:'+(raid.overweight?'#ef5350':'inherit')+'">'+raid.lootWeight+'/'+raid.capacity+'kg'+(raid.overweight?'（超重！撤离更慢）':'')+'</b></div>'+
   '<div class="stat"><span>本局废土币 / 材料</span><b>'+raid.lootCoins+'币 '+Object.keys(raid.lootMaterials).map(function(k){return me.materialDefs[k].name+'x'+raid.lootMaterials[k]}).join(' ')+'</b></div>'+
   (raid.mission?'<div class="missionbox">🎯 <b>撤离任务【'+esc(raid.mission.name)+'】</b> '+(raid.mission.done?'✅已完成':'⏳进度 '+raid.mission.progress+'/'+raid.mission.target)+'<br>'+esc(raid.mission.desc)+'<br>步骤：①完成撤离任务 '+(raid.mission.done?'✅':'⬜')+' → ②呼叫直升机 '+(evacuating?'✅':'⬜')+' → ③坚守尸潮 '+(evacuating?raid.evacuating.wavesCleared+'/'+raid.evacuating.wavesNeeded+'波':'⬜')+' → ④登机撤离</div>':'')+
   (raid.companion?'<div class="missionbox">🤝 同伴【'+esc(raid.companion.name)+'】（'+esc(raid.companion.job)+'）跟随中，撤离尸潮时会帮忙，成功撤离有奖励。</div>':'')+
   '<div class="muted">撤离条件：'+esc(ev.condition)+(ev.fee?'（'+ev.fee+'币）':'')+' · 难度【'+ev.difficulty+'】· 直升机需坚守'+ev.heliWaves+'波尸潮 · 预估成功率'+ev.successEstimate+'%</div>'+
   (evacuating?bar('🚁 直升机到达进度（尸潮波次）',raid.evacuating.wavesCleared,raid.evacuating.wavesNeeded,'evac'):'')+
   '<div class="baggrid" style="margin-top:6px">'+raid.loot.map(function(it){return itemCell(it,'')}).join('')+'</div>'+
   (raid.enemy?'<div class="enemybox">🧟 <b style="color:#ef5350;font-size:16px">'+esc(raid.enemy.name)+'</b>（'+esc(raid.enemy.typeName)+'）'+
    (raid.enemy.boss?' 👑BOSS阶段'+raid.enemy.phase:'')+(raid.enemy.elite?' ⭐精英':'')+
    '<br><span class="muted">'+esc(raid.enemy.typeDesc)+' · 弱点：'+(raid.enemy.weakness==='head'?'头部':raid.enemy.weakness==='legs'?'腿部':'躯干核心')+
    (raid.enemy.shield?' · 护盾'+raid.enemy.shield:'')+(raid.enemy.adds?' · 小僵尸x'+raid.enemy.adds:'')+
    (raid.enemy.charging?' · ⚠️即将自爆！':'')+(raid.enemy.stun?' · 💫眩晕':'')+(raid.enemy.bleed?' · 🩸流血':'')+(raid.enemy.armorBreak?' · 🔨破甲':'')+'</span>'+
    bar('僵尸生命',raid.enemy.hp,raid.enemy.maxHp,'hp')+'攻击 '+raid.enemy.atk+' · 防御 '+raid.enemy.def+'</div>':'');
  $('combatBar').innerHTML=hasEnemy?
   '<div>瞄准：<select id="aim"><option value="core">躯干（稳）</option><option value="head">头部（高暴击，易落空）</option><option value="legs">腿部（减速控制）</option></select></div>'+
   '<button class="danger" onclick="combat(\\'attack\\')">⚔️ 普攻</button>'+
   me.activeSkills.map(function(s){var cd=raid.cooldowns[s.id]||0;
    return '<button onclick="combat(\\'skill\\',\\''+s.id+'\\')" '+(raid.energy<s.cost||cd>0?'disabled':'')+' title="'+esc(s.desc)+'">🔥'+s.name+'（'+s.cost+'能量'+(cd?'·冷却'+cd:'')+'）</button>'}).join('')+
   (me.role?'<button class="gold" onclick="combat(\\'role\\')" '+(raid.energy<me.role.skill.cost||(raid.cooldowns[me.role.skill.id]||0)>0?'disabled':'')+' title="'+esc(me.role.skill.desc)+'">'+me.role.icon+'定位技能·'+esc(me.role.skill.name)+'（'+me.role.skill.cost+'能量'+((raid.cooldowns[me.role.skill.id]||0)?'·冷却'+raid.cooldowns[me.role.skill.id]:'')+'）</button>':'')+
   '<button onclick="combat(\\'defend\\')">🛡️ 防御（减伤+回能量）</button>'+
   '<button onclick="act(\\'flee\\')">🏃 逃跑（耗体力）</button>'
   :'<span class="muted">'+(evacuating?'撤离读条中，坚守住！':'没有敌人，深入搜刮或见好就收撤离。')+'</span>';
 }else{
  $('raidBar').innerHTML='<div class="muted" style="margin-top:8px">不在局内。选地图出发——清晨出发，夜晚最危险也最肥，记得带食物药品。</div>';
  $('combatBar').innerHTML='';
 }
 var cp=$('combatPanel');
 if(inRaid&&raid.enemy){
  cp.style.display='block';
  cp.innerHTML='<div style="font-size:16px">⚔️ <b>'+esc(me.name)+'</b> <span class="titlebadge" style="font-size:12px">'+esc(me.title.icon+' '+me.title.name)+'</span>'+
   (me.role?'<span class="rolebadge">'+esc(me.role.icon+me.role.name)+'</span>':'')+' VS 🧟 <b style="color:#ef5350">'+esc(raid.enemy.name)+'</b></div>'+
   bar('❤️ 你的生命',raid.hp,raid.maxHp,'hp')+
   bar('🧟 '+raid.enemy.name+' 生命',raid.enemy.hp,raid.enemy.maxHp,'hp')+
   bar('⚡ 能量',raid.energy,100,'energy')+
   '<div class="muted">敌人攻击 '+raid.enemy.atk+' · 防御 '+raid.enemy.def+(raid.enemy.shield?' · 护盾 '+raid.enemy.shield:'')+' · 弱点 '+(raid.enemy.weakness==='head'?'头部':raid.enemy.weakness==='legs'?'腿部':'躯干核心')+(raid.lowHp?' · <b style="color:#ff5252">⚠️血量危险，快用药！</b>':'')+'</div>';
 }else cp.style.display='none';
 if(inRaid&&raid.dialogue){
  $('dialogueTitle').textContent='🆘 救人剧情 · '+raid.dialogue.npc+'（'+raid.dialogue.job+'）';
  $('dialogueText').textContent=raid.dialogue.text;
  $('dialogueChoices').innerHTML=raid.dialogue.choices.map(function(c){
   return '<button onclick="chooseDialogue(\\''+c.id+'\\')">'+esc(c.text)+'</button>'}).join('');
  $('dialogueModal').style.display='flex';
 }else $('dialogueModal').style.display='none';
 if(hasEvent){$('eventTitle').textContent=raid.event.title;$('eventText').textContent=raid.event.text;
  $('eventChoices').innerHTML=raid.event.choices.map(function(c){
   return '<button onclick="chooseEvent(\\''+c.id+'\\')">'+esc(c.text)+'</button>'}).join('');
  $('eventModal').style.display='flex';
 }else $('eventModal').style.display='none';
 renderShop();renderMarket();
}
function renderBoard(b){
 function tbl(title,rows,key,label){return '<div class="muted">'+title+'</div><table>'+rows.map(function(r,i){return '<tr><td>'+(i+1)+'</td><td>'+esc(r.title?r.title.icon+' ':'')+esc(r.name)+'<br><span class="muted">'+esc(r.title?r.title.name:'')+(r.role?' · '+esc(r.role):'')+'</span></td><td>'+r.level+'级</td><td>'+label+' '+r[key]+'</td></tr>'}).join('')+'</table>'}
 $('board').innerHTML=tbl('击杀榜',b.byKills,'kills','击杀')+tbl('等级榜',b.byLevel,'evacuations','撤离')+tbl('富豪榜',b.byCoins||[],'coins','币');
}
function showTab(t){$('shopBox').style.display=t==='shop'?'block':'none';$('marketBox').style.display=t==='market'?'block':'none';
 if(t==='market')api('/api/market',{id:me.id}).then(function(r){marketData=r.market;renderMarket()});}
function renderShop(){
 if(!shopData||!me)return;
 $('shopBox').innerHTML='<div class="muted">你的废土币：<b style="color:#e8d44d">'+me.coins+'</b> · 卖战利品点背包物品；材料回收：</div>'+
  Object.keys(me.materials).map(function(k){return '<button class="small" onclick="sellMat(\\''+k+'\\')" '+(me.materials[k]?'':'disabled')+'>卖'+me.materialDefs[k].name+'x'+me.materials[k]+'（'+me.materialDefs[k].price+'币/个）</button>'}).join('')+
  '<div class="muted" style="margin-top:8px">药品/食物：</div>'+
  shopData.meds.map(function(m){return '<button class="small" onclick="buyShop(\\'med\\',\\''+m.name+'\\')">'+m.name+' '+m.price+'币</button>'}).join('')+
  shopData.foods.map(function(f){return '<button class="small" onclick="buyShop(\\'food\\',\\''+f.name+'\\')">'+f.name+' '+f.price+'币</button>'}).join('')+
  '<div class="muted" style="margin-top:8px">装备货架 <button class="small" onclick="buyShop(\\'refresh\\')">刷新30币</button></div>'+
  '<div class="baggrid">'+shopData.stock.map(function(it){return itemCell(it,"buyEquip('"+it.id+"')")}).join('')+'</div>'+
  '<div class="muted">点装备直接购买</div>';
}
function renderMarket(){
 if(!me)return;
 $('marketBox').innerHTML=marketData.length?marketData.map(function(l){
  return '<div class="cell '+(l.item.quality==='传说'?'legend':'')+'" style="margin:4px 0;color:'+l.item.color+'"><b>'+esc(l.item.label)+'</b> '+esc(itemDesc(l.item))+
  '<br><span class="muted">卖家 '+esc(l.seller)+' · 参考价 '+l.item.value+'币</span> <b style="color:#e8d44d">'+l.price+'币</b> '+
  (l.mine?'<button class="small" onclick="cancelAuction(\\''+l.id+'\\')">下架</button>'
         :'<button class="small gold" onclick="buyAuction(\\''+l.id+'\\')">购买</button>')+'</div>'}).join('')
  :'<span class="muted">拍卖行空空如也。把好装备上架，卖给其他幸存者！</span>';
}
function join(){
 var name=$('nick').value.trim()||localStorage.getItem('mzjh_name')||'';
 if(!name){alert('先起个名号');return}
 api('/api/join',{name:name}).then(function(r){
  if(r.error){alert(r.error);return}
  me=r.player;raid=r.raid;shopData=r.shop;marketData=r.market;
  localStorage.setItem('mzjh_name',name);
  $('joinBox').style.display='none';$('game').style.display='grid';
  $('maps').innerHTML=r.maps.map(function(m){var st=MAP_STYLE[m.id]||['🗺️','#333'];
   var locked=me.level<m.unlock;
   return '<button class="mapcard" style="background:'+st[1]+'" onclick="startRaid(\\''+m.id+'\\')"><span class="icon">'+st[0]+'</span> <b>'+'★'.repeat(m.diff)+' '+esc(m.name)+'</b>'+
   '<small>'+esc(m.desc)+'<br>推荐 '+m.unlock+' 级 · 🎯任务：'+esc(m.mission||'')+' · 撤离：'+esc(m.evacName)+'</small>'+
   (locked?'<span class="lock">🔒 '+m.unlock+'级解锁</span>':'')+'</button>'}).join('');
  renderBoard(r.leaderboard);render();
  logLine('欢迎来到废土，'+me.name+'。清晨出发搜刮，夜晚怪物狂暴但掉落更肥。背包越值钱撤离越难——贪还是走，你自己掂量。','sys');
  connectSSE();
 });
}
function connectSSE(){
 var es=new EventSource('/api/events?id='+me.id);
 es.addEventListener('chat',function(e){var d=JSON.parse(e.data);
  chatLine(d.system?'<span class="sys">【系统】'+esc(d.text)+'</span>':'<span class="muted">'+esc(d.title?d.title.icon+d.title.name:'')+(d.role?'·'+esc(d.role):'')+'</span> <b class="'+(me&&d.name===me.name?'me':'')+'">'+esc(d.name)+'：</b>'+esc(d.text))});
 es.addEventListener('presence',function(e){var d=JSON.parse(e.data);$('online').textContent=d.count;$('onlineNames').textContent=d.names.length?'（'+d.names.join('、')+'）':''});
 es.addEventListener('leaderboard',function(e){renderBoard(JSON.parse(e.data))});
 es.addEventListener('notice',function(e){var d=JSON.parse(e.data);if(me&&d.playerId===me.id)logLine(d.text,'sys')});
 es.addEventListener('market',function(){if(me)api('/api/market',{id:me.id}).then(function(r){marketData=r.market;renderMarket()})});
}
function startRaid(mapId){api('/api/raid/start',{id:me.id,map:mapId}).then(handle)}
function act(kind){api('/api/'+kind,{id:me.id}).then(handle)}
function combat(action,skill){var aim=$('aim')?$('aim').value:'core';
 api('/api/combat',{id:me.id,action:action,skill:skill,aim:aim}).then(handle)}
function evac(mode){api('/api/evacuate',{id:me.id,mode:mode}).then(handle)}
function chooseEvent(choice){api('/api/event',{id:me.id,choice:choice}).then(handle)}
function chooseDialogue(choice){api('/api/dialogue',{id:me.id,choice:choice}).then(handle)}
function chooseRole(role){api('/api/role',{id:me.id,role:role}).then(handle)}
function selectItem(id){selectedId=selectedId===id?null:id;render()}
function bagOp(op,arg){
 var body={id:me.id};
 if(op==='unequip')body.slot=arg;else body.itemId=arg||selectedId;
 api('/api/'+op,body).then(function(r){handle(r);if(!r.error)selectedId=null;render()});
}
function sellMat(k){api('/api/sell',{id:me.id,material:k,count:999}).then(handle)}
function buyShop(kind,name){api('/api/shop/buy',{id:me.id,kind:kind,name:name}).then(handle)}
function buyEquip(itemId){api('/api/shop/buy',{id:me.id,kind:'equip',itemId:itemId}).then(handle)}
function listAuction(){var sel=me.inventory.find(function(i){return i.id===selectedId});if(!sel)return;
 var price=prompt('给 '+sel.label+' 定价（参考价 '+sel.value+' 币）',sel.value);
 if(price===null)return;
 api('/api/market/list',{id:me.id,itemId:selectedId,price:Number(price)}).then(function(r){handle(r);selectedId=null;render()});}
function buyAuction(id){api('/api/market/buy',{id:me.id,listingId:id}).then(handle)}
function cancelAuction(id){api('/api/market/cancel',{id:me.id,listingId:id}).then(handle)}
function handle(r){
 if(r.error){logLine('⚠️ '+r.error);return}
 (r.logs||[]).forEach(function(t){logLine(t,t.indexOf('📍')===0?'scene':'')});
 if(r.player)me=r.player;
 if('raid' in r)raid=r.raid;
 if(r.shop)shopData=r.shop;
 if(r.market)marketData=r.market;
 render();
 if(r.settlement){var st=r.settlement;
  $('settlementTitle').textContent=(st.perfect?'🌟 完美撤离成功！':'🚁 撤离成功！')+' '+st.map;
  $('settlementBody').innerHTML='<p>🎯 撤离任务【'+esc(st.mission?st.mission.name:'')+'】'+(st.mission&&st.mission.done?'✅完成':'')+
   (st.companion?'<br>🤝 成功救出同伴【'+esc(st.companion)+'】':'')+
   '<br>☠️ 击杀僵尸 '+st.kills+' 只 · ⭐经验 +'+st.exp+' · 🪙废土币 +'+st.coins+(st.bonus?' · 奖励 +'+st.bonus+'币':'')+
   '<br>🎖️ 称号：【'+esc(st.titleBefore)+'】→【'+esc(st.titleAfter)+'】</p>'+
   '<div class="muted">这次带回来的全部物品（总价值约 '+st.totalValue+' 币）：</div>'+
   (st.items.length?'<div class="baggrid">'+st.items.map(function(it){return itemCell(it,'')}).join('')+'</div>':'<p>（没带回物品）</p>')+
   (Object.keys(st.materials).length?'<p>🧰 材料：'+Object.keys(st.materials).map(function(k){return me.materialDefs[k].name+'x'+st.materials[k]}).join('、')+'</p>':'')+
   (st.lostItems.length?'<p style="color:#ef5350">仓促登机掉落：'+st.lostItems.map(function(i){return esc(i.label)}).join('、')+'</p>':'');
  $('settlementModal').style.display='flex';
 }
}
function sendChat(){var t=$('chatInput').value.trim();if(!t)return;$('chatInput').value='';
 api('/api/chat',{id:me.id,text:t});}
window.onload=function(){var n=localStorage.getItem('mzjh_name');if(n){$('nick').value=n;join()}};
</script></body></html>`;

/* ---------------- HTTP 服务 ---------------- */
function sendJson(res,obj,code){
  const body=JSON.stringify(obj);
  res.writeHead(code||200,{'Content-Type':'application/json; charset=utf-8','Content-Length':Buffer.byteLength(body)});
  res.end(body);
}
function readBody(req){
  return new Promise(resolve=>{
    let data='';
    req.on('data',c=>{data+=c;if(data.length>65536)req.destroy();});
    req.on('end',()=>{try{resolve(JSON.parse(data||'{}'));}catch(e){resolve({});}});
    req.on('error',()=>resolve({}));
  });
}
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const pathname=url.pathname;
  try{
    if(req.method==='GET'&&pathname==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      return res.end(HTML);
    }
    if(req.method==='GET'&&pathname==='/health'){
      return sendJson(res,{ok:true,game:'梦中江湖',version:3,online:onlineCount(),
        players:Object.keys(db.players).length,maps:Object.keys(MAPS).length});
    }
    if(req.method==='GET'&&pathname==='/api/leaderboard')return sendJson(res,leaderboard());
    if(req.method==='GET'&&pathname==='/api/events'){
      const playerId=url.searchParams.get('id')||'';
      res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache',
        Connection:'keep-alive','X-Accel-Buffering':'no'});
      res.write(': connected\n\n');
      const client={res,playerId};clients.add(client);
      for(const m of chatHistory.slice(-30))res.write('event: chat\ndata: '+JSON.stringify(m)+'\n\n');
      presence();
      const ping=setInterval(()=>{try{res.write(': ping\n\n');}catch(e){}},25000);
      req.on('close',()=>{clearInterval(ping);clients.delete(client);presence();});
      return;
    }
    if(req.method==='POST'){
      const body=await readBody(req);
      if(pathname==='/api/join'){
        const name=String(body.name||'').trim().slice(0,16);
        if(!name)return sendJson(res,{error:'名号不能为空'},400);
        let p=db.players[name];const isNew=!p;
        if(!p){p=newPlayer(name);db.players[name]=p;byId[p.id]=p;}
        migrate(p);p.lastSeen=Date.now();save();
        if(isNew)systemSay('☣️ 新幸存者 '+name+' 踏入废土！');
        return sendJson(res,{player:publicPlayer(p),raid:raidView(p),
          maps:Object.values(MAPS).map(m=>({id:m.id,name:m.name,diff:m.diff,unlock:m.unlock,
            desc:m.desc,evacName:m.evac.name,mission:m.mission?m.mission.name:null})),
          leaderboard:leaderboard(),shop:shopView(p),market:marketView(p)});
      }
      const p=byId[body.id];
      if(!p)return sendJson(res,{error:'身份失效，请刷新重新进入'},401);
      migrate(p);p.lastSeen=Date.now();
      if(pathname==='/api/chat'){
        const text=String(body.text||'').trim().slice(0,200);
        if(!text)return sendJson(res,{error:'空消息'},400);
        const msg={name:p.name,text,time:Date.now(),title:titleOf(p),role:p.role?ROLES[p.role].name:null};
        chatHistory.push(msg);if(chatHistory.length>100)chatHistory.shift();
        broadcast('chat',msg);
        return sendJson(res,{ok:true});
      }
      if(pathname==='/api/raid/start')return sendJson(res,startRaid(p,body.map));
      if(pathname==='/api/explore')return sendJson(res,explore(p));
      if(pathname==='/api/attack')return sendJson(res,combat(p,{action:'attack',aim:body.aim}));
      if(pathname==='/api/combat')return sendJson(res,combat(p,body));
      if(pathname==='/api/flee')return sendJson(res,flee(p));
      if(pathname==='/api/med')return sendJson(res,useMed(p));
      if(pathname==='/api/eat')return sendJson(res,eat(p,body));
      if(pathname==='/api/event')return sendJson(res,resolveEvent(p,body.choice));
      if(pathname==='/api/dialogue')return sendJson(res,resolveDialogue(p,body.choice));
      if(pathname==='/api/role')return sendJson(res,chooseRole(p,body));
      if(pathname==='/api/evacuate')return sendJson(res,evacuate(p,body));
      if(pathname==='/api/insight')return sendJson(res,comprehend(p));
      if(pathname==='/api/equip')return sendJson(res,equipItem(p,body.itemId));
      if(pathname==='/api/unequip')return sendJson(res,unequipItem(p,body.slot));
      if(pathname==='/api/decompose')return sendJson(res,decompose(p,body.itemId));
      if(pathname==='/api/enhance')return sendJson(res,enhance(p,body.itemId));
      if(pathname==='/api/reroll')return sendJson(res,reroll(p,body.itemId));
      if(pathname==='/api/sell')return sendJson(res,sellItem(p,body));
      if(pathname==='/api/shop')return sendJson(res,{shop:shopView(p),player:publicPlayer(p)});
      if(pathname==='/api/shop/buy')return sendJson(res,shopBuy(p,body));
      if(pathname==='/api/market')return sendJson(res,{market:marketView(p)});
      if(pathname==='/api/market/list')return sendJson(res,marketList(p,body));
      if(pathname==='/api/market/buy')return sendJson(res,marketBuy(p,body));
      if(pathname==='/api/market/cancel')return sendJson(res,marketCancel(p,body));
      if(pathname==='/api/state')return sendJson(res,{player:publicPlayer(p),raid:raidView(p),
        leaderboard:leaderboard(),online:onlineCount(),shop:shopView(p),market:marketView(p)});
    }
    sendJson(res,{error:'not found'},404);
  }catch(e){
    console.error(e);
    sendJson(res,{error:'服务器开小差了'},500);
  }
});
server.listen(PORT,()=>console.log('《梦中江湖》末日搜打撤 v3 已启动，端口 '+PORT));
