import React from 'react';
import { PIPELINE_STAGES, GATE_STAGE_INDEX } from '../../data/pipelineStages';
import { SITE_STATS } from '../../data/siteStats';
import { formatNumber } from '../../utils/formatNumber';

const WIDTH = 960;
const HEIGHT = 190;
const LEFT = 52;
const STEP = (WIDTH - 2 * LEFT) / (PIPELINE_STAGES.length - 1);
const MID = 82;
const nodeX = (i: number) => LEFT + i * STEP;

/**
 * The same content as the 3D scene, as plain SVG: the real pipeline stages in order, measures arriving, the gate where nonsense ones are refused
 * and the rest going on to the output. Shown when the device cannot or should not run the 3D scene (reduced motion, no WebGL, a weak device).
 */
export const StaticEngineDiagram: React.FC = () => {
  const gateX = nodeX(GATE_STAGE_INDEX);
  const share = formatNumber(SITE_STATS.redShare * 100, { unit: 'percent', decimals: 1 });
  const description = `The ${PIPELINE_STAGES.length} pipeline stages in order: ${PIPELINE_STAGES.map((s) => s.label).join(', ')}. Measures arrive on the left. At ${PIPELINE_STAGES[GATE_STAGE_INDEX].label}, the ones that cannot be proven are refused and the rest continue to the output.`;

  return (
    <figure className="w-full" data-testid="static-engine-diagram">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={description} className="w-full h-auto">
        <line x1={nodeX(0)} y1={MID} x2={nodeX(PIPELINE_STAGES.length - 1)} y2={MID} stroke="var(--pp-border)" strokeWidth={2} />
        <line x1={gateX} y1={MID} x2={nodeX(PIPELINE_STAGES.length - 1)} y2={MID} stroke="var(--pp-primary)" strokeWidth={2} />

        {/* measures arriving, scattered */}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
          <circle key={k} cx={LEFT - 38 + (k % 4) * 9} cy={MID - 22 + ((k * 13) % 44)} r={2.6} fill="var(--pp-fg-subtle)" />
        ))}

        {PIPELINE_STAGES.map((stage, i) => {
          const isGate = i === GATE_STAGE_INDEX;
          const kept = i >= GATE_STAGE_INDEX;
          return (
            <g key={stage.id}>
              <circle
                cx={nodeX(i)}
                cy={MID}
                r={isGate ? 17 : 11}
                fill="var(--pp-card)"
                stroke={kept ? 'var(--pp-primary)' : 'var(--pp-fg-subtle)'}
                strokeWidth={isGate ? 3 : 2}
              />
              <text x={nodeX(i)} y={MID + 3.5} textAnchor="middle" fontSize={isGate ? 11 : 9} fontFamily="var(--font-mono)" fill="var(--pp-fg)">
                {stage.id}
              </text>
            </g>
          );
        })}

        {/* refused at the gate: they leave the line */}
        {[0, 1, 2].map((k) => (
          <g key={k}>
            <path d={`M ${gateX + 6} ${MID + 18} Q ${gateX + 22 + k * 10} ${MID + 38 + k * 14} ${gateX + 34 + k * 22} ${MID + 62 + k * 10}`} stroke="var(--pp-danger)" strokeWidth={1.5} fill="none" strokeDasharray="3 3" />
            <circle cx={gateX + 34 + k * 22} cy={MID + 62 + k * 10} r={3.5} fill="var(--pp-danger)" />
          </g>
        ))}
        <text x={gateX + 112} y={MID + 78} fontSize={11} fill="var(--pp-danger)" fontFamily="var(--font-sans)">
          refused at the gate
        </text>

        {/* output */}
        <circle cx={nodeX(PIPELINE_STAGES.length - 1) + 30} cy={MID} r={9} fill="var(--pp-success)" />
        <text x={nodeX(PIPELINE_STAGES.length - 1) + 30} y={MID - 16} fontSize={11} textAnchor="end" fill="var(--pp-success)" fontFamily="var(--font-sans)">
          verified
        </text>
      </svg>
      <figcaption className="mt-2 text-xs text-fg-muted">
        Illustration, not your data. Each dot is a candidate measure; red ones are refused at stage {GATE_STAGE_INDEX + 1}. Without that gate, {share} of the measures a naive tool emits are nonsense (benchmark of {SITE_STATS.datasets} public datasets).
      </figcaption>
    </figure>
  );
};
