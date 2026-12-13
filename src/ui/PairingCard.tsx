import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_QR_CHARS } from '../exports/share';
import type { Connection } from '../storage/connection';
import { encodePairing, pairingUrl } from '../storage/pairing';
import { QrCode } from './QrCode';
import { Button, Field, Note, Notice } from './kit';

/** Makes the link / QR code that connects another device to this database (ADR-011). Nothing is stored. */
export function PairingCard({ connection }: { connection: Connection }) {
  const { t } = useTranslation();
  const [passphrase, setPassphrase] = useState('');
  const [link, setLink] = useState<{ url: string; encrypted: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);

  const make = async () => {
    setBusy(true);
    setCopied(null);
    const payload = await encodePairing(connection, passphrase || undefined);
    setLink({ url: pairingUrl(payload, location.href), encrypted: passphrase !== '' });
    setBusy(false);
  };

  return (
    <div className="stack">
      <Notice tone="warn">
        {t(
          connection.engine === 'libsql'
            ? 'pairing.warningLibsql'
            : connection.engine === 'supabase'
              ? 'pairing.warningSupabase'
              : 'pairing.warning',
        )}
      </Notice>
      <Field label={t('pairing.passphraseOptional')} hint={t('pairing.passphraseHint')}>
        <input
          type="password"
          autoComplete="off"
          value={passphrase}
          onChange={(e) => {
            setPassphrase(e.target.value);
            setLink(null);
          }}
        />
      </Field>
      <div>
        <Button variant="primary" disabled={busy} onClick={() => void make()}>
          {t('pairing.make')}
        </Button>
      </div>
      {link && (
        <>
          <Field label={t('pairing.link')} wide>
            <input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} />
          </Field>
          <div className="row wrap">
            <Button
              onClick={() =>
                void navigator.clipboard.writeText(link.url).then(
                  () => setCopied('ok'),
                  () => setCopied('failed'),
                )
              }
            >
              {t('share.copy')}
            </Button>
            {copied && <Note as="span">{t(copied === 'ok' ? 'share.copied' : 'share.copyFailed')}</Note>}
          </div>
          <Note>{t(link.encrypted ? 'pairing.encryptedNote' : 'pairing.plainNote')}</Note>
          {link.url.length <= MAX_QR_CHARS ? (
            <figure className="qr">
              <QrCode text={link.url} label={t('pairing.qrLabel')} />
              <figcaption className="note">{t('pairing.qrHint')}</figcaption>
            </figure>
          ) : (
            <Note>{t('share.noQr')}</Note>
          )}
        </>
      )}
    </div>
  );
}
