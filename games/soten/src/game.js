(function(Ice){
  'use strict';
  const $=id=>document.getElementById(id);
  const game=$('game'),canvas=$('world');
  const probe=Ice.probe;
  const keys={best:'soten.1.best',sound:'soten.1.sound'};
  function read(k){try{return localStorage.getItem(keys[k]);}catch{return null;}}
  function save(k,value){try{localStorage.setItem(keys[k],String(value));}catch{/* private local file */}}
  const nBest=Number(read('best'));
  const sound=new Ice.Sound(read('sound')!=='off');
  let manual=false,preparing=false,contextLost=false,previous=0,view,lastMode='',dirty=false;
  let seed=probe?Number(new URLSearchParams(location.search).get('seed'))||717:717;
  const sim=new Ice.Combat((name,data)=>{
    probe?.event(name,data);
    if(!manual)sound.event(name,data);
    if(name==='victory'&&data.record&&!preparing)save('best',data.best);
  },Number.isFinite(nBest)&&nBest>0?nBest:0,seed);

  const digits=n=>String(n).padStart(2,'0');
  function clock(t,fraction=false){
    const cs=Math.round(t*100);
    return digits(Math.floor(cs/6000))+':'+digits(Math.floor(cs/100)%60)+(fraction?'.'+digits(cs%100):'');
  }
  function setText(el,value){if(el.textContent!==String(value))el.textContent=value;}
  function hide(el,value){if(el.hidden!==value)el.hidden=value;}
  // Move projected labels without triggering layout of the HUD on each tick.
  // Keep CSS pixel dimensions separate from adaptive 3D render resolution.
  let pxX=innerWidth*.01,pxY=innerHeight*.01;
  function place(el,q){
    const moved='translate3d('+(q.x*pxX).toFixed(1)+'px,'+(q.y*pxY).toFixed(1)+'px,0) translate(-50%,-50%)';
    if(el._place!==moved){el._place=moved;el.style.transform=moved;}
  }
  const rings=Array.from(document.querySelectorAll('.energy i'));
  const energy=rings[0].parentElement;
  const motes=Array.from({length:9},(_,i)=>{
    const el=document.createElement('i');
    el.className='mote';el.hidden=true;
    el.style.setProperty('--size',String(13-i*1.25));
    $('hud').appendChild(el);return el;
  });
  let lastRead=null,slotX=0,slotY=0;
  function showRead(s,on){
    const e=on&&s.p.energy>0&&s.effects.find(v=>v.kind==='read'&&v.earned);
    if(!e){
      if(lastRead)for(const el of motes)hide(el,true);
      lastRead=null;return;
    }
    if(e!==lastRead){
      for(const el of motes)el.classList.toggle('full',s.p.energy===3);
      const r=rings[s.p.energy-1].getBoundingClientRect();
      slotX=r.left+r.width*.5;slotY=r.top+r.height*.5;lastRead=e;
    }
    const from=view.screen(e.x,1.25,e.z);
    const h=pxY*100,w=pxX*100;
    for(let i=0;i<motes.length;i++){
      const u=Ice.cap((.98-s.insight-i*.016)/.62),el=motes[i];
      hide(el,u<=0||u>=1);
      if(el.hidden)continue;
      const x=Ice.mix(from.x*w*.01,slotX,u)+Math.sin(u*Math.PI)*.078*w;
      const y=Ice.mix(from.y*h*.01,slotY,u)-Math.sin(u*Math.PI)*.144*h;
      el.style.transform='translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0) translate(-50%,-50%) rotate(45deg)';
    }
  }
  const floats=Array.from({length:12},()=>{
    const el=document.createElement('span');el.className='damage';el.hidden=true;
    $('worldLabels').append(el);return el;
  });
  const top=$('callout').firstElementChild,bottom=$('callout').lastElementChild;
  const attackLabel=$('attackLabel'),healCount=$('healCount'),counterCount=$('counterCount');
  function showSound(){
    const svg=document.querySelector('[data-input="sound"] use');
    svg.setAttribute('href',sound.active?'#sound':'#mute');
    setText(document.querySelector('[data-input="pauseSound"]'),sound.active?'音を切る':'音を入れる');
  }
  function showMode(s){
    if(lastMode!==s.mode){
      game.dataset.mode=s.mode;lastMode=s.mode;
      if(s.mode==='title'){
        setText($('titleBest'),s.best?'自己最速　'+clock(s.best,true):'');
      }
      if(s.mode==='result'){
        setText($('outcome'),s.won?'討伐成功':'力尽きた');
        setText($('resultSub'),s.won?'氷冠の巨鳥　天霜':'輪が重なる瞬間に回避');
        setText($('timeLabel'),s.won?'討伐時間':'戦闘時間');
        setText($('finalTime'),clock(s.time,true));setText($('finalChain'),s.stats.maxChain);
        setText($('finalInsight'),s.stats.insight);setText($('finalHits'),s.stats.hits);
        setText($('best'),s.best?clock(s.best,true):'—');$('best').classList.toggle('new',s.record);
      }
      if(s.mode==='finish'||s.mode==='result')releaseAll();
    }
    hide($('pausePanel'),!s.paused);
  }
  function bar(id,value){
    const el=$(id),w=Ice.cap(value).toFixed(5);
    if(el._fill===w)return;
    el._fill=w;el.style.transform='scaleX('+w+')';
  }
  const cooling=new Map();
  for(const el of document.querySelectorAll('.action')){
    const shade=document.createElement('i');
    shade.className='cooldown';shade.setAttribute('aria-hidden','true');
    el.prepend(shade);cooling.set(el,shade);
  }
  function actionState(el,progress,dim,ready){
    el.classList.toggle('dim',dim);
    el.classList.toggle('ready',ready);
    const shade=cooling.get(el),pc=Math.ceil(Ice.cap(progress)*100);
    if(shade._amount===pc)return;
    shade._amount=pc;shade.style.setProperty('--cool',pc+'%');
  }
  function hud(s){
    const {p,b}=s;
    const broken=b.state==='break',wind=b.state==='wind',open=wind&&b.left<=Ice.WINDOW&&!b.read;
    const canRead=open&&Ice.danger(s)&&Ice.canEvade(p);
    const free=Ice.canAct(p);
    const counterReady=free&&p.energy===3&&p.counterCD<=0&&b.state!=='shift';
    const healReady=free&&p.heals>0&&p.healCD<=0&&p.hp<=54;
    const pursuit=broken&&!b.pursued&&Ice.distance(p,b)<7.5;
    if(game.dataset.phase!==String(s.phase))game.dataset.phase=s.phase;
    bar('hp',p.hp/p.maxHp);bar('bossHp',b.hp/b.maxHp);bar('bossGhost',b.hp/b.maxHp);
    bar('poise',b.poise/b.maxPoise);
    $('poise').parentElement.classList.toggle('broken',broken);
    setText($('opening'),broken?b.left.toFixed(1)+' 秒':'');
    setText($('healthText'),p.hp+' / '+p.maxHp);
    setText($('poiseLabel'),broken?'崩れ':'体勢');
    setText($('epithet'),s.phase===2?'極光の巨鳥':'氷冠の巨鳥');
    setText($('timer'),clock(s.time));
    rings.forEach((r,i)=>r.classList.toggle('on',i<p.energy));
    energy.classList.toggle('full',p.energy===3);
    if($('combo').dataset.n!==String(s.chain)){
      $('combo').dataset.n=s.chain;
      const boost=Math.round(Ice.chainBonus(s.chain)*100);
      $('combo').innerHTML=s.chain>=2?'<b>'+s.chain+'</b> 連斬'+(boost?'<small>威力 +'+boost+'%</small>':''):'';
    }
    setText(healCount,p.heals);setText(counterCount,counterReady?'':p.energy+'/3');
    setText($('healLabel'),p.heals===1?'全快':'回復');
    setText($('lampBonus'),p.heals<=1?'+25%':'');
    $('attack').classList.toggle('afterglow',p.heals<=1);
    actionState($('heal'),p.healCD/2.7,!p.heals,healReady);
    actionState($('dash'),p.dashCD/1.38,false,false);
    actionState($('evade'),p.evadeCD/.69,false,canRead);
    actionState($('counter'),p.counterCD/1.3,!counterReady,counterReady);
    actionState($('attack'),p.attackCD/.61,false,pursuit||p.charge>=.5);
    const queued=pursuit&&p.queued&&p.action==='counter';
    setText(attackLabel,queued?'追撃待ち':pursuit?'追撃':p.charge>=.5?'放つ':'攻撃');
    const charging=p.hold&&p.charge>.16;
    hide($('charge'),!charging);
    if(charging){
      bar('chargeFill',p.charge/.50);
      $('charge').classList.toggle('full',p.charge>=.5);
    }
    $('flash').style.opacity=Ice.cap(s.flash*2.86);
    $('hurt').style.opacity=Ice.cap(s.hurt*3);
    const target=$('target');
    setText(target,b.state==='shift'||b.target==='空'||s.mode!=='battle'?'':b.target);
    setText($('telegraph'),wind&&!b.read?Ice.MOVES[b.move].name+(canRead?'　◆ 回避':''):'');
    let call='',sub='',isGold=false,opacity=1;
    if(s.mode==='finish'){call=s.won?'討伐':'敗北';opacity=Ice.cap(s.outro);}
    else if(s.shift>0){call='極光';sub='天霜　第二形態';opacity=Ice.cap(s.shift*2);}
    else if(s.counter>0){call='天穿ち';sub=queued?'追撃待ち':pursuit?'体勢崩し　攻撃で追撃':'氷華解放';isGold=true;opacity=Ice.cap(s.counter*3);}
    else if(s.insight>0){call='見切り';sub=p.energy===3?'天穿ち　解放':'氷華　'+p.energy+' / 3';opacity=Ice.cap(s.insight*3);}
    else if(broken){call=b.pursued?'':'体勢崩し';sub=pursuit?'攻撃で追撃':'';isGold=true;}
    setText(top,call);setText(bottom,sub);
    $('callout').classList.toggle('gold',isGold);
    const reading=call==='見切り';
    $('callout').classList.toggle('reading',reading);
    $('callout').classList.toggle('unlock',reading&&counterReady);
    showRead(s,reading);
    $('callout').style.opacity=opacity;
    let hint='';
    if(s.noticeLife>0)hint=s.notice;
    else if(s.mode==='battle'&&!call){
      if(counterReady)hint='天穿ちで体勢を崩せ';
      else if(broken&&!b.pursued)hint='近づいて追撃';
      else if(wind&&!b.read&&p.evadeCD>0&&p.evadeCD<b.left)hint='回避が光るまで待つ';
      else if(s.stats.insight<1&&s.time<15&&free){
        if(wind)hint='輪が重なる瞬間に回避';
        else if(p.hold)hint=p.charge>=.5?'指を離して溜め突き':'光ったら離して溜め突き';
        else if(Ice.distance(p,b)<=4.12)hint='攻撃で連突き、長押しで溜め突き';
        else if(p.action!=='dash'&&p.action!=='evade')
          hint=p.dashCD>0?'スティックで近づく':'突進で近づき、攻撃で連突き';
      }
      else if(p.hp<=50&&healReady)hint='雪灯で体力を回復できる';
    }
    setText($('hint'),hint);
    let n=0;
    for(const e of s.effects){
      if(!['hit','damage','heal'].includes(e.kind)||n>=floats.length)continue;
      const u=e.age/e.life,q=view.screen(e.x,(e.h||1.3)+.72+.89*u,e.z);
      q.x+=e.kind==='hit'?4.82:-4.4;
      const el=floats[n++];hide(el,false);
      const kind='damage'+(e.big?' big':e.kind==='heal'?' green':e.kind==='damage'?' red':'');
      if(el.className!==kind)el.className=kind;
      el.style.opacity=Ice.cap((1-u)*3);place(el,q);
      setText(el,e.dmg|| (e.healed?'+'+e.healed:'−'+e.damage));
    }
    while(n<floats.length)hide(floats[n++],true);
  }
  // Attach these labels to the pose just delivered to the screen. The next
  // simulation step can be ahead of a worker that is still drawing that pose.
  // The charge, prompt and availability values continue to update every tick.
  function positionLabels(){
    const b=view.bird.root.position,p=view.hunter.root.position;
    place($('target'),view.screen(b.x,b.y+.37,b.z));
    place($('charge'),view.screen(p.x,2.16,p.z));
  }
  function painted(info){
    if(!info){dirty=true;return;}
    positionLabels();
    probe?.frame(info);
  }
  function render(alpha=1){
    const s=sim.s;showMode(s);
    if(contextLost||!view)return;
    if(s.mode==='title'){dirty=false;return;}
    if(!manual&&view.raster?.busy)dirty=true;
    else{
      dirty=false;
      if(!manual&&s.mode==='battle'&&!s.paused)view.quality(performance.now());
      const draw=view.render(s,alpha,manual?null:painted);
      if(draw)painted(draw);
    }
    if(s.mode==='battle'||s.mode==='finish')hud(s);
    else {$('flash').style.opacity=0;$('hurt').style.opacity=0;}
  }
  const active=new Map(),pressed=new Map(),timers=new Map();
  const knob=$('stick').querySelector('span');
  const skills=['attack','evade','counter','dash','heal'];
  function setPause(pause){
    releaseAll();sim.pause(pause);previous=performance.now();view.lastPaint=0;showMode(sim.s);
    sound.volume(pause);
  }
  function menu(key){
    switch(key){
      case 'start':case 'retry':
        releaseAll();$('guide').hidden=true;sim.start(seed);previous=performance.now();showMode(sim.s);
        view.lastPaint=0;view.raster?.invalidate();
        if(!manual)render();break;
      case 'pause': setPause(true);break;
      case 'resume':setPause(false);break;
      case 'pauseSound':case 'sound':sound.toggle();save('sound',sound.active?'on':'off');showSound();break;
      // A second finger may still be holding Start or Resume underneath.
      case 'guide':case 'pauseGuide':releaseAll();$('guide').hidden=false;break;
      case 'guideClose':releaseAll();$('guide').hidden=true;break;
      case 'leave':case 'home':
        releaseAll();$('guide').hidden=true;sim.title();sound.volume(false);showMode(sim.s);break;
    }
  }
  function moveStick(a,x,y){
    const dx=(x-a.x)/a.r,dy=(y-a.y)/a.r;
    const len=Math.hypot(dx,dy),limit=Math.max(1,len);
    const k=Ice.cap((len-.075)/.85);
    const ux=dx/limit,uy=dy/limit;
    sim.setMove(len?k*dx/len:0,len?k*dy/len:0);
    knob.style.transform='translate('+(ux*a.r).toFixed(2)+'px,'+(uy*a.r).toFixed(2)+'px)';
  }
  function down(e){
    if(e.button!==0||active.has(e.pointerId))return;
    const btn=e.target.closest('button[data-input]');
    if(!btn||btn.disabled)return;
    const key=btn.dataset.input;
    if(pressed.has(key))return;
    e.preventDefault();
    const a={btn,key};
    active.set(e.pointerId,a);pressed.set(key,e.pointerId);
    if(e.isTrusted){
      try{game.setPointerCapture(e.pointerId);}catch{}
      if(!manual)sound.unlock();
    }
    btn.classList.add('pressed');
    if(key==='stick'){
      const r=btn.getBoundingClientRect();a.x=r.x+r.width*.5;a.y=r.y+r.height*.5;a.r=r.width*.346;
      moveStick(a,e.clientX,e.clientY);
    } else if(skills.includes(key))sim.input(key,true);
    probe?.input(e,key);
  }
  function move(e){
    const a=active.get(e.pointerId);if(!a)return;
    e.preventDefault();
    if(a.key==='stick'){moveStick(a,e.clientX,e.clientY);probe?.input(e,a.key);}
  }
  function release(id,cancel,event){
    const a=active.get(id);if(!a)return;
    const {btn,key}=a;
    active.delete(id);pressed.delete(key);btn.classList.remove('pressed');
    if(key==='stick'){
      sim.setMove(0,0);knob.style.transform='';
    }else if(skills.includes(key)){
      sim.input(key,false,cancel);
      if(event?.isTrusted&&!cancel){
        clearTimeout(timers.get(btn));btn.classList.add('pulse');
        timers.set(btn,setTimeout(()=>btn.classList.remove('pulse'),85));
      }
    }else if(!cancel&&event){
      const r=btn.getBoundingClientRect();
      if(event.clientX>=r.left-8&&event.clientX<=r.right+8&&event.clientY>=r.top-8&&event.clientY<=r.bottom+8)menu(key);
    }
    if(event&&!cancel)probe?.input(event,key);
  }
  function releaseAll(){for(const id of [...active.keys()])release(id,true);sim.cancel();}
  game.addEventListener('pointerdown',down);
  window.addEventListener('pointermove',move,{passive:false});
  window.addEventListener('pointerup',e=>release(e.pointerId,false,e));
  window.addEventListener('pointercancel',e=>release(e.pointerId,true,e));
  game.addEventListener('lostpointercapture',e=>release(e.pointerId,true,e));
  for(const k of ['contextmenu','gesturestart','dragstart'])game.addEventListener(k,e=>e.preventDefault());
  function inactive(){
    if(sim.s.mode==='battle'&&!manual)setPause(true);else releaseAll();
    sound.volume(true);
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)inactive();
    else{previous=performance.now();sound.volume(sim.s.paused);}
  });
  window.addEventListener('pagehide',inactive);
  window.addEventListener('blur',()=>{if(!manual)releaseAll();});
  window.addEventListener('resize',()=>{
    pxX=innerWidth*.01;pxY=innerHeight*.01;lastRead=null;
    for(const el of motes)hide(el,true);
    releaseAll();
    if(innerWidth<innerHeight&&sim.s.mode==='battle')setPause(true);
    view?.resize();render();
  });
  function notice(text){
    $('noticePanel').hidden=!text;setText($('noticePanel'),text);
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();if(e.target!==view?.canvas)return;
    contextLost=true;inactive();
    notice('描画を復旧しています…');
  });
  canvas.addEventListener('webglcontextrestored',e=>{
    if(e.target!==view?.canvas)return;
    contextLost=false;notice('');view?.resize();render();
  });
  function frame(now){
    requestAnimationFrame(frame);
    view?.raster?.present();
    if(manual||contextLost||document.hidden)return;
    const delta=previous?Math.max(0,(now-previous)*.001):0;previous=now;
    const s=sim.s;
    if(s.paused||s.mode==='title'||s.mode==='result'){
      if(dirty&&!view.raster?.busy)render();
      return;
    }
    sim.advance(Math.min(.5,delta));
    render(Ice.cap(sim.acc*Ice.HZ));sound.update(sim.s);
  }
  function testScene(name,sceneSeed){
    if(!probe)return;
    releaseAll();seed=sceneSeed;sim.seed=seed;lastMode='';
    $('guide').hidden=true;
    if(name==='title'){sim.title();return;}
    sim.start(seed);
    if(name==='battle')return;
    // Obtain named scenes by playing the real simulation from its initial state.
    const pilot=new Ice.Pilot(name==='defeat'?'idle':'expert',seed);
    const io={stick:(x,y)=>sim.setMove(x,y),tap:key=>{sim.input(key,true);sim.input(key,false);},
      press:key=>sim.input(key,true),release:key=>sim.input(key,false)};
    const reached={
      warning:s=>s.b.state==='wind'&&s.b.left<.84,
      insight:s=>s.insight>.65,counter:s=>s.counter>.3&&s.counter<.86,
      break:s=>s.b.state==='break',phase2:s=>s.phase===2&&s.b.state==='wind',
      result:s=>s.mode==='result'&&s.won,defeat:s=>s.mode==='result'&&!s.won
    }[name];
    if(!reached)throw RangeError('Unknown QA scene '+name);
    preparing=true;
    try{
      for(let i=0;i<240*Ice.HZ;i++){
        pilot.run(sim.s,io,Ice.DT);sim.advance(Ice.DT);
        if(reached(sim.s)){sim.cancel();return;}
      }
      throw Error('Scene not reached '+name);
    }finally{preparing=false;}
  }
  showSound();showMode(sim.s);
  try{
    view=new Ice.View(canvas);
    view.render(sim.s,1,()=>{});
    positionLabels();
  }catch(err){
    notice('3D描画を開始できませんでした。WebGL 2 が使える横画面のブラウザで開き直してください。');
    throw err;
  }
  document.querySelector('[data-input="start"]').disabled=false;
  probe?.attach({
    get canvas(){return view.canvas;},get state(){return sim.s;},render:()=>render(),
    framing:()=>{
      const s=sim.s,{p,b}=s,c=view.camera;
      view.placeCamera(s,p.x,p.z,b.x,b.z,b.y,s.clock);
      view.hunter.pose(s,s.clock,p.x,p.z);
      view.bird.pose(s,s.clock,b.x,b.z,b.y);
      const point=(parent,x,y,z)=>{
        const v=parent.localToWorld(new THREE.Vector3(x,y,z)),q=view.screen(v.x,v.y,v.z);
        return [+q.x.toFixed(2),+q.y.toFixed(2),q.visible];
      };
      const hood=point(view.hunter.hood,0,.19,0),head=point(view.bird.head,0,0,.6);
      const crest=point(view.bird.head,0,1.08,-1.19);
      const heel=Math.max(...view.hunter.limbs.map(leg=>point(leg.shoe,0,-.078,.075)[1]));
      const feet=Math.min(...view.hunter.limbs.map(leg=>point(leg.shoe,0,-.078,.075)[1]));
      let halo=null,rings=null;
      if(s.b.state==='wind'&&!b.read){
        const ratio=Ice.cap((b.left-Ice.WINDOW)/(Ice.MOVES[b.move].wind-Ice.WINDOW));
        const arc=Ice.halo(c,[b.x,b.y+2.17,b.z]);
        const center=new THREE.Vector3(...arc.center).applyMatrix4(c.matrixWorldInverse);
        const radius=(1.61+1.57*ratio)*arc.scale;
        const edge=k=>+(50-50*(center.y+radius*k)*c.projectionMatrix.elements[5]/-center.z).toFixed(2);
        halo=[edge(1),edge(-1)];
        const q=view.screen(...arc.center);
        rings={x:q.x,y:q.y,outer:(halo[1]-halo[0])*.5,inner:50*1.61*arc.scale*c.projectionMatrix.elements[5]/-center.z};
      }
      return {hood,head,crest,heel,feet,halo,rings,fov:+c.fov.toFixed(2)};
    },
    advance:seconds=>sim.advance(seconds),load:testScene,
    manual:on=>{manual=on;previous=performance.now();view.lastPaint=0;view.raster?.invalidate();},
    info:()=>({physicsHz:Ice.HZ,pointers:active.size,...view.info()})
  });
  requestAnimationFrame(frame);
})(window.Ice);
