import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { href } from '../router';
import type { Connection } from '../../storage/connection';
import { applyConnection } from '../connect';
import { diagnose } from '../../storage/pocketbase/diagnose';
import { provision } from '../../storage/pocketbase/provision';
import { adapter, connection } from '../store';
import { PairingCard } from '../PairingCard';
import { LibsqlCard } from './LibsqlCard';
import { Badge, Button, Card, Field, Icon, Note, Notice, PageHeader, Switch } from '../kit';

type Mode = 'prepare' | 'key';
type Step =
  | { name: 'form' }
  | { name: 'working' }
  | { name: 'ready'; url: string; key: string; keyReplaced: boolean }
  | { name: 'error'; problem: string; detail?: string }
  | { name: 'tested'; ok: boolean; problem?: string; detail?: string };

const OTHER_ENGINES = ['supabase'] as const;

export function StorageWizard() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('prepare');
  const [url, setUrl] = useState(connection?.url ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [key, setKey] = useState('');
  const [copyLocal, setCopyLocal] = useState(true);
  const [step, setStep] = useState<Step>({ name: 'form' });
  const busy = step.name === 'working';

  // Leaving a database that cannot be read (token refused, unreachable, layout too new): copying from it would fail
  // and keep the user here, so the copy starts unticked.
  useEffect(() => {
    if (!connection) return;
    void adapter.status().then((s) => {
      if (s.state !== 'ready') setCopyLocal(false);
    });
  }, []);

  const problem = (code: string, detail?: string) =>
    setStep({ name: 'error', problem: code, ...(detail ? { detail } : {}) });

  const prepare = async () => {
    setStep({ name: 'working' });
    // Credentials live in this call only: the password field is emptied as soon as it has been sent.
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

  const test = async () => {
    if (connection?.engine !== 'pocketbase') return;
    setStep({ name: 'working' });
    const d = await diagnose(connection.url, connection.key);
    setStep(
      d.ok
        ? { name: 'tested', ok: true }
        : { name: 'tested', ok: false, problem: d.problem, ...(d.detail ? { detail: d.detail } : {}) },
    );
  };

  const switchTo = async (c: Connection | null, copy: boolean) => {
    setStep({ name: 'working' });
    try {
      await applyConnection(c, copy);
    } catch {
      problem('copy_failed');
    }
  };

  const errorText = (code: string, detail?: string) =>
    `${t(`storage.problem.${code}`, { defaultValue: t('storage.problem.failed') })}${detail ? ` (${detail})` : ''}`;

  return (
    <section className="wizard">
      <PageHeader
        breadcrumb={[{ label: t('nav.home'), href: href.home() }, { label: t('wizard.title') }]}
        title={t('wizard.title')}
      />
      <div className="stack">
        <Card className={`option-card${connection ? '' : ' selected'}`} aria-label={t('wizard.local')}>
          <div className="row between">
            <h3>
              <Icon name="database" /> {t('wizard.local')}
            </h3>
            {!connection && (
              <Badge tone="sage" icon="check">
                {t('wizard.active')}
              </Badge>
            )}
          </div>
          <Note>{t('wizard.localDesc')}</Note>
          {connection && (
            <div className="stack">
              <Switch
                label={t('storage.copyRemote')}
                help={t('storage.copyRemoteHelp')}
                checked={copyLocal}
                onChange={setCopyLocal}
              />
              <div>
                <Button disabled={busy} onClick={() => void switchTo(null, copyLocal)}>
                  {t('storage.useLocal')}
                </Button>
              </div>
            </div>
          )}
        </Card>

        <Card
          className={`option-card${connection?.engine === 'pocketbase' ? ' selected' : ''}`}
          aria-label={t('wizard.pocketbase')}
        >
          <div className="row between">
            <h3>
              <Icon name="database" /> {t('wizard.pocketbase')}
            </h3>
            {connection?.engine === 'pocketbase' && (
              <Badge tone="sage" icon="check">
                {t('wizard.active')}
              </Badge>
            )}
          </div>
          <Note>{t('wizard.pocketbaseDesc')}</Note>

          {connection?.engine === 'pocketbase' ? (
            <div className="stack">
              <p>{t('storage.connectedTo', { host: new URL(connection.url).host })}</p>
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
                <div className="row wrap">
                  <Button
                    variant={mode === 'prepare' ? 'primary' : 'secondary'}
                    onClick={() => setMode('prepare')}
                  >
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
                      <input
                        type="email"
                        value={email}
                        autoComplete="off"
                        onChange={(e) => setEmail(e.target.value)}
                      />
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
                      <input
                        type="password"
                        value={key}
                        autoComplete="off"
                        onChange={(e) => setKey(e.target.value)}
                      />
                    </Field>
                    <div>
                      <Button
                        variant="primary"
                        disabled={busy || !url || !key}
                        onClick={() => void connectWithKey()}
                      >
                        {busy ? t('storage.working') : t('storage.connect')}
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )
          )}

          {step.name === 'ready' && !connection && (
            <div className="stack">
              <Notice>{t('storage.ready')}</Notice>
              {step.keyReplaced && <Notice tone="warn">{t('storage.keyReplaced')}</Notice>}
              <Field label={t('storage.accessKey')} hint={t('storage.keyKeep')} wide>
                <input readOnly value={step.key} onFocus={(e) => e.currentTarget.select()} />
              </Field>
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
                  onClick={() =>
                    void switchTo({ engine: 'pocketbase', url: step.url, key: step.key }, copyLocal)
                  }
                >
                  {t('storage.use')}
                </Button>
                <Button onClick={() => setStep({ name: 'form' })}>{t('storage.cancel')}</Button>
              </div>
            </div>
          )}

          {step.name === 'error' && <Notice tone="warn">{errorText(step.problem, step.detail)}</Notice>}
          {step.name === 'tested' &&
            (step.ok ? (
              <Notice>{t('storage.testOk')}</Notice>
            ) : (
              <Notice tone="warn">{errorText(step.problem ?? 'failed', step.detail)}</Notice>
            ))}
          {busy && <Note>{t('storage.working')}</Note>}
        </Card>

        <LibsqlCard />

        <Card className="option-card disabled" aria-label={t('wizard.hosted')}>
          <div className="row between">
            <h3>{t('wizard.otherEngines')}</h3>
            <Badge>{t('wizard.soon')}</Badge>
          </div>
          <div className="engines">
            {OTHER_ENGINES.map((e) => (
              <Card subtle key={e}>
                <strong>{t(`wizard.${e}`)}</strong>
                <Note>{t(`wizard.${e}Desc`)}</Note>
              </Card>
            ))}
          </div>
        </Card>
        <Card className="option-card" aria-label={t('wizard.pairing')}>
          <h3>{t('wizard.pairing')}</h3>
          {connection ? <PairingCard connection={connection} /> : <Note>{t('pairing.needsBase')}</Note>}
        </Card>
        <Notice tone="warn">{t('storage.limits')}</Notice>
        <div className="row between">
          <Button href={href.home()}>{t('wizard.back')}</Button>
        </div>
      </div>
    </section>
  );
}
