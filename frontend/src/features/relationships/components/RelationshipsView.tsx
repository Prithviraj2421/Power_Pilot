import React from 'react';
import { MasterIntelligenceResult, RelationshipReport } from '../../../types';
import { RelationshipCard } from './RelationshipCard';
import { GalaxyView } from './GalaxyView';

export interface RelationshipsViewProps {
  report: RelationshipReport;
  /** The whole analysis: with it the columns are also shown as a galaxy. */
  result?: MasterIntelligenceResult;
}

export const RelationshipsView: React.FC<RelationshipsViewProps> = ({ report, result }) => {
  if (!report || report.all_relationships.length === 0) return null;

  return (
    <div className="space-y-6">
      {result && <GalaxyView result={result} />}
      <div>
        <h3 className="text-lg font-bold text-fg mb-1">Entity Relationships & Key Linkages</h3>
        <p className="text-xs text-fg-muted">
          Detected Primary Keys, Foreign Keys, Dimensional Parent-Child Hierarchies, and Semantic Associations for Data Modeling.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {report.all_relationships.map((rel, idx) => (
          <RelationshipCard key={idx} relationship={rel} />
        ))}
      </div>
    </div>
  );
};
