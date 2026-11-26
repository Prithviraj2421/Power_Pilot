import React, { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { apiClient } from '../../api/apiClient';
import { Button } from '../../components/ui/Button';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { ACCESS_HEADER, clearAccessCode, getAccessCode, onAccessRefused, setAccessCode, setServerFlags } from '../../services/session';

type Phase = 'checking' | 'needs-code' | 'ready';

/**
 * Asks the server whether it wants an access code and keeps each browser's datasets apart, then shows the app.
 * On a person's own machine the server wants neither and this is invisible. If the server cannot be reached the app is shown anyway,
 * so the usual "the server is not running" messages can explain what is wrong.
 */
export const AccessGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [phase, setPhase] = useState<Phase>('checking');
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    try {
      const { data } = await apiClient.get<{ access_required: boolean; owner_required: boolean }>('/api/v1/access/status');
      setServerFlags({ accessRequired: data.access_required, ownerRequired: data.owner_required });
      if (!data.access_required) return setPhase('ready');
      const stored = getAccessCode();
      if (!stored) return setPhase('needs-code');
      try {
        await apiClient.post('/api/v1/access/check', null, { headers: { [ACCESS_HEADER]: stored } });
        setPhase('ready');
      } catch {
        clearAccessCode();
        setPhase('needs-code');
      }
    } catch {
      setPhase('ready');
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  // any later request the server refuses for the code sends the person back here
  useEffect(
    () =>
      onAccessRefused(() => {
        clearAccessCode();
        setError('The access code was not accepted. Enter it again.');
        setPhase('needs-code');
      }),
    []
  );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/api/v1/access/check', null, { headers: { [ACCESS_HEADER]: code.trim() } });
      setAccessCode(code.trim());
      setPhase('ready');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'That access code did not work.');
    } finally {
      setBusy(false);
    }
  };

  if (phase === 'ready') return <>{children}</>;
  if (phase === 'checking') {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-card border border-border rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-primary">
          <Lock className="w-5 h-5" aria-hidden="true" />
          <h1 className="text-lg font-bold text-fg">PowerPilot</h1>
        </div>
        <p className="text-sm text-fg-muted">This copy is for invited testers. Enter the access code you were given.</p>
        <label className="block text-xs font-semibold text-fg-2" htmlFor="access-code">
          Access code
        </label>
        <input
          id="access-code"
          type="password"
          autoComplete="off"
          autoFocus
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className="w-full bg-surface border border-border rounded-xl px-3 py-2.5 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/50"
        />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" isLoading={busy} disabled={!code.trim()} className="w-full">
          Continue
        </Button>
        <p className="text-[11px] text-fg-subtle">Your uploads stay separate from other testers'. Do not upload sensitive data.</p>
      </form>
    </div>
  );
};
