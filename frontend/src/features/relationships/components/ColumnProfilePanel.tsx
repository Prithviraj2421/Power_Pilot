import React from 'react';
import { X } from 'lucide-react';
import { Card } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import type { ColumnProfileView } from '../galaxyData';

const ADDITIVITY_WORD: Record<string, string> = {
  additive: 'can be added up',
  non_additive: 'is a per-item value: never added up, averaged instead',
  semi_additive: 'is a level over time: only the latest value is used',
  identifier: 'is a label (an id, code or phone number): never added up',
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-baseline justify-between gap-3 text-xs">
    <span className="text-fg-muted">{label}</span>
    <span className="text-right text-fg">{children}</span>
  </div>
);

/** One column: what PowerPilot thinks it is, how it may be added up (with the evidence), how clean it is, and what uses it. All read from the analysis. */
export const ColumnProfilePanel: React.FC<{ profile: ColumnProfileView; onClose: () => void }> = ({ profile, onClose }) => (
  <Card className="space-y-4 p-5" role="region" aria-label={`Column ${profile.name}`} data-testid="column-profile">
    <header className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <h4 className="truncate font-mono text-base font-bold text-fg">{profile.name}</h4>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Badge variant={profile.role === 'unknown' ? 'derived' : 'primary'} showDot={false}>
            {profile.role === 'unknown' ? 'no meaning found from the name' : profile.role}
          </Badge>
          {profile.ambiguous && (
            <Badge variant="warning" showDot={false}>
              not sure
            </Badge>
          )}
        </div>
      </div>
      <button type="button" onClick={onClose} aria-label="Close the column profile" className="cursor-pointer rounded-lg p-1.5 text-fg-muted hover:bg-fg/5 hover:text-fg">
        <X className="h-4 w-4" />
      </button>
    </header>

    <div className="space-y-1.5">
      <Row label="Stored as">{profile.physicalType}</Row>
      {profile.roleConfidence !== null && profile.role !== 'unknown' && (
        <Row label="How sure of its meaning">
          <VerifiedNumber value={profile.roleConfidence} unit="fraction" decimals={0} size="sm" animate={false} status="derived" label="Confidence in the column's meaning" />
        </Row>
      )}
      {profile.quality && (
        <>
          <Row label="Quality">
            <VerifiedNumber value={profile.quality.overall_score} unit="percent" decimals={0} size="sm" animate={false} status="derived" label="Column quality score" />
          </Row>
          <Row label="Complete">
            <VerifiedNumber value={profile.quality.completeness} unit="percent" decimals={0} size="sm" animate={false} status="derived" label="Completeness" />
          </Row>
        </>
      )}
    </div>

    {profile.additivity && (
      <section className="space-y-1" data-testid="column-additivity">
        <h5 className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">How it may be added up</h5>
        <p className="text-sm text-fg">
          This column {ADDITIVITY_WORD[profile.additivity.class] ?? profile.additivity.reason}.
        </p>
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-fg-2">
          {profile.additivity.evidence.map((item) => (
            <li key={`${item.kind}-${item.text}`}>{item.text}</li>
          ))}
        </ul>
      </section>
    )}

    <section className="space-y-1">
      <h5 className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">KPIs that use it</h5>
      {profile.kpis.length === 0 ? <p className="text-xs text-fg-muted">No KPI uses this column.</p> : <p className="text-xs text-fg">{profile.kpis.join(', ')}</p>}
    </section>

    <section className="space-y-1">
      <h5 className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">Links to other columns</h5>
      {profile.links.length === 0 ? (
        <p className="text-xs text-fg-muted">None found.</p>
      ) : (
        <ul className="space-y-1 text-xs text-fg-2">
          {profile.links.map((link) => (
            <li key={`${link.source}-${link.target}-${link.kind}`}>
              <span className="font-mono text-fg">{link.source === profile.name ? link.target : link.source}</span> · {link.label}
            </li>
          ))}
        </ul>
      )}
    </section>
  </Card>
);
