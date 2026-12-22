#!/usr/bin/env node
/**
 * @glyphart/mcp-bridge v6.0.0
 * Spec-compliant, zero-dependency JSON-RPC 2.0 / MCP stdio server for GlyphArt Studio.
 *
 * Implements:
 *   - initialize / notifications/initialized / ping
 *   - resources/list & resources/read (glyphart:// and legacy glyphforge:// URIs)
 *   - tools/list
 *   - tools/call (16 tools):
 *       1. list_scenes
 *       2. create_preset_url
 *       3. validate_glsl_shader
 *       4. generate_embed_tag
 *       5. list_sculptures_and_assets
 *       6. list_templates
 *       7. compose_glyph_project
 *       8. generate_ansi_banner
 *       9. inspect_glyph_project
 *      10. get_ai_automation_guide
 *      11. live_studio_status
 *      12. live_studio_call
 *      13. live_studio_export (API 5.7.0: MP4 / WebM alpha / PNG sequence written to a local file)
 *      14. live_studio_set_shader (static GLSL guard + live GPU compile diagnostics)
 *      15. live_studio_capture_cells (API 5.8.0: cell-grid JSON written to a local file)
 *      16. live_studio_depth_map (API 5.8.0: set / clear / read the depth map of the loaded image)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { readRelayTokenSync } from './live-relay.mjs';
import { DEFAULT_SHARE_URL, RENDER_STYLES } from './constants.mjs';
import { validateGlslSource } from './glsl-guard.mjs';

const SERVER_NAME = '@glyphart/mcp-bridge';

const SERVER_INFO = {
  name: SERVER_NAME,
  version: '6.0.0',
};

const PROTOCOL_VERSION = '2024-11-05';
const GLYPH_PROJECT_VERSION = '5.0';
const DEFAULT_LIVE_RELAY_PORT = 4179;

const ALLOWED_LIVE_METHODS = [
  'listCapabilities',
  'getState',
  'setConfig',
  'setWorkspace',
  'applyTemplate',
  'selectSculpture',
  'add3DObject',
  'clear3DObjects',
  'extrudeSvg',
  'setGlslShader',
  'setLayers',
  'setKeyframes',
  'loadGlyphProject',
  'exportGlyphProject',
  'capturePng',
  'captureSvg',
  'captureTxt',
  'captureAnsi',
  'exportMp4',
  'exportWebmAlpha',
  'exportPngSequence',
  'getExportStatus',
  'readExportChunk',
  'cancelExport',
  'releaseExport',
  'captureCellGridJson',
  'setDepthMap',
  'getDepthStatus',
];

/** Export methods get the relay's long timeout (API 5.7.0); every other call keeps the 30 s cap. */
const LIVE_EXPORT_METHOD_SET = new Set(['exportMp4', 'exportWebmAlpha', 'exportPngSequence']);
const MAX_CALL_TIMEOUT_MS = 30000;
const MAX_EXPORT_CALL_TIMEOUT_MS = 180000;
/** Same cap as the Studio (`AUTOMATION_EXPORT_LIMITS.maxBytes`): the tab is not trusted to respect it. */
const MAX_EXPORT_FILE_BYTES = 32 * 1024 * 1024;
const MAX_EXPORT_CHUNKS = 64;
const EXPORT_FORMATS = Object.freeze({
  mp4: { method: 'exportMp4', ext: '.mp4' },
  'webm-alpha': { method: 'exportWebmAlpha', ext: '.webm' },
  'png-sequence': { method: 'exportPngSequence', ext: '.zip' },
});
/** Same caps as the Studio (`CELL_CAPTURE_LIMITS`, `CELL_GRID_MAX_DIM`): the tab is not trusted to respect them. */
const MAX_CELL_GRID_CHARS = 1024 * 1024;
const MAX_CELL_GRID_DIM = 400;
/** Base64 of 700 KiB (`DEPTH_MAP_INPUT_LIMITS.maxBytes`): fits the relay's 1 MB HTTP body. */
const MAX_DEPTH_BASE64_CHARS = Math.ceil((700 * 1024) / 3) * 4;
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const DEPTH_ACTIONS = Object.freeze(['set', 'clear', 'status']);
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

const ALLOWED_LIVE_METHOD_SET = new Set(ALLOWED_LIVE_METHODS);

const SCENES = [
  {
    id: 'humanoid_3d',
    name: 'Humanoid 3D ASCII',
    category: '3D & Humanoid',
    tag: 'HERO',
    description: 'Sculpted 3D cyber humanoid with poses, orbital halo rings, and 360-degree camera orbit.',
  },
  {
    id: 'model_3d',
    name: '3D Builder (VRM/GLB)',
    category: '3D & Humanoid',
    tag: '3D+',
    description: 'Build 3D scenes, pose humanoids, or load .vrm / .glb / .gltf / .obj models.',
  },
  {
    id: 'ribbons',
    name: 'Liquid Ribbons 3D',
    category: 'Procedural',
    tag: 'WAVE',
    description: 'Folded 3D sinusoidal ribbons with Fresnel reflections and specular highlights.',
  },
  {
    id: 'sdf_torus',
    name: 'Raymarched SDF 3D',
    category: 'Procedural',
    tag: 'SDF',
    description: 'Raymarched 3D Torus Knot & orbiting Metaballs with volumetric shading.',
  },
  {
    id: 'fluid_swirl',
    name: 'Fluid Swirl GPU',
    category: 'Fluid & Sim',
    tag: 'LIVE',
    description: 'Interactive ping-pong FBO fluid simulation reacting to pointer velocity.',
  },
  {
    id: 'curl_aurora',
    name: 'Curl Aurora Plasma',
    category: 'Procedural',
    tag: 'FBM',
    description: 'Domain-warped FBM fluid plasma with sinuous aurora borealis bands.',
  },
  {
    id: 'topo_waves',
    name: 'Topographic Ridge',
    category: 'Procedural',
    tag: 'MAP',
    description: 'Animated 3D contour elevation lines with high-contrast luminous ridges.',
  },
  {
    id: 'kinetic_text',
    name: 'Kinetic Text ASCII',
    category: 'Typography',
    tag: 'TXT',
    description: 'Transforms any word or brand mark into a wave-displaced ASCII typography canvas.',
  },
  {
    id: 'media_upload',
    name: 'Video / Photo / Cam',
    category: 'Media',
    tag: 'IO',
    description: 'Real-time ASCII conversion for uploaded images, MP4/WebM videos, or live webcam.',
  },
  {
    id: 'fire_embers',
    name: 'Fire & Embers',
    category: 'Fluid & Sim',
    tag: 'FIRE',
    description: 'Volumetric domain-warped FBM flames with blackbody thermal ramp, drifting embers and reactive wind.',
  },
  {
    id: 'water_caustics',
    name: 'Water & Caustics',
    category: 'Fluid & Sim',
    tag: 'H2O',
    description: 'Dual-layer animated Voronoi underwater caustics with Fresnel sky reflections and interactive ripples.',
  },
  {
    id: 'wind_flow',
    name: 'Wind Flow-Field',
    category: 'Fluid & Sim',
    tag: 'WIND',
    description: 'Analytical curl-noise aerodynamic flow field with layered silk ribbons, vortex wake and drifting motes.',
  },
];


const BLEND_MODES = ['normal', 'add', 'screen', 'difference', 'mask'];

const PRIMITIVE_KINDS = ['sphere', 'capsule', 'torus', 'box', 'octahedron', 'ring', 'text3d', 'svg3d'];

const EASING_TYPES = ['linear', 'easeInOut', 'elastic', 'spring'];

