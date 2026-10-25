import React from 'react';
import type { KPIRecommendation } from '../../../types';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { unitForKind } from '../../../utils/formatNumber';
import { useDatasetCurrency } from '../../../hooks/useDatasetCurrency';
import { kpiProvenance, kpiStatus } from '../kpiNumber';

export interface KpiValueProps {
  kpi: KPIRecommendation;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

/** A KPI's computed value as a VerifiedNumber: unit from the server's value_kind, currency from the data, provenance from the recorded trace. */
export const KpiValue: React.FC<KpiValueProps> = ({ kpi, size = 'lg', className }) => {
  const currency = useDatasetCurrency();
  return (
    <VerifiedNumber
      value={kpi.computed_value}
      unit={unitForKind(kpi.value_kind)}
      currency={currency}
      status={kpiStatus(kpi)}
      label={kpi.name}
      provenance={kpiProvenance(kpi)}
      size={size}
      className={className}
    />
  );
};
