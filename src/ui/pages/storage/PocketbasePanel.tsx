import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { diagnose } from '../../../storage/pocketbase/diagnose';
import { provision } from '../../../storage/pocketbase/provision';
import { applyConnection } from '../../connect';
import { Button, Field, Note, Notice } from '../../kit';
import { problemText } from '../../problem';
import { ReadyStep } from './ReadyStep';

type Mode = 'prepare' | 'key';
type Step =
  | { name: 'form' }
  | { name: 'working' }
  | { name: 'ready'; url: string; key: string; keyReplaced: boolean }
  | { name: 'error'; problem: string; detail?: string };

/**
 * PocketBase: either the first connection (the administrator account prepares the tables and a key is generated), or a
 * database that is already prepared (address + key, for another device). Credentials live in the call that uses them.
 */
export function PocketbasePanel() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('prepare');
  const [url, setUrl] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [key, setKey] = useState('');
  const [copyLocal, setCopyLocal] = useState(true);
  const [step, setStep] = useState<Step>({ name: 'form' });
  const busy = step.name === 'working';

  const problem = (code: string, detail?: string) =>
    setStep({ name: 'error', problem: code, ...(detail ? { detail } : {}) });

  const prepare = async () => {
    setStep({ name: 'working' });
    // The password field is emptied as soon as it has been sent.
    const pw = password;
    setPassword('');
    const r = await provision(url, email, pw, new Date().toISOString());
    if (!r.ok) return problem(r.problem, r.detail);
    const d = await diagnose(url, r.key);
    if (!d.ok) return problem(d.problem, d.detail);
    setStep({ name: 'ready', url: d.url, key: r.key, keyReplaced: r.keyReplaced });
  };

  const connectWithKey = async () => {
    setStep({ name: 'working' });
    const d = await diagnose(url, key.trim());
    if (!d.ok) return problem(d.problem, d.detail);
    setStep({ name: 'ready', url: d.url, key: key.trim(), keyReplaced: false });
  };

  const use = async (c: { url: string; key: string }) => {
    setStep({ name: 'working' });
    try {
      await applyConnection({ engine: 'pocketbase', ...c }, copyLocal);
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
        onUse={() => void use({ url: step.url, key: step.key })}
        onCancel={() => setStep({ name: 'form' })}
      >
        {step.keyReplaced && <Notice tone="warn">{t('storage.keyReplaced')}</Notice>}
        <Field label={t('storage.accessKey')} hint={t('storage.keyKeep')} wide>
          <input readOnly value={step.key} onFocus={(e) => e.currentTarget.select()} />
        </Field>
      </ReadyStep>
    );
  }

  return (
    <div className="stack">
      <div className="row wrap" role="group" aria-label={t('storage.modeLabel')}>
        <Button variant={mode === 'prepare' ? 'primary' : 'secondary'} onClick={() => setMode('prepare')}>
          {t('storage.modePrepare')}
        </Button>
        <Button variant={mode === 'key' ? 'primary' : 'secondary'} onClick={() => setMode('key')}>
          {t('storage.modeKey')}
        </Button>
      </div>
      <Note>{t(mode === 'prepare' ? 'storage.prepareHelp' : 'storage.keyHelp')}</Note>
      <Field label={t('storage.url')} hint={t('storage.urlHint')} wide>
        <input
          type="url"
          value={url}
          placeholder="https://pocketbase.example.org"
          autoComplete="off"
          onChange={(e) => setUrl(e.target.value)}
        />
      </Field>
      {mode === 'prepare' ? (
        <>
          <Field label={t('storage.adminEmail')}>
            <input type="email" value={email} autoComplete="off" onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t('storage.adminPassword')} hint={t('wizard.secret')}>
            <input
              type="password"
              value={password}
              autoComplete="off"
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Notice>{t('storage.prepareEffects')}</Notice>
          <div>
            <Button
              variant="primary"
              disabled={busy || !url || !email || !password}
              onClick={() => void prepare()}
            >
              {busy ? t('storage.working') : t('storage.prepare')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Field label={t('storage.accessKey')} wide>
            <input type="password" value={key} autoComplete="off" onChange={(e) => setKey(e.target.value)} />
          </Field>
          <div>
            <Button variant="primary" disabled={busy || !url || !key} onClick={() => void connectWithKey()}>
              {busy ? t('storage.working') : t('storage.connect')}
            </Button>
          </div>
        </>
      )}
      {step.name === 'error' && (
        <Notice tone="warn">{problemText(t, 'pocketbase', step.problem, step.detail)}</Notice>
      )}
      {busy && <Note>{t('storage.working')}</Note>}
    </div>
  );
}
