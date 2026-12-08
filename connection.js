(function(root){
class GameConnection {
  constructor(url,fetcher=globalThis.fetch,options={}){this.url=url;this.fetcher=fetcher;this.status='idle';this.promise=null;this.started=0;this.readyAt=0;this.budget=options.budget||75000;this.delay=options.delay||1000;}
  warm(){if(this.status==='ready'&&Date.now()-this.readyAt<60000)return Promise.resolve();if(this.promise)return this.promise;
    this.started=Date.now();this.status='waking';
    this.promise=(async()=>{while(Date.now()-this.started<this.budget){try{const response=await this.fetcher(this.url+'/api/health',{signal:AbortSignal.timeout(Math.min(12000,this.budget))});if(response.status===403)throw Object.assign(Error('The game connection is not available. Please try again shortly.'),{permanent:true});const health=await response.json();if(response.ok&&health.ok){this.status='ready';this.readyAt=Date.now();return;}}catch(error){if(error.permanent)throw error;}
      await new Promise(resolve=>setTimeout(resolve,this.delay));}
      throw Error('The game server is taking longer than usual. Please try again.');
    })().catch(error=>{this.status='offline';throw error;}).finally(()=>{this.promise=null;});return this.promise;
  }
}
if(typeof module!=='undefined')module.exports={GameConnection};else{root.GameConnection=GameConnection;root.gameConnection=new GameConnection((root.MUNCH_CONFIG?.apiBaseUrl||'').replace(/\/$/,''));root.gameConnection.warm().catch(()=>{});}
})(typeof window!=='undefined'?window:globalThis);
