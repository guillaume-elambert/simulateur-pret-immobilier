import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Connection } from '../../../storage/connection';
import { diagnoseConnection } from '../../../storage/diagnose';
import { applyConnection } from '../../connect';
import { Badge, Button, Card, Icon, Notice, Switch } from '../../kit';
import { problemText } from '../../problem';
import { adapter } from '../../store';

type Result =
  | { name: 'idle' }
  | { name: 'working' }
  | { name: 'ok' }
  | { name: 'problem'; code: string; detail?: string };

/** The database this browser is connected to: check it, or go back to local storage (optionally bringing everything). */
export function CurrentStorage({ connection }: { connection: Connection }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<Result>({ name: 'idle' });
  const [copyRemote, setCopyRemote] = useState(true);
  const busy = result.name === 'working';

  // Leaving a database that cannot be read (key refused, unreachable, layout too new): copying from it would fail and
  // keep the user here, so the copy starts unticked.
  useEffect(() => {
    void adapter.status().then((s) => {
      if (s.state !== 'ready') setCopyRemote(false);
    });
  }, []);

  const test = async () => {
    setResult({ name: 'working' });
    const d = await diagnoseConnection(connection);
    setResult(
      d.ok ? { name: 'ok' } : { name: 'problem', code: d.problem, ...(d.detail ? { detail: d.detail } : {}) },
    );
  };

  const leave = async () => {
    setResult({ name: 'working' });
    try {
      await applyConnection(null, copyRemote);
    } catch {
      setResult({ name: 'problem', code: 'copy_failed' });
    }
  };

  return (
    <Card className="option-card selected" aria-label={t('wizard.currentTitle')}>
      <div className="row between">
        <h3>
          <Icon name="database" /> {t(`wizard.${connection.engine}`)}
        </h3>
        <Badge tone="sage" icon="check">
          {t('wizard.active')}
        </Badge>
      </div>
      <p>{t('wizard.connectedLead', { host: new URL(connection.url).host })}</p>
      <div>
        <Button disabled={busy} onClick={() => void test()}>
          {t('storage.test')}
        </Button>
      </div>
      {result.name === 'ok' && <Notice>{t('storage.testOk')}</Notice>}
      {result.name === 'problem' && (
        <Notice tone="warn">{problemText(t, connection.engine, result.code, result.detail)}</Notice>
      )}
      <div className="stack section-break">
        <strong>{t('wizard.leaveTitle')}</strong>
        <p className="note">{t('wizard.leaveHelp')}</p>
        <Switch
          label={t('storage.copyRemote')}
          help={t('storage.copyRemoteHelp')}
          checked={copyRemote}
          onChange={setCopyRemote}
        />
        <div>
          <Button disabled={busy} onClick={() => void leave()}>
            {t('storage.useLocal')}
          </Button>
        </div>
      </div>
    </Card>
  );
}
