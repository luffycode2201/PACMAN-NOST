(function(root){
class GameConnection {
  constructor(url,fetcher=globalThis.fetch,options={}){this.url=url;this.fetcher=fetcher;this.status='idle';this.promise=null;this.started=0;this.readyAt=0;this.budget=options.budget||75000;this.joinBudget=options.joinBudget||95000;this.delay=options.delay||1000;}
  warm(){if(this.status==='ready'&&Date.now()-this.readyAt<60000)return Promise.resolve();if(this.promise)return this.promise;
    this.started=Date.now();this.status='waking';
    this.promise=(async()=>{while(Date.now()-this.started<this.budget){try{const response=await this.fetcher(this.url+'/api/health',{signal:AbortSignal.timeout(Math.min(12000,this.budget))});if(response.status===403)throw Object.assign(Error('The game connection is not available. Please try again shortly.'),{permanent:true});const health=await response.json();if(response.ok&&health.ok){this.status='ready';this.readyAt=Date.now();return;}}catch(error){if(error.permanent)throw error;}
      await new Promise(resolve=>setTimeout(resolve,this.delay));}
      throw Error('The game server is taking longer than usual. Please try again.');
    })().catch(error=>{if(this.status==='ready')return;this.status='offline';throw error;}).finally(()=>{this.promise=null;});return this.promise;
  }
  async join(payload,{signal}={}){
    // The actual join is never gated by a slow or cached health probe.
    // Keep this request id unchanged across retries: the server deduplicates it.
    const started=Date.now();let lastMessage='The arena is unavailable. Please try again.';
    while(Date.now()-started<this.joinBudget){
      if(signal?.aborted)throw signal.reason||Object.assign(Error('Joining cancelled.'),{name:'AbortError'});
      const remaining=this.joinBudget-(Date.now()-started);
      try{
        const timeout=AbortSignal.timeout(Math.max(1,Math.min(65000,remaining)));
        const response=await this.fetcher(this.url+'/api/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:signal?AbortSignal.any([signal,timeout]):timeout});
        let result;try{result=await response.json();}catch{result=null;}
        if(response.ok&&typeof result?.id==='string'&&typeof result?.room==='string'){
          this.status='ready';this.readyAt=Date.now();return result;
        }
        if(response.status===403)throw Object.assign(Error('This website cannot connect to the arena. Please reload and try again.'),{permanent:true});
        if(response.status>=400&&response.status<500&&![408,429].includes(response.status))throw Object.assign(Error(result?.error||'Unable to join this room. Try a new room code.'),{permanent:true});
        lastMessage=result?.error||'The server is still starting. Please try again.';
      }catch(error){if(signal?.aborted)throw signal.reason||error;if(error.permanent)throw error;}
      const pause=Math.min(this.delay,Math.max(0,this.joinBudget-(Date.now()-started)));
      await new Promise((resolve,reject)=>{const done=()=>{signal?.removeEventListener('abort',abort);resolve();};const timer=setTimeout(done,pause);const abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(signal.reason||Object.assign(Error('Joining cancelled.'),{name:'AbortError'}));};signal?.addEventListener('abort',abort,{once:true});});
    }
    throw Error(lastMessage+' You can retry or cancel below.');
  }
}
if(typeof module!=='undefined')module.exports={GameConnection};else{root.GameConnection=GameConnection;root.gameConnection=new GameConnection((root.MUNCH_CONFIG?.apiBaseUrl||'').replace(/\/$/,''));root.gameConnection.warm().catch(()=>{});}
})(typeof window!=='undefined'?window:globalThis);
