// Mobile presentation and original, sample-free procedural soundtrack.
function mobileScreen(){return typeof matchMedia==='function'&&(matchMedia('(pointer: coarse)').matches||matchMedia('(max-width: 800px)').matches);}
const raidContracts=[{id:'raid-dodge',title:'Five seconds of fear',description:'Survive 2 monster raids without a monster hit. Each clean escape earns 125 points.',target:2,reward:200,value:p=>p?.monsterEscapes||0,suffix:''},{id:'raid-banish',title:'Monster breaker',description:'Burst through a monster, or touch it with Titan active. Banish 2 for this contract; each earns 75 points.',target:2,reward:200,value:p=>p?.monstersBanished||0,suffix:''}];
let lastSirenWave=null,siren=null,pendingLandscapeButton=null;
function portraitMobile(){return mobileScreen()&&matchMedia('(pointer: coarse)').matches&&matchMedia('(orientation: portrait)').matches;}
function updateArenaAlerts(time){
 const live=session&&state?.phase==='live',wave=live&&state.monsterWave,start=wave?wave.expires-5000:0;
 const red=!!wave&&time>=start&&time<start+3000;
 const yellow=!!live&&!red&&state.hazards.some(h=>time>=h.warnAt&&time<h.warnAt+3000);
 $('#arenaWarning').classList.toggle('warning-red',red);$('#arenaWarning').classList.toggle('warning-yellow',yellow);
 if(red&&!portraitMobile()){const key=session.room+':'+state.round+':'+wave.id;if(key!==lastSirenWave){lastSirenWave=key;startMonsterSiren(Math.min(3000,start+3000-time));}}
}
function stopMonsterSiren(){if(!siren)return;try{siren.oscillator.stop();siren.oscillator.disconnect();siren.gain.disconnect();}catch{}siren=null;}
function startMonsterSiren(duration=3000){
 if(document.hidden)return;stopMonsterSiren();unlockGameAudio();if(!musicContext)return;
 const at=musicContext.currentTime,length=Math.min(3,duration/1000),oscillator=musicContext.createOscillator(),gain=musicContext.createGain();oscillator.type='sine';oscillator.frequency.setValueAtTime(540,at);
 for(let i=1;i<=Math.ceil(length/.25);i++)oscillator.frequency.linearRampToValueAtTime(i%2?980:540,at+Math.min(length,i*.25));
 gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.09,at+.04);gain.gain.setValueAtTime(.09,at+Math.max(.04,length-.1));gain.gain.linearRampToValueAtTime(0,at+length);oscillator.connect(gain);gain.connect(musicContext.destination);const active={oscillator,gain};siren=active;oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();if(siren===active)siren=null;};oscillator.start(at);oscillator.stop(at+length);
}
function clearArenaAlerts(){lastSirenWave=null;stopMonsterSiren();$('#arenaWarning').classList.remove('warning-red');$('#arenaWarning').classList.remove('warning-yellow');}
let musicEnabled=localStorage.getItem('munch-music')!=='off',musicContext,musicBus,musicTimer,musicStep=0,musicNext=0;
function musicLabel(){const b=$('#musicButton');b.textContent=musicEnabled?'×':'♫';b.setAttribute?.('aria-pressed',String(musicEnabled));b.setAttribute?.('aria-label',musicEnabled?'Turn music off':'Enable music');b.title=musicEnabled?'Turn music off':'Enable music';}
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
async function prepareGameExperience(button){
 unlockGameAudio();
 // Must run in the Play tap, before any asynchronous multiplayer join.
 if(mobileScreen()){await requestLandscapeFullscreen();
  if(portraitMobile()){pendingLandscapeButton=button;$('#orientationHint').classList.remove('hidden');return false;}}
 pendingLandscapeButton=null;return true;
}
async function requestLandscapeFullscreen(){try{if(!document.fullscreenElement)await document.documentElement?.requestFullscreen?.({navigationUI:'hide'});}catch{}try{await window.screen?.orientation?.lock?.('landscape');}catch{}}
function syncLandscape(){const portrait=portraitMobile();document.body.classList.toggle('portrait-match',!!session&&portrait);if(session&&portrait){releaseInput();stopMonsterSiren();}const button=pendingLandscapeButton;if(!portrait&&button){pendingLandscapeButton=null;if(button.isConnected&&$('#modal').open)return button.onclick();}}
function endGameExperience(){stopGameMusic();clearArenaAlerts();pendingLandscapeButton=null;document.body.classList.remove('portrait-match');try{window.screen?.orientation?.unlock?.();}catch{}}
function beginGameExperience(){document.body.classList.add('in-match');$('#coach').classList.add('hidden');clearArenaAlerts();syncLandscape();startGameMusic();}
window.addEventListener('resize',syncLandscape);window.addEventListener('orientationchange',syncLandscape);
$('#rotateExit').onclick=exitGame;
$('#musicButton').onclick=()=>{musicEnabled=!musicEnabled;localStorage.setItem('munch-music',musicEnabled?'on':'off');musicLabel();if(musicEnabled){unlockGameAudio();startGameMusic();}else stopGameMusic();};musicLabel();
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopGameMusic();stopMonsterSiren();}else startGameMusic();});
document.addEventListener('pointerdown',()=>{if(session){unlockGameAudio();if(musicEnabled)startGameMusic();}},{passive:true});
window.addEventListener('pagehide',endGameExperience);
function drawMonsters(time,t){for(const m of state?.monsters||[]){if(time>=m.expires)continue;const waking=time<m.activeAt;ctx.save();ctx.translate(m.x,m.y);ctx.globalAlpha=waking?.45:1;ctx.shadowColor='#ff6fbc';ctx.shadowBlur=15;ctx.fillStyle='#ed5b9f';ctx.beginPath();ctx.arc(0,-.08,.43,Math.PI,0);ctx.lineTo(.43,.4);ctx.lineTo(.22,.27);ctx.lineTo(0,.42);ctx.lineTo(-.22,.27);ctx.lineTo(-.43,.4);ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#fff1f8';for(const x of [-.16,.16]){ctx.beginPath();ctx.ellipse(x,-.06,.11,.14,0,0,Math.PI*2);ctx.fill();}ctx.fillStyle='#29102d';for(const x of [-.14,.18]){ctx.beginPath();ctx.arc(x,-.04,.055,0,Math.PI*2);ctx.fill();}ctx.strokeStyle='#ff9fd0';ctx.lineWidth=.05;ctx.beginPath();ctx.arc(0,0,.68,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.max(0,(m.expires-time)/5000));ctx.stroke();ctx.restore();}}
