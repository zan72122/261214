/* 霜天一閃 | fixed-step combat. Lengths are metres, times are seconds.
   No renderer, DOM or test-player dependencies. Forward is -Z at yaw zero. */
(function(global) {
  'use strict';
  const Ice=global.Ice=global.Ice||{};
  const TAU=Math.PI*2, HZ=30, DT=1/HZ, RADIUS=14.8, MAX_HP=4960;
  const cap=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const mix=(a,b,u)=>a+(b-a)*u;
  const ease=u=>u*u*(3-2*u);
  // How far the bird has already folded toward the ice. Preserve that
  // fraction if a stagger ends early at the phase boundary or final blow.
  const stagger=b=>b.state==='break'?ease(cap(b.age/.36))*ease(cap(b.left/.41)):
    b.state==='shift'?b.fold*(1-ease(cap(b.age/.44))):b.state==='defeat'?b.fold:0;
  const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const wait=(v,dt)=>Math.max(0,v-dt);
  const length=(x,z)=>Math.hypot(x,z);
  const toward=(x,z)=>Math.atan2(x,-z);
  const distance=(a,b)=>length(a.x-b.x,a.z-b.z);
  const inside=(obj,r)=>{
    const d=length(obj.x,obj.z);
    if(d>r){obj.x*=r/d;obj.z*=r/d;}
  };
  const clampPoint=(x,z,r)=>{const p={x,z};inside(p,r);return p;};
  const WINDOW=0.43,SEPARATION=1.68;
  const canEvade=p=>p.evadeCD<=0&&p.action!=='counter';
  const canAct=p=>p.stun<=0&&p.action!=='counter'&&p.action!=='pursuit';
  // The same bonus for any player who keeps a long chain intact. It depends
  // only on consecutive hits, never on elapsed time or the test driver.
  const chainBonus=chain=>.14*cap((chain-15)/21);
  // The last light starts glowing after the second heal. Its bonus remains
  // until the end of this attempt, including counters and the follow-up.
  const AFTERGLOW=1.25;
  // Wind-up, hit area, recovery, and flight vary by move and phase.
  const MOVES={
    shard: {name:'氷羽',shape:'fan',wind:1.35,span:0.75,r:17,damage:9,rest:1.42,air:0.22},
    gust:  {name:'風薙ぎ',shape:'wave',wind:1.22,span:0,r:7.2,damage:11,rest:1.30,air:0},
    dive:  {name:'雪崩れ',shape:'dive',wind:1.52,span:0,r:4,damage:15,rest:1.65,air:2.9},
    claw:  {name:'霜踏み',shape:'talon',wind:1.12,span:1.18,r:5.4,damage:10,rest:1.20,air:0},
    flight:{name:'凍てつく翼',shape:'fan',wind:1.32,span:1.18,r:18,damage:11,rest:1.36,air:1.0},
    prism: {name:'虹羽乱舞',shape:'fan',wind:1.07,span:1.50,r:23,damage:11,rest:1.05,air:1.3},
    storm: {name:'白嵐',shape:'wave',wind:1.06,span:0,r:10.8,damage:13,rest:1.18,air:0.76},
    meteor:{name:'星墜とし',shape:'dive',wind:1.28,span:0,r:5.45,damage:17,rest:1.28,air:3.4},
    bloom: {name:'氷華葬',shape:'bloom',wind:1.25,span:0,r:3.3,damage:14,rest:1.02,air:1.0},
    echo:  {name:'返し風',shape:'talon',wind:0.92,span:2.0,r:7.7,damage:12,rest:1.12,air:0}
  };
  const SETS=[
    ['shard','gust','dive','flight','claw','dive','shard','flight','gust','claw'],
    ['bloom','meteor','prism','storm','echo','prism','meteor','bloom','storm','meteor']
  ];
  function initial(best,seed) {
    return {
      seed:seed>>>0, mode:'title', paused:false, time:0, clock:0, ambient:0,
      yaw:0, best:best||0, record:false, won:false, outro:0, phase:1, aurora:0, windTime:0,
      slow:0, freeze:0, shake:0, flash:0, hurt:0, insight:0, counter:0, shift:0,
      chain:0,combo:0, effects:[],cracks:[], hint:0, notice:'', noticeLife:0, noticeUntil:'',
      stats:{maxChain:0,insight:0,hits:0,counters:0,breaks:0,pursuits:0,attacks:0,
        charges:0,dashes:0,evades:0,heals:0,leg:0,wing:0,damage:0},
      p:{x:0,z:6.9,px:0,pz:6.9,yaw:0,hp:150,maxHp:150,energy:0,heals:3,
        walk:0,stride:0,hold:false,charge:0,queued:0,buffer:0,stabIndex:0,stabChain:0,
        attackCD:0,evadeCD:0,dashCD:0,healCD:0,counterCD:0,immune:0,hitFlash:0,
        action:'idle',age:0,span:0,fromX:0,fromZ:0,toX:0,toZ:0,pending:null,
        dx:0,dz:0,slide:0,stun:0, healGlow:0,breath:0},
      b:{x:0,z:-1.6,px:0,pz:-1.6,y:0,py:0,yaw:Math.PI,hp:MAX_HP,maxHp:MAX_HP,
        poise:100,maxPoise:100,state:'rest',left:1.32,duration:1.32,age:0,
        seq:0,index:0,move:'shard',aim:Math.PI,ax:0,az:0,sx:0,sz:0,sy:0,
        tx:0,tz:0,ty:0,target:'脚',pursued:false,read:false,hitFlash:0,
        hurt:0,flap:0,stroke:null,fold:0,pattern:[],lastDamage:0},
    };
  }
  function danger(s,x=s.p.x,z=s.p.z) {
    const b=s.b,m=MOVES[b.move],dx=x-b.sx,dz=z-b.sz,d=Math.hypot(dx,dz);
    switch(m.shape){
      case 'dive':return length(x-b.ax,z-b.az)<=m.r+0.25;
      case 'bloom':return b.pattern.some(c=>length(c.x-x,c.z-z)<=m.r+0.25);
      case 'wave':return d<=m.r+0.25;
      default:return d<=m.r+0.25&&(d<1.8||Math.abs(angle(toward(dx,dz)-b.aim))<=m.span+0.05);
    }
  }
  class Combat {
    constructor(onEvent=()=>{},best=0,seed=717) {
      this.emit=onEvent;
      this.s=initial(best,seed);
      this.seed=seed;
      this.stick={x:0,y:0};
      this.acc=0;
    }
    random(){
      const s=this.s;
      s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;
      return s.seed/4294967296;
    }
    start(seed=this.seed) {
      const best=this.s.best;
      this.s=initial(best,seed);
      this.s.mode='battle';
      this.stick.x=this.stick.y=0;
      this.acc=0;
      this.emit('start',{seed});
    }
    title(){
      this.s=initial(this.s.best,this.seed);
      this.acc=0;this.stick.x=this.stick.y=0;
      this.emit('title');
    }
    setMove(x,y){
      const d=Math.max(1,length(x,y));
      this.stick.x=x/d; this.stick.y=y/d;
    }
    cancel() {
      this.setMove(0,0);
      this.s.p.hold=false;this.s.p.charge=0;
      this.s.p.queued=0;this.s.p.buffer=0;
    }
    pause(value){
      if(this.s.mode!=='battle')return;
      this.s.paused=value;this.cancel();
      this.emit(value?'pause':'resume');
    }
    effect(kind,x,z,life,props) {
      const s=this.s;
      if(s.effects.length>96)s.effects.shift();
      s.effects.push({kind,x,z,age:0,life,...props});
    }
    crack(x,z,r) {
      const s=this.s;
      if(s.cracks.length>=12)s.cracks.shift();
      s.cracks.push({x,z,r,age:0,angle:this.random()*TAU});
    }
    message(text,life=.9,until=''){
      this.s.notice=text;this.s.noticeLife=life;this.s.noticeUntil=until;
    }
    clearAdvice(event){
      if(this.s.noticeUntil===event)this.s.noticeLife=0;
    }
    input(key,down,cancel=false) {
      const s=this.s,p=s.p,b=s.b;
      if(s.mode!=='battle'||s.paused)return;
      if(key==='attack'){
        if(!down){
          if(p.hold&&!cancel) {
            p.queued=p.charge>=0.50?2:1;
            // The instant the opening appears, a tap must commit to the
            // follow-up even while the counter's backswing is playing.
            const follow=p.action==='counter'&&b.state==='break'&&!b.pursued&&distance(p,b)<7.5;
            p.buffer=follow?Math.max(.21,p.span-p.age+.15):.21;
            this.tryAttack();
          }
          p.hold=false;p.charge=0;
        } else if(!p.hold){
          p.hold=true;p.charge=0;
        }
        return;
      }
      if(!down)return;
      if(key==='evade'&&canEvade(p)){
        this.evade();return;
      }
      if(!canAct(p))return;
      if(key==='counter'){
        if(p.energy<3){this.message('見切りで氷華を三つ集める',.9,'charged');return;}
        if(b.state==='shift'){this.message('極光が鎮まるのを待つ',.9,'shiftEnd');return;}
        if(p.counterCD>0)return;
        p.energy=0;p.counterCD=1.3;p.immune=1.12;p.attackCD=0.63;
        s.stats.counters++;s.counter=1.05;s.slow=0.18;
        this.action('counter',0.72);
        this.moveToTarget(1.5,0.95);
        p.pending={at:0.14,kind:'counter',dmg:182,poise:88,range:40};
        this.effect('ray',p.x,p.z,0.75,{tx:b.x,tz:b.z,high:b.y});
        this.emit('counter',{poise:b.poise,energy:p.energy,x:p.x,z:p.z});
      }else if(key==='dash'&&p.dashCD<=0&&p.action!=='evade'){
        this.action('dash',0.32);p.dashCD=1.38;p.attackCD=0.23;
        this.moveToTarget(1.95,0,6.5);
        p.pending={at:0.23,kind:'dash',dmg:21,poise:2,range:3.5};
        this.effect('trail',p.x,p.z,0.38,{tx:p.toX,tz:p.toZ});
        s.stats.dashes++;this.emit('dash');
      }else if(key==='heal'&&p.healCD<=0){
        if(!p.heals){this.message('雪灯は残りなし　残光で攻撃力 +25%');return;}
        if(p.hp>=p.maxHp){this.message('体力は満ちている',.9,'wounded');return;}
        this.action('heal',0.54);
        const healed=Math.min(p.heals===1?p.maxHp:90,p.maxHp-p.hp);
        p.hp+=healed;p.heals--;p.healCD=2.7;p.healGlow=1.18;p.attackCD=0.4;
        if(p.heals===1)this.message('雪灯の残光　攻撃力 +25%',2.2);
        else if(!p.heals)this.message('最後の一灯　体力全快',1.4);
        s.stats.heals++;this.effect('heal',p.x,p.z,1.18,{healed});
        this.emit('heal',{healed,left:p.heals});
      }
    }
    action(name,span) {
      const p=this.s.p;
      p.action=name;p.age=0;p.span=span;p.fromX=p.toX=p.x;p.fromZ=p.toZ=p.z;
      p.pending=null;
      if(name!=='idle'){p.hold=false;p.charge=0;p.queued=0;p.buffer=0;}
    }
    moveToTarget(stop,offset=0,max=40) {
      const {p,b}=this.s,d=distance(p,b)||0.001;
      const f=cap((d-stop)/d,0,max/d),x=(b.x-p.x),z=(b.z-p.z);
      const to=clampPoint(p.x+x*f-z/d*offset,p.z+z*f+x/d*offset,RADIUS);
      p.toX=to.x;p.toZ=to.z;
    }
    worldStick(){
      const {x,y}=this.stick,cy=Math.cos(this.s.yaw),sy=Math.sin(this.s.yaw);
      return {x:x*cy-y*sy,z:x*sy+y*cy};
    }
    evade() {
      const s=this.s,{p,b}=s,stick=this.worldStick();
      let dx=stick.x,dz=stick.z,d=length(dx,dz);
      if(d<0.18){
        // A stationary dodge slips tangentially. Prefer the side toward open ice.
        dx=Math.cos(p.yaw);dz=Math.sin(p.yaw);
        if(dx*p.x+dz*p.z>0){dx=-dx;dz=-dz;}
      }else{dx/=d;dz/=d;}
      const perfect=(b.state==='wind'&&!b.read&&b.left<=WINDOW&&danger(s));
      this.action('evade',0.40);
      const dist=perfect?1.95:2.62;
      // A straight roll through the centre of the bird would flip the
      // collision normal in one tick. Slide past the nearer leg instead.
      const gap=distance(p,b);
      if(b.y<1.85&&gap>.001&&gap<SEPARATION+dist){
        const x=(b.x-p.x)/gap,z=(b.z-p.z)/gap,forward=dx*x+dz*z;
        const tangent=Math.sqrt(Math.max(0,gap*gap-SEPARATION*SEPARATION));
        const limit=dist>=tangent?tangent/gap:(tangent*tangent+dist*dist)/(2*gap*dist);
        if(forward>limit){
          const steer=dz*x-dx*z;
          const side=Math.abs(steer)>.001?Math.sign(steer):p.z*x-p.x*z>0?-1:1;
          const lateral=side*Math.sqrt(1-limit*limit);
          dx=x*limit-z*lateral;dz=z*limit+x*lateral;
        }
      }
      const end=clampPoint(p.x+dx*dist,p.z+dz*dist,RADIUS);
      p.toX=end.x;p.toZ=end.z;p.evadeCD=0.69;p.immune=0.53;p.stun=0;
      p.attackCD=0.19;p.slide=0;s.stats.evades++;
      this.effect('slip',p.x,p.z,0.48,{tx:p.toX,tz:p.toZ,yaw:p.yaw});
      this.emit('evade',{left:b.left,seq:b.seq,perfect});
      if(b.state==='wind'&&!b.read&&b.left>WINDOW&&b.left<=p.evadeCD&&danger(s)){
        this.message('見切りには少し早い',.96);
      }
      if(perfect) {
        b.read=true;s.slow=0.36;s.insight=0.98;s.shake=0.10;s.flash=0.10;
        const was=p.energy;
        p.energy=Math.min(3,p.energy+1);s.stats.insight++;
        if(p.energy===3)this.clearAdvice('charged');
        this.effect('read',p.x,p.z,0.84,{yaw:p.yaw,ring:[b.x,b.y+2.17,b.z],earned:was<p.energy});
        this.emit('insight',{energy:p.energy,previous:was,left:b.left,seq:b.seq});
      }
    }
    tryAttack(){
      const s=this.s,{p,b}=s;
      if(!p.queued||p.attackCD>0||p.stun>0||p.action==='counter'||p.action==='pursuit')return;
      const charged=p.queued===2;
      if(b.state==='break'&&!b.pursued&&distance(p,b)<7.5) {
        this.action('pursuit',0.65);this.moveToTarget(1.58);
        p.immune=0.60;p.attackCD=0.60;
        p.pending={at:0.20,kind:'pursuit',dmg:140,poise:0,range:7.8};
        this.effect('trail',p.x,p.z,0.42,{tx:b.x,tz:b.z});
      }else{
        p.stabIndex=p.stabChain>0?(p.stabIndex+1)%3:0;
        if(charged)p.stabIndex=2;
        const span=charged?0.58:[0.41,0.43,0.55][p.stabIndex];
        this.action(charged?'charged':'thrust',span);
        this.moveToTarget(1.88,0,charged?1.85:0.48);
        p.attackCD=span-0.04;p.stabChain=1.05;
        p.pending={at:charged?0.18:0.10,kind:charged?'charged':'thrust',
          dmg:charged?80:[22,24,35][p.stabIndex],poise:charged?7:1.8,range:charged?5.12:4.12};
        s.stats.attacks++;if(charged)s.stats.charges++;
        this.emit('attack',{charged,index:p.stabIndex});
      }
    }
    connect(hit) {
      const s=this.s,{p,b}=s;
      const {kind,range,poise}=hit;
      const high=b.y>2&&kind!=='counter';
      const d=distance(p,b);
      const x=p.x+Math.sin(p.yaw)*Math.min(d,range-0.65),z=p.z-Math.cos(p.yaw)*Math.min(d,range-0.65);
      this.effect('stroke',p.x,p.z,0.27,{tx:x,tz:z,high:b.y,strong:kind!=='thrust',n:p.stabIndex});
      if(d>range||high||b.state==='shift'||b.hp<=0){
        this.emit('miss',{kind,d,high});return;
      }
      const broken=b.state==='break',before=b.poise;
      const target=broken?'胸':b.y>0.55?'翼':'脚';
      const big=kind==='counter'||kind==='pursuit';
      // Aurora plumage cushions the burst of a finisher. It never reduces
      // the counter's poise damage or shortens the pursuit opening.
      const armor=s.phase===2&&big ? .90 : 1;
      let dmg=Math.round((p.heals<=1?AFTERGLOW:1)*hit.dmg*armor*(1+chainBonus(s.chain))*
        (broken&&kind!=='pursuit'?1.5:1)*(target==='翼'?1.09:1));
      if(kind==='pursuit'&&broken){
        b.pursued=true;s.stats.pursuits++;
        this.emit('pursuit',{dmg});
      }
      if(target==='翼')s.stats.wing++;
      if(target==='脚')s.stats.leg++;
      s.chain++;s.combo=3.2;s.stats.maxChain=Math.max(s.stats.maxChain,s.chain);
      const prev=b.hp;
      b.hp=Math.max(s.phase===1?MAX_HP/2:0,b.hp-dmg);
      dmg=prev-b.hp;s.stats.damage+=dmg;
      b.lastDamage=dmg;b.hitFlash=kind==='thrust'?.076:kind==='counter'?.067:kind==='pursuit'?.082:.135;b.hurt=0.26;
      s.shake=Math.max(s.shake,big?0.33:kind==='charged'?0.16:0.053);
      s.freeze=big?0.095:kind==='charged'?0.055:0.023;
      if(big)s.flash=kind==='counter'?.068:.049;
      const h=target==='翼'?1.9:target==='胸'?1.15:0.72;
      this.effect('hit',mix(x,b.x,0.43),mix(z,b.z,0.43),0.65,{dmg,target,big,h});
      if(big||kind==='charged')this.crack(b.x,b.z,big?4.3:2.2);
      if(!broken)b.poise=Math.max(0,b.poise-poise);
      this.emit('hit',{kind,target,dmg,hp:b.hp,poiseBefore:before,poiseAfter:b.poise,chain:s.chain});
      if(b.hp===0){this.finish(true);return;}
      if(s.phase===1&&b.hp===MAX_HP/2){
        s.phase=2;s.shift=2.35;s.aurora=0;b.index=0;
        this.setBoss('shift',2.35);b.poise=100;b.pursued=false;
        b.sy=b.y;s.shake=0.32;
        this.effect('wake',b.x,b.z,2.3,{r:13});this.crack(b.x,b.z,6.5);
        this.emit('phase2',{hp:b.hp,maxHp:b.maxHp});
      }else if(!broken&&b.poise<=0){
        this.setBoss('break',3.12);b.pursued=false;
        s.stats.breaks++;this.effect('break',b.x,b.z,1.1);
        this.emit('break',{kind,poise:b.poise});this.crack(b.x,b.z,3.4);
      }
    }
    hurt(damage){
      const s=this.s,{p,b}=s;
      if(p.immune>0||b.read||!danger(s))return;
      p.hp=Math.max(0,p.hp-damage);this.clearAdvice('wounded');
      s.stats.hits++;s.chain=0;s.combo=0;s.shake=0.23;s.hurt=0.44;
      p.hitFlash=0.27;p.stun=0.26;p.immune=0.62;p.attackCD=0.24;
      const d=distance(p,b)||1;
      p.dx=(p.x-b.x)/d;p.dz=(p.z-b.z)/d;p.slide=0.28;
      this.action('hurt',0.3);
      this.effect('damage',p.x,p.z,0.6,{damage});
      this.emit('hurt',{damage,hp:p.hp,move:b.move});
      if(p.hp<=0)this.finish(false);
    }
    finish(won) {
      const s=this.s;
      this.cancel();s.mode='finish';s.won=won;s.outro=1.65;s.slow=0.35;
      // The finishing blow drives the two bodies apart across the ice.
      // Let the one with more free ice absorb recoil near the rim.
      const {p,b}=s,d=distance(p,b),space=Math.max(0,5.55-d);
      const a=d>.08?toward(b.x-p.x,b.z-p.z):p.yaw,dx=Math.sin(a),dz=-Math.cos(a);
      const bird=clampPoint(b.x+dx*space*(won?.85:.27),b.z+dz*space*(won?.85:.27),16.8);
      const left=Math.max(0,space-(bird.x-b.x)*dx-(bird.z-b.z)*dz);
      const hunter=clampPoint(p.x-dx*left,p.z-dz*left,RADIUS);
      const rest=Math.max(0,5.55-distance(hunter,bird));
      s.slideOut={player:{x:p.x,z:p.z},enemy:{x:b.x,z:b.z},hunter,
        bird:clampPoint(bird.x+dx*rest,bird.z+dz*rest,16.8),angle:a,yaw:p.yaw};
      s.record=won&&(!s.best||s.time<s.best);
      if(s.record)s.best=s.time;
      if(won) {
        b.fold=stagger(b);
        if(b.stroke&&b.stroke.stop===null)b.stroke.stop=s.clock;
        s.b.state='defeat';s.b.sy=s.b.y;
        this.effect('wake',s.b.x,s.b.z,1.65,{r:7.2});
        this.crack(s.b.x,s.b.z,5.2);
      }
      this.emit(won?'victory':'defeat',{elapsed:s.time,best:s.best,record:s.record});
    }
    setBoss(state,duration) {
      const b=this.s.b;
      b.fold=stagger(b);
      if(b.state==='shift'&&state!=='shift')this.clearAdvice('shiftEnd');
      // The art crosses the release tick in one continuous motion. A stagger
      // interrupts the current pose instead of finishing the cancelled attack.
      if(state==='wind')b.stroke={move:b.move,start:this.s.clock,stop:null};
      else if(state==='glide')b.stroke=null;
      else if(b.stroke&&b.stroke.stop===null&&state!=='rest')b.stroke.stop=this.s.clock;
      b.state=state;b.left=b.duration=duration;b.age=0;
    }
    glide() {
      const s=this.s,{p,b}=s;
      const list=SETS[s.phase-1],i=b.index++;
      b.move=list[i%list.length];
      const m=MOVES[b.move];
      b.sx=b.x;b.sz=b.z;b.sy=b.y;
      const a=toward(b.x-p.x,b.z-p.z)+(i===0?0:(this.random()-0.5)*1.15);
      const reach=m.shape==='dive'?6.8:m.shape==='fan'?5.8:m.shape==='talon'?3.0:4.25;
      const goal=clampPoint(p.x+Math.sin(a)*reach,p.z-Math.cos(a)*reach,RADIUS-2.3);
      b.tx=goal.x;b.tz=goal.z;b.ty=m.air;
      if(length(b.tx-p.x,b.tz-p.z)<2.5){
        const k=toward(-p.x,-p.z);
        const alt=clampPoint(p.x+Math.sin(k)*reach,p.z-Math.cos(k)*reach,RADIUS-2.3);
        b.tx=alt.x;b.tz=alt.z;
      }
      const span=cap(length(b.x-b.tx,b.z-b.tz)/9,0.62,1.25);
      this.setBoss('glide',span);
    }
    wind() {
      const s=this.s,{p,b}=s,m=MOVES[b.move];
      this.setBoss('wind',m.wind);b.seq++;b.read=false;
      b.sx=b.x;b.sz=b.z;b.sy=b.y;b.ax=p.x;b.az=p.z;
      b.aim=toward(p.x-b.x,p.z-b.z);b.pattern=[];
      if(m.shape==='bloom'){
        b.pattern.push({x:p.x,z:p.z});
        for(let i=0;i<5;i++){
          const a=i*TAU/5+b.aim;
          b.pattern.push({x:p.x+6.05*Math.cos(a),z:p.z+6.05*Math.sin(a)});
        }
      }
      this.emit(s.phase===1?'warning':'warning2',{move:b.move,seq:b.seq,wind:m.wind,shape:m.shape,r:m.r});
    }
    impact() {
      const s=this.s,{b}=s,m=MOVES[b.move];
      const x=m.shape==='dive'?b.ax:b.sx,z=m.shape==='dive'?b.az:b.sz;
      this.effect('impact',x,z,0.75,{r:m.r,aim:b.aim,shape:m.shape,span:m.span,pattern:b.pattern});
      if(m.shape==='bloom') {
        for(const c of b.pattern)this.crack(c.x,c.z,2.1);
      }else if(m.shape!=='fan')this.crack(x,z,m.shape==='dive'?5.3:2.8);
      if(m.shape==='dive')s.shake=Math.max(s.shake,0.19);
      this.emit('impact',{move:b.move,seq:b.seq,danger:danger(s),read:b.read});
      this.hurt(m.damage);
      if(s.mode!=='battle')return;
      b.sy=b.y;b.ty=m.shape==='fan'&&m.air>0.5?0.86:0;
      this.setBoss('rest',m.rest);
    }
    updateBoss(dt) {
      const s=this.s,{b,p}=s;
      b.age+=dt;b.left=wait(b.left,dt);b.flap+=dt*(b.state==='glide'?6:4);
      b.hitFlash=wait(b.hitFlash,dt);b.hurt=wait(b.hurt,dt);
      const u=cap(b.age/b.duration),m=MOVES[b.move];
      const bearing=toward(p.x-b.x,p.z-b.z);
      const tracking=b.state!=='wind'||b.left>0.58;
      if(tracking)b.yaw+=angle(bearing-b.yaw)*Math.min(1,dt*7.5);
      switch(b.state){
        case 'rest':
          b.y=mix(b.sy,b.ty,ease(cap(b.age/0.5)));
          if(b.left<=0)this.glide();
          break;
        case 'glide':
          b.x=mix(b.sx,b.tx,ease(u));b.z=mix(b.sz,b.tz,ease(u));
          b.y=mix(b.sy,b.ty,ease(u))+Math.sin(u*Math.PI)*0.74;
          if(b.left<=0)this.wind();
          break;
        case 'wind': {
          if(tracking&&m.shape!=='bloom'){
            b.aim=bearing;b.ax=p.x;b.az=p.z;
          }
          if(m.shape==='dive') {
            const q=ease(cap(1-b.left/0.37));
            b.x=mix(b.sx,b.ax-Math.sin(b.aim)*1.82,q);
            b.z=mix(b.sz,b.az+Math.cos(b.aim)*1.82,q);
            b.y=(b.sy+Math.sin(u*Math.PI)*0.52)*(1-q);
          }
          if(b.left<=0)this.impact();
          break;
        }
        case 'break':
          b.y=Math.max(0,b.y-dt*6);
          if(b.left<=0){b.poise=b.maxPoise;b.sy=0;b.ty=0;this.setBoss('rest',0.56);}
          break;
        case 'shift':
          b.y=mix(b.sy,0.72,ease(u))+Math.sin(u*Math.PI)*2.2;
          s.aurora=ease(cap(u*1.32));
          if(b.left<=0){s.aurora=1;this.glide();}
          break;
      }
      b.target=b.state==='break'?'胸':b.y>2?'空':b.y>0.55?'翼':'脚';
    }
    updatePlayer(dt) {
      const s=this.s,{p,b}=s;
      for(const k of ['attackCD','evadeCD','dashCD','counterCD','healCD','immune',
        'stun','hitFlash','slide','healGlow','stabChain']) p[k]=wait(p[k],dt);
      if(p.hold){
        const was=p.charge;
        p.charge=Math.min(1.3,p.charge+dt);
        if(was<.50&&p.charge>=.50-1e-9){
          p.charge=Math.max(.50,p.charge);
          this.emit('chargeReady');
        }
      }
      if(p.queued){p.buffer=wait(p.buffer,dt);if(!p.buffer)p.queued=0;else this.tryAttack();}
      const stick=this.worldStick(),amount=length(stick.x,stick.z);
      p.breath+=dt;p.age+=dt;
      let walking=0;
      if(p.action==='idle'){
        const speed=p.hold&&p.charge>0.23?2.55:5.4;
        p.x+=stick.x*dt*speed;p.z+=stick.z*dt*speed;walking=amount;
      }else if(p.action==='hurt'){
        p.x+=p.dx*p.slide*dt*35;p.z+=p.dz*p.slide*dt*35;
      }else{
        const frac=p.action==='counter'?0.23:p.action==='dash'?0.29:p.action==='evade'?0.36:p.action==='thrust'?0.14:0.24;
        const f=cap(p.age/frac),u=1-(1-f)*(1-f);
        p.x=mix(p.fromX,p.toX,u);p.z=mix(p.fromZ,p.toZ,u);
      }
      p.walk=mix(p.walk,walking,Math.min(dt*13,1));p.stride+=p.walk*dt*11.6;
      let d=distance(p,b);
      if(d<SEPARATION&&b.y<1.85){
        if(d<0.0001){p.z+=SEPARATION;}
        else{p.x=b.x+(p.x-b.x)*SEPARATION/d;p.z=b.z+(p.z-b.z)*SEPARATION/d;}
      }
      inside(p,RADIUS);
      if(distance(p,b)>0.2)p.yaw=toward(b.x-p.x,b.z-p.z);
      if(p.pending&&p.age>=p.pending.at){
        const hit=p.pending;p.pending=null;this.connect(hit);
      }
      if(p.action!=='idle'&&p.age>=p.span)this.action('idle',0);
    }
    step() {
      const s=this.s,{p,b}=s;
      if(s.paused)return;
      s.ambient+=DT;
      if(s.mode==='title'||s.mode==='result')return;
      p.px=p.x;p.pz=p.z;b.px=b.x;b.pz=b.z;b.py=b.y;
      for(const k of ['slow','freeze','shake','flash','hurt','insight','counter',
        'shift','noticeLife','combo'])s[k]=wait(s[k],DT);
      if(!s.combo)s.chain=0;
      const dt=DT*(s.freeze>0?0:s.slow>0?0.36:1);
      s.clock+=dt;
      // Integrate the wind during the shift. Multiplying total fight time
      // by instantaneous intensity would teleport flakes in longer duels.
      s.windTime+=s.aurora*dt;
      for(let i=s.effects.length-1;i>=0;i--){
        const e=s.effects[i];e.age+=dt;
        if(e.age>=e.life)s.effects.splice(i,1);
      }
      for(const c of s.cracks)c.age+=dt;
      if(s.mode==='finish'){
        s.outro=wait(s.outro,DT);
        const end=s.slideOut,u=1-Math.pow(1-cap((1.62-s.outro)/1.08),3);
        p.x=mix(end.player.x,end.hunter.x,u);p.z=mix(end.player.z,end.hunter.z,u);
        p.yaw=end.yaw+angle(end.angle-end.yaw)*u;
        b.x=mix(end.enemy.x,end.bird.x,u);b.z=mix(end.enemy.z,end.bird.z,u);
        p.hitFlash=wait(p.hitFlash,dt);b.hitFlash=wait(b.hitFlash,dt);
        b.hurt=wait(b.hurt,dt);
        if(s.won)b.y=Math.max(0,b.y-3*dt);
        if(!s.outro){s.mode='result';this.emit('result',{won:s.won});}
        return;
      }
      s.time+=DT;
      this.updatePlayer(dt);
      if(s.mode==='battle')this.updateBoss(dt);
      const goal=toward(b.x-p.x,b.z-p.z);
      s.yaw+=cap(angle(goal-s.yaw),-0.14,0.14)*Math.min(1,DT*19);
    }
    advance(seconds) {
      this.acc+=seconds;
      while(this.acc+1e-9>=DT) {
        this.acc-=DT;this.step();Ice.probe?.step();
      }
    }
  }
  Object.assign(Ice,{Combat,HZ,DT,RADIUS,MAX_HP,MOVES,WINDOW,danger,cap,mix,ease,angle,length,toward,distance,chainBonus,stagger,canEvade,canAct});
})(typeof window!=='undefined'?window:globalThis);
