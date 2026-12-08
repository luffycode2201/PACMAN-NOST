const predictor=new MovementPredictor(),networkClock={ready:false,best:Infinity};
let viewport={width:1,height:1},nextHUD=0,nextPanel=0,nextMini=0,coachMoved=false;
const arenaCache={map:null,canvas:null};

function sampleClock(serverTime,sentAt){if(session?.local)return;const rtt=Date.now()-sentAt;if(rtt<networkClock.best+40){networkClock.best=Math.min(networkClock.best,rtt);const offset=serverTime+rtt/2-Date.now();clockOffset=networkClock.ready?clockOffset*.7+offset*.3:offset;networkClock.ready=true;}}
function updatePrediction(dt,time,map){if(!state||!session||!predictor.player)return;const input=inputVector();if(input.some(n=>Math.abs(n)>.2))coachMoved=true;const point=predictor.update(map,dt,state.phase==='ended'?[0,0]:input,time);if(point)displayPlayers.set(session.id,{...point,fromX:point.x,fromY:point.y,targetX:point.x,targetY:point.y});}
function pickupPosition(drop){const p=predictor.player;if(!p?.alive||p.inventory)return drop;const point=predictor.position(),distance=Math.hypot(point.x-drop.x,point.y-drop.y);if(distance>1.8||!clearPath(state.map,point.x,point.y,drop.x,drop.y))return drop;const pull=Math.max(0,1-distance/1.8)*.65;return {x:drop.x+(point.x-drop.x)*pull,y:drop.y+(point.y-drop.y)*pull};}

async function joinArena(player,button){
 if(player.mode==='solo'){startSoloGame(player);return;}
 cancelJoin();const controller=new AbortController();joinAbort=controller;const attempt=++joinAttempt,started=Date.now();let joined=null,stage='request';
 const signature=JSON.stringify(player);if(joinTicket?.signature!==signature)joinTicket={signature,id:crypto.randomUUID()};
 const feedback=$('#joinFeedback'),message=$('#joinMessage'),heading=$('#joinStage'),cancel=$('#cancelJoinButton');
 feedback.classList.remove('hidden');cancel.classList.remove('hidden');button.disabled=true;
 cancel.onclick=()=>{cancelJoin();$('#modal').close();};
 const update=()=>{const seconds=Math.floor((Date.now()-started)/1000);if(!button.isConnected)return;
  button.textContent=stage==='stream'?'OPENING LIVE ROOM…':`CONNECTING · ${seconds}s`;
  heading.textContent=stage==='stream'?'Your place is reserved. Opening the arena.':seconds<10?'Connecting directly to your room…':'The server is starting up…';
  message.textContent=stage==='stream'?'Waiting for the first live game update.':seconds<10?'You can cancel at any time.': 'Free hosting can take around a minute to wake. Keep this open, or cancel and try again shortly.';
 };
 update();const waiting=setInterval(update,500);
 try{
  joined=await gameConnection.join({...player,requestId:joinTicket.id},{signal:controller.signal});
  if(attempt!==joinAttempt||controller.signal.aborted)throw Object.assign(Error('Joining cancelled.'),{name:'AbortError'});
  if(joined.serverTime&&Date.now()-started<2000)sampleClock(joined.serverTime,started);
  session=joined;stage='stream';update();events?.close();
  await new Promise((resolve,reject)=>{
   const source=events=new EventSource(apiUrl(`/api/events?room=${encodeURIComponent(joined.room)}&id=${encodeURIComponent(joined.id)}&protocol=2`));let received=false;
   const timeout=setTimeout(()=>fail(Error('The live connection did not open. Please retry joining.')),20000);
   const cleanup=()=>{clearTimeout(timeout);controller.signal.removeEventListener('abort',aborted);};
   const fail=error=>{cleanup();source.close();reject(error);};
   const aborted=()=>fail(Object.assign(Error('Joining cancelled.'),{name:'AbortError'}));controller.signal.addEventListener('abort',aborted,{once:true});
   source.onmessage=e=>{if(attempt!==joinAttempt)return;try{receive(JSON.parse(e.data));}catch{return fail(Error('The arena could not load. Please retry joining.'));}if(!received&&state?.players.some(p=>p.id===joined.id)){received=true;cleanup();resolve();}};
   source.onopen=()=>$('#connectionStatus').innerHTML='<i></i> LIVE ROOM CONNECTED';
   source.onerror=()=>{if(!received)return fail(Error('The live connection failed. Please retry joining.'));$('#connectionStatus').textContent='RECONNECTING…';releaseInput();};
  });
  if(attempt!==joinAttempt||controller.signal.aborted)throw Object.assign(Error('Joining cancelled.'),{name:'AbortError'});
  document.body.classList.add('in-match');$('#exitButton').classList.remove('hidden');$('#playOverlay').classList.add('hidden');$('#modal').close();$('#roomCode').textContent=session.room;roundShown='';joinTicket=null;
  toast('Hold WASD / arrows to move. Space: burst. E: use a drop.');
 }catch(error){
  if(joined){events?.close();if(session?.id===joined.id){session=null;state=null;predictor.reset();displayPlayers.clear();}api('leave',joined).catch(()=>{});}
  if(error.name!=='AbortError'&&!controller.signal.aborted&&attempt===joinAttempt){heading.textContent='Unable to join yet';message.textContent=error.message;toast(error.message);}
  if(button.isConnected){button.disabled=false;button.textContent='TRY AGAIN';}
 }finally{clearInterval(waiting);if(joinAbort===controller)joinAbort=null;}
}

