/* Optional, local test bridge. Loaded before the application. Nothing runs
   without ?qa. No access to damage, costs or hit tests from the input driver. */
(function (global) {
  'use strict';
  const Ice = global.Ice = global.Ice || {};
  if (!new URLSearchParams(location.search).has('qa')) return;
  const errors = [], frames = [], history = [], latency = [], eventTiming = [];
  const perf = {
    frames:0, steps:0, calls:0, triangles:0, maxCalls:0, maxTriangles:0,
    lost:0, restored:0, inputCount:0, lastFrame:0, maxGap:0, start:0,
  };
  let engine, ready=false, startWall, driver, pointer=4500, manual=false;
  const copy = v => JSON.parse(JSON.stringify(v));
  function remember(a,v,limit) {
    if(a.length>=limit) a.splice(0,Math.floor(limit/4));
    a.push(v);
  }
  function stats(samples) {
    const sorted=samples.slice().sort((a,b)=>a-b);
    const pct=p=>sorted[Math.ceil(sorted.length*p)-1] ?? null;
    return {count:samples.length, p50:pct(0.5),p95:pct(0.95),p99:pct(0.99),
      max:pct(1),within100:samples.filter(n=>n<=100).length};
  }
  window.addEventListener('error',e=>errors.push(String(e.error?.stack || e.message || e.target?.src || 'error')),true);
  window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
  document.addEventListener('webglcontextlost',()=>perf.lost++,true);
  document.addEventListener('webglcontextrestored',()=>perf.restored++,true);
  if(window.PerformanceObserver?.supportedEntryTypes?.includes('event')){
    const obs = new PerformanceObserver(list=>{
      for(const e of list.getEntries()) if(e.name==='pointerdown'||e.name==='pointerup') {
        remember(eventTiming, [e.name,e.startTime,e.duration,e.processingStart,e.processingEnd],65536);
      }
    });
    obs.observe({type:'event',durationThreshold:16,buffered:true});
  }
  Ice.probe = {
    frame(info) {
      const now=performance.now();
      if(!perf.start) perf.start=now;
      if(perf.lastFrame) {
        const dt=now-perf.lastFrame;
        perf.maxGap=Math.max(perf.maxGap,dt);
        remember(frames,dt,600);
      }
      perf.frames++; perf.lastFrame=now;
      perf.calls=info.calls; perf.triangles=info.triangles;
      perf.maxCalls=Math.max(info.calls,perf.maxCalls);
      perf.maxTriangles=Math.max(info.triangles,perf.maxTriangles);
    },
    step() { perf.steps++; },
    // Called immediately AFTER changing the control's visual state. Keep
    // event-to-prepaint and the more conservative next-frame bound separate.
    input(event, action) {
      if(!event.isTrusted) return;
      const id=++perf.inputCount, received=performance.now();
      const t=event.timeStamp>1e12?event.timeStamp-performance.timeOrigin:event.timeStamp;
      const row={id,action,kind:event.type,t,dispatch:received-t,raf:null,next:null};
      remember(latency,row,65536);
      requestAnimationFrame(()=>{
        row.raf=performance.now()-t;
        requestAnimationFrame(()=>{row.next=performance.now()-t;});
      });
    },
    event(name,data) {
      remember(history,{t:engine?.state.time||0,name,...data},8192);
    },
    attach(api) {
      engine=api; startWall=performance.now(); ready=true;
    }
  };
  const pointers = new Map();
  function rect(id) {
    const el=document.querySelector('[data-input="'+id+'"]');
    if(!el) throw Error('Unknown control '+id);
    const r=el.getBoundingClientRect();
    if(!r.width||!r.height) throw Error('Hidden control '+id);
    return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height};
  }
  function dispatch(p,type,x,y) {
    p.x=x; p.y=y;
    p.el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,
      clientX:x,clientY:y,pointerId:p.id,pointerType:'touch',isPrimary:pointers.size<2,
      buttons:type==='pointerup'||type==='pointercancel'?0:1,button:0}));
  }
  function down(key,x,y) {
    if(pointers.has(key)) return;
    const el=document.elementFromPoint(x,y);
    if(!el) throw Error('Input outside screen '+x+' '+y);
    const p={id:++pointer,el}; pointers.set(key,p);
    dispatch(p,'pointerdown',x,y);
  }
  function up(key,cancel=false) {
    const p=pointers.get(key); if(!p)return;
    dispatch(p,cancel?'pointercancel':'pointerup',p.x,p.y);pointers.delete(key);
  }
  function press(id) {const q=rect(id);down(id,q.x,q.y);}
  function tap(id) {press(id);up(id);}
  function stick(x,y) {
    if(!x&&!y){up('stick');return;}
    const q=rect('stick');
    if(!pointers.has('stick'))down('stick',q.x,q.y);
    dispatch(pointers.get('stick'),'pointermove',q.x+x*q.w*0.38,q.y+y*q.h*0.38);
  }
  function release(){for(const k of [...pointers.keys()]) up(k,true);}
  const input={press,release:up,tap,stick,reset:release};
  function takeControl() {
    if(!manual){engine.manual(true);manual=true;}
  }
  function advance(seconds,paint=true) {
    takeControl();
    if(!Number.isFinite(seconds)||seconds<0||seconds>600) throw RangeError('seconds');
    engine.advance(seconds);
    if(paint) engine.render();
  }
  function metrics(){
    const recent=frames.slice(-120);
    const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
    return {...perf,wallSeconds:(performance.now()-startWall)*.001,
      fps:recent.length?1000/avg(recent):null, frameMs:stats(recent),manual,
      sinceAttachFps:perf.lastFrame>perf.start?(perf.frames-1)*1000/(perf.lastFrame-perf.start):null,
      errors:errors.slice(),inputToRaf:stats(latency.filter(e=>e.raf!=null).map(e=>e.raf)),
      inputToNextFrame:stats(latency.filter(e=>e.next!=null).map(e=>e.next)),
      ...engine.info()};
  }
  global.FrostQA = Object.freeze({
    get ready(){return ready;},
    state:()=>copy(engine.state), metrics, rect, input,
    framing(){
      if(!manual)throw Error('Projection samples require a paused QA clock');
      return engine.framing();
    },
    events:()=>copy(history), inputs:()=>copy({latency,eventTiming}),
    loadScene(name,seed=17) {
      release(); takeControl(); driver=null; history.length=0;
      engine.load(name,seed); engine.render();
      return this.state();
    },
    pause:takeControl, resume(){manual=false;engine.manual(false);},
    advance, render:()=>engine.render(),
    play({style='expert',seed=123,seconds=240,until='result',reset=false,paint=true}={}) {
      takeControl();
      if(!driver||reset){release();driver=new Ice.Pilot(style,seed);}
      const step=1/engine.info().physicsHz;
      if(!Number.isFinite(seconds)||seconds<0||seconds>600) throw RangeError('seconds');
      for(let i=0;i<Math.ceil(seconds/step);i++){
        if(engine.state.mode==='result') break;
        const prev=history[history.length-1];
        // Evade and counter emit on pointerdown, before the physics tick.
        driver.run(engine.state,input,step);
        engine.advance(step);
        if(engine.state.mode===until||engine.state.mode==='result')break;
        if(prev!==history[history.length-1]) {
          let j=history.length-1;
          while(j>=0&&history[j]!==prev&&history[j].name!==until)j--;
          if(j>=0&&history[j]!==prev)break;
        }
      }
      if(paint)engine.render();
      return this.state();
    },
    // WebGL only. For the whole screen, including DOM HUD, use browser.cjs shot().
    screenshot() {engine.render();return engine.canvas.toDataURL('image/png');},
  });
})(window);
