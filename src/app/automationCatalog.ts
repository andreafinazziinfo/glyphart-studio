import type { SculptureCatalogItem } from '../data/assetLibrary';
import type { TemplateItem } from '../types/studio';

/** Template and sculpture catalogs the automation hooks resolve ids against (a lazy chunk: ~60 kB raw, not needed for first paint). */
export interface AutomationCatalog {
  templates: readonly TemplateItem[];
  sculptures: readonly SculptureCatalogItem[];
}

let loaded: AutomationCatalog | null = null;
let pending: Promise<AutomationCatalog> | null = null;

/** Loads the catalogs once. A failed download is not cached, so the next call retries. */
export function loadAutomationCatalog(): Promise<AutomationCatalog> {
  pending ??= Promise.all([import('../data/templates'), import('../data/assetLibrary')])
    .then(([tpl, assets]) => {
      loaded = { templates: tpl.TEMPLATES, sculptures: assets.SCULPTURE_CATALOG };
      return loaded;
    })
    .catch((err: unknown) => {
      pending = null;
      throw err;
    });
  return pending;
}

/** The catalogs once `loadAutomationCatalog` settled; `null` before. The AI bridge installs only after that. */
export function getLoadedCatalog(): AutomationCatalog | null {
  return loaded;
}
