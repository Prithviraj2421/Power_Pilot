import React, { useEffect } from 'react';
import { Sparkles, CheckCircle2, AlertCircle, Command, Search, Moon, Sun, Menu } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useAnalysisStore } from '../../store/useAnalysisStore';
import { Badge } from '../ui/Badge';
import { VerifiedNumber } from '../ui/VerifiedNumber';
import { useCommandPaletteStore } from '../../store/useCommandPaletteStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import { DATASET_CHIP_FLIP_ID, playDatasetChip } from '../../features/pipeline/datasetChipFlip';

export const Navbar: React.FC = () => {
  const { currentDatasetName, intelligenceResult, status } = useAnalysisStore();
  const openPalette = useCommandPaletteStore((s) => s.open);
  const setMobileNavOpen = useAppStore((s) => s.setMobileNavOpen);
  const { theme, toggleTheme } = usePreferencesStore();

  // when the pipeline view hands over to the workspace, the dataset chip travels here from where it was
  useEffect(() => {
    void playDatasetChip();
  }, []);

  const domain = intelligenceResult?.dataset_profile?.detected_domain || 'Unclassified';
  const confidence = intelligenceResult?.dataset_profile?.domain_confidence || 0;
  const grade = intelligenceResult?.quality_report?.grade;

  return (
    <header className="h-16 bg-card/80 backdrop-blur-md border-b border-border px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-20">
        {/* Left Dataset Status Indicator */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button type="button" onClick={() => setMobileNavOpen(true)} aria-label="Open the menu" className="md:hidden p-2 rounded-xl border border-border bg-surface/80 text-fg-2 hover:text-fg cursor-pointer">
            <Menu className="w-4 h-4" />
          </button>
          <div data-flip-id={DATASET_CHIP_FLIP_ID} className="flex min-w-0 items-center gap-2 px-3 py-1.5 bg-surface/80 border border-border rounded-xl">
            <span aria-hidden="true" className="w-2 h-2 shrink-0 rounded-full bg-primary" />
            <span className="hidden sm:inline text-xs font-semibold text-fg-2">Dataset:</span>
            <span className="text-xs font-bold text-fg max-w-[120px] sm:max-w-[200px] truncate">
              {currentDatasetName || 'No Dataset Selected'}
            </span>
          </div>

          {currentDatasetName && (
            <Badge variant="primary" size="sm" className="hidden lg:inline-flex">
              {domain.toUpperCase()} (<VerifiedNumber value={confidence} unit="fraction" decimals={0} size="sm" animate={false} label="Domain confidence" />)
            </Badge>
          )}

          {grade && (
            <Badge variant="derived" size="sm" className="hidden lg:inline-flex">
              GRADE {grade}
            </Badge>
          )}
        </div>

        {/* Center/Right Actions & Command Palette Trigger */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {/* Quick Command Trigger Badge (Linear Style) */}
          <button
            onClick={openPalette}
            aria-label="Open command menu"
            className="flex items-center gap-2 px-3 py-1.5 bg-surface/80 hover:bg-surface-hover border border-border rounded-xl text-xs font-medium text-fg-2 hover:text-fg transition-all cursor-pointer group"
          >
            <Search className="w-3.5 h-3.5 text-fg-muted group-hover:text-primary transition-colors" />
            <span className="hidden xl:inline">Search or jump to...</span>
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-fg/10 border border-border rounded text-[10px] font-mono text-fg-2">
              <Command className="w-2.5 h-2.5" />K
            </kbd>
          </button>

          {/* Status Indicators */}
          {status === 'analyzing' && (
            <div role="status" className="flex items-center gap-2 text-xs text-primary font-semibold bg-primary-muted px-3 py-1.5 rounded-xl border border-primary/30">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Analyzing...</span>
            </div>
          )}
          {status === 'success' && (
            <div className="flex items-center gap-1.5 text-xs text-derived font-semibold bg-derived/10 px-3 py-1.5 rounded-xl border border-derived/30">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Analysis complete</span>
            </div>
          )}
          {status === 'error' && (
            <div role="alert" className="flex items-center gap-1.5 text-xs text-danger font-semibold bg-danger/10 px-3 py-1.5 rounded-xl border border-danger/30">
              <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pipeline Error</span>
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="p-2 rounded-xl border border-border bg-surface/80 hover:bg-surface-hover text-fg-2 hover:text-fg transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>
  );
};