const PALETTES = [
  { id: 'glyphart_cosmic', name: 'GlyphArt Cosmic', colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'] },
  { id: 'molten_glass', name: 'Molten Glass', colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'] },
  { id: 'ice_chrome', name: 'Ice Chrome', colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'] },
  { id: 'ultraviolet', name: 'Ultraviolet', colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'] },
  { id: 'cyber_emerald', name: 'Terminal Mint', colors: ['#064e3b', '#10b981', '#5eead4', '#ecfdf5'] },
  { id: 'monochrome', name: 'Pure Silver', colors: ['#27272a', '#71717a', '#d4d4d8', '#ffffff'] },
];

const SCULPTURE_CATALOG = [
  // Animali (5)
  { id: 'wolf_lowpoly', name: 'Lupo Low-Poly', category: 'Animali', tag: 'LOW-POLY', accent: ['#1e3a8a', '#38bdf8', '#e0f2fe'], description: 'Faceted low-poly alpha wolf sculpture with sharp muzzle, ears, and polygonal mane.' },
  { id: 'butterfly_wings', name: 'Farfalla Alata', category: 'Animali', tag: 'ANIMATA', accent: ['#4c1d95', '#e879f9', '#38bdf8'], description: 'Animated symmetrical wings in flight with glowing veins and continuous 360° flap.' },
  { id: 'jellyfish_bio', name: 'Medusa Bioluminescente', category: 'Animali', tag: 'BIO-GLOW', accent: ['#0c4a6e', '#06b6d4', '#a855f7'], description: 'Pulsing translucent bell with floating sinusoidal tentacles and abyssal glow.' },
  { id: 'shark_mech', name: 'Squalo Meccanico', category: 'Animali', tag: 'MECHA', accent: ['#0f296b', '#0284c7', '#7dd3fc'], description: 'Armored cybernetic predator with sharp dorsal fin, articulated tail, and metallic sheen.' },
  { id: 'dragon_coil', name: 'Drago Orientale', category: 'Animali', tag: 'MITO 3D', accent: ['#7f1d1d', '#f97316', '#fde047'], description: 'Coiled eastern dragon serpent with sculpted scales, horns, and undulating motion.' },
  // Sci-Fi (5)
  { id: 'cyber_humanoid', name: 'Umanoide Cyber', category: 'Sci-Fi', tag: 'HERO 3D', accent: ['#1638b8', '#38bdf8', '#a855f7'], description: 'Futuristic sculpted humanoid figure with neon visor, orbital halo rings, and poses.' },
  { id: 'cyber_skull', name: 'Teschio Cyber', category: 'Sci-Fi', tag: 'CYBER', accent: ['#3b0764', '#ec4899', '#38bdf8'], description: 'Biomechanical skull with emissive sockets, neural plates, and articulated jaw.' },
  { id: 'space_rocket', name: 'Razzo Spaziale', category: 'Sci-Fi', tag: 'ORBITAL', accent: ['#1e3a8a', '#f97316', '#fbbf24'], description: 'Retro-futuristic orbital launcher with porthole, stabilizer fins, and lit thruster.' },
  { id: 'cyber_eye', name: 'Occhio Bionico', category: 'Sci-Fi', tag: 'SCANNER', accent: ['#064e3b', '#10b981', '#5eead4'], description: 'Mechanical iris with rotating aperture blades, optical scanner rings, and dynamic focus.' },
  { id: 'mech_drone', name: 'Drone Meccanico', category: 'Sci-Fi', tag: 'DRONE', accent: ['#0f172a', '#06b6d4', '#a855f7'], description: 'Autonomous recon probe with coaxial rotors, central glowing sensor, and hover attitude.' },
  // Natura (3)
  { id: 'bonsai_tree', name: 'Albero Bonsai', category: 'Natura', tag: 'ZEN 3D', accent: ['#064e3b', '#22c55e', '#bbf7d0'], description: 'Sculptural twisted bonsai trunk in a zen pot with layered foliage optimized for ASCII.' },
  { id: 'saturn_planet', name: 'Pianeta Saturno', category: 'Natura', tag: 'COSMOS', accent: ['#1e3a8a', '#ea580c', '#fbbf24'], description: 'Gas giant with atmospheric bands, tilted planetary rings, and orbiting micro-moons.' },
  { id: 'floating_crystal', name: 'Cristallo Fluttuante', category: 'Natura', tag: 'PRISM', accent: ['#2e1065', '#7c3aed', '#38bdf8'], description: 'Faceted prismatic monolith surrounded by levitating crystal shards and specular edges.' },
  // Arte & Simboli (3)
  { id: 'ancient_bust', name: 'Busto Classico', category: 'Arte & Simboli', tag: 'MARMO', accent: ['#27272a', '#a1a1aa', '#ffffff'], description: 'Hellenistic marble statue bust on pedestal, ideal for vaporwave and editorial ASCII.' },
  { id: 'pulsing_heart', name: 'Cuore Pulsante', category: 'Arte & Simboli', tag: 'PULSE', accent: ['#4c0519', '#f43f5e', '#fda4af'], description: 'Volumetric beating heart with organic rhythm, ideal for audio-reactive visuals.' },
  { id: 'dna_helix', name: 'Doppia Elica DNA', category: 'Arte & Simboli', tag: 'HELIX', accent: ['#064e3b', '#10b981', '#38bdf8'], description: 'Molecular double helix structure with rotating base-pair rungs and glowing nucleotides.' },
];

const SVG_3D_ICONS = [
  { id: 'svg_wolf', name: 'Lupo', category: 'Animali', color: '#38bdf8', description: 'Geometric wolf head ready for 3D extrusion.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#38bdf8" d="M22 14 L38 30 L50 26 L62 30 L78 14 L75 44 L86 58 L70 72 L50 88 L30 72 L14 58 L25 44 Z"/><path fill="#0a0a0f" d="M34 48 L44 52 L36 56 Z M66 48 L56 52 L64 56 Z M44 68 L56 68 L50 76 Z"/></svg>' },
  { id: 'svg_eagle', name: 'Aquila', category: 'Animali', color: '#fbbf24', description: 'Heraldic spread-wing eagle emblem with crisp geometry.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#fbbf24" d="M50 16 L58 28 L92 22 L80 42 L90 48 L72 56 L78 64 L58 64 L64 84 L50 76 L36 84 L42 64 L22 64 L28 56 L10 48 L20 42 L8 22 L42 28 Z"/></svg>' },
  { id: 'svg_dragon', name: 'Drago', category: 'Animali', color: '#f97316', description: 'High-contrast stylized winged dragon silhouette.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#f97316" d="M20 76 C18 54 30 34 48 22 L42 12 L58 18 L66 10 L68 24 L86 28 L76 38 L88 44 L70 50 C62 56 64 68 76 74 L60 86 C48 82 40 72 42 58 C34 62 32 72 36 82 Z"/></svg>' },
  { id: 'svg_butterfly', name: 'Farfalla', category: 'Animali', color: '#e879f9', description: 'Symmetrical butterfly silhouette balanced for 3D spin.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#e879f9" d="M50 38 C42 16 14 14 12 36 C10 52 26 58 38 56 C24 62 18 78 30 86 C42 92 48 76 50 64 C52 76 58 92 70 86 C82 78 76 62 62 56 C74 58 90 52 88 36 C86 14 58 16 50 38 Z"/><path fill="#ffffff" d="M47 26 L53 26 L52 74 L48 74 Z"/></svg>' },
  { id: 'svg_skull', name: 'Teschio', category: 'Sci-Fi & Cyber', color: '#ec4899', description: 'Minimalist cyber skull with carved sockets and jaw.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#ec4899" d="M50 12 C26 12 16 28 16 48 C16 62 24 70 30 74 L30 86 L40 86 L40 78 L46 78 L46 86 L54 86 L54 78 L60 78 L60 86 L70 86 L70 74 C76 70 84 62 84 48 C84 28 74 12 50 12 Z"/><path fill="#0a0a0f" d="M28 44 L44 44 L40 58 L28 56 Z M56 44 L72 44 L72 56 L60 58 Z M46 62 L54 62 L50 70 Z"/></svg>' },
  { id: 'svg_lightning', name: 'Fulmine', category: 'Simboli', color: '#fde047', description: 'High-voltage lightning bolt with crisp edges for Sobel edge detection.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#fde047" d="M58 8 L22 54 L46 54 L36 92 L78 44 L54 44 Z"/></svg>' },
  { id: 'svg_star', name: 'Stella', category: 'Simboli', color: '#38bdf8', description: 'Balanced 5-point star icon for 3D badges and heroes.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#38bdf8" d="M50 8 L61 36 L91 38 L68 57 L75 87 L50 71 L25 87 L32 57 L9 38 L39 36 Z"/></svg>' },
  { id: 'svg_heart', name: 'Cuore', category: 'Simboli', color: '#f43f5e', description: 'Solid symmetrical heart ready for glossy extrusion and bloom.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#f43f5e" d="M50 86 C46 82 14 58 14 34 C14 20 25 12 36 12 C44 12 48 18 50 23 C52 18 56 12 64 12 C75 12 86 20 86 34 C86 58 54 82 50 86 Z"/></svg>' },
  { id: 'svg_crown', name: 'Corona', category: 'Simboli', color: '#fbbf24', description: 'Three-point royal crown with sculpted base band.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#fbbf24" d="M12 72 L16 28 L36 48 L50 20 L64 48 L84 28 L88 72 Z M14 78 L86 78 L86 86 L14 86 Z"/></svg>' },
  { id: 'svg_rocket', name: 'Razzo', category: 'Sci-Fi & Cyber', color: '#fb923c', description: 'Vertical spacecraft with stabilizer fins and launch exhaust.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#fb923c" d="M50 8 C64 22 68 42 66 64 L80 76 L64 78 L58 72 L42 72 L36 78 L20 76 L34 64 C32 42 36 22 50 8 Z M42 78 L58 78 L50 94 Z"/><path fill="#0a0a0f" d="M50 32 C55 32 58 36 58 41 C58 46 55 50 50 50 C45 50 42 46 42 41 C42 36 45 32 50 32 Z"/></svg>' },
  { id: 'svg_cat', name: 'Gatto', category: 'Animali', color: '#a855f7', description: 'Stylized feline head with pointed ears and glowing eyes.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#a855f7" d="M22 18 L40 32 L60 32 L78 18 L82 54 C82 74 68 86 50 86 C32 86 18 74 18 54 Z"/><path fill="#0a0a0f" d="M32 50 L44 54 L34 58 Z M68 50 L56 54 L66 58 Z M46 64 L54 64 L50 70 Z"/></svg>' },
  { id: 'svg_owl', name: 'Civetta', category: 'Animali', color: '#2dd4bf', description: 'Geometric owl icon with circular eyes and folded silhouette.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#2dd4bf" d="M24 16 L38 26 L62 26 L76 16 L80 42 C82 66 70 84 50 88 C30 84 18 66 20 42 Z"/><path fill="#0a0a0f" d="M36 36 C42 36 46 40 46 46 C46 52 42 56 36 56 C30 56 26 52 26 46 C26 40 30 36 36 36 Z M64 36 C70 36 74 40 74 46 C74 52 70 56 64 56 C58 56 54 52 54 46 C54 40 58 36 64 36 Z M46 58 L54 58 L50 66 Z"/></svg>' },
  { id: 'svg_crystal', name: 'Cristallo', category: 'Sci-Fi & Cyber', color: '#67e8f9', description: 'Hexagonal faceted gem with hollow inner reflection.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#67e8f9" d="M50 8 L78 30 L72 72 L50 92 L28 72 L22 30 Z"/><path fill="#0a0a0f" d="M50 22 L64 36 L60 66 L50 78 L40 66 L36 36 Z"/></svg>' },
  { id: 'svg_guitar', name: 'Chitarra', category: 'Oggetti & Musica', color: '#f472b6', description: 'Tilted electric guitar silhouette for music and club visuals.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#f472b6" d="M78 10 L90 22 L82 30 L76 26 L56 46 C64 56 62 72 50 82 C38 92 22 90 14 80 C6 70 10 54 22 46 C30 40 38 40 46 42 L68 20 L66 14 Z"/><path fill="#0a0a0f" d="M36 58 C40 58 44 62 44 66 C44 70 40 74 36 74 C32 74 28 70 28 66 C28 62 32 58 36 58 Z"/></svg>' },
  { id: 'svg_shield', name: 'Scudo', category: 'Simboli', color: '#10b981', description: 'Cyber-tactical shield with inner chevron for security branding.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#10b981" d="M50 10 L84 22 L80 54 C76 74 64 84 50 92 C36 84 24 74 20 54 L16 22 Z"/><path fill="#0a0a0f" d="M50 26 L68 34 L65 54 C62 66 56 72 50 78 L50 26 Z"/></svg>' },
  { id: 'svg_atom', name: 'Atomo', category: 'Sci-Fi & Cyber', color: '#60a5fa', description: 'Central nucleus with crossed elliptical electron orbitals.', svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#60a5fa" d="M50 40 C56 40 60 44 60 50 C60 56 56 60 50 60 C44 60 40 56 40 50 C40 44 44 40 50 40 Z M50 12 C62 12 70 28 70 50 C70 72 62 88 50 88 C38 88 30 72 30 50 C30 28 38 12 50 12 Z M50 20 C42 20 37 33 37 50 C37 67 42 80 50 80 C58 80 63 67 63 50 C63 33 58 20 50 20 Z M12 50 C12 38 28 30 50 30 C72 30 88 38 88 50 C88 62 72 70 50 70 C28 70 12 62 12 50 Z M20 50 C20 58 33 63 50 63 C67 63 80 58 80 50 C80 42 67 37 50 37 C33 37 20 42 20 50 Z"/></svg>' },
];

const KHRONOS_BASE = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models';

const CC0_ONLINE_MODELS = [
  { id: 'khronos_fox', name: 'Fox (Animated)', category: 'Animali', format: 'GLB', license: 'CC0 1.0', animated: true, sizeLabel: '260 KB', url: `${KHRONOS_BASE}/Fox/glTF-Binary/Fox.glb`, description: 'Rigged low-poly fox with Survey, Walk, and Run skeletal animations.' },
  { id: 'khronos_damaged_helmet', name: 'Damaged Helmet', category: 'Sci-Fi', format: 'GLB', license: 'CC BY-NC / Khronos', animated: false, sizeLabel: '3.7 MB', url: `${KHRONOS_BASE}/DamagedHelmet/glTF-Binary/DamagedHelmet.glb`, description: 'Iconic PBR sci-fi helmet with metallic scratches, glossy visor, and emissive rim.' },
  { id: 'khronos_avocado', name: 'Avocado', category: 'Oggetti', format: 'GLB', license: 'CC0 1.0', animated: false, sizeLabel: '8.1 MB', url: `${KHRONOS_BASE}/Avocado/glTF-Binary/Avocado.glb`, description: 'Photorealistic organic PBR model with rough skin and glossy pit.' },
  { id: 'khronos_duck', name: 'Duck', category: 'Animali', format: 'GLB', license: 'SCEA / Open', animated: false, sizeLabel: '120 KB', url: `${KHRONOS_BASE}/Duck/glTF-Binary/Duck.glb`, description: 'Classic lightweight COLLADA/glTF rubber duck for fast ASCII shader testing.' },
  { id: 'khronos_lantern', name: 'Lantern', category: 'Oggetti', format: 'GLB', license: 'CC0 1.0', animated: false, sizeLabel: '9.4 MB', url: `${KHRONOS_BASE}/Lantern/glTF-Binary/Lantern.glb`, description: 'Vintage wrought-iron lantern with glass panels and glowing inner light.' },
  { id: 'khronos_brainstem', name: 'BrainStem (Animated)', category: 'Personaggi', format: 'GLB', license: 'Khronos Sample', animated: true, sizeLabel: '1.5 MB', url: `${KHRONOS_BASE}/BrainStem/glTF-Binary/BrainStem.glb`, description: 'Mechanical humanoid automaton with multi-joint skinning and walk cycle.' },
  { id: 'khronos_cesium_man', name: 'CesiumMan (Animated)', category: 'Personaggi', format: 'GLB', license: 'Apache 2.0 / CC', animated: true, sizeLabel: '540 KB', url: `${KHRONOS_BASE}/CesiumMan/glTF-Binary/CesiumMan.glb`, description: 'Compact 3D walking character reactive to all GlyphArt post-process styles.' },
  { id: 'khronos_barramundi_fish', name: 'Barramundi Fish', category: 'Animali', format: 'GLB', license: 'CC0 1.0', animated: false, sizeLabel: '10.6 MB', url: `${KHRONOS_BASE}/BarramundiFish/glTF-Binary/BarramundiFish.glb`, description: 'Tropical PBR fish with detailed scales and metallic fin speculars.' },
  { id: 'khronos_suzanne', name: 'Suzanne', category: 'Animali', format: 'GLTF', license: 'CC0 / Blender', animated: false, sizeLabel: '1.8 MB', url: `${KHRONOS_BASE}/Suzanne/glTF/Suzanne.gltf`, description: 'Blender monkey mascot with PBR normal maps for testing Sobel & Braille.' },
  { id: 'khronos_water_bottle', name: 'WaterBottle', category: 'Oggetti', format: 'GLB', license: 'CC0 1.0', animated: false, sizeLabel: '8.6 MB', url: `${KHRONOS_BASE}/WaterBottle/glTF-Binary/WaterBottle.glb`, description: 'Minimalist high-contrast PBR bottle for product showcases and halftone.' },
  { id: 'khronos_boombox', name: 'BoomBox', category: 'Oggetti', format: 'GLB', license: 'CC0 1.0', animated: false, sizeLabel: '10.5 MB', url: `${KHRONOS_BASE}/BoomBox/glTF-Binary/BoomBox.glb`, description: 'Retro 80s portable stereo with sculpted speakers and emissive panel.' },
  { id: 'khronos_flight_helmet', name: 'FlightHelmet', category: 'Sci-Fi', format: 'GLTF', license: 'CC0 1.0', animated: false, sizeLabel: '15 MB', url: `${KHRONOS_BASE}/FlightHelmet/glTF/FlightHelmet.gltf`, description: 'Vintage aviator helmet on stand with transmissive goggles, leather, and metal.' },
];

const TEMPLATE_CATEGORIES = [
  'SaaS Hero',
  'Cyber Humanoid',
  'Animali & Natura',
  'Oggetti & Sci-Fi',
  'Audio & VFX',
  'Retro CRT',
  '3D Showcase',
  'Typography',
];

const TEMPLATES_CATALOG = [
  // 1. SaaS Hero (8)
  { id: 'saas_glyphart_flagship', name: 'GlyphArt Cosmic Hero', category: 'SaaS Hero', badge: 'MULTI-LAYER', scene: 'humanoid_3d', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'], description: 'Umanoide 3D con sfondo Curl Aurora in blend Screen, bloom cosmico e trigger scroll pronti per landing AI.' },
  { id: 'saas_liquid_ribbon', name: 'Liquid Chrome Mesh', category: 'SaaS Hero', badge: 'BLOOM', scene: 'ribbons', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'], description: 'Nastri 3D fluidi ad alto contrasto con riflessi Ice Chrome, micro-aberration e bloom setoso per header SaaS.' },
  { id: 'saas_topo_braille', name: 'Topographic Data Grid', category: 'SaaS Hero', badge: 'BRAILLE', scene: 'topo_waves', renderStyle: 'braille_dots', builtInSculpture: 'cyber_humanoid', colors: ['#064e3b', '#10b981', '#5eead4', '#ecfdf5'], description: 'Curve di livello 3D in matrice Braille ad alta densità con palette emerald per dashboard fintech e dev-tools.' },
  { id: 'saas_aurora_banner', name: 'Aurora Halftone Hero', category: 'SaaS Hero', badge: 'HALFTONE', scene: 'curl_aurora', renderStyle: 'halftone', builtInSculpture: 'cyber_humanoid', colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'], description: 'Plasma Curl Aurora in retino Halftone combinato con layer tipografico in Add per hero ad alto impatto.' },
  { id: 'saas_quantum_stack', name: 'Quantum 3-Layer Stack', category: 'SaaS Hero', badge: 'N-LAYER', scene: 'ribbons', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#1e1b4b', '#38bdf8', '#818cf8', '#ffffff'], description: 'Stack N-Layer v5.5 con Liquid Ribbons, Curl Aurora in Screen e Topographic Ridge in loop perfetto da 8s.' },
  { id: 'saas_prism_crystal', name: 'Prism SaaS Monolith', category: 'SaaS Hero', badge: 'LOOP 3D', scene: 'model_3d', renderStyle: 'braille_dots', builtInSculpture: 'floating_crystal', colors: ['#0f172a', '#6366f1', '#67e8f9', '#ffffff'], description: 'Cristallo 3D fluttuante renderizzato in Braille HD con sfondo aurora in N-Layer per hero AI e Web3.' },
  { id: 'saas_editorial_atkinson', name: 'Swiss Editorial Grid', category: 'SaaS Hero', badge: 'ATKINSON', scene: 'topo_waves', renderStyle: 'atkinson', builtInSculpture: 'cyber_humanoid', colors: ['#18181b', '#71717a', '#d4d4d8', '#ffffff'], description: 'Onde topografiche ultra-pulite in dithering Atkinson argento con loop continuo per siti design e studio.' },
  { id: 'saas_neon_pixel_wave', name: 'HyperGrid Pixel Hero', category: 'SaaS Hero', badge: 'PIXEL', scene: 'fluid_swirl', renderStyle: 'pixel', builtInSculpture: 'cyber_humanoid', colors: ['#2e1065', '#a855f7', '#38bdf8', '#f5f3ff'], description: 'Fluido GPU tassellato in Pixel Mosaic con banner tipografico in Screen per launch page creative.' },
  // 2. Cyber Humanoid (8)
  { id: 'hum_astral_levitation', name: 'Astral Levitation', category: 'Cyber Humanoid', badge: 'POSE 3D', scene: 'humanoid_3d', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'], description: 'Posa levitante con anelli orbitali accelerati, particelle 3D e scie luminose per showcase futuristici.' },
  { id: 'hum_zen_singularity', name: 'Zen Singularity', category: 'Cyber Humanoid', badge: 'BRAILLE', scene: 'humanoid_3d', renderStyle: 'braille_dots', builtInSculpture: 'cyber_humanoid', colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'], description: 'Figura in meditazione scolpita in Braille Matrix dorato con sfondo topografico morbido in Screen.' },
  { id: 'hum_glitch_sentinel', name: 'Glitch Sentinel 2099', category: 'Cyber Humanoid', badge: 'VFX', scene: 'humanoid_3d', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#3b0764', '#ec4899', '#38bdf8', '#ffffff'], description: 'Sentinella cyberpunk in posa T-Pose con Sobel Edge affilato, row-tear glitch, RGB split e scanlines.' },
  { id: 'hum_holo_host', name: 'Hologram AI Host', category: 'Cyber Humanoid', badge: 'MULTI-LAYER', scene: 'humanoid_3d', renderStyle: 'halftone', builtInSculpture: 'cyber_humanoid', colors: ['#0c4a6e', '#06b6d4', '#67e8f9', '#f0f9ff'], description: 'Assistente olografico in posa saluto renderizzato in Halftone ciano con nastri energetici in Add.' },
  { id: 'hum_android_sculpture', name: 'Cyber Android Core', category: 'Cyber Humanoid', badge: 'N-LAYER', scene: 'model_3d', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#1638b8', '#0ea5e9', '#e879f9', '#ffffff'], description: 'Scultura 3D Cyber Humanoid illuminata PBR con stack N-Layer di nastri liquidi e creste dati.' },
  { id: 'hum_ghost_shell', name: 'Ghost in the Shell', category: 'Cyber Humanoid', badge: 'PIXEL', scene: 'humanoid_3d', renderStyle: 'pixel', builtInSculpture: 'cyber_humanoid', colors: ['#022c22', '#10b981', '#67e8f9', '#ecfdf5'], description: 'Sagoma umanoide in Pixel Mosaic con scie fosforo lunghe, glitch intermittente e scanlines terminale.' },
  { id: 'hum_monolith_dither', name: 'Noir Android Dither', category: 'Cyber Humanoid', badge: 'ATKINSON', scene: 'humanoid_3d', renderStyle: 'atkinson', builtInSculpture: 'cyber_humanoid', colors: ['#18181b', '#71717a', '#d4d4d8', '#ffffff'], description: 'Ritratto umanoide in posa scultorea con dithering Atkinson bianco-nero, alto contrasto e aura bloom.' },
  { id: 'hum_solar_oracle', name: 'Solar Oracle Loop', category: 'Cyber Humanoid', badge: 'LOOP 8S', scene: 'humanoid_3d', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'], description: 'Oracolo solare in loop continuo da 8 secondi con palette Molten Glass, aurora calda e particelle dorate.' },
  // 3. Animali & Natura (8)
  { id: 'nat_wolf_alpha', name: 'Cyber Wolf Alpha', category: 'Animali & Natura', badge: 'SCULPT 3D', scene: 'model_3d', renderStyle: 'ascii', builtInSculpture: 'wolf_lowpoly', colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'], description: 'Lupo low-poly 3D scolpito con edge detection Sobel, riflessi Ice Chrome e rotazione in seamless loop.' },
  { id: 'nat_wolf_dither', name: 'Arctic Wolf Atkinson', category: 'Animali & Natura', badge: 'ATKINSON', scene: 'model_3d', renderStyle: 'atkinson', builtInSculpture: 'wolf_lowpoly', colors: ['#0f172a', '#64748b', '#cbd5e1', '#ffffff'], description: 'Lupo poligonale in stile stampa editoriale Atkinson con sfumature ghiaccio e scia soffice.' },
  { id: 'nat_butterfly_neon', name: 'Neon Morpho Butterfly', category: 'Animali & Natura', badge: 'N-LAYER', scene: 'model_3d', renderStyle: 'halftone', builtInSculpture: 'butterfly_wings', colors: ['#4c1d95', '#e879f9', '#38bdf8', '#fdf4ff'], description: 'Farfalla 3D in battito d’ali renderizzata in Halftone magenta-ciano con stack N-Layer di aurora e nastri.' },
  { id: 'nat_jellyfish_abyss', name: 'Abyssal Bioluminescence', category: 'Animali & Natura', badge: 'BRAILLE', scene: 'model_3d', renderStyle: 'braille_dots', builtInSculpture: 'jellyfish_bio', colors: ['#082f49', '#06b6d4', '#a855f7', '#e0f2fe'], description: 'Medusa bioluminescente 3D in matrice Braille finissima con scie liquide profonde e loop ipnotico.' },
  { id: 'nat_shark_cyber', name: 'Apex Mecha Shark', category: 'Animali & Natura', badge: 'MECHA 3D', scene: 'model_3d', renderStyle: 'ascii', builtInSculpture: 'shark_mech', colors: ['#0f296b', '#0284c7', '#38bdf8', '#ffffff'], description: 'Squalo meccanico 3D con glifi Tech/Code, edge detection metallico, glitch tactico e RGB split.' },
  { id: 'nat_dragon_imperial', name: 'Imperial Fire Dragon', category: 'Animali & Natura', badge: 'N-LAYER', scene: 'model_3d', renderStyle: 'ascii', builtInSculpture: 'dragon_coil', colors: ['#450a0a', '#ea580c', '#fbbf24', '#ffffff'], description: 'Drago orientale a spirale in fiamme Molten Glass con stack N-Layer fluido e bloom cinematografico.' },
  { id: 'nat_bonsai_zen', name: 'Zen Bonsai Matrix', category: 'Animali & Natura', badge: 'ZEN LOOP', scene: 'model_3d', renderStyle: 'braille_dots', builtInSculpture: 'bonsai_tree', colors: ['#064e3b', '#10b981', '#86efac', '#ecfdf5'], description: 'Albero Bonsai 3D scolpito in Braille verde smeraldo con onde topografiche calme in seamless loop.' },
  { id: 'nat_dragon_pixel', name: '8-Bit Arcade Dragon', category: 'Animali & Natura', badge: 'PIXEL', scene: 'model_3d', renderStyle: 'pixel', builtInSculpture: 'dragon_coil', colors: ['#4c0519', '#f43f5e', '#fbbf24', '#fffbeb'], description: 'Drago 3D in stile Pixel Mosaic 16-bit con palette cremisi-oro, glitch leggero e scanlines arcade.' },
  // 4. Oggetti & Sci-Fi (8)
  { id: 'scifi_cyber_skull', name: 'Neon Cyber Skull', category: 'Oggetti & Sci-Fi', badge: 'CYBER 3D', scene: 'model_3d', renderStyle: 'ascii', builtInSculpture: 'cyber_skull', colors: ['#3b0764', '#ec4899', '#38bdf8', '#ffffff'], description: 'Teschio cyber 3D ad alto impatto con glifi ASCII HD, row-tear glitch, aberrazione RGB e bloom neon.' },
  { id: 'scifi_saturn_rings', name: 'Saturn Orbital Loop', category: 'Oggetti & Sci-Fi', badge: 'HALFTONE', scene: 'model_3d', renderStyle: 'halftone', builtInSculpture: 'saturn_planet', colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'], description: 'Saturno 3D con anelli inclinati in retino Halftone caldo, sfondo aurora e orbita in loop perfetto da 8s.' },
  { id: 'scifi_dna_helix', name: 'Quantum DNA Helix', category: 'Oggetti & Sci-Fi', badge: 'AUDIO 3D', scene: 'model_3d', renderStyle: 'braille_dots', builtInSculpture: 'dna_helix', colors: ['#064e3b', '#10b981', '#38bdf8', '#ecfdf5'], description: 'Doppia elica 3D scolpita in Braille Matrix reattiva all’audio con bagliore biotecnologico smeraldo-ciano.' },
  { id: 'scifi_space_rocket', name: 'Retro Orbital Rocket', category: 'Oggetti & Sci-Fi', badge: 'PIXEL', scene: 'model_3d', renderStyle: 'pixel', builtInSculpture: 'space_rocket', colors: ['#1e3a8a', '#f97316', '#fde047', '#ffffff'], description: 'Razzo spaziale 3D in Pixel Mosaic con scia motore accesa, stelle particellari e loop orbitale da 6s.' },
  { id: 'scifi_floating_crystal', name: 'Astral Prism Crystal', category: 'Oggetti & Sci-Fi', badge: 'N-LAYER', scene: 'model_3d', renderStyle: 'ascii', builtInSculpture: 'floating_crystal', colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'], description: 'Cristallo prismatico 3D sospeso in stack N-Layer con SDF Torus e Liquid Ribbons in blend Add.' },
  { id: 'scifi_cyber_eye', name: 'Bionic Optic Scanner', category: 'Oggetti & Sci-Fi', badge: 'SCANNER', scene: 'model_3d', renderStyle: 'ascii', builtInSculpture: 'cyber_eye', colors: ['#022c22', '#10b981', '#5eead4', '#ecfdf5'], description: 'Occhio bionico 3D con iride rotante, glifi Tech/Code, scanlines tattiche e micro-glitch di scansione.' },
  { id: 'scifi_pulsing_heart', name: 'Cyber Heartbeat Core', category: 'Oggetti & Sci-Fi', badge: 'AUDIO FX', scene: 'model_3d', renderStyle: 'halftone', builtInSculpture: 'pulsing_heart', colors: ['#4c0519', '#f43f5e', '#fda4af', '#fff1f2'], description: 'Cuore volumetrico pulsante in retino Halftone cremisi-rosa pilotato dai bassi audio con scia luminosa.' },
  { id: 'scifi_mech_drone', name: 'Recon Mech Drone', category: 'Oggetti & Sci-Fi', badge: 'ATKINSON', scene: 'model_3d', renderStyle: 'atkinson', builtInSculpture: 'mech_drone', colors: ['#0f172a', '#06b6d4', '#a855f7', '#f0f9ff'], description: 'Drone meccanico 3D in dithering Atkinson blu-ciano sovrapposto a curve topografiche radar in Screen.' },
  // 5. Audio & VFX (7)
  { id: 'vfx_bass_kaleido', name: 'Bass Kaleidoscope Club', category: 'Audio & VFX', badge: 'AUDIO FX', scene: 'fluid_swirl', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#4c1d95', '#e879f9', '#38bdf8', '#ffffff'], description: 'Fluido GPU a 6 segmenti caleidoscopici pilotato in tempo reale da bassi, medi e alti con scie lunghe.' },
  { id: 'vfx_cyber_tunnel_glsl', name: 'Warp Tunnel GLSL', category: 'Audio & VFX', badge: 'GLSL', scene: 'curl_aurora', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#0f172a', '#06b6d4', '#a855f7', '#ffffff'], description: 'Shader GLSL custom a tunnel iperspaziale reattivo a mouse e audio, filtrato dal motore ASCII HD 64.' },
  { id: 'vfx_blackhole_shader', name: 'Event Horizon Shader', category: 'Audio & VFX', badge: 'GLSL', scene: 'sdf_torus', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'], description: 'Buco nero procedurale in GLSL con disco di accrescimento incandescente, photon ring e bloom cinematografico.' },
  { id: 'vfx_dna_synth', name: 'Bio-Synth DNA Pulse', category: 'Audio & VFX', badge: 'GLSL', scene: 'fluid_swirl', renderStyle: 'braille_dots', builtInSculpture: 'cyber_humanoid', colors: ['#064e3b', '#10b981', '#38bdf8', '#ecfdf5'], description: 'Doppia elica GLSL in Braille Matrix con modulazione audio su scala, intensità e bagliore biologico.' },
  { id: 'vfx_plasma_rave', name: 'Plasma Ring Rave', category: 'Audio & VFX', badge: 'GLSL', scene: 'curl_aurora', renderStyle: 'halftone', builtInSculpture: 'cyber_humanoid', colors: ['#1638b8', '#38bdf8', '#f43f5e', '#ffffff'], description: 'Shader GLSL Plasma Rings in Halftone a 8 segmenti caleidoscopici con audio-reattività esplosiva per live VJ.' },
  { id: 'vfx_hyper_mirror', name: 'Hyper Mirror 3-Layer', category: 'Audio & VFX', badge: 'N-LAYER', scene: 'fluid_swirl', renderStyle: 'pixel', builtInSculpture: 'cyber_humanoid', colors: ['#1e1b4b', '#ec4899', '#22d3ee', '#ffffff'], description: 'Simmetria X+Y in Pixel Mosaic che fonde Fluid Swirl, Ribbons e SDF Torus in un mandala audio-reattivo.' },
  { id: 'vfx_sub_bass_dither', name: 'Sub-Bass Atkinson Strobe', category: 'Audio & VFX', badge: 'ATKINSON', scene: 'sdf_torus', renderStyle: 'atkinson', builtInSculpture: 'cyber_humanoid', colors: ['#18181b', '#f43f5e', '#e4e4e7', '#ffffff'], description: 'Torus SDF con torsione estrema in dithering Atkinson ad alto contrasto, glitch sui bassi e RGB split.' },
  // 6. Retro CRT (7)
  { id: 'crt_mac_1984', name: 'Macintosh 1984 Dither', category: 'Retro CRT', badge: 'ATKINSON', scene: 'sdf_torus', renderStyle: 'atkinson', builtInSculpture: 'cyber_humanoid', colors: ['#18181b', '#71717a', '#d4d4d8', '#ffffff'], description: 'Omaggio al dithering Atkinson monocromatico originale con scultura SDF 3D e micro-scanlines vintage.' },
  { id: 'crt_matrix_mainframe', name: 'Matrix Mainframe CRT', category: 'Retro CRT', badge: 'GLSL', scene: 'curl_aurora', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#022c22', '#059669', '#34d399', '#ecfdf5'], description: 'Pioggia digitale GLSL con glifi Binary/Hex, celle ANSI illuminate, phosphor trails e tubo catodico verde.' },
  { id: 'crt_arcade_mosaic', name: 'Arcade 8-Bit Mosaic', category: 'Retro CRT', badge: 'PIXEL', scene: 'ribbons', renderStyle: 'pixel', builtInSculpture: 'cyber_humanoid', colors: ['#312e81', '#f43f5e', '#fbbf24', '#ffffff'], description: 'Tassellatura Pixel / Mosaic a 4 quadranti simmetrici con aberrazione cromatica e scanlines da cabinato.' },
  { id: 'crt_amber_vt100', name: 'Phosphor Amber VT100', category: 'Retro CRT', badge: 'CRT', scene: 'topo_waves', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#451a03', '#d97706', '#fbbf24', '#fef3c7'], description: 'Terminale ambra anni ’80 con creste topografiche a soli simboli, sfondo ANSI caldo e forte vignettatura.' },
  { id: 'crt_vhs_skull', name: 'VHS Tracking Skull', category: 'Retro CRT', badge: 'VHS FX', scene: 'model_3d', renderStyle: 'ascii', builtInSculpture: 'cyber_skull', colors: ['#1e1b4b', '#f43f5e', '#22d3ee', '#ffffff'], description: 'Teschio 3D su nastro VHS rovinato con celle ANSI, forti scanlines, row-tear glitch e deriva cromatica.' },
  { id: 'crt_gameboy_pocket', name: 'Handheld Dot Matrix', category: 'Retro CRT', badge: 'PIXEL', scene: 'ribbons', renderStyle: 'pixel', builtInSculpture: 'cyber_humanoid', colors: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'], description: 'Schermo LCD portatile anni ’90 a 4 toni oliva in Pixel Mosaic con nastri fluidi in loop continuo.' },
  { id: 'crt_commodore_braille', name: 'Teletext Braille C64', category: 'Retro CRT', badge: 'BRAILLE', scene: 'curl_aurora', renderStyle: 'braille_dots', builtInSculpture: 'cyber_humanoid', colors: ['#172554', '#2563eb', '#93c5fd', '#eff6ff'], description: 'Estetica home-computer anni ’80 in Braille Matrix blu-ciano con sfondo ANSI e scanlines catodiche.' },
  // 7. 3D Showcase (7)
  { id: 'show_chrome_torus', name: 'Chrome Torus Raymarch', category: '3D Showcase', badge: 'SDF 3D', scene: 'sdf_torus', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'], description: 'Scultura Torus Knot in raymarching SDF con torsione continua, edge Sobel precisi e riflessi ghiaccio.' },
  { id: 'show_vrm_stage', name: 'VRM / GLB Stage Pro', category: '3D Showcase', badge: '3D STAGE', scene: 'model_3d', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'], description: 'Palco 3D calibrato in modalità colori originali (Source) per importare avatar .VRM o modelli .GLB/.OBJ.' },
  { id: 'show_molten_orbit', name: 'Molten Glass Orbit', category: '3D Showcase', badge: 'HALFTONE', scene: 'sdf_torus', renderStyle: 'halftone', builtInSculpture: 'cyber_humanoid', colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'], description: 'Metaballs e nodi 3D fusi in stile Halftone Dots incandescente con distorsione onda e bloom elevato.' },
  { id: 'show_dual_dimension', name: 'Dual-Layer Sculpture', category: '3D Showcase', badge: 'MULTI-LAYER', scene: 'sdf_torus', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'], description: 'Compositing in modalità Difference tra scultura SDF 3D e umanoide orbitante per geometrie surreali.' },
  { id: 'show_marble_bust', name: 'Classical Marble Bust', category: '3D Showcase', badge: 'MARMO 3D', scene: 'model_3d', renderStyle: 'ascii', builtInSculpture: 'ancient_bust', colors: ['#27272a', '#71717a', '#e4e4e7', '#ffffff'], description: 'Statua classica 3D in marmo ASCII HD 64 con luce PBR museale, edge Sobel scolpiti e seamless loop 8s.' },
  { id: 'show_vaporwave_statue', name: 'Vaporwave Bust Halftone', category: '3D Showcase', badge: 'N-LAYER', scene: 'model_3d', renderStyle: 'halftone', builtInSculpture: 'ancient_bust', colors: ['#4c1d95', '#ec4899', '#22d3ee', '#fdf4ff'], description: 'Busto classico in retino Halftone neon rosa-ciano fuso con griglia topografica e nastri in N-Layer.' },
  { id: 'show_braille_monolith', name: 'Braille SDF Totem', category: '3D Showcase', badge: 'BRAILLE', scene: 'sdf_torus', renderStyle: 'braille_dots', builtInSculpture: 'cyber_humanoid', colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'], description: 'Scultura SDF con torsione armonica resa in punti Braille ultra-densi con riflessi ghiaccio in loop 6s.' },
  // 8. Typography (7)
  { id: 'typo_kinetic_brand', name: 'Kinetic Brand Wave', category: 'Typography', badge: 'KINETIC', scene: 'kinetic_text', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'], description: 'Tipografia bold animata con wave-warp fluido, bloom cosmico e RGB split ideale per titoli di lancio.' },
  { id: 'typo_editorial_print', name: 'Editorial Print Poster', category: 'Typography', badge: 'HALFTONE', scene: 'kinetic_text', renderStyle: 'halftone', builtInSculpture: 'cyber_humanoid', colors: ['#18181b', '#f43f5e', '#fb923c', '#fff7ed'], description: 'Poster quadrato 1:1 in retino Halftone editoriale con maschera Luma sui Liquid Ribbons in movimento.' },
  { id: 'typo_cyber_glitch', name: 'Glitch Headline 404', category: 'Typography', badge: 'VFX', scene: 'kinetic_text', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#0f172a', '#22d3ee', '#e879f9', '#ffffff'], description: 'Titolo Binary/Hex squarciato da row-tear glitch aggressivo, RGB split estremo e scanlines al neon.' },
  { id: 'typo_atkinson_manifesto', name: 'Atkinson Manifesto', category: 'Typography', badge: 'ATKINSON', scene: 'kinetic_text', renderStyle: 'atkinson', builtInSculpture: 'cyber_humanoid', colors: ['#27272a', '#71717a', '#d4d4d8', '#ffffff'], description: 'Tipografia d’autore in dithering Atkinson argento puro fusa con curve topografiche animate in Screen.' },
  { id: 'typo_braille_ticker', name: 'Braille Pulse Title', category: 'Typography', badge: 'BRAILLE', scene: 'kinetic_text', renderStyle: 'braille_dots', builtInSculpture: 'cyber_humanoid', colors: ['#064e3b', '#10b981', '#5eead4', '#ecfdf5'], description: 'Headline cinetica in matrice Braille reattiva al beat musicale con wave-warp fluido e glow smeraldo.' },
  { id: 'typo_pixel_arcade', name: '8-Bit Arcade Title', category: 'Typography', badge: 'PIXEL', scene: 'kinetic_text', renderStyle: 'pixel', builtInSculpture: 'cyber_humanoid', colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'], description: 'Schermata titolo 16:9 in Pixel Mosaic fuoco e oro con scanlines CRT e loop pronto per intro video.' },
  { id: 'typo_trilayer_poster', name: 'Tri-Layer Vertical Poster', category: 'Typography', badge: 'N-LAYER', scene: 'kinetic_text', renderStyle: 'ascii', builtInSculpture: 'cyber_humanoid', colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'], description: 'Poster verticale 9:16 per Reels/TikTok con testo cinetico fuso a Curl Aurora e Ribbons in stack N-Layer.' },
];

const DEFAULT_GLSL_SHADER = `// Shadertoy-compatible Live GLSL Lab
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / min(iResolution.x, iResolution.y);
  float t = iTime * 0.9;
  float wave = sin(length(uv) * 18.0 - t * 3.5) * 0.5 + 0.5;
  vec3 col = mix(vec3(0.08, 0.22, 0.72), vec3(0.22, 0.75, 0.98), wave);
  fragColor = vec4(col, 1.0);
}`;

const SCENE_IDS = new Set(SCENES.map((s) => s.id));
const STYLE_IDS = new Set(RENDER_STYLES.map((s) => s.id));
const BLEND_IDS = new Set(BLEND_MODES);
const SCULPTURE_IDS = new Set(SCULPTURE_CATALOG.map((s) => s.id));
const PRIMITIVE_KIND_SET = new Set(PRIMITIVE_KINDS);
const EASING_SET = new Set(EASING_TYPES);

const TOOLS = [
  {
    name: 'list_scenes',
    description:
      'Returns all 9 GlyphArt Studio scenes, 5 render styles (ascii, halftone, pixel, atkinson, braille_dots), and curated 4-color palettes.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'create_preset_url',
    description:
      'Generates a live GlyphArt Studio #preset=<base64> shareable URL hash and normalized StudioConfig JSON payload.',
    inputSchema: {
      type: 'object',
      properties: {
        scene: {
          type: 'string',
          enum: [...SCENE_IDS],
          description: 'Primary scene identifier (default: humanoid_3d).',
        },
        renderStyle: {
          type: 'string',
          enum: [...STYLE_IDS],
          description: 'Post-process render style (default: ascii).',
        },
        colors: {
          type: 'array',
          items: { type: 'string' },
          minItems: 4,
          maxItems: 4,
          description: '4 hex colors ordered from dark shadow to bright highlight.',
        },
        bloom: { type: 'number', minimum: 0, maximum: 1, description: 'Unreal bloom strength (0..1).' },
        glitch: { type: 'number', minimum: 0, maximum: 1, description: 'ASCII row-tear glitch strength (0..1).' },
        kineticText: { type: 'string', description: 'Text rendered when scene is kinetic_text.' },
        seamlessLoop: { type: 'boolean', description: 'Enable smooth seamless looping.' },
        loopDuration: { type: 'number', minimum: 2, maximum: 16, description: 'Loop duration in seconds.' },
        overlay: {
          type: 'object',
          description: 'Optional secondary compositor layer configuration.',
          properties: {
            enabled: { type: 'boolean' },
            scene: { type: 'string', enum: [...SCENE_IDS] },
            opacity: { type: 'number', minimum: 0, maximum: 1 },
            blendMode: { type: 'string', enum: BLEND_MODES },
            scale: { type: 'number', minimum: 0.4, maximum: 2.5 },
            speed: { type: 'number', minimum: 0.1, maximum: 3.0 },
          },
          additionalProperties: false,
        },
        baseUrl: {
          type: 'string',
          description: 'Optional base URL prefix for the returned shareUrl (default: https://andreafinazziinfo.github.io/glyphart-studio/).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'validate_glsl_shader',
    description:
      'Performs static WebGL1 GLSL ES 1.00 safety checks and Shadertoy mainImage() lint validation for GlyphArt Studio Live GLSL Lab.',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'GLSL Shadertoy fragment code containing void mainImage(out vec4 fragColor, in vec2 fragCoord).',
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
  {
    name: 'generate_embed_tag',
    description:
      'Generates a ready-to-paste <glyph-player> HTML snippet (with @glyphart/player ESM loader) for React, Webflow, Framer, or vanilla HTML.',
    inputSchema: {
      type: 'object',
      properties: {
        scene: { type: 'string', enum: [...SCENE_IDS] },
        renderStyle: { type: 'string', enum: [...STYLE_IDS] },
        colors: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 },
        cellSize: { type: 'number', minimum: 4, maximum: 32 },
        speed: { type: 'number', minimum: 0, maximum: 5 },
        intensity: { type: 'number', minimum: 0.1, maximum: 3 },
        bloom: { type: 'number', minimum: 0, maximum: 1 },
        trails: { type: 'number', minimum: 0, maximum: 0.92 },
        rgbSplit: { type: 'number', minimum: 0, maximum: 1 },
        glitch: { type: 'number', minimum: 0, maximum: 1 },
        seamlessLoop: { type: 'boolean' },
        loopDuration: { type: 'number', minimum: 2, maximum: 16 },
        autoPause: { type: 'boolean' },
        scrollReactive: { type: 'boolean' },
        hoverBoost: { type: 'boolean' },
        kineticText: { type: 'string' },
        width: { type: 'string', description: 'CSS width (default: 100%).' },
        height: { type: 'string', description: 'CSS height (default: 520px).' },
        cdnUrl: {
          type: 'string',
          description: 'Optional ESM module URL (default: https://esm.sh/@glyphart/player@6.0.0).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_sculptures_and_assets',
    description:
      'Returns all 16 offline procedural 3D sculptures, 16 SVG-to-3D extrudable icons, and 12 online .glb/.gltf models, licenses vary (see catalogue); optional category filters.',
    inputSchema: {
      type: 'object',
      properties: {
        sculptureCategory: {
          type: 'string',
          description: 'Optional sculpture category filter (Animali, Sci-Fi, Natura, Arte & Simboli).',
        },
        svgCategory: {
          type: 'string',
          description: 'Optional SVG icon category filter (Animali, Sci-Fi & Cyber, Simboli, Oggetti & Musica).',
        },
        onlineCategory: {
          type: 'string',
          description: 'Optional CC0 online model category filter (Animali, Personaggi, Sci-Fi, Oggetti).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_templates',
    description:
      'Lists curated remixable templates from GlyphArt Studio’s 60-template library (8 categories), filterable by category, renderStyle, scene, or search query.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Filter by template category (e.g. "SaaS Hero", "Cyber Humanoid", "Animali & Natura", "Oggetti & Sci-Fi", "Audio & VFX", "Retro CRT", "3D Showcase", "Typography").',
        },
        renderStyle: {
          type: 'string',
          enum: [...STYLE_IDS],
          description: 'Filter by render style (ascii, halftone, pixel, atkinson, braille_dots).',
        },
        scene: {
          type: 'string',
          enum: [...SCENE_IDS],
          description: 'Filter by primary scene ID.',
        },
        search: {
          type: 'string',
          description: 'Case-insensitive substring search against template id, name, badge, or description.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'compose_glyph_project',
    description:
      'Composes a complete, validated, ready-to-import .glyph v5.0/v5.5 project JSON (including N-Layer stack, 3D scene objects, timeline keyframes, and optional Shadertoy GLSL) plus a #preset= hash URL.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name (default: "AI Composed Project").' },
        scene: { type: 'string', enum: [...SCENE_IDS] },
        builtInSculpture: { type: 'string', enum: [...SCULPTURE_IDS] },
        renderStyle: { type: 'string', enum: [...STYLE_IDS] },
        colors: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 },
        cellSize: { type: 'number', minimum: 4, maximum: 32 },
        speed: { type: 'number', minimum: 0, maximum: 5 },
        intensity: { type: 'number', minimum: 0.1, maximum: 3 },
        scale: { type: 'number', minimum: 0.3, maximum: 3 },
        kineticText: { type: 'string' },
        bloom: { type: 'number', minimum: 0, maximum: 1 },
        trails: { type: 'number', minimum: 0, maximum: 0.92 },
        glitch: { type: 'number', minimum: 0, maximum: 1 },
        rgbSplit: { type: 'number', minimum: 0, maximum: 1 },
        scanlines: { type: 'number', minimum: 0, maximum: 0.6 },
        seamlessLoop: { type: 'boolean' },
        loopDuration: { type: 'number', minimum: 2, maximum: 16 },
        layers: {
          type: 'array',
          maxItems: 5,
          description: 'Up to 5 N-Layer compositor stack items.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              enabled: { type: 'boolean' },
              solo: { type: 'boolean' },
              scene: { type: 'string', enum: [...SCENE_IDS] },
              opacity: { type: 'number', minimum: 0, maximum: 1 },
              blendMode: { type: 'string', enum: BLEND_MODES },
              scale: { type: 'number', minimum: 0.4, maximum: 2.5 },
              speed: { type: 'number', minimum: 0.1, maximum: 3.0 },
            },
          },
        },
        sceneObjects: {
          type: 'array',
          description: 'Optional 3D Builder primitives, extruded text3d, or svg3d objects.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              kind: { type: 'string', enum: PRIMITIVE_KINDS },
              position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
              rotation: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
              scale: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
              color: { type: 'string' },
              emissive: { type: 'boolean' },
              text: { type: 'string' },
              svgMarkup: { type: 'string' },
              extrudeDepth: { type: 'number' },
              wireframe: { type: 'boolean' },
              visible: { type: 'boolean' },
              autoSpin: { type: 'number' },
            },
          },
        },
        keyframes: {
          type: 'array',
          description: 'Optional multi-track timeline keyframes.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              time: { type: 'number', minimum: 0 },
              easing: { type: 'string', enum: EASING_TYPES },
              label: { type: 'string' },
              values: { type: 'object' },
            },
          },
        },
        timelineDuration: { type: 'number', minimum: 1, maximum: 120 },
        customShaderCode: {
          type: 'string',
          description: 'Optional WebGL1 Shadertoy mainImage() GLSL code; validated automatically.',
        },
        baseUrl: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'generate_ansi_banner',
    description:
      'Generates a 24-bit TrueColor ANSI terminal art string (.ans) from text and/or procedural patterns with a 4-color gradient palette.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Optional headline text rendered in 5x7 block-art typography.' },
        pattern: {
          type: 'string',
          enum: ['banner', 'waves', 'plasma', 'diamond', 'matrix'],
          description: 'Visual pattern style (default: "banner" when text is given, otherwise "waves").',
        },
        colors: {
          type: 'array',
          items: { type: 'string' },
          minItems: 4,
          maxItems: 4,
          description: '4 hex colors ordered from dark shadow to bright highlight.',
        },
        paletteId: {
          type: 'string',
          description: 'Optional built-in palette id (glyphart_cosmic, molten_glass, ice_chrome, ultraviolet, cyber_emerald, monochrome).',
        },
        width: { type: 'number', minimum: 20, maximum: 120, description: 'Terminal columns (default: 64).' },
        height: { type: 'number', minimum: 7, maximum: 40, description: 'Terminal rows (default: 13).' },
        includeBg: { type: 'boolean', description: 'Emit 24-bit ANSI background escape sequences (default: false).' },
        ramp: { type: 'string', description: 'Optional ASCII density character ramp.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'inspect_glyph_project',
    description:
      'Validates and summarizes any .glyph v5.0/v5.5 or legacy StudioConfig JSON string (scenes, N-Layer stack, keyframes, 3D objects, paint frames, custom GLSL status).',
    inputSchema: {
      type: 'object',
      properties: {
        rawJson: {
          type: 'string',
          description: 'Raw JSON string contents of a .glyph project file or legacy StudioConfig export.',
        },
      },
      required: ['rawJson'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_ai_automation_guide',
    description:
      'Returns a machine-readable cheat sheet of window.__GLYPHART__ (and window.__GLYPHFORGE__ alias), postMessage RPC, .glyph schema, MCP tools, and workflow recipes for AI agents.',
    inputSchema: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          enum: ['all', 'browser_api', 'postmessage', 'glyph_schema', 'mcp_tools', 'live_relay', 'recipes'],
          description: 'Optional topic focus (default: "all").',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'live_studio_status',
    description:
      'Queries the local GlyphArt Studio Live WebSocket Relay (http://127.0.0.1:<port>/status) and returns connected Studio browser tabs count or startup instructions if the relay is not running.',
    inputSchema: {
      type: 'object',
      properties: {
        port: {
          type: 'integer',
          minimum: 1,
          maximum: 65535,
          description: 'Local relay port on 127.0.0.1 (default: 4179).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'live_studio_call',
    description:
      `Forwards an allowlisted window.__GLYPHART__ method call (all ${ALLOWED_LIVE_METHODS.length} methods, also aliased on window.__GLYPHFORGE__) through the local Live WebSocket Relay (POST /rpc) to an open GlyphArt Studio browser tab and returns the live result (state, PNG data URL, SVG, ANSI, export metadata, base64 export chunk, or confirmation). For video files prefer live_studio_export, which writes the file to disk.`,
    inputSchema: {
      type: 'object',
      properties: {
        method: {
          type: 'string',
          enum: ALLOWED_LIVE_METHODS,
          description: `One of the ${ALLOWED_LIVE_METHODS.length} allowlisted window.__GLYPHART__ methods.`,
        },
        args: {
          type: 'array',
          description: 'Positional arguments array passed to window.__GLYPHART__[method](...args).',
        },
        port: {
          type: 'integer',
          minimum: 1,
          maximum: 65535,
          description: 'Local relay port on 127.0.0.1 (default: 4179).',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 500,
          maximum: MAX_EXPORT_CALL_TIMEOUT_MS,
          description: 'Optional RPC timeout in milliseconds (default 10000, max 30000; export methods: default and max 180000).',
        },
        requestId: {
          type: 'string',
          pattern: REQUEST_ID_PATTERN.source,
          description:
            'Optional idempotency key (8-128 chars of [A-Za-z0-9._:-]): a mutating call (exports included) with the same id is dispatched at most once in 10 minutes; a timed-out non-idempotent call comes back as outcomeUnknown instead of being re-sent.',
        },
      },
      required: ['method'],
      additionalProperties: false,
    },
  },
  {
    name: 'live_studio_export',
    description:
      'Renders the live scene of the connected GlyphArt Studio tab with the Export Center pipeline (timeline and audio baked) and writes the file to a local folder (env GLYPHART_EXPORT_DIR, default <tmp>/glyphart-exports-<uid>; the folder must belong to you and not be writable by others). Formats: mp4 (H.264, opaque; needs a browser with an H.264 encoder), webm-alpha (VP9/VP8 with alpha), png-sequence (ZIP of PNG frames, optional transparent background). Limits: 0.5-20 s, 1-60 fps, at most 600 frames, 32 MB, about 170 s of rendering; one export at a time. Returns the file path and metadata, never the bytes.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: Object.keys(EXPORT_FORMATS), description: 'Output format.' },
        durationSec: { type: 'number', minimum: 0.5, maximum: 20, description: 'Clip length in seconds (default 2).' },
        fps: { type: 'integer', minimum: 1, maximum: 60, description: 'Frames per second (default 24).' },
        transparent: {
          type: 'boolean',
          description: 'png-sequence only: background as alpha 0. webm-alpha is always transparent, mp4 never.',
        },
        port: { type: 'integer', minimum: 1, maximum: 65535, description: 'Local relay port on 127.0.0.1 (default: 4179).' },
        timeoutMs: {
          type: 'integer',
          minimum: 5000,
          maximum: MAX_EXPORT_CALL_TIMEOUT_MS,
          description: 'Render timeout in milliseconds (default and max 180000).',
        },
      },
      required: ['format'],
      additionalProperties: false,
    },
  },
  {
    name: 'live_studio_set_shader',
    description:
      'Validates a WebGL1 GLSL ES 1.00 Shadertoy shader with the static safety guard (32 KB cap, banned #extension/#version/#pragma directives, bounded for loops <= 256, anti-recursion) and compiles/applies it in the connected GlyphArt Studio tab via the live relay, returning structured diagnostics (stage, compiled, enabled, error, 1-based line, warnings).',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'GLSL Shadertoy fragment source containing void mainImage(out vec4 fragColor, in vec2 fragCoord).',
        },
        enable: {
          type: 'boolean',
          description: 'Enable the custom shader immediately after successful compilation (default: true).',
        },
        port: {
          type: 'integer',
          minimum: 1,
          maximum: 65535,
          description: 'Local relay port on 127.0.0.1 (default: 4179).',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 500,
          maximum: MAX_CALL_TIMEOUT_MS,
          description: 'Optional RPC timeout in milliseconds (default: 10000, max: 30000).',
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
  {
    name: 'live_studio_capture_cells',
    description:
      'Captures the ASCII cell grid of the connected GlyphArt Studio tab as glyphart-cell-grid v1 JSON (chars per row, fg and bg colour per cell, at most 140x80) and writes it to the same local folder as live_studio_export (env GLYPHART_EXPORT_DIR, default <tmp>/glyphart-exports-<uid>). Without frame: the frame on screen. With frame: that 0-based timeline frame, rendered like an offline export (at most 600 frames, 20 s, about 25 s of rendering; refused with [EXPORT_BUSY] during an export). Returns the file path and metadata, never the cells.',
    inputSchema: {
      type: 'object',
      properties: {
        frame: { type: 'integer', minimum: 0, maximum: 599, description: 'Timeline frame, 0-based (default: the frame on screen).' },
        fps: { type: 'integer', minimum: 1, maximum: 60, description: 'Frame rate the frame is counted at (default 24; only with frame).' },
        port: { type: 'integer', minimum: 1, maximum: 65535, description: 'Local relay port on 127.0.0.1 (default: 4179).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'live_studio_depth_map',
    description:
      'Depth parallax of the still image loaded in the connected GlyphArt Studio tab. action "status": settings (depthParallax, depthMotion, depthInvert), image size, whether a map or the built-in estimate is used, and the limits. action "set": applies a grayscale PNG (white = near, same aspect ratio as the image, at most 700 KiB and 2048 px per side) given as base64; no file path or URL is accepted. action "clear": back to the built-in estimate. Strength and motion are set with live_studio_call setConfig({ depthParallax, depthMotion, depthInvert }).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: DEPTH_ACTIONS, description: 'set, clear or status.' },
        pngBase64: {
          type: 'string',
          maxLength: PNG_DATA_URL_PREFIX.length + MAX_DEPTH_BASE64_CHARS,
          description: 'action "set" only: base64 of the PNG, with or without the data:image/png;base64, prefix.',
        },
        port: { type: 'integer', minimum: 1, maximum: 65535, description: 'Local relay port on 127.0.0.1 (default: 4179).' },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
];

const RESOURCES = [
  {
    uri: 'glyphart://catalog/scenes',
    name: 'GlyphArt Studio Scenes, Render Styles & Palettes',
    description: 'Complete list of all 9 scenes, 5 render styles, 5 blend modes, and 6 built-in color palettes.',
    mimeType: 'application/json',
  },
  {
    uri: 'glyphart://catalog/assets',
    name: 'GlyphArt Studio 3D Sculptures, SVG Icons & CC0 Online Models',
    description: '16 offline procedural 3D sculptures, 16 SVG-to-3D extrudable icons, and 12 online GLB/GLTF models, licenses vary (see catalogue).',
    mimeType: 'application/json',
  },
  {
    uri: 'glyphart://catalog/templates',
    name: 'GlyphArt Studio 60 Curated Templates Library',
    description: 'All 60 remixable templates across 8 categories with scene, render style, sculpture, and palette metadata.',
    mimeType: 'application/json',
  },
  {
    uri: 'glyphart://docs/ai-automation-guide',
    name: 'GlyphArt Studio AI Automation & Control Cheat Sheet',
    description: 'Complete reference for window.__GLYPHART__ (and window.__GLYPHFORGE__ alias), postMessage RPC, .glyph v5.0/v5.5 schema, and AI workflow recipes.',
    mimeType: 'application/json',
  },
];

/** Drops everything from the first `#` (linear time; avoids a polynomial regex on caller input). */
function stripFragment(url) {
  const hashIndex = url.indexOf('#');
  return hashIndex === -1 ? url : url.slice(0, hashIndex);
}

function clamp(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function normalizeHex(hex, fallback) {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) return trimmed;
  return fallback;
}

function normalizeColors(input, fallbackPaletteId) {
  const paletteMatch =
    typeof fallbackPaletteId === 'string'
      ? PALETTES.find((p) => p.id === fallbackPaletteId)
      : undefined;
  const defaults = paletteMatch
    ? [...paletteMatch.colors]
    : ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'];
  if (!Array.isArray(input) || input.length !== 4) return defaults;
  return defaults.map((d, i) => normalizeHex(input[i], d));
}

function hexToRgb(hex) {
  const clean = normalizeHex(hex, '#ffffff').slice(1);
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function samplePaletteRgb(colors, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (colors.length - 1);
  const idx = Math.min(colors.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = hexToRgb(colors[idx]);
  const b = hexToRgb(colors[idx + 1]);
  return [
    Math.round(a[0] + (b[0] - a[0]) * frac),
    Math.round(a[1] + (b[1] - a[1]) * frac),
    Math.round(a[2] + (b[2] - a[2]) * frac),
  ];
}

function escapeAttr(val) {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizeVec3(raw, fallback) {
  if (!Array.isArray(raw) || raw.length !== 3) return [...fallback];
  return [
    Number.isFinite(Number(raw[0])) ? Number(raw[0]) : fallback[0],
    Number.isFinite(Number(raw[1])) ? Number(raw[1]) : fallback[1],
    Number.isFinite(Number(raw[2])) ? Number(raw[2]) : fallback[2],
  ];
}

function handleListScenes() {
  return {
    scenes: SCENES,
    renderStyles: RENDER_STYLES.map(({ cpuRamp, cpuExact, ...pub }) => pub),
    blendModes: BLEND_MODES,
    palettes: PALETTES,
  };
}

function handleCreatePresetUrl(args = {}) {
  const scene = SCENE_IDS.has(args.scene) ? args.scene : 'humanoid_3d';
  const renderStyle = STYLE_IDS.has(args.renderStyle) ? args.renderStyle : 'ascii';
  const colors = normalizeColors(args.colors);
  const bloom = clamp(args.bloom, 0, 1, 0.55);
  const glitch = clamp(args.glitch, 0, 1, 0.0);
  const kineticText =
    typeof args.kineticText === 'string' && args.kineticText.trim().length > 0
      ? args.kineticText.trim().slice(0, 64)
      : 'GLYPHART';
  const seamlessLoop = Boolean(args.seamlessLoop);
  const loopDuration = clamp(args.loopDuration, 2, 16, 6);

  const rawOverlay = args.overlay && typeof args.overlay === 'object' ? args.overlay : {};
  const overlay = {
    enabled: Boolean(rawOverlay.enabled),
    scene: SCENE_IDS.has(rawOverlay.scene) ? rawOverlay.scene : 'kinetic_text',
    opacity: clamp(rawOverlay.opacity, 0, 1, 0.65),
    blendMode: BLEND_IDS.has(rawOverlay.blendMode) ? rawOverlay.blendMode : 'screen',
    scale: clamp(rawOverlay.scale, 0.4, 2.5, 1.0),
    speed: clamp(rawOverlay.speed, 0.1, 3.0, 1.0),
  };

  const config = {
    scene,
    renderStyle,
    colors,
    bloom,
    glitch,
    kineticText,
    seamlessLoop,
    loopDuration,
    overlay,
  };

  const encoded = Buffer.from(JSON.stringify(config), 'utf8').toString('base64');
  const hash = `#preset=${encoded}`;
  const baseUrl =
    typeof args.baseUrl === 'string' && args.baseUrl.trim().length > 0
      ? stripFragment(args.baseUrl.trim())
      : DEFAULT_SHARE_URL;

  return {
    hash,
    url: `${baseUrl}${hash}`,
    config,
  };
}

function stripGlslComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, '');
}

function handleValidateGlslShader(args = {}) {
  const code = typeof args.code === 'string' ? args.code : '';
  const errors = [];
  const warnings = [];
  const lines = code.split('\n');

  if (!code.trim()) {
    return {
      valid: false,
      errors: [{ line: 1, rule: 'non-empty', message: 'Shader source is empty.' }],
      warnings: [],
      lineCount: 0,
      uniformsUsed: [],
      supportedUniforms: ['iTime', 'iResolution', 'iMouse', 'u_audio', 'iFrame', 'vUv'],
    };
  }

  const stripped = stripGlslComments(code);
  const strippedLines = stripped.split('\n');

  // 1. Check Shadertoy mainImage entry point
  const hasMainImage =
    /\bvoid\s+mainImage\s*\(\s*out\s+vec4\s+\w+\s*,\s*(?:in\s+)?vec2\s+\w+\s*\)/.test(stripped);
  if (!hasMainImage) {
    errors.push({
      line: 1,
      rule: 'mainImage-signature',
      message:
        'Missing required Shadertoy entry point: void mainImage(out vec4 fragColor, in vec2 fragCoord).',
    });
  }

  // 2. WebGL1 GLSL ES 1.00 static safety checks
  strippedLines.forEach((line, idx) => {
    const lineNum = idx + 1;
    if (/\bvoid\s+main\s*\(/.test(line)) {
      errors.push({
        line: lineNum,
        rule: 'no-main-redefinition',
        message: 'Do not define void main() — GlyphArt Studio wraps mainImage() automatically.',
      });
    }
    if (/^\s*#version\s+300\s+es/.test(line)) {
      errors.push({
        line: lineNum,
        rule: 'webgl1-only',
        message: '#version 300 es is WebGL2 only; GlyphArt Studio Live GLSL Lab compiles WebGL1 GLSL ES 1.00.',
      });
    }
    if (/\btexture\s*\(/.test(line)) {
      errors.push({
        line: lineNum,
        rule: 'webgl1-texture2D',
        message: 'Use texture2D(...) instead of GLSL ES 3.00 texture(...).',
      });
    }
    if (/\b(texelFetch|textureLod|textureGrad)\s*\(/.test(line)) {
      errors.push({
        line: lineNum,
        rule: 'webgl1-sampler-fn',
        message: 'GLSL ES 3.00 texture sampling function is not supported in WebGL1 fragment shaders.',
      });
    }
    if (/\blayout\s*\(/.test(line)) {
      errors.push({
        line: lineNum,
        rule: 'webgl1-no-layout',
        message: 'layout(...) qualifiers are GLSL ES 3.00 only and invalid in WebGL1.',
      });
    }
    if (/\b(uint|uvec2|uvec3|uvec4|flat|noperspective|switch)\b/.test(line)) {
      errors.push({
        line: lineNum,
        rule: 'webgl1-unsupported-keyword',
        message: 'Unsigned integers / switch / interpolation qualifiers are unsupported in WebGL1 GLSL ES 1.00.',
      });
    }
    if (/\b(round|trunc|sinh|cosh|tanh|asinh|acosh|atanh|inverse|determinant|transpose)\s*\(/.test(line)) {
      errors.push({
        line: lineNum,
        rule: 'webgl1-unsupported-builtin',
        message: 'Built-in math function is GLSL ES 3.00 only and unavailable in WebGL1.',
      });
    }
    if (/\b(while|do)\s*(\(|\{)/.test(line)) {
      errors.push({
        line: lineNum,
        rule: 'webgl1-constant-loops',
        message: 'while/do-while loops are rejected by WebGL1 GLSL ES 1.00; use constant-bounded for loops.',
      });
    }
    if (/\biChannel[0-3]\b/.test(line)) {
      warnings.push({
        line: lineNum,
        rule: 'unsupported-ichannel',
        message: 'Shadertoy iChannel0..3 textures are not bound; use procedural math or u_audio instead.',
      });
    }
    if (/\bfragColor\b/.test(line) && /gl_FragColor/.test(line)) {
      warnings.push({
        line: lineNum,
        rule: 'prefer-fragColor',
        message: 'Write to the out vec4 fragColor parameter instead of gl_FragColor directly.',
      });
    }
    if (/\bprecision\s+(lowp|mediump|highp)\s+float\s*;/.test(line)) {
      warnings.push({
        line: lineNum,
        rule: 'redundant-precision',
        message: 'precision highp float; is already prepended by the GlyphArt Studio wrapper.',
      });
    }
  });

  // 3. Balanced delimiters check
  const stack = [];
  const pairs = { '{': '}', '(': ')', '[': ']' };
  const closers = new Set(['}', ')', ']']);
  let curLine = 1;
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (ch === '\n') {
      curLine++;
      continue;
    }
    if (pairs[ch]) {
      stack.push({ ch, line: curLine });
    } else if (closers.has(ch)) {
      const top = stack.pop();
      if (!top || pairs[top.ch] !== ch) {
        errors.push({
          line: curLine,
          rule: 'balanced-delimiters',
          message: `Unmatched closing '${ch}'.`,
        });
        break;
      }
    }
  }
  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    errors.push({
      line: unclosed.line,
      rule: 'balanced-delimiters',
      message: `Unclosed '${unclosed.ch}' opened on line ${unclosed.line}.`,
    });
  }

  // 4. Detect used GlyphArt Studio uniforms
  const supportedUniforms = ['iTime', 'iResolution', 'iMouse', 'u_audio', 'iFrame', 'vUv'];
  const uniformsUsed = supportedUniforms.filter((u) => new RegExp(`\\b${u}\\b`).test(stripped));

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    lineCount: lines.length,
    uniformsUsed,
    supportedUniforms,
  };
}

function handleGenerateEmbedTag(args = {}) {
  const scene = SCENE_IDS.has(args.scene) ? args.scene : 'humanoid_3d';
  const renderStyle = STYLE_IDS.has(args.renderStyle) ? args.renderStyle : 'ascii';
  const colors = normalizeColors(args.colors);
  const cellSize = clamp(args.cellSize, 4, 32, 8);
  const speed = clamp(args.speed, 0, 5, 1.0);
  const intensity = clamp(args.intensity, 0.1, 3, 1.0);
  const bloom = clamp(args.bloom, 0, 1, 0.55);
  const trails = clamp(args.trails, 0, 0.92, 0.25);
  const rgbSplit = clamp(args.rgbSplit, 0, 1, 0.12);
  const glitch = clamp(args.glitch, 0, 1, 0.0);
  const seamlessLoop = Boolean(args.seamlessLoop);
  const loopDuration = clamp(args.loopDuration, 2, 16, 6);
  const autoPause = args.autoPause !== false;
  const scrollReactive = args.scrollReactive !== false;
  const hoverBoost = args.hoverBoost !== false;
  const kineticText =
    typeof args.kineticText === 'string' && args.kineticText.trim()
      ? args.kineticText.trim().slice(0, 64)
      : undefined;
  const width = typeof args.width === 'string' && args.width.trim() ? args.width.trim() : '100%';
  const height = typeof args.height === 'string' && args.height.trim() ? args.height.trim() : '520px';
  const cdnUrl =
    typeof args.cdnUrl === 'string' && args.cdnUrl.trim()
      ? args.cdnUrl.trim()
      : 'https://esm.sh/@glyphart/player@6.0.0';

  const attrs = [
    `scene="${escapeAttr(scene)}"`,
    `render-style="${escapeAttr(renderStyle)}"`,
    `colors="${escapeAttr(colors.join(','))}"`,
    `cell-size="${cellSize}"`,
    `speed="${speed}"`,
    `intensity="${intensity}"`,
    `bloom="${bloom}"`,
    `trails="${trails}"`,
    `rgb-split="${rgbSplit}"`,
    `glitch="${glitch}"`,
  ];
  if (seamlessLoop) {
    attrs.push('seamless-loop');
    attrs.push(`loop-duration="${loopDuration}"`);
  }
  attrs.push(`auto-pause="${autoPause}"`);
  attrs.push(`scroll-reactive="${scrollReactive}"`);
  attrs.push(`hover-boost="${hoverBoost}"`);
  if (kineticText) {
    attrs.push(`kinetic-text="${escapeAttr(kineticText)}"`);
  }
  attrs.push(
    `style="display:block;width:${escapeAttr(width)};height:${escapeAttr(height)};border-radius:16px;overflow:hidden;"`
  );

  const tag = `<glyph-player\n  ${attrs.join('\n  ')}\n></glyph-player>`;
  const htmlSnippet = `<script type="module">\n  import { registerGlyphPlayerElement } from '${cdnUrl.replace(/'/g, "\\'")}';\n  registerGlyphPlayerElement();\n</script>\n\n${tag}`;

  return {
    tag,
    htmlSnippet,
  };
}

function handleListSculpturesAndAssets(args = {}) {
  const scCat =
    typeof args.sculptureCategory === 'string' && args.sculptureCategory.trim()
      ? args.sculptureCategory.trim().toLowerCase()
      : null;
  const svgCat =
    typeof args.svgCategory === 'string' && args.svgCategory.trim()
      ? args.svgCategory.trim().toLowerCase()
      : null;
  const onlineCat =
    typeof args.onlineCategory === 'string' && args.onlineCategory.trim()
      ? args.onlineCategory.trim().toLowerCase()
      : null;

  const sculptures = scCat
    ? SCULPTURE_CATALOG.filter((s) => s.category.toLowerCase().includes(scCat))
    : SCULPTURE_CATALOG;
  const svgIcons = svgCat
    ? SVG_3D_ICONS.filter((s) => s.category.toLowerCase().includes(svgCat))
    : SVG_3D_ICONS;
  const onlineModels = onlineCat
    ? CC0_ONLINE_MODELS.filter((m) => m.category.toLowerCase().includes(onlineCat))
    : CC0_ONLINE_MODELS;

  return {
    counts: {
      sculptures: sculptures.length,
      svgIcons: svgIcons.length,
      onlineModels: onlineModels.length,
      total: sculptures.length + svgIcons.length + onlineModels.length,
    },
    catalogTotals: {
      sculptures: SCULPTURE_CATALOG.length,
      svgIcons: SVG_3D_ICONS.length,
      onlineModels: CC0_ONLINE_MODELS.length,
    },
    sculptures,
    svgIcons,
    onlineModels,
  };
}

function handleListTemplates(args = {}) {
  const categoryFilter =
    typeof args.category === 'string' && args.category.trim()
      ? args.category.trim().toLowerCase()
      : null;
  const styleFilter =
    typeof args.renderStyle === 'string' && STYLE_IDS.has(args.renderStyle)
      ? args.renderStyle
      : null;
  const sceneFilter =
    typeof args.scene === 'string' && SCENE_IDS.has(args.scene) ? args.scene : null;
  const searchFilter =
    typeof args.search === 'string' && args.search.trim()
      ? args.search.trim().toLowerCase()
      : null;

  const matched = TEMPLATES_CATALOG.filter((tpl) => {
    if (categoryFilter && !tpl.category.toLowerCase().includes(categoryFilter)) return false;
    if (styleFilter && tpl.renderStyle !== styleFilter) return false;
    if (sceneFilter && tpl.scene !== sceneFilter) return false;
    if (searchFilter) {
      const hay = `${tpl.id} ${tpl.name} ${tpl.badge} ${tpl.description}`.toLowerCase();
      if (!hay.includes(searchFilter)) return false;
    }
    return true;
  });

  return {
    total: TEMPLATES_CATALOG.length,
    matched: matched.length,
    categories: TEMPLATE_CATEGORIES,
    templates: matched,
  };
}

function buildDefaultStudioConfig() {
  return {
    scene: 'humanoid_3d',
    playing: true,
    speed: 1.0,
    intensity: 1.0,
    scale: 1.0,
    interactive: true,
    kineticText: 'GLYPHART',
    waveWarp: 0.0,
    kaleidoscope: 0,
    twist: 0.0,
    mirrorX: false,
    mirrorY: false,
    audioReactive: false,
    audioGain: 1.3,
    audioRouting: { bass: 'intensity', mid: 'bloom', treble: 'rgbSplit' },
    renderStyle: 'ascii',
    cellSize: 8,
    rampId: 'full_ascii_64',
    customRamp: " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
    fontId: 'mono',
    customFontName: null,
    edgeDetection: true,
    edgeThreshold: 0.28,
    dithering: false,
    invert: false,
    ansiBg: false,
    temporalSmooth: 0.15,
    colorMode: 'palette',
    paletteId: 'glyphart_cosmic',
    colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
    contrast: 1.12,
    brightness: 0.0,
    glow: 0.3,
    bloom: 0.55,
    trails: 0.25,
    rgbSplit: 0.12,
    glitch: 0.0,
    particles: 0.35,
    scanlines: 0.0,
    vignette: 0.22,
    splitView: false,
    splitPos: 0.48,
    aspectRatio: 'full',
    pose: {
      preset: 'idle',
      headYaw: 0,
      armsRaise: 0,
      torsoTwist: 0,
      haloSpeed: 1.0,
      cameraFov: 36,
      lightAngle: 0.8,
      depthFog: 0.2,
    },
    overlay: {
      enabled: false,
      scene: 'kinetic_text',
      opacity: 0.65,
      blendMode: 'screen',
      scale: 1.0,
      speed: 1.0,
    },
    customShader: {
      enabled: false,
      code: DEFAULT_GLSL_SHADER,
    },
    embedScrollReactive: true,
    embedHoverBoost: true,
    embedAutoPause: true,
    seamlessLoop: false,
    loopDuration: 6,
    pbrEnvironment: true,
    vrmLipSync: true,
    layers: [],
    builtInSculpture: 'cyber_humanoid',
  };
}

function handleComposeGlyphProject(args = {}) {
  const warnings = [];
  const name =
    typeof args.name === 'string' && args.name.trim().length > 0
      ? args.name.trim().slice(0, 80)
      : 'AI Composed Project';

  const config = buildDefaultStudioConfig();

  if (args.scene !== undefined) {
    if (SCENE_IDS.has(args.scene)) {
      config.scene = args.scene;
    } else {
      warnings.push(`Unknown scene "${args.scene}", defaulted to "${config.scene}".`);
    }
  }

  if (args.builtInSculpture !== undefined) {
    if (SCULPTURE_IDS.has(args.builtInSculpture)) {
      config.builtInSculpture = args.builtInSculpture;
    } else {
      warnings.push(
        `Unknown builtInSculpture "${args.builtInSculpture}", defaulted to "${config.builtInSculpture}".`
      );
    }
  }

  if (args.renderStyle !== undefined) {
    if (STYLE_IDS.has(args.renderStyle)) {
      config.renderStyle = args.renderStyle;
    } else {
      warnings.push(`Unknown renderStyle "${args.renderStyle}", defaulted to "${config.renderStyle}".`);
    }
  }

  if (args.colors !== undefined) {
    config.colors = normalizeColors(args.colors);
  }
  config.cellSize = clamp(args.cellSize, 4, 32, config.cellSize);
  config.speed = clamp(args.speed, 0, 5, config.speed);
  config.intensity = clamp(args.intensity, 0.1, 3, config.intensity);
  config.scale = clamp(args.scale, 0.3, 3, config.scale);
  config.bloom = clamp(args.bloom, 0, 1, config.bloom);
  config.trails = clamp(args.trails, 0, 0.92, config.trails);
  config.glitch = clamp(args.glitch, 0, 1, config.glitch);
  config.rgbSplit = clamp(args.rgbSplit, 0, 1, config.rgbSplit);
  config.scanlines = clamp(args.scanlines, 0, 0.6, config.scanlines);
  if (typeof args.kineticText === 'string' && args.kineticText.trim().length > 0) {
    config.kineticText = args.kineticText.trim().slice(0, 64);
  }
  if (typeof args.seamlessLoop === 'boolean') {
    config.seamlessLoop = args.seamlessLoop;
  }
  config.loopDuration = clamp(args.loopDuration, 2, 16, config.loopDuration);

  // Normalize N-Layer stack (max 5)
  if (Array.isArray(args.layers)) {
    if (args.layers.length > 5) {
      warnings.push(`Received ${args.layers.length} layers; capped to maximum 5 layers.`);
    }
    config.layers = args.layers.slice(0, 5).map((raw, idx) => {
      const layer = raw && typeof raw === 'object' ? raw : {};
      const layerScene = SCENE_IDS.has(layer.scene) ? layer.scene : 'curl_aurora';
      const blendMode = BLEND_IDS.has(layer.blendMode) ? layer.blendMode : 'screen';
      return {
        id: typeof layer.id === 'string' && layer.id.trim() ? layer.id.trim() : `layer_${idx + 1}`,
        name:
          typeof layer.name === 'string' && layer.name.trim()
            ? layer.name.trim()
            : `Layer ${idx + 1}`,
        enabled: layer.enabled !== false,
        ...(layer.solo ? { solo: true } : {}),
        scene: layerScene,
        opacity: clamp(layer.opacity, 0, 1, 0.5),
        blendMode,
        scale: clamp(layer.scale, 0.4, 2.5, 1.0),
        speed: clamp(layer.speed, 0.1, 3.0, 1.0),
      };
    });
  }

  // Normalize custom GLSL shader if provided
  let glslValidation = null;
  if (typeof args.customShaderCode === 'string' && args.customShaderCode.trim().length > 0) {
    glslValidation = handleValidateGlslShader({ code: args.customShaderCode });
    config.customShader = {
      enabled: glslValidation.valid,
      code: args.customShaderCode,
    };
    if (!glslValidation.valid) {
      warnings.push(
        `customShaderCode failed GLSL validation (${glslValidation.errors.length} error(s)); shader embedded with enabled=false.`
      );
    }
  }

  // Normalize 3D sceneObjects
  const sceneObjects = Array.isArray(args.sceneObjects)
    ? args.sceneObjects.map((raw, idx) => {
        const obj = raw && typeof raw === 'object' ? raw : {};
        const kind = PRIMITIVE_KIND_SET.has(obj.kind) ? obj.kind : 'sphere';
        return {
          id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `obj_${idx + 1}`,
          name:
            typeof obj.name === 'string' && obj.name.trim()
              ? obj.name.trim()
              : `${kind}_${idx + 1}`,
          kind,
          position: normalizeVec3(obj.position, [0, 0, 0]),
          rotation: normalizeVec3(obj.rotation, [0, 0, 0]),
          scale: normalizeVec3(obj.scale, [1, 1, 1]),
          color: normalizeHex(obj.color, config.colors[1]),
          emissive: Boolean(obj.emissive),
          ...(typeof obj.text === 'string' ? { text: obj.text } : {}),
          ...(typeof obj.svgMarkup === 'string' ? { svgMarkup: obj.svgMarkup } : {}),
          ...(typeof obj.extrudeDepth === 'number' ? { extrudeDepth: obj.extrudeDepth } : {}),
          ...(typeof obj.wireframe === 'boolean' ? { wireframe: obj.wireframe } : {}),
          visible: obj.visible !== false,
          ...(typeof obj.autoSpin === 'number' ? { autoSpin: obj.autoSpin } : {}),
        };
      })
    : [];

  // Normalize Timeline keyframes
  const timelineDuration = clamp(args.timelineDuration, 1, 120, 8);
  const keyframes = Array.isArray(args.keyframes)
    ? args.keyframes
        .map((raw, idx) => {
          const kf = raw && typeof raw === 'object' ? raw : {};
          const v = kf.values && typeof kf.values === 'object' ? kf.values : {};
          return {
            id: typeof kf.id === 'string' && kf.id.trim() ? kf.id.trim() : `kf_${idx + 1}`,
            time: clamp(kf.time, 0, timelineDuration, 0),
            easing: EASING_SET.has(kf.easing) ? kf.easing : 'easeInOut',
            label:
              typeof kf.label === 'string' && kf.label.trim()
                ? kf.label.trim()
                : `Key ${idx + 1}`,
            values: {
              speed: clamp(v.speed, 0, 5, config.speed),
              intensity: clamp(v.intensity, 0.1, 3, config.intensity),
              scale: clamp(v.scale, 0.3, 3, config.scale),
              cellSize: clamp(v.cellSize, 4, 32, config.cellSize),
              bloom: clamp(v.bloom, 0, 1, config.bloom),
              trails: clamp(v.trails, 0, 0.92, config.trails),
              glitch: clamp(v.glitch, 0, 1, config.glitch),
              rgbSplit: clamp(v.rgbSplit, 0, 1, config.rgbSplit),
              kaleidoscope: clamp(v.kaleidoscope, 0, 12, config.kaleidoscope),
              waveWarp: clamp(v.waveWarp, 0, 1, config.waveWarp),
              orbitYaw: Number.isFinite(Number(v.orbitYaw)) ? Number(v.orbitYaw) : 0,
              orbitPitch: Number.isFinite(Number(v.orbitPitch)) ? Number(v.orbitPitch) : 0,
              colors: normalizeColors(v.colors ?? config.colors),
            },
          };
        })
        .sort((a, b) => a.time - b.time)
    : [];

  const project = {
    format: 'glyphart-project',
    version: GLYPH_PROJECT_VERSION,
    name,
    savedAt: Date.now(),
    config,
    timeline: {
      duration: timelineDuration,
      keyframes,
    },
    sceneObjects,
    paint: null,
    nodeGraph: null,
  };

  const projectJson = JSON.stringify(project, null, 2);
  const encoded = Buffer.from(JSON.stringify(config), 'utf8').toString('base64');
  const hash = `#preset=${encoded}`;
  const baseUrl =
    typeof args.baseUrl === 'string' && args.baseUrl.trim().length > 0
      ? stripFragment(args.baseUrl.trim())
      : DEFAULT_SHARE_URL;

  return {
    project,
    projectJson,
    hash,
    url: `${baseUrl}${hash}`,
    validation: {
      valid: glslValidation ? glslValidation.valid : true,
      warnings,
      glslValidation,
    },
  };
}

// Compact 5x7 uppercase bitmap font for generate_ansi_banner
const FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function handleGenerateAnsiBanner(args = {}) {
  const colors = normalizeColors(args.colors, args.paletteId);
  const rawText = typeof args.text === 'string' ? args.text.trim().toUpperCase().slice(0, 18) : '';
  const pattern =
    typeof args.pattern === 'string' &&
    ['banner', 'waves', 'plasma', 'diamond', 'matrix'].includes(args.pattern)
      ? args.pattern
      : rawText
        ? 'banner'
        : 'waves';
  const includeBg = Boolean(args.includeBg);
  const ramp =
    typeof args.ramp === 'string' && args.ramp.length >= 2 ? args.ramp : ' .:-=+*#%@';

  const textWidth = rawText.length > 0 ? rawText.length * 6 - 1 : 0;
  const cols = Math.floor(clamp(args.width, 20, 120, Math.max(64, textWidth + 6)));
  const rows = Math.floor(clamp(args.height, 7, 40, rawText ? 11 : 14));

  // Build text mask if text is provided
  const textStartX = Math.max(0, Math.floor((cols - textWidth) / 2));
  const textStartY = Math.max(0, Math.floor((rows - 7) / 2));

  function isTextPixel(x, y) {
    if (!rawText) return false;
    const rx = x - textStartX;
    const ry = y - textStartY;
    if (ry < 0 || ry >= 7 || rx < 0 || rx >= textWidth) return false;
    const charIdx = Math.floor(rx / 6);
    const localX = rx % 6;
    if (localX === 5 || charIdx >= rawText.length) return false;
    const glyph = FONT_5X7[rawText[charIdx]] ?? FONT_5X7[' '];
    return glyph[ry][localX] === '1';
  }

  const ESC = '\x1b';
  const ansiChunks = [];
  const plainLines = [];

  for (let y = 0; y < rows; y++) {
    let prevFg = '';
    let prevBg = '';
    let plainRow = '';
    const ny = rows > 1 ? y / (rows - 1) : 0;

    for (let x = 0; x < cols; x++) {
      const nx = cols > 1 ? x / (cols - 1) : 0;
      let val = 0;

      if (pattern === 'waves' || pattern === 'banner') {
        const w1 = Math.sin(nx * Math.PI * 3.5 + ny * 2.2) * 0.5 + 0.5;
        const w2 = Math.cos(ny * Math.PI * 2.5 - nx * 1.8) * 0.5 + 0.5;
        val = (w1 * 0.6 + w2 * 0.4) * (pattern === 'banner' ? 0.42 : 0.95);
      } else if (pattern === 'plasma') {
        const cx = nx - 0.5;
        const cy = ny - 0.5;
        const dist = Math.sqrt(cx * cx + cy * cy);
        val = (Math.sin(dist * 16.0) + Math.sin(nx * 10.0) + Math.cos(ny * 8.0)) / 6 + 0.5;
      } else if (pattern === 'diamond') {
        const d = Math.abs(nx - 0.5) + Math.abs(ny - 0.5);
        val = Math.max(0, 1 - d * 1.35);
      } else if (pattern === 'matrix') {
        const hash = Math.abs(Math.sin(x * 12.9898 + 78.233) * 43758.5453) % 1;
        val = ((ny + hash) % 1) * 0.9;
      }

      const hitText = isTextPixel(x, y);
      const lum = hitText ? 0.98 : Math.max(0, Math.min(1, val));
      const ch = hitText
        ? ramp[ramp.length - 1]
        : ramp[Math.min(ramp.length - 1, Math.floor(lum * (ramp.length - 1)))];

      const fgRgb = samplePaletteRgb(colors, hitText ? 0.72 + nx * 0.28 : lum);
      const fgKey = `${fgRgb[0]};${fgRgb[1]};${fgRgb[2]}`;
      if (fgKey !== prevFg) {
        ansiChunks.push(`${ESC}[38;2;${fgKey}m`);
        prevFg = fgKey;
      }

      if (includeBg) {
        const bgRgb = samplePaletteRgb(colors, Math.max(0, lum * 0.3));
        const bgKey = `${bgRgb[0]};${bgRgb[1]};${bgRgb[2]}`;
        if (bgKey !== prevBg) {
          ansiChunks.push(`${ESC}[48;2;${bgKey}m`);
          prevBg = bgKey;
        }
      }

      ansiChunks.push(ch);
      plainRow += ch;
    }

    ansiChunks.push(`${ESC}[0m\n`);
    plainLines.push(plainRow);
  }

  const ansi = ansiChunks.join('');
  return {
    ansi,
    plainText: plainLines.join('\n'),
    cols,
    rows,
    pattern,
    colors,
    includeBg,
    byteLength: Buffer.byteLength(ansi, 'utf8'),
  };
}

function handleInspectGlyphProject(args = {}) {
  const rawJson = typeof args.rawJson === 'string' ? args.rawJson : '';
  const errors = [];
  const warnings = [];

  if (!rawJson.trim()) {
    return {
      valid: false,
      format: 'unknown',
      version: null,
      name: null,
      errors: ['Project JSON string is empty.'],
      warnings: [],
      summary: null,
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      valid: false,
      format: 'unknown',
      version: null,
      name: null,
      errors: [`Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`],
      warnings: [],
      summary: null,
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      format: 'unknown',
      version: null,
      name: null,
      errors: ['Root JSON payload must be an object.'],
      warnings: [],
      summary: null,
    };
  }

  const isGlyphV5 = (parsed.format === 'glyphart-project' || parsed.format === 'glyphforge-project');
  const isLegacy =
    !isGlyphV5 && ('scene' in parsed || 'colors' in parsed || 'cellSize' in parsed);

  if (!isGlyphV5 && !isLegacy) {
    return {
      valid: false,
      format: 'unknown',
      version: null,
      name: null,
      errors: [
        'Unrecognized project format: expected format="glyphart-project" (legacy "glyphforge-project" is also accepted) (.glyph) or a legacy StudioConfig JSON object.',
      ],
      warnings: [],
      summary: null,
    };
  }

  const cfg = isGlyphV5
    ? parsed.config && typeof parsed.config === 'object'
      ? parsed.config
      : {}
    : parsed;

  const scene = typeof cfg.scene === 'string' ? cfg.scene : 'humanoid_3d';
  if (!SCENE_IDS.has(scene)) {
    warnings.push(`Unknown scene "${scene}".`);
  }
  const builtInSculpture =
    typeof cfg.builtInSculpture === 'string' ? cfg.builtInSculpture : 'cyber_humanoid';
  if (!SCULPTURE_IDS.has(builtInSculpture)) {
    warnings.push(`Unknown builtInSculpture "${builtInSculpture}".`);
  }
  const renderStyle = typeof cfg.renderStyle === 'string' ? cfg.renderStyle : 'ascii';
  if (!STYLE_IDS.has(renderStyle)) {
    warnings.push(`Unknown renderStyle "${renderStyle}".`);
  }

  const layers = Array.isArray(cfg.layers) ? cfg.layers : [];
  if (layers.length > 5) {
    warnings.push(`Project defines ${layers.length} layers; runtime supports up to 5 layers.`);
  }

  const timeline =
    isGlyphV5 && parsed.timeline && typeof parsed.timeline === 'object'
      ? parsed.timeline
      : { duration: 8, keyframes: [] };
  const keyframes = Array.isArray(timeline.keyframes) ? timeline.keyframes : [];

  const sceneObjects = isGlyphV5 && Array.isArray(parsed.sceneObjects) ? parsed.sceneObjects : [];
  const sceneObjectKinds = {};
  for (const obj of sceneObjects) {
    const kind = obj && typeof obj.kind === 'string' ? obj.kind : 'unknown';
    sceneObjectKinds[kind] = (sceneObjectKinds[kind] || 0) + 1;
  }

  const paintFrames =
    isGlyphV5 && parsed.paint && Array.isArray(parsed.paint.frames)
      ? parsed.paint.frames.length
      : 0;
  const paintFps =
    isGlyphV5 && parsed.paint && typeof parsed.paint.fps === 'number' ? parsed.paint.fps : null;

  const nodeGraphNodes =
    isGlyphV5 && parsed.nodeGraph && Array.isArray(parsed.nodeGraph.nodes)
      ? parsed.nodeGraph.nodes.length
      : 0;
  const nodeGraphEdges =
    isGlyphV5 && parsed.nodeGraph && Array.isArray(parsed.nodeGraph.edges)
      ? parsed.nodeGraph.edges.length
      : 0;

  let customShaderSummary = {
    enabled: false,
    valid: null,
    errorCount: 0,
    uniformsUsed: [],
  };
  if (cfg.customShader && typeof cfg.customShader === 'object') {
    const enabled = Boolean(cfg.customShader.enabled);
    const code = typeof cfg.customShader.code === 'string' ? cfg.customShader.code : '';
    if (code.trim().length > 0) {
      const lint = handleValidateGlslShader({ code });
      customShaderSummary = {
        enabled,
        valid: lint.valid,
        errorCount: lint.errors.length,
        uniformsUsed: lint.uniformsUsed,
      };
      if (enabled && !lint.valid) {
        warnings.push(`Enabled custom GLSL shader has ${lint.errors.length} validation error(s).`);
      }
    }
  }

  const overlay = cfg.overlay && typeof cfg.overlay === 'object' ? cfg.overlay : {};

  return {
    valid: errors.length === 0,
    format: isGlyphV5 ? 'glyphart-project' : 'legacy-studio-config',
    version: isGlyphV5 && typeof parsed.version === 'string' ? parsed.version : isLegacy ? 'legacy' : null,
    name:
      typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim()
        : isLegacy
          ? 'Legacy StudioConfig'
          : 'Untitled Project',
    errors,
    warnings,
    summary: {
      scene,
      builtInSculpture,
      renderStyle,
      colors: normalizeColors(cfg.colors),
      seamlessLoop: Boolean(cfg.seamlessLoop),
      loopDuration: clamp(cfg.loopDuration, 2, 16, 6),
      overlayEnabled: Boolean(overlay.enabled),
      overlayScene: overlay.enabled && typeof overlay.scene === 'string' ? overlay.scene : null,
      layerCount: layers.length,
      layers: layers.map((l, idx) => ({
        id: typeof l?.id === 'string' ? l.id : `layer_${idx + 1}`,
        name: typeof l?.name === 'string' ? l.name : `Layer ${idx + 1}`,
        scene: typeof l?.scene === 'string' ? l.scene : 'unknown',
        blendMode: typeof l?.blendMode === 'string' ? l.blendMode : 'screen',
        enabled: l?.enabled !== false,
        opacity: clamp(l?.opacity, 0, 1, 0.5),
      })),
      keyframeCount: keyframes.length,
      timelineDuration: clamp(timeline.duration, 1, 120, 8),
      sceneObjectCount: sceneObjects.length,
      sceneObjectKinds,
      paintFrameCount: paintFrames,
      paintFps,
      nodeGraphNodeCount: nodeGraphNodes,
      nodeGraphEdgeCount: nodeGraphEdges,
      customShader: customShaderSummary,
    },
  };
}

function handleGetAiAutomationGuide(args = {}) {
  const topic = typeof args.topic === 'string' ? args.topic : 'all';

  const browserApi = {
    globalObject: 'window.__GLYPHART__',
    readyPromise: 'window.__GLYPHART_READY__ (resolves with the API; also a "glyphart:ready" DOM event)',
    version: '5.8.0',
    methods: [
      { name: 'listCapabilities()', returns: 'Scenes (9), renderStyles (5), blendModes (5), sculptures (16), svgIcons (16), onlineModels (12), templates (60), methods' },
      { name: 'getState()', returns: '{ workspace, config, sceneObjects, keyframes, timelineDuration, gpuTelemetry }' },
      { name: 'setConfig(patch)', description: 'Merges a Partial<StudioConfig> patch into live studio state' },
      { name: 'setWorkspace(mode)', description: 'Switches active tab: "studio" | "nodes" | "paint" | "glsl"' },
      { name: 'applyTemplate(templateId)', returns: 'boolean — applies one of the 60 curated templates' },
      { name: 'selectSculpture(sculptureId)', returns: 'boolean — switches to one of the 16 offline 3D sculptures' },
      { name: 'add3DObject(obj)', returns: 'SceneObject3D — adds primitive, text3d, or svg3d to 3D Builder' },
      { name: 'clear3DObjects()', description: 'Clears all user-created 3D scene objects' },
      { name: 'extrudeSvg(name, svgMarkup, color?)', returns: 'boolean — extrudes any <svg> string into 3D mesh' },
      { name: 'setGlslShader(code, enable?)', returns: '{ ok, compiled?, error, line, warnings? } — validates with static GLSL guard, compiles & toggles Shadertoy GLSL' },
      { name: 'setLayers(layers)', description: 'Replaces the v5.5 N-Layer compositor stack (up to 5 layers)' },
      { name: 'setKeyframes(keyframes, duration?)', description: 'Sets multi-track timeline keyframes and duration' },
      { name: 'loadGlyphProject(rawJson)', returns: '{ ok, error? } — imports a .glyph v5.0 or legacy JSON project' },
      { name: 'exportGlyphProject()', returns: 'GlyphProjectFile — exports current full project state' },
      { name: 'capturePng(options?)', returns: 'string | null — PNG data URL snapshot of current viewport; { transparent: true } gives an alpha background (API 5.6.0)' },
      { name: 'captureSvg(options?)', returns: 'string | null — crisp vector SVG export of current ASCII frame; { transparent: true } omits the page background (API 5.6.0)' },
      { name: 'captureTxt()', returns: 'string | null — plain ASCII text frame' },
      { name: 'captureAnsi(cols?, rows?, includeBg?)', returns: 'string | null — 24-bit TrueColor ANSI terminal string' },
      { name: 'exportMp4(options?)', returns: 'Promise<ExportResult> — offline H.264 MP4 { durationSec 0.5-20, fps 1-60, <= 600 frames } (API 5.7.0)' },
      { name: 'exportWebmAlpha(options?)', returns: 'Promise<ExportResult> — WebM VP9/VP8 with alpha (API 5.7.0)' },
      { name: 'exportPngSequence(options?)', returns: 'Promise<ExportResult> — ZIP of PNG frames; { transparent: true } for alpha (API 5.7.0)' },
      { name: 'getExportStatus()', returns: '{ busy, running: { exportId, format, progress } | null, ready: ExportResult | null, limits }' },
      { name: 'readExportChunk(exportId, index)', returns: 'Promise<{ exportId, index, chunkCount, bytes, base64 }> — 4 MiB raw per chunk' },
      { name: 'cancelExport(exportId?)', returns: 'boolean — aborts the running export (only that one when an id is given)' },
      { name: 'releaseExport(exportId?)', returns: 'boolean — frees the finished export and its blob URL' },
      { name: 'captureCellGridJson(options?)', returns: 'Promise<string | null> — glyphart-cell-grid v1 JSON of the current frame, or of timeline frame { frame 0-599, fps 1-60 } (API 5.8.0)' },
      { name: 'setDepthMap(pngBase64 | null)', returns: 'Promise<DepthStatus> — PNG depth map (<= 700 KiB, <= 2048 px per side) for the loaded image; null = built-in estimate (API 5.8.0)' },
      { name: 'getDepthStatus()', returns: '{ hasSource, source, kind, active, depthParallax, depthMotion, depthInvert, limits } (API 5.8.0)' },
    ],
  };

  const postMessageRpc = {
    requestFormat: {
      type: 'glyphart:call',
      id: 'req-1',
      method: 'applyTemplate',
      args: ['nat_wolf_alpha'],
    },
    responseFormat: {
      type: 'glyphart:result',
      id: 'req-1',
      ok: true,
      result: true,
    },
    security: `Strict explicit allowlist of the ${ALLOWED_LIVE_METHODS.length} public methods; no eval or dynamic prototype lookup.`,
    readySignal:
      'The bridge installs a few ms after load (TD-051): wait for the { type: "glyphart:ready", version, methods } message (sent to the parent/opener for allowed origins only). Calls sent earlier are buffered (up to 32) and answered once ready.',
  };

  const glyphSchema = {
    format: 'glyphart-project',
    version: '5.0',
    topLevelFields: [
      'format ("glyphart-project"; legacy "glyphforge-project" is still accepted on import)',
      'version ("5.0")',
      'name (string)',
      'savedAt (epoch ms)',
      'config (StudioConfig — scene, builtInSculpture, renderStyle, colors[4], bloom, trails, glitch, seamlessLoop, loopDuration, layers[<=5], customShader)',
      'timeline ({ duration, keyframes })',
      'sceneObjects (SceneObject3D[])',
      'paint ({ frames, fps, activeFrameIdx } | null)',
      'nodeGraph ({ nodes, edges } | null)',
    ],
  };

  const mcpTools = TOOLS.map((t) => ({ name: t.name, description: t.description }));

  const recipes = [
    {
      title: '1. Discover & Apply a 3D Sculpture Hero',
      steps: [
        'Call MCP tool list_sculptures_and_assets or list_templates(category="Animali & Natura").',
        'In browser automation, call window.__GLYPHART__.selectSculpture("wolf_lowpoly") or applyTemplate("nat_wolf_alpha").',
        'Capture output via window.__GLYPHART__.capturePng() or captureAnsi(80, 28, true).',
      ],
    },
    {
      title: '2. Compose & Load a Full Multi-Layer .glyph Project via MCP',
      steps: [
        'Call MCP tool compose_glyph_project with scene, layers (up to 5), sceneObjects, keyframes, and optional customShaderCode.',
        'Pass the returned projectJson into window.__GLYPHART__.loadGlyphProject(projectJson) OR open the returned #preset= URL.',
      ],
    },
    {
      title: '3. Extrude a Custom Brand SVG Logo into 3D ASCII',
      steps: [
        'Call window.__GLYPHART__.setConfig({ scene: "model_3d", renderStyle: "ascii", bloom: 0.65 }).',
        'Call window.__GLYPHART__.extrudeSvg("BrandLogo", "<svg viewBox=\\"0 0 100 100\\">...</svg>", "#38bdf8").',
        'Call window.__GLYPHART__.captureSvg() for vector output.',
      ],
    },
    {
      title: '4. Drive an Open Studio Browser Tab in Real Time via Live MCP Relay',
      steps: [
        'Start the local relay: node packages/mcp-bridge/live-relay.mjs (listens on ws://127.0.0.1:4179).',
        'In GlyphArt Studio, open AI Copilot -> Live MCP Relay and click Connect.',
        'Call MCP tool live_studio_status to verify connectedClients >= 1.',
        'Call MCP tool live_studio_call(method="selectSculpture", args=["wolf_lowpoly"]) and live_studio_call(method="capturePng", args=[]).',
      ],
    },
  ];

  const liveRelay = {
    script: 'packages/mcp-bridge/live-relay.mjs',
    defaultHost: '127.0.0.1',
    defaultPort: DEFAULT_LIVE_RELAY_PORT,
    wsUrl: `ws://127.0.0.1:${DEFAULT_LIVE_RELAY_PORT}`,
    httpStatusUrl: `http://127.0.0.1:${DEFAULT_LIVE_RELAY_PORT}/status`,
    httpRpcUrl: `http://127.0.0.1:${DEFAULT_LIVE_RELAY_PORT}/rpc`,
    mcpTools: ['live_studio_status', 'live_studio_call', 'live_studio_export', 'live_studio_set_shader', 'live_studio_capture_cells', 'live_studio_depth_map'],
    allowedMethods: ALLOWED_LIVE_METHODS,
    cliBatchRenderer: 'packages/mcp-bridge/cli-render.mjs',
  };

  if (topic === 'browser_api') return { version: SERVER_INFO.version, browserApi };
  if (topic === 'postmessage') return { version: SERVER_INFO.version, postMessageRpc };
  if (topic === 'glyph_schema') return { version: SERVER_INFO.version, glyphSchema };
  if (topic === 'mcp_tools') return { version: SERVER_INFO.version, mcpTools, resources: RESOURCES };
  if (topic === 'live_relay') return { version: SERVER_INFO.version, liveRelay };
  if (topic === 'recipes') return { version: SERVER_INFO.version, recipes };

  return {
    version: SERVER_INFO.version,
    browserApi,
    postMessageRpc,
    glyphSchema,
    liveRelay,
    mcpTools,
    resources: RESOURCES,
    recipes,
  };
}

function normalizeRelayPort(rawPort) {
  const num = Number(rawPort);
  if (Number.isInteger(num) && num >= 1 && num <= 65535) return num;
  return DEFAULT_LIVE_RELAY_PORT;
}

/** Relay shared secret: env GLYPHART_RELAY_TOKEN, else the 0600 token file written by live-relay.mjs. */
function relayToken(port) {
  return readRelayTokenSync(port);
}

function relayHttpRequest({ method, port, path: reqPath, body, timeoutMs = 4000 }) {
  return new Promise((resolve, reject) => {
    const payloadStr = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers: {
          ...(relayToken(port) ? { Authorization: `Bearer ${relayToken(port)}` } : {}),
          ...(payloadStr
            ? {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Length': Buffer.byteLength(payloadStr, 'utf8'),
              }
            : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch {
            json = null;
          }
          resolve({ statusCode: res.statusCode || 0, json, raw: text });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Request to 127.0.0.1:${port}${reqPath} timed out after ${timeoutMs}ms.`));
    });
    req.on('error', reject);
    if (payloadStr) {
      req.write(payloadStr);
    }
    req.end();
  });
}

function buildRelayInstructions(port) {
  return [
    `1. Start the local loopback WebSocket relay: node packages/mcp-bridge/live-relay.mjs${port !== DEFAULT_LIVE_RELAY_PORT ? ` --port ${port}` : ''}`,
    '2. Open GlyphArt Studio in your browser and open the AI Copilot drawer.',
    `3. Open the "Live MCP Relay" tab, paste the relay token printed by the relay at startup and click Connect (ws://127.0.0.1:${port}). The MCP server reads the token from env GLYPHART_RELAY_TOKEN or the token file the relay writes (~/.glyphart/relay-${port}.token).`,
    '4. Re-run live_studio_status or call live_studio_call to control the live canvas.',
  ];
}

async function handleLiveStudioStatus(args = {}) {
  const port = normalizeRelayPort(args.port);
  const wsUrl = `ws://127.0.0.1:${port}`;
  const statusUrl = `http://127.0.0.1:${port}/status`;

  try {
    const res = await relayHttpRequest({
      method: 'GET',
      port,
      path: '/status',
      timeoutMs: 3000,
    });

    if (res.statusCode >= 200 && res.statusCode < 300 && res.json && typeof res.json === 'object') {
      const connectedClients = Number(res.json.connectedClients || 0);
      return {
        running: true,
        host: '127.0.0.1',
        port,
        wsUrl,
        statusUrl,
        connectedClients,
        clients: Array.isArray(res.json.clients) ? res.json.clients : [],
        relayVersion: res.json.version ?? null,
        uptimeMs: res.json.uptimeMs ?? null,
        ...(connectedClients === 0
          ? {
              instructions: [
                'Relay is running, but no Studio browser tab is connected yet.',
                `Open GlyphArt Studio -> AI Copilot -> Live MCP Relay and click Connect (${wsUrl}).`,
              ],
            }
          : {}),
      };
    }

    return {
      running: res.statusCode === 401 || res.statusCode === 403,
      host: '127.0.0.1',
      port,
      wsUrl,
      statusUrl,
      connectedClients: 0,
      error:
        res.statusCode === 401 || res.statusCode === 403
          ? `Relay rejected the request (HTTP ${res.statusCode}): set GLYPHART_RELAY_TOKEN in the MCP server env to the token printed by live-relay.mjs (or let it read ~/.glyphart/relay-${port}.token).`
          : `Unexpected relay HTTP response (${res.statusCode}).`,
      instructions: buildRelayInstructions(port),
    };
  } catch (err) {
    return {
      running: false,
      host: '127.0.0.1',
      port,
      wsUrl,
      statusUrl,
      connectedClients: 0,
      error: err instanceof Error ? err.message : String(err),
      instructions: buildRelayInstructions(port),
    };
  }
}

async function handleLiveStudioCall(args = {}) {
  const method = args.method;
  const callArgs = args.args === undefined ? [] : args.args;
  const port = normalizeRelayPort(args.port);
  const isExport = LIVE_EXPORT_METHOD_SET.has(method);
  const timeoutMs = clamp(
    args.timeoutMs,
    500,
    isExport ? MAX_EXPORT_CALL_TIMEOUT_MS : MAX_CALL_TIMEOUT_MS,
    isExport ? MAX_EXPORT_CALL_TIMEOUT_MS : 10000
  );
  const requestId = args.requestId;

  if (typeof method !== 'string' || !ALLOWED_LIVE_METHOD_SET.has(method)) {
    return {
      ok: false,
      method: String(method ?? ''),
      port,
      error: `Method "${String(method ?? '')}" is not in the ${ALLOWED_LIVE_METHODS.length} allowlisted __GLYPHART__ methods.`,
      allowedMethods: ALLOWED_LIVE_METHODS,
    };
  }

  if (!Array.isArray(callArgs)) {
    return {
      ok: false,
      method,
      port,
      error: 'Parameter "args" must be an array.',
    };
  }

  if (requestId !== undefined && (typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId))) {
    return { ok: false, method, port, error: 'Parameter "requestId" must be 8-128 chars of [A-Za-z0-9._:-].' };
  }

  try {
    const res = await relayHttpRequest({
      method: 'POST',
      port,
      path: '/rpc',
      body: { method, args: callArgs, timeoutMs, ...(requestId !== undefined ? { requestId } : {}) },
      timeoutMs: timeoutMs + 2000,
    });

    if (res.json && typeof res.json === 'object') {
      return {
        ...res.json,
        port,
        method,
      };
    }

    return {
      ok: false,
      method,
      port,
      error: `Relay returned HTTP ${res.statusCode}: ${res.raw || 'Empty response'}`,
    };
  } catch (err) {
    return {
      ok: false,
      running: false,
      method,
      port,
      connectedClients: 0,
      error: `Could not reach GlyphArt Live Relay at http://127.0.0.1:${port}/rpc (${err instanceof Error ? err.message : String(err)}).`,
      instructions: buildRelayInstructions(port),
    };
  }
}

/** Per-user suffix of the default export folder: the POSIX uid, else the sanitized user name. */
function exportUserTag() {
  if (typeof process.getuid === 'function') return String(process.getuid());
  try {
    return os.userInfo().username.replace(/[^A-Za-z0-9._-]/g, '_') || 'user';
  } catch {
    return 'user';
  }
}

/**
 * Folder of live_studio_export files: env GLYPHART_EXPORT_DIR, else a per-user folder
 * <os tmp>/glyphart-exports-<uid> (never a name shared by every user of a multi-user /tmp).
 */
function exportOutputDir() {
  const fromEnv = (process.env.GLYPHART_EXPORT_DIR || '').trim();
  return fromEnv
    ? { dir: path.resolve(fromEnv), fromEnv: true }
    : { dir: path.join(os.tmpdir(), `glyphart-exports-${exportUserTag()}`), fromEnv: false };
}

/**
 * Creates the export folder (0700) or checks the existing one, and refuses a folder another local
 * user could tamper with: a symlink or a non-directory, (POSIX) one owned by another uid, one
 * writable by group/others, and for the default temp folder any group/other permission at all.
 * mkdirSync does not change the mode of an existing folder, so the check is on what is really there.
 */
function ensurePrivateExportDir({ dir, fromEnv }) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(dir);
  if (st.isSymbolicLink() || !st.isDirectory()) {
    throw new Error(`Export folder ${dir} is a symbolic link or not a directory: refusing to write there.`);
  }
  if (typeof process.getuid === 'function') {
    if (st.uid !== process.getuid()) {
      throw new Error(`Export folder ${dir} belongs to another user (uid ${st.uid}): refusing to write there.`);
    }
    const forbidden = fromEnv ? 0o022 : 0o077;
    if ((st.mode & forbidden) !== 0) {
      throw new Error(
        `Export folder ${dir} has permissions ${(st.mode & 0o777).toString(8)}: it must not be ${
          fromEnv ? 'writable by group or others' : 'accessible to group or others'
        } (chmod 700 it or set GLYPHART_EXPORT_DIR).`
      );
    }
  }
  return dir;
}

/** File name chosen by the server: the tab's suggestion reduced to [A-Za-z0-9._-], never a path. */
function safeExportFileName(suggested, ext) {
  const base = path
    .basename(typeof suggested === 'string' ? suggested : '')
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 96);
  const stem = base.toLowerCase().endsWith(ext) ? base.slice(0, -ext.length) : base;
  return `${Date.now()}_${stem || 'glyphart_export'}${ext}`;
}

async function relayRpcJson(port, body, timeoutMs) {
  const res = await relayHttpRequest({ method: 'POST', port, path: '/rpc', body, timeoutMs: timeoutMs + 5000 });
  if (res.json && typeof res.json === 'object') return res.json;
  return { ok: false, error: `Relay returned HTTP ${res.statusCode}: ${res.raw || 'Empty response'}` };
}

async function handleLiveStudioExport(args = {}) {
  const port = normalizeRelayPort(args.port);
  const format = args.format;
  const spec = typeof format === 'string' && Object.hasOwn(EXPORT_FORMATS, format) ? EXPORT_FORMATS[format] : null;
  if (!spec) {
    return { ok: false, port, error: `Parameter "format" must be one of: ${Object.keys(EXPORT_FORMATS).join(', ')}.` };
  }
  // Only known keys are forwarded; the Studio validates ranges and answers [EXPORT_INVALID_OPTIONS].
  const options = {};
  if (args.durationSec !== undefined) options.durationSec = args.durationSec;
  if (args.fps !== undefined) options.fps = args.fps;
  if (args.transparent !== undefined) options.transparent = args.transparent;
  const timeoutMs = clamp(args.timeoutMs, 5000, MAX_EXPORT_CALL_TIMEOUT_MS, MAX_EXPORT_CALL_TIMEOUT_MS);
  // At-most-once on the relay: a lost HTTP answer never starts a second render.
  const requestId = `mcp-export-${crypto.randomUUID()}`;

  let started;
  try {
    started = await relayRpcJson(port, { method: spec.method, args: [options], timeoutMs, requestId }, timeoutMs);
  } catch (err) {
    return {
      ok: false,
      running: false,
      port,
      format,
      error: `Could not reach GlyphArt Live Relay at http://127.0.0.1:${port}/rpc (${err instanceof Error ? err.message : String(err)}).`,
      instructions: buildRelayInstructions(port),
    };
  }
  if (!started.ok) return { ...started, port, format, requestId };

  const meta = started.result && typeof started.result === 'object' ? started.result : {};
  const { exportId, bytes, chunkCount } = meta;
  if (
    typeof exportId !== 'string' ||
    !Number.isInteger(bytes) ||
    bytes < 0 ||
    bytes > MAX_EXPORT_FILE_BYTES ||
    !Number.isInteger(chunkCount) ||
    chunkCount < 1 ||
    chunkCount > MAX_EXPORT_CHUNKS
  ) {
    return { ok: false, port, format, error: 'The Studio returned invalid or oversized export metadata.', exportId };
  }

  try {
    const parts = [];
    let total = 0;
    for (let index = 0; index < chunkCount; index++) {
      const chunk = await relayRpcJson(port, { method: 'readExportChunk', args: [exportId, index], timeoutMs: 30000 }, 30000);
      const b64 = chunk.ok && chunk.result && typeof chunk.result.base64 === 'string' ? chunk.result.base64 : null;
      if (b64 === null) {
        return { ok: false, port, format, exportId, error: `readExportChunk(${index}) failed: ${chunk.error ?? 'no data'}` };
      }
      const buf = Buffer.from(b64, 'base64');
      total += buf.length;
      if (total > bytes) {
        return { ok: false, port, format, exportId, error: 'The Studio sent more bytes than announced.' };
      }
      parts.push(buf);
    }
    if (total !== bytes) {
      return { ok: false, port, format, exportId, error: `Incomplete export: ${total} of ${bytes} bytes.` };
    }
    const data = Buffer.concat(parts, total);
    const dir = ensurePrivateExportDir(exportOutputDir());
    const filePath = path.join(dir, safeExportFileName(meta.fileName, spec.ext));
    fs.writeFileSync(filePath, data, { mode: 0o600, flag: 'wx' });
    return {
      ok: true,
      port,
      format,
      path: filePath,
      bytes,
      sha256: crypto.createHash('sha256').update(data).digest('hex'),
      mimeType: typeof meta.mimeType === 'string' ? meta.mimeType : null,
      frames: meta.frames ?? null,
      durationSec: meta.durationSec ?? null,
      fps: meta.fps ?? null,
      transparent: meta.transparent === true,
      exportId,
    };
  } catch (err) {
    return { ok: false, port, format, exportId, error: err instanceof Error ? err.message : String(err) };
  } finally {
    // Free the tab's copy (best effort; it also expires on its own after 10 minutes).
    await relayRpcJson(port, { method: 'releaseExport', args: [exportId], timeoutMs: 5000 }, 5000).catch(() => {});
  }
}

async function handleLiveStudioSetShader(args = {}) {
  const code = args.code;
  const enable = args.enable === undefined ? true : Boolean(args.enable);
  const port = normalizeRelayPort(args.port);
  const timeoutMs = clamp(args.timeoutMs, 500, MAX_CALL_TIMEOUT_MS, 10000);

  if (typeof code !== 'string') {
    return {
      ok: false,
      compiled: false,
      stage: 'guard',
      enabled: false,
      error: 'Parameter "code" must be a GLSL source string.',
      line: 1,
      warnings: [],
    };
  }

  const guard = validateGlslSource(code);
  if (!guard.ok) {
    return {
      ok: false,
      compiled: false,
      stage: 'guard',
      enabled: false,
      error: guard.error,
      line: guard.line,
      warnings: guard.warnings,
    };
  }

  const relayRes = await handleLiveStudioCall({
    method: 'setGlslShader',
    args: [code, enable],
    port,
    timeoutMs,
  });

  if (!relayRes.ok) {
    return {
      ok: false,
      compiled: false,
      enabled: false,
      stage: 'compile',
      error: relayRes.error ?? 'Failed to reach GlyphArt Studio live relay.',
      line: null,
      warnings: guard.warnings,
      raw: relayRes,
    };
  }

  const tabRes = relayRes.result && typeof relayRes.result === 'object' ? relayRes.result : {};
  const ok = tabRes.ok === true;
  const compiled = ok && tabRes.compiled !== false;
  const tabWarnings = Array.isArray(tabRes.warnings)
    ? tabRes.warnings.filter((w) => typeof w === 'string')
    : [];
  const mergedWarnings = Array.from(new Set([...guard.warnings, ...tabWarnings]));
  const line = typeof tabRes.line === 'number' && Number.isFinite(tabRes.line) ? tabRes.line : null;
  const error = ok
    ? null
    : typeof tabRes.error === 'string' && tabRes.error.length > 0
      ? tabRes.error
      : 'GLSL shader compilation failed.';

  return {
    ok,
    compiled,
    enabled: ok ? enable : false,
    stage: ok ? 'ready' : 'compile',
    error,
    line,
    warnings: mergedWarnings,
    raw: relayRes,
  };
}

function handleReadResource(requestedUri) {
  // Legacy glyphforge:// URIs are kept as aliases of glyphart:// for backward compatibility.
  const uri = typeof requestedUri === 'string' ? requestedUri.replace(/^glyphforge:\/\//, 'glyphart://') : requestedUri;
  switch (uri) {
    case 'glyphart://catalog/scenes':
      return {
        ok: true,
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(handleListScenes(), null, 2),
          },
        ],
      };
    case 'glyphart://catalog/assets':
      return {
        ok: true,
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(handleListSculpturesAndAssets({}), null, 2),
          },
        ],
      };
    case 'glyphart://catalog/templates':
      return {
        ok: true,
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(handleListTemplates({}), null, 2),
          },
        ],
      };
    case 'glyphart://docs/ai-automation-guide':
      return {
        ok: true,
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(handleGetAiAutomationGuide({ topic: 'all' }), null, 2),
          },
        ],
      };
    default:
      return { ok: false, error: `Unknown resource URI: ${uri}` };
  }
}

/**
 * Rebuilds a glyphart-cell-grid v1 document from known fields only, or null. The tab is not trusted: size,
 * dimensions, row lengths and colours are checked, extra keys are dropped. For a real grid the key order
 * is the Studio's, so the text is byte-identical to the Export Center file.
 */
function parseTabCellGrid(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_CELL_GRID_CHARS) return null;
  let d;
  try {
    d = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!d || typeof d !== 'object' || d.format !== 'glyphart-cell-grid' || d.version !== 1) return null;
  const dim = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_CELL_GRID_DIM;
  if (!dim(d.cols) || !dim(d.rows)) return null;
  if (typeof d.renderStyle !== 'string' || !/^[a-z0-9_]{1,32}$/.test(d.renderStyle)) return null;
  if (typeof d.configHash !== 'string' || !/^fnv1a32:[0-9a-f]{8}$/.test(d.configHash)) return null;
  const rowsOk =
    Array.isArray(d.chars) &&
    d.chars.length === d.rows &&
    d.chars.every((r) => typeof r === 'string' && Array.from(r).length === d.cols);
  const coloursOk = (list) =>
    Array.isArray(list) &&
    list.length === d.cols * d.rows &&
    list.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c));
  if (!rowsOk || !coloursOk(d.fg) || !coloursOk(d.bg)) return null;
  return {
    format: d.format,
    version: d.version,
    cols: d.cols,
    rows: d.rows,
    renderStyle: d.renderStyle,
    configHash: d.configHash,
    chars: d.chars,
    fg: d.fg,
    bg: d.bg,
  };
}

async function handleLiveStudioCaptureCells(args = {}) {
  const port = normalizeRelayPort(args.port);
  // Only known keys are forwarded; the Studio validates ranges and answers [EXPORT_INVALID_OPTIONS].
  const options = {};
  if (args.frame !== undefined) options.frame = args.frame;
  if (args.fps !== undefined) options.fps = args.fps;
  const timeline = Object.keys(options).length > 0;
  const res = await handleLiveStudioCall({
    method: 'captureCellGridJson',
    args: timeline ? [options] : [],
    port,
    timeoutMs: timeline ? MAX_CALL_TIMEOUT_MS : 10000,
  });
  if (!res.ok) return res;
  if (res.result === null) return { ok: false, port, error: 'The Studio has no frame to capture yet.' };
  const grid = parseTabCellGrid(res.result);
  if (!grid) return { ok: false, port, error: 'The Studio returned an invalid or oversized cell grid.' };
  try {
    const data = Buffer.from(JSON.stringify(grid), 'utf8');
    const dir = ensurePrivateExportDir(exportOutputDir());
    const filePath = path.join(dir, safeExportFileName(`glyphart_${grid.renderStyle}_cells.json`, '.json'));
    fs.writeFileSync(filePath, data, { mode: 0o600, flag: 'wx' });
    return {
      ok: true,
      port,
      path: filePath,
      bytes: data.length,
      sha256: crypto.createHash('sha256').update(data).digest('hex'),
      format: grid.format,
      version: grid.version,
      cols: grid.cols,
      rows: grid.rows,
      renderStyle: grid.renderStyle,
      configHash: grid.configHash,
    };
  } catch (err) {
    return { ok: false, port, error: err instanceof Error ? err.message : String(err) };
  }
}

async function handleLiveStudioDepthMap(args = {}) {
  const port = normalizeRelayPort(args.port);
  const { action, pngBase64 } = args;
  if (typeof action !== 'string' || !DEPTH_ACTIONS.includes(action)) {
    return { ok: false, port, error: `Parameter "action" must be one of: ${DEPTH_ACTIONS.join(', ')}.` };
  }
  if (action !== 'set' && pngBase64 !== undefined) {
    return { ok: false, port, error: 'Parameter "pngBase64" is only valid with action "set".' };
  }
  if (action === 'status') return handleLiveStudioCall({ method: 'getDepthStatus', args: [], port });
  if (action === 'clear') return handleLiveStudioCall({ method: 'setDepthMap', args: [null], port });

  // Cheap refusals before the relay; the Studio runs the full PNG checks ([DEPTH_*] codes).
  if (typeof pngBase64 !== 'string') {
    return { ok: false, port, error: 'action "set" requires "pngBase64" (base64 of a PNG).' };
  }
  const base64 = pngBase64.startsWith(PNG_DATA_URL_PREFIX) ? pngBase64.slice(PNG_DATA_URL_PREFIX.length) : pngBase64;
  if (base64.length > MAX_DEPTH_BASE64_CHARS) {
    return { ok: false, port, error: '[DEPTH_TOO_LARGE] The depth map is larger than 716800 bytes.' };
  }
  if (!base64.startsWith('iVBORw0KGgo') || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    return { ok: false, port, error: '[DEPTH_INVALID_IMAGE] "pngBase64" is not the base64 of a PNG (no path or URL is accepted).' };
  }
  return handleLiveStudioCall({ method: 'setDepthMap', args: [base64], port });
}

async function handleToolCall(name, args) {
  switch (name) {
    case 'list_scenes':
      return { ok: true, data: handleListScenes() };
    case 'create_preset_url':
      return { ok: true, data: handleCreatePresetUrl(args) };
    case 'validate_glsl_shader':
      return { ok: true, data: handleValidateGlslShader(args) };
    case 'generate_embed_tag':
      return { ok: true, data: handleGenerateEmbedTag(args) };
    case 'list_sculptures_and_assets':
      return { ok: true, data: handleListSculpturesAndAssets(args) };
    case 'list_templates':
      return { ok: true, data: handleListTemplates(args) };
    case 'compose_glyph_project':
      return { ok: true, data: handleComposeGlyphProject(args) };
    case 'generate_ansi_banner':
      return { ok: true, data: handleGenerateAnsiBanner(args) };
    case 'inspect_glyph_project':
      return { ok: true, data: handleInspectGlyphProject(args) };
    case 'get_ai_automation_guide':
      return { ok: true, data: handleGetAiAutomationGuide(args) };
    case 'live_studio_status':
      return { ok: true, data: await handleLiveStudioStatus(args) };
    case 'live_studio_call':
      return { ok: true, data: await handleLiveStudioCall(args) };
    case 'live_studio_export':
      return { ok: true, data: await handleLiveStudioExport(args) };
    case 'live_studio_set_shader':
      return { ok: true, data: await handleLiveStudioSetShader(args) };
    case 'live_studio_capture_cells':
      return { ok: true, data: await handleLiveStudioCaptureCells(args) };
    case 'live_studio_depth_map':
      return { ok: true, data: await handleLiveStudioDepthMap(args) };
    default:
      return { ok: false, error: `Unknown tool: ${name}` };
  }
}

/** Extracts a JSON-RPC id from any parsed JSON value without ever throwing (42, null, [], strings...). */
function safeRpcId(msg) {
  if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) return null;
  const id = msg.id;
  return typeof id === 'string' || typeof id === 'number' ? id : null;
}

async function handleRpcRequest(msg) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: safeRpcId(msg),
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  const isNotification = msg.id === undefined;

  if (msg.method === 'notifications/initialized' || msg.method === 'notifications/cancelled') {
    return null;
  }

  if (msg.method === 'initialize') {
    const clientVersion =
      msg.params && typeof msg.params.protocolVersion === 'string'
        ? msg.params.protocolVersion
        : PROTOCOL_VERSION;
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: clientVersion || PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
        },
        serverInfo: SERVER_INFO,
      },
    };
  }

  if (msg.method === 'ping') {
    return { jsonrpc: '2.0', id: msg.id, result: {} };
  }

  if (msg.method === 'resources/list') {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: { resources: RESOURCES },
    };
  }

  if (msg.method === 'resources/read') {
    const uri = msg.params && typeof msg.params.uri === 'string' ? msg.params.uri : '';
    if (!uri) {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32602, message: 'Invalid params: missing resource uri' },
      };
    }
    const outcome = handleReadResource(uri);
    if (!outcome.ok) {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32002, message: outcome.error },
      };
    }
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: { contents: outcome.contents },
    };
  }

  if (msg.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: { tools: TOOLS },
    };
  }

  if (msg.method === 'tools/call') {
    const params = msg.params;
    if (!params || typeof params !== 'object' || typeof params.name !== 'string') {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32602, message: 'Invalid params: missing tool name' },
      };
    }
    const outcome = await handleToolCall(params.name, params.arguments ?? {});
    if (!outcome.ok) {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          isError: true,
          content: [{ type: 'text', text: outcome.error }],
        },
      };
    }
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(outcome.data, null, 2) }],
      },
    };
  }

  if (isNotification) return null;

  return {
    jsonrpc: '2.0',
    id: msg.id,
    error: { code: -32601, message: `Method not found: ${msg.method}` },
  };
}

// Stdio transport supporting newline-delimited JSON-RPC (standard MCP stdio)
// and Content-Length framed JSON-RPC seamlessly.
let inputBuffer = Buffer.alloc(0);

function writeResponse(response, useContentLength) {
  if (!response) return;
  const payload = JSON.stringify(response);
  if (useContentLength) {
    const byteLength = Buffer.byteLength(payload, 'utf8');
    process.stdout.write(`Content-Length: ${byteLength}\r\n\r\n${payload}`);
  } else {
    process.stdout.write(`${payload}\n`);
  }
}

function processMessageText(rawText, useContentLength) {
  const trimmed = rawText.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    writeResponse(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      },
      useContentLength
    );
    return;
  }
  Promise.resolve(handleRpcRequest(parsed))
    .then((response) => {
      writeResponse(response, useContentLength);
    })
    .catch((err) => {
      writeResponse(
        {
          jsonrpc: '2.0',
          id: safeRpcId(parsed),
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : String(err),
          },
        },
        useContentLength
      );
    });
}

function drainBuffer() {
  while (inputBuffer.length > 0) {
    // Trim leading CR/LF before checking framing mode
    let leading = 0;
    while (
      leading < inputBuffer.length &&
      (inputBuffer[leading] === 0x0a || inputBuffer[leading] === 0x0d)
    ) {
      leading++;
    }
    if (leading > 0) {
      inputBuffer = inputBuffer.subarray(leading);
      if (inputBuffer.length === 0) break;
    }

    // Check for Content-Length header framing
    const prefix = inputBuffer.subarray(0, Math.min(32, inputBuffer.length)).toString('utf8');
    if (/^content-length:/i.test(prefix)) {
      const headerEnd = inputBuffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;
      const headerStr = inputBuffer.subarray(0, headerEnd).toString('utf8');
      const match = /content-length:\s*(\d+)/i.exec(headerStr);
      if (!match) {
        inputBuffer = inputBuffer.subarray(headerEnd + 4);
        continue;
      }
      const length = Number.parseInt(match[1], 10);
      if (!Number.isSafeInteger(length) || length > MAX_MESSAGE_BYTES) {
        inputBuffer = inputBuffer.subarray(headerEnd + 4);
        rejectOversize(`Content-Length exceeds ${MAX_MESSAGE_BYTES} bytes`);
        continue;
      }
      const total = headerEnd + 4 + length;
      if (inputBuffer.length < total) break;
      const body = inputBuffer.subarray(headerEnd + 4, total).toString('utf8');
      inputBuffer = inputBuffer.subarray(total);
      processMessageText(body, true);
      continue;
    }

    // Default: newline-delimited JSON-RPC
    const nlIndex = inputBuffer.indexOf(0x0a);
    if (nlIndex === -1) break;
    const line = inputBuffer.subarray(0, nlIndex).toString('utf8');
    inputBuffer = inputBuffer.subarray(nlIndex + 1);
    processMessageText(line, false);
  }
}

// Hard caps so a runaway/hostile peer cannot exhaust memory.
const MAX_MESSAGE_BYTES = 8 * 1024 * 1024; // one JSON-RPC message (Content-Length body or one line)
const MAX_HEADER_BYTES = 1024; // Content-Length header block

function rejectOversize(reason) {
  writeResponse(
    { jsonrpc: '2.0', id: null, error: { code: -32600, message: `Invalid Request: ${reason}` } },
    false
  );
}

process.stdin.on('data', (chunk) => {
  const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
  inputBuffer = Buffer.concat([inputBuffer, buf]);
  drainBuffer();
  if (inputBuffer.length > MAX_MESSAGE_BYTES + MAX_HEADER_BYTES) {
    inputBuffer = Buffer.alloc(0);
    rejectOversize(`message exceeds ${MAX_MESSAGE_BYTES} bytes`);
  }
});

// Never let a stray error kill the stdio transport: answer with a JSON-RPC error instead of exiting.
function reportFatal(err) {
  try {
    writeResponse(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32603, message: `Internal error: ${err instanceof Error ? err.message : String(err)}` },
      },
      false
    );
  } catch {
    /* stdout closed */
  }
}
process.on('uncaughtException', reportFatal);
process.on('unhandledRejection', reportFatal);

process.stdin.on('end', () => {
  if (inputBuffer.length > 0) {
    const leftover = inputBuffer.toString('utf8').trim();
    if (leftover && !/^content-length:/i.test(leftover)) {
      processMessageText(leftover, false);
    }
  }
});
