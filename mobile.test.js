const {test}=require('node:test'),assert=require('node:assert/strict');
const {createRoom,makePlayer,stepRoom,spawnMonsters,stepMonsters}=require('./engine');
const {canOccupy}=require('./shared');
function arena(mode='solo'){const room=createRoom('RAID-'+Math.random(),1000,mode);room.players=[makePlayer(0,{},1000,mode)];room.phase='live';room.nextHazard=room.nextDrop=Infinity;return room;}
test('monster raids spawn off players, last exactly five seconds and reward clean escapes once',()=>{
 const r=arena(),p=r.players[0];spawnMonsters(r,13000);assert.ok(r.monsters.length);assert.equal(r.monsters[0].expires,18000);assert.equal(r.monsters[0].activeAt,13700);assert.ok(Math.hypot(p.x-r.monsters[0].x,p.y-r.monsters[0].y)>=3);assert.ok(canOccupy(r.map,r.monsters[0].x,r.monsters[0].y,.24));
 r.nextMonster=Infinity;stepMonsters(r,0,17999);assert.equal(p.monsterEscapes,0);stepMonsters(r,0,18000);assert.equal(r.monsters.length,0);assert.equal(p.monsterEscapes,1);assert.equal(p.score,125);stepMonsters(r,0,18001);assert.equal(p.score,125);
});
test('monsters warn before damage, respect immunity, and a hit invalidates the clean-raid reward',()=>{
 const r=arena(),p=r.players[0];spawnMonsters(r,13000);r.nextMonster=Infinity;const m=r.monsters[0];m.x=p.x;m.y=p.y;p.invulnerableUntil=0;
 stepMonsters(r,0,13699);assert.equal(p.hp,3);stepMonsters(r,0,13700);assert.equal(p.hp,2);stepMonsters(r,0,13701);assert.equal(p.hp,2);stepMonsters(r,0,18000);assert.equal(p.monsterEscapes,0);
});
test('burst and Titan banish once; Ghost is untargetable; lethal monster contact ends solo',()=>{
 for(const type of ['burst','titan','invisible','lethal']){const r=arena(),p=r.players[0];spawnMonsters(r,13000);r.nextMonster=Infinity;const m=r.monsters[0];m.x=p.x;m.y=p.y;p.invulnerableUntil=0;
  if(type==='burst')p.dashUntil=15000;else if(type==='lethal')p.hp=1;else p.active={type,until:15000};
  if(type==='lethal'){stepRoom(r,0,14000);assert.equal(p.alive,false);assert.equal(r.phase,'ended');}
  else{stepMonsters(r,0,14000);assert.equal(p.hp,3);assert.equal(p.monstersBanished,type==='invisible'?0:1);assert.equal(r.monsters.length,type==='invisible'?1:0);if(type!=='invisible'){stepMonsters(r,0,14001);assert.equal(p.score,75);}}
 }
});
test('monster chase respects walls, multiplayer shares waves, lobby waits, and a new round resets tasks',()=>{
 const r=arena('rival');r.players.push(makePlayer(1,{},1000,'rival'));r.phase='lobby';r.players.pop();stepRoom(r,.016,30000);assert.equal(r.monsters.length,0);r.players.push(makePlayer(1,{},30000,'rival'));stepRoom(r,0,30001);assert.equal(r.phase,'live');assert.equal(r.monsters.length,0);stepRoom(r,0,42002);assert.ok(r.monsters.length>=1);assert.equal(r.monsterWave.participants.length,2);
 for(let i=0;i<50;i++){stepMonsters(r,.016,42800+i*16);r.monsters.forEach(m=>assert.ok(canOccupy(r.map,m.x,m.y,.24)));}
 r.players[0].monsterEscapes=4;r.players[0].monstersBanished=3;r.phase='ended';r.restartAt=44000;const fresh=stepRoom(r,0,44000);assert.equal(fresh.monsters.length,0);assert.equal(fresh.players[0].monsterEscapes,0);assert.equal(fresh.players[0].monstersBanished,0);
});