function cacheArena(map){
 const unit=36,w=map[0].length,h=map.length,c=document.createElement('canvas');c.width=w*unit;c.height=h*unit;
 const paint=c.getContext('2d');paint.scale(unit,unit);paint.fillStyle='#0d191e';paint.fillRect(0,0,w,h);
 const glow=paint.createRadialGradient(w/2,h/2,1,w/2,h/2,w*.65);glow.addColorStop(0,'#17352d');glow.addColorStop(1,'#0c171f');paint.fillStyle=glow;paint.fillRect(0,0,w,h);
 // Broad, quiet landmarks replace the repeated square floor grid.
 paint.strokeStyle='#9ec6b908';paint.lineWidth=.035;
 for(const [x,y,r]of [[w*.25,h*.3,6],[w*.8,h*.7,9],[w*.5,h*.5,12]]){paint.beginPath();paint.arc(x,y,r,0,Math.PI*2);paint.stroke();}
 const shape=new Path2D(),edges=new Path2D();
 map.forEach((row,y)=>row.forEach((v,x)=>{if(!v)return;const up=!!map[y-1]?.[x],down=!!map[y+1]?.[x],left=!!map[y]?.[x-1],right=!!map[y]?.[x+1];
   const tl=!up&&!left?.28:0,tr=!up&&!right?.28:0,br=!down&&!right?.28:0,bl=!down&&!left?.28:0;
   shape.roundRect(x,y,1,1,[tl,tr,br,bl]);
   if(!up){edges.moveTo(x+tl,y+.025);edges.lineTo(x+1-tr,y+.025);}if(!down){edges.moveTo(x+bl,y+.975);edges.lineTo(x+1-br,y+.975);}if(!left){edges.moveTo(x+.025,y+tl);edges.lineTo(x+.025,y+1-bl);}if(!right){edges.moveTo(x+.975,y+tr);edges.lineTo(x+.975,y+1-br);}
   if(tl){edges.moveTo(x+.025,y+tl);edges.arc(x+tl,y+tl,tl-.025,Math.PI,Math.PI*1.5);}if(tr){edges.moveTo(x+1-tr,y+.025);edges.arc(x+1-tr,y+tr,tr-.025,-Math.PI/2,0);}if(br){edges.moveTo(x+.975,y+1-br);edges.arc(x+1-br,y+1-br,br-.025,0,Math.PI/2);}if(bl){edges.moveTo(x+bl,y+.975);edges.arc(x+bl,y+1-bl,bl-.025,Math.PI/2,Math.PI);}
 }));
 paint.save();paint.translate(.06,.18);paint.fillStyle='#030c13aa';paint.fill(shape);paint.restore();
 const face=paint.createLinearGradient(0,0,w*.2,h);face.addColorStop(0,'#31535b');face.addColorStop(.5,'#213e4a');face.addColorStop(1,'#1c303e');paint.fillStyle=face;paint.fill(shape);
 paint.strokeStyle='#83b6b3a0';paint.lineWidth=.035;paint.lineCap='round';paint.stroke(edges);
 arenaCache.map=map;arenaCache.canvas=c;
}
function drawArena(map,time){
 if(arenaCache.map!==map)cacheArena(map);ctx.drawImage(arenaCache.canvas,0,0,map[0].length,map.length);
 const point=predictor.position(),p=me(),minX=-world.x/world.scale-1,maxX=(viewport.width-world.x)/world.scale+1,minY=-world.y/world.scale-1,maxY=(viewport.height-world.y)/world.scale+1;
 let pellets=state?.pellets;if(!pellets){pellets={};map.forEach((row,y)=>row.forEach((v,x)=>{if(!v&&pelletAt(x,y))pellets[`${x},${y}`]=1}));}
 ctx.fillStyle='#e0d99e';
 for(const key of Object.keys(pellets)){let [x,y]=key.split(',').map(Number);x+=.5;y+=.5;if(x<minX||x>maxX||y<minY||y>maxY)continue;
  if(point&&p?.alive){const distance=Math.hypot(point.x-x,point.y-y);if(distance<1.3&&clearPath(map,point.x,point.y,x,y)){const pull=(1-distance/1.3)*.75;x+=(point.x-x)*pull;y+=(point.y-y)*pull;}}
  ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.globalAlpha=.7+.15*Math.sin(time/500+x);ctx.fillRect(-.09,-.09,.18,.18);ctx.restore();
 }
}

