/**
 * GLSL ES 1.00 natural scenes (u_scene 9..11, ADR-020). 0 new uniforms/FBOs/programs.
 * Single source of truth shared by the Studio engine (`src/engine/shaders/naturalScenes.ts` re-exports it)
 * and the standalone player (ADR-XXX, TD-061). The strings must stay byte-identical: the Studio golden frames
 * and `SCENE_FRAG` depend on them. Expects `rot2`, `hash21` and the uniforms `u_resolution`, `u_time`,
 * `u_mouse`, `u_orbit`, `u_audio`, `u_intensity`, `u_scale` from the host shader.
 */
export const NATURAL_SCENE_HELPERS: string = `
float natNoise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);return mix(mix(hash21(i),hash21(i+vec2(1.0,0.0)),u.x),mix(hash21(i+vec2(0.0,1.0)),hash21(i+vec2(1.0,1.0)),u.x),u.y);}
float natFbm(vec2 p){float v=0.0,a=0.5;mat2 m=mat2(0.8,-0.6,0.6,0.8);for(int i=0;i<4;i++){v+=a*natNoise(p);p=m*p*2.0+vec2(17.0,9.0);a*=0.5;}return v;}
float natDither(vec2 p){return (hash21(p)-0.5)/255.0;}
vec2 natUv(vec2 u){return (u-0.5)*vec2(u_resolution.x/max(u_resolution.y,1.0),1.0);}
vec3 natTone(vec3 c){return max(c/(1.0+c*0.2)+natDither(gl_FragCoord.xy),0.0);}
vec3 natSparks(vec2 p,float t,vec2 dr,float an,float th,vec3 a,vec3 b){
vec3 s=vec3(0.0);
for(int l=0;l<2;l++){
float fl=float(l)+1.0;vec2 ep=p*(7.0*fl)-dr*fl,id=floor(ep),f=fract(ep)-0.5;float r=hash21(id+fl*23.0);
if(r>th){vec2 df=f-vec2(sin(t*2.4+r*19.0),cos(t*2.0+r*13.0))*0.25;float d=length(vec2(df.x*an,df.y));s+=mix(a,b,fract(r*9.0))*exp(-(d*d)*64.0)*(0.55+0.45*sin(t*6.0+r*37.0));}
}return s;}
float natCaust(vec2 p,float t){
vec2 n=floor(p),f=fract(p);float d1=8.0,d2=8.0;
for(int y=-1;y<=1;y++){for(int x=-1;x<=1;x++){
vec2 g=vec2(float(x),float(y)),o=0.5+0.4*sin(t+6.28*vec2(hash21(n+g),hash21(n+g+vec2(17.0,9.0)))),r=g+o-f;
float d=dot(r,r);if(d<d1){d2=d1;d1=d;}else if(d<d2){d2=d;}
}}return 1.0-smoothstep(0.0,0.35,sqrt(d2)-sqrt(d1));}
vec2 natCurl(vec2 p,float t){
vec2 v=vec2(0.0);float a=0.5,f=1.4;mat2 r=mat2(0.8,-0.6,0.6,0.8);
for(int i=0;i<4;i++){float fi=float(i);vec2 q=p*f+vec2(-t*(0.55+0.2*fi)+fi*2.0,t*(0.25-0.1*fi)+fi*1.7);v+=vec2(-sin(q.x)*sin(q.y),-cos(q.x)*cos(q.y))*a;p=r*p;f*=1.6;a*=0.55;}
return v;}
vec3 renderFireEmbers(vec2 uv,float t){
float sc=max(u_scale,0.35),amp=max(u_intensity,0.2),b=u_audio.x,w=(u_mouse.x-0.5)*1.4+u_orbit.x*0.35;
vec2 p=natUv(uv),fp=vec2(p.x-w*uv.y*0.6,uv.y)*vec2(2.6,2.0)*sc;
vec2 q=vec2(natFbm(fp-vec2(0.0,t*1.3)),natFbm(fp*1.25+vec2(4.0,1.7-t*1.8)));
float n=natFbm(fp*1.35+(q-0.5)*2.0*amp+vec2(w*0.4,-t*2.4));
float flr=1.0+b*0.55+(u_mouse.y-0.5)*0.2,shp=(1.0-uv.y*0.9)*(1.0-smoothstep(0.2,1.2,abs(p.x-w*uv.y*0.45)/(0.85+0.35*(1.0-uv.y))));
float h=clamp((shp*1.2+(n-0.35)*amp)*flr,0.0,1.4),k=clamp(h*h*0.85+smoothstep(0.35,0.9,n)*(1.0-uv.y*0.8)*0.45*flr,0.0,1.35);
vec3 c=vec3(smoothstep(0.05,0.5,k),smoothstep(0.3,0.9,k),smoothstep(0.65,1.25,k))+vec3(0.03,0.005,0.01);
c+=natSparks(p*sc+vec2(sin(uv.y*6.0+t*1.8)*0.04,0.0),t,vec2(w*2.2,t*1.6*(1.0+b*0.7)),1.0,0.65,vec3(1.0,0.35,0.05),vec3(1.0,0.9,0.6))*(0.65+0.55*smoothstep(0.0,0.45,uv.y))*(1.0+b*0.85);
return natTone(c);}
vec3 renderWaterCaustics(vec2 uv,float t){
float sc=max(u_scale,0.35),amp=max(u_intensity,0.2),mid=u_audio.y;
vec2 p=natUv(uv),md=p-natUv(u_mouse),q=rot2(u_orbit.x*0.35)*p*3.4*sc;
float a1=q.x*1.7+q.y*0.9+t*1.3,a2=q.x*1.1-q.y*2.0-t*1.1,mr=length(md),att=exp(-mr*3.2),rip=sin(mr*26.0-t*4.5)*att*(0.55+mid);
vec2 gW=vec2(cos(a1)*1.7-sin(a2),cos(a1)*0.9+sin(a2)*2.0)*0.18*amp+(md/max(mr,0.001))*cos(mr*26.0-t*4.5)*att*(0.35+mid*0.7);
float c1=natCaust(q+gW*0.8+vec2(t*0.18,-t*0.14),t+mid*0.8),c2=natCaust(rot2(0.6)*q*1.45-gW*0.6+vec2(-t*0.15,t*0.2),t*0.8+2.0),ca=clamp(c1*0.7+c2*0.6+c1*c2*0.65,0.0,1.4);
vec3 N=normalize(vec3(-gW,1.0)),V=normalize(vec3(p*0.45,1.0)),L=normalize(vec3(-0.45,0.7,0.6));
float fr=1.0-max(dot(N,V),0.0),sp=max(dot(N,normalize(L+V)),0.0),sp2=sp*sp,sp4=sp2*sp2,dp=clamp(0.45+0.25*sin(a1)+0.2*cos(a2)+0.18*rip-uv.y*0.15,0.0,1.0);
vec3 c=mix(vec3(0.02,0.1,0.26),vec3(0.04,0.35,0.58),dp)+vec3(0.08,0.6,0.76)*ca*(0.55+0.25*amp)+vec3(0.45,0.95,1.0)*(ca*ca*(0.65+mid*0.55+u_audio.x*0.25)+max(rip,0.0)*0.35);
return natTone(c+vec3(0.25,0.75,0.95)*fr*fr*fr*0.85+vec3(0.9,0.98,1.0)*sp4*sp4*sp2*1.25);}
vec3 renderWindFlow(vec2 uv,float t){
float sc=max(u_scale,0.35),amp=max(u_intensity,0.2),g=1.0+u_audio.z*0.85+u_audio.x*0.55,tw=t*g;
vec2 p=natUv(uv),md=p-natUv(u_mouse);float vm=exp(-dot(md,md)*4.8);
vec2 vor=vec2(-md.y,md.x)*vm*2.2,q=rot2(u_orbit.x*0.35)*p*2.1*sc,vel=vec2(0.0);
for(int i=0;i<3;i++){vel=vec2(0.65+0.25*g,0.0)+natCurl(q,tw)*amp+vor;q+=vel*0.2;}
float env=0.55+0.45*natFbm(q*1.1-vec2(tw*0.55,0.0)),spd=clamp(length(vel)*0.55,0.2,1.6);
vec3 c=mix(vec3(0.02,0.06,0.14),vec3(0.08,0.2,0.35),env)*0.85+vec3(0.25,0.75,0.95)*vm*0.45;
for(int j=0;j<3;j++){float fj=float(j),r=1.0-abs(sin(q.y*(4.2+fj*3.8)+q.x*(0.7-fj*0.5)-tw*(1.2+fj*0.45)+fj*1.4)),r2=r*r;c+=mix(vec3(0.2,0.78,0.92),vec3(0.9,0.98,1.0),fj*0.5)*r2*r*(j>0?r:1.0)*(0.75+0.3*spd+fj*u_audio.z*0.3)*env;}
return natTone(c+natSparks((p+vor*0.2)*sc+vec2(0.0,sin(p.x*2.4+tw)*0.05),tw,vec2(tw*1.35,0.0),0.5,0.68,vec3(0.45,0.9,1.0),vec3(0.95,0.98,1.0))*(1.0+u_audio.z));}
`;

export const NATURAL_SCENE_BRANCHES: string = `
    else if (u_scene == 9) col = renderFireEmbers(uv, u_time);
    else if (u_scene == 10) col = renderWaterCaustics(uv, u_time);
    else if (u_scene == 11) col = renderWindFlow(uv, u_time);`;
