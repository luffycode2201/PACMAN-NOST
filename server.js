const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {clientConfig,allowedOrigin}=require('./deployment');
const {makeMap,spawns,getSpawns,movePlayer,powers,canOccupy,rankPlayers,pelletAt,segmentDistance,clearPath}=require('./shared');
const rooms=new Map(),colors=['#d6ff42','#bda4ff','#ff8baf','#69e4ec','#ffbd6b','#7ee6a0'];
function createRoom(code,now=Date.now(),mode='solo'){const map=makeMap(mode),pellets={};map.forEach((row,y)=>row.forEach((v,x)=>{if(!v&&pelletAt(x,y))pellets[`${x},${y}`]=1}));const r={code,mode,width:map[0].length,height:map.length,map,pellets,players:[],started:now,ends:now+(mode==='rival'?120000:90000),round:1,drops:[],nextDrop:now+2500,nextHazard:now+5000,hazards:[],phase:mode==='rival'?'lobby':'live',serverTime:now,events:[],crown:mode==='rival'?{x:27.5,y:18.5,holder:null,capturing:null,progress:0,lockedUntil:now+4000}:null};r.pendingPellets=[];r.needsFull=true;for(const [x,y]of getSpawns(mode))pellets[`${x},${y}`]=1;rooms.set(code,r);return r;}
function makePlayer(i,data,now=Date.now(),mode='solo'){const spawn=getSpawns(mode)[i];return {id:crypto.randomUUID(),name:String(data.name||'Muncher').slice(0,18),avatar:/^data:image\/(png|jpeg|webp);base64,/.test(data.avatar)?data.avatar:'',color:colors[i],x:spawn[0]+.5,y:spawn[1]+.5,vx:0,vy:0,input:[0,0],score:0,coins:0,hp:3,alive:true,inventory:null,active:null,collected:0,used:0,dodged:0,invulnerableUntil:now+2500,dashReady:0,dashUntil:0,survived:0,tags:0,steals:0,captures:0,crownMs:0,tagReady:0,dashHit:false,knockX:0,knockY:0,stunUntil:0,crownScore:0,inputSeq:0};}
function publicRoom(r){const {pendingPellets,needsFull,...room}=r;return {...room,players:r.players.map(({stream,disconnected,protocol,joinRequestId,...p})=>p)};}
function wireRoom(r,full=false){const {map,pellets,players,pendingPellets,needsFull,...base}=r;return {...base,protocol:2,full,players:players.map(({stream,disconnected,protocol,joinRequestId,avatar,...p})=>full?{...p,avatar}:p),...(full?{map,pellets}:{removedPellets:pendingPellets||[]})};}
function broadcast(r,force=false){const full=force||r.needsFull;let modern,legacy;for(const p of r.players){if(!p.stream)continue;if(p.protocol===2){modern??='data: '+JSON.stringify(wireRoom(r,full))+'\n\n';p.stream.write(modern);}else{legacy??='data: '+JSON.stringify(publicRoom(r))+'\n\n';p.stream.write(legacy);}}r.pendingPellets=[];r.needsFull=false;}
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
function stepRoom(r,dt,now){r.serverTime=now;r.players=r.players.filter(p=>!p.disconnected||now-p.disconnected<30000);
 if(r.phase==='ended'){if(now>=r.restartAt){const fresh=createRoom(r.code,now,r.mode);fresh.round=r.round+1;fresh.players=r.players.map((p,i)=>Object.assign(p,{...makePlayer(i,p,now,r.mode),id:p.id}));return fresh}return r;}
 if(r.mode==='rival'&&r.phase==='lobby'){r.started=now;r.ends=now+120000;r.nextDrop=now+2500;r.nextHazard=now+5000;r.crown.lockedUntil=now+4000;if(r.players.length<2){r.players.forEach(p=>movePlayer(p,r.map,dt,now));return r;}r.phase='live';r.players.forEach((p,i)=>{const spawn=getSpawns(r.mode)[i];p.x=spawn[0]+.5;p.y=spawn[1]+.5;p.vx=p.vy=0;p.input=[0,0];p.invulnerableUntil=now+2500;});}
 if(!r.players.length){r.phase=r.mode==='rival'?'lobby':'live';r.started=now;r.ends=now+(r.mode==='rival'?120000:90000);r.nextDrop=now+2500;r.nextHazard=now+5000;if(r.crown)r.crown.lockedUntil=now+4000;return r;}
 if(now>=r.nextDrop){spawnDrop(r,now);r.nextDrop=now+6500}if(now>=r.nextHazard){addHazard(r,now);r.nextHazard=now+(now-r.started>60000?6000:8500)}r.drops=r.drops.filter(d=>d.expires>now);
 for(const p of r.players){if(!p.alive)continue;if(p.active&&p.active.until<=now)p.active=null;const previousX=p.x,previousY=p.y;movePlayer(p,r.map,dt,now);p.survived=Math.floor((now-r.started)/1000);
  const magnet=p.active?.type==='titan'?2.1:.95;
  for(let y=Math.floor(Math.min(previousY,p.y)-magnet);y<=Math.floor(Math.max(previousY,p.y)+magnet);y++)for(let x=Math.floor(Math.min(previousX,p.x)-magnet);x<=Math.floor(Math.max(previousX,p.x)+magnet);x++){const k=x+','+y;if(r.pellets[k]&&segmentDistance(x+.5,y+.5,previousX,previousY,p.x,p.y)<magnet&&clearPath(r.map,p.x,p.y,x+.5,y+.5)){p.score+=10;p.coins++;delete r.pellets[k];r.pendingPellets.push(k);}}
  if(!p.inventory){const drop=r.drops.find(d=>segmentDistance(d.x,d.y,previousX,previousY,p.x,p.y)<1.35&&clearPath(r.map,p.x,p.y,d.x,d.y));if(drop){p.inventory=drop.type;p.collected++;p.score+=75;r.drops=r.drops.filter(d=>d!==drop);}}
  const immune=p.active?.type==='invisible'||p.active?.type==='titan';for(const h of r.hazards)if(now>=h.activeAt&&now<h.ends&&Math.abs(p[h.axis]-h.line)<.65&&!immune&&now>=p.invulnerableUntil){p.hp--;p.invulnerableUntil=now+1600;if(p.hp<=0){p.alive=false;p.vx=p.vy=0;p.eliminatedAt=now;break}}
 }
 resolveCombat(r,now);updateCrown(r,dt,now);
 for(const h of r.hazards.filter(h=>h.ends<=now))r.players.filter(p=>p.alive).forEach(p=>{p.dodged++;p.score+=35});r.hazards=r.hazards.filter(h=>h.ends>now);
 if(now>=r.ends||r.players.every(p=>!p.alive)){r.phase='ended';r.ends=now;r.restartAt=now+7000;r.winner=rankPlayers(r.players,r.mode)[0]?.id}return r;
}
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
 if(req.method==='GET'&&url.pathname==='/api/events'){const r=rooms.get(url.searchParams.get('room')),p=r?.players.find(p=>p.id===url.searchParams.get('id'));if(!p){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});p.stream=res;p.protocol=url.searchParams.get('protocol')==='2'?2:1;delete p.disconnected;broadcast(r,true);req.on('close',()=>{if(p.stream===res){p.stream=null;p.disconnected=Date.now();p.input=[0,0]}});return;}
 if(req.method==='POST'&&url.pathname.startsWith('/api/')){try{let body='';for await(const c of req){body+=c;if(body.length>250000)throw Error('Avatar too large')}const data=JSON.parse(body||'{}'),now=Date.now();
  if(url.pathname==='/api/join'){
   const mode=data.mode==='rival'?'rival':'solo',code=String(data.room||'PUBLIC').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12)||'PUBLIC',r=rooms.get(code)||createRoom(code,now,mode);
   if(r.mode!==mode)throw Error('That room uses a different mode. Match its mode or choose a new code.');
   const requestId=typeof data.requestId==='string'&&/^[a-zA-Z0-9-]{16,100}$/.test(data.requestId)?data.requestId:null;
   let p=requestId?r.players.find(player=>player.joinRequestId===requestId):null;
   if(p&&p.name!==String(data.name||'Muncher').slice(0,18))throw Error('This join request belongs to a different player. Retry joining.');
   if(!p){if(r.players.length>=(mode==='solo'?1:6))throw Error('Room full. Try a different code.');p=makePlayer(r.players.length,data,now,mode);p.disconnected=now;p.joinRequestId=requestId;if(now-r.started>15000&&r.players.length){p.alive=false;p.hp=0;}r.players.push(p);broadcast(r,true);}
   else if(!p.stream)p.disconnected=now;
   res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({id:p.id,room:code,mode,serverTime:Date.now()}));
  }
  const r=rooms.get(data.room),p=r?.players.find(p=>p.id===data.id);if(!p)throw Error('Join a room first');
  if(url.pathname==='/api/move'){if(!Array.isArray(data.dir)||data.dir.length!==2||!data.dir.every(v=>Number.isFinite(v)&&Math.abs(v)<=1))throw Error('Invalid movement');if(data.seq!==undefined&&(!Number.isSafeInteger(data.seq)||data.seq<0))throw Error('Invalid input sequence');if(data.seq===undefined||data.seq>p.inputSeq){p.input=data.dir;p.inputSeq=data.seq??p.inputSeq;}}
  else if(url.pathname==='/api/power'){if(!usePower(p,now,r.map))throw Error('Collect a power first, or wait for your active power to finish.')}
  else if(url.pathname==='/api/boost'){if(r.phase==='live'&&p.alive&&now>=p.dashReady){p.dashUntil=now+650;p.dashReady=now+6500;p.dashHit=false}}
  else if(url.pathname==='/api/leave'){p.stream?.end();r.players=r.players.filter(x=>x!==p)}
  else{res.writeHead(404);return res.end('{"error":"Unknown action"}')}
  res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({ok:true,serverTime:Date.now(),inputSeq:p.inputSeq}));
 }catch(e){res.writeHead(400,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:e.message}))}}
 const files={'/':'index.html','/style.css':'style.css','/refresh.css':'refresh.css','/app.js':'app.js','/input.js':'input.js','/netcode.js':'netcode.js','/connection.js':'connection.js','/experience.js':'experience.js','/favicon.svg':'favicon.svg','/rival.js':'rival.js','/shared.js':'shared.js'},file=files[url.pathname];if(!file){res.writeHead(404);return res.end('Not found')}res.setHeader('Content-Type',file.endsWith('.svg')?'image/svg+xml':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'text/html');fs.createReadStream(path.join(__dirname,file)).pipe(res);
});
let last=Date.now(),tick=0;setInterval(()=>{const now=Date.now(),dt=Math.min(.05,(now-last)/1000);last=now;tick++;for(const r of rooms.values()){const current=stepRoom(r,dt,now);if(tick%3===0)broadcast(current)}},1000/60).unref();
if(require.main===module){const port=process.env.PORT||3000;server.listen(port,'0.0.0.0',()=>console.log(`MUNCH CLUB // SURVIVAL at http://localhost:${port}`));}
module.exports={server,createRoom,publicRoom,makePlayer,stepRoom,spawnDrop,usePower,addHazard,resolveCombat,updateCrown,wireRoom};
