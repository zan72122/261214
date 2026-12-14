/* Local Web Audio score. Bell overtones, wind and pitched drum, unlocked by a
   gesture. Audio failure or an interrupted context never gates a combat action. */
(function(Ice){
  'use strict';
  class Sound {
    constructor(active=true) {this.active=active;this.ctx=null;this.nextBar=0;this.beat=0;this.scene='title';}
    unlock(){
      if(!this.active)return;
      try{
        if(!this.ctx) {
          const Audio=window.AudioContext||window.webkitAudioContext;
          if(!Audio)return;
          const c=this.ctx=new Audio();
          this.master=c.createGain();this.master.gain.value=.52;
          const compressor=c.createDynamicsCompressor();this.master.connect(compressor);compressor.connect(c.destination);
          const buf=this.noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate);
          const data=buf.getChannelData(0),r=Ice.seedRandom(863);
          for(let i=0;i<data.length;i++)data[i]=r()*2-1;
          const wind=c.createBufferSource();wind.buffer=buf;wind.loop=true;
          this.air=c.createBiquadFilter();this.air.type='bandpass';this.air.frequency.value=320;this.air.Q.value=.9;
          this.windGain=c.createGain();this.windGain.gain.value=.14;
          wind.connect(this.air);this.air.connect(this.windGain);this.windGain.connect(this.master);wind.start();
        }
        if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{});
      }catch{this.active=false;}
    }
    toggle(){this.active=!this.active;if(this.active)this.unlock();this.volume(false);}
    volume(mute){
      if(!this.ctx)return;
      this.master.gain.setTargetAtTime(this.active&&!mute?.52:0,this.ctx.currentTime,.025);
    }
    tone(hz,len,gain,type='sine',when=0,end=hz){
      if(!this.active||!this.ctx)return;
      const c=this.ctx,t=c.currentTime+when,o=c.createOscillator(),g=c.createGain();
      o.type=type;o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(end,t+len);
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(gain,t+.009);
      g.gain.exponentialRampToValueAtTime(.0001,t+len);
      o.connect(g);g.connect(this.master);o.start(t);o.stop(t+len+.01);
    }
    rush(freq,len,volume,when=0){
      if(!this.active||!this.ctx)return;
      const c=this.ctx,t=c.currentTime+when,o=c.createBufferSource(),g=c.createGain(),f=c.createBiquadFilter();
      o.buffer=this.noise;f.type='bandpass';f.Q.value=.62;
      f.frequency.setValueAtTime(freq,t);f.frequency.exponentialRampToValueAtTime(freq*.19,t+len);
      g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(volume,t+.022);
      g.gain.exponentialRampToValueAtTime(.0001,t+len);
      o.connect(f);f.connect(g);g.connect(this.master);o.start(t);o.stop(t+len+.01);
    }
    bell(hz,volume=.19,delay=0,len=.92){
      this.tone(hz,len,volume,'sine',delay);
      this.tone(hz*2.006,len*.58,volume*.26,'sine',delay);
      this.tone(hz*3.92,len*.22,volume*.12,'sine',delay);
    }
    event(k,d={}) {
      if(!this.active||!this.ctx)return;
      switch(k){
        case 'start':this.beat=0;this.nextBar=0;this.bell(293.66);this.bell(440,.17,.12);this.rush(460,1.6,.37);break;
        case 'chargeReady':this.bell(1174.66,.11,0,.64);this.bell(1760,.07,.058,.62);break;
        case 'attack':
          this.rush(d.charged?1500:[3150,3680,2130][d.index],d.charged?.36:.17,.41);
          if(d.charged)this.tone(220,.48,.26,'triangle',.04,55);
          break;
        case 'hit':this.rush(4600,.15,.39);this.tone(173,.14,.29,'triangle',0,50);this.bell(922+d.chain%3*134,.059,0,.29);break;
        case 'dash':case 'evade':this.rush(1260,.39,.37);break;
        case 'insight':
          this.tone(392,.31,.16,'sine',0,1568);
          [784,1174.66,1568].slice(0,d.energy).forEach((f,i)=>this.bell(f,.21,i*.076,1.21));
          break;
        case 'counter':case 'pursuit':
          this.rush(7100,.64,.68);this.tone(265,.96,.54,'triangle',.12,38);
          this.bell(587,.23,.17,1.1);this.bell(880,.18,.205);break;
        case 'break':this.rush(4510,.76,.54);this.tone(98,.42,.46,'triangle',0,39);break;
        case 'warning':case 'warning2':
          this.tone(k==='warning'?233:311,.63,.13,'triangle',0,k==='warning'?349:466);
          this.rush(890,.76,.24);break;
        case 'impact':this.rush(d.move==='dive'||d.move==='meteor'?430:1510,.47,.45);break;
        case 'hurt':this.rush(560,.36,.63);this.tone(132,.25,.38,'triangle',0,41);break;
        case 'heal':[587,740,880,1175].forEach((f,i)=>this.bell(f,.145,.09*i));break;
        case 'phase2':this.rush(1300,1.95,.76);this.tone(110,1.8,.25,'triangle',0,55);this.bell(622.25,.24,.27,1.8);break;
        case 'victory':[293.66,440,587.33,659,880,1174.66].forEach((f,i)=>this.bell(f,.27,.196*i,2));break;
        case 'defeat':this.tone(146.83,2.1,.24,'sine',0,73.415);break;
      }
    }
    update(s){
      if(!this.ctx||!this.active||s.paused)return;
      const c=this.ctx,t=c.currentTime;
      if(t<this.nextBar)return;
      const fight=s.mode==='battle';
      this.air.frequency.setTargetAtTime(310+sinSmall(t)*100+s.aurora*315,t,.45);
      this.windGain.gain.setTargetAtTime((fight?.093:.056)+.078*s.aurora,t,.47);
      const i=(this.beat++)%32;
      this.nextBar=t+(fight?(s.phase===2?.218:.304):.63);
      if(!fight)return;
      const base=[73.416,65.406,55,73.416][Math.floor(i/8)];
      if(i%8===0){
        this.tone(base,2.63,.14,'sine');this.tone(base*1.5,2.04,.06,'triangle');
      }
      if([0,3,6].includes(i%8)){
        this.tone(108,.36,i%8?.13:.22,'sine',0,38);this.rush(318,.31,.12);
      }
      const melody=[293.66,440,392,329.63,293.66,261.63,220,293.66];
      if(i%4===0)this.bell(melody[Math.floor(i/4)],.035,0,1.12);
    }
  }
  function sinSmall(t){return Math.sin(t*.67);}
  Ice.Sound=Sound;
})(window.Ice);
