import { useEffect } from 'react';
import { useCommandPaletteStore } from '../store/useCommandPaletteStore';

/** Mounted once (CommandPaletteHost). Ctrl+K on Windows/Linux, Cmd+K on macOS; Escape closes. */
export function useCommandPaletteShortcut(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const { isOpen, toggle, close } = useCommandPaletteStore.getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggle();
      } else if (e.key === 'Escape' && isOpen) {
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
