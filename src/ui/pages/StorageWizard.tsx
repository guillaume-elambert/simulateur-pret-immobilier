import { useTranslation } from 'react-i18next';
import { href } from '../router';

const ENGINES = ['pocketbase', 'libsql', 'supabase'] as const;

export function StorageWizard() {
  const { t } = useTranslation();
  return (
    <section className="wizard card">
      <p className="muted">{t('wizard.step', { n: 1 })}</p>
      <h2>{t('wizard.title')}</h2>
      <div className="option selected" aria-current="true">
        <strong>{t('wizard.local')}</strong> <span className="badge sage">{t('wizard.active')}</span>
        <p className="muted">{t('wizard.localDesc')}</p>
      </div>
      <div className="option disabled" aria-disabled="true">
        <strong>{t('wizard.hosted')}</strong> <span className="badge">{t('wizard.soon')}</span>
        <p className="muted">{t('wizard.hostedDesc')}</p>
        <ul>
          {ENGINES.map((e) => (
            <li key={e}>
              <strong>{t(`wizard.${e}`)}</strong> — {t(`wizard.${e}Desc`)}
            </li>
          ))}
        </ul>
        <p className="muted">{t('wizard.secret')}</p>
      </div>
      <div className="option disabled" aria-disabled="true">
        <strong>{t('wizard.pairing')}</strong>
        <p className="muted">{t('wizard.pairingWarn')}</p>
        <p className="muted">{t('wizard.pairingSoon')}</p>
      </div>
      <div className="row between">
        <a className="btn" href={href.home()}>
          {t('wizard.back')}
        </a>
        <a className="btn primary" href={href.home()}>
          {t('wizard.done')}
        </a>
      </div>
    </section>
  );
}
