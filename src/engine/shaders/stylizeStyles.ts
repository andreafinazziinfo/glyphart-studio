/**
 * GLSL ES 1.00 (WebGL1-safe) helpers and branches for GPU styles 5..10 (ADR-017).
 * Reuses only existing uniforms in `ASCII_POST_FRAG` (no new programs/FBOs/uniforms).
 * Compact GLSL formatting keeps entry bundle overhead well under budget.
 */
export const STYLIZE_STYLE_HELPERS = `
float sampleLum(vec2 uv){return getLum(texture2D(u_sceneTex,clamp(uv,0.0,1.0)).rgb);}
float stylizeNoise(vec2 p){
vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);
return mix(mix(hash12(i),hash12(i+vec2(1.0,0.0)),u.x),mix(hash12(i+vec2(0.0,1.0)),hash12(i+vec2(1.0,1.0)),u.x),u.y);
}
vec4 stylizeGrade(vec3 rgb){
float l=getLum(rgb),adj=clamp((l-0.5)*u_contrast+0.5+u_brightness,0.0,1.0);
if(u_invert>0.5)adj=1.0-adj;
if(u_colorMode==0){float m=(u_invert>0.5)?1.0:smoothstep(0.008,0.10,l);return vec4(mapPalette(adj,rgb)*m,adj);}
vec3 c=clamp((rgb-0.5)*u_contrast+0.5+u_brightness,0.0,1.0);
if(u_invert>0.5)c=1.0-c;
return vec4(c,adj);
}
`;

