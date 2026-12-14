/* A low, shoulder-offset auto camera, with a second, smaller mirrored view.
   renderer.info covers BOTH passes, all effects and all visible meshes. */
(function(Ice,T){
  'use strict';
  const {cap,mix,ease}=Ice,{sin,cos,PI}=Math;
  const median=a=>{
    const values=a.slice().sort((x,y)=>x-y),i=values.length>>1;
    return (values[i]+values[values.length-1-i])*.5;
  };
  class View {
    constructor(canvas){
      this.canvas=canvas;
      const code=Ice.softwareKernel();
      this.renderer=code?null:new T.WebGLRenderer({
        canvas,alpha:false,antialias:true,depth:true,stencil:false,powerPreference:'high-performance'
      });
      const r=this.renderer;
      if(r){r.autoClear=true;r.info.autoReset=false;r.setClearColor(0x6b96c1,1);}
      this.world=new T.Scene();
      this.fx=new T.Scene();
      this.camera=new T.PerspectiveCamera(50,1,.1,188);
      this.refCamera=this.camera.clone();
      this.reflection=new T.WebGLRenderTarget(480,320,{depthBuffer:true,stencilBuffer:false});
      this.lake=new Ice.Lake(this.world,this.reflection.texture);
      this.hunter=new Ice.Hunter(this.world);this.bird=new Ice.Bird(this.world);
      this.effects=new Ice.Effects(this.fx,this.lake.noise);
      if(code)this.raster=new Ice.Raster(this,code);
      this.aim=new T.Vector3();this.level=0;this.history=[];this.frameCount=0;
      this.lastChange=0;this.lastPaint=0;this.resize();
    }
    resize(){
      const w=Math.max(innerWidth,1),h=Math.max(innerHeight,1);
      const limit=[1770000,1770000,1770000,1070000,704000,456000][this.level];
      const d=Math.min(devicePixelRatio||1,Math.sqrt(limit/(w*h)));
      this.width=Math.round(d*w);this.height=Math.round(d*h);
      if(this.raster)this.raster.resize(this.width,this.height);
      else this.renderer.setSize(this.width,this.height,false);
      const small=this.level>=2;
      this.reflection.setSize(Math.max(1,Math.floor((small?326:574)*w/Math.max(w,h))),Math.max(1,Math.floor((small?326:574)*h/Math.max(w,h))));
      this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
      this.lake.quality(this.level);this.effects.level=this.level;
    }
    // A masked renderer string can hide software GL. Only after exhausting
    // the quality ladder and measuring sustained stalls do we try the same
    // scene on a worker. Never queue two renders or change the combat clock.
    testRaster(times) {
      this.tried=true;
      if(!window.Worker)return;
      const code=Ice.softwareKernel(true);
      if(!code)return;
      const old=this.canvas,next=old.cloneNode(false);
      const alternate=new Ice.Raster({canvas:next,lake:this.lake,hunter:this.hunter,
        bird:this.bird,effects:this.effects},code);
      if(!alternate.worker)return;
      alternate.resize(this.width,this.height);
      this.review={renderer:this.renderer,canvas:old};
      this.backendTest={webgl:median(times),worker:null,decision:'measuring'};
      // Keep the last frame on screen during setup, including any pause.
      alternate.firstPaint=()=>{
        old.replaceWith(next);this.canvas=next;
      };
      this.raster=alternate;this.renderer=null;this.history.length=0;
    }
    finishTest(samples){
      const {renderer,canvas}=this.review,trial=this.backendTest;
      trial.worker=samples.length?median(samples):null;
      const faster=this.raster.worker&&trial.worker&&trial.worker<trial.webgl*.85;
      if(faster||renderer.getContext().isContextLost()){
        trial.decision='worker';
        renderer.dispose();
      }else{
        trial.decision='webgl';
        this.raster.invalidate();this.raster.worker?.terminate();
        this.raster=null;this.renderer=renderer;
        if(canvas!==this.canvas)this.canvas.replaceWith(canvas);
        this.canvas=canvas;this.resize();
      }
      this.review=null;this.history.length=0;this.lastPaint=0;
    }
    // Keep the order: far detail, particles/reflection, then internal resolution.
    quality(now) {
      const dt=now-this.lastPaint,first=!this.lastPaint;
      this.lastPaint=now;
      if(first||dt<=0)return;
      const a=this.history;
      a.push(dt);if(a.length>45)a.shift();
      if(this.review){
        // Exclude initialization, then use actual completed frame intervals.
        if(!this.raster.worker||a.length>=9)this.finishTest(a.slice(1));
        return;
      }
      if(!this.tried&&this.renderer&&this.level===5&&a.length>=6&&a.slice(-6).filter(t=>t>180).length>=5){
        this.testRaster(a.slice(-6));return;
      }
      const slow=a.length>=12&&a.slice(-12).filter(t=>t>37).length>=8;
      const verySlow=a.length>=2&&a[a.length-1]>100&&a[a.length-2]>100;
      if(this.level<5&&(verySlow||(slow&&now-this.lastChange>800))){
        this.level++;this.lastChange=now;a.length=0;this.resize();
      }else if(this.level>0&&now-this.lastChange>15000&&a.length>=45&&a.filter(t=>t<19).length>=42){
        this.level--;this.lastChange=now;a.length=0;this.resize();
      }
    }
    placeCamera(s,x,z,bx,bz,by,t){
      const c=this.camera;
      const d=Math.hypot(x-bx,z-bz),q=cap((d-2)/8),far=Math.max(0,d-11);
      const cut=ease(cap((1.05-s.counter)/.32))*ease(cap(s.counter/.70))*ease(cap((9-d)/6));
      const orbit=s.yaw+cap(Ice.angle(s.p.yaw-s.yaw)-.76,-.98,.6)*cut;
      const frontX=sin(orbit),frontZ=-cos(orbit),sideX=-frontZ,sideZ=frontX;
      const high=cap(by/3.6);
      const shake=s.shake*.27;
      const push=s.counter>0?.36*easedImpulse(s.counter):0;
      const back=6.08-q*.83+.16*far+.98*high-push;
      const side=2.28-.52*q;
      const cx=x-frontX*back+sideX*side+sin(t*86)*shake;
      const cz=z-frontZ*back+sideZ*side+cos(t*51)*shake;
      const cy=3.04+.16*q+1.24*high+.135*far+cos(t*75)*shake-.49*cut;
      const drop=(back+d)*(.097+.105*q-.093*high);
      this.aim.set(mix(bx-sideX*.37,mix(bx,x,.31),cut),cy-drop,mix(bz-sideZ*.37,mix(bz,z,.31),cut));
      c.position.set(cx,cy,cz);
      c.fov=50+2.3*high+2*cap(s.insight)-push*4+cut*4;
      // Fit the crown below the HUD and both boots above the bottom edge.
      // Work in the camera's azimuth so this still holds when a dive crosses
      // the player. A dolly changes distance without a sudden lens change.
      const dx=this.aim.x-cx,dz=this.aim.z-cz,length=Math.hypot(dx,dz)||1;
      const fx=dx/length,fz=dz/length,tan=Math.tan(c.fov*PI/360);
      const boots=(x-cx)*fx+(z-cz)*fz-.50;
      const crown=(bx-cx)*fx+(bz-cz)*fz-.64;
      const top=by+4.47,above=Math.atan(.70*tan),below=Math.atan(.84*tan);
      let limitUp,limitDown,extra=0;
      for(let n=0;n<5;n++){
        limitUp=Math.atan2(top-cy,crown+extra)-above;
        limitDown=Math.atan2(-cy,boots+extra)+below;
        const gap=limitUp-limitDown;
        if(gap<.0004||n===4)break;
        const change=(top-cy)/((crown+extra)**2+(top-cy)**2)+cy/((boots+extra)**2+cy*cy);
        extra+=Math.min(6,gap/Math.max(change,.038));
      }
      const aim=cap(Math.atan2(this.aim.y-cy,length),limitUp,limitDown);
      c.position.x-=extra*fx;c.position.z-=extra*fz;
      this.aim.y=cy+Math.tan(aim)*(length+extra);
      if(s.mode==='finish'||s.mode==='result'){
        // Stay on the hunter's side of the fallen bird. The hunter pivots
        // toward us, so the camera never has to cross the bird's wings.
        const u=ease(cap((1.5-s.outro)/1.44));
        const a=s.p.yaw+(s.won?.94:.73);
        const x1=sin(a),z1=-cos(a);
        const dist=s.won?4.18:4.9,fov=s.won?35.5:39;
        const side=dist*Math.tan(PI*fov/360)*Math.min(c.aspect,1.9)*.485;
        c.position.lerp(new T.Vector3(x-dist*x1,s.won?1.05:1.12,z-dist*z1),u);
        this.aim.lerp(new T.Vector3(x+z1*side,s.won?1.07:.94,z-x1*side),u);
        c.fov=mix(c.fov,fov,u);
      }
      c.updateProjectionMatrix();c.lookAt(this.aim);c.updateMatrixWorld();
    }
    render(s,alpha=1,done=null) {
      const {renderer:r,camera:c,refCamera:rc}=this;
      const p=s.p,b=s.b,t=s.clock,x=mix(p.px,p.x,alpha),z=mix(p.pz,p.z,alpha);
      const bx=mix(b.px,b.x,alpha),bz=mix(b.pz,b.z,alpha),by=mix(b.py,b.y,alpha);
      this.placeCamera(s,x,z,bx,bz,by,t);
      this.hunter.pose(s,t,x,z);this.bird.pose(s,t,bx,bz,by);
      this.lake.update(s,t,c);this.effects.update(s,t,c,this.height/834,this.hunter.glint);
      rc.copy(c);rc.position.y=-c.position.y;
      rc.lookAt(this.aim.x,-this.aim.y,this.aim.z);
      rc.updateMatrixWorld();
      this.frameCount++;
      if(this.raster)return this.raster.render(this,s,done);
      r.info.reset();r.autoClear=true;
      this.lake.floor.visible=false;
      for(const m of this.lake.cracks)m.visible=false;
      r.setRenderTarget(this.reflection);
      r.render(this.world,rc);
      this.lake.floor.visible=true;
      for(let i=0;i<s.cracks.length;i++)this.lake.cracks[i].visible=true;
      r.setRenderTarget(null);r.render(this.world,c);
      r.autoClear=false;r.render(this.fx,c);
      return {calls:r.info.render.calls,triangles:r.info.render.triangles};
    }
    screen(x,y,z){
      const p=new T.Vector3(x,y,z).project(this.camera);
      return {x:(p.x+1)*50,y:(1-p.y)*50,visible:p.z<1&&p.z>=-1};
    }
    info(){
      const r=this.renderer;
      return {shadowLights:0,backendTest:this.backendTest,level:this.level,resolution:[this.width,this.height],
        mirror:[this.reflection.width,this.reflection.height],rendered:this.frameCount,
        renderer:r?'WebGL2':'WebAssembly',drawMs:this.raster?.drawMs,worker:!!this.raster?.worker,bitmap:!!this.raster?.bitmaps,
        geometries:r?r.info.memory.geometries:this.raster.meshes.length,
        textures:r?r.info.memory.textures:5};
    }
  }
  function easedImpulse(x){return Math.sin(cap(x/1.05)*Math.PI);}
  Ice.View=View;
})(window.Ice,window.THREE);
