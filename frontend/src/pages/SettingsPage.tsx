import React from 'react';
import { Sliders, Monitor, Moon, Sun } from 'lucide-react';
import { PageContainer } from '../components/layout/PageContainer';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { usePreferencesStore } from '../store/usePreferencesStore';
import { apiClient } from '../api/apiClient';

export const SettingsPage: React.FC = () => {
  const { theme, setTheme, denseView, autoAnalyzeOnUpload, setDenseView, setAutoAnalyzeOnUpload } = usePreferencesStore();

  return (
    <PageContainer>
      <PageHeader
        title="Application Settings"
        description="Configure PowerPilot executive UI preferences, API defaults, and pipeline behavior."
      />

      <div className="max-w-3xl space-y-6">
        <Card className="p-6">
          <h3 className="text-lg font-bold text-fg mb-4 flex items-center gap-2">
            <Sun className="w-5 h-5 text-primary" />
            <span>Appearance</span>
          </h3>
          <div className="flex items-center justify-between text-sm">
            <div>
              <p className="font-semibold text-fg">Theme</p>
              <p className="text-xs text-fg-muted">Dark is the default. Both themes keep the same meaning colours for verified, ambiguous and failed.</p>
            </div>
            <div role="radiogroup" aria-label="Theme" className="flex rounded-lg border border-border overflow-hidden">
              {([
                ['dark', 'Dark', Moon],
                ['light', 'Light', Sun],
              ] as const).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={theme === value}
                  onClick={() => setTheme(value)}
                  className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    theme === value ? 'bg-primary text-on-primary' : 'bg-surface text-fg-2 hover:bg-surface-hover'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <h3 className="text-lg font-bold text-fg mb-4 flex items-center gap-2">
            <Sliders className="w-5 h-5 text-primary" />
            <span>Workspace & Display</span>
          </h3>

          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between py-3 border-b border-border">
              <div>
                <p className="font-semibold text-fg">Dense Compact Layout</p>
                <p className="text-xs text-fg-muted">Reduce card padding for high-density monitors.</p>
              </div>
              <input
                type="checkbox"
                checked={denseView}
                onChange={(e) => setDenseView(e.target.checked)}
                className="w-5 h-5 accent-primary rounded bg-surface border-border cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between py-3">
              <div>
                <p className="font-semibold text-fg">Auto-Analyze on Upload</p>
                <p className="text-xs text-fg-muted">Automatically trigger the 10-stage pipeline upon file select.</p>
              </div>
              <input
                type="checkbox"
                checked={autoAnalyzeOnUpload}
                onChange={(e) => setAutoAnalyzeOnUpload(e.target.checked)}
                className="w-5 h-5 accent-primary rounded bg-surface border-border cursor-pointer"
              />
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <h3 className="text-lg font-bold text-fg mb-4 flex items-center gap-2">
            <Monitor className="w-5 h-5 text-primary" />
            <span>API & Connection Defaults</span>
          </h3>

          <div className="space-y-3 text-xs text-fg-2">
            <div className="flex justify-between py-1">
              <span className="text-fg-muted">Backend API URL:</span>
              <span className="font-mono text-primary">{apiClient.defaults.baseURL || window.location.origin}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-fg-muted">Pipeline Endpoint:</span>
              <span className="font-mono text-fg">/api/v1/intelligence/analyze-csv</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-fg-muted">Axios Request Timeout:</span>
              <span className="font-mono text-fg">60,000 ms</span>
            </div>
          </div>
        </Card>
      </div>
    </PageContainer>
  );
};
