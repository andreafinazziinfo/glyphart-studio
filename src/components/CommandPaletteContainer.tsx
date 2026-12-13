import { useCommandPaletteActions, type CommandPaletteHandlers } from '../app/useCommandPaletteActions';
import { useAppStores } from '../state/appStores';
import { CommandPaletteModal } from './CommandPaletteModal';

export interface CommandPaletteContainerProps {
  handlers: CommandPaletteHandlers;
  open: boolean;
  onClose: () => void;
}

/**
 * Lazy chunk of the command palette: builds the actions (scenes, styles, the ~43 kB template catalog) and
 * renders the modal. Mounted only while the palette is open, so none of this ships in the initial JS.
 */
export function CommandPaletteContainer({ handlers, open, onClose }: CommandPaletteContainerProps) {
  const stores = useAppStores();
  const actions = useCommandPaletteActions(stores, handlers);
  return <CommandPaletteModal open={open} onClose={onClose} actions={actions} />;
}
