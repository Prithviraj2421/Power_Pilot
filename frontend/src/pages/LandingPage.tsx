import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Upload, Zap, FileSpreadsheet, AlertCircle, Moon, Sun, Search } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { PipelineUploadExperience } from '../features/upload/components/PipelineUploadExperience';
import { useUploadAnalysis } from '../features/upload/useUploadAnalysis';
import { EngineBackdrop, useQualityTier } from '../features/landing/EngineBackdrop';
import { StaticEngineDiagram } from '../features/landing/StaticEngineDiagram';
import { ProofScenes, KnownLimits } from '../features/landing/ProofScenes';
import { PowerBIPanel } from '../features/landing/PowerBIPanel';
import { usePreferencesStore } from '../store/usePreferencesStore';
import { useCommandPaletteStore } from '../store/useCommandPaletteStore';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { fileName, isProcessing, stageIndex, uploadError, handleFileChange } = useUploadAnalysis();
  const tier = useQualityTier();
  const { theme, toggleTheme } = usePreferencesStore();
  const openPalette = useCommandPaletteStore((s) => s.open);

  return (
    <div className="min-h-screen bg-background text-fg relative selection:bg-primary selection:text-on-primary" data-tier={tier}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-primary focus:text-on-primary">
        Skip to content
      </a>
      {!isProcessing && <EngineBackdrop tier={tier} />}

      <header className="h-16 border-b border-border px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30 bg-background/85 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary-muted text-primary rounded-xl border border-primary/30">
            <Zap className="w-5 h-5" aria-hidden="true" />
          </div>
          <span className="font-extrabold text-xl text-fg tracking-tight">
            Power<span className="text-primary">Pilot</span>
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={openPalette}
            aria-label="Open command menu"
            className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-surface/80 hover:bg-surface-hover border border-border rounded-xl text-xs text-fg-2 hover:text-fg transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <kbd className="font-mono text-[10px]">Ctrl K</kbd>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="p-2 rounded-xl border border-border bg-surface/80 hover:bg-surface-hover text-fg-2 hover:text-fg transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <Button variant="outline" size="sm" onClick={() => navigate('/workspace')}>
            Open workspace
          </Button>
        </div>
      </header>

      <main id="main" className="relative z-10">
        {isProcessing ? (
          <div className="max-w-7xl mx-auto px-6 pt-16 pb-24">
            <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
              <PipelineUploadExperience currentStageIndex={stageIndex} datasetName={fileName} />
            </motion.div>
          </div>
        ) : (
          <>
            <section data-scene={0} className="min-h-[88vh] flex items-center py-16">
              <div className="w-full max-w-7xl mx-auto px-6">
                <div className="max-w-2xl rounded-3xl bg-background/80 sm:bg-transparent p-4 sm:p-0">
                  <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="text-5xl sm:text-7xl font-extrabold tracking-tight text-fg leading-[1.05]">
                    Every number, proven.
                  </motion.h1>
                  <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }} className="mt-4 text-xl sm:text-2xl text-primary font-medium">
                    Anything we cannot prove is left out.
                  </motion.p>
                  <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.2 }} className="mt-5 text-lg text-fg-2 leading-relaxed max-w-xl">
                    Upload a CSV or Excel file. PowerPilot builds the Power BI model and recomputes every KPI on your data before it shows it to you.
                  </motion.p>

                  <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.3 }} className="mt-8 flex flex-col sm:flex-row sm:items-start gap-4">
                    <label className="inline-flex items-center gap-3 px-6 py-3.5 rounded-xl bg-primary text-on-primary font-semibold cursor-pointer border border-primary/40 hover:bg-primary-hover transition-colors focus-within:ring-2 focus-within:ring-primary/50 focus-within:ring-offset-2 focus-within:ring-offset-background">
                      {/* Kept in step with SUPPORTED_EXTENSIONS in app/datasets/readers.py. The pipeline works on a DataFrame and never cared about the
                          source format; only this gate did. */}
                      <input type="file" accept=".csv,.tsv,.txt,.xlsx,.xlsm,.json" onChange={handleFileChange} className="sr-only" aria-label="Upload a dataset (CSV, Excel, TSV or JSON)" />
                      <Upload className="w-5 h-5" aria-hidden="true" />
                      Upload data
                    </label>
                    <PowerBIPanel />
                  </motion.div>
                  <p className="mt-3 text-xs text-fg-muted flex items-center gap-1.5">
                    <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                    CSV, Excel (.xlsx), TSV or JSON, up to 50 MB
                  </p>

                  {uploadError && (
                    <div role="alert" className="mt-4 flex items-start gap-3 p-4 bg-danger/10 border border-danger/30 rounded-2xl text-left">
                      <AlertCircle className="w-4 h-4 text-danger mt-0.5 shrink-0" aria-hidden="true" />
                      <div>
                        <span className="block text-sm font-semibold text-danger">Analysis failed</span>
                        <span className="block text-xs text-fg mt-0.5">{uploadError}</span>
                      </div>
                    </div>
                  )}
                </div>

                {tier === 'static' && (
                  <div className="mt-12 rounded-3xl border border-border bg-card p-4 sm:p-6">
                    <StaticEngineDiagram />
                  </div>
                )}
              </div>
            </section>

            <ProofScenes />
            <KnownLimits />
          </>
        )}
      </main>

      <footer className="relative z-10 border-t border-border px-6 py-8 text-xs text-fg-muted text-center">PowerPilot. Numbers on this page come from the benchmark in backend/eval/results.</footer>
    </div>
  );
};
