/* Effects use two reusable dynamic buffers (alpha + light). No mesh or material
   is constructed on a hit. Ribbons and rings are actual world-space geometry. */
(function(Ice,T){
  'use strict';
  const {seedRandom,cap,ease,mix,blend,rgb,uniforms}=Ice;
  const {add,sub,mul,lerp,unit,cross}=Ice.vec;
  const {PI,sin,cos}=Math,TAU=PI*2;
  const X=[1,0,0],Y=[0,1,0],Z=[0,0,1];
  const cyan=0x67faff,white=0xffffff,gold=0xffc758,mint=0x65ffd8;
  // Anchor both hoops to the bird. Move the plane toward the observer along
  // each sight line to clear the crest and wing tips without shifting the cue.
  function halo(cam,point) {
    const c=new T.Vector3(...point).applyMatrix4(cam.matrixWorldInverse);
    c.z+=1.47;
    const span=Math.max(1,-2*c.z/cam.projectionMatrix.elements[5]);
    const screenY=cap(.5-c.y/span,.417,.556);
    const outer=cap(3.18/span,.152,Math.min(screenY-.157,.938-screenY));
    c.y=(.5-screenY)*span;
    const plane=.68;
    return {center:c.multiplyScalar(plane).applyMatrix4(cam.matrixWorld).toArray(),scale:outer*span*plane/3.18,screenY,outer};
  }
  Ice.halo=halo;
  class Stream {
    constructor(scene,light,capacity=36000) {
      this.count=0;this.capacity=capacity;
      this.positions=new Float32Array(capacity*3);this.colors=new Float32Array(capacity*4);
      const g=this.geo=new T.BufferGeometry();
      const p=new T.BufferAttribute(this.positions,3),c=new T.BufferAttribute(this.colors,4);
      g.setAttribute('position',p.setUsage(T.DynamicDrawUsage));g.setAttribute('pigment',c.setUsage(T.DynamicDrawUsage));
      const m=new T.ShaderMaterial({
        depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true,
        blending:light?T.AdditiveBlending:T.NormalBlending,
        vertexShader:`attribute vec4 pigment; varying vec4 vColor;
          void main(){vColor=pigment;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec4 vColor;void main(){gl_FragColor=vColor;}`
      });
      this.mesh=new T.Mesh(g,m);this.mesh.frustumCulled=false;
      this.mesh.renderOrder=light?12:11;scene.add(this.mesh);
    }
    reset(){this.count=0;}
    point(p,c,a) {
      const i=this.count++;
      this.positions[i*3]=p[0];this.positions[i*3+1]=p[1];this.positions[i*3+2]=p[2];
      this.colors[i*4]=c[0];this.colors[i*4+1]=c[1];this.colors[i*4+2]=c[2];this.colors[i*4+3]=a;
    }
    tri(p,q,r,col,a,b=a,c=b){
      if(this.count+3>this.capacity)return;
      const k=rgb(col);this.point(p,k,a);this.point(q,k,b);this.point(r,k,c);
    }
    quad(p,q,r,s,col,a,b=a,c=b,d=c){
      this.tri(p,q,r,col,a,b,c);this.tri(p,r,s,col,a,c,d);
    }
    line(p,q,axis,w,col,a=1,b=a,w2=w){
      this.quad(add(p,axis,-w),add(p,axis,w),add(q,axis,w2),add(q,axis,-w2),col,a,a,b,b);
    }
    ring(p,r,w,col,alpha,U=X,V=Z,start=0,span=TAU,n=64,fade=false) {
      let a,b;
      for(let i=0;i<=n;i++){
        const t=start+span*i/n,q=add(mul(U,cos(t)),V,sin(t));
        const c=add(p,q,Math.max(0,r-w*.5)),d=add(p,q,r+w*.5);
        if(i)this.quad(a,b,d,c,col,alpha,fade?0:alpha,fade?0:alpha,alpha);
        a=c;b=d;
      }
    }
    diamond(mid,H,V,w,h,col,alpha=1){
      this.quad(add(mid,V,-h),add(mid,H,w),add(mid,V,h),add(mid,H,-w),col,alpha);
    }
    commit(){
      this.geo.setDrawRange(0,this.count);this.mesh.visible=this.count>0;
      for(const a of Object.values(this.geo.attributes)){
        a.clearUpdateRanges();a.addUpdateRange(0,this.count*a.itemSize);a.needsUpdate=true;
      }
    }
  }
  function flakes(){
    const r=seedRandom(109);
    const g=new T.BufferGeometry(),N=1750;
    const a=new Float32Array(N*3);
    for(let i=0;i<a.length;i++)a[i]=r();
    g.setAttribute('position',new T.BufferAttribute(a,3));
    const mat=new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,uniforms:uniforms({time:0,night:0,res:1,windTime:0}),
      vertexShader:`
        uniform float time,night,res,windTime;varying float alpha;varying vec2 shape;
        void main(){
          float z=position.z;
          float d=.25+.85*z;
          float gust=windTime*1.72+position.y*4.;
          float wave=sin(gust);
          vec2 p=position.xy;
          p.x+=sin(p.y*149.+time*d)*.028+(.014*time+.39*windTime+night*.082*wave)*d;
          p.y-=(.055*time+.146*windTime+.027*night*cos(gust))*d;
          p=fract(p);
          gl_Position=vec4(p*2.-1.,0.,1.);
          gl_PointSize=res*(1.2+z*z*3.1+night*(3.+z*z*z*(12.+3.*cos(gust))));
          float edge=smoothstep(.018,.29,dot(p-.5,p-.5));
          alpha=(.37+.62*z)*(.8+.2*cos(29.*p.x))*(1.+night*(edge*.5-.44));
          shape=vec2(night*(.34-.12*wave+.16*(1.-z)),1.+night*(1.1+z*2.9));
        }`,
      fragmentShader:`
        varying float alpha;varying vec2 shape;
        void main(){
          vec2 v=(gl_PointCoord-.5)*2.;
          v.y=(v.y-v.x*shape.x)*shape.y;
          float a=1.-smoothstep(.1,1.,length(v));
          gl_FragColor=vec4(.91,.985,1.,alpha*a);
        }`
    });
    const points=new T.Points(g,mat);points.frustumCulled=false;points.renderOrder=17;
    return points;
  }
  function groundMist(noise){
    const pos=[],uv=[],r=seedRandom(73);
    for(let i=0;i<28;i++){
      const a=i/28*TAU,d=3+r()*13,x=sin(a)*d,z=cos(a)*d;
      const w=2.4+r()*3.7,h=.35+r()*.92;
      for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
        pos.push(x,0,z);uv.push((2*u-1)*w,v*h,u,v);
      }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('sizeUv',new T.Float32BufferAttribute(uv,4));
    const mat=new T.ShaderMaterial({uniforms:uniforms({time:0,night:0,noise}),depthWrite:false,transparent:true,
      vertexShader:`attribute vec4 sizeUv;uniform float time;varying vec2 vUv;varying float fade;
        void main(){
          vUv=sizeUv.zw;
          vec3 p=position+vec3(1.5*sin(time*.42+position.x),.04,.5*cos(position.z+time*.22));
          vec4 eye=modelViewMatrix*vec4(p,1.);
          fade=smoothstep(1.,8.,-eye.z);
          eye.xy+=sizeUv.xy;
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader:`uniform sampler2D noise;uniform float time,night;varying vec2 vUv;varying float fade;
        void main(){
          float n=texture2D(noise,vUv*vec2(.026,.008)-vec2(time*.003,0)).r;
          float a=1.-smoothstep(.0,1.,length((vUv-.5)*2.));
          gl_FragColor=vec4(.71,.9,1.,fade*(.16+.12*night)*a*(.32+n*1.3));
        }`
    });
    const mesh=new T.Mesh(g,mat);mesh.renderOrder=6;mesh.frustumCulled=false;
    return mesh;
  }
  class Effects {
    constructor(scene,noise) {
      this.a=new Stream(scene,false,20000);this.l=new Stream(scene,true);
      this.snow=flakes();this.mist=groundMist(noise);
      scene.add(this.snow,this.mist);
      this.level=0;
    }
    rays(p,color,q,count,radius,seed=55) {
      const {l,right,up}=this,r=seedRandom(seed);
      for(let i=0;i<count;i++){
        const a=TAU*(i+r())/count;
        const axis=add(mul(right,cos(a)),up,sin(a));
        const k=radius*(.35+.67*r());
        const d=add(p,axis,q*k);
        const e=add(p,axis,(q+.19*(1-q))*k);
        const w=mul(add(mul(right,sin(a)),up,-cos(a)),(.007+.03*r())*(1-q));
        l.tri(add(d,w),add(d,w,-1),e,color,0,1-q,1-q);
        if((i&3)===0)l.diamond(e,right,up,.011,.043,color,1-q);
      }
    }
    warning(s,t){
      const {l,a,up,right}=this,b=s.b,m=Ice.MOVES[b.move],phase=s.phase===2;
      const ready=b.left<=Ice.WINDOW;
      const ratio=cap((b.left-Ice.WINDOW)/(m.wind-Ice.WINDOW));
      const c=ready?0xffed85:phase?0xe04cff:0xff772d;
      const light=ready?white:phase?0xffabff:0xffce88;
      const {center,scale}=halo(this.cam,[b.x,2.17+b.y,b.z]);
      const radius=(1.61+1.57*ratio)*scale;
      const ground=[b.sx,.039,b.sz],v=1-b.left/b.duration;
      // A fixed inner hoop and a collapsing outer hoop meet for the entire read window.
      if(!ready){
        a.ring(center,1.61*scale,.078*scale,0x062545,.74,right,up,0,TAU,96);
        l.ring(center,1.61*scale,.029*scale,phase?0xffbdff:0xb5f4ff,.94,right,up,0,TAU,96);
      }
      const outline=phase?0x330e51:0x3e1e25;
      a.ring(center,radius,(ready?.182:.142)*scale,outline,.85,right,up,0,TAU,96);
      a.ring(center,radius,(ready?.115:.082)*scale,ready?0xffb226:c,.96,right,up,0,TAU,96);
      l.ring(center,radius,(ready?.056:.033)*scale,light,1,right,up,0,TAU,96);
      l.ring(center,radius+.088*scale,.22*scale,c,ready?.61:.38,right,up,0,TAU,96,true);
      for(let i=0;i<12;i++){
        const z=t*.61+i*TAU/12,q=add(mul(right,cos(z)),up,sin(z));
        const w=add(mul(right,sin(z)),up,-cos(z));
        const size=(ready?1.34:1)*scale;
        l.diamond(add(center,q,radius),w,q,(i%3?.041:.089)*size,(i%3?.107:.206)*size,light,.92);
        if(i%3===0)l.ring(center,radius+.16*scale,.02*scale,light,.98,right,up,z-.245,.49,12);
      }
      let ang=b.aim-PI*.5;
      const mark=(p,R)=>{
        a.ring(p,R*.5,R,c,.09+.055*v);
        a.ring(p,R,.05,c,.84);
        l.ring(p,R-.08,.105,c,.52);
        l.ring(p,R*(.55+.4*v),.025,light,.72);
        for(let j=0;j<6;j++){
          const z=j*TAU/6+.5*t;
          const dir=[sin(z),0,cos(z)];
          l.diamond(add(p,dir,.83*R),dir,[cos(z),0,-sin(z)],.23,.051,light,.66);
        }
      };
      switch(m.shape){
        case 'bloom': for(const c of b.pattern)mark([c.x,.047,c.z],m.r);break;
        case 'dive':
          mark([b.ax,.044,b.az],m.r);
          for(const d of [-1,1]){
            const w=[cos(b.aim),0,sin(b.aim)];
            l.line(add(ground,w,1.48*d),add([b.ax,.046,b.az],w,1.48*d),w,.033,c,.76);
          }break;
        case 'wave':
          mark(ground,m.r);
          l.ring(ground,Math.max(.3,m.r*v*v),.116,light,.79);
          break;
        default:{
          const r=m.r;
          a.ring(ground,r*.5,r,c,.14,X,Z,ang-m.span,m.span*2,34);
          for(const d of [-1,1]){
            const aa=ang+d*m.span;
            const q=add(ground,[cos(aa),0,sin(aa)],r);
            a.line(ground,q,[-sin(aa),0,cos(aa)],.039,c,.84);
          }
          l.ring(ground,r-.1,.12,c,.75,X,Z,ang-m.span,m.span*2,40);
          if(m.shape==='fan'){
            const N=phase?16:10;
            for(let i=0;i<=N;i++){
              const q=ang+(i/N*2-1)*m.span;
              const dir=[cos(q),0,sin(q)];
              const f=ease(cap(1-b.left/.49));
              const d=mix(1.5,Math.max(2,Ice.distance(b,s.p)),f);
              const p=add([b.sx,mix(2.05+b.y+.17*sin(t*5+i),1.1,f),b.sz],dir,d);
              const w=[-sin(q),0,cos(q)];
              a.diamond(p,w,dir,.112,.47,phase?0x864feb:0x49a9ff,.97);
              l.diamond(p,w,dir,.045,.50,light,.96);
              l.tri(add(p,Y,.14),add(p,Y,-.09),add(p,dir,.67),white,.34,.25,1);
            }
          }
        }
      }
    }
    burst(e,s,t) {
      const {l,a,up,right}=this;
      const u=cap(e.age/e.life),fade=1-u,swell=1-fade*fade;
      const p=[e.x,.058,e.z];
      switch(e.kind) {
        case 'read': {
          const c=add(p,Y,1.02);
          // Shatter the telegraph as soon as the dodge succeeds. The open
          // fragments no longer resemble a second ring waiting to be read.
          if(e.age<.39){
            const {center:origin,scale}=halo(this.cam,e.ring),r=seedRandom(229);
            const f=1-e.age/.39,k=1-f*f;
            for(let i=0;i<28;i++){
              const angle=TAU*(i+.5*r())/28,spoke=add(mul(right,cos(angle)),up,sin(angle));
              const edge=add(mul(right,sin(angle)),up,-cos(angle));
              const dir=add(mul(edge,1-k*.6),spoke,(r()-.5)*k*2.2);
              const point=add(add(origin,spoke,1.61*scale+k*(.64+r()*1.59)),this.facing,k*r());
              const a1=add(point,dir,-.04-.24*r()),a2=add(point,dir,.03+.16*r());
              const tip=add(point,spoke,-.043-r()*.127);
              a.tri(a1,a2,tip,i%4?0x1184b7:gold,.55*f,.87*f,.25*f);
              l.tri(a1,a2,tip,i%4?cyan:gold,f,.78*f,0);
              l.line(a1,a2,spoke,.011,white,f,f*.7);
              l.line(add(point,spoke,-k*.74),point,edge,.002,cyan,0,.9*f,.021);
            }
          }
          const pulse=.47+.53*swell;
          for(let i=0;i<3;i++){
            const z=TAU*i/3+u*2.2;
            l.ring(c,.68+swell*1.22,.045*fade,cyan,fade,right,up,z,1.68,22);
            l.ring(c,.78+swell*1.23,.016,white,fade,right,up,z-.14,1.26,16);
          }
          l.ring(p,.49+swell*1.98,.11,cyan,fade);
          l.ring(p,.63+swell*2.19,.024,white,fade);
          this.rays(c,cyan,pulse,35,3.08);
          for(let j=0;j<6;j++){
            const q=j*PI/3+u*1.1,w=add(mul(right,cos(q)),up,sin(q)),z=add(mul(right,sin(q)),up,-cos(q));
            const arm=add(c,w,.91+swell*1.43);
            l.diamond(arm,w,z,.31,.047,white,fade);
            l.diamond(arm,w,z,.041,.134,cyan,fade);
          }break;
        }
        case 'hit':case 'damage':{
          const big=!!e.big,c=add(p,Y,e.h||.86);
          const q=cap(u*1.6),col=e.kind==='damage'?0xff9373:big?gold:cyan;
          if(q<1){
            this.rays(c,col,q,big?46:19,big?3.5:1.48);
            l.diamond(c,up,right,.047*fade,(big?2.1:.82)*fade,white,1-q);
            l.diamond(c,right,up,.19*fade,.68*fade,col,1-q);
            l.ring(c,.05+.66*q,.023,white,1-q,right,up);
          }break;
        }
        case 'heal':{
          const c=[s.p.x,.08,s.p.z],orb=add(c,Y,1.39+.74*swell);
          l.ring(c,.3+swell*.77,.074,mint,fade);
          l.ring(c,.37+swell*.82,.023,mint,fade);
          l.diamond(orb,right,up,.133,.25,gold,fade);
          for(let i=0;i<18;i++){
            const q=t*2.85+i*2.19;
            const pt=add(c,[cos(q)*.6,((i/18+swell)%1)*2.18,sin(q)*.6]);
            l.diamond(pt,right,Y,.034,.17,mint,fade);
          }break;
        }
        case 'ray': {
          const src=[s.p.x,1.06,s.p.z],end=[e.tx,1.63+e.high,e.tz];
          const forward=unit(sub(end,src));
          const perpendicular=unit(cross(this.facing,forward));
          const q=unit(cross(forward,Y));
          const force=cap(u/.19)*fade,reach=ease(cap(u/.28));
          const core=add(end,this.facing,.94);
          const base=add(src,forward,-2.83);
          const tip=lerp(src,add(end,forward,4.92),reach);
          // An unbroken hot core and separate ice splinters read against
          // both the pale daytime sky and the dark second-phase lake.
          for(let i=-1;i<=1;i++){
            const off=mul(perpendicular,i*.22*force);
            const A=add(base,off),B=add(tip,off);
            a.line(A,B,perpendicular,i?.024:.135,0x027ea7,0,force*.66,.009);
            l.line(A,B,perpendicular,i?.04:.102,i?cyan:gold,0,force,.018);
          }
          const edge=add(tip,this.facing,1.18),trail=add(base,this.facing,.48);
          l.line(trail,edge,perpendicular,.035,white,0,force,.025);
          if(reach>.39){
            const f=cap((u-.09)*1.8),width=1-f;
            this.rays(core,gold,f,60,4.48,294);
            l.diamond(core,perpendicular,forward,.107*width,4.86*width,0xffcd65,width);
            l.diamond(core,perpendicular,forward,.042*width,5.4*width,white,width);
            l.diamond(core,forward,perpendicular,.072*width,1.44*width,white,width);
            for(let i=0;i<3;i++){
              const pos=add(core,forward,-.44+1.25*i);
              l.ring(pos,.7+f*1.86-.16*i,.047*width,i?cyan:gold,width,q,Y);
            }
            const r=seedRandom(691);
            for(let j=0;j<36;j++){
              const dir=unit(add(add(mul(q,r()*2-1),Y,r()*1.33-.41),forward,.24+r()));
              const d=.57+f*(2.8+r()*4.33),pt=add(core,dir,d);
              const w=.025+.075*r(),span=.09+r()*.29;
              const left=add(pt,perpendicular,-w),right=add(pt,perpendicular,w);
              a.tri(left,right,add(pt,dir,span),j%3?0x097da8:0xe79a44,width,.77*width,.37*width);
              l.tri(right,add(pt,dir,-span*.7),add(pt,dir,span),j%3?cyan:gold,width,0,.71*width);
            }
          }
          break;
        }
        case 'trail':case 'slip':case 'stroke': {
          const slash=e.kind==='stroke';
          const h=slash?.94:.53;
          const b=[e.tx,h+(slash?e.high*.6:0),e.tz],start=[e.x,h,e.z];
          const dir=unit(sub(b,start)),q=unit(cross(dir,Y));
          const at=lerp(start,b,.78*u);
          const tip=lerp(at,b,cap(.14+u*4.55));
          const w=slash?.044:.038;
          for(let j=-1;j<=1;j++){
            const off=mul(q,j*.12*fade);
            l.line(add(at,off),add(tip,off),Y,w*fade,j===0?white:cyan,0,fade,.022);
            l.line(add(at,off),add(tip,off),q,w*fade,j===0?white:cyan,0,fade,.022);
          }
          if(!slash){
            for(let j=0;j<8;j++){
              const pt=lerp(start,b,j/8);
              const shadow=add(pt,Y,.28);
              l.diamond(shadow,q,Y,.28,.76,cyan,.16*fade);
            }
          }
          break;
        }
        case 'impact': {
          const col=s.phase===2?0xaf88ff:0xc6faff;
          if(e.shape==='bloom'){
            for(const v of e.pattern){
              const c=[v.x,.07,v.z];
              l.ring(c,.58+swell*2.97,.11*fade,col,fade);
              for(let j=0;j<8;j++){
                const q=j*TAU/8,base=add(c,[cos(q),0,sin(q)],1.7*swell);
                const high=1.6*(1-.25*cos(j*13))*sin(PI*u);
                const top=add(base,[.27*cos(q),high,.27*sin(q)]);
                a.tri(add(base,right,-.25),add(base,right,.25),top,0x4975d9,.42,.7,.53);
                l.tri(add(base,right,-.063),add(base,right,.14),top,mint,.62,.25,.91);
              }
            }
          }else if(e.shape==='fan'||e.shape==='talon'){
            const n=e.shape==='fan'?18:8;
            for(let i=0;i<=n;i++){
              const q=e.aim+e.span*(i/n*2-1),v=[sin(q),0,-cos(q)];
              const mid=add([e.x,.77+.23*sin(i*4),e.z],v,2+e.r*swell);
              l.diamond(mid,Y,v,.126,.84,col,fade);
              l.line(add(mid,v,-2.4),mid,Y,.07,col,0,fade);
            }
          }else{
            for(let j=0;j<4;j++){
              const r=e.r*swell+j*.16;
              l.ring(add(p,Y,j*.123),r,.19*fade,col,fade);
              l.ring(add(p,Y,j*.14),r+.23,.49,white,fade*.22,X,Z,0,TAU,56,true);
            }
            if(e.shape==='dive')this.rays(add(p,Y,.64),white,swell,43,4.8);
          }
          break;
        }
        case 'break':case 'wake': {
          const c=add(p,Y,1.27),r=e.r||3.3;
          this.rays(c,e.kind==='break'?gold:mint,swell,60,r);
          for(let i=0;i<4;i++)l.ring(p,.28+r*swell+i*.33,.072,cyan,fade);
          break;
        }
      }
    }
    update(s,t,cam,scale,glint){
      this.cam=cam;
      this.a.reset();this.l.reset();
      this.right=[1,0,0];this.up=[0,1,0];
      const dir=new T.Vector3();
      this.right=dir.set(1,0,0).applyQuaternion(cam.quaternion).toArray();
      this.up=dir.set(0,1,0).applyQuaternion(cam.quaternion).toArray();
      this.facing=dir.set(0,0,1).applyQuaternion(cam.quaternion).toArray();
      if(s.b.state==='wind'&&!s.b.read&&s.mode==='battle')this.warning(s,t);
      for(const e of s.effects)this.burst(e,s,t);
      if(s.p.charge>.23){
        const q=cap(s.p.charge/.5);
        this.l.ring([s.p.x,.065,s.p.z],1.14-.46*q,.043,q===1?gold:cyan,.8);
        if(glint){
          const col=q===1?gold:cyan;
          for(let i=0;i<9;i++){
            const a=i*2.4+t*1.57,travel=(i/9+t*2.1)%1;
            const axis=add(mul(this.right,cos(a)),this.up,sin(a));
            const p=add(glint,axis,.15+.59*travel);
            this.l.line(p,add(p,axis,.12),this.up,.014,col,1-travel,0);
          }
          this.l.diamond(glint,this.up,this.right,.036,.18+q*.26,white,q);
          this.l.diamond(glint,this.right,this.up,.033,.15+q*.26,col,q);
          if(q===1)this.rays(glint,col,cap((s.p.charge-.5)*3.9),20,1.29);
        }
      }
      for(let i=0;i<s.p.energy;i++){
        const a=t*1.87+i*TAU/3;
        const p=[s.p.x+.55*cos(a),1.25+.13*sin(a*2),s.p.z+.55*sin(a)];
        this.l.diamond(p,this.right,Y,.05,.128,cyan,.82);
      }
      this.a.commit();this.l.commit();
      for(const mesh of [this.snow,this.mist]){
        const un=mesh.material.uniforms;
        un.time.value=t;un.night.value=s.aurora;
      }
      this.snow.material.uniforms.res.value=scale;
      this.snow.material.uniforms.windTime.value=s.windTime;
      this.snow.geometry.setDrawRange(0,Math.round(mix(204,1710,s.aurora)*(this.level>=2?.64:1)));
    }
  }
  Ice.Effects=Effects;
})(window.Ice,window.THREE);
