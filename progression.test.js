const {test}=require('node:test'),assert=require('node:assert/strict');
const {createRoom,makePlayer,stepRoom,spawnTreasureTrail,stepTreasures,collectCoins}=require('./engine');
const {canOccupy,movePlayer}=require('./shared');
const {server,wireRoom}=require('./server');
function arena(mode='solo'){const r=createRoom('COINS-'+Math.random(),1000,mode);r.players=[makePlayer(0,{},1000,mode)];r.phase='live';r.nextDrop=r.nextHazard=r.nextMonster=r.nextTreasure=Infinity;return r;}
test('treasure trails are walkable, nearby, capped and expire after twelve seconds',()=>{
 for(const mode of ['solo','rival']){const r=arena(mode),p=r.players[0];spawnTreasureTrail(r,5000);assert.ok(r.treasures.length>1);assert.ok(r.treasures.some(t=>t.type==='relic'));assert.ok(Math.hypot(r.treasures[0].x-p.x,r.treasures[0].y-p.y)<=5);
  r.treasures.forEach(t=>{assert.ok(canOccupy(r.map,t.x,t.y));assert.equal(t.expires,17000);});for(let i=1;i<r.treasures.length;i++)assert.equal(Math.hypot(r.treasures[i].x-r.treasures[i-1].x,r.treasures[i].y-r.treasures[i-1].y),1);
  for(let i=0;i<30;i++)spawnTreasureTrail(r,5000);assert.ok(r.treasures.length<=(mode==='rival'?42:18));assert.equal(new Set(r.treasures.map(t=>t.x+','+t.y)).size,r.treasures.length);stepTreasures(r,17000);assert.equal(r.treasures.length,0);assert.equal(p.coins,0);
 }
});
test('coins and relics have exclusive ownership, respect walls and reward living players',()=>{
 const r=arena('rival'),a=r.players[0],b=makePlayer(1,{},1000,'rival');r.players.push(b);a.x=b.x=3.5;a.y=b.y=3.5;r.treasures=[{id:'gold',x:3.5,y:3.5,type:'coin',value:3,expires:10000},{id:'cyan',x:3.5,y:3.5,type:'relic',value:12,expires:10000}];stepTreasures(r,5000);assert.equal(a.coins,15);assert.equal(a.score,180);assert.equal(a.treasuresFound,1);assert.equal(b.coins,0);assert.equal(r.treasures.length,0);
 r.map[3][4]=1;r.treasures=[{id:'wall',x:4.4,y:3.5,type:'coin',value:3,expires:10000}];stepTreasures(r,5001);assert.equal(a.coins,15);assert.equal(r.treasures.length,1);r.treasures=[{id:'dead',x:3.5,y:3.5,type:'coin',value:3,expires:10000}];a.alive=b.alive=false;stepTreasures(r,5002);assert.equal(r.treasures.length,1);
});
test('pickup chains reset after gaps and award a bonus for each eight pickups',()=>{
 const p=makePlayer(0,{},1000);for(let i=0;i<8;i++)collectCoins(p,1,10,1000+i*200);assert.equal(p.coins,8);assert.equal(p.bestStreak,8);assert.equal(p.score,180);for(let i=0;i<8;i++)collectCoins(p,1,10,2600+i*200);assert.equal(p.score,360);collectCoins(p,1,10,10000);assert.equal(p.pickupStreak,1);assert.equal(p.bestStreak,16);assert.equal(p.score,370);
});
test('treasures wait for live play; new rounds keep shape and reset progression',()=>{
 const r=arena('rival');r.phase='lobby';r.players[0].shape='square';stepRoom(r,0,30000);assert.equal(r.treasures.length,0);r.players.push(makePlayer(1,{shape:'triangle'},30000,'rival'));stepRoom(r,0,30001);assert.equal(r.treasures.length,0);stepRoom(r,0,34002);assert.ok(r.treasures.length>0);r.players[0].treasuresFound=3;r.players[0].bestStreak=8;r.phase='ended';r.restartAt=35000;const next=stepRoom(r,0,35000);assert.deepEqual(next.players.map(p=>p.shape),['square','triangle']);assert.equal(next.players[0].treasuresFound,0);assert.equal(next.players[0].bestStreak,0);assert.equal(next.treasures.length,0);
});
test('all character shapes use identical movement and reject unsupported shapes',()=>{
 const r=arena(),players=['circle','square','triangle'].map(shape=>makePlayer(0,{shape},1000));for(const p of players){p.input=[1,1];for(let i=0;i<30;i++)movePlayer(p,r.map,1/60,2000+i*1000/60);}assert.equal(players[0].x,players[1].x);assert.equal(players[1].x,players[2].x);assert.equal(players[0].y,players[2].y);assert.equal(makePlayer(0,{shape:'<script>'}).shape,'circle');
});
test('real multiplayer joins synchronize each selected shape and shared treasures',async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 const post=async(route,data)=>{const response=await fetch(base+'/api/'+route,{method:'POST',body:JSON.stringify(data)});assert.equal(response.status,200);return response.json();};
 try{const a=await post('join',{room:'SHAPETEST',mode:'rival',shape:'square'}),b=await post('join',{room:'SHAPETEST',mode:'rival',shape:'triangle'});const snapshot=await post('state',{id:a.id,room:a.room});assert.deepEqual(snapshot.players.map(p=>p.shape),['square','triangle']);assert.equal(a.snapshot.players[0].shape,'square');assert.equal(b.snapshot.players[1].shape,'triangle');const r=arena();spawnTreasureTrail(r,5000);assert.ok(wireRoom(r,true).treasures.length);assert.ok(wireRoom(r,false).treasures.length);}
 finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
