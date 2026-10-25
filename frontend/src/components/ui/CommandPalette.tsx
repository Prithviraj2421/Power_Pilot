import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Command, ArrowRight, X, Upload, Settings as SettingsIcon, Moon, Sun, Sparkles } from 'lucide-react';
import { WORKSPACE_SECTIONS } from '../../pages/workspaceSections';
import { useAppStore } from '../../store/useAppStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

interface PaletteAction {
  id: string;
  label: string;
  category: string;
  icon: React.ReactNode;
  run: () => void;
}

/** The shortcut (Ctrl/Cmd+K) and Escape are handled once in CommandPaletteHost; this component is the dialog. */
export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const theme = usePreferencesStore((s) => s.theme);
  const toggleTheme = usePreferencesStore((s) => s.toggleTheme);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (isOpen) {
      opener.current = document.activeElement;
      setQuery('');
      setHighlight(0);
    } else if (opener.current instanceof HTMLElement) {
      opener.current.focus();
      opener.current = null;
    }
  }, [isOpen]);

  const actions = useMemo<PaletteAction[]>(
    () => [
      ...WORKSPACE_SECTIONS.map((section) => ({
        id: `tab-${section.id}`,
        label: section.label,
        category: 'Workspace',
        icon: React.cloneElement(section.icon as React.ReactElement<{ className?: string }>, { className: 'w-4 h-4 text-primary' }),
        run: () => {
          setActiveTab(section.id);
          navigate('/workspace');
        },
      })),
      {
        id: 'ask-copilot',
        label: 'Ask the copilot a question',
        category: 'Copilot',
        icon: <Sparkles className="w-4 h-4 text-primary" />,
        run: () => {
          setActiveTab('copilot');
          navigate('/workspace');
        },
      },
      { id: 'upload', label: 'Upload a new dataset (.csv / .xlsx)', category: 'Dataset', icon: <Upload className="w-4 h-4 text-primary" />, run: () => navigate('/') },
      { id: 'settings', label: 'Settings', category: 'App', icon: <SettingsIcon className="w-4 h-4 text-primary" />, run: () => navigate('/settings') },
      {
        id: 'theme',
        label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        category: 'App',
        icon: theme === 'dark' ? <Sun className="w-4 h-4 text-primary" /> : <Moon className="w-4 h-4 text-primary" />,
        run: toggleTheme,
      },
    ],
    [navigate, setActiveTab, theme, toggleTheme]
  );

  const filtered = actions.filter((a) => a.label.toLowerCase().includes(query.trim().toLowerCase()));
  const active = Math.min(highlight, Math.max(filtered.length - 1, 0));

  if (!isOpen) return null;

  const choose = (action: PaletteAction) => {
    action.run();
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight(Math.min(active + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight(Math.max(active - 1, 0));
    } else if (e.key === 'Enter' && filtered[active]) {
      e.preventDefault();
      choose(filtered[active]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4 bg-scrim backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Command menu" className="w-full max-w-xl bg-card border border-border rounded-2xl shadow-glass overflow-hidden" onKeyDown={onKeyDown}>
        <div className="flex items-center px-4 py-3.5 border-b border-border gap-3">
          <Search className="w-5 h-5 text-fg-muted" aria-hidden="true" />
          <input
            type="text"
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="command-results"
            aria-activedescendant={filtered[active] ? `cmd-${filtered[active].id}` : undefined}
            aria-label="Search commands"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlight(0);
            }}
            placeholder="Type a command or jump to a section..."
            className="w-full bg-transparent text-fg text-sm focus:outline-none placeholder-fg-subtle font-medium"
          />
          <button type="button" onClick={onClose} aria-label="Close command menu" className="p-1 text-fg-muted hover:text-fg rounded-lg transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div id="command-results" role="listbox" className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-fg-muted p-4 text-center">No matching commands.</p>
          ) : (
            filtered.map((item, index) => (
              <button
                key={item.id}
                id={`cmd-${item.id}`}
                type="button"
                role="option"
                aria-selected={index === active}
                onClick={() => choose(item)}
                onMouseMove={() => setHighlight(index)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-left text-sm text-fg transition-colors cursor-pointer ${index === active ? 'bg-surface-hover' : ''}`}
              >
                <div className="flex items-center gap-3">
                  <div className="p-1.5 rounded-lg bg-surface border border-border">{item.icon}</div>
                  <div>
                    <span className="font-semibold text-fg">{item.label}</span>
                    <span className="text-xs text-fg-subtle block font-normal">{item.category}</span>
                  </div>
                </div>
                <ArrowRight className={`w-4 h-4 transition-opacity ${index === active ? 'opacity-100 text-primary' : 'opacity-0'}`} aria-hidden="true" />
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-border bg-surface/50 flex items-center justify-between text-xs text-fg-muted">
          <div className="flex items-center gap-2">
            <Command className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>Up/Down to move, Enter to open</span>
          </div>
          <div className="flex items-center gap-2">
            <kbd className="bg-fg/10 px-1.5 py-0.5 rounded text-[10px] font-mono text-fg-2">ESC</kbd>
            <span>to close</span>
          </div>
        </div>
      </div>
    </div>
  );
};
