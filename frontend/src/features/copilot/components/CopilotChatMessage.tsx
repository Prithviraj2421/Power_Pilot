import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, User, CheckCircle2, AlertCircle, ShieldCheck } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { cn } from '../../../utils/cn';
import type { CopilotCitation } from '../../../services/copilotService';
import { formatFactValue, segmentAnswer } from './citations';

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  content: string;
  intent?: string;
  evidence?: string[];
  recommended_actions?: string[];
  suggested_followups?: string[];
  /** Which engine produced this answer. */
  source?: 'llm' | 'rules';
  /** Set when the language model was skipped or its answer was rejected. */
  fallbackReason?: string | null;
  /** Cited figures in `content`, for hover provenance. */
  citations?: CopilotCitation[];
  /** Reveal the answer word by word. It is only ever the already-verified answer: the server checks every number before anything is shown. */
  reveal?: boolean;
}

type Part = ReturnType<typeof segmentAnswer>[number];

/** The words of the answer, in order, with each cited figure as one piece, so a reveal never cuts a number in half. */
function pieces(parts: Part[]): Part[] {
  return parts.flatMap((part): Part[] => ('citation' in part ? [part] : part.text.split(/(\s+)/).filter(Boolean).map((text) => ({ text }))));
}

/** How many pieces to show: all of them at once (or under reduced motion), else one step at a time until done. */
function useRevealed(total: number, enabled: boolean): number {
  const reduced = useReducedMotion();
  const instant = !enabled || reduced;
  const [shown, setShown] = useState(instant ? total : 0);
  useEffect(() => {
    if (instant) {
      setShown(total);
      return;
    }
    const step = Math.max(1, Math.ceil(total / 70));
    const timer = setInterval(() => setShown((n) => (n + step >= total ? (clearInterval(timer), total) : n + step)), 28);
    return () => clearInterval(timer);
  }, [instant, total]);
  return shown;
}

const Citation: React.FC<{ part: Part & { citation: CopilotCitation } }> = ({ part }) => (
  <span data-testid="citation" data-fact-id={part.citation.fact_id}>
    <VerifiedNumber
      text={part.text}
      value={part.citation.value}
      status="verified"
      size="inline"
      animate={false}
      label={part.citation.label}
      provenance={{
        question: part.citation.label,
        notes: [`Recorded value: ${formatFactValue(part.citation)}`, 'The number was written by the AI, then checked by the server against this recorded fact: its value, unit and meaning.'],
      }}
    />
  </span>
);

/** The answer text. While it is being revealed the moving text is hidden from assistive tech and the whole answer is read instead. */
const Answer: React.FC<{ content: string; citations?: CopilotCitation[]; reveal: boolean }> = ({ content, citations, reveal }) => {
  const parts = useMemo(() => segmentAnswer(content, citations), [content, citations]);
  const all = useMemo(() => pieces(parts), [parts]);
  const shown = useRevealed(all.length, reveal);
  const revealing = reveal && shown < all.length;

  const render = (list: Part[], plainCitations: boolean) =>
    list.map((part, index) =>
      'citation' in part && !plainCitations ? <Citation key={index} part={part as Part & { citation: CopilotCitation }} /> : <React.Fragment key={index}>{part.text}</React.Fragment>
    );

  if (!revealing) return <>{render(parts, false)}</>;
  return (
    <>
      <span aria-hidden="true">{render(all.slice(0, shown), true)}</span>
      <span className="sr-only">{content}</span>
    </>
  );
};

export const CopilotChatMessage: React.FC<{
  message: ChatMessage;
  onFollowupClick?: (prompt: string) => void;
}> = ({ message, onFollowupClick }) => {
  const isUser = message.sender === 'user';

  return (
    <div className={cn('flex gap-4 p-4 rounded-xl mb-3', isUser ? 'bg-surface/50 border border-border' : 'bg-card border border-primary/30 shadow-glass')}>
      <div
        className={cn(
          'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5',
          isUser ? 'bg-surface text-fg-muted border border-border' : 'bg-primary/20 text-primary border border-primary/30'
        )}
      >
        {isUser ? <User className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
      </div>

      <div className="flex-1 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-fg-2">
            {isUser ? 'You' : 'PowerPilot AI Copilot'}
          </span>
          {message.intent && (
            <Badge variant="primary" size="sm">
              {message.intent}
            </Badge>
          )}
        </div>

        <p className="text-sm text-fg leading-relaxed">
          <Answer content={message.content} citations={isUser ? [] : message.citations} reveal={!isUser && !!message.reveal} />
        </p>

        {/* Who answered. A reader should never have to guess whether an answer was generated or composed from the analysis directly. */}
        {!isUser && message.source && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-fg-subtle" data-testid="answer-source">
            <Badge variant={message.source === 'llm' ? 'primary' : 'derived'} showDot={false}>
              {message.source === 'llm' ? 'answered by: AI (verified)' : 'answered by: rules'}
            </Badge>
            <span>
              {message.source === 'llm'
                ? 'Generated from this dataset’s analysis; every figure verified against it.'
                : 'Composed directly from the computed analysis.'}
              {message.fallbackReason ? ` ${message.fallbackReason}` : ''}
            </span>
          </div>
        )}

        {/* Supporting Evidence */}
        {message.evidence && message.evidence.length > 0 && (
          <div className="p-3 bg-surface/80 rounded-lg border border-border text-xs space-y-1">
            <span className="font-semibold text-fg-muted uppercase tracking-wider block mb-1 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 text-primary" />
              Supporting Intelligence Proof Points:
            </span>
            {message.evidence.map((ev, idx) => (
              <p key={idx} className="text-fg-2">
                • {ev}
              </p>
            ))}
          </div>
        )}

        {/* Recommended Actions */}
        {message.recommended_actions && message.recommended_actions.length > 0 && (
          <div className="p-3 bg-success-muted/10 rounded-lg border border-success/20 text-xs space-y-1">
            <span className="font-semibold text-success uppercase tracking-wider block mb-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              Recommended Action Plan:
            </span>
            {message.recommended_actions.map((act, idx) => (
              <p key={idx} className="text-fg font-medium">
                → {act}
              </p>
            ))}
          </div>
        )}

        {/* Suggested Followups */}
        {message.suggested_followups && message.suggested_followups.length > 0 && (
          <div className="pt-2 flex flex-wrap gap-1.5">
            {message.suggested_followups.map((fup, idx) => (
              <button
                key={idx}
                onClick={() => onFollowupClick && onFollowupClick(fup)}
                className="text-xs text-primary hover:underline bg-primary-muted px-2.5 py-1 rounded-full border border-primary/20 cursor-pointer"
              >
                {fup}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