function exitGame(){
 const departed=session;cancelJoin();session=null;document.body.classList.remove('in-match');events?.close();events=null;releaseInput();inputSequence=0;lastInput='0,0';lastSent=0;predictor.reset();displayPlayers.clear();state=null;camera.x=camera.y=null;arenaCache.map=null;lastHP=3;lastInventory=null;coachMoved=false;roundShown='';
 $('#modal').close();$('#exitButton').classList.add('hidden');$('#coach').classList.add('hidden');$('#playOverlay').classList.remove('hidden');$('#roundOverlay').classList.add('hidden');$('#hazardAlert').classList.add('hidden');$('#squadList').innerHTML='<p>Invite your friends to a shared room.<br>Your next match starts here.</p>';$('#aliveCount').textContent='0 / 6';$('#health').textContent='♡ ♡ ♡';$('#score').textContent='0000';$('#combatFeed').innerHTML='';$('#playerStatus').textContent='You left the room. Ready when you are.';chooseMode(selectedMode);if(departed)api('leave',departed).catch(()=>{});toast('You left the match. The other players can keep going.');
}
$('#exitButton').onclick=exitGame;

function startConnectionStatus(){
 const update=()=>{const connection=gameConnection,label=$('#warmStatus');if(selectedMode==='solo'){label.textContent='● Solo ready · no server needed';if(!session||session.local)$('#connectionStatus').textContent='SOLO · RUNS ON YOUR DEVICE';return;}if(connection.status==='ready'){label.textContent='● Multiplayer arena ready';if(!session)$('#connectionStatus').innerHTML='<i></i> ARENA ONLINE';}
 else if(connection.status==='waking'){const seconds=Math.floor((Date.now()-connection.started)/1000);label.textContent=seconds>5?`Waking the arena · ${seconds}s`:'Connecting to the arena…';if(!session)$('#connectionStatus').textContent=seconds>5?'WAKING THE ARENA…':'CONNECTING…';}
 else if(connection.status==='offline'){label.textContent='Arena is slow to respond. Press Play to retry.';if(!session)$('#connectionStatus').textContent='CONNECTION NEEDS A RETRY';}};
 update();setInterval(update,500);
}

