// Mobile presentation and original, sample-free procedural soundtrack.
function mobileScreen(){return typeof matchMedia==='function'&&(matchMedia('(pointer: coarse)').matches||matchMedia('(max-width: 800px)').matches);}
const raidContracts=[{id:'raid-dodge',title:'Five seconds of fear',description:'Survive 2 monster raids without a monster hit. Each clean escape earns 125 points.',target:2,reward:200,value:p=>p?.monsterEscapes||0,suffix:''},{id:'raid-banish',title:'Monster breaker',description:'Burst through a monster, or touch it with Titan active. Banish 2 for this contract; each earns 75 points.',target:2,reward:200,value:p=>p?.monstersBanished||0,suffix:''}];
function updateEncounterHUD(time){if(!session||!state)return;const wave=state.monsterWave,active=wave&&wave.expires>time;$('#encounterTask').textContent=active?`☠ MONSTER RAID · ${Math.ceil((wave.expires-time)/1000)}s`:`✦ RAIDS DODGED · ${me()?.monsterEscapes||0}/2`;$('#encounterTask').classList.toggle('raid-active',!!active);}
$('#encounterTask').onclick=()=>$('#missionsButton').onclick();
let musicEnabled=localStorage.getItem('munch-music')!=='off',musicContext,musicBus,musicTimer,musicStep=0,musicNext=0;
function musicLabel(){const b=$('#musicButton');b.textContent=musicEnabled?'♫':'♪';b.setAttribute?.('aria-pressed',String(musicEnabled));b.setAttribute?.('aria-label',musicEnabled?'Mute music':'Enable music');b.title=musicEnabled?'Mute music':'Enable music';}
function unlockGameAudio(){try{musicContext??=new (window.AudioContext||window.webkitAudioContext)();musicContext.resume().catch(()=>{});}catch{}}
function musicNote(frequency,at,length,volume,type='triangle'){
 const o=musicContext.createOscillator(),g=musicContext.createGain();o.type=type;o.frequency.setValueAtTime(frequency,at);g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(volume,at+.012);g.gain.exponentialRampToValueAtTime(.0001,at+length);o.connect(g);g.connect(musicBus);o.start(at);o.stop(at+length+.02);o.onended=()=>{o.disconnect();g.disconnect();};
}
function scheduleMusic(){if(!musicContext||musicContext.state!=='running')return;
 if(musicNext<musicContext.currentTime)musicNext=musicContext.currentTime+.03;
 // Original 112 BPM, A-minor / F / C / G arpeggio; no samples or external tracks.
 const chords=[[57,60,64,67],[53,57,60,64],[48,52,55,59],[55,59,62,65]],order=[0,2,1,3,2,1,3,1];
 while(musicNext<musicContext.currentTime+.22){const step=musicStep%16,chord=chords[Math.floor(musicStep/16)%4],note=chord[order[step%8]]+12;
  musicNote(440*2**((note-69)/12),musicNext,.19,.045,'sine');
  if(step%4===0){musicNote(440*2**((chord[0]-12-69)/12),musicNext,.38,.08);musicNote(65,musicNext,.09,.11,'sine');}
  if(step%4===2)musicNote(1760,musicNext,.025,.012,'triangle');
  musicStep++;musicNext+=60/112/4;
 }
}
function stopGameMusic(){clearInterval(musicTimer);musicTimer=null;if(musicBus&&musicContext){musicBus.gain.setTargetAtTime(0,musicContext.currentTime,.025);const old=musicBus;setTimeout(()=>old.disconnect(),300);musicBus=null;}}
function startGameMusic(){if(!musicEnabled||!session||document.hidden||musicTimer)return;unlockGameAudio();if(!musicContext)return;musicBus=musicContext.createGain();musicBus.gain.value=.55;musicBus.connect(musicContext.destination);musicStep=0;musicNext=musicContext.currentTime+.03;scheduleMusic();musicTimer=setInterval(scheduleMusic,100);}
function prepareGameExperience(){
 if(musicEnabled)unlockGameAudio();
 // Must run in the Play tap, before any asynchronous multiplayer join.
 if(mobileScreen()&&!document.fullscreenElement){try{document.documentElement?.requestFullscreen?.({navigationUI:'hide'})?.catch(()=>{});}catch{}}
}
function beginGameExperience(){document.body.classList.add('in-match');$('#coach').classList.add('hidden');startGameMusic();}
$('#musicButton').onclick=()=>{musicEnabled=!musicEnabled;localStorage.setItem('munch-music',musicEnabled?'on':'off');musicLabel();if(musicEnabled){unlockGameAudio();startGameMusic();}else stopGameMusic();};musicLabel();
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopGameMusic();else startGameMusic();});
document.addEventListener('pointerdown',()=>{if(session&&musicEnabled){unlockGameAudio();startGameMusic();}},{passive:true});
window.addEventListener('pagehide',stopGameMusic);
function drawMonsters(time,t){for(const m of state?.monsters||[]){if(time>=m.expires)continue;const waking=time<m.activeAt;ctx.save();ctx.translate(m.x,m.y);ctx.globalAlpha=waking?.45:1;ctx.shadowColor='#ff6fbc';ctx.shadowBlur=15;ctx.fillStyle='#ed5b9f';ctx.beginPath();ctx.arc(0,-.08,.43,Math.PI,0);ctx.lineTo(.43,.4);ctx.lineTo(.22,.27);ctx.lineTo(0,.42);ctx.lineTo(-.22,.27);ctx.lineTo(-.43,.4);ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#fff1f8';for(const x of [-.16,.16]){ctx.beginPath();ctx.ellipse(x,-.06,.11,.14,0,0,Math.PI*2);ctx.fill();}ctx.fillStyle='#29102d';for(const x of [-.14,.18]){ctx.beginPath();ctx.arc(x,-.04,.055,0,Math.PI*2);ctx.fill();}ctx.strokeStyle='#ff9fd0';ctx.lineWidth=.05;ctx.beginPath();ctx.arc(0,0,.68,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.max(0,(m.expires-time)/5000));ctx.stroke();ctx.restore();}}
