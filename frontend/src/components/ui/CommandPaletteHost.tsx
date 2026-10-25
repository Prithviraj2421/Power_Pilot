import React from 'react';
import { CommandPalette } from './CommandPalette';
import { useCommandPaletteStore } from '../../store/useCommandPaletteStore';
import { useCommandPaletteShortcut } from '../../hooks/useCommandPaletteShortcut';

/** Renders the single command palette and listens for its shortcut. Lives inside the router, outside every layout. */
export const CommandPaletteHost: React.FC = () => {
  useCommandPaletteShortcut();
  const isOpen = useCommandPaletteStore((s) => s.isOpen);
  const close = useCommandPaletteStore((s) => s.close);
  return <CommandPalette isOpen={isOpen} onClose={close} />;
};