function showGuide(page=0){
 const rival=(state?.mode||selectedMode)==='rival';
 const lessons=[
  {tag:'GET YOUR FLOW',title:'Move. Munch. Keep moving.',body:'Hold WASD or the arrow keys to steer. Hold two directions to move diagonally. On mobile, drag the round thumbstick.',art:'<div class="key-layout"><kbd>W</kbd><div><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></div></div>',detail:'Gold gems and glowing power drops are collected automatically when you get close. You don’t need to click or stop on them.'},
  {tag:'YOUR EMERGENCY EXIT',title:'Burst out of trouble.',body:'Press Space or tap BURST for a short dash. It recharges in 6.5 seconds. Keep steering while you burst.',art:'<div class="lesson-symbol lime">↯ <kbd>SPACE</kbd></div>',detail:rival?'Burst toward a rival to ram them: take one life, steal points, and take their crown. Head-on bursts clash without damage.':'Save your burst for a laser warning or a hard turn. You have 3 lives; losing all three ends your run.'},
  {tag:'TAKE THE DROP',title:'Collect now. Use when it counts.',body:'Walk near a glowing drop to store it. Press E or tap your power slot to activate it once. You can hold one power at a time.',art:'<div class="guide-powers">'+Object.values(powers).map(p=>`<div style="--power:${p.color}"><b>${p.icon}</b><strong>${p.name}</strong><span>${p.duration/1000}s</span></div>`).join('')+'</div>',detail:'Overdrive = faster movement. Ghost = invisible and protected. Titan = bigger, protected, and a wider pickup range. Only 2 drops exist at once, and each disappears after 10 seconds.'},
  {tag:rival?'THE CROWN IS THE TARGET':'READ THE ARENA',title:rival?'Wear the crown. Watch your back.':'Amber warns. Pink hurts.',body:rival?'Find ♛ on the minimap. Stand in its gold ring alone for 1.5 seconds. Carry it to earn 25 points per second; opponents can ram you to steal it.':'Amber lanes show where lasers will fire. Move away before they turn pink. A hit costs one life, then gives brief protection.',art:'<div class="lesson-symbol gold">'+(rival?'♛':'⚠')+'</div>',detail:rival?'Lasers still hurt: leave amber lanes before they turn pink. Ghost drops your crown; Titan blocks incoming rams. Survive the round, then outscore the other survivors.':'Collect gems for points and complete contracts for club coins. You can leave at any time using Exit game or Escape.'}
 ];
 const lesson=lessons[page];modal(`<div class="guide-progress">${lessons.map((_,i)=>`<button data-lesson="${i}" class="${i===page?'active':''}" aria-label="Lesson ${i+1}">${i+1}</button>`).join('')}</div><div class="eyebrow">${lesson.tag}</div><h2>${lesson.title}</h2><p class="lesson-body">${lesson.body}</p>${lesson.art}<p class="lesson-detail">${lesson.detail}</p><div class="guide-actions">${page?'<button class="outline-button" id="previousLesson">Back</button>':''}<button class="lime-button" id="nextLesson">${page===3?'GOT IT. LET’S PLAY.':'NEXT LESSON'}</button></div><button class="guide-tips" id="restoreTips">Show gameplay tips in the arena</button>${session?'<p class="dialog-note">Online games continue while this guide is open. Close it to resume steering. Exit game is always available in the top bar.</p>':''}`);
 $$('[data-lesson]').forEach(b=>b.onclick=()=>showGuide(Number(b.dataset.lesson)));if(page)$('#previousLesson').onclick=()=>showGuide(page-1);$('#nextLesson').onclick=()=>page<3?showGuide(page+1):$('#modal').close();$('#restoreTips').onclick=()=>{localStorage.removeItem('munch-hide-tips');$('#modal').close();toast('Gameplay tips are on.');};
}
$('#learnButton').onclick=()=>showGuide();$('#practiceButton').onclick=()=>{chooseMode('solo');profileModal(true);};$('#coachHelp').onclick=()=>showGuide();$('#coachDismiss').onclick=()=>{localStorage.setItem('munch-hide-tips','1');$('#coach').classList.add('hidden');};
function updateBeginnerGuide(time){const p=me();if(!p?.alive||state.phase==='ended'||localStorage.getItem('munch-hide-tips'))return $('#coach').classList.add('hidden');$('#coach').classList.remove('hidden');
 let icon='⌨',title='Find your flow',text='Hold WASD / arrows. On mobile, drag the thumbstick.';
 const hazard=state.hazards.find(h=>h.ends>time);
 if(hazard){icon='⚠';title=time<hazard.activeAt?'Amber is your warning':'Stay out of pink lanes';text='Move away from the marked lane. Tap BURST or press Space to escape.';}
 else if(p.inventory){icon=powers[p.inventory].icon;title=`${powers[p.inventory].name} is ready`;text='Press E or tap the power slot. Each collected power has one use.';}
 else if(state.phase==='lobby'){icon='♧';title='Warm up while you wait';text='Move freely now. Invite a friend using the same room code to start.';}
 else if(coachMoved&&p.coins<3){icon='✦';title='Get close. Pick up automatically.';text='Gold gems add points. Glowing drops fill your power slot. Keep moving.';}
 else if(coachMoved&&state.mode==='rival'){icon='♛';title='Follow the crown on the minimap';text='Hold its gold ring for 1.5s. Burst into rivals to steal points and the crown.';}
 else if(coachMoved){icon='↯';title='Your burst can save a life';text='Space = burst. E = use power. Exit game or Escape = leave the round.';}
 $('#coachIcon').textContent=icon;$('#coachTitle').textContent=title;$('#coachText').textContent=text;
}
