const {test}=require('node:test'),assert=require('node:assert/strict');
const {makeMap,movePlayer,canOccupy,segmentDistance}=require('./shared');
const {MovementPredictor,mergeSnapshot}=require('./netcode');
const {GameConnection}=require('./connection');
const {createRoom,makePlayer,wireRoom,publicRoom,stepRoom,server}=require('./server');

test('local prediction responds in the first frame without waiting for a network reply',()=>{
 const map=makeMap(),p=makePlayer(0,{},0),prediction=new MovementPredictor();
 prediction.reconcile(p,map,1000,1000);prediction.input(1,[1,0],1000);
 const first=prediction.update(map,1/60,[1,0],1017);assert.ok(first.x>p.x+.05);
 for(let i=0;i<30;i++)prediction.update(map,1/60,[1,0],1017+i*17);
 assert.ok(prediction.position().x>p.x+4.5);assert.equal(p.x,2.5);
});
test('prediction replays unacknowledged inputs and smooths server corrections without crossing walls',()=>{
 const map=makeMap(),p=makePlayer(0,{},0),prediction=new MovementPredictor();
 prediction.reconcile(p,map,1000,1000);prediction.input(1,[1,0],1010);
 for(let i=0;i<10;i++)prediction.update(map,1/60,[1,0],1017+i*17);
 const before=prediction.position();prediction.reconcile({...p,inputSeq:0},map,1000,1160);
 assert.ok(Math.hypot(prediction.position().x-before.x,prediction.position().y-before.y)<.001);
 prediction.reconcile({...prediction.player,inputSeq:1},map,1160,1160);assert.equal(prediction.pending.length,0);
 prediction.player.x=1.31;prediction.player.y=2.5;prediction.errorX=prediction.errorY=0;
 for(let i=0;i<80;i++)prediction.update(map,1/60,[-1,0],2000+i*17);
 assert.ok(canOccupy(map,prediction.player.x,prediction.player.y));assert.ok(prediction.player.x>=1.3);
});
test('compact snapshots omit static maps and avatars and retain exclusive pickup changes',()=>{
 const room=createRoom('WIRE',0,'rival');room.phase='live';room.players=[0,1,2].map(i=>({...makePlayer(i,{},0,'rival'),avatar:'data:image/jpeg;base64,'+'A'.repeat(5000)}));
 const first=wireRoom(room,true),fullSize=JSON.stringify(publicRoom(room)).length;
 const key=Object.keys(room.pellets)[0];room.pendingPellets=[key];delete room.pellets[key];
 const compact=wireRoom(room,false),merged=mergeSnapshot(first,compact);
 assert.equal(compact.map,undefined);assert.equal(compact.players[0].avatar,undefined);assert.equal(merged.players[0].avatar,first.players[0].avatar);
 assert.equal(merged.pellets[key],undefined);assert.equal(merged.map,first.map);
 assert.ok(JSON.stringify(compact).length<fullSize*.25);
 assert.equal(mergeSnapshot(first,{...compact,round:2}),null);
});
test('wider pickup reach collects a glancing power instantly and respects occupied inventory',()=>{
 const r=createRoom('MAGNET',0),p=makePlayer(0,{},0);r.players=[p];r.nextDrop=r.nextHazard=Infinity;
 r.drops=[{id:'one',type:'speed',x:3.6,y:2.5,expires:10000}];stepRoom(r,0,3000);
 assert.equal(p.inventory,'speed');assert.equal(r.drops.length,0);
 r.drops=[{id:'two',type:'invisible',x:p.x,y:p.y,expires:10000}];stepRoom(r,0,3100);assert.equal(r.drops.length,1);
});
test('swept collection catches fast movement and cannot pull gems through blocks',()=>{
 assert.equal(segmentDistance(3,2,2,2,4,2),0);
 const r=createRoom('SWEEP',0),p=makePlayer(0,{},0);r.players=[p];r.nextDrop=r.nextHazard=Infinity;
 p.input=[1,0];p.vx=25;p.active={type:'speed',until:10000};p.dashUntil=10000;
 r.pellets={'3,2':1};stepRoom(r,.05,3000);assert.equal(r.pellets['3,2'],undefined);
 p.x=4.65;p.y=4.5;p.input=[0,0];p.vx=p.vy=0;p.active=null;r.pellets={'5,4':1};stepRoom(r,0,3100);assert.equal(r.pellets['5,4'],1);
});
test('server warmup retries a waking service once and deduplicates concurrent joins',async()=>{
 let requests=0;const connection=new GameConnection('https://game.test',async()=>{requests++;if(requests===1)throw Error('Waking');return {ok:true,json:async()=>({ok:true})}},{delay:1,budget:1000});
 await Promise.all([connection.warm(),connection.warm()]);assert.equal(connection.status,'ready');assert.equal(requests,2);await connection.warm();assert.equal(requests,2);
});
test('warmup reports a blocked connection without repeatedly retrying it',async()=>{
 let requests=0;const connection=new GameConnection('',async()=>{requests++;return {status:403}},{delay:1,budget:100});
 await assert.rejects(connection.warm(),/connection/);assert.equal(requests,1);assert.equal(connection.status,'offline');
});
test('input sequencing rejects stale movement; leaving frees the solo room for a new run',async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 async function post(action,data){const response=await fetch(base+'/api/'+action,{method:'POST',body:JSON.stringify(data)});return {status:response.status,data:await response.json()};}
 let reader;
 try{const session=(await post('join',{room:'EXITFLOW',name:'Flow'})).data;
  await post('move',{...session,seq:2,dir:[1,0]});const stale=await post('move',{...session,seq:1,dir:[-1,0]});assert.equal(stale.data.inputSeq,2);
  const response=await fetch(`${base}/api/events?room=${session.room}&id=${session.id}&protocol=2`);reader=response.body.getReader();const first=JSON.parse(new TextDecoder().decode((await reader.read()).value).split('\n\n')[0].slice(6));assert.equal(first.protocol,2);assert.equal(first.full,true);assert.equal(first.players[0].input[0],1);
  await reader.cancel();reader=null;await post('leave',session);assert.equal((await post('move',{...session,seq:3,dir:[1,0]})).status,400);
  const again=await post('join',{room:'EXITFLOW',name:'Again'});assert.equal(again.status,200);assert.notEqual(again.data.id,session.id);
 }finally{await reader?.cancel();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
