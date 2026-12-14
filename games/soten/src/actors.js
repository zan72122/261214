/* Original articulated meshes for the hunter and Amashimo. Local +Z is forward. */
(function(Ice,T){
  'use strict';
  const {Shape,put,palette,cap,mix,ease,seedRandom,blend,tint}=Ice;
  const {lerp,add,sub,mul,unit,cross}=Ice.vec;
  const {sin,cos,PI}=Math;
  const TAU=2*PI,Y=new T.Vector3(0,1,0),Z=new T.Vector3(0,0,1);
  const fur=0xf5faff,shadowFur=0xb4cede,hair=0xdbedff,hide=0x694336,boot=0x332a2b;
  const gold=0xf3c878,bronze=0xb78447,blue=0x19527a,navy=0x102438,cloth=0x174769;
  const ice=0x49e9ff,white=0xfcffff;
  const bind=(g,x,y,z)=>{g.position.set(x,y,z);return g;};
  // Clusters of bent guard hairs share a soft undercoat. Their tips lean
  // away from the seam, with a second, shorter layer over the darker bases.
  function tuft(s,root,tip,side,out,width,k){
    const a=add(root,side,-width),b=add(root,side,width*.73);
    const lead=add(lerp(root,tip,.44),out,.65*width);
    const end=add(lead,side,-width*.62);
    const curl=add(add(lerp(root,tip,.89),side,width*.48),out,.22*width);
    const base=blend(0x819fbe,0xc6dceb,k),lit=blend(0xd4e4ef,0xfffdf6,k);
    s.tri(a,b,lead,base,.02,base,lit);
    s.tri(a,lead,end,base,.02,lit,hair);
    s.tri(end,lead,tip,hair,.02,lit,white);
    s.tri(lead,b,curl,lit,.01,base,fur);
    s.tri(lead,curl,tip,lit,.01,fur,white);
  }
  function fringe(s,c,rx,rz,drop,N=24){
    for(let row=0;row<2;row++)for(let i=0;i<N*2;i++){
      const a=(i+s.rand()*.65)/(N*2)*TAU,q=[sin(a),0,cos(a)],w=[cos(a),0,-sin(a)];
      const r=.99+s.rand()*.09;
      const p=add(c,[rx*q[0]*r,drop*(.03+row*.27),rz*q[2]*r]);
      const end=add(add(p,q,drop*(.22+s.rand()*.29)),w,(s.rand()-.5)*drop*.59);
      end[1]-=drop*(.5+s.rand()*.58)*(row?.73:1);
      tuft(s,p,end,w,q,rx*PI/N*(.55+s.rand()*.49),.36+s.rand()*.64);
    }
  }
  function hoodTrim(s){
    const sections=51,folds=8;
    const point=(a,d,z)=>[(.206+d)*cos(a),(.240+d)*sin(a),.129+.022*sin(a)+z];
    let previous,first;
    for(let i=0;i<=sections;i++){
      const a=i/sections*TAU,ring=[];
      if(i===0)first=ring;
      for(let j=0;j<=folds;j++){
        const v=(j/folds*1.8-.44)*PI,r=.06+s.rand()*.012;
        const p=point(a,r*cos(v),r*sin(v));
        ring.push(i===sections?first[j]:p);
        if(i&&j){
          const k=cap(.5+.4*sin(v+.3)+.18*sin(a)+s.rand()*.14);
          s.quad(previous[j-1],ring[j-1],ring[j],previous[j],
            blend(0x89a8c2,0xf5f9ff,k*.94),.016,blend(0x7f98b9,0xfafcf9,k));
        }
      }
      previous=ring;
    }
    for(let layer=0;layer<3;layer++){
      for(let i=0;i<82;i++){
        const a=(i+s.rand())/82*TAU,w=[-sin(a),cos(a),0],out=[cos(a),sin(a),0];
        const root=point(a,.046-.029*layer,.044+.018*layer);
        const reach=(.031+s.rand()*.056)*(layer===2?.38:1);
        const tip=add(add(root,out,reach),w,(s.rand()-.5)*.054-.014*cos(a));
        tip[1]-=.025+s.rand()*.024;
        tip[2]+=(s.rand()-.38)*.048;
        tuft(s,root,tip,w,[0,0,1],.008+.012*s.rand(),.35+.65*s.rand());
      }
    }
  }
  function buildHood(parent,mat){
    const s=new Shape(324);
    s.orb([0,-.015,-.046],.24,.267,.241,0xe6f2f6,17,10,.035,.12);
    s.orb([0,-.018,.024],.19,.21,.141,0x6883a0,14,8);
    // Small warm half-tones hold the eyes and cheeks together in snow glare.
    // Negative specularity marks a matte surface shielded by the hood.
    const skin=0xffd6c0;
    s.lathe([0,-.212,.163],[0,.146,.115],[
      [0,0,0,0xd48e86],[.058,.055,.062,0xf8c4ad],[.18,.097,.078,skin],
      [.31,.122,.087,0xffbaa7],[.43,.133,.088,skin],[.53,.139,.097,0xffcfbb],
      [.77,.132,.088,0xc39092],[1,0,0]
    ],skin,24,-1);
    s.lathe([0,-.041,.229],[0,-.108,.235],[[0,.004,.005],[.79,.013,.019],[1,.014,.003,0xd88f80]],skin,8,-1);
    s.tube([-.026,-.135,.23],[0,-.14,.234],.0015,.0056,0xa85355,7,-.5);
    s.tube([0,-.14,.234],[.026,-.135,.23],.0056,.0015,0xa85355,7,-.5);
    for(const d of [-1,1]){
      s.orb([.059*d,-.054,.224],.029,.013,.007,0xfff5ed,10,5);
      s.orb([.056*d,-.054,.23],.013,.014,.006,0x143051,9,5,.16);
      s.orb([.056*d,-.057,.234],.010,.011,.004,0x16869a,8,4,-.48);
      s.orb([.056*d,-.052,.237],.007,.009,.003,0x142236,8,4);
      s.path([[.031*d,-.055,.229],[.052*d,-.041,.233],[.074*d,-.043,.229],[.101*d,-.034,.216]],[.002,.005,.006,.001],0x281f31,5);
      s.path([[.029*d,-.018,.235],[.068*d,-.008,.226],[.106*d,-.015,.206]],[.003,.006,.001],0x77565b,5);
      s.orb([.052*d,-.048,.241],.004,.004,.002,white,6,3,1.45);
      s.gem([.165*d,-.06,.12],[.18*d,-.231,.13],.024,ice);
      for(let i=0;i<7;i++){
        const v=.009*i;
        const start=[d*(.076+v),.128,.183+v*.39];
        const tip=[d*(.135+v),-.201-s.rand()*.166,.206-v*.52];
        s.plume(start,tip,[1,0,0],.029,0x8da8ca,fur,.08,-d*.83,1);
        s.tri(add(start,[.005,0,.013]),add(lerp(start,tip,.6),[-.011*d,0,.014]),
          add(tip,[.006,0,0]),hair,.21,white,hair);
      }
    }
    for(let i=-4;i<=5;i++){
      const x=i*.022,shift=.076-.33*x;
      const root=[x*.62+.048,.149,.172];
      const tip=[x-.016,-.023+.052*cap(.45+i*.16)+s.rand()*.025,.244-x*x*1.6];
      s.plume(root,tip,[1,.14,0],.029,0x849abc,fur,.12,shift*5,1);
      const strand=add(lerp(root,tip,.65),[.012,.007,.016]);
      s.tri(add(root,[0,0,.012]),strand,add(tip,[-.022,-.01,0]),
        0xadbfd4,.18,white,0xe9f8ff);
    }
    hoodTrim(s);
    // Folded seams and the embroidered gold line on the back of the hood.
    for(let i=0;i<18;i++){
      const a=-1.5+i/18*3,b=a+3/18;
      const sample=t=>[sin(t)*.244,cos(t)*.266-.012,-.05];
      s.tube(sample(a),sample(b),.011,.011,bronze,5,.35);
      if(i%2)s.gem(sample(a),add(sample(a),[0,-.01,-.043]),.016,gold,4,.5);
    }
    s.mesh(parent,mat);
  }
  function buildBraid(parent,mat) {
    const s=new Shape(36);
    for(let i=0;i<12;i++){
      const u=i/12,w=.066-.032*u;
      const x=sin(u*3)*.041;
      s.tube([x+(i%2?.035:-.035),-.045*i,.0],[x+(i%2?-.032:.032),-.045*(i+1),-.008],
        w,w*.83,i%2?fur:hair,7,.09);
      s.tube([x,-.045*i,.015],[x,-.045*(i+1),.015],w,w*.9,shadowFur,7);
    }
    s.tube([.01,-.515,0],[.01,-.573,0],.054,.042,gold,9,.52);
    for(let i=-2;i<=2;i++)s.plume([.01,-.563,0],[i*.034,-.717-Math.abs(i)*.03,-.04],
      [1,0,0],.032,hair,fur,.1,-.23,1);
    s.mesh(parent,mat);
  }
  function buildCoat(parent,mat) {
    const s=new Shape(85);
    s.lathe([0,-.12,0],[0,.56,0],[
      [0,.226,.155],[.22,.188,.124],[.37,.157,.118],[.62,.197,.15],[.78,.222,.136],
      [.89,.208,.122],[1,.106,.089]
    ],cloth,13,.05);
    const waist=(y,dy,r,x,col)=>{
      s.lathe([0,y,0],[0,y+dy,0],[[0,r,x],[1,r,x]],col,14,.15);
    };
    waist(-.052,.115,.214,.157,hide);
    waist(-.048,.014,.216,.159,bronze);waist(.043,.018,.216,.159,gold);
    for(const side of [-1,1]){
      const x=side*.206;
      s.orb([x,-.04,0],.081,.103,.113,hide,8,5);
      s.tube([x,.01,-.091],[x,-.085,-.113],.016,.019,bronze,5);
      s.orb([x,-.039,-.116],.018,.018,.006,gold,6,4,.35);
      s.tube([side*.16,.34,-.119],[-side*.118,.042,-.136],.027,.027,hide,6);
      s.tube([side*.16,.34,.117],[-side*.118,.042,.133],.026,.026,hide,6);
    }
    s.gem([0,-.07,-.162],[0,.087,-.162],.06,gold,4,.6);
    s.gem([0,-.046,-.193],[0,.055,-.193],.036,ice,4,1.22);
    // A mantle, a fur yoke and broad shoulder protection.
    s.lathe([0,.284,-.015],[0,.599,-.018],[
      [0,.299,.201,bronze],[.06,.306,.212,blue],[.36,.321,.215,cloth],
      [.60,.279,.201,navy],[.91,.188,.17],[1,.111,.12]],blue,16,.17);
    s.orb([0,.47,0],.34,.145,.24,fur,15,7,.05,.15);
    fringe(s,[0,.48,0],.302,.221,.18,32);
    fringe(s,[0,.54,0],.237,.21,.15,29);
    for(let i=0;i<14;i++) {
      const a=(i+.5)/14*TAU;
      const x=.305*sin(a),z=.216*cos(a);
      if(i%2)s.gem([x,.35,z],[x*1.05,.20,z*1.11],.025,ice,5,1.16);
      s.gem([x,.39,z],[x,.29,z],.026,gold,4,.52);
    }
    for(let i=0;i<8;i++) {
      const a=i/8*TAU;
      s.gem([.232*sin(a),.035,.169*cos(a)],[.24*sin(a),-.02,.17*cos(a)],.017,gold,5);
    }
    s.mesh(parent,mat);
  }
  function buildSkirt(parent,mat){
    const s=new Shape(41);
    for(let i=0;i<14;i++){
      const a=(i-6.5)*.397+PI;
      const b=a-.21,d=a+.21;
      const len=.36+.24*(1-cos(a))*.5+sin(i*1.43)*.065;
      const at=(u,t)=>[(.208+.155*t)*sin(u),-t*len,(.151+.172*t)*cos(u)-.16*t*t];
      s.quad(at(b,0),at(d,0),at(d,.55),at(b,.55),navy,.02,cloth);
      s.quad(at(b,.55),at(d,.55),at(d,.91),at(b,.91),cloth,.02,i%2?blue:0x27688a);
      s.quad(at(b,.91),at(d,.91),at(d,.96),at(b,.96),gold,.22);
      s.tri(at(b,.96),at(d,.96),at(a,1.04),fur,.04);
      const u=add(at(a,.57),[.006*sin(a),0,.01*cos(a)]);
      const v=add(at(a,.88),[.006*sin(a),0,.01*cos(a)]);
      if(i%2)s.gem(u,v,.023,0x9de2ed,4,.35);
    }
    s.mesh(parent,mat);
  }
  function limb(parent,mat,what){
    const group=put(parent),s=new Shape();
    const rows=what==='thigh'?
      [[0,.101,.11,boot],[.38,.107,.108,navy],[.72,.085,.087,hide],[.8,.086,.090,bronze],[1,.078,.071,boot]]:
      what==='shin'?
      [[0,.079,.08,boot],[.2,.098,.1,boot],[.26,.11,.116,fur],[.38,.11,.113,fur],
       [.4,.099,.098,hide],[.54,.095,.096,boot],[.65,.090,.092,hide],[.70,.087,.09,bronze],[.73,.086,.086,hide],[1,.071,.073,boot]]:
      what==='upper'?
      [[0,.093,.1,navy],[.18,.105,.103,blue],[.57,.091,.092,cloth],[.62,.096,.097,bronze],[.72,.088,.088,hide],[1,.073,.074,boot]]:
      [[0,.076,.077,boot],[.12,.085,.085,hide],[.17,.089,.087,gold],[.23,.084,.084,hide],
       [.42,.076,.076,hide],[.53,.076,.079,bronze],[.77,.061,.062,navy],[.84,.066,.068,fur],[.92,.067,.065,fur],[1,.05,.052,boot]];
    s.lathe([0,0,0],[0,1,0],rows,hide,9,.11);
    if(what==='shin')fringe(s,[0,.30,0],.103,.104,.14,15);
    if(what==='fore'){
      for(const d of [-1,1])s.gem([d*.081,.12,0],[d*.064,.62,0],.016,gold,4,.6);
      s.orb([0,1.08,0],.061,.217,.069,boot,8,5);
    }
    if(what==='upper')s.orb([0,.18,0],.123,.284,.129,blue,9,5,.22);
    s.mesh(group,mat);return group;
  }
  function segment(g,a,b){
    const d=new T.Vector3().fromArray(sub(b,a));
    g.position.fromArray(a);g.scale.y=d.length();
    if(g.scale.y>1e-4)g.quaternion.setFromUnitVectors(Y,d.normalize());
  }
  function buildLance(parent,mat){
    const s=new Shape(73);
    const rod=(z1,z2,r1,r2,c,gloss=.25)=>s.tube([0,0,z1],[0,0,z2],r1,r2,c,9,gloss);
    rod(-1.05,1.74,.025,.028,0x477f9b,.55);
    rod(-.44,.81,.029,.027,0x2e3645);
    for(let i=0;i<9;i++)rod(-.66+i*.227,-.644+i*.227,.033,.033,bronze);
    rod(-1.02,-1.13,.045,.025,gold,.49);
    s.gem([0,0,-1.1],[0,0,-1.34],.056,ice,5,1.2);
    rod(1.46,1.62,.048,.065,gold);
    rod(1.61,1.72,.058,.069,navy,.41);
    rod(1.70,1.82,.077,.102,gold,.4);
    for(const d of [-1,1]){
      s.gem([0,0,1.77],[d*.143,.009,1.44],.046,ice,5,1.17);
      s.gem([0,0,1.69],[d*.184,-.006,2.11],.052,0x2ae2fc,4,1.1);
      s.tube([0,0,1.71],[d*.113,0,1.89],.023,.012,bronze,6);
    }
    s.lathe([0,0,1.78],[0,0,2.78],[
      [0,.025,.064,0x1367b3],[.16,.065,.146,0x53d6ff],[.30,.055,.155,ice],
      [.57,.044,.093,0x87faff],[1,0,0,white]
    ],ice,6,1.13);
    s.gem([0,-.057,1.78],[0,-.02,2.68],.019,0xd6ffff,4,1.3);
    s.gem([0,.057,1.78],[0,.02,2.68],.019,0xd6ffff,4,1.3);
    s.mesh(parent,mat);
  }
  class Hunter{
    constructor(parent){
      this.root=put(parent);this.mat=palette(.32);
      const mat=this.mat;
      this.chest=put(this.root,0,.94,0);buildCoat(this.chest,mat);
      this.skirt=put(this.root,0,.918,0);buildSkirt(this.skirt,mat);
      this.hood=put(this.chest,0,.724,.02);buildHood(this.hood,mat);
      this.braid=put(this.hood,-.106,-.075,-.226);buildBraid(this.braid,mat);
      this.spear=put(this.root);buildLance(this.spear,mat);
      this.limbs=[];
      for(const sign of [-1,1]){
        const shoe=put(this.root),s=new Shape();
        s.orb([0,.008,.046],.085,.087,.158,boot,9,6,.05);
        s.orb([0,-.045,.042],.091,.041,.163,0x161a2a,10,4,.08);
        s.orb([0,.028,.131],.076,.041,.057,hide,9,4,.18);
        s.mesh(shoe,mat);
        this.limbs.push({sign,shoe,leg:limb(this.root,mat,'thigh'),boot:limb(this.root,mat,'shin'),
          upper:limb(this.root,mat,'upper'),fore:limb(this.root,mat,'fore')});
      }
    }
    pose(s,t,x,z){
      const p=s.p,root=this.root,act=p.action;
      const u=cap(p.age/(p.span||1)),pulse=sin(u*PI);
      const ending=s.mode==='finish'||s.mode==='result';
      const fallen=!s.won&&ending;
      const rest=ending?ease(cap((1.35-s.outro)/1.18)):0;
      const triumph=s.won?rest:0;
      const down=fallen?cap((1.65-s.outro)*1.6):0;
      const charge=ease(cap((p.charge-.1)/.4));
      const evade=act==='evade'?pulse:0,dash=act==='dash'?pulse:0;
      const aim=['thrust','charged','counter','pursuit'].includes(act);
      const link=act==='thrust'?p.stabIndex:0;
      const at=act==='charged'?.18:act==='counter'?.14:act==='pursuit'?.20:.10;
      const drive=aim?ease(p.age<at?cap(p.age/at):1-cap((p.age-at)/(p.span-at))):0;
      const big=act==='counter'||act==='pursuit'||act==='charged';
      const thrust=(drive*(big?1.16:[.84,.92,1.06][link])+dash*.7)*(1-rest);
      const pull=act==='charged'?1-ease(cap(p.age/at)):charge;
      const high=cap((s.b.y-.43)*2.1);
      const recoil=act==='hurt'?pulse*(1-rest):0,walk=p.walk*(1-rest);
      const step=p.stride;
      const low=.16*evade+(.115+link*.014)*thrust+.097*pull+.44*down;
      const h=.94+.013*sin(t*3.2)+walk*.047*Math.abs(sin(step))-low;
      const lean=.11+(.29-.17*high)*thrust+.24*evade+.23*dash+walk*.14-recoil*.37+.53*down;
      root.position.set(x,0,z);root.rotation.y=PI-p.yaw+1.82*triumph-.54*down;
      this.chest.position.y=h;
      this.chest.rotation.set(lean,-.25+.51*thrust-.34*pull,-.065-.28*evade+.13*recoil+.10*thrust*(link-1));
      this.hood.rotation.set(-lean*.66+(s.b.y>1?.15:0),.24-thrust*.20,.05);
      if(ending){
        this.chest.rotation.x=mix(lean,.015,triumph);
        this.chest.rotation.y=mix(this.chest.rotation.y,.14,triumph);
        this.chest.rotation.z=mix(this.chest.rotation.z,-.024,triumph);
        this.hood.rotation.x=mix(this.hood.rotation.x,fallen?.19:-.045,rest);
        this.hood.rotation.y=mix(this.hood.rotation.y,fallen?.18:-.19,rest);
        this.hood.rotation.z=mix(this.hood.rotation.z,-.036,rest);
      }
      this.braid.rotation.set(.17+.18*walk+lean+.12*sin(5*t)+.21*thrust-1.2*down,0,-.24+.15*sin(t*4)-.3*evade);
      this.skirt.position.y=h-.03;
      this.skirt.rotation.set(.13+.23*walk+.08*sin(t*5)+.25*thrust,.13*sin(t*4),.05);
      const rise=act==='heal'?pulse:0;
      // Rest the lance across both palms. Wind it back, point it at the
      // leg or wing on contact, then follow through with the lead shoulder.
      const contact=act==='counter'?1.63:act==='pursuit'?1.23:high?1.09:.71;
      const pitch=cap((s.b.y+contact-h)/Math.max(2.5,Ice.distance(s.p,s.b)),-.15,.65);
      const extension=cap(1.25*thrust),lift=link===1?.15:link===2?-.09:0;
      const guard=[.823-.155*pull-.21*evade,.562+.032*sin(t*2.5)+.12*high-.12*pull+.18*rise,.413+.39*pull+.31*walk];
      let shaft=unit(lerp(guard,[.124+.053*(1-link),pitch-.42*lift,1],extension));
      let hand=[-.356+.144*thrust-.113*pull,h-.036+.067*pull+.16*rise+thrust*(.107+lift+.159*high),
        .185+.061*walk-.413*pull+.319*thrust];
      if(ending){
        shaft=unit(lerp(shaft,fallen?[.51,-.13,.85]:[-.85,.47,.23],rest));
        hand=lerp(hand,fallen?[-.36,.43,.51]:[.31,.91,.27],rest);
      }
      this.spear.position.fromArray(hand);this.spear.quaternion.setFromUnitVectors(Z,new T.Vector3(...shaft));
      for(const part of this.limbs) {
        const {sign,shoe,boot,leg,upper,fore}=part,near=sign===1;
        const hip=[sign*.121,h,0];
        const swing=sign*sin(step),lift=walk*Math.max(0,sign*cos(step));
        const ankle=[sign*(.207+.124*thrust+.205*evade),.088+.182*lift,
          sign*(.21+.21*thrust+.2*dash)+walk*.24*swing-down*.19];
        const knee=lerp(hip,ankle,.52);
        knee[2]+=.125+.17*lift+.19*low+.056*thrust+.18*down;
        knee[0]+=sign*.036;
        segment(leg,hip,knee);segment(boot,knee,ankle);
        shoe.position.fromArray(ankle);shoe.rotation.y=sign*.2;
        const shoulder=[sign*.216,h+.397,lean*.37+sign*.066];
        const palm=add(hand,shaft,near?(.636-.352*thrust+.086*pull)*(1-triumph):.69*triumph);
        if(near&&rise>0){
          palm[0]=mix(palm[0],.18,rise);palm[1]=mix(palm[1],h+.67,rise);
        }
        const elbow=lerp(shoulder,palm,.53);
        elbow[0]+=sign*(.196-.07*thrust);elbow[1]-=.122;elbow[2]-=.108;
        segment(upper,shoulder,elbow);segment(fore,elbow,palm);
      }
      const un=this.mat.uniforms;un.night.value=s.aurora*(1-.72*triumph);
      un.clock.value=t;un.flash.value=cap(p.hitFlash*4);
      if(p.charge>.15){
        this.spear.updateWorldMatrix(true,false);
        this.glint=new T.Vector3(0,0,2.37).applyMatrix4(this.spear.matrixWorld).toArray();
      }else this.glint=null;
    }
  }
  Ice.Hunter=Hunter;

  // The outer ice vanes have a blue spine. The crystal pigment is what catches
  // the second phase's changing green/violet aurora in the shared shader.
  const cobalt=0x194c90,lazuli=0x1166ad,azure=0x46bdec,pearl=0xecfaff,deep=0x0d2955;
  function birdBody(parent,mat){
    const s=new Shape(41);
    s.lathe([0,-.24,-1.76],[0,.16,.98],[
      [0,0,0],[.17,.46,.54],[.39,.76,.71],[.6,.86,.87],[.79,.8,.82],[.93,.46,.64],[1,0,0]
    ],cobalt,16,.17,.05);
    s.orb([0,.04,.31],.87,.99,.84,0x29649a,15,9,.18);
    for(let k=0;k<5;k++){
      const N=16+k;
      for(let i=0;i<N;i++){
        const a=(i+(k%2)/2)*TAU/N;
        const rad=.87-.015*k,y=.59-k*.25,reach=.70+s.rand()*.38;
        const base=[sin(a)*rad*.91,y,cos(a)*rad*.8+.09];
        const tip=[sin(a)*(rad+.29-k*.042),y-reach*.83,cos(a)*(.84+.34-k*.035)-.25];
        const c=k===0?0xb8e9ff:k===1?0x468cca:cobalt;
        s.plume(base,tip,[cos(a),0,-sin(a)],.20+s.rand()*.061,c,k<2?pearl:azure,.38,.4,1);
      }
    }
    // Forward breast shield. Alternating rows trace the keel.
    for(let k=0;k<5;k++){
      for(let i=-4;i<=4;i++){
        const q=i*.197,y=.71-k*.25+Math.abs(q)*.31;
        const r=Math.sqrt(1-q*q);
        const a=[q,y,.32+.73*r],b=[q*.78,y-.52-s.rand()*.25,.38+r*(.97-.035*k)];
        s.plume(a,b,[1,0,0],.163,k<2?0x548ed2:cobalt,k<2?0xb6e9ff:azure,.48,.36*i,1);
      }
    }
    s.gem([0,.59,1.11],[0,-.37,1.41],.218,0x62e9ff,5,1.07);
    s.mesh(parent,mat);
  }
  function birdNeck(parent,mat){
    const s=new Shape(260);
    s.lathe([0,0,0],[0,1.17,.78],[
      [0,.72,.63],[.39,.64,.69],[.76,.42,.45],[1,.35,.389]
    ],0xb8dcff,15,.13);
    for(let k=0;k<4;k++)for(let i=0;i<15;i++){
      const a=(i+.5*(k%2))*TAU/15,h=1.11-k*.232,r=.375+k*.068;
      const z=h*.69;
      const p=[sin(a)*r,h,z+r*cos(a)];
      const w=.78+s.rand()*.4;
      const q=[sin(a)*(r+.39),h-w*.68,z+(r+.23)*cos(a)-.26];
      s.plume(p,q,[cos(a),0,-sin(a)],.19+s.rand()*.045,
        k===3?0x4598c6:0x8ec3ed,k<3?white:0xb3edff,.24,.29,2);
    }
    for(const d of [-1,1]) for(let j=0;j<5;j++){
      const a=[d*.27,.82-j*.122,.76-j*.081];
      s.plume(a,[d*(1.02+.069*j),.69-j*.22,-.27-j*.075],[0,1,0],.145,cobalt,pearl,.49,.08,2);
    }
    s.mesh(parent,mat);
  }
  function birdHead(parent,mat) {
    const s=new Shape(263);
    s.orb([0,0,0],.513,.484,.643,0xe0f6ff,14,9,.17,.064);
    // Keep the beak's upper ridge and hook legible in profile as well as
    // head-on. The lower jaw sits inside the curve of the upper mandible.
    s.lathe([0,-.104,.36],[0,-.104,1.079],[
      [0,.188,.203,0x173957],[.32,.19,.174,0x112b44,0,.01],
      [.62,.137,.13,0x0d2033,0,.036],[.87,.09,.101,0x09203a,0,.101],
      [1,0,0,0x42688c,0,.224]
    ],0x0a1830,10,.23);
    s.lathe([0,-.117,.923],[0,-.526,.924],[
      [0,.093,.091],[.4,.089,.111,0x0f2543,0,.041],[.76,.043,.067,0x0c172c,0,.038],[1,0,0,0x7fcdea,0,-.042]
    ],0x132035,8,.23);
    s.lathe([0,-.255,.28],[0,-.322,.911],[
      [0,.144,.175],[.6,.121,.125],[1,.035,.024]
    ],0x08162a,9,.14);
    s.path([[0,.068,.638],[0,-.004,.819],[0,-.102,.982],[0,-.243,1.071],[0,-.466,.954]],
      [.018,.015,.008,.008,0],0x6498bd,5,.53);
    for(const d of [-1,1]){
      s.plume([d*.073,.104,.558],[d*.627,.225,.033],[0,1,0],.18,deep,0x15497d,.17);
      // Give the entire socket, iris and pupil the same outward angle.
      const first=s.positions.length;
      s.orb([0,0,0],.203,.108,.097,0x05152c,12,7,.06);
      s.orb([0,-.013,.075],.108,.073,.052,0xd37200,13,7,1.37);
      s.orb([0,-.013,.099],.083,.061,.041,0xffcc36,13,6,1.43);
      s.orb([-d*.016,-.012,.137],.024,.058,.013,0x231511,8,5);
      s.orb([.01,.016,.146],.019,.018,.014,white,6,4,1.67);
      for(let n=first;n<s.positions.length;n+=3){
        const x=s.positions[n],y=s.positions[n+1],z=s.positions[n+2];
        s.positions[n]=d*.287+cos(.55)*x+sin(.55)*z*d;
        s.positions[n+1]=y+.018+x*.207*d;
        s.positions[n+2]=.459-sin(.55)*x*d+cos(.55)*z;
      }
      s.tube([d*.065,.055,.615],[d*.498,.204,.449],.051,.091,pearl,7,.37);
      s.gem([d*.163,-.086,.596],[d*.51,-.21,.128],.057,deep,5,.19);
      s.orb([d*.127,-.078,.764],.021,.024,.044,0x05152c,7,4);
      for(let j=0;j<7;j++){
        const k=j/6;
        const a=[d*(.15+.22*k),.072+.22*k,.527-.082*k];
        const b=[d*(.83+.25*k),.37+.37*k,-.56-.6*k];
        s.plume(a,b,[0,1,0],.127,0x7cbaef,white,.53,.48,2);
      }
      for(let i=0;i<7;i++){
        const q=i/6;
        s.plume([d*.21,.016-.26*q,.44-.177*q],
          [d*(.75-.131*q),-.11-.67*q,-.16-.44*q],[0,1,0],.141,
          i===0?deep:0x74ace6,i<2?azure:white,.33,.6,1);
      }
      s.tube([d*.039,-.023,.618],[d*.186,-.104,.597],.022,.045,bronze,5,.51);
      s.gem([d*.09,.26,.456],[d*.51,.84,-.61],.112,0x49d8fa,5,.87);
      s.tube([d*.13,.26,.469],[d*.44,.68,-.31],.029,.024,gold,5,.31);
    }
    // Long, swept back crest of prismatic feathers.
    for(let i=-4;i<=4;i++){
      const u=Math.abs(i)/4;
      const a=[i*.068,.08+.035*u,.38-u*.18],b=[i*.266,1.08-u*.58-.095*(i%2)**2,-1.19-u*.4];
      s.plume(a,b,[1,0,0],.15,i%2?lazuli:0x86d5f5,pearl,.79,.35,2);
    }
    s.gem([0,.08,.605],[0,.74,-.26],.142,0x56ccff,6,.97);
    s.gem([0,.11,.624],[0,.617,-.097],.068,0xd1faff,5,1.01);
    s.mesh(parent,mat);
  }
  function innerWing(parent,d,mat){
    const s=new Shape(162);
    const a=[0,0,0],b=[d*2.02,.55,0];
    s.lathe(a,b,[[0,.36,.49],[.36,.42,.48],[.75,.29,.31],[1,.22,.26]],cobalt,10,.22);
    // Secondary flight feathers taper rearward behind the shoulder.
    for(let k=0;k<4;k++){
      const N=11+k;
      for(let j=0;j<N;j++){
        const u=(j+.25)/N;
        const x=2.19*u,y=.18+.46*sin(u*2.5);
        const root=[d*x,y+.087*k,-.2+k*.14];
        const len=(1.54+.57*u)*(1-k*.19)*(.95+s.rand()*.18);
        const tip=[d*(x+len*(.28+.44*u)),y-len*(.83+.11*sin(u*PI))+.17*k,
          root[2]-len*.85+.14*k];
        const col=[deep,0x174c90,0x3679ad,0x98cde9][k];
        s.plume(root,tip,[d,.15,.15],.25-.019*k,col,[azure,0x69dffa,0xb3efff,pearl][k],
          .74-k*.12,.33,k===0?2:1);
      }
    }
    for(let i=0;i<15;i++){
      const u=i/14;
      const a=[d*(.19+u*1.66),.21+.41*sin(2.52*u),.244];
      const b=[d*(.76+u*1.98),.51+.5*sin(2.43*u)+s.rand()*.43,-.49];
      s.plume(a,b,[0,1,0],.168,0x76aadd,pearl,.29,.3,1);
    }
    for(let i=0;i<12;i++){
      const t=i/12;
      const a=[d*(.033+1.84*t),.19+.32*t,.395];
      const b=[d*(.337+2.14*t),-.45+.61*t-s.rand()*.26,.381];
      s.plume(a,b,[d,.1,0],.172,0x95c3ec,white,.35,.35,2);
    }
    s.mesh(parent,mat);
  }
  function outerWing(parent,d,mat) {
    const s=new Shape(369);
    const roots=[[0,0,0],[d*.92,-.08,-.12],[d*2.11,.214,-.51]];
    s.path(roots,[.236,.18,.046],0x4594bd,7,.51);
    for(let i=0;i<14;i++){
      const u=i/13;
      const start=[d*(.014+u*1.35),.086+.085*u,-.02-.21*u];
      const tip=[d*(.53+u*4.12+.17*sin(u*PI)+.095*cos(i*3)), -1.53+3.03*u*u-.23*sin(u*PI),-1.94-.72*u];
      s.plume(start,tip,[d*(1-u),u+.16,.27],.24+.066*sin(PI*u),deep,i%3?0x60dfff:0xc1fbff,.95,.53,2);
      s.gem(lerp(start,tip,.28),tip,.072,i%2?0x39b0ef:0x3dcdfa,4,1);
    }
    for(let k=0;k<3;k++){
      const N=14+k;
      for(let j=0;j<N;j++){
        const u=(j+.12)/N;
        const start=[d*(1.78*u-.16),.14+.125*u,.06+.14*k-.29*u];
        const len=1-k*.245;
        const tip=[d*(.26+u*(3.51-k*.53)),(-1.44+2.44*u*u)*len+.19*k,
          start[2]-(1.42+.33*u)*len+.19*k];
        const end=k===2?pearl:blend(0x43cef4,0xb6faff,s.rand());
        s.plume(start,tip,[d*(1-u),.25+u,.26],(.231-.029*k)*(1+s.rand()*.22),
          k===2?0x5999d4:k===1?0x2664a1:0x12386b,end,.77-.16*k,.42,k===2?1:2);
      }
    }
    for(let j=0;j<9;j++){
      const u=j/9;
      s.plume([d*(u*1.48),.13,.08],[d*(1.06+u*1.854),.46+u*.63,-.54-u*.51],
        [0,1,0],.125,0x4b8ac6,white,.61,.18,2);
    }
    s.mesh(parent,mat);
  }
  function talon(parent,d,mat){
    const s=new Shape(21);
    s.lathe([0,0,0],[d*.09,-.73,-.12],[[0,.213,.231],[.4,.28,.31],[.89,.142,.158],[1,.111,.123]],deep,9,.28);
    for(let j=0;j<10;j++){
      const a=j/10*TAU;
      s.plume([.215*sin(a),-.13,.212*cos(a)],[d*.1+.19*sin(a),-.84,-.15+.16*cos(a)],
        [cos(a),0,-sin(a)],.119,cobalt,azure,.37,.22,1);
    }
    const knee=[d*.09,-.734,-.12],ankle=[d*.117,-1.255,.154];
    s.tube(knee,ankle,.124,.089,0x214779,8,.41);
    for(let i=0;i<6;i++){
      const p=lerp(knee,ankle,i/6);
      s.tube(p,add(p,[0,-.086,.051]),.128-.004*i,.115-.006*i,i%2?0x2d5681:0x468bb6,7,.54);
    }
    for(let j=-1;j<=1;j++){
      const r=[d*.117+j*.226,-1.324,.53-Math.abs(j)*.073];
      const q=add(r,[j*.081,.041,.096]),end=add(q,[j*.104,-.146,.213]);
      s.path([ankle,r,q,end],[.093,.081,.069,0],0x17335b,7,.45);
      s.gem(r,end,.043,0x58ccef,5,.93);
    }
    s.tube(ankle,add(ankle,[0,-.132,-.27]),.098,0,deep,6,.36);
    s.mesh(parent,mat);
  }
  function birdTail(parent,mat){
    const s=new Shape(56);
    for(let k=0;k<3;k++)for(let i=-5;i<=5;i++){
      const span=i/5,L=(4.63-1.84*Math.abs(span)-1.04*k)*(1+.09*cos(i*PI));
      const a=[i*.043,k*.12,0],b=[span*(1.86-.28*k),-.87+.46*k+span*span*.62,-L];
      s.plume(a,b,[1,.1,0],.196,deep,k===0?0x68efff:k===1?azure:pearl,.82-.14*k,.37,2);
    }
    for(const d of [-1,1]){
      const p=[[0,.21,0],[d*.85,-.15,-1.6],[d*1.74,.09,-2.9],[d*1.95,.6,-3.95],[d*1.66,.57,-5.33]];
      s.path(p,[.103,.08,.055,.037,0],0x4fe6ff,6,1.09);
      s.gem(p[3],p[4],.124,azure,6,1.09);
    }
    s.mesh(parent,mat);
  }
  class Bird{
    constructor(parent){
      this.root=put(parent);this.mat=palette(1.0);
      const mat=this.mat;
      this.body=put(this.root,0,1.84,0);birdBody(this.body,mat);
      this.neck=put(this.body,0,.166,.42);birdNeck(this.neck,mat);
      this.head=put(this.neck,0,1.086,.772);birdHead(this.head,mat);
      this.tail=put(this.body,0,-.027,-1.05);birdTail(this.tail,mat);
      this.sides=[];
      for(const d of [-1,1]){
        const wing=put(this.body,d*.62,.35,0);
        const edge=put(wing,d*2.02,.55,0);
        const leg=put(this.body,d*.42,-.47,.197);
        innerWing(wing,d,mat);outerWing(edge,d,mat);talon(leg,d,mat);
        this.sides.push({d,wing,edge,leg});
      }
    }
    pose(s,t,x,z,y) {
      const b=s.b,root=this.root;
      const arc=b.stroke,m=Ice.MOVES[arc?.move||b.move],shape=m.shape;
      const age=arc?(arc.stop??t)-arc.start:0,contact=age-m.wind;
      const active=arc?ease(cap(age/.38))*(1-ease(cap((t-(arc.stop??t))/.27))):0;
      // The shoulder starts the downstroke before contact, the wrist follows.
      // Use the simulation clock, including hit-stop, so skipped draws or a
      // scene loaded partway through a sweep give the same pose.
      const release=ease(cap((contact+.18)/.32)),wrist=ease(cap((contact+.12)/.34));
      const wind=active*(1-release),hit=active*release*(1-ease(cap((contact-.14)/.46)));
      const draw=active*(1-wrist),snap=active*wrist*(1-ease(cap((contact-.22)/.44)));
      const stomp=shape==='talon'?(b.seq%2?1:-1)*wind:0;
      const fan=shape==='fan',wave=shape==='wave',bloom=shape==='bloom';
      const down=Ice.stagger(b);
      const dead=b.state==='defeat'?ease(cap((1.65-s.outro)/.91)):0;
      const fall=down+(1-down)*dead;
      const shift=b.state==='shift'?sin(cap(b.age/b.duration)*PI):0;
      const fly=cap(y*1.45);
      const wingBeat=sin(b.flap+.3);
      const dive=shape==='dive'?wind*ease(cap(-contact/.25)):0;
      const pulse=sin(t*2.54);
      const recoil=(b.hurt/.26)*ease(cap((.26-b.hurt)/.064));
      root.position.set(x,y,z);root.rotation.y=PI-b.yaw;
      this.body.position.y=1.875+.055*pulse+.128*fly*wingBeat-.95*fall-.34*dead-.144*hit+.057*recoil;
      this.body.rotation.x=-.065+.097*wind+.25*dive+.15*fly+.24*fall+.08*hit-.055*recoil;
      this.body.rotation.z=.03*sin(t*1.79)+.15*dead+.02*recoil+.087*stomp;
      this.neck.rotation.set(.105+.42*hit-.22*wind+.31*fall+.28*dead+.06*sin(t*2.12)-.25*recoil,
        .11*sin(t*1.75),.046*cos(t*1.17));
      this.head.rotation.set(.15+.106*wind+.31*fall+.16*dive-.12*shift+.043*sin(t*4.01),
        .19*sin(t*1.4+.84)*(1-wind)+.35*fall,.1*cos(t*1.5)+.32*dead);
      this.tail.rotation.x=.09*wingBeat-.04-.3*wind+.11*fly-.24*fall;
      this.tail.rotation.y=.16*sin(t*1.77);
      const spread=cap(.48*fly+.63*wind+.5*shift+.14*s.aurora+.25*hit);
      const settle=1-ease(cap(t/1.25));
      const sweep=shape==='dive'?active*ease(cap((.76+contact)/.59))*(1-ease(cap((contact+.18)/.44))):0;
      const tilt=(wave?.19:bloom?.27:0)*wind-(wave?.065:0)*hit;
      const reach=fan?.17*wind-.23*hit:bloom?-.13*wind:0;
      for(const side of this.sides){
        const {d,wing,edge,leg}=side;
        wing.rotation.order='YXZ';
        wing.rotation.y=d*(.18-.18*spread+.074*pulse-.27*settle+.25*fall+.59*dead+.72*sweep+reach);
        wing.rotation.x=-.16+.107*wingBeat+.18*fly;
        wing.rotation.z=d*(.072+.073*pulse+.25*wind-.35*hit-.31*fall+.33*fly*wingBeat+.29*shift+.066*settle+tilt)-.11*stomp;
        edge.rotation.y=d*(.216-.246*spread+.069*sin(t*2.4)-.29*settle+.16*fall+.56*sweep);
        edge.rotation.z=d*(-.198-.13*snap+.078*draw+.22*fly*sin(b.flap-.85)-.14*fall+.1*pulse-.25*sweep);
        edge.rotation.x=.146*wingBeat+.128*snap;
        // Unfold the talons over the descent, before the final wingbeat.
        leg.rotation.x=.02+.92*cap(y*.51)-.05*wingBeat+.74*fall-.88*Math.max(0,d*stomp);
        leg.rotation.z=d*(.08+.06*fly+.31*fall);
      }
      const un=this.mat.uniforms;
      un.clock.value=t;un.night.value=s.aurora;un.flash.value=cap(b.hitFlash*6);
      un.magic.value=1-.74*dead;
    }
  }
  Ice.Bird=Bird;
})(window.Ice,window.THREE);
