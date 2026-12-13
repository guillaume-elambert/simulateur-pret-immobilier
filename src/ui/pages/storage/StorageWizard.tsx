import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { href } from '../../router';
import { PairingCard } from '../../PairingCard';
import { connection } from '../../store';
import { Badge, Button, Card, Icon, Note, Notice, OptionCards, PageHeader } from '../../kit';
import { CurrentStorage } from './CurrentStorage';
import { LibsqlPanel } from './LibsqlPanel';
import { PocketbasePanel } from './PocketbasePanel';
import { SupabasePanel } from './SupabasePanel';

const ENGINES = ['pocketbase', 'libsql', 'supabase'] as const;
type EngineChoice = (typeof ENGINES)[number];

/**
 * Where the simulations are kept. Two situations, two layouts:
 * - local storage (nothing to configure): say so, then pick a database to synchronise with and set up only that one;
 * - connected to a database: say which, let the user check it or leave it, and connect other devices.
 */
export function StorageWizard() {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<EngineChoice | ''>('');

  return (
    <section className="wizard">
      <PageHeader
        breadcrumb={[{ label: t('nav.home'), href: href.home() }, { label: t('wizard.title') }]}
        title={t('wizard.title')}
      />
      <div className="stack">
        {connection ? (
          <>
            <CurrentStorage connection={connection} />
            <Card title={t('wizard.pairing')} note={t('wizard.pairingLead')}>
              <PairingCard connection={connection} />
            </Card>
            <Note>{t('wizard.switchHint')}</Note>
          </>
        ) : (
          <>
            <Card className="option-card selected" aria-label={t('wizard.local')}>
              <div className="row between">
                <h3>
                  <Icon name="database" /> {t('wizard.local')}
                </h3>
                <Badge tone="sage" icon="check">
                  {t('wizard.active')}
                </Badge>
              </div>
              <p>{t('wizard.localLead')}</p>
              <Note>{t('wizard.localHelp')}</Note>
            </Card>

            <OptionCards
              label={t('wizard.chooseTitle')}
              value={choice}
              onChange={(v) => setChoice(v as EngineChoice)}
              options={ENGINES.map((e) => ({
                value: e,
                title: t(`wizard.${e}`),
                lines: [t(`wizard.${e}Desc`)],
                badges: <Badge>{t(`wizard.${e}Need`)}</Badge>,
              }))}
            />

            {choice && (
              <Card title={t('wizard.setupTitle', { engine: t(`wizard.${choice}`) })}>
                {choice === 'pocketbase' && <PocketbasePanel key={choice} />}
                {choice === 'libsql' && <LibsqlPanel key={choice} />}
                {choice === 'supabase' && <SupabasePanel key={choice} />}
              </Card>
            )}
          </>
        )}
        <Notice>{t('storage.limits')}</Notice>
        <div className="row between">
          <Button href={href.home()}>{t('wizard.back')}</Button>
        </div>
      </div>
    </section>
  );
}
