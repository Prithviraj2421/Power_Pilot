import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, CircleCheck, CircleX, HelpCircle, Loader2, Wrench } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { KpiExplainService } from '../../../services/kpiExplainService';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { cn } from '../../../utils/cn';
import { highlightDax } from '../dax/highlightDax';
import type { ExplainCard, ExplainLanguage, FixAlternatives, KpiRowsPage, KPIRecommendation, SpotCheckAnswer } from '../../../types';

export interface ExplainPanelProps {
  datasetId: string;
  kpiName: string;
  /** Offer the "pick the right column" flow. */
  allowFix?: boolean;
}

const LANGUAGES: { value: ExplainLanguage; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'mr', label: 'मराठी' },
];

const PAGE = 25;
const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

const Section: React.FC<{ title: string; testId?: string; children: React.ReactNode }> = ({ title, testId, children }) => (
  <section className="space-y-2" data-testid={testId}>
    <h5 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{title}</h5>
    {children}
  </section>
);

const LIGHT = {
  high: { icon: CheckCircle2, tone: 'text-success', border: 'border-success/40 bg-success-muted' },
  medium: { icon: AlertTriangle, tone: 'text-warning', border: 'border-warning/40 bg-warning-muted' },
  low: { icon: CircleX, tone: 'text-danger', border: 'border-danger/40 bg-danger-muted' },
} as const;

