# Contributing to GlyphForge / Plety ASCII Hub

Thank you for your interest in contributing! Every contribution — new GLSL procedural scenes, VFX passes, 3D humanoid rigs, ASCII palettes, export formats, or bug fixes — is welcome.

## Development Workflow

```bash
npm install
npm run dev
```

## Quality Checks Before Opening a Pull Request

Make sure all CI checks pass locally:

```bash
npm run typecheck   # TypeScript strict mode
npm run lint        # ESLint static analysis
npm test            # Vitest unit & GLSL WebGL1 safety tests
npm run build       # Production Vite bundle
```

## Shader Guidelines
- Keep all fragment shaders **WebGL1 (`GLSL ES 1.00`) compatible**.
- Never pass potentially zero or negative bases to `pow(x, y)` (use `x * x` for squares or `pow(max(x, 0.0001), y)`).
- Keep glyph atlas textures Power-Of-Two (`512x1024`, `256x128`) for universal GPU support.
