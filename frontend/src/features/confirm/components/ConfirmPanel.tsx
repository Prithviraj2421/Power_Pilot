import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, HelpCircle } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { cn } from '../../../utils/cn';
import type { ConfirmAnswers, ConfirmQuestion } from '../../../types';

export interface ConfirmPanelProps {
  questions: ConfirmQuestion[];
  /** How many things were unsure in all; more than are asked here when the list was capped. */
  ambiguousTotal?: number;
  busy?: boolean;
  error?: string | null;
  onConfirm: (answers: ConfirmAnswers) => void;
  onSkip: () => void;
}

const keyOf = (q: ConfirmQuestion) => (q.kind === 'domain' ? '__domain__' : q.column ?? q.prompt);

/**
 * The "confirm what PowerPilot is unsure about" step, one question at a time on a full screen. Nothing is pre-selected: only the answers a person
 * gives are sent, and anything left unanswered stays as PowerPilot read it.
 */
export const ConfirmPanel: React.FC<ConfirmPanelProps> = ({ questions, ambiguousTotal, busy = false, error, onConfirm, onSkip }) => {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const first = useRef<HTMLInputElement>(null);

  const total = questions.length;
  const question = questions[Math.min(index, total - 1)];
  const key = keyOf(question);
  const answered = Object.keys(chosen).length;
  const last = index >= total - 1;
  const more = Math.max(0, (ambiguousTotal ?? total) - total);

  useEffect(() => {
    first.current?.focus();
  }, [index]);

  const submit = () => {
    const answers: ConfirmAnswers = { column_overrides: {} };
    for (const q of questions) {
      const value = chosen[keyOf(q)];
      if (!value) continue;
      if (q.kind === 'domain') answers.domain_override = value;
      else if (q.column) answers.column_overrides[q.column] = value;
    }
    onConfirm(answers);
  };

  const next = () => (last ? undefined : setIndex(index + 1));

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-background/95 p-4"
      data-testid="confirm-panel"
      role="form"
      aria-label="Confirm what PowerPilot is unsure about"
    >
      <div className="w-full max-w-2xl space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-10">
        <header className="flex items-start gap-3">
          <HelpCircle className="mt-0.5 h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold text-fg">
              Confirm <VerifiedNumber value={total} unit="count" size="md" animate={false} status="derived" label="Things to confirm" /> {total === 1 ? 'thing' : 'things'}
            </h2>
            <p className="mt-1 text-sm text-fg-muted">
              PowerPilot is not sure about {total === 1 ? 'this' : 'these'}. Your answer is used instead of a guess; anything you leave unanswered stays as PowerPilot read it.
            </p>
          </div>
        </header>

        <div className="flex items-center gap-2" role="group" aria-label="Progress">
          {questions.map((q, i) => (
            <button
              key={keyOf(q)}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Question ${i + 1} of ${total}${chosen[keyOf(q)] ? ', answered' : ''}`}
              aria-current={i === index ? 'step' : undefined}
              disabled={busy}
              className={cn('h-2.5 rounded-full transition-all cursor-pointer', i === index ? 'w-8 bg-primary' : 'w-2.5', i !== index && (chosen[keyOf(q)] ? 'bg-primary/60' : 'bg-border'))}
            />
          ))}
          <span className="ml-2 text-xs text-fg-muted">
            <VerifiedNumber value={index + 1} unit="count" size="sm" animate={false} status="derived" label="Current question" /> of{' '}
            <VerifiedNumber value={total} unit="count" size="sm" animate={false} status="derived" label="Questions" />
          </span>
        </div>

        <fieldset key={key} className="space-y-4" data-testid={`question-${key}`} disabled={busy}>
          <legend className="text-2xl font-bold leading-snug text-fg">{question.prompt}</legend>
          {question.examples.length > 0 && <p className="text-sm text-fg-muted">e.g. {question.examples.join(', ')}</p>}
          <div className="flex flex-wrap gap-3" role="radiogroup">
            {question.options.map((option, i) => {
              const selected = chosen[key] === option.value;
              return (
                <label
                  key={option.value}
                  className={cn(
                    'flex min-h-12 cursor-pointer items-center rounded-2xl border-2 px-5 py-2.5 text-base font-semibold transition-colors focus-within:ring-2 focus-within:ring-primary/60',
                    selected ? 'border-primary bg-primary-muted text-fg' : 'border-border text-fg-2 hover:border-primary/50'
                  )}
                >
                  <input
                    ref={i === 0 ? first : undefined}
                    type="radio"
                    name={key}
                    value={option.value}
                    checked={selected}
                    onChange={() => setChosen((prev) => ({ ...prev, [key]: option.value }))}
                    className="sr-only"
                  />
                  {option.label}
                </label>
              );
            })}
          </div>
        </fieldset>

        {more > 0 && last && (
          <p className="text-xs text-fg-subtle">
            <VerifiedNumber value={more} unit="count" size="sm" animate={false} status="derived" label="Readings not asked about" /> more {more === 1 ? 'reading is' : 'readings are'} less certain; they stay as guessed.
          </p>
        )}
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={onSkip} disabled={busy}>
              Skip for now
            </Button>
            {index > 0 && (
              <Button variant="outline" onClick={() => setIndex(index - 1)} disabled={busy} leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Back
              </Button>
            )}
          </div>
          {last ? (
            <Button onClick={submit} disabled={answered === 0 || busy} isLoading={busy}>
              Confirm {answered > 0 ? answered : ''} {answered === 1 ? 'answer' : 'answers'}
            </Button>
          ) : (
            <Button onClick={next} disabled={busy} rightIcon={<ArrowRight className="h-4 w-4" />}>
              {chosen[key] ? 'Next' : 'Leave as guessed'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
