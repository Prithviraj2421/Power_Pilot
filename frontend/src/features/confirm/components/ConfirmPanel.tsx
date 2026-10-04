import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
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
 * A short "Confirm N things" step shown before the workspace when PowerPilot was unsure.
 * Nothing is pre-selected: only the answers a person gives are sent, the rest stay as PowerPilot read them.
 */
export const ConfirmPanel: React.FC<ConfirmPanelProps> = ({ questions, ambiguousTotal, busy = false, error, onConfirm, onSkip }) => {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const answered = Object.keys(chosen).length;
  const more = Math.max(0, (ambiguousTotal ?? questions.length) - questions.length);

  const submit = () => {
    const answers: ConfirmAnswers = { column_overrides: {} };
    for (const question of questions) {
      const value = chosen[keyOf(question)];
      if (!value) continue;
      if (question.kind === 'domain') answers.domain_override = value;
      else if (question.column) answers.column_overrides[question.column] = value;
    }
    onConfirm(answers);
  };

  return (
    <Card className="mx-auto max-w-2xl space-y-5 p-6" data-testid="confirm-panel" role="form" aria-label="Confirm what PowerPilot is unsure about">
      <header className="flex items-start gap-3">
        <HelpCircle className="mt-0.5 h-6 w-6 shrink-0 text-primary" aria-hidden />
        <div>
          <h2 className="text-lg font-bold text-white">Confirm {questions.length} {questions.length === 1 ? 'thing' : 'things'}</h2>
          <p className="mt-1 text-sm text-gray-400">
            PowerPilot is not sure about {questions.length === 1 ? 'this' : 'these'}. Your answer is used instead of a guess; anything you leave
            unanswered stays as PowerPilot read it.
          </p>
        </div>
      </header>

      {questions.map((question) => {
        const key = keyOf(question);
        return (
          <fieldset key={key} className="space-y-2" data-testid={`question-${key}`}>
            <legend className="text-sm font-semibold text-gray-100">{question.prompt}</legend>
            {question.examples.length > 0 && (
              <p className="text-xs text-gray-500">e.g. {question.examples.join(', ')}</p>
            )}
            <div className="flex flex-wrap gap-2">
              {question.options.map((option) => {
                const selected = chosen[key] === option.value;
                return (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-sm transition ${
                      selected ? 'border-primary bg-primary/15 text-white' : 'border-white/15 text-gray-300 hover:border-primary/40'
                    }`}
                  >
                    <input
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
        );
      })}

      {more > 0 && <p className="text-xs text-gray-500">{more} more {more === 1 ? 'reading is' : 'readings are'} less certain; they stay as guessed.</p>}
      {error && (
        <p className="text-sm text-red-300" role="alert">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onSkip} disabled={busy}>
          Skip for now
        </Button>
        <Button onClick={submit} disabled={answered === 0 || busy} isLoading={busy}>
          Confirm {answered > 0 ? answered : ''} {answered === 1 ? 'answer' : 'answers'}
        </Button>
      </div>
    </Card>
  );
};
