/**
 * GLSL ES 1.00 (WebGL1-safe) branch for GPU style 11 `edge` (ADR-024): line-art ASCII driven by a
 * Sobel operator on the scene luminance, instead of mapping luminance to a glyph ramp.
 * Reuses only existing uniforms/helpers of `ASCII_POST_FRAG` (`u_edgeAtlas`, `u_edgeThreshold`,
 * `sampleLum` from stylizeStyles.ts): no new programs, FBOs or uniforms, no loops. It writes
 * `glyphMask`/`charColor`/`cellBg` and lets the shared composition line build `finalCol`, so the
 * transparent-background variant (ADR-011) works unchanged.
 */
export const EDGE_STYLE_BRANCHES = `
} else if (uRenderStyle == 11) {
vec2 eS=u_cell/u_resolution,eC=baseCenter/u_resolution+gOff;
float eTL=sampleLum(eC+vec2(-eS.x,eS.y)),eT=sampleLum(eC+vec2(0.0,eS.y)),eTR=sampleLum(eC+eS),eL=sampleLum(eC+vec2(-eS.x,0.0)),eR=sampleLum(eC+vec2(eS.x,0.0)),eBL=sampleLum(eC-eS),eB=sampleLum(eC+vec2(0.0,-eS.y)),eBR=sampleLum(eC+vec2(eS.x,-eS.y));
float eGx=-eTL-2.0*eL-eBL+eTR+2.0*eR+eBR,eGy=-eTL-2.0*eT-eTR+eBL+2.0*eB+eBR;
float eMag=length(vec2(eGx,eGy)),eTh=max(u_edgeThreshold,0.05);
float eCov=smoothstep(eTh*0.6,eTh*1.4,eMag),eStr=clamp(eMag/(eTh*3.0),0.0,1.0);
float eAng=abs(atan(eGy,eGx+step(eMag,0.00001)));
float eIdx=(eAng<0.39||eAng>2.75)?0.0:(eAng>1.18&&eAng<1.96)?1.0:((eGx*eGy)>0.0?2.0:3.0);
glyphMask=texture2D(u_edgeAtlas,vec2((eIdx+localUV.x)/4.0,1.0-localUV.y)).r*eCov;
vec3 eBase=(u_colorMode==0)?mapPalette(clamp(0.45+0.55*eStr,0.0,1.0),srcRgb):baseColor;
charColor=eBase*(0.55+0.65*eStr);
cellBg=(u_ansiBg>0.5)?baseColor*shapedLum*0.18:vec3(0.0);
bgGlow=vec3(0.0);`;