export const STYLIZE_STYLE_BRANCHES = `
} else if (uRenderStyle == 5) {
vec4 nG=stylizeGrade(sampleSceneRGB(clamp(v_uv+gOff,0.0,1.0)));
finalCol=clamp(nG.rgb+nG.rgb*nG.a*u_glow*0.22+tintedBloom,0.0,1.0);
glyphMask=0.0;useDirectFinal=true;
} else if (uRenderStyle == 6) {
vec2 ct=v_uv-0.5;vec2 cUV=ct*(1.0+dot(ct,ct)*0.24)+0.5;
float inB=step(0.0,cUV.x)*step(cUV.x,1.0)*step(0.0,cUV.y)*step(cUV.y,1.0);
float vw=sin(cUV.y*42.0+u_time*3.2)*0.0014+smoothstep(0.94,1.0,sin(cUV.y*7.5-u_time*1.9))*0.0075*(0.4+u_glitch);
vec2 vUV=clamp(cUV+vec2(vw+gOff.x,0.0),0.0,1.0);
float co=0.0028+u_rgbSplit*0.008;
vec4 cG=stylizeGrade(vec3(texture2D(u_sceneTex,clamp(vUV+vec2(co,0.0),0.0,1.0)).r,texture2D(u_sceneTex,vUV).g,texture2D(u_sceneTex,clamp(vUV-vec2(co,0.0),0.0,1.0)).b));
float tr=mod(floor(px.x),3.0);
vec3 ph=(tr<0.5)?vec3(1.22,0.8,0.8):(tr<1.5)?vec3(0.8,1.22,0.8):vec3(0.8,0.8,1.22);
float cSc=0.84+0.16*sin(px.y*2.1);
float tn=(hash12(vec2(floor(px.y*0.5),floor(u_time*24.0)))-0.5)*0.05*(0.35+u_glitch);
vec3 cBl=texture2D(u_bloomTex,vUV).rgb;float cBlL=getLum(cBl);
vec3 cTB=(u_colorMode==0)?mapPalette(clamp(cBlL*1.4,0.0,1.0),cBl)*cBlL*(0.35+u_bloom*1.1):cBl*(0.30+u_bloom);
finalCol=clamp((cG.rgb*ph*cSc+cTB+vec3(max(tn,0.0))*cG.a)*inB,0.0,1.0);
glyphMask=0.0;useDirectFinal=true;
} else if (uRenderStyle == 7) {
float gs=max(4.0,96.0/max(u_cell.x,4.0));
vec2 gP=v_uv*vec2(gs,gs*(u_resolution.y/max(u_resolution.x,1.0)));
vec2 gT=vec2(u_time*0.22,-u_time*0.17);
float n0=stylizeNoise(gP+gT),nx=stylizeNoise(gP+gT+vec2(0.08,0.0))-n0,ny=stylizeNoise(gP+gT+vec2(0.0,0.08))-n0;
vec2 rDir=vec2(nx*2.8+sin(v_uv.x*gs*3.14159+n0*2.4)*0.14,ny*2.8);
float dp=0.012+u_rgbSplit*0.022;
vec2 uG=clamp(v_uv+gOff+rDir*dp,0.0,1.0);
vec4 gG=stylizeGrade(vec3(texture2D(u_sceneTex,clamp(v_uv+gOff+rDir*(dp*1.25),0.0,1.0)).r,texture2D(u_sceneTex,uG).g,texture2D(u_sceneTex,clamp(v_uv+gOff+rDir*(dp*0.75),0.0,1.0)).b));
vec3 fr=texture2D(u_bloomTex,uG).rgb;float frL=getLum(fr);
vec3 frT=(u_colorMode==0)?mapPalette(clamp(frL*1.35,0.0,1.0),fr)*frL:fr;
float sp=max(dot(normalize(vec3(rDir*4.5,1.0)),normalize(vec3(0.42,0.58,0.70))),0.0);
float sp2=sp*sp,sp4=sp2*sp2;
float spec=sp4*sp4*(0.28+0.55*u_glow)*smoothstep(0.04,0.35,gG.a+frL);
vec3 rim=mix(u_c2,u_c3,0.55)*clamp(length(rDir)*3.2,0.0,1.0)*smoothstep(0.03,0.25,gG.a)*0.32;
finalCol=clamp(gG.rgb*0.94+frT*(0.25+u_bloom*0.95)+rim+vec3(spec),0.0,1.0);
glyphMask=0.0;useDirectFinal=true;
} else if (uRenderStyle == 8) {
vec2 tx=max(vec2(1.0),u_cell*0.18)/u_resolution,cU=clamp(v_uv+gOff,0.0,1.0);
float cL=sampleLum(cU),tl=sampleLum(cU+vec2(-tx.x,tx.y)),t=sampleLum(cU+vec2(0.0,tx.y)),tr=sampleLum(cU+tx),l=sampleLum(cU+vec2(-tx.x,0.0)),r=sampleLum(cU+vec2(tx.x,0.0)),bl=sampleLum(cU-tx),b=sampleLum(cU+vec2(0.0,-tx.y)),br=sampleLum(cU+vec2(tx.x,-tx.y));
float gx=-tl-2.0*l-bl+tr+2.0*r+br,gy=-tl-2.0*t-tr+bl+2.0*b+br;
float th=max(0.06,u_edgeThreshold*0.85),sLine=smoothstep(th*0.55,th*1.45,length(vec2(gx,gy)));
float aC=clamp((cL-0.5)*u_contrast+0.5+u_brightness,0.0,1.0);if(u_invert>0.5)aC=1.0-aC;
float fB=fract(aC*clamp(floor(56.0/max(u_cell.x,5.0)),4.0,11.0));
float iLine=(1.0-smoothstep(0.035,0.11,min(fB,1.0-fB)))*smoothstep(0.03,0.12,cL);
float iCov=clamp(max(sLine,iLine*0.88),0.0,1.0);
vec3 cS=sampleSceneRGB(cU);
vec3 iCol=(u_colorMode==0)?mix(u_c1,u_c3,clamp(aC*0.85+sLine*0.35,0.0,1.0)):clamp(cS/max(cL,0.12)*(0.55+0.65*aC),0.0,1.0);
vec3 pBg=(u_ansiBg>0.5)?u_c0*0.32:vec3(0.0);
glyphMask=iCov;finalCol=clamp(pBg*(1.0-iCov*0.7)+iCol*iCov+tintedBloom*0.65,0.0,1.0);useDirectFinal=true;
} else if (uRenderStyle == 9) {
vec2 rU=clamp(v_uv+gOff,0.0,1.0),mr=vec2(2.6,-1.8)*(1.0+u_rgbSplit*2.5)/u_resolution;
vec3 rA=texture2D(u_sceneTex,clamp(rU-mr,0.0,1.0)).rgb,rB=texture2D(u_sceneTex,clamp(rU+mr,0.0,1.0)).rgb;
float lA=clamp((getLum(rA)-0.5)*u_contrast+0.5+u_brightness,0.0,1.0),lB=clamp((getLum(rB)-0.5)*u_contrast+0.5+u_brightness,0.0,1.0);
if(u_invert>0.5){lA=1.0-lA;lB=1.0-lB;}
float gPx=max(1.0,floor(u_cell.x*0.18));
float gA=hash12(floor(px/gPx)+vec2(11.3,7.1)),gB=hash12(floor(px/gPx)+vec2(37.7,19.9));
float i1=smoothstep(gA*0.85,gA*0.85+0.16,lA)*step(0.02,lA);
float i2=smoothstep(gB*0.82,gB*0.82+0.18,clamp(lB*1.15-0.22,0.0,1.0))*step(0.02,lB);
float pTx=0.90+0.10*stylizeNoise(px*0.12);
vec3 cI1=(u_colorMode==0)?mix(u_c1,u_c2,0.45):clamp(rA*1.15,0.0,1.0);
vec3 cI2=(u_colorMode==0)?u_c3:clamp(rB.gbr*0.35+rB*0.85,0.0,1.0);
vec3 prC=(cI1*i1+cI2*i2*0.88-cI1*cI2*(i1*i2)*0.22)*pTx;
vec3 rBg=(u_ansiBg>0.5)?u_c0*0.25*pTx:vec3(0.0);
glyphMask=clamp(max(i1,i2),0.0,1.0);finalCol=clamp(rBg+prC+tintedBloom*0.55,0.0,1.0);useDirectFinal=true;
} else if (uRenderStyle == 10) {
float sS=max(2.0,floor(u_cell.x*0.45+0.5));
vec2 sC=floor(px/sS),sL=fract(px/sS),sU=clamp((sC+0.5)*sS/u_resolution+gOff,0.0,1.0);
vec3 sSrc=sampleSceneRGB(sU);float sR=getLum(sSrc),sA=clamp((sR-0.5)*u_contrast+0.5+u_brightness,0.0,1.0);
if(u_invert>0.5)sA=1.0-sA;
vec2 dCtr=vec2(0.5)+(vec2(hash12(sC+vec2(3.1,17.7)),hash12(sC+vec2(41.3,9.2)))-0.5)*0.42;
float bA=fract(bayer4(sC)*0.55+hash12(sC+vec2(13.7,29.3))*0.45);
float dOn=smoothstep(bA-0.06,bA+0.06,sA)*step(0.018,sR+u_invert);
float rad=mix(0.24,0.46,sA),aaD=0.85/sS;
float dM=smoothstep(rad+aaD,rad-aaD,length(sL-dCtr))*dOn;
vec3 stC=(u_colorMode==0)?mapPalette(sA,sSrc):clamp(sSrc/max(sR,0.08)*(0.45+0.75*sA),0.0,1.0);
vec3 stB=(u_ansiBg>0.5)?stC*sA*0.22:vec3(0.0);
glyphMask=dM;finalCol=clamp(stB+stC*dM*(0.55+0.70*sA)+stC*sA*u_glow*0.22+tintedBloom*0.7,0.0,1.0);useDirectFinal=true;`;
