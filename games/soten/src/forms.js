/* Small offline mesh workshop. Each rigid, articulated part is a single
   indexed-by-construction triangle batch, including its inlays and trim. */
(function(Ice,T){
  'use strict';
  const PI=Math.PI,TAU=PI*2;
  const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>mul(a,1/(Math.sqrt(dot(a,a))||1));
  const lerp=(a,b,t)=>add(a,sub(b,a),t);
  const tint=(c,k)=>mul(rgb(c),k);
  const rgb=c=>Array.isArray(c)?c:[(c>>16&255)/255,(c>>8&255)/255,(c&255)/255];
  const blend=(c,d,t)=>lerp(rgb(c),rgb(d),t);
  const seedRandom=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const put=(parent,x=0,y=0,z=0)=>{
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;
  };
  function palette(magic=0){
    return new T.ShaderMaterial({
      side:T.DoubleSide,uniforms:{night:{value:0},flash:{value:0},magic:{value:magic},clock:{value:0}},
      vertexShader:`
        attribute vec4 pigment;
        varying vec3 paint;
        uniform float night, flash, magic, clock;
        void main(){
          vec3 wp=(modelMatrix*vec4(position,1.)).xyz;
          vec3 N=normalize(mat3(modelMatrix)*normal);
          vec3 V=normalize(cameraPosition-wp);
          if(dot(N,V)<0.) N=-N;
          vec3 L=normalize(vec3(-0.72,0.95,0.36));
          float diff=max(dot(N,L),0.);
          float sky=clamp(0.48+N.y*0.48,0.,1.);
          float facing=max(0.,dot(N,V));
          float rim=1.-facing;
          float crystal=max(0.,pigment.a);
          vec3 amb=mix(vec3(.46,.55,.70),vec3(.73,.82,.92),sky);
          vec3 light=mix(vec3(1.,.96,.82),vec3(.69,1.,.98),night);
          vec3 c=pigment.rgb * (amb*(1.-.18*night)+.52*diff*light);
          float spec=max(dot(normalize(L+V),N),0.);
          spec*=spec;spec*=spec;spec*=spec;
          c+=vec3(.78,.91,1.)*(spec*spec*(.08+.46*crystal));
          float back=max(dot(N,normalize(vec3(.85,.60,-.5))),.0);
          c+=vec3(.35,.78,1.)*(.07+.34*crystal)*back*back;
          c+=vec3(.50,.82,1.)*rim*rim*(.20+crystal*.4);
          float band=sin(wp.x*1.7+wp.y*2.3+wp.z*.65-clock*2.55);
          vec3 wave=mix(vec3(.23,1.,.80),vec3(.62,.32,1.),smoothstep(-.46,.72,band));
          float aura=night*magic*min(crystal,1.);
          c=mix(c,c*vec3(.5,.53,.74)+wave*(.62+rim*.34),aura);
          c+=max(crystal-1.,0.)*pigment.rgb*1.3;
          if(pigment.a<0.){
            vec3 shelter=mix(vec3(.98,.96,.94),vec3(.85,.91,.98),night);
            c=mix(c,pigment.rgb*shelter,-.63*pigment.a);
          }
          paint=mix(c,vec3(1.,1.,.93),flash*.72);
          gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        }
      `,
      fragmentShader:`
        varying vec3 paint;
        void main(){gl_FragColor=vec4(paint,1.);}
      `
    });
  }
  class Shape {
    constructor(seed=99){
      this.positions=[];this.colors=[];this.rand=seedRandom(seed);
    }
    tri(a,b,c,color,shine=0,bc=color,cc=color){
      this.positions.push(...a,...b,...c);
      this.colors.push(...rgb(color),shine,...rgb(bc),shine,...rgb(cc),shine);
      return this;
    }
    quad(a,b,c,d,col,shine=0,top=col){
      this.tri(a,b,c,col,shine,col,top);this.tri(a,c,d,col,shine,top,top);return this;
    }
    // An elliptical lathe along any line. Rows = [distance,radius,depth,color,shiftA,shiftB].
    lathe(a,b,rows,col,n=9,shine=0,rough=0) {
      const f=unit(sub(b,a)),ref=Math.abs(f[2])<0.92?[0,0,1]:[0,1,0];
      const right=unit(cross(f,ref)),back=unit(cross(f,right));
      let prev,last;
      for(const row of rows){
        const [t,rx,rz=rx,c=col,ox=0,oz=0]=row;
        const center=add(add(lerp(a,b,t),right,ox),back,oz),points=[];
        for(let i=0;i<n;i++){
          const u=i/n*TAU,r=1+rough*(this.rand()-.5);
          points.push(add(add(center,right,rx*Math.cos(u)*r),back,rz*Math.sin(u)*r));
        }
        if(prev)for(let j=0;j<n;j++){
          const k=(j+1)%n;
          if(last[1])this.tri(prev[j],prev[k],points[k],last[3]??col,shine,last[3]??col,c);
          if(rx)this.tri(prev[j],points[k],points[j],last[3]??col,shine,c,c);
        }
        last=row;prev=points;
      }
      return this;
    }
    tube(a,b,ra,rb,c,n=8,shine=0,end=c){
      return this.lathe(a,b,[[0,ra,ra,c],[1,rb,rb,end]],c,n,shine);
    }
    orb(p,rx,ry,rz,c,n=10,h=6,shine=0,rough=0){
      const rows=[];
      for(let j=0;j<=h;j++){
        const t=j/h,k=j===h?0:Math.sin(PI*t);
        rows.push([(1-Math.cos(PI*t))/2,k*rx,k*rz,tint(c,.85+.19*t)]);
      }
      return this.lathe(add(p,[0,-ry,0]),add(p,[0,ry,0]),rows,c,n,shine,rough);
    }
    gem(a,b,r,c,n=5,shine=0.85){
      return this.lathe(a,b,[[0,0,0,tint(c,.72)],[.31,r,r,c],[.65,r*.7,r*.7,blend(c,0xd6ffff,.15)],[1,0,0,blend(c,0xffffff,.55)]],c,n,shine);
    }
    path(points,radii,c,n=6,shine=0){
      for(let i=1;i<points.length;i++) this.tube(points[i-1],points[i],radii[i-1],radii[i],c,n,shine);
      return this;
    }
    // Keel, curved vane, taper and hand-varied glints on each individual feather.
    plume(a,b,side,width,root,tip,shine=0.25,bend=0.12,detail=1) {
      const axis=unit(sub(b,a)),across=unit(add(side,axis,-dot(side,axis)));
      const normal=unit(cross(axis,across));
      const rows=detail===0?[[0,.15],[.38,1],[1,0]]:
        detail===1?[[0,.22],[.38,1],[.75,.61],[1,0]]:
        [[0,.22],[.32,.96],[.58,1],[.76,.66],[.86,.45],[1,0]];
      let prev,pc;
      for(let j=0;j<rows.length;j++){
        const [t,w]=rows[j],k=Math.sin(t*PI);
        const mid=add(add(lerp(a,b,t),across,bend*width*k),normal,.18*width*k);
        const crest=add(mid,normal,w*width*.29);
        const q=[add(mid,across,-width*w),crest,add(mid,across,width*w*.88)];
        const color=blend(root,tip,t*t*.65+.35*t);
        if(prev){
          this.quad(prev[0],prev[1],q[1],q[0],pc,shine,color);
          this.quad(prev[1],prev[2],q[2],q[1],tint(pc,.79),shine,tint(color,.89));
          if(detail>1&&j>1){
            const base=lerp(prev[1],q[1],.08);
            this.tri(add(base,across,-width*.042),add(base,across,width*.042),
              add(q[1],normal,.004),blend(color,0xffffff,.60),shine+.22);
          }
        }
        prev=q;pc=color;
      }
      return this;
    }
    geometry(){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
      geo.setAttribute('pigment',new T.Float32BufferAttribute(this.colors,4));
      geo.computeVertexNormals();geo.computeBoundingSphere();return geo;
    }
    mesh(parent,mat) {
      const mesh=new T.Mesh(this.geometry(),mat);parent.add(mesh);return mesh;
    }
  }
  Object.assign(Ice,{Shape,palette,put,seedRandom,rgb,tint,blend,vec:{add,sub,mul,dot,cross,unit,lerp}});
})(window.Ice,window.THREE);