/** The server's confidence level as a traffic light: colour, glyph and word, with the server's own one-line reason. */
const ConfidenceLight: React.FC<{ confidence: ExplainCard['confidence'] }> = ({ confidence }) => {
  const light = LIGHT[confidence.level];
  const Icon = light.icon;
  return (
    <div className={cn('flex items-start gap-3 rounded-2xl border p-3', light.border)} data-testid="explain-confidence" data-level={confidence.level}>
      <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', light.tone)} aria-hidden="true" />
      <div>
        <p className={cn('text-sm font-semibold', light.tone)}>{confidence.text}</p>
        {confidence.reasons[0] && <p className="text-xs text-fg-2">{confidence.reasons[0]}</p>}
        {confidence.reasons.length > 1 && (
          <ul className="mt-1 list-disc pl-4 text-xs text-fg-muted">
            {confidence.reasons.slice(1).map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

const GATE_QUESTION: Record<string, string> = {
  correct: 'Is it calculated correctly?',
  sensible: 'Does it make sense to calculate it this way?',
  engine: "Does Power BI's own engine agree?",
};

/** After a fix: the rebuilt KPI going through its checks one after the other, each with the server's own reason. */
const GateRecheck: React.FC<{ kpi: KPIRecommendation | undefined; name: string }> = ({ kpi, name }) => {
  const reduced = useReducedMotion();
  const gates = (kpi?.trace?.gates ?? []).filter((g) => g.name in GATE_QUESTION);
  const [shown, setShown] = useState(reduced ? gates.length : 0);

  useEffect(() => {
    if (reduced || shown >= gates.length) return;
    const timer = setTimeout(() => setShown((n) => n + 1), 650);
    return () => clearTimeout(timer);
  }, [reduced, shown, gates.length]);

  if (gates.length === 0) return kpi?.verification_note ? <p className="text-xs text-fg-2">{kpi.verification_note}</p> : null;
  return (
    <ol className="space-y-1.5 rounded-xl border border-border bg-surface p-3" data-testid="explain-recheck" aria-label={`Checking ${name} again`}>
      {gates.map((gate, i) => (
        <li key={gate.name} className="flex items-start gap-2 text-xs" data-state={i < shown ? (gate.passed ? 'passed' : 'failed') : i === shown ? 'checking' : 'waiting'}>
          {i < shown ? (
            gate.passed ? <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="passed" /> : <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-label="failed" />
          ) : i === shown ? (
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" aria-label="checking" />
          ) : (
            <span className="mt-1 h-3 w-3 shrink-0 rounded-full border border-border" aria-hidden="true" />
          )}
          <span>
            <span className="font-semibold text-fg">{GATE_QUESTION[gate.name]}</span>
            {i < shown && gate.reasons[0] && <span className="block text-fg-muted">{gate.reasons[0].text}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
};

/** The owner's own rows behind the number: a few at first, then every one of them, a page at a time. */
const RowsTable: React.FC<{ card: ExplainCard; datasetId: string; kpiName: string }> = ({ card, datasetId, kpiName }) => {
  const [page, setPage] = useState<KpiRowsPage | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = async (next: number) => {
    setError(null);
    try {
      setPage(await KpiExplainService.rows(datasetId, kpiName, next, PAGE));
      setOffset(next);
    } catch (exception) {
      setError(message(exception));
    }
  };

  const columns = card.rows.columns;
  const rows = page ? page.rows : card.rows.sample;
  const total = page ? page.total : card.rows.used;

  return (
    <div className="space-y-2">
      <p>{card.rows.summary}</p>
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-surface text-left text-fg-muted">
                <th className="px-3 py-1.5">row</th>
                {columns.map((column) => (
                  <th key={column} className="px-3 py-1.5">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={`${offset}-${index}`} className="border-t border-border">
                  <td className="px-3 py-1 text-fg-subtle">{String(row.row)}</td>
                  {columns.map((column) => (
                    <td key={column} className="px-3 py-1 font-mono">
                      {row[column] === null ? '' : String(row[column])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
        {!page && total > rows.length && (
          <Button size="sm" variant="outline" onClick={() => void load(0)}>
            See all {total.toLocaleString('en-US')} rows
          </Button>
        )}
        {page && (
          <>
            <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => void load(Math.max(0, offset - PAGE))}>
              Previous
            </Button>
            <Button size="sm" variant="outline" disabled={offset + PAGE >= page.total} onClick={() => void load(offset + PAGE)}>
              Next
            </Button>
            <span>
              Rows <VerifiedNumber value={offset + 1} unit="count" size="sm" animate={false} status="derived" label="First row on this page" />
              {' to '}
              <VerifiedNumber value={Math.min(offset + PAGE, page.total)} unit="count" size="sm" animate={false} status="derived" label="Last row on this page" />
              {' of '}
              <VerifiedNumber value={page.total} unit="count" size="sm" animate={false} status="derived" label="Rows in all" />
            </span>
          </>
        )}
      </div>
      {error && (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      )}
      <p className="text-[11px] text-fg-subtle">{card.rows.note}</p>
    </div>
  );
};

/**
 * The explanation of one KPI, in words a shopkeeper would use: what it answers, how it was worked out, the owner's own rows behind it, why these
 * columns and what else was considered, what was left out, one fact to check from memory, and how sure we are. The owner can answer the check, and
 * if it is wrong pick the right column (which the server rebuilds through both checks, shown one after the other). Every sentence is the server's,
 * built from the KPI's recorded trace; this only lays it out.
 */
export const ExplainPanel: React.FC<ExplainPanelProps> = ({ datasetId, kpiName, allowFix = true }) => {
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
  const [rebuilt, setRebuilt] = useState<KPIRecommendation | undefined>(undefined);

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
        setRebuilt([...(outcome.result.kpi_report?.all_kpis ?? []), ...(outcome.result.kpi_report?.rejected_kpis ?? [])].find((k) => k.name === kpiName));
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
    <div className="space-y-5 text-sm text-fg" data-testid="explain-panel" role="region" aria-label={`Explanation of ${kpiName}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-base font-semibold text-fg">{card.name}</h4>
          <div className="mt-1 text-xl font-bold text-fg" data-testid="explain-value">
            <VerifiedNumber
              value={card.value}
              text={card.value_text}
              status={card.warnings.length > 0 ? 'ambiguous' : 'verified'}
              label={kpiName}
              size="xl"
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
          <select aria-label="Language" className="rounded border border-border bg-card px-2 py-1 text-fg" value={lang} onChange={(event) => setLang(event.target.value as ExplainLanguage)}>
            {LANGUAGES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ConfidenceLight confidence={card.confidence} />

      {card.notes.length > 0 && (
        <div className="space-y-1 rounded-xl border border-primary/40 bg-primary-muted p-3" data-testid="explain-notes">
          <Badge variant="primary" showDot={false}>
            We changed how this is worked out
          </Badge>
          <ul className="list-disc pl-5 text-xs text-fg-2">
            {card.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {card.rephrased && card.rephrase_note && <p className="text-[11px] text-fg-subtle">{card.rephrase_note}</p>}

      <Section title={t.question}>
        <p>{card.question}</p>
      </Section>
      <Section title={t.how}>
        <p>{card.how}</p>
      </Section>

      <Section title={t.rows} testId="explain-rows">
        <RowsTable card={card} datasetId={datasetId} kpiName={kpiName} />
      </Section>

      <Section title={t.why} testId="explain-why">
        {card.why_columns.map((choice) => (
          <div key={choice.role} className="space-y-2">
            <div className="rounded-xl border border-primary/40 bg-primary-muted p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">We used {choice.chosen}</p>
              <p className="text-xs text-fg-2">{choice.text}</p>
            </div>
            {choice.alternatives.length > 0 && (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">We also considered</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {choice.alternatives.map((alternative) => (
                    <div key={alternative.column} className="rounded-xl border border-border bg-surface p-3">
                      <p className="font-mono text-xs text-fg">{alternative.column}</p>
                      <p className="text-xs text-fg-muted">{alternative.reason}</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        ))}
      </Section>

      <Section title={t.left_out}>
        {card.left_out.map((item, index) => (
          <p key={index} className="flex flex-wrap items-baseline gap-2">
            {item.count > 0 && <VerifiedNumber value={item.count} unit="count" size="md" animate={false} status="derived" label="Rows left out" />}
            <span>{item.text}</span>
          </p>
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
        <p className="flex items-start gap-2 text-base">
          <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <span>{card.check.question}</span>
        </p>
        {card.check.kind !== 'none' && (
          <div className="grid grid-cols-3 gap-2 pt-1" role="group" aria-label="Does this sound right?">
            {(
              [
                ['yes', 'Yes'],
                ['no', 'No'],
                ['dont_know', 'Not sure'],
              ] as [SpotCheckAnswer, string][]
            ).map(([value, label]) => (
              <Button key={value} size="lg" variant={answered === value ? 'primary' : 'outline'} disabled={busy} aria-pressed={answered === value} onClick={() => void answer(value)}>
                {label}
              </Button>
            ))}
          </div>
        )}
        {answered === 'yes' && (
          <p className="flex items-center gap-1 text-xs text-success">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Thanks, noted.
          </p>
        )}
      </Section>

      <div className="space-y-2" data-testid="explain-fix">
        {allowFix && (
          <Button size="sm" variant="secondary" disabled={busy} leftIcon={<Wrench className="mr-1 h-3.5 w-3.5" />} onClick={showAlternatives}>
            This is wrong → pick the right column
          </Button>
        )}
        {done && (
          <div className="space-y-2">
            <p className="text-xs text-success" role="status">
              {done}
            </p>
            <GateRecheck kpi={rebuilt} name={kpiName} />
          </div>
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

      <details className="group rounded-xl border border-border" data-testid="explain-technical">
        <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-fg-muted">
          For your accountant
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="space-y-2 border-t border-border p-3">
          <p className="text-[11px] text-fg-subtle">{t.technical}</p>
          <div className="overflow-x-auto rounded-lg border border-border bg-card p-3 font-mono text-[11px]">
            {card.technical.lines.map((line, index) => (
              <div key={index} style={{ paddingLeft: `${line.indent * 16}px` }}>
                <span>{highlightDax(line.code)}</span>
                {line.text && <span className="text-fg-subtle">{`   // ${line.text}`}</span>}
              </div>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
};
