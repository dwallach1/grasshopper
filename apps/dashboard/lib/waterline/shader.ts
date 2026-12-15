/**
 * The Waterline fragment shader. One fullscreen triangle, analytic light, no
 * render targets, no bloom pass. Units inside are CSS px; y grows upward from
 * the waterline (h > 0 is air, h < 0 is water).
 *
 * Strand uniforms (≤ 16):
 *   u_a[i] = (x, tip, core, temperature code)   temp: 0 lumen 1 neutral 2 ember 3 ember-hot 4 signal 5 none
 *   u_b[i] = (prev, cost, flags, stage)          prev/cost = -1e4 when not stored
 *     flags bits: 1 gate · 2 earnings seat · 4 locked profit · 8 clamped · 16 breathes
 *     stage: 0 none · 1 cost · 2 trail · 3 half_sold · -1 not stored
 */
export const VERTEX_SOURCE = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}
`;

export const FRAGMENT_SOURCE = `#version 300 es
precision highp float;
uniform vec2 u_res;uniform float u_dpr,u_time,u_line,u_pitch,u_p3,u_breath,u_scene;uniform int u_n,u_rn;
uniform vec4 u_a[16],u_b[16],u_r[32];
out vec4 o;
const vec3 LUMEN=vec3(.80,.88,1.),NEUTRAL=vec3(1.,.90,.74),EMBER=vec3(1.,.50,.12),HOT=vec3(1.,.36,.06),SIGNAL=vec3(1.,.10,.05),GOLD=vec3(1.,.70,.26),HAIR=vec3(.55,.62,.72);
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
vec3 tint(float t){return t<.5?LUMEN:t<1.5?NEUTRAL:t<2.5?EMBER:t<3.5?HOT:SIGNAL;}
bool bit(float f,int b){return ((int(f)>>b)&1)==1;}
float seg(vec2 q,float a,float b){float lo=min(a,b),hi=max(a,b);return length(vec2(q.x,max(max(lo-q.y,q.y-hi),0.)));}
float core(float d,float w){return smoothstep(w*.5+.8,w*.5-.2,d);}
// the filaments alone: used for the air and, mirrored, for the water
vec3 strands(vec2 p,float refl){
  vec3 c=vec3(0);
  for(int i=0;i<16;i++){
    if(i>=u_n)break;
    vec4 a=u_a[i],b=u_b[i];
    if(a.w>4.5)continue;
    vec2 q=vec2(p.x-a.x,p.y);
    float tip=a.y,w=a.z,dir=sign(tip+1e-4);
    vec3 col=tint(a.w);
    float d=seg(q,0.,tip);
    float t=clamp(q.y/(tip+dir*1e-3),0.,1.);
    // heat climbs toward the tip: a dim root, a lit end. No floodlight at the base.
    float heat=mix(.10,1.,pow(t,1.8));
    vec3 body=mix(HAIR*.55,col,t*t);
    float br=1.;
    if(bit(b.z,4))br=1.+u_breath*.14*sin(u_time*3.14159);
    c+=body*heat*(core(d,w)*1.25+.10*exp(-d*d/8.)+.008*exp(-d/14.))*br;
    float r=length(q-vec2(0,tip));
    c+=col*(smoothstep(w*.9+1.2,w*.9-.2,r)*1.7+.30*exp(-r*r/32.)*br+.015*exp(-r/18.));
    if(refl>.5)continue;
    // wake: where the tip sat at yesterday's close
    if(b.x>-9e3){
      if(abs(b.x)>abs(tip))c+=col*.07*core(seg(q,tip,b.x),.5);
      float g=length(q-vec2(0,b.x));c+=col*.20*smoothstep(.9,.25,abs(g-1.8));
    }
    // cost mark, anchored on its own thread
    if(b.y>-9e3){
      if(b.y*dir>tip*dir){float dash=step(.5,fract(q.y/3.));c+=HAIR*.04*dash*core(seg(q,tip,b.y),.5);}
      bool lk=bit(b.z,2)&&b.y<0.;
      c+=(lk?GOLD:HAIR)*.45*smoothstep(1.,.2,abs(q.y-b.y))*smoothstep(3.6,2.8,abs(q.x));
      if(lk)c+=GOLD*.30*core(seg(q,b.y,0.),.8);
    }
    // earnings gate: a small diamond above the tip
    if(bit(b.z,0)){float dd=abs(q.x)+abs(q.y-tip-12.);vec3 gc=bit(b.z,1)?GOLD:HAIR;c+=gc*(smoothstep(3.6,2.6,dd)*.9);}
    if(bit(b.z,3))c+=col*.6*smoothstep(1.,.2,abs(q.y-tip-4.))*step(abs(q.x),3.);
  }
  return c;
}
vec3 line(vec2 p){
  float dh=abs(p.y)*u_dpr;
  vec3 c=HAIR*(clamp(1.2-dh,0.,1.)*.75+.10*exp(-p.y*p.y/12.)+.02*exp(-abs(p.y)/30.));
  for(int i=0;i<16;i++){
    if(i>=u_n)break;
    vec4 a=u_a[i],b=u_b[i];
    float dx=abs(p.x-a.x),span=step(dx,u_pitch*.3),on=clamp(1.2-dh,0.,1.);
    if(b.w>1.5&&b.w<2.5)c+=GOLD*on*span*1.1;
    if(b.w>2.5)c+=GOLD*on*span*step(2.,dx)*1.1;
    if(b.w>.5&&b.w<1.5)c+=HAIR*span*clamp(1.2-abs(p.y+2.5)*u_dpr,0.,1.)*.6;
    if(a.w>2.5&&a.w<4.5)c+=tint(a.w)*.10*exp(-dx*dx/(2.*120.)-p.y*p.y/8.);
  }
  return c;
}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
  vec2 f=gl_FragCoord.xy;
  vec2 p=vec2(f.x/u_dpr,u_line-(u_res.y-f.y)/u_dpr);
  float depth=-p.y;
  vec3 c;
  if(p.y>=0.){
    float k=clamp(p.y/u_line,0.,1.);
    c=mix(vec3(.0042,.0052,.0080),vec3(.00095,.00158,.00267),pow(k,.45));
    c*=1.+.06*(vnoise(vec2(p.x*.004,p.y*.006)+u_time*.01)-.5);
    c+=strands(p,0.);
  }else{
    float k=clamp(depth/max(u_scene-u_line,1.),0.,1.);
    c=mix(vec3(.0030,.0038,.0060),vec3(.00095,.00158,.00267),pow(k,.5));
    float n=vnoise(vec2(p.x*.05,depth*.22-u_time*.15))-.5;
    vec2 m=vec2(p.x+n*1.5*(.4+k),depth*1.02);
    float band=.80+.20*sin(depth*.9+n*5.);
    c+=strands(m,1.)*.30*exp(-depth/34.)*band+strands(p,0.);
    for(int j=0;j<32;j++){
      if(j>=u_rn)break;
      vec4 r=u_r[j];float age=u_time-r.y;if(age<0.||age>1.2)continue;
      float e=1.-exp(-age*4.),rad=r.w*e,d=length(vec2(p.x-r.x,depth*4.))-rad;
      c+=(r.z>0.?LUMEN:EMBER)*.35*(1.-age/1.2)*exp(-d*d/4.);
    }
  }
  c+=line(p);
  float ex=f.x/u_res.x;c=mix(vec3(.00095,.00158,.00267),c,smoothstep(0.,.06,ex)*smoothstep(1.,.94,ex));
  float L=dot(c,vec3(.2126,.7152,.0722));
  c*= (L/(1.+L*.85))/max(L,1e-5);
  c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),smoothstep(.75,1.2,L)*.35);
  if(u_p3>.5){c=mat3(.8225,.0332,.0171,.1774,.9669,.0724,0.,0.,.9108)*c;float l=dot(c,vec3(.2289,.6917,.0793));c=max(mix(vec3(l),c,1.10),0.);}
  c=srgb(clamp(c,0.,1.));
  float ign=fract(52.9829189*fract(dot(f,vec2(.06711056,.00583715))));
  float ign2=fract(52.9829189*fract(dot(f+vec2(5.3,1.7),vec2(.06711056,.00583715))));
  c+=(ign+ign2-1.)/255.;
  o=vec4(c,1.);
}
`;
