const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createRoom,makePlayer,wireRoom}=require('./server');

// A small DOM/canvas surface catches deferred-script ordering and startup errors.
// This does not replace browser visual QA.
test('all deployed scripts initialize, render, teach beginners, and exit cleanly',async()=>{
 const elements=new Map(),listeners={},frames=[],requests=[];
 const context2d=new Proxy({createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})},{get:(o,k)=>k in o?o[k]:()=>{}});
 function parseIds(html){for(const match of html.matchAll(/id="([^"]+)"/g))if(!elements.has(match[1]))elements.set(match[1],element(match[1]));}
 function element(id){let html='';const classes=new Set(),captures=new Set();return {id,style:{},dataset:{},open:false,isConnected:true,textContent:'',classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),toggle:(c,on)=>on?classes.add(c):classes.delete(c)},set innerHTML(value){html=value;parseIds(value);},get innerHTML(){return html;},addEventListener(name,fn){this['on'+name]=fn;},showModal(){this.open=true;},close(){this.open=false;},getContext:()=>context2d,getBoundingClientRect:()=>({width:1200,height:650,left:0,top:0}),appendChild(){},insertAdjacentHTML(_,html){parseIds(html);},setPointerCapture:id=>captures.add(id),hasPointerCapture:id=>captures.has(id),releasePointerCapture:id=>captures.delete(id)};}
 const html=fs.readFileSync('index.html','utf8');parseIds(html);const byClass=new Map();for(const match of html.matchAll(/class="([^"]+)"/g))for(const name of match[1].split(/\s+/))if(!byClass.has(name))byClass.set(name,element(name));
 const modes=['solo','rival'].map(mode=>Object.assign(element(mode),{dataset:{mode}}));
 const document={body:element('body'),querySelector:selector=>{const e=(selector.startsWith('.')?byClass:elements).get(selector.slice(1));if(!e)throw Error('Missing element '+selector);return e;},querySelectorAll:selector=>selector==='[data-mode]'?modes:[],createElement:()=>element('new'),addEventListener:(name,fn)=>listeners[name]=fn};
 const local=new Map(),sandbox={document,console,Date,Math,URLSearchParams,AbortSignal,AbortController,crypto:require('node:crypto').webcrypto,performance,devicePixelRatio:1,location:{search:'',href:'http://localhost/'},history:{replaceState(){}},navigator:{sendBeacon(){},clipboard:{writeText:async()=>{}}},localStorage:{getItem:k=>local.get(k)||null,setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)},setInterval:()=>1,clearInterval(){},setTimeout,clearTimeout,requestAnimationFrame:fn=>frames.push(fn),ResizeObserver:class{observe(){}},Path2D:class{roundRect(){}moveTo(){}lineTo(){}arc(){}},Image:class{},EventSource:class{constructor(){setTimeout(()=>this.onmessage?.({data:JSON.stringify(sandbox.joinPacket)}),0);}close(){}},addEventListener(){},fetch:async(url,options)=>{requests.push({url,options});return {ok:true,status:200,json:async()=>url==='/api/join'?sandbox.joinResponse:{ok:true,serverTime:Date.now()}};}};
 sandbox.window=sandbox;const context=vm.createContext(sandbox);
 for(const match of html.matchAll(/<script defer src="\/([^"]+)"/g)){const file=match[1];if(file==='config.js')vm.runInContext('window.MUNCH_CONFIG={apiBaseUrl:""}',context);else vm.runInContext(fs.readFileSync(file,'utf8'),context,{filename:file});}
 await Promise.resolve();assert.equal(frames.length,1);frames.shift()(1000);assert.equal(elements.get('timer').textContent,'02:00');
 vm.runInContext('showGuide(0)',context);assert.ok(elements.get('modal').open);assert.match(elements.get('modalContent').innerHTML,/Hold WASD/);vm.runInContext('showGuide(2)',context);assert.match(elements.get('modalContent').innerHTML,/Press E/);
 elements.get('modal').close();const room=createRoom('CLIENTSTART',Date.now(),'solo'),p=makePlayer(0,{name:'Player'},Date.now());room.players=[p];sandbox.packet=wireRoom(room,true);sandbox.identity={id:p.id,room:room.code,mode:'solo'};
 vm.runInContext('session=identity;receive(packet);',context);frames.shift()(1100);
 vm.runInContext('exitGame()',context);assert.equal(vm.runInContext('session',context),null);assert.equal(vm.runInContext('state',context),null);assert.ok(elements.get('exitButton').classList.contains('hidden'));assert.equal(elements.get('playOverlay').classList.contains('hidden'),false);assert.ok(requests.some(r=>r.url==='/api/leave'));
 const beforeSolo=requests.length;
 await vm.runInContext("gameConnection.promise=new Promise(()=>{});gameConnection.status='waking';chooseMode('solo');profileModal(true);$('#nameInput').value='Beginner';$('#roomInput').value='CLIENTSTART';$('#saveProfile').onclick();",context);
 assert.equal(elements.get('modal').open,false);assert.equal(vm.runInContext('session.local',context),true);assert.equal(requests.length,beforeSolo);assert.equal(elements.get('exitButton').classList.contains('hidden'),false);
 await vm.runInContext("api('move',{dir:[1,0],seq:1});",context);assert.equal(requests.length,beforeSolo);
 vm.runInContext('exitGame()',context);
 assert.equal(requests.length,beforeSolo);assert.equal(vm.runInContext('GameEngine.rooms.size',context),0);
 const rival=createRoom('CLIENTRIVAL',Date.now(),'rival'),rp=makePlayer(0,{name:'Beginner'},Date.now(),'rival');rival.players=[rp];sandbox.joinResponse={id:rp.id,room:rival.code,mode:'rival',serverTime:Date.now()};sandbox.joinPacket=wireRoom(rival,true);
 await vm.runInContext("chooseMode('rival');profileModal(true);$('#nameInput').value='Beginner';$('#roomInput').value='CLIENTRIVAL';$('#saveProfile').onclick();",context);
 assert.equal(elements.get('modal').open,false);assert.equal(vm.runInContext('session.id',context),rp.id);assert.ok(requests.some(r=>r.url==='/api/join'));vm.runInContext('exitGame()',context);
 // A blocked live stream must not leave an accepted join in its loading dialog.
 sandbox.joinResponse.snapshot=sandbox.joinPacket;sandbox.EventSource=class{constructor(){throw Error('Streaming blocked');}};
 await vm.runInContext("profileModal(true);$('#nameInput').value='Beginner';$('#roomInput').value='CLIENTRIVAL';$('#saveProfile').onclick();",context);
 assert.equal(elements.get('modal').open,false);assert.equal(vm.runInContext('session.id',context),rp.id);assert.equal(vm.runInContext('session.snapshot',context),undefined);assert.equal(vm.runInContext('state.players.length',context),1);assert.equal(elements.get('exitButton').classList.contains('hidden'),false);vm.runInContext('exitGame()',context);
 // Exercise mobile gesture setup, actual touch handlers and synthesized music.
 let fullscreenRequests=0,notes=0;sandbox.matchMedia=()=>({matches:true});document.documentElement={requestFullscreen:async()=>{fullscreenRequests++;}};
 const node=()=>({frequency:{setValueAtTime(){}},gain:{value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(){}},connect(){},disconnect(){},start(){notes++;},stop(){}});
 sandbox.AudioContext=class{constructor(){this.state='running';this.currentTime=0;this.destination={};}resume(){return Promise.resolve();}createOscillator(){return node();}createGain(){return node();}};
 await vm.runInContext("chooseMode('solo');profileModal(true);$('#nameInput').value='Mobile';$('#roomInput').value='MOBILE';$('#saveProfile').onclick();",context);
 assert.equal(fullscreenRequests,1);assert.ok(notes>0);assert.notEqual(vm.runInContext('musicTimer',context),null);assert.ok(elements.get('coach').classList.contains('hidden'));assert.ok(document.body.classList.contains('in-match'));
 assert.ok(!html.includes('id="touchPad"'));const arena=elements.get('game'),touch=(pointerId,x,y)=>({pointerId,clientX:x,clientY:y,pointerType:'touch',preventDefault(){}});
 arena.onpointerdown(touch(1,120,220));assert.equal(vm.runInContext('inputVector()[0]',context),0);assert.ok(arena.hasPointerCapture(1));
 arena.onpointermove(touch(1,123,222));assert.equal(vm.runInContext('inputVector()[0]',context),0); // ignore finger jitter
 arena.onpointermove(touch(1,180,280));assert.ok(Math.abs(vm.runInContext('inputVector()[0]',context)-Math.SQRT1_2)<.001);assert.ok(Math.abs(vm.runInContext('inputVector()[1]',context)-Math.SQRT1_2)<.001);
 arena.onpointerdown(touch(2,600,500));arena.onpointermove(touch(2,400,200));arena.onpointerup(touch(2,400,200));assert.equal(vm.runInContext('touchPointer',context),1);
 elements.get('boostButton').onclick();assert.equal(vm.runInContext('touchPointer',context),1);assert.ok(vm.runInContext('inputVector()[0]',context)>.7); // second finger can burst
 arena.onpointerup(touch(1,180,280));assert.equal(vm.runInContext('inputVector()[0]',context),0);assert.equal(arena.hasPointerCapture(1),false);
 arena.onpointerdown(touch(3,800,350));arena.onpointermove(touch(3,1150,350));assert.equal(vm.runInContext('inputVector()[0]',context),1);arena.onpointermove(touch(3,1050,350));assert.equal(vm.runInContext('inputVector()[0]',context),-1); // origin follows a long drag
 arena.onpointercancel(touch(3,1050,350));assert.equal(vm.runInContext('inputVector()[0]',context),0);
 arena.onpointerdown(touch(4,200,200));arena.onpointermove(touch(4,200,260));arena.onlostpointercapture(touch(4,200,260));assert.equal(vm.runInContext('inputVector()[1]',context),0);
 arena.onpointerdown(touch(5,300,200));arena.onpointermove(touch(5,350,200));vm.runInContext("modal('<p>Menu</p>')",context);assert.equal(vm.runInContext('touchPointer',context),null);elements.get('modal').close();arena.onpointermove(touch(5,400,200));assert.equal(vm.runInContext('inputVector()[0]',context),0);
 arena.onpointerdown({...touch(6,200,200),pointerType:'mouse'});assert.equal(vm.runInContext('touchPointer',context),null);
 vm.runInContext('updateCamera({width:390,height:844},.016,state.map)',context);assert.ok(vm.runInContext('world.scale*state.map.length>=844',context));
 elements.get('musicButton').onclick();assert.equal(local.get('munch-music'),'off');assert.equal(vm.runInContext('musicTimer',context),null);elements.get('musicButton').onclick();assert.notEqual(vm.runInContext('musicTimer',context),null);
 document.hidden=true;listeners.visibilitychange();assert.equal(vm.runInContext('musicTimer',context),null);document.hidden=false;listeners.visibilitychange();assert.notEqual(vm.runInContext('musicTimer',context),null);
 vm.runInContext('exitGame()',context);assert.equal(vm.runInContext('musicTimer',context),null);assert.equal(document.body.classList.contains('in-match'),false);
});
