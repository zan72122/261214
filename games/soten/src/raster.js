/* Fallback for software GL or an unavailable GPU. Uses the exact articulated
   geometry and camera transforms of the WebGL scene. No pre-rendered poses. */
(function(Ice){
  'use strict';
  const HEADER=53,OBJECT=21,CRACKS=12*6,FX=56000*7;
  function decode(){
    const text=atob(Ice.rasterCode),code=new Uint8Array(text.length);
    for(let i=0;i<text.length;i++)code[i]=text.charCodeAt(i);
    return code;
  }
  function select(stalled=false){
    if(!window.WebAssembly||!Ice.rasterCode)return null;
    const mode=Ice.probe&&new URLSearchParams(location.search).get('renderer');
    if(mode==='webgl')return null;
    let gl;
    try{
      if(!stalled&&mode!=='cpu'){
        const c=document.createElement('canvas');
        gl=c.getContext('webgl2',{failIfMajorPerformanceCaveat:true});
        if(gl){
          const ext=gl.getExtension('WEBGL_debug_renderer_info');
          const driver=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'';
          if(!/swiftshader|llvmpipe|softpipe|software rasterizer|lavapipe/i.test(driver))return null;
        }
      }
      const code=decode();
      return WebAssembly.validate(code)?code:null;
    }catch{return null;}
    finally{gl?.getExtension('WEBGL_lose_context')?.loseContext();}
  }
  const rgba=t=>{
    const c=t.image;
    return c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  };
  function geometry(m,kind){
    const a=m.geometry.attributes,n=a.position.count;
    const verts=new Float32Array(n*10);
    const pos=a.position.array,normal=a.normal?.array,col=a.pigment?.array,uv=a.uv?.array,shade=a.shade?.array;
    for(let i=0,j=0;i<n;i++,j+=10){
      for(let k=0;k<3;k++){
        verts[j+k]=pos[i*3+k];
        if(normal)verts[j+3+k]=normal[i*3+k];
      }
      if(kind===1){
        verts[j+6]=uv[i*2];verts[j+7]=uv[i*2+1];verts[j+8]=shade[i];
      }else for(let k=0;k<4;k++)verts[j+6+k]=col[i*4+k];
    }
    return verts;
  }
  // Contiguous per-frame data includes dynamic streams only up to their
  // active triangle count. Immutable geometry is allocated once.
  function createKernel(code,resources){
    const mod=new WebAssembly.Module(code);
    const wasm=new WebAssembly.Instance(mod).exports;
    const {memory}=wasm,header=53,object=21;
    let next=Number(wasm.__heap_base);
    const reserve=length=>{
      const at=next;next=(next+length+15)&~15;return at;
    };
    const store=arr=>{
      const at=reserve(arr.byteLength);
      if(next>memory.buffer.byteLength)memory.grow(Math.ceil((next-memory.buffer.byteLength)/65536));
      new Uint8Array(memory.buffer,at,arr.byteLength).set(new Uint8Array(arr.buffer,arr.byteOffset,arr.byteLength));
      return at;
    };
    const objects=resources.vertices.map(store);
    const ptrs=resources.maps.map(store);
    const data=reserve((header+objects.length*object+72+56000*7)*4);
    const meshes=data+header*4,cracks=meshes+objects.length*object*4,fx=cracks+72*4;
    const buffer=next;
    wasm.init(...ptrs);
    return packet=>{
      const w=packet[0],h=packet[1],mw=packet[2],mh=packet[3],size=w*h*4,mirror=mw*mh*4;
      const needed=buffer+size+Math.max(size,mirror)+mirror;
      if(needed>memory.buffer.byteLength)memory.grow(Math.ceil((needed-memory.buffer.byteLength)/65536));
      const frame=new Float32Array(memory.buffer,data,packet.length);
      frame.set(packet);
      for(let i=0,j=header;i<objects.length;i++,j+=object)frame[j]=objects[i];
      wasm.draw(data,meshes,cracks,ptrs[5],fx,buffer,buffer+size,buffer+size+Math.max(size,mirror));
      return new Uint8ClampedArray(memory.buffer,buffer,size);
    };
  }
  // Run one complete frame at a time. The main thread keeps the controls and
  // 30 Hz game clock responsive, never building up a queue of obsolete poses.
  function bitmapWriter(){
    try{
      const stage=new OffscreenCanvas(1,1);
      const ctx=stage.getContext('2d',{alpha:false,willReadFrequently:true});
      if(!ctx||!stage.transferToImageBitmap)return null;
      stage.transferToImageBitmap().close();
      // The software compositor would blend a viewport-sized gradient on
      // every damage update. Instead cache the same two gradients at the
      // internal resolution, then apply them only on new 3D frames.
      const mask=new OffscreenCanvas(1,1);
      const painter=mask.getContext('2d',{willReadFrequently:true});
      if(!painter)return null;
      function shade(w,h){
        mask.width=w;mask.height=h;
        const haze=painter.createLinearGradient(0,0,0,h);
        haze.addColorStop(0,'#01152b91');haze.addColorStop(.19,'#01152b00');
        haze.addColorStop(.82,'#01152b00');haze.addColorStop(1,'#01152b43');
        painter.fillStyle=haze;painter.fillRect(0,0,w,h);
        painter.save();painter.translate(w*.5,h*.45);
        painter.scale(w*.5*Math.SQRT2,h*.55*Math.SQRT2);
        const rim=painter.createRadialGradient(0,0,.45,0,0,1.15);
        rim.addColorStop(0,'#001d3800');rim.addColorStop(25/70,'#001d381c');
        rim.addColorStop(1,'#00132d8a');
        painter.fillStyle=rim;painter.fillRect(-1,-1,2,2);
        painter.restore();
      }
      return (pixels,width,height)=>{
        if(stage.width!==width)stage.width=width;
        if(stage.height!==height)stage.height=height;
        ctx.putImageData(new ImageData(pixels,width,height),0,0);
        if(mask.width!==width||mask.height!==height)shade(width,height);
        ctx.drawImage(mask,0,0);
        return stage.transferToImageBitmap();
      };
    }catch{return null;}
  }
  function workerMain(createKernel,bitmapWriter){
    let paint,send;
    self.onmessage=({data})=>{
      if(data.init){
        paint=createKernel(data.code,data.resources);
        if(data.bitmap)send=bitmapWriter();
        self.postMessage({ready:true});
        return;
      }
      const start=performance.now();
      const {packet,spare}=data,pixels=paint(packet);
      if(send){
        let bitmap;
        try{
          const [width,height]=packet;
          bitmap=send(pixels,width,height);
          self.postMessage({width,height,bitmap,ms:performance.now()-start},[bitmap]);
          return;
        }catch{
          bitmap?.close();send=null;
        }
      }
      const output=spare?.length===pixels.length?spare:new Uint8ClampedArray(pixels.length);
      output.set(pixels);
      self.postMessage({width:packet[0],height:packet[1],output,ms:performance.now()-start},[output.buffer]);
    };
  }
  class Raster {
    constructor(view,code) {
      const {canvas,lake,hunter,bird,effects}=view;
      this.canvas=canvas;
      // Upload pixels off the main thread when supported. Keep a synchronous
      // path for a worker that failed to start or a one-shot capture.
      this.toBitmap=bitmapWriter();
      if(this.toBitmap)this.bitmaps=canvas.getContext('bitmaprenderer',{alpha:false});
      if(this.bitmaps)canvas.classList.add('shaded');
      if(!this.bitmaps)this.ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
      this.meshes=[...lake.ridges,lake.trees];
      this.kinds=[0,0,0,1];
      for(const actor of [hunter,bird])actor.root.traverse(m=>{
        if(m.isMesh){this.meshes.push(m);this.kinds.push(2);}
      });
      const mist=new Float32Array(28*4);
      const attrs=effects.mist.geometry.attributes;
      for(let i=0;i<28;i++){
        const a=attrs.position.array,b=attrs.sizeUv.array;
        mist.set([a[i*18],a[i*18+2],b[i*24+4],b[i*24+9]],i*4);
      }
      this.resources={
        vertices:this.meshes.map((m,i)=>geometry(m,this.kinds[i])),
        maps:[rgba(lake.floor.material.uniforms.veins.value),rgba(lake.cracks[0].material.map),
          rgba(lake.trees.material.uniforms.atlas.value),lake.noise.image.data,
          effects.snow.geometry.attributes.position.array,mist]
      };
      this.code=code;this.paint=null;
      this.start=HEADER+this.meshes.length*OBJECT+CRACKS;
      this.data=new Float32Array(this.start+FX);
      this.drawMs=0;this.busy=false;this.generation=0;
      this.spawn();
    }
    spawn(){
      if(!window.Worker)return;
      let url;
      // A file-origin WebKit worker fetches the Blob asynchronously. Keep it
      // alive until the worker confirms that its program has been loaded.
      const dispose=()=>{if(url){URL.revokeObjectURL(url);url=null;}};
      try{
        const js='('+workerMain.toString()+')('+createKernel.toString()+','+bitmapWriter.toString()+');';
        url=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
        const worker=this.worker=new Worker(url);
        worker.onmessage=({data})=>{
          if(data.ready){dispose();return;}
          // A single result slot, consumed on the next animation frame.
          // Keep busy true until that frame so no stale pose queues up.
          this.pending=data;
        };
        worker.onerror=()=>{
          // A file origin or browser policy may disallow workers. Fall back
          // to the same renderer on the main thread.
          dispose();worker.terminate();this.worker=null;this.busy=false;
          if(this.sent===this.generation)this.done?.(null);
        };
        worker.postMessage({init:true,code:this.code,resources:this.resources,bitmap:!!this.bitmaps});
      }catch{dispose();this.worker?.terminate();this.worker=null;}
    }
    present(){
      if(!this.pending)return;
      const {output,width,height,bitmap,ms}=this.pending;
      this.pending=null;this.spare=output;this.busy=false;
      if(this.sent===this.generation){
        this.write(output,width,height,bitmap);this.drawMs=ms;
        this.done(this.stats);
      }else bitmap?.close();
    }
    invalidate(){
      this.generation++;
      this.present();
    }
    resize(width,height){
      this.invalidate();
      this.width=width;this.height=height;
    }
    write(pixels,width,height,bitmap){
      const c=this.canvas;
      if(c.width!==width)c.width=width;
      if(c.height!==height)c.height=height;
      if(this.bitmaps)this.bitmaps.transferFromImageBitmap(bitmap||this.toBitmap(pixels,width,height));
      else this.ctx.putImageData(new ImageData(pixels,width,height),0,0);
      if(this.firstPaint){this.firstPaint();this.firstPaint=null;}
    }
    render(view,s,done){
      const {width,height,camera,refCamera,reflection,effects,lake}=view;
      const start=performance.now();
      const {p,b}=s,a=this.data;
      a.set([width,height,reflection.width,reflection.height,camera.projectionMatrix.elements[5],
        s.clock,s.aurora,p.x,p.z,b.x,b.y,b.z]);
      a.set(camera.matrixWorld.elements,12);a.set(refCamera.matrixWorld.elements,28);
      const count=effects.snow.geometry.drawRange.count;
      a.set([this.meshes.length,s.cracks.length,count,height/834,effects.a.count,effects.l.count,0,effects.a.count*7,s.windTime],44);
      // Two sky and one lake pass, then the two world passes. Count all
      // submitted geometry even if individual triangles are later clipped.
      let calls=3,triangles=6,j=HEADER;
      view.world.updateMatrixWorld();
      for(let i=0;i<this.meshes.length;i++,j+=OBJECT){
        const mesh=this.meshes[i],g=mesh.geometry,u=mesh.material.uniforms;
        const n=mesh.visible?Math.min(g.attributes.position.count,g.drawRange.count):0;
        a[j+1]=n;a[j+2]=this.kinds[i];a[j+3]=u.magic?.value||0;a[j+4]=u.flash?.value||0;
        a.set(mesh.matrixWorld.elements,j+5);
        if(n){calls+=2;triangles+=2*n/3;}
      }
      for(let i=0;i<s.cracks.length;i++){
        const m=lake.cracks[i],k=512/m.scale.x;
        a.set([m.position.x,m.position.z,m.scale.x,Math.cos(m.rotation.y)*k,Math.sin(m.rotation.y)*k,m.material.opacity],j+i*6);
        calls++;triangles+=2;
      }
      j=this.start;
      for(const stream of [effects.a,effects.l]){
        if(!stream.count)continue;
        const pos=stream.positions,col=stream.colors;
        for(let i=0;i<stream.count;i++,j+=7){
          a[j]=pos[i*3];a[j+1]=pos[i*3+1];a[j+2]=pos[i*3+2];
          a[j+3]=col[i*4];a[j+4]=col[i*4+1];a[j+5]=col[i*4+2];a[j+6]=col[i*4+3];
        }
        calls++;triangles+=stream.count/3;
      }
      calls+=2;triangles+=56;
      if(this.worker&&done){
        const packet=a.slice(0,j),spare=this.spare;
        this.busy=true;this.sent=this.generation;this.done=done;
        this.stats={calls,triangles};this.spare=null;
        this.worker.postMessage({packet,spare},spare?[packet.buffer,spare.buffer]:[packet.buffer]);
        return null;
      }
      this.invalidate();
      if(!this.paint)this.paint=createKernel(this.code,this.resources);
      this.write(this.paint(a.subarray(0,j)),width,height);
      this.drawMs=performance.now()-start;
      return {calls,triangles};
    }
  }
  Ice.Raster=Raster;Ice.softwareKernel=select;
})(window.Ice);
