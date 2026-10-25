import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileCheck,
  ShieldCheck,
  Search,
  Tag,
  Globe,
  Briefcase,
  Lightbulb,
  Network,
  Code,
  Target,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { PIPELINE_STAGES } from '../../../data/pipelineStages';

export interface PipelineStage {
  id: number;
  label: string;
  subtext: string;
  icon: React.ReactNode;
  status: 'pending' | 'active' | 'completed';
}

export interface PipelineUploadExperienceProps {
  currentStageIndex: number;
  datasetName: string;
}

export const PipelineUploadExperience: React.FC<PipelineUploadExperienceProps> = ({
  currentStageIndex,
  datasetName,
}) => {
  // The pipeline's real stages (from the backend's own comments, via siteStats.json), with the one-line description of each.
  const icons = [FileCheck, Search, Tag, Globe, Code, Briefcase, Lightbulb, Sparkles, Network, ShieldCheck, Target, CheckCircle2];
  const stages: Omit<PipelineStage, 'status'>[] = PIPELINE_STAGES.map((stage, i) => {
    const Icon = icons[i % icons.length];
    return { id: stage.id, label: stage.label, subtext: stage.does, icon: <Icon className="w-4 h-4" /> };
  });

  return (
    <div className="w-full max-w-4xl mx-auto p-8 bg-card/80 backdrop-blur-2xl border border-border rounded-3xl shadow-glass relative overflow-hidden">

      {/* Header Telemetry */}
      <div className="flex items-center justify-between mb-8 pb-4 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-primary/20 text-primary rounded-2xl border border-primary/40 shadow-glow">
            <Sparkles className="w-6 h-6 animate-spin" />
          </div>
          <div>
            <h3 className="text-lg font-extrabold text-fg tracking-tight">
              Running the PowerPilot pipeline
            </h3>
            <p className="text-xs text-fg-muted">
              Dataset: <span className="text-primary font-semibold">{datasetName}</span> | {stages.length} stages
            </p>
          </div>
        </div>

        <div className="px-4 py-1.5 bg-primary-muted border border-primary/30 rounded-full text-primary font-mono text-xs font-bold">
          STAGE {Math.min(currentStageIndex + 1, stages.length)} / {stages.length}
        </div>
      </div>

      <p className="mb-4 text-xs text-fg-muted">These are the pipeline&apos;s real stages. The highlight moves on a timer, not on live progress from the server.</p>

      {/* The stages */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {stages.map((stage, idx) => {
          const isDone = idx < currentStageIndex;
          const isActive = idx === currentStageIndex;

          return (
            <motion.div
              key={stage.id}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: idx * 0.05 }}
              className={`p-4 rounded-2xl border transition-all duration-300 relative ${
                isActive
                  ? 'bg-primary/15 border-primary/60 shadow-glow scale-[1.02]'
                  : isDone
                  ? 'bg-success/5 border-success/30'
                  : 'bg-surface/50 border-border/50 opacity-50'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`p-2 rounded-xl border transition-colors ${
                    isActive
                      ? 'bg-primary text-on-primary border-primary/80 animate-pulse'
                      : isDone
                      ? 'bg-success/20 text-success border-success/40'
                      : 'bg-fg/5 text-fg-muted border-border/50'
                  }`}
                >
                  {stage.icon}
                </div>

                <div className="flex-1 min-w-0">
                  <span className="text-xs font-bold text-fg block truncate">{stage.label}</span>
                  <span className="text-[11px] text-fg-muted block truncate">{stage.subtext}</span>
                </div>

                {isDone && <CheckCircle2 className="w-4 h-4 text-success flex-shrink-0" />}
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
