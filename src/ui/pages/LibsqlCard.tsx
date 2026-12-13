import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Connection } from '../../storage/connection';
import { diagnose } from '../../storage/libsql/diagnose';
import { prepareDatabase } from '../../storage/libsql/prepare';
import { applyConnection } from '../connect';
import { Badge, Button, Card, Field, Icon, Note, Notice, Switch } from '../kit';
import { problemText } from '../problem';
import { connection } from '../store';

type Step =
  | { name: 'form' }
  | { name: 'working' }
  | { name: 'ready'; url: string }
  | { name: 'error'; problem: string; detail?: string }
  | { name: 'tested'; ok: boolean; problem?: string; detail?: string };

/**
 * libSQL / Turso in the Storage wizard (ADR-010). One credential, the access token: it also prepares and upgrades the
 * tables (libSQL has no administrator account), so there is nothing to ask once and forget (CLAUDE.md rule 8 has
 * nothing to protect here beyond the token itself, which only this browser keeps).
 */
export function LibsqlCard() {
  const { t } = useTranslation();
  const current = connection?.engine === 'libsql' ? connection : null;
  const active = current !== null;
  const [url, setUrl] = useState(current?.url ?? '');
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

  const test = async () => {
    if (!current) return;
    setStep({ name: 'working' });
    const d = await diagnose(current.url, current.key);
    setStep(
      d.ok
        ? { name: 'tested', ok: true }
        : { name: 'tested', ok: false, problem: d.problem, ...(d.detail ? { detail: d.detail } : {}) },
    );
  };

  const use = async (c: Connection) => {
    setStep({ name: 'working' });
    try {
      await applyConnection(c, copyLocal);
    } catch {
      problem('copy_failed');
    }
  };

  return (
    <Card className={`option-card${active ? ' selected' : ''}`} aria-label={t('wizard.libsql')}>
      <div className="row between">
        <h3>
          <Icon name="database" /> {t('wizard.libsql')}
        </h3>
        {active && (
          <Badge tone="sage" icon="check">
            {t('wizard.active')}
          </Badge>
        )}
      </div>
      <Note>{t('wizard.libsqlDesc')}</Note>

      {current ? (
        <div className="stack">
          <p>{t('storage.connectedTo', { host: new URL(current.url).host })}</p>
          <div>
            <Button disabled={busy} onClick={() => void test()}>
              {t('storage.test')}
            </Button>
          </div>
        </div>
      ) : connection ? (
        <Note>{t('wizard.switchHint')}</Note>
      ) : (
        step.name !== 'ready' && (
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
              <input
                type="password"
                value={token}
                autoComplete="off"
                onChange={(e) => setToken(e.target.value)}
              />
            </Field>
            <Notice tone="warn">{t('storage.libsql.tokenWarning')}</Notice>
            <Notice>{t('storage.libsql.prepareEffects')}</Notice>
            <div>
              <Button variant="primary" disabled={busy || !url} onClick={() => void prepare()}>
                {busy ? t('storage.working') : t('storage.libsql.prepare')}
              </Button>
            </div>
          </div>
        )
      )}

      {step.name === 'ready' && !connection && (
        <div className="stack">
          <Notice>{t('storage.ready')}</Notice>
          <Switch
            label={t('storage.copyLocal')}
            help={t('storage.copyLocalHelp')}
            checked={copyLocal}
            onChange={setCopyLocal}
          />
          <div className="row wrap">
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void use({ engine: 'libsql', url: step.url, key: token.trim() })}
            >
              {t('storage.use')}
            </Button>
            <Button onClick={() => setStep({ name: 'form' })}>{t('storage.cancel')}</Button>
          </div>
        </div>
      )}

      {step.name === 'error' && (
        <Notice tone="warn">{problemText(t, 'libsql', step.problem, step.detail)}</Notice>
      )}
      {step.name === 'tested' &&
        (step.ok ? (
          <Notice>{t('storage.testOk')}</Notice>
        ) : (
          <Notice tone="warn">{problemText(t, 'libsql', step.problem ?? 'failed', step.detail)}</Notice>
        ))}
      {busy && <Note>{t('storage.working')}</Note>}
    </Card>
  );
}
