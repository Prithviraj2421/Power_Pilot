import React from 'react';
import { VerifiedNumber } from '../../components/ui/VerifiedNumber';
import { SITE_STATS, type SiteStat } from '../../data/siteStats';

/** A benchmark number: derived (it comes from the harness, not from your data), with its scope and source on the provenance card. */
export const SiteStatNumber: React.FC<{ stat: SiteStat; size?: 'md' | 'lg' | 'xl' }> = ({ stat, size = 'xl' }) => (
  <VerifiedNumber
    value={stat.value}
    unit="percent"
    trim
    status="derived"
    size={size}
    label={stat.label}
    provenance={{ question: stat.label, notes: [stat.scope, `Source: ${SITE_STATS.source}`] }}
  />
);
