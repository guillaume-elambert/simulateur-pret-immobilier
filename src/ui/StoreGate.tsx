import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StoreStatus } from '../storage/adapter';
import { href } from './router';
import { connection } from './store';
import { Button, Card, Field, Note, Notice, PageHeader } from './kit';
import { problemText } from './problem';

type Closed = Exclude<StoreStatus, { state: 'ready' } | { state: 'unreachable' }>;

/** What the app says instead of its pages while the store is not usable, and what the user can do about it. */
export function StoreGateNotice({
  status,
  upgradeProblem,
}: {
  status: Closed;
  upgradeProblem?: { code: string; detail?: string } | undefined;
}) {
  const { t } = useTranslation();
  const storage = <Button href={href.storage()}>{t('gate.manageStorage')}</Button>;
  const reload = <Button onClick={() => location.reload()}>{t('gate.reload')}</Button>;
  return (
    <section className="wizard">
      {status.state === 'needs_upgrade' && connection?.engine === 'libsql' && (
        <Card>
          <PageHeader title={t('gate.upgradeTitle')} />
          <Notice tone="warn">
            {t('gate.upgradeAutoFailed')}
            {upgradeProblem ? ` ${problemText(t, 'libsql', upgradeProblem.code, upgradeProblem.detail)}` : ''}
          </Notice>
          <div className="row wrap">
            {reload}
            {storage}
          </div>
        </Card>
      )}
      {status.state === 'needs_upgrade' && connection?.engine === 'pocketbase' && (
        <SchemaUpgrade
          found={status.found}
          expected={status.expected}
          url={connection.url}
          accessKey={connection.key}
        />
      )}
      {status.state === 'needs_upgrade' && connection?.engine === 'supabase' && (
        <SupabaseUpgrade
          found={status.found}
          expected={status.expected}
          url={connection.url}
          apikey={connection.apikey}
          accessKey={connection.key}
        />
      )}
      {status.state === 'too_recent' && (
        <Card>
          <PageHeader title={t('gate.tooRecentTitle')} />
          <Notice tone="warn">{t('gate.tooRecentBody')}</Notice>
          <div className="row wrap">
            {reload}
            {storage}
          </div>
        </Card>
      )}
      {status.state === 'blocked' && (
        <Card>
          <PageHeader title={t('gate.blockedTitle')} />
          <Notice tone="warn">{t('gate.blockedBody')}</Notice>
        </Card>
      )}
      {status.state === 'failed' && (
        <Card>
          <PageHeader title={t('gate.invalidTitle')} />
          <Notice tone="warn">
            {t(status.reason === 'migration' ? 'gate.failedMigration' : 'gate.failedUnavailable')}
          </Notice>
          <div className="row wrap">
            {reload}
            {storage}
          </div>
        </Card>
      )}
      {status.state === 'invalid' && (
        <Card>
          <PageHeader title={t('gate.invalidTitle')} />
          <Notice tone="warn">
            {t(
              status.problem === 'bad_key'
                ? connection?.engine === 'libsql'
                  ? 'gate.invalidBad_tokenLibsql'
                  : connection?.engine === 'supabase'
                    ? 'gate.invalidBad_keySupabase'
                    : 'gate.invalidBad_key'
                : 'gate.invalidSchema_missing',
            )}
          </Notice>
          <div className="row wrap">{storage}</div>
        </Card>
      )}
    </section>
  );
}

/**
 * The hosted database is older than this build expects. The access key cannot change the database's layout, so the
 * administrator signs in once: the credentials stay in this component's state for the duration of the call and are
 * emptied as soon as they are sent (CLAUDE.md rule 8). The access key does not change.
 */
function SchemaUpgrade({
  found,
  expected,
  url,
  accessKey,
}: {
  found: number;
  expected: number;
  url: string;
  accessKey: string;
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ code: string; detail?: string } | null>(null);

  const run = async () => {
    setBusy(true);
    setProblem(null);
    const pw = password;
    setPassword('');
    // Only this screen needs it: loaded when the administrator presses the button.
    const { upgradeSchema } = await import('../storage/pocketbase/upgrade');
    const r = await upgradeSchema(url, accessKey, email, pw, new Date().toISOString());
    if (r.ok) {
      location.reload();
      return;
    }
    setProblem({ code: r.problem, ...(r.detail ? { detail: r.detail } : {}) });
    setBusy(false);
  };

  return (
    <Card>
      <PageHeader title={t('gate.upgradeTitle')} />
      <Note>{t('gate.upgradeBody', { found, expected })}</Note>
      <Note>{t('gate.upgradeAdmin')}</Note>
      <div className="stack">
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
        {problem && (
          <Notice tone="warn">
            {t(`storage.problem.${problem.code}`, { defaultValue: t('storage.problem.failed') })}
            {problem.detail ? ` (${problem.detail})` : ''}
          </Notice>
        )}
        <div className="row wrap">
          <Button variant="primary" disabled={busy || !email || !password} onClick={() => void run()}>
            {busy ? t('gate.upgrading') : t('gate.upgradeAction')}
          </Button>
          <Button href={href.storage()}>{t('gate.manageStorage')}</Button>
        </div>
      </div>
    </Card>
  );
}

/**
 * The Supabase project is older than this build expects. The access key cannot run DDL: the administration secret
 * (shown once when the database was prepared) is typed here, kept in this component's state for the call and emptied as
 * soon as it is sent (CLAUDE.md rule 8). The access key does not change.
 */
function SupabaseUpgrade({
  found,
  expected,
  url,
  apikey,
  accessKey,
}: {
  found: number;
  expected: number;
  url: string;
  apikey: string;
  accessKey: string;
}) {
  const { t } = useTranslation();
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ code: string; detail?: string } | null>(null);

  const run = async () => {
    setBusy(true);
    setProblem(null);
    const sent = secret.trim();
    setSecret('');
    const { prepareDatabase } = await import('../storage/supabase/prepare');
    const r = await prepareDatabase(url, apikey, accessKey, sent);
    if (r.ok) {
      location.reload();
      return;
    }
    setProblem({ code: r.problem, ...(r.detail ? { detail: r.detail } : {}) });
    setBusy(false);
  };

  return (
    <Card>
      <PageHeader title={t('gate.upgradeTitle')} />
      <Note>{t('gate.upgradeBody', { found, expected })}</Note>
      <Note>{t('gate.upgradeSupabaseAdmin')}</Note>
      <div className="stack">
        <Field label={t('storage.supabase.adminSecret')} hint={t('wizard.secret')}>
          <input
            type="password"
            value={secret}
            autoComplete="off"
            onChange={(e) => setSecret(e.target.value)}
          />
        </Field>
        {problem && <Notice tone="warn">{problemText(t, 'supabase', problem.code, problem.detail)}</Notice>}
        <div className="row wrap">
          <Button variant="primary" disabled={busy || !secret.trim()} onClick={() => void run()}>
            {busy ? t('gate.upgrading') : t('gate.upgradeAction')}
          </Button>
          <Button href={href.storage()}>{t('gate.manageStorage')}</Button>
        </div>
      </div>
    </Card>
  );
}
