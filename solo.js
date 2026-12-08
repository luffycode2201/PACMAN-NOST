(function(root){
const engine=typeof module!=='undefined'?require('./engine'):root.GameEngine;

class SoloRun {
 constructor(player,now=Date.now()){
  this.room=engine.createRoom('SOLO-'+now.toString(36)+'-'+Math.random().toString(36).slice(2,6),now,'solo');
  this.room.players=[engine.makePlayer(0,player,now,'solo')];this.active=true;
 }
 get session(){return {id:this.room.players[0].id,room:this.room.code,mode:'solo',local:true};}
 snapshot(){const {pendingPellets,needsFull,...room}=this.room;return {...room,players:this.room.players.map(p=>({...p,input:[...p.input]}))};}
 step(dt,now=Date.now()){if(this.active)this.room=engine.stepRoom(this.room,dt,now);return this.snapshot();}
 action(action,data={},now=Date.now()){
  if(action==='leave'){this.stop();return {ok:true};}
  if(!this.active)throw Error('This solo run has ended. Start a new run.');
  const p=this.room.players[0];
  if(action==='move'){
   if(!Array.isArray(data.dir)||data.dir.length!==2||!data.dir.every(v=>Number.isFinite(v)&&Math.abs(v)<=1))throw Error('Invalid movement');
   if(data.seq===undefined||data.seq>p.inputSeq){p.input=[...data.dir];p.inputSeq=data.seq??p.inputSeq;}
  }else if(action==='boost'){
   if(p.alive&&this.room.phase==='live'&&now>=p.dashReady){p.dashUntil=now+650;p.dashReady=now+6500;p.dashHit=false;}
  }else if(action==='power'){
   if(!engine.usePower(p,now,this.room.map))throw Error('Collect a power first, or wait for your active power to finish.');
  }else throw Error('Unknown solo action');
  return {ok:true,serverTime:now,inputSeq:p.inputSeq};
 }
 stop(){this.active=false;engine.rooms.delete(this.room.code);}
}

if(typeof module!=='undefined'){module.exports={SoloRun};return;}
root.SoloRun=SoloRun;
let run=null,timer=null,lastTick=0,ticks=0;
root.stopSoloGame=function(){if(timer!==null)clearInterval(timer);timer=null;run?.stop();run=null;};
root.localAction=function(action,data={}){if(action==='leave'){root.stopSoloGame();return {ok:true};}if(!run)throw Error('Start a solo run first.');return run.action(action,data);};
root.startSoloGame=function(player){
 root.stopSoloGame();cancelJoin();events?.close();events=null;predictor.reset();displayPlayers.clear();seenDrops.clear();lastHP=3;lastInventory=null;coachMoved=false;roundShown='';inputSequence=0;lastInput='0,0';lastSent=0;
 run=new SoloRun(player);session=run.session;clockOffset=0;networkClock.ready=false;networkClock.best=Infinity;joinTicket=null;
 receive(run.snapshot());document.body.classList.add('in-match');$('#exitButton').classList.remove('hidden');$('#playOverlay').classList.add('hidden');$('#roundOverlay').classList.add('hidden');$('#modal').close();$('#roomCode').textContent='SOLO · LOCAL';$('#connectionStatus').textContent='SOLO · RUNNING ON YOUR DEVICE';
 lastTick=performance.now();ticks=0;timer=setInterval(()=>{if(!run)return;const current=performance.now(),dt=Math.min(.05,(current-lastTick)/1000);lastTick=current;run.step(dt);if(++ticks%3===0)receive(run.snapshot());},1000/60);
 toast('Solo is ready. Hold WASD or arrows to move.');return session;
};
})(typeof window!=='undefined'?window:globalThis);
