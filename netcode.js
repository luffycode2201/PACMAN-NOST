(function(root){
const physics=typeof module!=='undefined'?require('./shared'):root;
class MovementPredictor {
  constructor(){this.player=null;this.pending=[];this.errorX=0;this.errorY=0;}
  input(seq,dir,at){this.pending.push({seq,dir:[...dir],at});if(this.pending.length>120)this.pending.shift();}
  reconcile(authoritative,map,snapshotTime,currentTime){
    const old=this.position(),reset=!this.player||this.player.id!==authoritative.id||!authoritative.alive;
    this.pending=this.pending.filter(i=>i.seq>(authoritative.inputSeq||0));
    const p={...authoritative,input:[...(authoritative.input||[0,0])]};
    let cursor=snapshotTime,end=Math.max(cursor,Math.min(currentTime,cursor+300));
    const advance=until=>{while(cursor<until){const ms=Math.min(1000/60,until-cursor);physics.movePlayer(p,map,ms/1000,cursor+ms);cursor+=ms;}};
    for(const command of this.pending){advance(Math.max(cursor,Math.min(end,command.at)));p.input=command.dir;}
    advance(end);this.player=p;
    const distance=old?Math.hypot(old.x-p.x,old.y-p.y):Infinity;
    this.errorX=!reset&&distance<3?old.x-p.x:0;this.errorY=!reset&&distance<3?old.y-p.y:0;
  }
  update(map,dt,input,time){if(!this.player)return null;this.player.input=input;physics.movePlayer(this.player,map,Math.min(dt,.04),time);const decay=Math.exp(-24*dt);this.errorX*=decay;this.errorY*=decay;return this.position();}
  position(){return this.player?{x:this.player.x+this.errorX,y:this.player.y+this.errorY}:null;}
  reset(){this.player=null;this.pending=[];this.errorX=this.errorY=0;}
}
function mergeSnapshot(previous,next){
  if(next.protocol!==2||next.full)return next;
  if(!previous||previous.round!==next.round)return null;
  const players=new Map(previous.players.map(p=>[p.id,p]));
  const pellets={...previous.pellets};for(const key of next.removedPellets||[])delete pellets[key];
  return {...previous,...next,map:previous.map,pellets,players:next.players.map(p=>({...players.get(p.id),...p}))};
}
const exports={MovementPredictor,mergeSnapshot};if(typeof module!=='undefined')module.exports=exports;else Object.assign(root,exports);
})(typeof window!=='undefined'?window:globalThis);
