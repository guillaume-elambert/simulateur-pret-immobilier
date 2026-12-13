import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { diagnose } from '../../../storage/libsql/diagnose';
import { prepareDatabase } from '../../../storage/libsql/prepare';
import { applyConnection } from '../../connect';
import { Button, Field, Note, Notice } from '../../kit';
import { problemText } from '../../problem';
import { ReadyStep } from './ReadyStep';

type Step =
  | { name: 'form' }
  | { name: 'working' }
  | { name: 'ready'; url: string }
  | { name: 'error'; problem: string; detail?: string };

/**
 * libSQL / Turso (ADR-010). One credential, the access token: it also prepares and upgrades the tables (libSQL has no
 * administrator account), so there is nothing to ask once and forget.
 */
export function LibsqlPanel() {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [copyLocal, setCopyLocal] = useState(true);
  const [step, setStep] = useState<Step>({ name: 'form' });
  const busy = step.name === 'working';

  const problem = (code: string, detail?: string) =>
    setStep({ name: 'error', problem: code, ...(detail ? { detail } : {}) });

  const prepare = async () => {
    setStep({ name: 'working' });
    const tok = token.trim();
    const r = await prepareDatabase(url, tok, new Date().toISOString());
    if (!r.ok) return problem(r.problem, r.detail);
    const d = await diagnose(r.url, tok);
    if (!d.ok) return problem(d.problem, d.detail);
    setStep({ name: 'ready', url: d.url });
  };

  const use = async (connectedUrl: string) => {
    setStep({ name: 'working' });
    try {
      await applyConnection({ engine: 'libsql', url: connectedUrl, key: token.trim() }, copyLocal);
    } catch {
      problem('copy_failed');
    }
  };

  if (step.name === 'ready') {
    return (
      <ReadyStep
        copyLocal={copyLocal}
        onCopyLocal={setCopyLocal}
        busy={busy}
        onUse={() => void use(step.url)}
        onCancel={() => setStep({ name: 'form' })}
      />
    );
  }

  return (
    <div className="stack">
      <Note>{t('storage.libsql.prepareHelp')}</Note>
      <Field label={t('storage.libsql.url')} hint={t('storage.libsql.urlHint')} wide>
        <input
          type="url"
          value={url}
          placeholder="https://libsql.example.org"
          autoComplete="off"
          onChange={(e) => setUrl(e.target.value)}
        />
      </Field>
      <Field label={t('storage.libsql.token')} hint={t('storage.libsql.tokenHint')} wide>
        <input type="password" value={token} autoComplete="off" onChange={(e) => setToken(e.target.value)} />
      </Field>
      <Notice tone="warn">{t('storage.libsql.tokenWarning')}</Notice>
      <Notice>{t('storage.libsql.prepareEffects')}</Notice>
      <div>
        <Button variant="primary" disabled={busy || !url} onClick={() => void prepare()}>
          {busy ? t('storage.working') : t('storage.libsql.prepare')}
        </Button>
      </div>
      {step.name === 'error' && (
        <Notice tone="warn">{problemText(t, 'libsql', step.problem, step.detail)}</Notice>
      )}
      {busy && <Note>{t('storage.working')}</Note>}
    </div>
  );
}
