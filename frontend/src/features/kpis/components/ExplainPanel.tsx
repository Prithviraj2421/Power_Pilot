import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, HelpCircle, Wrench } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { KpiExplainService } from '../../../services/kpiExplainService';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import type { ExplainCard, ExplainLanguage, FixAlternatives, SpotCheckAnswer } from '../../../types';

export interface ExplainPanelProps {
  datasetId: string;
  kpiName: string;
}

const LANGUAGES: { value: ExplainLanguage; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'mr', label: 'मराठी' },
];

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

const Section: React.FC<{ title: string; testId?: string; children: React.ReactNode }> = ({ title, testId, children }) => (
  <section className="space-y-1" data-testid={testId}>
    <h5 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{title}</h5>
    {children}
  </section>
);

/**
 * The explanation of one KPI, in words a shopkeeper would use: what it answers, how it was worked out, the owner's own rows
 * behind it, why these columns, what was left out, one fact to check from memory, and how sure we are. The owner can answer
 * the check, and if it is wrong pick the right column (which the server rebuilds through both gates).
 */
export const ExplainPanel: React.FC<ExplainPanelProps> = ({ datasetId, kpiName }) => {
  const setAnalysisResult = useAnalysisStore((state) => state.setAnalysisResult);
  const [lang, setLang] = useState<ExplainLanguage>('en');
  const [card, setCard] = useState<ExplainCard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answered, setAnswered] = useState<SpotCheckAnswer | null>(null);
  const [alternatives, setAlternatives] = useState<FixAlternatives[] | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [refusal, setRefusal] = useState<{ role: string; column: string; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const loaded = await KpiExplainService.explain(datasetId, kpiName, lang);
      setCard(loaded);
      setAnswered(loaded.feedback?.spot_check ?? null);
    } catch (exception) {
      setError(message(exception));
    }
  }, [datasetId, kpiName, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  const answer = async (value: SpotCheckAnswer) => {
    setBusy(true);
    setError(null);
    try {
      const response = await KpiExplainService.spotCheck(datasetId, kpiName, value);
      setAnswered(value);
      setAlternatives(value === 'no' ? response.alternatives ?? [] : null);
    } catch (exception) {
      setError(message(exception));
    } finally {
      setBusy(false);
    }
  };

  const showAlternatives = () => (alternatives === null ? void answer('no') : undefined);

  const apply = async (role: string, column: string, force: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const outcome = await KpiExplainService.fix(datasetId, kpiName, role, column, force);
      if (outcome.applied && outcome.result && outcome.dataset) {
        setAnalysisResult(outcome.dataset.filename, outcome.result, outcome.dataset.dataset_id, outcome.dataset);
        setRefusal(null);
        setAlternatives(null);
        setDone(`Done. ${kpiName} now uses '${column}' for the ${role}.`);
        await load();
      } else {
        setRefusal(outcome.can_force ? { role, column, reason: outcome.reason ?? '' } : null);
        if (!outcome.can_force) setError(outcome.reason ?? 'That column cannot be used.');
      }
    } catch (exception) {
      setError(message(exception));
    } finally {
      setBusy(false);
    }
  };

  if (!card) {
    return (
      <div className="rounded-xl border border-border bg-background p-4 text-xs text-fg-muted" data-testid="explain-panel" role="region" aria-label={`Explanation of ${kpiName}`}>
        {error ? <span role="alert" className="text-danger">{error}</span> : 'Loading the explanation...'}
      </div>
    );
  }

  const t = card.titles;
  return (
    <div className="space-y-4 rounded-xl border border-border bg-background p-4 text-sm text-fg" data-testid="explain-panel" role="region" aria-label={`Explanation of ${kpiName}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xl font-bold text-fg" data-testid="explain-value">
            <VerifiedNumber
              value={card.value}
              text={card.value_text}
              status={card.warnings.length > 0 ? 'ambiguous' : 'verified'}
              label={kpiName}
              size="lg"
              provenance={{
                question: card.question,
                formula: card.technical.dax,
                columns: card.rows.columns,
                rowsUsed: card.rows.used,
                rowsTotal: card.rows.total,
                notes: card.warnings,
              }}
            />
          </div>
          {card.value_words && <div className="text-xs text-fg-muted">{card.value_words}</div>}
        </div>
        <label className="text-xs text-fg-muted">
          Language{' '}
          <select
            aria-label="Language"
            className="rounded border border-border bg-card px-2 py-1 text-fg"
            value={lang}
            onChange={(event) => setLang(event.target.value as ExplainLanguage)}
          >
            {LANGUAGES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {card.rephrased && card.rephrase_note && <p className="text-[11px] text-fg-subtle">{card.rephrase_note}</p>}

      <Section title={t.question}>
        <p>{card.question}</p>
      </Section>
      <Section title={t.how}>
        <p>{card.how}</p>
      </Section>

      <Section title={t.rows} testId="explain-rows">
        <p>{card.rows.summary}</p>
        {card.rows.sample.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-fg-muted">
                  <th className="pr-3">row</th>
                  {card.rows.columns.map((column) => (
                    <th key={column} className="pr-3">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {card.rows.sample.map((row, index) => (
                  <tr key={index}>
                    <td className="pr-3 text-fg-subtle">{String(row.row)}</td>
                    {card.rows.columns.map((column) => (
                      <td key={column} className="pr-3">
                        {row[column] === null ? '' : String(row[column])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-[11px] text-fg-subtle">{card.rows.note}</p>
      </Section>

      <Section title={t.why} testId="explain-why">
        {card.why_columns.map((choice) => (
          <div key={choice.role} className="space-y-0.5">
            <p>{choice.text}</p>
            <ul className="list-disc pl-5 text-xs text-fg-muted">
              {choice.alternatives.map((alternative) => (
                <li key={alternative.column}>{alternative.reason}</li>
              ))}
            </ul>
          </div>
        ))}
      </Section>

      <Section title={t.left_out}>
        {card.left_out.map((item, index) => (
          <p key={index}>{item.text}</p>
        ))}
      </Section>

      {card.warnings.length > 0 && (
        <Section title={t.warnings} testId="explain-warnings">
          <ul className="list-disc pl-5 text-warning">
            {card.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={t.check} testId="explain-check">
        <p className="flex items-start gap-2">
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span>{card.check.question}</span>
        </p>
        {card.check.kind !== 'none' && (
          <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Does this sound right?">
            {(
              [
                ['yes', 'Yes'],
                ['no', 'No'],
                ['dont_know', "Don't know"],
              ] as [SpotCheckAnswer, string][]
            ).map(([value, label]) => (
              <Button key={value} size="sm" variant={answered === value ? 'primary' : 'outline'} disabled={busy} aria-pressed={answered === value} onClick={() => void answer(value)}>
                {label}
              </Button>
            ))}
          </div>
        )}
        {answered === 'yes' && (
          <p className="flex items-center gap-1 text-xs text-success">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Thanks, noted.
          </p>
        )}
      </Section>

      <Section title={t.confidence}>
        <p>
          <span className="font-semibold">{card.confidence.text}</span>
        </p>
        <ul className="list-disc pl-5 text-xs text-fg-muted">
          {card.confidence.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </Section>

      <div className="space-y-2" data-testid="explain-fix">
        <Button size="sm" variant="secondary" disabled={busy} leftIcon={<Wrench className="mr-1 h-3.5 w-3.5" />} onClick={showAlternatives}>
          This is wrong → pick the right column
        </Button>
        {done && (
          <p className="text-xs text-success" role="status">
            {done}
          </p>
        )}
        {alternatives !== null && alternatives.length === 0 && <p className="text-xs text-fg-muted">There is no other column this KPI could use.</p>}
        {alternatives?.map((role) => (
          <fieldset key={role.role} className="space-y-1 rounded-lg border border-border p-3">
            <legend className="px-1 text-xs text-fg-2">
              Column for the {role.role} (now '{role.chosen}')
            </legend>
            {role.options.map((option) => (
              <label key={option.column} className="flex items-start gap-2 text-xs">
                <input
                  type="radio"
                  name={`fix-${role.role}`}
                  value={option.column}
                  checked={picked[role.role] === option.column}
                  onChange={() => {
                    setPicked((previous) => ({ ...previous, [role.role]: option.column }));
                    setRefusal(null);
                  }}
                />
                <span>
                  {option.column}
                  {option.refused && <span className="text-fg-subtle"> — {option.reason}</span>}
                </span>
              </label>
            ))}
            <Button size="sm" disabled={busy || !picked[role.role]} onClick={() => void apply(role.role, picked[role.role], false)}>
              Use this column
            </Button>
            {refusal?.role === role.role && (
              <div className="space-y-1 text-xs text-warning" role="alert">
                <p>{refusal.reason}</p>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void apply(refusal.role, refusal.column, true)}>
                  Use it anyway
                </Button>
              </div>
            )}
          </fieldset>
        ))}
      </div>

      {error && (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      )}

      <Section title={t.technical} testId="explain-technical">
        <div className="overflow-x-auto rounded-lg border border-border bg-card p-3 font-mono text-[11px]">
          {card.technical.lines.map((line, index) => (
            <div key={index} style={{ paddingLeft: `${line.indent * 16}px` }}>
              <span className="text-primary">{line.code}</span>
              {line.text && <span className="text-fg-subtle">{`   // ${line.text}`}</span>}
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
};
