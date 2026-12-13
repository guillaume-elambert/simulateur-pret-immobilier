import { useTranslation } from 'react-i18next';
import type { SessionState, SimulationSession } from '../storage/session';
import { ConflictDialog } from './ConflictDialog';
import { href } from './router';
import { fieldLabel } from './syncLabels';
import { Button, Notice } from './kit';

/**
 * What an open simulation has to say about the database: edits kept on this device while it is out of reach, changes
 * that arrived from elsewhere, a simulation trashed elsewhere, and edits that must be settled by hand.
 */
export function SessionNotices({ session, state }: { session: SimulationSession; state: SessionState }) {
  const { t } = useTranslation();
  return (
    <>
      {state.unsent && <Notice>{t('sync.unsent')}</Notice>}
      {state.remote.length > 0 && (
        <Notice>
          <div className="realign">
            <span>
              <strong>{t('sync.remoteTitle')}.</strong>{' '}
              {t('sync.remoteBody', {
                fields: [...new Set(state.remote.map((p) => fieldLabel(t, p)))].join(', '),
              })}
            </span>
            <Button onClick={() => session.dismissRemote()}>{t('sync.dismiss')}</Button>
          </div>
        </Notice>
      )}
      {state.status === 'deleted' && (
        <Notice tone="warn">
          <div className="realign">
            <span>{t('sync.deleted')}</span>
            <span className="row wrap">
              <Button variant="primary" onClick={() => void session.restoreAndKeep()}>
                {t('sync.restoreKeep')}
              </Button>
              <Button href={href.home()}>{t('sync.leave')}</Button>
            </span>
          </div>
        </Notice>
      )}
      {state.status === 'conflict' && state.conflict && (
        <ConflictDialog conflict={state.conflict} onResolve={(c) => void session.resolve(c)} />
      )}
    </>
  );
}
