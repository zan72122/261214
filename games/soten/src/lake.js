/* Ring of mountain ridges, a snow line, fir silhouettes and a layered ice sheet.
   Texture maps are generated once with fixed seeds, including the fine ice veins. */
(function(Ice,T){
  'use strict';
  const {Shape,seedRandom,blend,tint,cap,mix}=Ice;
  const {sin,cos,PI}=Math,TAU=2*PI;
  const uniforms=entries=>Object.fromEntries(Object.entries(entries).map(([k,v])=>[k,{value:v}]));
  const surface=(size,h=size)=>{
    const c=document.createElement('canvas');c.width=size;c.height=h;return c.getContext('2d');
  };
  function texture(ctx,repeat=true){
    const t=new T.CanvasTexture(ctx.canvas);
    if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping;
    t.anisotropy=2;return t;
  }
  function noiseMap(n=256){
    const data=new Uint8Array(n*n),rand=seedRandom(3295);
    for(let i=0;i<data.length;i++)data[i]=rand()*256;
    const t=new T.DataTexture(data,n,n,T.RedFormat);
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
    t.wrapS=t.wrapT=T.RepeatWrapping;t.generateMipmaps=true;t.needsUpdate=true;
    return t;
  }
  // The two lips of a split face different directions. Keep a dark refracting
  // edge below a thin bright one so several impacts never add up to flat white.
  function impactMap(){
    const c=surface(512),random=seedRandom(462),faults=[],spokes=[];
    const at=(a,r)=>[256+r*cos(a),256+r*sin(a)];
    function propagate(x,y,a,len,thickness,depth){
      const path=[[x,y]];
      let s=0,dir=a;
      while(s<len){
        const step=Math.min(len-s,len*(.072+.15*random()));
        dir=mix(dir,a,.47)+(random()-.5)*.92;
        x+=cos(dir)*step;y+=sin(dir)*step;s+=step;
        if(Math.hypot(x-256,y-256)>248)break;
        path.push([x,y]);
        if(depth&&s<len*.79&&random()<.24){
          propagate(x,y,dir+(random()>.5?1:-1)*(.56+random()*.8),
            len*(random()*.20+.09),thickness*.53,depth-1);
        }
      }
      if(path.length>1)faults.push({path,thickness});
    }
    for(let i=0;i<11;i++){
      const a=(i+random()*.82)/11*TAU;
      const r=17+random()*49;
      const start=at(a,4+random()*7);
      propagate(...start,a,89+random()*153,(1.3+random()*1.15)*(i%3?.84:1.28),2);
      spokes.push(at(a,r));
      propagate(...at(a+.2,r*.5),a+.24,r+random()*93,.62+random()*.28,1);
    }
    for(let i=0;i<spokes.length;i++){
      const [x,y]=spokes[i],[nx,ny]=spokes[(i+1)%spokes.length];
      const x2=mix(x,nx,.44)+random()*10-5,y2=mix(y,ny,.44)+random()*10-5;
      if(i%4!==1)faults.push({path:[[x,y],[x2,y2],[nx,ny]],thickness:1.6});
    }
    const powder=c.createRadialGradient(256,256,0,256,256,132);
    powder.addColorStop(0,'#cdfaffc0');powder.addColorStop(.28,'#76ddff32');
    powder.addColorStop(1,'#6edcff00');c.fillStyle=powder;c.fillRect(0,0,512,512);
    c.lineJoin='bevel';c.lineCap='round';
    function ink(f,width,offset,color){
      c.strokeStyle=color;
      const {path,thickness}=f;
      for(let j=1;j<path.length;j++){
        const w=thickness*(1.06-.78*(j-1)/(path.length-1)),q=w*offset;
        c.lineWidth=w*width+.21;c.beginPath();
        c.moveTo(path[j-1][0]+q,path[j-1][1]+q);
        c.lineTo(path[j][0]+q,path[j][1]+q);c.stroke();
      }
    }
    for(const f of faults){
      ink(f,5.1,0,'#3fdaff30');
      ink(f,2.4,.55,'#033255ce');
      ink(f,1.45,-.45,'#74ebffe8');
      ink(f,.56,-.79,'#f5ffff');
    }
    for(let i=0;i<258;i++){
      const a=random()*TAU,r=8+random()**2*78,[x,y]=at(a,r);
      const h=1+random()*4;
      c.fillStyle=i%3?'#d7faffac':'#3385aca1';
      c.beginPath();c.moveTo(x,y);c.lineTo(x-h*.56,y+h*.46);c.lineTo(x+h*.33,y+h);c.fill();
    }
    return texture(c,false);
  }
  function fractures(){
    const N=1024,ctx=surface(N),rand=seedRandom(707);
    ctx.fillStyle='#000';ctx.fillRect(0,0,N,N);
    ctx.lineCap='round';ctx.lineJoin='round';ctx.globalCompositeOperation='lighter';
    function draw(points,width,k){
      ctx.beginPath();
      for(const [x,y] of points)ctx.lineTo(x,y);
      ctx.lineWidth=width*6+.3;ctx.strokeStyle='rgba(0,95,160,'+(.24*k)+')';ctx.stroke();
      ctx.lineWidth=width+.3;ctx.strokeStyle='rgba(200,229,255,'+k+')';ctx.stroke();
      if(width>1.1){
        ctx.translate(2.1,2.1);ctx.lineWidth=width*.32;
        ctx.strokeStyle='rgba(114,177,193,'+(.96*k)+')';ctx.stroke();ctx.translate(-2.1,-2.1);
      }
    }
    function line(x,y,a,len,width,k,depth){
      let points=[[x,y]],s=0,theta=a;
      while(s<len){
        const step=(rand()*.19+.021)*len;
        theta=theta*.69+a*.31+(rand()-.5)*.86;
        x+=cos(theta)*step;y+=sin(theta)*step;
        points.push([x,y]);s+=step;
        if(depth>0&&rand()<.21)line(x,y,theta+(rand()>.5?1:-1)*(.51+rand()),len*(rand()*.38+.14),width*.48,k*.73,depth-1);
      }
      draw(points,width,k);
    }
    for(let i=0;i<63;i++){
      const x=rand()*N,y=rand()*N;
      line(x,y,rand()*TAU,rand()*288+37,rand()*1.72+.41,.38+rand()*.53,2);
    }
    for(let i=0;i<1250;i++){
      const x=rand()*N,y=rand()*N;
      ctx.fillStyle='rgba(0,88,168,'+(rand()*.8+.12)+')';
      ctx.beginPath();ctx.arc(x,y,.24+rand()*1.35,0,TAU);ctx.fill();
    }
    return texture(ctx);
  }
  function sky(noise) {
    const mat=new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,uniforms:uniforms({noise,night:0,time:0}),
      vertexShader:`varying vec3 dir;
        void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`
        varying vec3 dir;
        uniform sampler2D noise;
        uniform float night,time;
        void main(){
          vec3 v=normalize(dir);
          float h=max(v.y,0.);
          float k=smoothstep(-.1,.57,h);
          vec3 day=mix(vec3(.87,.949,1.),vec3(.12,.42,.72),sqrt(k));
          vec3 dark=mix(vec3(.21,.36,.59),vec3(.023,.058,.201),sqrt(k));
          vec3 c=mix(day,dark,night);
          vec3 lightDir=normalize(vec3(-.52,.43,-1.));
          float d=length(v-lightDir);
          float haze=exp(-4.2*d);
          c+=mix(vec3(.7,.5,.25),vec3(.13,.26,.39),night)*haze;
          c+=vec3(.84,.93,1.)*(1.-smoothstep(.043,.046,d));
          vec2 st=v.xz/(h+.075)*.041;
          float n=texture2D(noise,st+vec2(time*.00062,0.)).r*.60;
          n+=texture2D(noise,st*2.8+vec2(time*.00082,.01)).r*.28;
          n+=texture2D(noise,st*7.2).r*.12;
          float cloud=smoothstep(.44,.8,n)*(.17+.37*(1.-night));
          c=mix(c,mix(vec3(.98,1.,1.),vec3(.27,.36,.55),night),cloud);
          float a=atan(v.z,v.x);
          if(night>.001){
            float t=time*.21;
            float arc=.155+.043*sin(a*5.+t)+.047*sin(a*8.-t*.35)+.025*cos(a*13.+t);
            float rays=texture2D(noise,vec2(a*.48+h*.07+t*.012,.46+t*.0005)).r;
            float alt=h-arc-.006*rays;
            float veils=smoothstep(-.027,.04,alt)*exp(-max(alt,0.)*8.6);
            float trail=smoothstep(-.02,.04,alt+.052)*exp(-abs(alt+.052)*23.);
            vec3 light=mix(vec3(.05,.98,.69),vec3(.65,.22,.95),smoothstep(.0,.26,alt));
            c+=night*(light*veils*(.65+.44*rays)+vec3(.21,.43,.96)*trail*.27);
            float star=texture2D(noise,vec2(a*.37,h*.37)).r;
            c+=night*vec3(smoothstep(.916,.991,star));
          }
          gl_FragColor=vec4(c,1.);
        }`
    });
    const mesh=new T.Mesh(new T.SphereGeometry(138,42,23),mat);
    mesh.renderOrder=-10;mesh.frustumCulled=false;return mesh;
  }
  function landscapeMaterial(){
    return new T.ShaderMaterial({
      side:T.DoubleSide,uniforms:uniforms({night:0}),
      vertexShader:`
        attribute vec4 pigment;
        varying vec3 paint;
        uniform float night;
        void main(){
          vec3 p=position;
          vec3 N=normal;if(N.y<0.)N=-N;
          float sun=max(dot(N,normalize(vec3(-.73,.64,.24))),0.);
          float alt=p.y;
          float dist=length(p.xz-cameraPosition.xz);
          float light=clamp(.19+.83*sun+.19*N.y,0.,1.);
          vec3 cold=mix(vec3(.41,.56,.77),vec3(1.04,1.03,1.02),light);
          vec3 snow=pigment.rgb*cold;
          vec3 shade=mix(snow,snow*vec3(.38,.55,.80)+vec3(.016,.054,.117),night);
          float fog=clamp((dist-18.)*.0048,0.,.47)+max(0.,1.-alt*.21)*.18;
          vec3 fogColor=mix(vec3(.68,.839,.965),vec3(.12,.25,.43),night);
          paint=mix(shade,fogColor,clamp(fog,0.,.64));
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }
      `,
      fragmentShader:`varying vec3 paint;void main(){gl_FragColor=vec4(paint,1.);}`
    });
  }
  // A continuous bank, with the same elevation at the foot of each fir.
  function bank(a,radius) {
    const d=Math.max(0,radius-15),f=cap(d/5),wave=sin(a*5+d*.23);
    return -.076+.145*Math.min(1,d)+d*.067+f*(.42+.21*wave+.24*sin(9*a+d*.34)+.13*sin(17*a-d*.55)+.083*cos(31*a+d*.27));
  }
  function ridge(layer,mat){
    const s=new Shape(878+layer*154),r=s.rand;
    const far=layer===2,low=layer===0;
    const n=low?180:far?377:453,levels=low?8:11;
    const peaks=[];
    if(!low){
      const N=far?14:18;
      for(let i=0;i<N;i++){
        const a=TAU*(i+.8*r())/N,w=TAU*(.91+r()*.78)/N;
        const h=(.53+.60*r())*(far?22.2:12.6);
        peaks.push({a,w,h,lean:(r()-.5)*.8});
      }
    }
    const skyline=a=>{
      let height=0;
      for(const p of peaks){
        const diff=a-p.a,dx=diff>PI?diff-TAU:diff<-PI?diff+TAU:diff;
        const f=Math.abs(dx)/(p.w*(1+Math.sign(dx)*p.lean));
        height=Math.max(height,p.h*(1-f));
      }
      const cuts=Math.abs(.59*sin(29*a)+.31*sin(65*a)+.19*sin(157*a+layer));
      return height*(1-.102*cuts)+.16*cos(a*112)+.33*sin(a*39)+1.41;
    };
    const {unit,sub,cross}=Ice.vec;
    const face=(a,b,c,level,rib)=>{
      const N=unit(cross(sub(a,b),sub(a,c))),slope=Math.abs(N[1]);
      // Glaciers remain in leeward gullies. Exposed rock follows the same
      // crease down several rows instead of changing material at random.
      const snow=cap((slope-.52)*3.17+.57*level+.27*rib+.2*(r()-.5));
      const rock=blend(0x283d59,0x6886a4,cap(.22+.47*level+.18*rib));
      const ice=blend(0x99c3e8,0xf2faff,cap(level*.88+slope*.19));
      const color=blend(rock,ice,snow);
      s.tri(a,b,c,tint(color,.964),0,color,tint(color,1.032));
    };
    let previous;
    for(let j=0;j<=levels;j++){
      const t=j/levels,points=[];
      for(let i=0;i<n;i++){
        const u=i*TAU/n;
        if(low){
          const radius=[15.05,16.62,17.21,18.48,20.89,24.68,30.43,39,53.5][j];
          const d=radius+(j===0?0:.4*sin(9*u+.55*j)+.15*cos(23*u));
          points.push([sin(u)*d,bank(u,d),cos(u)*d]);
        }else{
          // A spine descends diagonally to the valley floor, with smaller
          // tributaries that spread towards the bottom of the glacier.
          const drift=.086*sin(6*u+layer)+.027*cos(13*u+layer);
          const a=u+drift*(1-t)+.0041*sin(77*u+j*2);
          const v=u+.023*(1-t)*sin(10*u+layer)+.008*sin(42*u+t*5);
          const crest=skyline(u),fold=.55*sin(v*33+.61*layer)+.32*sin(73*v+1.6*t)+.17*cos(159*v);
          const shoulder=(.19+fold*.43)*sin(t*PI);
          const d=(far?74:40)+(far?24:20)*t+1.79*sin(9*u+layer)-shoulder*(far?8:5);
          const y=mix(-1.15,crest,t)+shoulder*(far?4.4:3.2)+(.21*sin(175*u+t*24)+.15*cos(45*u-t*31))*sin(t*PI);
          points.push([sin(a)*d,y,cos(a)*d]);
        }
      }
      if(previous)for(let i=0;i<n;i++){
        const k=(i+1)%n,u=i*TAU/n;
        if(low){
          const drift=.5+.22*sin(9*u+.8*j)+.11*cos(43*u)+.09*cos(33*u+.72*j);
          const a=blend(0xa3c7e4,0xf1fbff,drift);
          const b=tint(a,.985+.025*sin(j*2.12));
          s.tri(previous[i],previous[k],points[i],a,0,b,a);
          s.tri(previous[k],points[i],points[k],b,0,a,b);
        }else{
          const rib=sin(u*33+.61*layer)+.34*sin(u*77+.5*j);
          face(previous[i],previous[k],points[i],t,rib);
          face(previous[k],points[i],points[k],t,rib);
        }
      }
      previous=points;
    }
    return new T.Mesh(s.geometry(),mat);
  }
  // Branch clusters and snow shelves are painted only at load time.
  function firs(){
    const c=surface(768,512),r=seedRandom(516),W=192;
    for(let n=0;n<4;n++){
      c.save();c.translate(W*n+W/2,0);
      c.fillStyle='#182e47';
      c.beginPath();c.moveTo(0,8);c.lineTo(5,512);c.lineTo(-5,512);c.fill();
      const layers=[16,19,14,18][n],pale=[.78,.62,.86,.52][n];
      for(let j=layers;j>=0;j--){
        const f=j/layers,y=7+f*402,w=6+79*Math.pow(f,.88);
        for(const d of [-1,1]){
          const width=w*(.70+.30*r()),drop=(19+f*29+r()*21);
          const start=y+9*r();
          c.save();c.scale(d,1);
          const X=u=>u*width,Y=u=>start+drop*(1.61*u-.62*u*u);
          c.fillStyle=['#112b42','#1c384b','#20435c','#183347'][n];
          c.beginPath();c.moveTo(-3,start-5);
          c.quadraticCurveTo(width*.57,Y(.87),width,Y(1)-4);
          c.lineTo(width*.94,Y(1)+7);
          for(let k=10;k>0;k--){
            const q=k/11;
            c.lineTo(X(q)+3,Y(q)+10+14*r()+14*(1-q));
            c.lineTo(X(q)-3,Y(q)+5+4*(1-q));
          }
          c.lineTo(-4,start+35);c.closePath();c.fill();
          for(let k=0;k<11;k++){
            const q=(k+r())/12,sz=3+7*r(),h=8+r()*26;
            c.fillStyle=r()<.5?'#2b4c62':'#213f56';
            c.beginPath();c.moveTo(X(q),Y(q));c.lineTo(X(q)+sz,Y(q)+9);
            c.lineTo(X(q)+sz*1.7,Y(q)+h);c.lineTo(X(q)-3,Y(q)+10);c.fill();
          }
          // Rounded caps with a cooler underside and a thin sunward rim.
          for(let k=0;k<5;k++){
            const q=(k+.13*r())*.185,xx=X(q),yy=Y(q);
            const size=Math.min(17,4+.20*width)*(1.12-.32*q)*(.76+.38*r());
            if(r()>pale+.14)continue;
            const h=(13+10*r())*(1-.38*q);
            for(let pass=0;pass<2;pass++){
              c.fillStyle=pass?(d<0?'#edf8ff':'#bbd4e9'):(d<0?'#7ba7c9':'#607e9c');
              const z=yy+(pass?-4:1);
              c.beginPath();c.moveTo(xx-4,z-4);
              c.quadraticCurveTo(xx+size*.45,z-5,xx+size,z+4);
              c.lineTo(xx+size+2,z+h*.65);c.quadraticCurveTo(xx+size*.55,z+h,xx-3,z+6);
              c.closePath();c.fill();
            }
          }
          c.restore();
        }
      }
      c.restore();
    }
    const pos=[],uv=[],colors=[];
    for(let i=0;i<948;i++){
      const a=r()*TAU,rad=25.4+r()*24;
      const x=cos(a)*rad,z=sin(a)*rad;
      const density=.63+.22*sin(11*a)+.16*sin(21*a)+.1*cos(31*a);
      const h=(1.05+5.92*Math.pow(r(),1.42))*(.44+.66*density)*(rad/56+.34);
      const w=h*(.251+r()*.086);
      const y=bank(PI/2-a,rad)-.155;
      const col=.66+r()*.42,kind=Math.floor(r()*4);
      for(let k=0;k<(i<104?2:1);k++){
        const q=a+k*PI*.5;
        const dx=-sin(q)*w,dz=cos(q)*w;
        for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
          pos.push(x+(u*2-1)*dx,y+v*h,z+(u*2-1)*dz);
          uv.push((kind+.007+.986*u)*.25,v);colors.push(col);
        }
      }
    }
    const geom=new T.BufferGeometry();
    geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geom.setAttribute('shade',new T.Float32BufferAttribute(colors,1));
    const mat=new T.ShaderMaterial({uniforms:uniforms({atlas:texture(c,false),night:0}),side:T.DoubleSide,
      vertexShader:`
        attribute float shade;varying vec2 vUv;varying float fog;varying float k;
        void main(){
          vUv=uv;k=shade;fog=clamp(length(position-cameraPosition)*.010-.12,.04,.56);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform sampler2D atlas;uniform float night;
        varying vec2 vUv;varying float fog;varying float k;
        void main(){
          vec4 a=texture2D(atlas,vUv);
          if(a.a<.35)discard;
          vec3 p=a.rgb*k;
          vec3 c=mix(p,p*vec3(.22,.4,.65),night);
          gl_FragColor=vec4(mix(c,mix(vec3(.66,.83,.96),vec3(.11,.27,.46),night),fog),1.);
        }`
    });
    return new T.Mesh(geom,mat);
  }
  function floor(noise,reflection) {
    const mat=new T.ShaderMaterial({
      uniforms:uniforms({noise,mirror:reflection,veins:fractures(),time:0,night:0,
        hunter:new T.Vector2(),bird:new T.Vector3(),mist:1}),
      vertexShader:`
        varying vec3 wp;varying vec4 screen;
        void main(){
          wp=(modelMatrix*vec4(position,1.)).xyz;
          screen=projectionMatrix*viewMatrix*vec4(wp,1.);
          gl_Position=screen;
        }`,
      fragmentShader:`
        uniform sampler2D noise,mirror,veins;
        uniform vec2 hunter;
        uniform vec3 bird;
        uniform float time,night,mist;
        varying vec3 wp;varying vec4 screen;
        void main(){
          vec2 p=wp.xz;
          float d=length(p);
          vec3 v=normalize(cameraPosition-wp);
          vec2 uv=p*.030+.5;
          vec3 cut=texture2D(veins,uv).rgb;
          float deep=texture2D(veins,uv*1.37+v.xz*.0028).g;
          float n=texture2D(noise,uv*.23).r;
          float f=texture2D(noise,uv*.61).r;
          float grain=texture2D(noise,uv*2.7).r;
          float frost=clamp(.6*n+.24*f+.16*grain,0.,1.);
          float rim=smoothstep(13.9,16.,d+.5*frost);
          float diff=smoothstep(.44,.86,frost+rim*.26);
          vec3 base=mix(vec3(.058,.229,.375),vec3(.43,.758,.869),frost);
          base=mix(base,base*vec3(.49,.67,.85),night);
          vec2 ndc=screen.xy/screen.w*.5+.5;
          vec2 distortion=vec2(grain-.5,n-.5)*(.002+f*.004)+cut.rg*.003;
          vec3 refl=texture2D(mirror,vec2(ndc.x,1.-ndc.y)+distortion).rgb;
          float fresnel=1.-v.y;
          float amount=clamp(.165+.54*fresnel*fresnel-.21*diff,.07,.71);
          vec3 c=mix(base,refl,amount);
          c+=vec3(.17,.43,.52)*deep*.42;
          c+=vec3(.34,.72,.87)*cut.rgb*(.49+.5*grain);
          c+=vec3(.19,.32,.39)*smoothstep(.58,.93,grain)*.17;
          c=mix(c,mix(vec3(.76,.89,.97),vec3(.28,.50,.69),night),diff*.47);
          float dp=length((p-hunter)*vec2(.97,.79)),db=length((p-bird.xz)*vec2(.74,.88));
          float hs=(1.-smoothstep(.0,.78,dp))*.60;
          float bs=(1.-smoothstep(.0,2.6+bird.y*.31,db))*(.74-.11*bird.y);
          c*=1.-max(hs,bs);
          float boundary=1.-smoothstep(.028,.080,abs(d-14.88));
          c+=vec3(.42,.82,1.)*(.36+.18*sin(time*1.7))*boundary;
          c+=vec3(.1,.19,.26)*rim;
          gl_FragColor=vec4(c,1.);
        }`
    });
    const plane=new T.Mesh(new T.CircleGeometry(17.55,112),mat);plane.rotation.x=-PI/2;
    plane.renderOrder=-3;
    return plane;
  }
  class Lake {
    constructor(scene,reflection) {
      this.noise=noiseMap();
      this.sky=sky(this.noise);
      this.floor=floor(this.noise,reflection);
      this.rockMat=landscapeMaterial();
      this.ridges=[0,1,2].map(i=>ridge(i,this.rockMat));
      this.trees=firs();
      scene.add(this.sky,...this.ridges,this.trees,this.floor);
      const crackTex=impactMap();
      this.cracks=Array.from({length:12},()=>{
        const mat=new T.MeshBasicMaterial({map:crackTex,depthWrite:false,transparent:true});
        const plane=new T.Mesh(new T.PlaneGeometry(1,1),mat);
        plane.rotation.order='YXZ';plane.rotation.x=-PI/2;plane.visible=false;
        scene.add(plane);return plane;
      });
    }
    update(s,t,camera) {
      const p=s.p,b=s.b;
      this.sky.position.copy(camera.position);
      for(const m of [this.sky.material,this.floor.material,this.rockMat,this.trees.material]){
        m.uniforms.night.value=s.aurora;
        if(m.uniforms.time)m.uniforms.time.value=t;
      }
      const f=this.floor.material.uniforms;
      f.hunter.value.set(p.x,p.z);f.bird.value.set(b.x,b.y,b.z);
      this.cracks.forEach((mesh,i)=>{
        const c=s.cracks[i];mesh.visible=!!c;
        if(!c)return;
        mesh.position.set(c.x,.012,c.z);mesh.rotation.y=c.angle;
        const size=c.r*2*(.22+.78*cap(c.age*6));
        mesh.scale.set(size,size,1);mesh.material.opacity=.68+.31*cap(1-c.age*1.55);
      });
    }
    quality(level) {
      this.ridges[2].visible=level===0;
      const geom=this.trees.geometry;
      geom.setDrawRange(0,level===0?Infinity:6*538);
    }
  }
  Object.assign(Ice,{Lake,surface,texture,uniforms});
})(window.Ice,window.THREE);
