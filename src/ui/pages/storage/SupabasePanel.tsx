import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generateSecret } from '../../../storage/secrets';
import { sha256Hex } from '../../../storage/sha256';
import { diagnose } from '../../../storage/supabase/diagnose';
import { prepareDatabase } from '../../../storage/supabase/prepare';
import { setupScript, topicOf } from '../../../storage/supabase/schema';
import { applyConnection } from '../../connect';
import { Button, Field, Note, Notice, Stepper } from '../../kit';
import { problemText } from '../../problem';
import { ReadyStep } from './ReadyStep';

/** The script and the secrets of the preparation under way: kept until it succeeds or is cancelled, so that a failed
 * attempt (network, script not run yet) can simply be retried. */
interface Pending {
  script: string;
  key: string;
  admin: string;
}

type Step =
  | { name: 'form' }
  | { name: 'working' }
  | { name: 'ready'; url: string; key: string }
  | { name: 'error'; problem: string; detail?: string };

/**
 * Supabase (ADR-010): three steps, because a browser holding only the public key cannot run DDL. The access key and the
 * administration secret are generated here; the pasted script carries only their fingerprints. The administration
 * secret is shown once and kept in this component's state for the duration of the preparation: it is never saved,
 * logged or put in a connection or an export (CLAUDE.md rule 8). The access key is the connection's.
 */
export function SupabasePanel() {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [apikey, setApikey] = useState('');
  const [copyLocal, setCopyLocal] = useState(true);
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [step, setStep] = useState<Step>({ name: 'form' });
  const busy = step.name === 'working';

  const problem = (code: string, detail?: string) =>
    setStep({ name: 'error', problem: code, ...(detail ? { detail } : {}) });

  const generate = async () => {
    const key = generateSecret();
    const admin = generateSecret();
    const script = setupScript(await sha256Hex(key), await sha256Hex(admin), await topicOf(key));
    setCopied(false);
    setPending({ script, key, admin });
    setStep({ name: 'form' });
  };

  const prepare = async (key: string, admin: string) => {
    setStep({ name: 'working' });
    const r = await prepareDatabase(url, apikey.trim(), key, admin);
    if (!r.ok) return problem(r.problem, r.detail); // the script and secrets are kept: retry once the cause is fixed
    const d = await diagnose(r.url, apikey.trim(), key);
    if (!d.ok) return problem(d.problem, d.detail);
    setPending(null);
    setStep({ name: 'ready', url: d.url, key });
  };

  const use = async (c: { url: string; key: string }) => {
    setStep({ name: 'working' });
    try {
      await applyConnection({ engine: 'supabase', apikey: apikey.trim(), ...c }, copyLocal);
    } catch {
      problem('copy_failed');
    }
  };

  const stepper = (
    <Stepper
      steps={[
        t('storage.supabase.stepProject'),
        t('storage.supabase.stepScript'),
        t('storage.supabase.stepConnect'),
      ]}
      current={step.name === 'ready' ? 3 : pending ? 2 : 1}
    />
  );

  if (step.name === 'ready') {
    return (
      <div className="stack">
        {stepper}
        <ReadyStep
          copyLocal={copyLocal}
          onCopyLocal={setCopyLocal}
          busy={busy}
          onUse={() => void use({ url: step.url, key: step.key })}
          onCancel={() => setStep({ name: 'form' })}
        />
      </div>
    );
  }

  return (
    <div className="stack">
      {stepper}
      {!pending ? (
        <>
          <Note>{t('storage.supabase.prepareHelp')}</Note>
          <Field label={t('storage.supabase.url')} hint={t('storage.supabase.urlHint')} wide>
            <input
              type="url"
              value={url}
              placeholder="https://projet.supabase.example"
              autoComplete="off"
              onChange={(e) => setUrl(e.target.value)}
            />
          </Field>
          <Field label={t('storage.supabase.apikey')} hint={t('storage.supabase.apikeyHint')} wide>
            <input
              type="text"
              value={apikey}
              autoComplete="off"
              onChange={(e) => setApikey(e.target.value)}
            />
          </Field>
          <Notice>{t('storage.supabase.effects')}</Notice>
          <div>
            <Button
              variant="primary"
              disabled={busy || !url || !apikey.trim()}
              onClick={() => void generate()}
            >
              {t('storage.supabase.generate')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Note>{t('storage.supabase.step1')}</Note>
          <Field label={t('storage.supabase.script')} hint={t('storage.supabase.scriptHint')} wide>
            <textarea readOnly rows={8} value={pending.script} onFocus={(e) => e.currentTarget.select()} />
          </Field>
          <div className="row wrap">
            <Button
              onClick={() =>
                void navigator.clipboard.writeText(pending.script).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }
            >
              {t('storage.supabase.copy')}
            </Button>
            {copied && <Note>{t('storage.supabase.copied')}</Note>}
          </div>
          <Field label={t('storage.supabase.adminSecret')} wide>
            <input type="text" readOnly value={pending.admin} onFocus={(e) => e.currentTarget.select()} />
          </Field>
          <Notice tone="warn">{t('storage.supabase.adminSecretWarn')}</Notice>
          <Note>{t('storage.supabase.step2')}</Note>
          <div className="row wrap">
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void prepare(pending.key, pending.admin)}
            >
              {t('storage.supabase.done')}
            </Button>
            <Button
              onClick={() => {
                setPending(null);
                setStep({ name: 'form' });
              }}
            >
              {t('storage.cancel')}
            </Button>
          </div>
        </>
      )}
      {step.name === 'error' && (
        <Notice tone="warn">{problemText(t, 'supabase', step.problem, step.detail)}</Notice>
      )}
      {busy && <Note>{t('storage.working')}</Note>}
    </div>
  );
}
