import type { TemplateItem } from '../types/studio';
import { TEMPLATES_PART_1 } from './templates/templatesPart1';
import { TEMPLATES_PART_2 } from './templates/templatesPart2';

export { GLSL_STARTER_PRESETS, type GlslStarterPreset } from './templates/glslStarters';

/**
 * Built-in templates, in display order. The data lives in `./templates/` (split by section to keep
 * every file under 1,500 lines, Piano v10 Q7); this module keeps the public import path.
 */
export const TEMPLATES: TemplateItem[] = [...TEMPLATES_PART_1, ...TEMPLATES_PART_2];
