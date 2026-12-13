import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Connection } from '../storage/connection';
import { diagnose } from '../storage/pocketbase/diagnose';
import { decodePairing, isEncryptedPairing } from '../storage/pairing';
import { applyConnection } from './connect';
import { clearPendingPairing } from './pairingEntry';
import { connection as current } from './store';
import { Button, Dialog, Field, Note, Notice, Switch } from './kit';

type Phase =
  | { name: 'passphrase'; error?: 'wrong_passphrase' }
  | { name: 'checking' }
  | { name: 'ready'; connection: Connection }
  | { name: 'error'; problem: string };

/**
 * A device opened a pairing link. Nothing is connected until the user confirms, after the database answered with the
 * key from the link (ADR-011).
 */
export function PairingDialog({ payload }: { payload: string }) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>(
    isEncryptedPairing(payload) ? { name: 'passphrase' } : { name: 'checking' },
  );
  const [passphrase, setPassphrase] = useState('');
  const [copy, setCopy] = useState(true);
  const [busy, setBusy] = useState(false);

  const open = async (pw?: string) => {
    setPhase({ name: 'checking' });
    const d = await decodePairing(payload, pw);
    if (!d.ok) {
      setPhase(
        d.error === 'bad_link'
          ? { name: 'error', problem: 'bad_link' }
          : { name: 'passphrase', error: 'wrong_passphrase' },
      );
      return;
    }
    const test = await diagnose(d.connection.url, d.connection.key);
    setPhase(
      test.ok ? { name: 'ready', connection: d.connection } : { name: 'error', problem: test.problem },
    );
  };
  // Once, when the dialog opens: a plain link is checked at once, an encrypted one waits for its passphrase.
  useEffect(() => {
    if (!isEncryptedPairing(payload)) void open();
  }, []);

  const host = phase.name === 'ready' ? new URL(phase.connection.url).host : '';
  return (
    <Dialog title={t('pairing.arrivalTitle')} onClose={clearPendingPairing}>
      {phase.name === 'passphrase' && (
        <>
          <Note>{t('pairing.passphraseAsk')}</Note>
          <Field label={t('pairing.passphrase')}>
            <input
              type="password"
              autoComplete="off"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && passphrase && void open(passphrase)}
            />
          </Field>
          {phase.error && <Notice tone="warn">{t('pairing.wrongPassphrase')}</Notice>}
          <div className="row wrap">
            <Button variant="primary" disabled={!passphrase} onClick={() => void open(passphrase)}>
              {t('pairing.unlock')}
            </Button>
            <Button onClick={clearPendingPairing}>{t('storage.cancel')}</Button>
          </div>
        </>
      )}
      {phase.name === 'checking' && <Note>{t('storage.working')}</Note>}
      {phase.name === 'error' && (
        <>
          <Notice tone="warn">
            {phase.problem === 'bad_link'
              ? t('pairing.badLink')
              : t(`storage.problem.${phase.problem}`, { defaultValue: t('storage.problem.failed') })}
          </Notice>
          <div>
            <Button onClick={clearPendingPairing}>{t('pairing.close')}</Button>
          </div>
        </>
      )}
      {phase.name === 'ready' && (
        <>
          <p>{t('pairing.confirm', { host })}</p>
          {current && (
            <Notice tone="warn">{t('pairing.replaces', { host: new URL(current.url).host })}</Notice>
          )}
          <Switch
            label={t('storage.copyLocal')}
            help={t('storage.copyLocalHelp')}
            checked={copy}
            onChange={setCopy}
          />
          <div className="row wrap">
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void applyConnection(phase.connection, copy);
              }}
            >
              {t('pairing.connect')}
            </Button>
            <Button onClick={clearPendingPairing}>{t('storage.cancel')}</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
