import { createContext, useContext } from 'react';
import { createExportSlice, type ExportSlice } from './exportStore';
import { createToastSlice, type ToastSlice } from './toastStore';
import { createUiSlice, type UiSlice } from './uiStore';

/**
 * All external stores of one `App` instance. Created once per mount (not module singletons), so
 * every mount starts from fresh state exactly as the former `useState` calls did (tests mount App
 * many times; HMR remounts it).
 */
export interface AppStores {
  ui: UiSlice;
  toast: ToastSlice;
  exports: ExportSlice;
}

export function createAppStores(): AppStores {
  return {
    ui: createUiSlice(),
    toast: createToastSlice(),
    exports: createExportSlice(),
  };
}

export const AppStoresContext = createContext<AppStores | null>(null);

/** Stores of the enclosing `App`; throws outside it so a missing provider fails loudly in tests. */
export function useAppStores(): AppStores {
  const stores = useContext(AppStoresContext);
  if (!stores) throw new Error('useAppStores must be used inside <AppStoresContext.Provider>');
  return stores;
}
