import { useTranslation } from 'react-i18next';
import { href } from '../router';
import { Badge, Button, Card, Icon, PageHeader, Stepper, Note } from '../kit';

const ENGINES = ['pocketbase', 'libsql', 'supabase'] as const;

export function StorageWizard() {
  const { t } = useTranslation();
  return (
    <section className="wizard">
      <PageHeader
        breadcrumb={[{ label: t('nav.home'), href: href.home() }, { label: t('wizard.title') }]}
        title={t('wizard.title')}
      />
      <Stepper steps={[t('wizard.stepSource'), t('wizard.stepIdentity'), t('wizard.stepDone')]} current={1} />
      <div className="stack">
        <Card className="option-card selected" aria-label={t('wizard.local')}>
          <div className="row between">
            <h3>
              <Icon name="database" /> {t('wizard.local')}
            </h3>
            <Badge tone="sage" icon="check">
              {t('wizard.active')}
            </Badge>
          </div>
          <Note>{t('wizard.localDesc')}</Note>
        </Card>
        <Card className="option-card disabled" aria-label={t('wizard.hosted')}>
          <div className="row between">
            <h3>{t('wizard.hosted')}</h3>
            <Badge>{t('wizard.soon')}</Badge>
          </div>
          <Note>{t('wizard.hostedDesc')}</Note>
          <div className="engines">
            {ENGINES.map((e) => (
              <Card subtle key={e}>
                <strong>{t(`wizard.${e}`)}</strong>
                <Note>{t(`wizard.${e}Desc`)}</Note>
              </Card>
            ))}
          </div>
          <Note>{t('wizard.secret')}</Note>
        </Card>
        <Card className="option-card disabled" aria-label={t('wizard.pairing')}>
          <h3>{t('wizard.pairing')}</h3>
          <Note>{t('wizard.pairingWarn')}</Note>
          <Note>{t('wizard.pairingSoon')}</Note>
        </Card>
        <div className="row between">
          <Button href={href.home()}>{t('wizard.back')}</Button>
          <Button variant="primary" href={href.home()}>
            {t('wizard.done')}
          </Button>
        </div>
      </div>
    </section>
  );
}
