const {test}=require('node:test');
const assert=require('node:assert/strict');
const {GameConnection,LiveRoomConnection}=require('./connection');
const {server,createRoom,stepRoom,publicRoom}=require('./server');

const session={id:'player-id',room:'ROOM',mode:'rival'};

test('a joined room opens immediately and keeps updating without EventSource',async()=>{
 const packets=[],statuses=[];let calls=0;
 const initial={code:'ROOM',serverTime:1,map:[[0]],players:[{id:'player-id',x:1}]};
 const live=new LiveRoomConnection('',session,{Source:null,interval:5,onSnapshot:p=>packets.push(p),onStatus:s=>statuses.push(s),fetcher:async()=>{calls++;return {ok:true,json:async()=>({...initial,serverTime:2,players:[{id:'player-id',x:2}]})};}});
 try{await live.start(initial);assert.equal(packets[0],initial);await new Promise(resolve=>setTimeout(resolve,20));assert.ok(calls>0);assert.equal(packets.at(-1).players[0].x,2);assert.ok(statuses.includes('fallback'));}
 finally{live.close();}const stopped=calls;await new Promise(resolve=>setTimeout(resolve,20));assert.equal(calls,stopped);
});

test('stream failure uses HTTP, ignores older snapshots, and exit aborts in-flight updates',async()=>{
 let source,aborted=false,calls=0;
 class Source{constructor(){source=this;}close(){this.closed=true;}}
 const packets=[],initial={code:'ROOM',serverTime:10,map:[[0]],players:[{id:'player-id'}]};
 const live=new LiveRoomConnection('',session,{Source,interval:5,staleAfter:10,onSnapshot:p=>packets.push(p),fetcher:async(_,options)=>{calls++;if(calls===1)return {ok:true,json:async()=>({...initial,serverTime:5})};return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));},{once:true}));}});
 await live.start(initial);source.onerror();await new Promise(resolve=>setTimeout(resolve,20));assert.equal(packets.length,1);assert.ok(calls>=2);live.close();assert.ok(aborted);assert.ok(source.closed);
 source.onmessage({data:JSON.stringify({...initial,serverTime:20})});assert.equal(packets.length,1);
});

test('Crown Clash players share a live arena using HTTP alone',async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 const post=async(route,data)=>{const response=await fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});assert.equal(response.status,200);return response.json();};
 try{
  const a=await post('join',{name:'First',room:'POLLROOM',mode:'rival'}),b=await post('join',{name:'Second',room:'POLLROOM',mode:'rival'});
  assert.ok(a.snapshot.map);assert.equal(a.snapshot.players[0].id,a.id);assert.equal(a.snapshot.players[0].joinRequestId,undefined);
  const {snapshot,...identity}=a;
  await new Promise(resolve=>setTimeout(resolve,80));const first=await post('state',identity);assert.equal(first.phase,'live');assert.equal(first.players.length,2);
  await post('move',{...identity,dir:[1,0],seq:1});await new Promise(resolve=>setTimeout(resolve,150));
  const moved=await post('state',{id:b.id,room:b.room});assert.ok(moved.players.find(p=>p.id===a.id).x>first.players.find(p=>p.id===a.id).x);
  const current=await post('state',identity);assert.equal(current.full,true);assert.ok(current.map);assert.ok(current.pellets);assert.equal(current.players[0].stream,undefined);
  await post('leave',identity);const remaining=await post('state',{id:b.id,room:b.room});assert.equal(remaining.players.length,1);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
test('joining succeeds even when the background health request never completes',async()=>{
 const requests=[];const connection=new GameConnection('',async(url,options)=>{requests.push(url);if(url.endsWith('/health'))return new Promise(()=>{});return {ok:true,status:200,json:async()=>session};});
 connection.warm().catch(()=>{});const joined=await connection.join({room:'ROOM',requestId:'test-request-0001'});
 assert.deepEqual(joined,session);assert.equal(connection.status,'ready');assert.deepEqual(requests,['/api/health','/api/join']);
});
test('cold-start and loading-page retries keep the same request id',async()=>{
 const ids=[];let count=0;const connection=new GameConnection('',async(_,options)=>{ids.push(JSON.parse(options.body).requestId);count++;if(count===1)throw Error('Waking');if(count===2)return {status:200,ok:true,json:async()=>{throw Error('HTML loading screen');}};return {status:200,ok:true,json:async()=>session};},{delay:1,joinBudget:1000});
 assert.deepEqual(await connection.join({requestId:'stable-request-0001'}),session);assert.deepEqual(ids,['stable-request-0001','stable-request-0001','stable-request-0001']);
});
test('cancel aborts a pending join instead of leaving a disabled wait forever',async()=>{
 const controller=new AbortController();const connection=new GameConnection('',(_,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Object.assign(Error('Cancelled'),{name:'AbortError'})),{once:true})));
 const joining=connection.join({requestId:'cancel-request-001'},{signal:controller.signal});controller.abort();await assert.rejects(joining,{name:'AbortError'});
});
test('full rooms fail immediately with an actionable message',async()=>{
 let calls=0;const connection=new GameConnection('',async()=>{calls++;return {status:400,ok:false,json:async()=>({error:'Room full. Try a different code.'})};},{delay:1,joinBudget:1000});
 await assert.rejects(connection.join({}),/Room full/);assert.equal(calls,1);
});
test('HTTP join retries reuse a slot and abandoned joins expire without a stream',async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 const now=Date.now(),room=createRoom('JOINRETRY',now,'solo');let reader;
 async function post(data){const response=await fetch(base+'/api/join',{method:'POST',body:JSON.stringify(data)});return {status:response.status,data:await response.json()};}
 try{
  const request={name:'Retry Player',room:'JOINRETRY',mode:'solo',requestId:'unique-request-0001'};
  const first=await post(request),second=await post(request);assert.equal(first.status,200);assert.equal(second.status,200);assert.equal(first.data.id,second.data.id);assert.equal(room.players.length,1);assert.ok(room.players[0].disconnected);
  assert.equal((await post({...request,requestId:'different-request-001'})).status,400);
  assert.equal(publicRoom(room).players[0].joinRequestId,undefined);
  const response=await fetch(`${base}/api/events?room=${first.data.room}&id=${first.data.id}&protocol=2`);reader=response.body.getReader();const packet=JSON.parse(new TextDecoder().decode((await reader.read()).value).split('\n\n')[0].slice(6));assert.equal(packet.players[0].joinRequestId,undefined);assert.equal(room.players[0].disconnected,undefined);
  await reader.cancel();reader=null;
  const orphan=createRoom('ORPHANJOIN',Date.now(),'rival');await post({mode:'rival',room:'ORPHANJOIN',name:'Never connected',requestId:'abandoned-request-001'});assert.equal(orphan.players.length,1);stepRoom(orphan,0,Date.now()+31000);assert.equal(orphan.players.length,0);
 }finally{await reader?.cancel();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
