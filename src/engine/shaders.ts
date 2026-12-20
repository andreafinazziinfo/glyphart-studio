/**
 * Modular WebGL1-safe GLSL Shaders for GlyphArt Studio ("Category Leader Pack"):
 *  - VERT_SHADER: Fullscreen quad (exports v_uv and Shadertoy-friendly vUv)
 *  - FLUID_STEP_FRAG: Ping-pong fluid advection + cursor/audio splats
 *  - SCENE_FRAG: 12 unified sources + No-Code UV Modifiers (Wave Warp, Kaleidoscope, Twist, Mirror)
 *                + Humanoid Pose controls + GPU 3D Particle Overlay
 *  - LAYER_COMPOSITE_FRAG: Multi-Layer Compositor (Normal, Add, Screen, Difference, Luma Mask)
 *  - TRAILS_BLEND_FRAG: Motion Trails / Afterimage + Temporal Anti-Flicker FBO Feedback
 *  - BLOOM_BLUR_FRAG: Separable 9-tap Gaussian Bloom Pass (Threshold + H/V Blur)
 *  - ASCII_POST_FRAG: Multi-Style GPU Renderer (ASCII HD 64, Halftone Dots, Pixel/Mosaic,
 *                     Atkinson Dither, Braille 2x4 Matrix) + Sobel Edge + RGB Split + Glitch
 *                     + ANSI Dual-Color + Unreal Bloom + CRT + Vignette + Split-View
 *  - ASCII_POST_ALPHA_FRAG: transparent-background variant of ASCII_POST_FRAG (exports, ADR-011)
 *  - buildCustomGlslFragmentShader: Shadertoy-compatible Live GLSL wrapper with exact lineOffset
 */

import { NATURAL_SCENE_BRANCHES, NATURAL_SCENE_HELPERS } from './shaders/naturalScenes';
import { EDGE_STYLE_BRANCHES } from './shaders/edgeStyle';
import { STYLIZE_STYLE_BRANCHES, STYLIZE_STYLE_HELPERS } from './shaders/stylizeStyles';

export const VERT_SHADER = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  varying vec2 vUv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    vUv = v_uv;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

export const FLUID_STEP_FRAG = `
  precision highp float;

  varying vec2 v_uv;
  uniform sampler2D u_prev;
  uniform vec2 u_resolution;
  uniform float u_time;
  uniform vec2 u_mouse;
  uniform vec2 u_mouseVel;
  uniform float u_intensity;
  uniform float u_scale;
  uniform vec3 u_audio;

  vec2 curlField(vec2 p, float t) {
    float s = 3.2 * u_scale;
    float boost = 1.0 + u_audio.x * 1.1;
    float a = sin(p.y * s + t * 0.9) + 0.5 * cos(p.x * s * 1.3 - t * 0.6);
    float b = cos(p.x * s - t * 0.8) + 0.5 * sin(p.y * s * 1.4 + t * 0.7);
    return vec2(a, b) * 0.0042 * u_intensity * boost;
  }

  void main() {
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 vel = curlField(v_uv * vec2(aspect, 1.0), u_time);

    vec2 mDelta = (v_uv - u_mouse) * vec2(aspect, 1.0);
    float mDistSq = dot(mDelta, mDelta);
    vel += u_mouseVel * exp(-mDistSq * 18.0) * 0.55;

    vec2 prevUV = clamp(v_uv - vel, vec2(0.002), vec2(0.998));
    vec2 px = 1.0 / max(u_resolution, vec2(1.0));

    vec3 c  = texture2D(u_prev, prevUV).rgb * 0.64;
    c += texture2D(u_prev, prevUV + vec2( px.x, 0.0)).rgb * 0.09;
    c += texture2D(u_prev, prevUV + vec2(-px.x, 0.0)).rgb * 0.09;
    c += texture2D(u_prev, prevUV + vec2(0.0,  px.y)).rgb * 0.09;
    c += texture2D(u_prev, prevUV + vec2(0.0, -px.y)).rgb * 0.09;
    c *= 0.976;

    vec2 e1 = vec2(0.5 + 0.30 * cos(u_time * 0.75), 0.5 + 0.24 * sin(u_time * 1.15));
    vec2 e2 = vec2(0.5 + 0.28 * sin(u_time * 0.62 + 2.1), 0.5 + 0.28 * cos(u_time * 0.92));

    vec2 d1 = (v_uv - e1) * vec2(aspect, 1.0);
    vec2 d2 = (v_uv - e2) * vec2(aspect, 1.0);
    float audioPulse = 1.0 + u_audio.x * 1.4 + u_audio.y * 0.6;
    float splat1 = exp(-dot(d1, d1) * (36.0 / max(u_scale, 0.4)));
    float splat2 = exp(-dot(d2, d2) * (42.0 / max(u_scale, 0.4)));

    c += vec3(0.22, 0.72, 1.0) * splat1 * 0.16 * u_intensity * audioPulse;
    c += vec3(0.70, 0.28, 1.0) * splat2 * 0.16 * u_intensity * audioPulse;

    float speedMag = clamp(length(u_mouseVel) * 28.0, 0.0, 1.5);
    float mouseSplat = exp(-mDistSq * 55.0) * (0.09 + speedMag * 0.35);
    c += mix(vec3(0.25, 0.80, 1.0), vec3(1.0), clamp(speedMag, 0.0, 1.0)) * mouseSplat;

    gl_FragColor = vec4(clamp(c, 0.0, 1.4), 1.0);
  }
`;

