import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SimulationInput } from '../domain/simulation';
import { qrMatrix, qrPath } from '../exports/qr';
import { encodeShare, MAX_QR_CHARS, shareUrl } from '../exports/share';
import { Button, Dialog, Field, Note, Notice } from './kit';

/** Quiet zone around the code, in modules (the QR standard asks for 4). */
const QUIET = 4;

/** Share link and QR code of one simulation. The link holds every input of the simulation: the dialog says so. */
export function ShareDialog({ sim, onClose }: { sim: SimulationInput; onClose: () => void }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);
  const link = useMemo(() => {
    const e = encodeShare(sim);
    return e.ok ? shareUrl(e.payload, location.href) : null;
  }, [sim]);
  const qrFits = link !== null && link.length <= MAX_QR_CHARS;
  const [matrix, setMatrix] = useState<boolean[][] | null>(null);
  useEffect(() => {
    if (!link || !qrFits) return;
    let live = true;
    void qrMatrix(link).then((m) => live && setMatrix(m));
    return () => {
      live = false;
    };
  }, [link, qrFits]);

  return (
    <Dialog title={t('share.title', { name: sim.name })} onClose={onClose}>
      <Notice tone="warn">{t('share.warning')}</Notice>
      {link === null ? (
        <Notice tone="warn">{t('share.tooLong')}</Notice>
      ) : (
        <>
          <Field label={t('share.link')} wide>
            <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          </Field>
          <div className="row wrap">
            <Button
              variant="primary"
              onClick={() =>
                void navigator.clipboard.writeText(link).then(
                  () => setCopied('ok'),
                  () => setCopied('failed'),
                )
              }
            >
              {t('share.copy')}
            </Button>
            {copied && <Note as="span">{t(copied === 'ok' ? 'share.copied' : 'share.copyFailed')}</Note>}
          </div>
          {qrFits ? (
            matrix && (
              <figure className="qr">
                <svg
                  viewBox={`${-QUIET} ${-QUIET} ${matrix.length + 2 * QUIET} ${matrix.length + 2 * QUIET}`}
                  role="img"
                  aria-label={t('share.qrLabel', { name: sim.name })}
                  shapeRendering="crispEdges"
                >
                  <rect
                    x={-QUIET}
                    y={-QUIET}
                    width={matrix.length + 2 * QUIET}
                    height={matrix.length + 2 * QUIET}
                    fill="#fff"
                  />
                  <path d={qrPath(matrix)} fill="#000" />
                </svg>
                <figcaption className="note">{t('share.qrHint')}</figcaption>
              </figure>
            )
          ) : (
            <Note>{t('share.noQr')}</Note>
          )}
        </>
      )}
    </Dialog>
  );
}
