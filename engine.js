(function(root){
const {makeMap,spawns,getSpawns,normalizeShape,movePlayer,powers,canOccupy,rankPlayers,pelletAt,segmentDistance,clearPath}=typeof module!=='undefined'?require('./shared'):root;
const crypto=typeof module!=='undefined'?require('node:crypto'):{randomUUID:()=>root.crypto?.randomUUID?root.crypto.randomUUID():'solo-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)};
const rooms=new Map(),colors=['#d6ff42','#bda4ff','#ff8baf','#69e4ec','#ffbd6b','#7ee6a0'];
function createRoom(code,now=Date.now(),mode='solo'){const map=makeMap(mode),pellets={};map.forEach((row,y)=>row.forEach((v,x)=>{if(!v&&pelletAt(x,y))pellets[`${x},${y}`]=1}));const r={code,mode,width:map[0].length,height:map.length,map,pellets,players:[],started:now,ends:now+(mode==='rival'?120000:90000),round:1,treasures:[],nextTreasure:now+4000,monsters:[],nextMonster:now+12000,monsterWave:null,drops:[],nextDrop:now+2500,nextHazard:now+5000,hazards:[],phase:mode==='rival'?'lobby':'live',serverTime:now,events:[],crown:mode==='rival'?{x:27.5,y:18.5,holder:null,capturing:null,progress:0,lockedUntil:now+4000}:null};r.pendingPellets=[];r.needsFull=true;for(const [x,y]of getSpawns(mode))pellets[`${x},${y}`]=1;rooms.set(code,r);return r;}
function makePlayer(i,data,now=Date.now(),mode='solo'){const spawn=getSpawns(mode)[i];return {id:crypto.randomUUID(),name:String(data.name||'Muncher').slice(0,18),shape:normalizeShape(data.shape),avatar:/^data:image\/(png|jpeg|webp);base64,/.test(data.avatar)?data.avatar:'',color:colors[i],x:spawn[0]+.5,y:spawn[1]+.5,vx:0,vy:0,input:[0,0],score:0,coins:0,treasuresFound:0,bestStreak:0,pickupStreak:0,streakUntil:0,distanceTravelled:0,hp:3,alive:true,inventory:null,active:null,collected:0,used:0,dodged:0,invulnerableUntil:now+2500,dashReady:0,dashUntil:0,survived:0,tags:0,steals:0,captures:0,crownMs:0,tagReady:0,dashHit:false,knockX:0,knockY:0,stunUntil:0,crownScore:0,monsterEscapes:0,monstersBanished:0,inputSeq:0};}
function spawnDrop(r,now){if(r.drops.length>=2)return;const free=[];for(let y=2;y<r.height-2;y++)for(let x=2;x<r.width-2;x++)if(!r.map[y][x]&&!r.drops.some(d=>Math.hypot(d.x-x-.5,d.y-y-.5)<3)&& (r.mode!=='rival'||r.players.some(p=>p.alive&&Math.hypot(p.x-x-.5,p.y-y-.5)<15)))free.push([x+.5,y+.5]);const pos=free[Math.floor(Math.random()*free.length)];if(pos)r.drops.push({id:crypto.randomUUID(),type:Object.keys(powers)[Math.floor(Math.random()*3)],x:pos[0],y:pos[1],expires:now+10000});}
function addHazard(r,now){const wave=Math.floor((now-r.started)/9000),count=Math.min(3,1+Math.floor(wave/3)),alive=r.players.filter(p=>p.alive);for(let i=0;i<count;i++){const axis=(wave+i)%2?'x':'y',max=axis==='x'?r.width-2:r.height-2,target=alive[Math.floor(Math.random()*alive.length)];const line=target&&Math.random()<.75?Math.floor(target[axis]):2+Math.floor(Math.random()*(max-2));r.hazards.push({id:crypto.randomUUID(),axis,line:line+.5,warnAt:now,activeAt:now+2400,ends:now+5000});}}
function event(r,now,type,actor,target,extra={}){r.events.push({id:crypto.randomUUID(),at:now,type,actor:actor?.id,target:target?.id,x:target?.x??actor?.x,y:target?.y??actor?.y,...extra});r.events=r.events.slice(-8);}
const activeType=(p,now)=>p.active?.until>now?p.active.type:null;
function knock(p,x,y,strength,now){p.knockX=x*strength;p.knockY=y*strength;p.stunUntil=now+180;}
function resolveCombat(r,now){if(r.mode!=='rival'||r.phase!=='live')return;
 const canAttack=(a,b)=>a.alive&&b.alive&&now>=a.invulnerableUntil&&now>=b.invulnerableUntil&&activeType(a,now)!=='invisible'&&activeType(b,now)!=='invisible'&&now>=a.tagReady&&((a.dashUntil>now&&!a.dashHit)||activeType(a,now)==='titan')&&Math.hypot(a.vx,a.vy)>2;
 for(let i=0;i<r.players.length;i++)for(let j=i+1;j<r.players.length;j++){const a=r.players[i],b=r.players[j],dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy);if(dist>1.1||dist<.001)continue;const nx=dx/dist,ny=dy/dist;
  const aa=canAttack(a,b)&&(a.vx*nx+a.vy*ny)>1.5,bb=canAttack(b,a)&&(-b.vx*nx-b.vy*ny)>1.5;if(!aa&&!bb)continue;
  if(aa&&bb){for(const p of [a,b]){p.dashHit=true;p.tagReady=now+1300;p.invulnerableUntil=now+1000}knock(a,-nx,-ny,9,now);knock(b,nx,ny,9,now);event(r,now,'clash',a,b);continue;}
  const attacker=aa?a:b,victim=aa?b:a,sx=aa?nx:-nx,sy=aa?ny:-ny;attacker.dashHit=true;attacker.tagReady=now+2300;
  if(activeType(victim,now)==='titan'){knock(attacker,-sx,-sy,11,now);attacker.invulnerableUntil=now+1000;event(r,now,'blocked',victim,attacker);continue;}
  victim.hp--;victim.invulnerableUntil=now+2000;const stolen=Math.min(victim.score,Math.max(30,Math.floor(victim.score*.25)));victim.score-=stolen;attacker.score+=stolen+50;attacker.tags++;attacker.steals+=stolen;knock(victim,sx,sy,activeType(attacker,now)==='titan'?17:12,now);
  if(r.crown?.holder===victim.id){r.crown.holder=attacker.id;r.crown.progress=0;attacker.captures++;}
  if(victim.hp<=0){victim.alive=false;victim.vx=victim.vy=0;victim.eliminatedAt=now;attacker.score+=150;}
  event(r,now,'tag',attacker,victim,{stolen,eliminated:!victim.alive});
 }
}
function updateCrown(r,dt,now){if(!r.crown)return;const c=r.crown,holder=r.players.find(p=>p.id===c.holder&&p.alive);if(c.holder&&!holder){c.holder=null;c.capturing=null;c.progress=0;c.lockedUntil=now+1000;}
 if(holder){c.x=holder.x;c.y=holder.y;if(activeType(holder,now)==='invisible'){c.holder=null;c.lockedUntil=now+1000;c.progress=0;event(r,now,'drop',holder,null);return;}holder.crownMs+=dt*1000;holder.crownScore=(holder.crownScore||0)+dt*25;const score=Math.floor(holder.crownScore);holder.score+=score;holder.crownScore-=score;return;}
 if(now<c.lockedUntil)return;const contenders=r.players.filter(p=>p.alive&&activeType(p,now)!=='invisible'&&Math.hypot(p.x-c.x,p.y-c.y)<1.6);c.contested=contenders.length>1;if(contenders.length!==1){c.capturing=null;c.progress=0;return;}const p=contenders[0];if(c.capturing!==p.id){c.capturing=p.id;c.progress=0;}c.progress+=dt/1.5;if(c.progress>=1){c.holder=p.id;c.progress=0;c.contested=false;p.captures++;event(r,now,'capture',p,null);}
}
function usePower(p,now,map){if(!p.alive||!p.inventory||p.active?.until>now)return false;const type=p.inventory;
 if(type==='titan'&&map&&!canOccupy(map,p.x,p.y,.46)){let position=null;for(let d=.02;d<=.5&&!position;d+=.02)for(let i=0;i<16;i++){const a=i*Math.PI/8,x=p.x+Math.cos(a)*d,y=p.y+Math.sin(a)*d;if(canOccupy(map,x,y,.46)){position=[x,y];break}}if(!position)return false;[p.x,p.y]=position;}
 p.inventory=null;p.active={type,until:now+powers[type].duration};p.used++;return true;}
function spawnMonsters(r,now){
 const participants=r.players.filter(p=>p.alive);r.monsterWave={id:crypto.randomUUID(),expires:now+5000,participants:participants.map(p=>p.id),hit:[]};r.monsters=[];
 for(const p of participants.slice(0,4)){
  const cells=[];for(let y=1;y<r.height-1;y++)for(let x=1;x<r.width-1;x++){const d=Math.hypot(x+.5-p.x,y+.5-p.y);if(!r.map[y][x]&&d>=4&&d<=6&&!r.players.some(q=>Math.hypot(x+.5-q.x,y+.5-q.y)<3))cells.push([x+.5,y+.5]);}
  const cell=cells[Math.floor(Math.random()*cells.length)];if(cell)r.monsters.push({id:crypto.randomUUID(),x:cell[0],y:cell[1],activeAt:now+700,expires:now+5000});
 }
}
function monsterDirection(map,m,target){
 const sx=Math.floor(m.x),sy=Math.floor(m.y),tx=Math.floor(target.x),ty=Math.floor(target.y),queue=[[tx,ty]],seen=new Set([tx+','+ty]);
 if(sx===tx&&sy===ty)return {x:target.x,y:target.y};
 for(let i=0;i<queue.length;i++){const [x,y]=queue[i];for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy,key=nx+','+ny;if(map[ny]?.[nx]!==0||seen.has(key))continue;if(nx===sx&&ny===sy)return {x:x+.5,y:y+.5};seen.add(key);queue.push([nx,ny]);}}
 return {x:target.x,y:target.y};
}
function stepMonsters(r,dt,now){
 r.monsters??=[];r.nextMonster??=r.started+12000;
 if(r.monsterWave&&now>=r.monsterWave.expires){for(const p of r.players)if(p.alive&&r.monsterWave.participants.includes(p.id)&&!r.monsterWave.hit.includes(p.id)){p.monsterEscapes=(p.monsterEscapes||0)+1;p.score+=125;}r.monsters=[];r.monsterWave=null;}
 if(now>=r.nextMonster){spawnMonsters(r,now);r.nextMonster=now+18000;}
 for(const m of r.monsters){if(now<m.activeAt||now>=m.expires)continue;
  const targets=r.players.filter(p=>p.alive&&activeType(p,now)!=='invisible').sort((a,b)=>Math.hypot(a.x-m.x,a.y-m.y)-Math.hypot(b.x-m.x,b.y-m.y));const target=targets[0];if(!target)continue;
  if(!m.waypoint||now>=(m.repathAt||0)||Math.hypot(m.x-m.waypoint.x,m.y-m.waypoint.y)<.15){m.waypoint=monsterDirection(r.map,m,target);m.repathAt=now+300;}
  const dx=m.waypoint.x-m.x,dy=m.waypoint.y-m.y,d=Math.hypot(dx,dy),distance=Math.min(d,3.7*dt);if(d){const x=m.x+dx/d*distance,y=m.y+dy/d*distance;if(canOccupy(r.map,x,m.y,.24))m.x=x;if(canOccupy(r.map,m.x,y,.24))m.y=y;}
  for(const p of targets){if(Math.hypot(p.x-m.x,p.y-m.y)>1||!clearPath(r.map,p.x,p.y,m.x,m.y))continue;
   if(p.dashUntil>now||activeType(p,now)==='titan'){m.expires=now;p.monstersBanished=(p.monstersBanished||0)+1;p.score+=75;break;}
   if(now>=p.invulnerableUntil){p.hp--;p.invulnerableUntil=now+1600;if(!r.monsterWave.hit.includes(p.id))r.monsterWave.hit.push(p.id);if(p.hp<=0){p.alive=false;p.vx=p.vy=0;p.eliminatedAt=now;}}
  }
 }
 r.monsters=r.monsters.filter(m=>m.expires>now);
}
function collectCoins(p,amount,points,now){p.coins+=amount;p.score+=points;p.pickupStreak=now<=p.streakUntil?p.pickupStreak+1:1;p.streakUntil=now+2500;p.bestStreak=Math.max(p.bestStreak,p.pickupStreak);if(p.pickupStreak%8===0)p.score+=100;}
function spawnTreasureTrail(r,now){
 r.treasures??=[];const cap=r.mode==='rival'?42:18;
 for(const p of r.players.filter(p=>p.alive)){
  if(r.treasures.length>=cap)break;
  const occupied=new Set(r.treasures.map(t=>Math.floor(t.x)+','+Math.floor(t.y))),choices=[];for(let y=1;y<r.height-1;y++)for(let x=1;x<r.width-1;x++){const d=Math.hypot(x+.5-p.x,y+.5-p.y);if(!r.map[y][x]&&!occupied.has(x+','+y)&&d>=2&&d<=5&&clearPath(r.map,p.x,p.y,x+.5,y+.5))choices.push([x,y]);}
  let cell=choices[Math.floor(Math.random()*choices.length)];if(!cell)continue;const trail=[],visited=occupied;
  for(let i=0;i<7&&r.treasures.length+trail.length<cap;i++){
   const [x,y]=cell,key=x+','+y;if(visited.has(key))break;visited.add(key);trail.push({id:crypto.randomUUID(),x:x+.5,y:y+.5,type:'coin',value:3,expires:now+12000});
   const next=[[x+1,y],[x-1,y],[x,y+1],[x,y-1]].filter(([nx,ny])=>r.map[ny]?.[nx]===0&&!visited.has(nx+','+ny));if(!next.length)break;cell=next[Math.floor(Math.random()*next.length)];
  }
  if(trail.length){Object.assign(trail[trail.length-1],{type:'relic',value:12});r.treasures.push(...trail);}
 }
}
function stepTreasures(r,now){
 r.treasures??=[];r.treasures=r.treasures.filter(t=>t.expires>now);
 if(now>=r.nextTreasure){spawnTreasureTrail(r,now);r.nextTreasure=now+9000;}
 for(const p of r.players){if(!p.alive)continue;const reach=activeType(p,now)==='titan'?2.1:1.05;
  r.treasures=r.treasures.filter(t=>{if(Math.hypot(p.x-t.x,p.y-t.y)>reach||!clearPath(r.map,p.x,p.y,t.x,t.y))return true;collectCoins(p,t.value,t.type==='relic'?150:30,now);if(t.type==='relic')p.treasuresFound++;return false;});
 }
}
function stepRoom(r,dt,now){r.serverTime=now;r.players=r.players.filter(p=>!p.disconnected||now-p.disconnected<30000);
 if(r.phase==='ended'){if(now>=r.restartAt){const fresh=createRoom(r.code,now,r.mode);fresh.round=r.round+1;fresh.players=r.players.map((p,i)=>Object.assign(p,{...makePlayer(i,p,now,r.mode),id:p.id}));return fresh}return r;}
 if(r.mode==='rival'&&r.phase==='lobby'){r.started=now;r.ends=now+120000;r.nextDrop=now+2500;r.nextHazard=now+5000;r.nextMonster=now+12000;r.nextTreasure=now+4000;r.crown.lockedUntil=now+4000;if(r.players.length<2){r.players.forEach(p=>movePlayer(p,r.map,dt,now));return r;}r.phase='live';r.players.forEach((p,i)=>{const spawn=getSpawns(r.mode)[i];p.x=spawn[0]+.5;p.y=spawn[1]+.5;p.vx=p.vy=0;p.input=[0,0];p.invulnerableUntil=now+2500;});}
 if(!r.players.length){r.phase=r.mode==='rival'?'lobby':'live';r.started=now;r.ends=now+(r.mode==='rival'?120000:90000);r.nextDrop=now+2500;r.nextHazard=now+5000;r.nextMonster=now+12000;r.nextTreasure=now+4000;if(r.crown)r.crown.lockedUntil=now+4000;return r;}
 if(now>=r.nextDrop){spawnDrop(r,now);r.nextDrop=now+6500}if(now>=r.nextHazard){addHazard(r,now);r.nextHazard=now+(now-r.started>60000?6000:8500)}r.drops=r.drops.filter(d=>d.expires>now);
 for(const p of r.players){if(!p.alive)continue;if(p.active&&p.active.until<=now)p.active=null;const previousX=p.x,previousY=p.y;movePlayer(p,r.map,dt,now);p.survived=Math.floor((now-r.started)/1000);p.distanceTravelled+=Math.hypot(p.x-previousX,p.y-previousY);
  const magnet=p.active?.type==='titan'?2.1:.95;
  for(let y=Math.floor(Math.min(previousY,p.y)-magnet);y<=Math.floor(Math.max(previousY,p.y)+magnet);y++)for(let x=Math.floor(Math.min(previousX,p.x)-magnet);x<=Math.floor(Math.max(previousX,p.x)+magnet);x++){const k=x+','+y;if(r.pellets[k]&&segmentDistance(x+.5,y+.5,previousX,previousY,p.x,p.y)<magnet&&clearPath(r.map,p.x,p.y,x+.5,y+.5)){collectCoins(p,1,10,now);delete r.pellets[k];r.pendingPellets.push(k);}}
  if(!p.inventory){const drop=r.drops.find(d=>segmentDistance(d.x,d.y,previousX,previousY,p.x,p.y)<1.35&&clearPath(r.map,p.x,p.y,d.x,d.y));if(drop){p.inventory=drop.type;p.collected++;p.score+=75;r.drops=r.drops.filter(d=>d!==drop);}}
  const immune=p.active?.type==='invisible'||p.active?.type==='titan';for(const h of r.hazards)if(now>=h.activeAt&&now<h.ends&&Math.abs(p[h.axis]-h.line)<.65&&!immune&&now>=p.invulnerableUntil){p.hp--;p.invulnerableUntil=now+1600;if(p.hp<=0){p.alive=false;p.vx=p.vy=0;p.eliminatedAt=now;break}}
 }
 stepTreasures(r,now);stepMonsters(r,dt,now);resolveCombat(r,now);updateCrown(r,dt,now);
 for(const h of r.hazards.filter(h=>h.ends<=now))r.players.filter(p=>p.alive).forEach(p=>{p.dodged++;p.score+=35});r.hazards=r.hazards.filter(h=>h.ends>now);
 if(now>=r.ends||r.players.every(p=>!p.alive)){r.phase='ended';r.ends=now;r.restartAt=now+7000;r.winner=rankPlayers(r.players,r.mode)[0]?.id}return r;
}

const exports={rooms,createRoom,makePlayer,stepRoom,spawnDrop,usePower,addHazard,resolveCombat,updateCrown,spawnMonsters,stepMonsters,spawnTreasureTrail,stepTreasures,collectCoins};if(typeof module!=='undefined')module.exports=exports;else root.GameEngine=exports;
})(typeof window!=='undefined'?window:globalThis);
