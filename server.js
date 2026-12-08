const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {clientConfig,allowedOrigin}=require('./deployment');
const {rooms,createRoom,makePlayer,stepRoom,spawnDrop,usePower,addHazard,resolveCombat,updateCrown}=require('./engine');
function publicRoom(r){const {pendingPellets,needsFull,...room}=r;return {...room,players:r.players.map(({stream,disconnected,protocol,joinRequestId,...p})=>p)};}
function wireRoom(r,full=false){const {map,pellets,players,pendingPellets,needsFull,...base}=r;return {...base,protocol:2,full,players:players.map(({stream,disconnected,protocol,joinRequestId,avatar,...p})=>full?{...p,avatar}:p),...(full?{map,pellets}:{removedPellets:pendingPellets||[]})};}
function broadcast(r,force=false){const full=force||r.needsFull;let modern,legacy;for(const p of r.players){if(!p.stream)continue;if(p.protocol===2){modern??='data: '+JSON.stringify(wireRoom(r,full))+'\n\n';p.stream.write(modern);}else{legacy??='data: '+JSON.stringify(publicRoom(r))+'\n\n';p.stream.write(legacy);}}r.pendingPellets=[];r.needsFull=false;}
const server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(url.pathname.startsWith('/api/')){
  res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Origin');
  const origin=req.headers.origin;
  if(origin){let sameHost=false;try{const source=new URL(origin);sameHost=['http:','https:'].includes(source.protocol)&&source.host===req.headers.host;}catch{}if(!sameHost&&!allowedOrigin(origin)){res.writeHead(403,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Frontend origin is not allowed. Configure ALLOWED_ORIGINS on the game server.'}))}res.setHeader('Access-Control-Allow-Origin',origin);}
  if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'});return res.end();}
 }
 if(req.method==='GET'&&url.pathname==='/api/health'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({ok:true,service:'munch-club-game',transport:'sse',uptime:Math.floor(process.uptime()),serverTime:Date.now()}));}
 if(req.method==='GET'&&url.pathname==='/config.js'){try{res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});return res.end(`window.MUNCH_CONFIG = Object.freeze(${JSON.stringify(clientConfig())});\n`)}catch{res.writeHead(503,{'Content-Type':'text/javascript'});return res.end('window.MUNCH_CONFIG = Object.freeze({apiBaseUrl:""});');}}
 if(req.method==='GET'&&url.pathname==='/api/events'){const r=rooms.get(url.searchParams.get('room')),p=r?.players.find(p=>p.id===url.searchParams.get('id'));if(!p){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.flushHeaders();const previous=p.stream;p.stream=res;previous?.end();p.protocol=url.searchParams.get('protocol')==='2'?2:1;delete p.disconnected;broadcast(r,true);res.on('close',()=>{if(p.stream===res){p.stream=null;p.disconnected=Date.now();p.input=[0,0]}});return;}
 if(req.method==='POST'&&url.pathname.startsWith('/api/')){try{let body='';for await(const c of req){body+=c;if(body.length>250000)throw Error('Avatar too large')}const data=JSON.parse(body||'{}'),now=Date.now();
  if(url.pathname==='/api/join'){
   const mode=data.mode==='rival'?'rival':'solo',code=String(data.room||'PUBLIC').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12)||'PUBLIC',r=rooms.get(code)||createRoom(code,now,mode);
   if(r.mode!==mode)throw Error('That room uses a different mode. Match its mode or choose a new code.');
   const requestId=typeof data.requestId==='string'&&/^[a-zA-Z0-9-]{16,100}$/.test(data.requestId)?data.requestId:null;
   let p=requestId?r.players.find(player=>player.joinRequestId===requestId):null;
   if(p&&p.name!==String(data.name||'Muncher').slice(0,18))throw Error('This join request belongs to a different player. Retry joining.');
   if(!p){if(r.players.length>=(mode==='solo'?1:6))throw Error('Room full. Try a different code.');p=makePlayer(r.players.length,data,now,mode);p.disconnected=now;p.joinRequestId=requestId;if(now-r.started>15000&&r.players.length){p.alive=false;p.hp=0;}r.players.push(p);broadcast(r,true);}
   else if(!p.stream)p.disconnected=now;
   res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({id:p.id,room:code,mode,serverTime:Date.now(),snapshot:wireRoom(r,true)}));
  }
  const r=rooms.get(data.room),p=r?.players.find(p=>p.id===data.id);if(!p)throw Error('Join a room first');
  if(url.pathname==='/api/state'){if(!p.stream)p.disconnected=now;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(wireRoom(r,true)));}
  if(url.pathname==='/api/move'){if(!Array.isArray(data.dir)||data.dir.length!==2||!data.dir.every(v=>Number.isFinite(v)&&Math.abs(v)<=1))throw Error('Invalid movement');if(data.seq!==undefined&&(!Number.isSafeInteger(data.seq)||data.seq<0))throw Error('Invalid input sequence');if(data.seq===undefined||data.seq>p.inputSeq){p.input=data.dir;p.inputSeq=data.seq??p.inputSeq;}}
  else if(url.pathname==='/api/power'){if(!usePower(p,now,r.map))throw Error('Collect a power first, or wait for your active power to finish.')}
  else if(url.pathname==='/api/boost'){if(r.phase==='live'&&p.alive&&now>=p.dashReady){p.dashUntil=now+650;p.dashReady=now+6500;p.dashHit=false}}
  else if(url.pathname==='/api/leave'){p.stream?.end();r.players=r.players.filter(x=>x!==p)}
  else{res.writeHead(404);return res.end('{"error":"Unknown action"}')}
  res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({ok:true,serverTime:Date.now(),inputSeq:p.inputSeq}));
 }catch(e){res.writeHead(400,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:e.message}))}}
 const files={'/':'index.html','/style.css':'style.css','/refresh.css':'refresh.css','/mobile.css':'mobile.css','/mobile.js':'mobile.js','/app.js':'app.js','/input.js':'input.js','/netcode.js':'netcode.js','/connection.js':'connection.js','/experience.js':'experience.js','/engine.js':'engine.js','/solo.js':'solo.js','/favicon.svg':'favicon.svg','/rival.js':'rival.js','/shared.js':'shared.js'},file=files[url.pathname];if(!file){res.writeHead(404);return res.end('Not found')}res.setHeader('Content-Type',file.endsWith('.svg')?'image/svg+xml':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'text/html');fs.createReadStream(path.join(__dirname,file)).pipe(res);
});
let last=Date.now(),tick=0;setInterval(()=>{const now=Date.now(),dt=Math.min(.05,(now-last)/1000);last=now;tick++;for(const r of rooms.values()){const current=stepRoom(r,dt,now);if(tick%3===0)broadcast(current)}},1000/60).unref();
if(require.main===module){const port=process.env.PORT||3000;server.listen(port,'0.0.0.0',()=>console.log(`MUNCH CLUB // SURVIVAL at http://localhost:${port}`));}
module.exports={server,createRoom,publicRoom,makePlayer,stepRoom,spawnDrop,usePower,addHazard,resolveCombat,updateCrown,wireRoom};
