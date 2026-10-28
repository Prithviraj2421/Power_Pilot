import React from 'react';
import { KPIRecommendation } from '../../../types';
import { MetricCard } from '../../../components/ui/MetricCard';
import { TrendingUp, Target, ShieldAlert, Award } from 'lucide-react';
import { KpiValue } from '../../kpis/components/KpiValue';

export interface KpiScorecardGridProps {
  kpis: KPIRecommendation[];
}

export const KpiScorecardGrid: React.FC<KpiScorecardGridProps> = ({ kpis }) => {
  if (!kpis || kpis.length === 0) return null;

  const icons = [
    <TrendingUp key="trend" className="w-5 h-5 text-primary" />,
    <Target key="target" className="w-5 h-5 text-success" />,
    <Award key="award" className="w-5 h-5 text-primary" />,
    <ShieldAlert key="alert" className="w-5 h-5 text-warning" />,
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {kpis.map((kpi, index) => (
        <MetricCard
          key={index}
          title={kpi.name}
          value={<KpiValue kpi={kpi} size="lg" />}
          subtitle={kpi.target_threshold || kpi.business_impact || kpi.reason}
          badge={kpi.priority}
          icon={icons[index % icons.length]}
        />
      ))}
    </div>
  );
};
