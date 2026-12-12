import { useTranslation } from 'react-i18next';
import { Card, Icon, Note } from '../kit';
import type { Decision, DecisionTarget } from './decisions';
import { scrollToSection } from './scroll';

const MARK: Record<Decision['tone'], 'check' | 'alert' | 'info' | null> = {
  kept: 'check',
  warn: 'alert',
  info: 'info',
  left: null,
};

/**
 * "Why this plan": every choice the simulator made, with its reason and a way to change what it rests on. The mark
 * encodes the state: filled = kept, hollow = left out, triangle = to watch, i = for information.
 */
export function DecisionsCard({ decisions }: { decisions: Decision[] }) {
  const { t } = useTranslation();
  return (
    <Card title={t('decision.title')} note={t('decision.note')}>
      <ol className="decisions">
        {decisions.map((d) => {
          const icon = MARK[d.tone];
          return (
            <li key={d.id} className={`decision ${d.tone}`}>
              <span className="decision-mark" aria-hidden="true">
                {icon && <Icon name={icon} size={12} />}
              </span>
              <div className="decision-body">
                <span>{d.text}</span>
                {d.detail && <Note as="span">{d.detail}</Note>}
              </div>
              {d.target && (
                <button
                  type="button"
                  className="decision-link"
                  onClick={() => scrollToSection(d.target as DecisionTarget)}
                >
                  {t('decision.change')}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