export const SCENE_FRAG = `
  precision highp float;

  varying vec2 v_uv;
  uniform vec2 u_resolution;
  uniform float u_time;
  uniform vec2 u_mouse;
  uniform vec2 u_orbit;
  uniform vec3 u_audio;
  uniform int u_scene;
  uniform float u_intensity;
  uniform float u_scale;
  uniform sampler2D u_fluidTex;
  uniform sampler2D u_mediaTex;
  uniform vec2 u_mediaSize;
  uniform float u_hasMedia;

  // No-Code Geometry Modifiers
  uniform float u_waveWarp;
  uniform float u_kaleidoscope;
  uniform float u_twist;
  uniform float u_mirrorX;
  uniform float u_mirrorY;
  uniform float u_particles;

  // Humanoid Pose Uniforms: (headYaw, armsRaise, torsoTwist, haloSpeed)
  uniform vec4 u_pose;

  mat2 rot2(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, -s, s, c);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
    vec3 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
    return length(pa - ba * h) - r;
  }

  float sdEllipsoid(vec3 p, vec3 r) {
    float k0 = length(p / r);
    float k1 = length(p / (r * r));
    return k0 * (k0 - 1.0) / max(k1, 0.0001);
  }

  // Apply No-Code Visual Modifiers to UV space
  vec2 applyModifiers(vec2 uv, float t) {
    vec2 p = uv - 0.5;
    if (u_mirrorX > 0.5) p.x = abs(p.x);
    if (u_mirrorY > 0.5) p.y = abs(p.y);

    if (abs(u_twist) > 0.01) {
      float r = length(p);
      p = rot2(r * u_twist * 3.2) * p;
    }

    if (u_kaleidoscope >= 2.0) {
      float seg = floor(u_kaleidoscope);
      float ang = atan(p.y, p.x);
      float rad = length(p);
      float slice = 6.2831853 / seg;
      ang = mod(ang + 6.2831853, slice);
      ang = abs(ang - slice * 0.5);
      p = vec2(cos(ang), sin(ang)) * rad;
    }

    if (u_waveWarp > 0.005) {
      float amp = u_waveWarp * 0.075;
      p.x += sin(p.y * 14.0 + t * 2.1) * amp;
      p.y += cos(p.x * 14.0 - t * 1.7) * amp;
    }

    return p + 0.5;
  }

  // GPU 3D Cosmic Particle Overlay
  vec3 renderParticles(vec2 uv, float t) {
    if (u_particles < 0.01) return vec3(0.0);
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    vec3 acc = vec3(0.0);

    for (int layer = 0; layer < 2; layer++) {
      float fl = float(layer) + 1.0;
      vec2 gp = p * (6.5 * fl) + vec2(t * 0.22 * fl, -t * 0.35 * fl);
      vec2 id = floor(gp);
      vec2 f = fract(gp) - 0.5;
      float rnd = hash21(id + fl * 19.3);
      if (rnd > 0.72) {
        vec2 offset = vec2(sin(t * (1.2 + rnd) + rnd * 12.0), cos(t * (1.0 + rnd) + rnd * 9.0)) * 0.28;
        float d = length(f - offset);
        float twinkle = 0.55 + 0.45 * sin(t * 4.5 + rnd * 31.0);
        float spark = exp(-(d * d) * 65.0) * twinkle;
        vec3 col = mix(vec3(0.28, 0.80, 1.0), vec3(0.75, 0.38, 1.0), fract(rnd * 7.3));
        acc += col * spark * (1.0 + u_audio.z * 0.9);
      }
    }
    return acc * u_particles * 0.95;
  }

  // -------------------------------------------------------------------------
  // SCENE 0: SCULPTURAL 3D HUMANOID ASCII (With Live Pose Uniforms)
  // -------------------------------------------------------------------------
  vec2 mapHumanoid(vec3 p, float t) {
    float breathe = sin(t * 1.4) * 0.035 * u_intensity + u_audio.x * 0.08;
    p.y -= breathe;
    p /= max(u_scale, 0.45);

    p.xz = rot2(t * 0.34 + u_orbit.x + (u_mouse.x - 0.5) * 0.55) * p.xz;
    p.yz = rot2(clamp(u_orbit.y + (u_mouse.y - 0.5) * 0.35, -0.75, 0.75)) * p.yz;

    // Torso twist from Pose Control
    vec3 tp = p;
    tp.xz = rot2(u_pose.z * 0.45 * smoothstep(-0.4, 0.6, p.y)) * tp.xz;

    vec3 hp = tp - vec3(0.0, 0.84, 0.0);
    hp.xz = rot2(sin(t * 0.65) * 0.16 * u_intensity + u_pose.x * 0.75) * hp.xz;
    float cranium = sdEllipsoid(hp - vec3(0.0, 0.06, -0.01), vec3(0.24, 0.29, 0.27));
    float jaw = sdEllipsoid(hp - vec3(0.0, -0.10, 0.045), vec3(0.165, 0.17, 0.19));
    float head = smin(cranium, jaw, 0.09);
    float visor = sdEllipsoid(hp - vec3(0.0, 0.03, 0.19), vec3(0.21, 0.055, 0.11));
    head = max(head, -visor * 0.45);

    float neck = sdCapsule(tp, vec3(0.0, 0.48, -0.02), vec3(0.0, 0.68, -0.01), 0.105);
    float chest = sdEllipsoid(tp - vec3(0.0, 0.24, 0.02), vec3(0.39 + breathe * 0.3, 0.32, 0.23));
    float waist = sdCapsule(p, vec3(0.0, -0.32, 0.0), vec3(0.0, 0.14, 0.01), 0.23);
    float pelvis = sdEllipsoid(p - vec3(0.0, -0.44, 0.0), vec3(0.33, 0.22, 0.21));
    float torso = smin(smin(chest, waist, 0.14), pelvis, 0.14);

    vec3 sp = vec3(abs(tp.x), tp.y, tp.z);
    float raise = u_pose.y * 0.42;
    float armSwing = sin(t * 1.1) * 0.07 * u_intensity + u_audio.x * 0.08;
    vec3 elbow = vec3(0.57 + raise * 0.45, -0.08 + raise * 0.65, 0.04 + armSwing);
    vec3 hand  = vec3(0.50 + raise * 0.72, -0.48 + raise * 1.15, 0.20 + armSwing);

    float shoulder = length(sp - vec3(0.45, 0.36, -0.01)) - 0.145;
    float upperArm = sdCapsule(sp, vec3(0.46, 0.34, -0.01), elbow, 0.105);
    float forearm  = sdCapsule(sp, elbow, hand, 0.082);
    float thigh = sdCapsule(vec3(abs(p.x), p.y, p.z), vec3(0.19, -0.46, 0.0), vec3(0.23, -1.18, 0.02), 0.14);

    float body = smin(smin(smin(smin(smin(smin(head, neck, 0.06), torso, 0.10), shoulder, 0.09), upperArm, 0.06), forearm, 0.05), thigh, 0.08);

    float hs = max(0.0, u_pose.w);
    vec3 rp1 = p - vec3(0.0, 0.16, 0.0);
    rp1.xz = rot2(t * 0.75 * hs) * rp1.xz;
    rp1.yz = rot2(0.55 + sin(t * 0.4) * 0.15) * rp1.yz;
    float ring1 = length(vec2(length(rp1.xz) - (0.88 + u_audio.x * 0.14), rp1.y)) - 0.024;

    vec3 rp2 = p - vec3(0.0, 0.78, 0.0);
    rp2.xz = rot2(-t * 0.9 * hs) * rp2.xz;
    rp2.xy = rot2(0.32) * rp2.xy;
    float ring2 = length(vec2(length(rp2.xz) - (0.46 + u_audio.y * 0.09), rp2.y)) - 0.016;

    float rings = min(ring1, ring2);
    if (rings < body) return vec2(rings * max(u_scale, 0.45), 2.0);
    return vec2(body * max(u_scale, 0.45), 1.0);
  }

  vec3 renderHumanoid3D(vec2 uv, float t) {
    vec2 p = (uv - 0.5) * vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0) * 2.15;
    vec3 ro = vec3(0.0, 0.14, 3.05);
    vec3 rd = normalize(vec3(p, -1.65));

    float dist = 0.0, matId = 0.0;
    for (int i = 0; i < 64; i++) {
      vec2 res = mapHumanoid(ro + rd * dist, t);
      if (res.x < 0.003) { matId = res.y; break; }
      dist += res.x * 0.88;
      if (dist > 7.5) break;
    }
    if (matId < 0.5) return vec3(0.0);

    vec3 pos = ro + rd * dist;
    vec2 e = vec2(0.0025, 0.0);
    vec3 N = normalize(vec3(
      mapHumanoid(pos + e.xyy, t).x - mapHumanoid(pos - e.xyy, t).x,
      mapHumanoid(pos + e.yxy, t).x - mapHumanoid(pos - e.yxy, t).x,
      mapHumanoid(pos + e.yyx, t).x - mapHumanoid(pos - e.yyx, t).x
    ));
    vec3 V = -rd;
    vec3 L1 = normalize(vec3(-0.65, 0.85, 0.72));
    vec3 L2 = normalize(vec3(0.75, -0.35, 0.55));
    float diff1 = max(dot(N, L1), 0.0001), diff2 = max(dot(N, L2), 0.0001);
    float spec  = pow(max(dot(N, normalize(L1 + V)), 0.0001), 38.0);
    float fres  = pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 2.3);

    if (matId > 1.5) return vec3(0.55, 0.88, 1.0) * (0.95 + u_audio.x * 0.7) + vec3(0.7, 0.35, 1.0) * fres;

    float cd = length(pos - vec3(0.0, 0.34, 0.25));
    float cg = exp(-(cd * cd) * 24.0) * (0.65 + u_audio.x * 0.9);
    vec3 col = vec3(0.05, 0.13, 0.42) * 0.55 + vec3(0.24, 0.78, 1.0) * diff1 * 0.78 + vec3(0.68, 0.28, 1.0) * diff2 * 0.82 + vec3(0.65, 0.92, 1.0) * fres * 1.25 + vec3(1.0) * spec * 1.45 + vec3(0.7, 0.95, 1.0) * cg;
    return col / (1.0 + col * 0.22);
  }

  // -------------------------------------------------------------------------
  // SCENE 1: LIQUID SINUSOIDAL RIBBONS 3D
  // -------------------------------------------------------------------------
  vec2 ribbonSpine(float x, float t, float phase, float ampScale, float yOffset) {
    float diag = 0.14 + 0.72 * smoothstep(-0.08, 1.08, x) + yOffset;
    float s = clamp((x + 0.08) / 1.16, 0.0, 1.0);
    float dDiag = 0.72 * (6.0 * s * (1.0 - s)) / 1.16;
    float audioAmp = 1.0 + u_audio.x * 0.55;
    float k1 = 6.2 * u_scale, k2 = 3.1 * u_scale, k3 = 10.4 * u_scale;
    float a1 = 0.155 * ampScale * u_intensity * audioAmp;
    float a2 = 0.075 * ampScale * u_intensity * audioAmp;
    float a3 = 0.028 * ampScale * u_intensity;
    float p1 = x * k1 - t * 0.78 + phase, p2 = x * k2 + t * 0.42 - phase * 0.7 + 1.15, p3 = x * k3 - t * 1.15 + phase * 1.6;
    float cDist = (x - u_mouse.x) * 3.2;
    return vec2(
      diag + a1 * sin(p1) + a2 * sin(p2) + a3 * cos(p3) + (u_mouse.y - 0.5) * 0.12 * exp(-(cDist * cDist)),
      dDiag + a1 * k1 * cos(p1) + a2 * k2 * cos(p2) - a3 * k3 * sin(p3) + (u_mouse.x - 0.5) * 0.04
    );
  }

  vec4 evalRibbonLayer(vec2 uv, float t, float phase, float ampScale, float yOffset, float baseWidth, float widthMod, float twistFreq, float coreMix) {
    vec2 sp = ribbonSpine(uv.x, t, phase, ampScale, yOffset);
    float w = baseWidth * (0.72 + widthMod * (0.5 + 0.5 * sin(uv.x * twistFreq - t * 0.65 + phase * 1.3))) * mix(0.82, 1.24, smoothstep(0.15, 0.95, uv.x));
    float u = (uv.y - sp.x) / max(w, 0.001);
    float absU = abs(u); if (absU >= 1.0) return vec4(0.0);
    float z = sqrt(max(0.0, 1.0 - u * u));
    float ripple = 0.22 * sin(u * 4.8 + uv.x * 5.5 - t * 1.1 + phase);
    float dRipple = 0.22 * 4.8 * cos(u * 4.8 + uv.x * 5.5 - t * 1.1 + phase);
    vec3 N = normalize(vec3(-u * sp.y * 0.42 + ripple * 0.25, u + dRipple * 0.18, max(0.15, z)));
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 L_top = normalize(vec3(-0.38, 0.78, 0.50)), L_core = normalize(vec3(0.52, -0.32, 0.79));
    float diffTop = max(dot(N, L_top), 0.0001), diffCore = max(dot(N, L_core), 0.0001);
    float specSharp = pow(max(dot(N, normalize(L_top + V)), 0.0001), 42.0);
    float specBroad = pow(max(dot(N, normalize(L_core + V)), 0.0001), 10.0);
    float fresnel = pow(max(1.0 - clamp(dot(N, V), 0.0, 1.0), 0.0001), 2.5);
    float chromaFlow = smoothstep(0.18, 0.88, uv.x + 0.14 * sin(uv.x * 3.8 - t * 0.5 + phase));
    float bandWave = 0.5 + 0.5 * sin(u * 3.4 - uv.x * 4.2 + t * 0.85 + phase);
    vec3 body = mix(vec3(0.04, 0.12, 0.38), vec3(0.26, 0.06, 0.52), chromaFlow * coreMix) + vec3(0.12, 0.38, 0.96) * pow(diffTop, 1.8) * 0.55;
    body += mix(vec3(0.70, 0.30, 1.0), vec3(0.22, 0.78, 1.0), smoothstep(0.25, 0.85, bandWave) * (1.0 - coreMix * 0.45)) * pow(clamp(diffCore * (0.55 + 0.45 * bandWave), 0.0001, 1.0), 1.45) * (0.65 + 0.95 * coreMix);
    body += vec3(0.5, 0.58, 1.0) * specBroad * (0.55 + 0.55 * coreMix);
    body += mix(vec3(0.22, 0.78, 1.0), vec3(1.0), 0.62) * smoothstep(0.35, 0.96, u) * fresnel * 1.55;
    body += mix(vec3(0.12, 0.38, 0.96), vec3(0.70, 0.30, 1.0), chromaFlow) * smoothstep(0.35, 0.96, -u) * fresnel * 0.95;
    body += vec3(1.0) * specSharp * 1.45;
    float hotDist = (u + 0.18 * sin(uv.x * 5.0 - t * 0.9 + phase)) * 4.8;
    body += mix(vec3(0.22, 0.78, 1.0), vec3(1.0), 0.72) * exp(-(hotDist * hotDist)) * coreMix * chromaFlow * 0.85;
    return vec4(body, smoothstep(1.0, 0.82, absU));
  }

  vec3 renderRibbons(vec2 uv, float t) {
    vec3 col = vec3(0.0);
    vec4 l0 = evalRibbonLayer(uv, t * 0.88,  0.85, 1.08, -0.055, 0.215, 0.42, 4.1, 0.45); col = mix(col, l0.rgb * 0.78, l0.a * 0.82);
    vec4 l1 = evalRibbonLayer(uv, t * 1.00,  0.00, 1.00,  0.032, 0.175, 0.48, 4.8, 0.30); col = mix(col, l1.rgb, l1.a * 0.94);
    vec4 l2 = evalRibbonLayer(uv, t * 1.06, -0.52, 0.92, -0.022, 0.125, 0.55, 5.4, 1.00); col = col * (1.0 - l2.a * 0.55) + l2.rgb * l2.a * 1.05;
    vec4 l3 = evalRibbonLayer(uv, t * 1.14,  1.38, 0.86, -0.088, 0.068, 0.62, 6.2, 0.75); col = col * (1.0 - l3.a * 0.35) + l3.rgb * l3.a * 0.92;
    return col / (1.0 + col * 0.28);
  }

  // -------------------------------------------------------------------------
  // SCENE 3: RAYMARCHED SDF TORUS & METABALLS
  // -------------------------------------------------------------------------
  float mapSDF(vec3 p, float t) {
    p.xz = rot2(t * 0.55 + u_orbit.x + (u_mouse.x - 0.5) * 1.2) * p.xz;
    p.yz = rot2(t * 0.38 + u_orbit.y + (u_mouse.y - 0.5) * 1.0) * p.yz;
    vec3 q = p; q.xy = rot2(p.z * 0.85 * u_intensity + t * 0.4) * q.xy;
    float dTorus = length(vec2(length(q.xz) - ((1.05 + u_audio.x * 0.2) / max(u_scale, 0.5)), q.y + sin(p.x * 2.2 + t) * 0.25 * u_intensity)) - 0.30;
    float d = smin(dTorus, length(p - vec3(sin(t * 1.1) * 1.15, cos(t * 0.8) * 0.55, cos(t * 1.1) * 0.9)) - (0.42 + u_audio.y * 0.12), 0.45);
    return smin(d, length(p - vec3(cos(t * 0.9) * 1.05, sin(t * 1.2) * 0.65, sin(t * 0.7) * 0.85)) - (0.36 + u_audio.z * 0.10), 0.45);
  }

  vec3 renderSDFTorus(vec2 uv, float t) {
    vec2 p = (uv - 0.5) * vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0) * 2.0;
    vec3 ro = vec3(0.0, 0.0, 3.6), rd = normalize(vec3(p, -1.55));
    float dist = 0.0, hit = 0.0;
    for (int i = 0; i < 48; i++) {
      float d = mapSDF(ro + rd * dist, t);
      if (d < 0.004) { hit = 1.0; break; }
      dist += d; if (dist > 8.0) break;
    }
    if (hit < 0.5) return vec3(0.0);
    vec3 pos = ro + rd * dist; vec2 e = vec2(0.003, 0.0);
    vec3 N = normalize(vec3(mapSDF(pos + e.xyy, t) - mapSDF(pos - e.xyy, t), mapSDF(pos + e.yxy, t) - mapSDF(pos - e.yxy, t), mapSDF(pos + e.yyx, t) - mapSDF(pos - e.yyx, t)));
    vec3 V = -rd, L1 = normalize(vec3(-0.6, 0.8, 0.7)), L2 = normalize(vec3(0.7, -0.5, 0.5));
    vec3 col = vec3(0.03, 0.08, 0.24) + vec3(0.22, 0.78, 1.0) * max(dot(N, L1), 0.0001) * 0.75 + vec3(0.70, 0.28, 1.0) * max(dot(N, L2), 0.0001) * 0.85 + vec3(0.60, 0.90, 1.0) * pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 2.6) * 1.15 + vec3(1.0) * pow(max(dot(N, normalize(L1 + V)), 0.0001), 36.0) * 1.35;
    return col / (1.0 + col * 0.22);
  }

  vec3 renderCurlAurora(vec2 uv, float t) {
    vec2 p = (uv - 0.5) * vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0) * 2.4 * u_scale + (u_mouse - 0.5) * 0.55;
    vec2 q = p; float aBoost = 1.0 + u_audio.x * 0.65;
    for (int i = 0; i < 4; i++) {
      float fi = float(i) + 1.0;
      q.x += (0.48 / fi) * sin(fi * 2.1 * q.y + t * 0.72 + 0.4 * fi) * u_intensity * aBoost;
      q.y += (0.48 / fi) * cos(fi * 1.9 * q.x - t * 0.64 + 0.7 * fi) * u_intensity * aBoost;
    }
    float s1 = pow(max(1.0 - abs(sin(q.x * 1.9 + q.y * 1.4 - t * 0.45)), 0.0001), 3.2);
    float s2 = pow(max(1.0 - abs(cos(q.y * 2.3 - q.x * 1.1 + t * 0.38)), 0.0001), 3.8);
    vec3 col = vec3(0.03, 0.08, 0.26) * smoothstep(0.15, 0.95, 0.5 + 0.5 * sin(q.x + q.y)) * 0.6 + vec3(0.18, 0.75, 1.0) * s1 * 1.15 + vec3(0.68, 0.28, 1.0) * s2 * 1.15 + vec3(1.0) * pow(max(s1 * s2, 0.0001), 0.7) * 1.4;
    return col / (1.0 + col * 0.25);
  }

  vec3 renderTopoWaves(vec2 uv, float t) {
    vec2 p = (uv - 0.5) * vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0) * 3.0 * u_scale;
    vec2 m = (u_mouse - 0.5) * 1.5;
    float h = sin(p.x * 1.3 + t * 0.7) * cos(p.y * 1.1 - t * 0.5) * 0.55 + sin(length(p - m) * 2.4 - t * 1.3) * 0.35 * (u_intensity + u_audio.x * 0.8) + cos((p.x - p.y) * 1.8 + t * 0.6) * 0.25;
    float contour = 1.0 - smoothstep(0.0, 1.15, abs(fract(h * 9.5 - 0.5) - 0.5) / max(0.06, abs(sin(p.x) * 0.08 + 0.14)));
    float fill = smoothstep(-0.7, 0.9, h);
    return mix(vec3(0.02, 0.06, 0.20), vec3(0.28, 0.14, 0.62), fill) * 0.45 + mix(vec3(0.22, 0.78, 1.0), vec3(1.0), smoothstep(0.2, 0.85, fill)) * contour * 1.15;
  }

  vec3 renderKineticText(vec2 uv, float t) {
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 tuv = uv - 0.5;
    if (aspect > 2.0) tuv.x *= aspect / 2.0; else tuv.y *= 2.0 / aspect;
    tuv /= max(u_scale * 0.92, 0.35);
    float amp = u_intensity * (1.0 + u_audio.x * 0.8);
    vec2 suv = tuv + vec2(0.025 * amp * cos(tuv.y * 7.0 + t * 1.6), 0.055 * amp * sin(tuv.x * 8.5 - t * 2.2)) + 0.5;
    vec3 bg = renderRibbons(uv, t * 0.65) * 0.22;
    if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) return bg;
    vec3 txt = texture2D(u_mediaTex, vec2(suv.x, 1.0 - suv.y)).rgb;
    float sheen = 0.65 + 0.45 * sin(uv.x * 7.0 - t * 2.4 + uv.y * 2.5);
    return max(bg, txt * mix(vec3(0.28, 0.78, 1.0), vec3(0.85, 0.55, 1.0), clamp(uv.x, 0.0, 1.0)) * sheen + vec3(1.0) * pow(max(txt.r, 0.0001), 3.0) * 0.55);
  }

  vec3 renderTexturedSource(vec2 uv, float t, bool isThreeModel) {
    if (!isThreeModel && u_hasMedia < 0.5) return renderRibbons(uv, t);
    float viewAspect = u_resolution.x / max(u_resolution.y, 1.0);
    float mediaAspect = u_mediaSize.x / max(u_mediaSize.y, 1.0);
    vec2 muv = uv - 0.5;
    if (viewAspect > mediaAspect) {
      if (isThreeModel) muv.x *= viewAspect / mediaAspect; else muv.y *= mediaAspect / viewAspect;
    } else {
      if (isThreeModel) muv.y *= mediaAspect / viewAspect; else muv.x *= viewAspect / mediaAspect;
    }
    if (!isThreeModel) muv /= max(u_scale, 0.35);
    muv += 0.5;
    if (muv.x < 0.0 || muv.x > 1.0 || muv.y < 0.0 || muv.y > 1.0) return vec3(0.0);
    return texture2D(u_mediaTex, vec2(muv.x, 1.0 - muv.y)).rgb;
  }

${NATURAL_SCENE_HELPERS}
  void main() {
    vec2 uv = applyModifiers(v_uv, u_time);
    vec3 col = vec3(0.0);
    if (u_scene == 0) col = renderHumanoid3D(uv, u_time);
    else if (u_scene == 1) col = renderRibbons(uv, u_time);
    else if (u_scene == 2) col = renderTexturedSource(uv, u_time, true);
    else if (u_scene == 3) col = renderSDFTorus(uv, u_time);
    else if (u_scene == 4) col = texture2D(u_fluidTex, clamp(uv, 0.0, 1.0)).rgb * 1.15;
    else if (u_scene == 5) col = renderCurlAurora(uv, u_time);
    else if (u_scene == 6) col = renderTopoWaves(uv, u_time);
    else if (u_scene == 7) col = renderKineticText(uv, u_time);
    else if (u_scene == 8) col = renderTexturedSource(uv, u_time, false);
${NATURAL_SCENE_BRANCHES}
    else col = renderTexturedSource(uv, u_time, false);

    col += renderParticles(v_uv, u_time);
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

export const LAYER_COMPOSITE_FRAG = `
  precision highp float;

  varying vec2 v_uv;
  uniform sampler2D uBaseTex;
  uniform sampler2D uOverlayTex;
  uniform float uOpacity;
  uniform int uBlendMode;

  float getLuma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
  }

  void main() {
    vec3 baseCol = texture2D(uBaseTex, v_uv).rgb;
    vec3 overCol = texture2D(uOverlayTex, v_uv).rgb;
    float op = clamp(uOpacity, 0.0, 1.0);
    vec3 blended = baseCol;

    if (uBlendMode == 0) {
      // Normal: blends overlay over base weighted by overlay energy & opacity
      float overMask = smoothstep(0.01, 0.22, getLuma(overCol)) * op;
      blended = mix(baseCol, overCol, overMask);
    } else if (uBlendMode == 1) {
      // Add (Glow)
      blended = baseCol + overCol * op;
    } else if (uBlendMode == 2) {
      // Screen
      vec3 scr = 1.0 - (1.0 - baseCol) * (1.0 - overCol);
      blended = mix(baseCol, scr, op);
    } else if (uBlendMode == 3) {
      // Difference
      vec3 diff = abs(baseCol - overCol);
      blended = mix(baseCol, diff, op);
    } else {
      // 4 = Luma Mask (overlay luminance masks base)
      float mask = smoothstep(0.03, 0.75, getLuma(overCol));
      blended = mix(baseCol, baseCol * mask, op);
    }

    gl_FragColor = vec4(clamp(blended, 0.0, 1.0), 1.0);
  }
