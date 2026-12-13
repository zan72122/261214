#include <emscripten.h>
#include <emscripten/html5.h>
#include <GLES2/gl2.h>
#include <algorithm>
#include <cmath>
#include <vector>
#include <cstddef>
using namespace std;

constexpr float pi=3.14159265f;
struct V {
    float x,y,z;
    V operator+(V b)const{return {x+b.x,y+b.y,z+b.z};}
    V operator-(V b)const{return {x-b.x,y-b.y,z-b.z};}
    V operator*(float s)const{return {x*s,y*s,z*s};}
};
const V X{1,0,0},Y{0,1,0},Z{0,0,1},up{0,.8660254f,.5f},front{0,-.5f,.8660254f};
float clamp01(float a){return max(0.f,min(1.f,a));}
V unit(V a){return a*(1/sqrtf(.000001f+a.x*a.x+a.y*a.y+a.z*a.z));}
V cross(V a,V b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
V rgb(int c){return V{float(c>>16),float((c>>8)&255),float(c&255)}*(1.f/255);}
V ground(float x,float z){return X*x+front*z;}
unsigned seed=13;
float rnd(){seed=seed*1664525u+1013904223u;return (seed>>8)*(1.f/16777216);}
float range(float a,float b){return a+(b-a)*rnd();}
struct Vertex{V p,c;};
vector<Vertex> mesh;
void tri(V a,V b,V c,V color){
    mesh.push_back({a,color});mesh.push_back({b,color});mesh.push_back({c,color});
}
void quad(V a,V b,V c,V d,V color){tri(a,b,c,color);tri(a,c,d,color);}
void panel(V p,V a,V b,V c){quad(p-a-b,p+a-b,p+a+b,p-a+b,c);}
V radial(float t){return {cosf(t),sinf(t),0};}
void tube(V a,V b,float r,float s,V c,int n=9){
    V axis=unit(b-a),u=unit(cross(axis,fabsf(axis.z)<.93f?Z:Y)),v=cross(axis,u);
    V q=u;
    for(int i=1;i<=n;i++){
        float t=2*pi*i/n;
        V w=u*cosf(t)+v*sinf(t),m=(q+w)*.5f;
        quad(a+q*r,a+w*r,b+w*s,b+q*s,c*(.84f-.23f*m.x+.23f*m.y+.09f*m.z));
        tri(b,b+q*s,b+w*s,c*1.06f);
        tri(a,a+q*r,a+w*r,c*.76f);
        q=w;
    }
}
// Faceted ellipsoids with independent local axes.
void oval(V p,V a,V b,V d,V c,int n=8,int rows=4){
    V prev[25];
    for(int j=0;j<=rows;j++){
        float t=pi*(float(j)/rows-.5f),h=sinf(t),r=cosf(t);
        V last{},old{};
        for(int i=0;i<=n;i++){
            float f=2*pi*i/n;
            V q=p+b*h+(a*cosf(f)+d*sinf(f))*r;
            if(i&&j){
                float k=.87f+.19f*sinf(t-pi/(2*rows))-.16f*cosf(f-pi/n)*r+.11f*sinf(f-pi/n)*r;
                quad(old,prev[i],q,last,c*k);
            }
            old=prev[i];prev[i]=q;last=q;
        }
    }
}
void ball(V p,float r,int c){oval(p,X*r,Y*r,Z*r,rgb(c),10,6);}
void shadow(V p,float r){
    for(int i=0;i<10;i++){
        auto edge=[&](float t){return p+(X*cosf(t)+front*(.62f*sinf(t)))*r;};
        tri(p,edge(i*pi/5),edge((i+1)*pi/5),rgb(0x589e42));
    }
}
float W=10,timeNow=0;
int width,height;
GLuint prog,buf[2];
GLint aspect;
GLsizei scenery;
void upload(int i){
    glBindBuffer(GL_ARRAY_BUFFER,buf[i]);
    glBufferData(GL_ARRAY_BUFFER,mesh.size()*sizeof(Vertex),mesh.data(),i?GL_STREAM_DRAW:GL_STATIC_DRAW);
}
void draw(int i,int count){
    glBindBuffer(GL_ARRAY_BUFFER,buf[i]);
    glVertexAttribPointer(0,3,GL_FLOAT,GL_FALSE,sizeof(Vertex),nullptr);
    glVertexAttribPointer(1,3,GL_FLOAT,GL_FALSE,sizeof(Vertex),(void*)offsetof(Vertex,c));
    glDrawArrays(GL_TRIANGLES,0,count);
}
void initGL(){
    prog=glCreateProgram();
    auto shader=[](GLenum type,const char* src){
        GLuint s=glCreateShader(type);glShaderSource(s,1,&src,nullptr);glCompileShader(s);
        glAttachShader(prog,s);glDeleteShader(s);
    };
    shader(GL_VERTEX_SHADER,R"(
        attribute vec3 p;
        attribute vec3 color;
        uniform float halfWidth;
        varying lowp vec3 col;
        void main(){gl_Position=vec4(p.x/halfWidth,p.y/6.0,-p.z/64.0,1.0);col=color;}
    )");
    shader(GL_FRAGMENT_SHADER,R"(
        precision mediump float;
        varying lowp vec3 col;
        void main(){gl_FragColor=vec4(col,1.0);}
    )");
    glBindAttribLocation(prog,0,"p");glBindAttribLocation(prog,1,"color");
    glLinkProgram(prog);glUseProgram(prog);aspect=glGetUniformLocation(prog,"halfWidth");
    glGenBuffers(2,buf);glEnableVertexAttribArray(0);glEnableVertexAttribArray(1);
    glEnable(GL_DEPTH_TEST);glDepthFunc(GL_LEQUAL);
}
V mill;
void landscape(){
    mesh.clear();seed=412;
    V skyTop=rgb(0x48c7fa),skyLow=rgb(0xfff9cc);
    for(int i:{-1,1}){
        mesh.push_back({{-W,1,-55},skyLow});
        mesh.push_back({{W,6,-55},skyTop});
        mesh.push_back({{W*i,i==1?1.f:6.f,-55},i==1?skyLow:skyTop});
    }
    V sun={-.68f*W,4.82f,-48};
    for(int i=0;i<14;i++){
        V a=radial(i*pi/7);
        tube(sun+a*.85f,sun+a*1.04f,.058f,.035f,rgb(0xfff5a0),6);
    }
    ball(sun,.69f,0xffed80);
    for(float f:{-.94f,-.31f,.23f,.91f}){
        V p={W*f,range(4.4f,5.6f),-42};
        for(int i=-2;i<=2;i++)
            oval(p+X*(i*.39f),X*.64f,Y*(.52f-.13f*abs(i)),Z*.34f,rgb(0xffffff)*1.14f);
    }
    for(int j=0;j<2;j++)for(float x=-W-2;x<W+4;x+=range(3,5)){
        float h=j?range(2.3f,3.25f):range(3.1f,4.5f);
        V p{x,h,j?-27.f:-36.f};
        V a=p-X*5-Y*3,b=p+X*5-Y*3,m=p+X*.6f-Y*3+Z;
        V c=rgb(j?0x73c887:0x86bfd0);
        tri(p,a,m,c);tri(p,m,b,c*.87f);
        if(!j){
            tri(p+Z*.06f,p+(a-p)*.2f+Z*.06f,p+(m-p)*.16f+Z*.06f,rgb(0xfffdf4));
            tri(p+Z*.06f,p+(m-p)*.22f+Z*.06f,p+(b-p)*.19f+Z*.06f,rgb(0xd9f2fd));
        }
    }
    panel({0,1.18f,-16},X*W,Y*.86f,rgb(0x96d857));
    quad(ground(-W,-4),ground(W,-4),ground(W,13),ground(-W,13),rgb(0x86ca49));
    for(float x=-W;x<W+1;x+=range(.52f,1.2f)){
        float h=range(.42f,1.34f);
        V p{x,2,-10};
        tube(p,p+Y*h,.09f,.06f,rgb(0x956035));
        oval(p+Y*h,X*.51f,Y*h*.81f,Z*.49f,rgb(rnd()<.5f?0x42aa67:0x70be4e));
    }
    mill={W*.56f,1.87f,-7};
    tube(mill,mill+Y*1.98f,.85f,.56f,rgb(0xffedc6),14);
    tube(mill+Y*1.94f,mill+Y*2.79f,.8f,0,rgb(0xf04c38),14);
    panel(mill+Y*.42f+Z*.86f,X*.21f,Y*.42f,rgb(0x803f32));
    ball(mill+Y*.81f+Z*.85f,.21f,0x843c28);
    for(int i=0;i<2;i++)
        panel({0,1.64f+i*.29f,-4.7f},X*W,Y*.065f,rgb(0xffebbe));
    for(float x=-W;x<W;x+=1.34f){
        V p{x,1.36f,-4.4f};
        panel(p+Y*.36f,X*.1f,Y*.36f,rgb(0xfff6dc));
        tri(p+Y*.72f-X*.1f,p+Y*.72f+X*.1f,p+Y*.85f,rgb(0xfff6dc));
    }
    for(int i=0;i<4600;i++){
        V p=ground(range(-W,W),range(-3.95f,12));
        float s=range(.035f,.13f);
        tri(p-X*s,p+X*s,p+up*s*1.9f+X*.07f,rgb(rnd()<.5f?0xa8df51:0x69b643));
    }
    scenery=mesh.size();upload(0);mesh.clear();
}
struct Plant{float x,z,size,phase,bloom,wet;V color;};
vector<Plant> plants;
void plantGarden(){
    plants.clear();
    int colors[]={0xff4772,0xff922a,0xfff8e7,0xb085ff,0xffcf20,0xff72ba};
    for(int j=0;j<18;j++)for(float x=-W-.4f;x<W+.7f;x+=.79f){
        float z=-3.25f+j*.91f+range(-.33f,.33f);
        int k=int(20+2*sinf(x*.79f+z*.51f)+z*.58f+rnd()*1.3f)%6;
        float b=fabsf(x)>W*.78f||rnd()<.055f?1:0;
        plants.push_back({x+range(-.3f,.3f),z,range(.66f,1.18f),rnd()*6,b,b?6.f:0.f,rgb(colors[k])});
    }
}
void petal(V p,V a,V b,V c){
    V tip=p+a,mid=p+a*.65f,high=mid+Z*.075f;
    V points[]={p,mid-b,tip-b*.64f,tip+a*.1f,tip+b*.64f,mid+b};
    for(int i=0;i<6;i++)tri(points[i],points[(i+1)%6],high,c*(.87f+.052f*i));
}
void flower(const Plant& f){
    V p=ground(f.x,f.z);
    float b=f.bloom,s=f.size;
    shadow(p+up*.011f,s*(.21f+.19f*b));
    float sway=.12f*sinf(timeNow*2+f.x*.62f+f.z*.25f);
    V head=p+(up*(.31f+.69f*b)+X*sway)*s;
    V stem=head-p;
    quad(p-X*.031f,p+X*.031f,head+X*.027f,head-X*.027f,rgb(0x35863b));
    for(int i:{-1,1}){
        V a=p+stem*(i==1?.25f:.39f),d=(X*(i*.34f)+up*(.23f+i*sway))*s;
        V m=a+d*.48f+Z*.035f;
        tri(a,m-Y*.105f,a+d,rgb(0x259652));
        tri(a,m-Y*.105f,m+Y*.108f,rgb(0x3dab44));
        tri(a+d,m-Y*.105f,m+Y*.108f,rgb(0x3dab44));
        tri(a,m+Y*.108f,a+d,rgb(0x57bf38));
    }
    if(b<.2f){
        oval(head,X*.085f,up*.14f,front*.085f,rgb(0xbde63e),5,2);return;
    }
    float r=s*b*(.36f+.05f*sinf(b*pi));
    for(int i=0;i<7;i++){
        float t=i*2*pi/7+f.phase+sway;
        V a=radial(t);
        petal(head,(a+Z*(a.y*-.26f+.1f))*r,V{-a.y,a.x,0}*(r*.335f),f.color);
    }
    oval(head+Z*.108f,X*r*.4f,Y*r*.37f,Z*.095f,rgb(0xffb51c),8,3);
}
struct Drop{V start,end,side;float age,life,size;};
constexpr int countDrops=1900;
Drop drops[countDrops];
float pointerX=.5f,pointerY=.5f,lastTouch=-100,lastInput=-100;
bool held=false;
EM_BOOL mouseEvent(int type,const EmscriptenMouseEvent* e,void*){
    if(timeNow-lastTouch<.7f)return EM_TRUE;
    if(type==EMSCRIPTEN_EVENT_MOUSEUP)held=false;
    if(type==EMSCRIPTEN_EVENT_MOUSEDOWN)held=true;
    if(held||type==EMSCRIPTEN_EVENT_MOUSEUP){
        pointerX=clamp01(float(e->clientX)/width);pointerY=clamp01(float(e->clientY)/height);
        lastInput=timeNow;
    }
    return EM_TRUE;
}
EM_BOOL touchEvent(int type,const EmscriptenTouchEvent* e,void*){
    lastTouch=lastInput=timeNow;
    held=type==EMSCRIPTEN_EVENT_TOUCHSTART||type==EMSCRIPTEN_EVENT_TOUCHMOVE;
    if(held&&e->numTouches){
        pointerX=clamp01(float(e->touches[0].clientX)/width);
        pointerY=clamp01(float(e->touches[0].clientY)/height);
    }
    return EM_TRUE;
}
void water(float dt){
    static float aimX=0,aimY=-1;
    bool autoPlay=!held&&timeNow-lastInput>3;
    float tx=autoPlay?W*.81f*sinf(timeNow*.78f):(2*pointerX-1)*W;
    float ty=autoPlay?-1.64f+2.47f*sinf(timeNow*1.61f):6-12*pointerY;
    float ease=1-expf(-dt*13);
    aimX+=(tx-aimX)*ease;aimY+=(max(-5.5f,min(1.57f,ty))-aimY)*ease;
    V base{0,-6.45f,23};
    V axis=unit(V{aimX*.29f,2.6f,-1.6f});
    auto ring=[&](float a,float b,float r,float s,int color){
        tube(base+axis*a,base+axis*b,r,s,rgb(color),24);
    };
    ring(-.3f,1.35f,.37f,.37f,0x069da9);
    for(int i=0;i<5;i++)ring(.48f+i*.16f,.56f+i*.16f,.4f,.4f,0x22d5cb);
    ring(1.23f,1.52f,.48f,.49f,0xff6535);
    ring(1.52f,2.02f,.43f,.29f,0xffbd24);
    ring(1.98f,2.18f,.33f,.33f,0x146687);
    V nozzle=base+axis*2.2f;

    static bool first=true;

    for(int i=0;i<countDrops;i++){
        Drop& d=drops[i];
        d.age+=dt;
        if(first||d.age>=d.life){
            d.life=range(.42f,.67f);
            d.age=first?rnd()*d.life:d.age-d.life;
            d.start=nozzle+radial(6.28f*rnd())*range(0,.22f);
            d.side=radial(rnd()*2*pi)*range(.15f,1.6f);
            d.end=V{aimX,aimY,14}+d.side;
            // A broad opening fan waters the entire bed from the center out.
            if(i%3==0 && timeNow<4.5f){
                float reach=clamp01((timeNow-.45f)/3.4f);
                d.end={range(-W,W)*reach,-1.9f+range(-4,4)*reach,14};
            }
            d.size=range(.013f,.043f);
        }
        float t=d.age/d.life;
        if(t>=.75f&&(t-dt/d.life)<.75f){
            for(auto& f:plants){
                float dx=f.x-d.end.x,dy=-.5f*f.z-d.end.y;
                if(dx*dx+dy*dy<.92f)f.wet=7+f.phase*.4f;
            }
        }
        float u=min(1.f,t/.75f);
        V p=d.start+(d.end-d.start)*u+Y*(u*(1-u)*d.life*15);
        V direction=unit(d.end-d.start+Z*(d.start.z-d.end.z)+Y*((1-2*u)*d.life*15));
        if(t>.75f){
            float f=(t-.75f)*4;
            p=p+d.side*(.57f*f)+Y*(3.8f*f*(1-f));
            direction=Y;
        }
        V a=direction*(d.size*2.35f),b=V{-direction.y,direction.x,0}*d.size;
        quad(p-a,p+b,p+a,p-b,rgb(i%5==0?0xf3ffff:i%3==0?0x4cbefa:0x83ecff));
    }
    first=false;
    for(auto& f:plants){
        f.wet-=dt;
        f.bloom=clamp01(f.bloom+dt*(f.wet>0?1.65f:-.46f));
        flower(f);
    }
}
void animate(){
    V hub=mill+Y*1.91f+Z*1.14f;
    for(int i=0;i<4;i++){
        V a=radial(timeNow*.64f+i*pi*.5f+.3f),b={-a.y,a.x,0};
        panel(hub+a*.85f,a*.85f,b*.045f,rgb(0x90503a));
        quad(hub+a*.38f,hub+a*1.68f,hub+a*1.68f+b*.32f,hub+a*.38f+b*.14f,rgb(0xfffcdf));
        panel(hub+a*1.54f+b*.15f+Z*.01f,a*.055f,b*.15f,rgb(0xff6040));
    }
    ball(hub,.175f,0xffab24);
    for(int i=0;i<9;i++){
        float t=timeNow*.57f+i*13;
        V p{W*.88f*sinf(t*.45f),-1.36f+2.73f*sinf(t)+.2f*cosf(t*5),13};
        float flap=.5f+.43f*sinf(t*23);
        for(int k:{-1,1}){
            V wing{flap*k,.2f,1-flap};
            V color=rgb(i%2?0xff892c:0x55dfff);
            oval(p+wing*.16f+Y*.06f,wing*.18f,Y*.15f,Z*.027f,color,6,3);
            oval(p+wing*.11f-Y*.1f,wing*.13f,Y*.1f,Z*.02f,color*.9f,6,3);
        }
        tube(p-Y*.14f,p+Y*.13f,.023f,.034f,rgb(0x513856),5);
    }
}
void frame(){
    static double previous=emscripten_get_now(),start=previous;
    static int frames=0;
    static double fps=0;
    double now=emscripten_get_now();
    float dt=min(.055f,float((now-previous)*.001));previous=now;
    timeNow+=dt;
    int w=EM_ASM_INT({return window.innerWidth;});
    int h=EM_ASM_INT({return window.innerHeight;});
    if(w<1||h<1)return;
    if(width!=w||height!=h){
        width=w;height=h;W=6.f*w/h;
        float scale=min(2.0,emscripten_get_device_pixel_ratio());
        int cw=int(w*scale),ch=int(h*scale);
        emscripten_set_canvas_element_size("#canvas",cw,ch);
        glViewport(0,0,cw,ch);glUniform1f(aspect,W);
        landscape();plantGarden();
    }
    glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);
    draw(0,scenery);
    mesh.clear();animate();water(dt);
    upload(1);draw(1,mesh.size());
    frames++;
    if(now-start>=1000){fps=frames*1000./(now-start);start=now;frames=0;}
    EM_ASM({
        window.__simCount=$0;
        window.__fps=$1;
        window.__gameReady=true;
    },int(plants.size())+countDrops+9,fps);
}
int main(){
    EM_ASM({
        var canvas=Module.canvas;
        document.body.appendChild(canvas);
        document.body.style.cssText='margin:0;overflow:hidden;background:#73d6ff';
        for(var el of document.body.children)if(el!==canvas)el.style.display='none';
        canvas.style.cssText='display:block;position:fixed;inset:0;width:100vw;height:100vh;border:0;touch-action:none;user-select:none';
        canvas.oncontextmenu=function(e){e.preventDefault();};
    });
    EmscriptenWebGLContextAttributes attr;
    emscripten_webgl_init_context_attributes(&attr);
    attr.alpha=false;attr.depth=true;attr.antialias=true;attr.majorVersion=1;
    auto ctx=emscripten_webgl_create_context("#canvas",&attr);
    if(ctx<=0)return 1;
    emscripten_webgl_make_context_current(ctx);
    initGL();
    emscripten_set_mousedown_callback("#canvas",nullptr,true,mouseEvent);
    emscripten_set_mousemove_callback(EMSCRIPTEN_EVENT_TARGET_WINDOW,nullptr,true,mouseEvent);
    emscripten_set_mouseup_callback(EMSCRIPTEN_EVENT_TARGET_WINDOW,nullptr,true,mouseEvent);
    emscripten_set_touchstart_callback("#canvas",nullptr,true,touchEvent);
    emscripten_set_touchmove_callback("#canvas",nullptr,true,touchEvent);
    emscripten_set_touchend_callback("#canvas",nullptr,true,touchEvent);
    emscripten_set_touchcancel_callback("#canvas",nullptr,true,touchEvent);
    emscripten_set_main_loop(frame,0,1);
    return 0;
}
