/* Reproducible players. Only reads telegraphed cues, positions, buttons and
   gauges. The same policy can drive real browser touches or a fast simulation. */
(function(global){
  'use strict';
  const Ice=global.Ice=global.Ice||{};
  class Pilot {
    constructor(style='expert',seed=123) {
      this.style=style; this.seed=seed>>>0; this.next=0; this.seen=-1;
      this.response=0; this.reaction=0; this.stop=0; this.mx=0; this.my=0;
      this.moving=false; this.holdUntil=0;
    }
    random() {
      this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
      return this.seed/4294967296;
    }
    run(s,io,dt) {
      if(s.mode!=='battle'||this.style==='idle') return;
      const novice=this.style==='novice', p=s.p,b=s.b, t=s.time;
      if(t<this.reaction) return;
      this.reaction=t+(novice?0.11+0.09*this.random():0.05);
      if(this.holdUntil>0&&t>=this.holdUntil){
        io.release('attack'); this.holdUntil=0;
      }
      if(b.state==='wind'&&this.seen!==b.seq) {
        this.seen=b.seq;
        // Newcomers sometimes ignore a warning or panic early. They improve
        // gradually as the fight progresses, without reading future attacks.
        const f=novice?Math.min(1,t/100):1;
        const r=this.random();
        this.response=novice?(r<0.25-0.1*f?-1:r<0.59-0.10*f?
          0.54+this.random()*0.27:0.12+this.random()*0.34):0.22+this.random()*0.11;
      }
      const dx=b.x-p.x,dz=b.z-p.z,d=Math.max(0.01,Math.hypot(dx,dz));
      const want=d>(novice?3.25:2.85);
      if(want&&t>=this.stop&&b.state!=='shift'){
        let a=Math.atan2(dx,-dz)-s.yaw+(novice?0.28*Math.sin(t*2):0);
        const x=Math.sin(a),y=-Math.cos(a);
        if(!this.moving||Math.hypot(x-this.mx,y-this.my)>0.12){
          io.stick(x,y);this.moving=true;this.mx=x;this.my=y;
        }
      }else if(this.moving){
        io.stick(0,0);this.moving=false;
      }
      if(b.state==='wind'&&b.left<=this.response&&p.evadeCD<=0) {
        this.response=-1;
        io.tap('evade'); this.next=t+(novice?0.4:0.13);return;
      }
      if(t<this.next || b.state==='shift')return;
      if(p.hp<(novice?54:45)&&p.heals>0&&p.healCD<=0){
        io.tap('heal');this.next=t+0.6;return;
      }
      if(p.energy===3&&b.state!=='break'&&p.counterCD<=0&&b.state!=='dive'){
        io.tap('counter');this.next=t+0.62;return;
      }
      if(d>(novice?6:4.45)&&p.dashCD<=0&&(!novice||this.random()<0.54)){
        io.tap('dash');this.next=t+0.32;return;
      }
      if(d<4.55&&p.attackCD<0.105&&this.holdUntil===0) {
        if(b.state!=='break'&&this.random()<(novice?0.13:0.085)&&b.state!=='wind'){
          io.press('attack');this.holdUntil=t+(novice?0.96:0.77);
          this.next=this.holdUntil+0.32;
        }else{
          io.tap('attack');
          this.next=t+(novice?0.69+this.random()*0.51:0.26);
        }
      }
    }
  }
  Ice.Pilot=Pilot;
})(typeof window!=='undefined'?window:globalThis);