`;

export const TRAILS_BLEND_FRAG = `
  precision highp float;

  varying vec2 v_uv;
  uniform sampler2D u_curr;
  uniform sampler2D u_prev;
  uniform float u_trails;
  uniform float u_temporal;

  void main() {
    vec3 curr = texture2D(u_curr, v_uv).rgb;
    vec3 prev = texture2D(u_prev, v_uv).rgb;

    // Luminous afterimage trails
    vec3 trailed = max(curr, prev * u_trails);

    // Temporal anti-flicker smoothing
    vec3 finalCol = mix(trailed, mix(curr, prev, u_temporal), step(0.01, u_temporal) * (1.0 - step(0.01, u_trails)));
    if (u_trails > 0.01 && u_temporal > 0.01) {
      finalCol = mix(trailed, prev, u_temporal * 0.35);
    }

    gl_FragColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
  }
`;

export const BLOOM_BLUR_FRAG = `
  precision highp float;

  varying vec2 v_uv;
  uniform sampler2D u_tex;
  uniform vec2 u_dir;      // (1/w, 0) for H-pass, (0, 1/h) for V-pass
  uniform float u_extract; // 1.0 on first pass to threshold highlights

  vec3 tap(vec2 uv) {
    vec3 c = texture2D(u_tex, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
    if (u_extract > 0.5) {
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float knee = smoothstep(0.26, 0.82, lum);
      return c * knee;
    }
    return c;
  }

  void main() {
    vec3 sum = tap(v_uv) * 0.227027;
    sum += tap(v_uv + u_dir * 1.384615) * 0.316216;
    sum += tap(v_uv - u_dir * 1.384615) * 0.316216;
    sum += tap(v_uv + u_dir * 3.230769) * 0.070270;
    sum += tap(v_uv - u_dir * 3.230769) * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

export const ASCII_POST_FRAG = `
  precision highp float;

  varying vec2 v_uv;
  uniform sampler2D u_sceneTex;
  uniform sampler2D u_bloomTex;
  uniform sampler2D u_fillAtlas;
  uniform sampler2D u_edgeAtlas;

  uniform vec2 u_resolution;
  uniform vec2 u_cell;
  uniform float u_time;
  uniform int uRenderStyle;
  uniform float u_edgeOn;
  uniform float u_edgeThreshold;
  uniform float u_dither;
  uniform float u_invert;
  uniform float u_ansiBg;

  uniform int u_colorMode;
  uniform vec3 u_c0;
  uniform vec3 u_c1;
  uniform vec3 u_c2;
  uniform vec3 u_c3;
  uniform float u_contrast;
  uniform float u_brightness;

  uniform float u_glow;
  uniform float u_bloom;
  uniform float u_rgbSplit;
  uniform float u_glitch;
  uniform float u_scanlines;
  uniform float u_vignette;
  uniform float u_splitOn;
  uniform float u_splitPos;

  float getLum(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec3 mapPalette(float t, vec3 srcRgb) {
    float hueBias = clamp((srcRgb.r - srcRgb.g) * 0.45 + 0.5, 0.0, 1.0);
    vec3 midMix = mix(u_c1, u_c2, hueBias);
    if (t < 0.35) return mix(u_c0, u_c1, t / 0.35);
    if (t < 0.72) return mix(u_c1, midMix, (t - 0.35) / 0.37);
    return mix(midMix, u_c3, (t - 0.72) / 0.28);
  }

  float bayer4(vec2 p) {
    vec2 m = mod(floor(p), 4.0);
    int idx = int(m.y) * 4 + int(m.x);
    if (idx == 0) return 0.0 / 16.0;
    if (idx == 1) return 8.0 / 16.0;
    if (idx == 2) return 2.0 / 16.0;
    if (idx == 3) return 10.0 / 16.0;
    if (idx == 4) return 12.0 / 16.0;
    if (idx == 5) return 4.0 / 16.0;
    if (idx == 6) return 14.0 / 16.0;
    if (idx == 7) return 6.0 / 16.0;
    if (idx == 8) return 3.0 / 16.0;
    if (idx == 9) return 11.0 / 16.0;
    if (idx == 10) return 1.0 / 16.0;
    if (idx == 11) return 9.0 / 16.0;
    if (idx == 12) return 15.0 / 16.0;
    if (idx == 13) return 7.0 / 16.0;
    if (idx == 14) return 13.0 / 16.0;
    return 5.0 / 16.0;
  }

  float brailleThreshold(vec2 subCell) {
    int idx = int(subCell.y) * 2 + int(subCell.x);
    if (idx == 0) return 0.5 / 8.0;
    if (idx == 1) return 4.5 / 8.0;
    if (idx == 2) return 6.5 / 8.0;
    if (idx == 3) return 2.5 / 8.0;
    if (idx == 4) return 3.5 / 8.0;
    if (idx == 5) return 7.5 / 8.0;
    if (idx == 6) return 5.5 / 8.0;
    return 1.5 / 8.0;
  }

  vec3 sampleSceneRGB(vec2 uv) {
    if (u_rgbSplit <= 0.005) {
      return texture2D(u_sceneTex, clamp(uv, 0.0, 1.0)).rgb;
    }
    vec2 shift = (uv - 0.5) * u_rgbSplit * 0.024 + vec2(u_rgbSplit * 0.005, 0.0);
    float r = texture2D(u_sceneTex, clamp(uv + shift, 0.0, 1.0)).r;
    float g = texture2D(u_sceneTex, clamp(uv, 0.0, 1.0)).g;
    float b = texture2D(u_sceneTex, clamp(uv - shift, 0.0, 1.0)).b;
    return vec3(r, g, b);
  }
${STYLIZE_STYLE_HELPERS}
  void main() {
    if (u_splitOn > 0.5) {
      float dividerDist = abs(v_uv.x - u_splitPos) * u_resolution.x;
      if (dividerDist < 1.2) {
        gl_FragColor = vec4(0.22, 0.78, 1.0, 1.0);
        return;
      }
      if (v_uv.x < u_splitPos) {
        vec3 raw = sampleSceneRGB(v_uv);
        vec3 blm = texture2D(u_bloomTex, v_uv).rgb * u_bloom * 0.85;
        float rawLum = clamp((getLum(raw) - 0.5) * u_contrast + 0.5 + u_brightness, 0.0, 1.0);
        vec3 graded = (u_colorMode == 0) ? mapPalette(rawLum, raw) * smoothstep(0.01, 0.14, rawLum) : raw;
        gl_FragColor = vec4(clamp(graded + blm, 0.0, 1.0), 1.0);
        return;
      }
    }

    vec2 px = gl_FragCoord.xy;
    vec2 activeCell = u_cell;
    if (uRenderStyle == 1 || uRenderStyle == 2) {
      float sq = max(u_cell.x, 3.0);
      activeCell = vec2(sq, sq);
    } else if (uRenderStyle == 3) {
      float dStep = max(floor(u_cell.x * 0.38 + 0.5), 1.0);
      activeCell = vec2(dStep, dStep);
    }

    vec2 cellIdx = floor(px / activeCell);
    vec2 localUV = fract(px / activeCell);

    // ASCII Glitch: horizontal row tear + occasional glyph jitter
    float glitchShiftX = 0.0;
    float glitchCharOffset = 0.0;
    if (u_glitch > 0.005) {
      float tStep = floor(u_time * 14.0);
      float rowHash = hash12(vec2(cellIdx.y * 0.37, tStep));
      if (rowHash > (1.0 - u_glitch * 0.28)) {
        glitchShiftX = (hash12(vec2(cellIdx.y, tStep + 7.1)) - 0.5) * u_glitch * 0.12;
      }
      float cellHash = hash12(cellIdx + vec2(tStep * 1.7, tStep * 0.9));
      if (cellHash > (1.0 - u_glitch * 0.18)) {
        glitchCharOffset = floor(cellHash * 63.0);
      }
    }

    vec2 baseCenter = (cellIdx + 0.5) * activeCell;
    vec2 off = activeCell * 0.25;
    vec2 gOff = vec2(glitchShiftX, 0.0);

    vec3 s1 = sampleSceneRGB((baseCenter + vec2(-off.x, -off.y)) / u_resolution + gOff);
    vec3 s2 = sampleSceneRGB((baseCenter + vec2( off.x, -off.y)) / u_resolution + gOff);
    vec3 s3 = sampleSceneRGB((baseCenter + vec2(-off.x,  off.y)) / u_resolution + gOff);
    vec3 s4 = sampleSceneRGB((baseCenter + vec2( off.x,  off.y)) / u_resolution + gOff);
    vec3 srcRgb = (s1 + s2 + s3 + s4) * 0.25;

    float rawLum = getLum(srcRgb);
    float adjLum = clamp((rawLum - 0.5) * u_contrast + 0.5 + u_brightness, 0.0, 1.0);
    if (u_invert > 0.5) adjLum = 1.0 - adjLum;

    // Sample True Multi-Pass Unreal Bloom (also visible as soft atmospheric halo around edges)
    vec3 bloomRgb = texture2D(u_bloomTex, clamp(v_uv + gOff, 0.0, 1.0)).rgb;
    float bloomLum = getLum(bloomRgb);
    vec3 tintedBloom = (u_colorMode == 0)
      ? mapPalette(clamp(bloomLum * 1.4, 0.0, 1.0), bloomRgb) * bloomLum * u_bloom * 1.35
      : bloomRgb * u_bloom * 1.15;

    if (uRenderStyle <= 3 && u_invert < 0.5 && rawLum < 0.014) {
      gl_FragColor = vec4(clamp(tintedBloom, 0.0, 1.0), 1.0);
      return;
    }

    float shapedLum = clamp(pow(max(adjLum, 0.0001), 0.86) * 1.12, 0.0, 1.0);
    if (u_dither > 0.5 && uRenderStyle != 3) {
      shapedLum = clamp(shapedLum + (bayer4(cellIdx) - 0.5) * 0.12, 0.0, 1.0);
    }

    vec3 baseColor;
    if (u_colorMode == 0) {
      baseColor = mapPalette(shapedLum, srcRgb);
    } else {
      vec3 normSrc = srcRgb / max(rawLum, 0.08);
      baseColor = mix(normSrc, vec3(1.0), smoothstep(0.75, 1.0, shapedLum) * 0.45);
    }

    float glyphMask = 0.0;
    vec3 cellBg = (u_ansiBg > 0.5) ? baseColor * shapedLum * 0.28 : vec3(0.0);
    vec3 charColor = baseColor * (0.32 + 0.92 * shapedLum);
    vec3 bgGlow = baseColor * shapedLum * u_glow * 0.36;
    vec3 finalCol = vec3(0.0);
    bool useDirectFinal = false;

    if (uRenderStyle == 1) {
      // Style 1: Halftone Dots (anti-aliased circular dot proportional to luminance)
      float dotRadius = clamp(shapedLum, 0.0, 1.0) * 0.48;
      float dist = length(localUV - vec2(0.5));
      float aa = 1.25 / max(activeCell.x, 3.0);
      glyphMask = smoothstep(dotRadius + aa, dotRadius - aa, dist) * step(0.02, shapedLum);
      charColor = baseColor * (0.42 + 0.88 * shapedLum);
    } else if (uRenderStyle == 2) {
      // Style 2: Pixel / Mosaic (crisp quantized cell block with subtle micro-bevel border)
      float bw = clamp(1.35 / max(activeCell.x, 4.0), 0.05, 0.18);
      float bevel = 1.0;
      if (localUV.y > 1.0 - bw * 1.4 || localUV.x < bw * 1.4) {
        bevel += 0.15;
      }
      if (localUV.y < bw * 1.4 || localUV.x > 1.0 - bw * 1.4) {
        bevel -= 0.18;
      }
      if (localUV.x < bw * 0.45 || localUV.y < bw * 0.45 || localUV.x > 1.0 - bw * 0.45 || localUV.y > 1.0 - bw * 0.45) {
        bevel *= 0.72;
      }
      glyphMask = step(0.015, shapedLum);
      charColor = baseColor * (0.18 + 0.96 * shapedLum) * bevel;
    } else if (uRenderStyle == 3) {
      // Style 3: Atkinson / 4x4 Ordered Threshold Dither (retro 1-bit / duotone Macintosh style)
      float thresh = bayer4(cellIdx) * 0.88 + 0.06;
      float atkLum = smoothstep(0.06, 0.94, shapedLum);
      glyphMask = step(thresh, atkLum);
      if (u_colorMode == 0) {
        charColor = mix(u_c1, u_c3, smoothstep(0.22, 0.92, shapedLum));
        cellBg = (u_ansiBg > 0.5) ? u_c0 * 0.34 : vec3(0.0);
      } else {
        charColor = baseColor * 1.12;
      }
    } else if (uRenderStyle == 4) {
      // Style 4: Braille Matrix (2x4 procedural sub-dot matrix)
      vec2 subGrid = vec2(2.0, 4.0);
      vec2 subIdx = floor(localUV * subGrid);
      vec2 subUV = fract(localUV * subGrid);
      vec2 subCellPx = activeCell / subGrid;
      vec2 subCenterPx = cellIdx * activeCell + (subIdx + 0.5) * subCellPx;
      vec3 subRgb = sampleSceneRGB(subCenterPx / u_resolution + gOff);
      float subRawLum = getLum(subRgb);
      float subAdjLum = clamp((subRawLum - 0.5) * u_contrast + 0.5 + u_brightness, 0.0, 1.0);
      if (u_invert > 0.5) subAdjLum = 1.0 - subAdjLum;
      float subShaped = clamp(pow(max(subAdjLum, 0.0001), 0.86) * 1.12, 0.0, 1.0);

      float subThresh = brailleThreshold(subIdx) * 0.78 + 0.06;
      if (u_dither > 0.5) {
        subThresh = clamp(subThresh + (bayer4(cellIdx + subIdx) - 0.5) * 0.16, 0.02, 0.96);
      }

      float minSub = max(min(subCellPx.x, subCellPx.y), 1.5);
      vec2 subAspect = subCellPx / minSub;
      float subDist = length((subUV - 0.5) * subAspect);
      float subAa = 1.15 / minSub;
      float dotCircle = smoothstep(0.36 + subAa, 0.36 - subAa, subDist);
      float dotLit = smoothstep(subThresh - 0.04, subThresh + 0.04, subShaped);
      if (u_invert < 0.5 && subRawLum < 0.014) dotLit = 0.0;

      glyphMask = dotCircle * dotLit;
      vec3 subColor = (u_colorMode == 0)
        ? mapPalette(subShaped, subRgb)
        : mix(subRgb / max(subRawLum, 0.08), vec3(1.0), smoothstep(0.75, 1.0, subShaped) * 0.45);
      charColor = subColor * (0.38 + 0.92 * subShaped);
      bgGlow = subColor * subShaped * u_glow * 0.30;${STYLIZE_STYLE_BRANCHES}${EDGE_STYLE_BRANCHES}
    } else {
      // Style 0: ASCII HD 64 (Directional Sobel Edge Detection + 8x8 64-glyph Atlas)
      bool usedEdge = false;
      if (u_edgeOn > 0.5) {
        vec2 stepUV = u_cell / u_resolution;
        vec2 cUV = baseCenter / u_resolution + gOff;
        float tl = getLum(texture2D(u_sceneTex, clamp(cUV + vec2(-stepUV.x,  stepUV.y), 0.0, 1.0)).rgb);
        float t  = getLum(texture2D(u_sceneTex, clamp(cUV + vec2(      0.0,  stepUV.y), 0.0, 1.0)).rgb);
        float tr = getLum(texture2D(u_sceneTex, clamp(cUV + vec2( stepUV.x,  stepUV.y), 0.0, 1.0)).rgb);
        float l  = getLum(texture2D(u_sceneTex, clamp(cUV + vec2(-stepUV.x,       0.0), 0.0, 1.0)).rgb);
        float r  = getLum(texture2D(u_sceneTex, clamp(cUV + vec2( stepUV.x,       0.0), 0.0, 1.0)).rgb);
        float bl = getLum(texture2D(u_sceneTex, clamp(cUV + vec2(-stepUV.x, -stepUV.y), 0.0, 1.0)).rgb);
        float b  = getLum(texture2D(u_sceneTex, clamp(cUV + vec2(      0.0, -stepUV.y), 0.0, 1.0)).rgb);
        float br = getLum(texture2D(u_sceneTex, clamp(cUV + vec2( stepUV.x, -stepUV.y), 0.0, 1.0)).rgb);

        float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
        float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
        if (length(vec2(gx, gy)) > u_edgeThreshold) {
          usedEdge = true;
          float ang = abs(atan(gy, gx));
          float edgeIdx = (ang < 0.39 || ang > 2.75) ? 0.0
                        : (ang > 1.18 && ang < 1.96) ? 1.0
                        : ((gx * gy) > 0.0 ? 2.0 : 3.0);
          glyphMask = texture2D(u_edgeAtlas, vec2((edgeIdx + localUV.x) / 4.0, 1.0 - localUV.y)).r;
        }
      }

      if (!usedEdge) {
        float idx = mod(floor(shapedLum * 63.999) + glitchCharOffset, 64.0);
        float colIdx = mod(idx, 8.0);
        float rowIdx = floor(idx / 8.0);
        vec2 atlasUV = vec2((colIdx + localUV.x) / 8.0, (rowIdx + (1.0 - localUV.y)) / 8.0);
        glyphMask = texture2D(u_fillAtlas, atlasUV).r;
      }
    }

    if (!useDirectFinal) {
      finalCol = clamp(cellBg + bgGlow + tintedBloom + charColor * glyphMask * 1.15, 0.0, 1.0);
    }

    if (u_scanlines > 0.005) {
      finalCol *= 1.0 - u_scanlines * (1.0 - (0.5 + 0.5 * sin(px.y * 1.6)));
    }
    if (u_vignette > 0.005) {
      vec2 d = v_uv - 0.5;
      finalCol *= clamp(1.0 - dot(d, d) * (1.9 * u_vignette), 0.15, 1.0);
    }

    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

/**
 * Exact-match source edits that turn ASCII_POST_FRAG into its transparent-background variant
 * (ADR-011). Kept as replacements of the opaque source, not a second copy, so the two shaders
 * cannot drift apart; `deriveTransparentMasterShader` fails loudly if a needle stops matching.
 *
 * Alpha model (premultiplied, GLSL ES 1.00 only):
 *  - glyph pixels: coverage = glyphMask (atlas / dot / tile mask, anti-aliased edges included);
 *  - everything else the opaque shader adds on top of black (bloom halo, glow, ANSI cell
 *    background) is light: alpha = max(r, g, b) of the premultiplied colour;
 *  - alpha = max(coverage, light) and rgb is the opaque colour itself, so rgb <= alpha and the
 *    result composited over black is identical to the opaque frame.
 */
const TRANSPARENT_MASTER_EDITS: ReadonlyArray<readonly [string, string]> = [
  [
    '  void main() {',
    [
      '  float glyphartLightAlpha(vec3 c) {',
      '    return max(max(c.r, c.g), c.b);',
      '  }',
      '',
      '  void main() {',
    ].join('\n'),
  ],
  [
    '      gl_FragColor = vec4(clamp(tintedBloom, 0.0, 1.0), 1.0);',
    [
      '      vec3 haloOnly = clamp(tintedBloom, 0.0, 1.0);',
      '      gl_FragColor = vec4(haloOnly, glyphartLightAlpha(haloOnly));',
    ].join('\n'),
  ],
  [
    '    gl_FragColor = vec4(finalCol, 1.0);',
    '    gl_FragColor = vec4(finalCol, max(clamp(glyphMask, 0.0, 1.0), glyphartLightAlpha(finalCol)));',
  ],
];

/** Applies TRANSPARENT_MASTER_EDITS; throws if any needle is missing or ambiguous. */
export function deriveTransparentMasterShader(opaqueSource: string): string {
  let out = opaqueSource;
  for (const [needle, replacement] of TRANSPARENT_MASTER_EDITS) {
    const first = out.indexOf(needle);
    if (first < 0 || out.indexOf(needle, first + needle.length) >= 0) {
      throw new Error(`Transparent master shader: expected exactly one match for "${needle.trim()}"`);
    }
    out = out.slice(0, first) + replacement + out.slice(first + needle.length);
  }
  return out;
}

/**
 * ASCII_POST_FRAG with a transparent background (ADR-011). Compiled lazily, only when an export
 * asks for transparency: the opaque program and its source stay untouched.
 */
export const ASCII_POST_ALPHA_FRAG = deriveTransparentMasterShader(ASCII_POST_FRAG);

/**
 * Wraps Shadertoy-style `void mainImage(out vec4 fragColor, in vec2 fragCoord)` user code
 * into a strict WebGL1 GLSL ES 1.00 fragment shader, returning the exact `lineOffset`
 * before `userCode` so GLSL compile error lines map accurately back to the editor.
 */
export function buildCustomGlslFragmentShader(userCode: string): {
  source: string;
  lineOffset: number;
} {
  const headerLines = [
    'precision highp float;',
    'uniform float iTime;',
    'uniform vec2 iResolution;',
    'uniform vec4 iMouse;',
    'uniform vec3 u_audio;',
    'uniform float iFrame;',
    'varying vec2 vUv;',
    '',
  ];
  const footerLines = [
    '',
    'void main() {',
    '  vec4 outColor = vec4(0.0, 0.0, 0.0, 1.0);',
    '  mainImage(outColor, gl_FragCoord.xy);',
    '  gl_FragColor = vec4(clamp(outColor.rgb, 0.0, 1.0), 1.0);',
    '}',
  ];
  const lineOffset = headerLines.length;
  const source = [...headerLines, userCode, ...footerLines].join('\n');
  return { source, lineOffset };
}

