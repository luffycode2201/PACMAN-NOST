const {test}=require('node:test'),assert=require('node:assert/strict');
const {SoloRun}=require('./solo');
const {rooms}=require('./engine');

test('solo starts synchronously with a player and a complete playable arena',()=>{
 const run=new SoloRun({name:'Offline player'},1000);
 try{assert.equal(run.session.local,true);assert.equal(run.room.phase,'live');assert.equal(run.snapshot().players[0].name,'Offline player');assert.equal(run.room.map.length,21);assert.equal(run.room.ends,91000);}finally{run.stop();}
});
test('solo movement, pickups, dash and powers use the same game rules locally',()=>{
 const run=new SoloRun({name:'Local'},1000),p=run.room.players[0];
 try{run.room.nextDrop=run.room.nextHazard=Infinity;run.room.drops=[{id:'drop',type:'speed',x:3.6,y:2.5,expires:10000}];run.step(0,2000);assert.equal(p.inventory,'speed');
  run.action('power',{},2000);assert.equal(p.active.type,'speed');assert.equal(p.inventory,null);
  run.action('move',{dir:[1,0],seq:2},2000);run.action('move',{dir:[-1,0],seq:1},2001);assert.equal(p.input[0],1);
  const x=p.x;for(let i=1;i<=30;i++)run.step(1/60,2000+i*1000/60);assert.ok(p.x>x+6);
  run.action('boost',{},2600);assert.equal(p.dashUntil,3250);assert.equal(p.dashReady,9100);
 }finally{run.stop();}
});
test('solo hazards, elimination and new rounds work without a server connection',()=>{
 const run=new SoloRun({name:'Survival'},1000),p=run.room.players[0],id=p.id;
 try{run.room.nextDrop=run.room.nextHazard=Infinity;p.invulnerableUntil=0;run.room.hazards=[{id:'laser',axis:'y',line:p.y,warnAt:1000,activeAt:2000,ends:12000}];
  run.step(0,2100);run.step(0,3800);run.step(0,5500);assert.equal(p.alive,false);assert.equal(run.room.phase,'ended');
  run.step(0,12500);assert.equal(run.room.round,2);assert.equal(run.room.players[0].hp,3);assert.equal(run.room.players[0].id,id);
 }finally{run.stop();}
});
test('leaving a solo run stops simulation and releases its room',()=>{
 const run=new SoloRun({name:'Exit'},1000),code=run.room.code;assert.ok(rooms.has(code));run.action('leave');assert.equal(run.active,false);assert.equal(rooms.has(code),false);assert.throws(()=>run.action('move',{dir:[1,0]}),/ended/);
});
