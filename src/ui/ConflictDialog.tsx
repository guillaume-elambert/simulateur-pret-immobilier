import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Path } from '../domain/merge';
import type { PendingConflict } from '../storage/session';
import { fieldLabel, formatValue } from './syncLabels';
import { Button, Dialog, Note } from './kit';

/**
 * Fields changed on this device and on another one, differently (SPEC §7.5): what it was, my version, theirs, one
 * choice per field. Closing without choosing keeps nothing decided: the dialog stays until the user applies a choice.
 */
export function ConflictDialog({
  conflict,
  onResolve,
}: {
  conflict: PendingConflict;
  onResolve: (choices: Record<Path, 'mine' | 'theirs'>) => void;
}) {
  const { t, i18n } = useTranslation();
  const rows = conflict.merge.conflicts;
  // Escape or × cannot leave the questions unanswered: the window opens again.
  const [opened, setOpened] = useState(0);
  const [choices, setChoices] = useState<Record<Path, 'mine' | 'theirs'>>(() =>
    Object.fromEntries(rows.map((c) => [c.path, 'mine' as const])),
  );
  const all = (v: 'mine' | 'theirs') => setChoices(Object.fromEntries(rows.map((c) => [c.path, v])));
  const show = (path: string, v: unknown) => formatValue(t, i18n.language, path, v);
  return (
    <Dialog key={opened} title={t('sync.conflictTitle')} onClose={() => setOpened((n) => n + 1)}>
      <Note>{t('sync.conflictIntro')}</Note>
      <div className="row wrap">
        <Button onClick={() => all('mine')}>{t('sync.allMine')}</Button>
        <Button onClick={() => all('theirs')}>{t('sync.allTheirs')}</Button>
      </div>
      <ul className="conflict-list">
        {rows.map((c) => (
          <li key={c.path}>
            <fieldset>
              <legend>{fieldLabel(t, c.path)}</legend>
              <Note>
                {t('sync.before')} : {show(c.path, c.base)}
              </Note>
              {(['mine', 'theirs'] as const).map((side) => (
                <label key={side} className="conflict-choice">
                  <input
                    type="radio"
                    name={c.path}
                    checked={choices[c.path] === side}
                    onChange={() => setChoices((cur) => ({ ...cur, [c.path]: side }))}
                  />
                  <span>
                    <strong>{t(`sync.${side}`)}</strong> : {show(c.path, c[side])}
                  </span>
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ul>
      <div>
        <Button variant="primary" onClick={() => onResolve(choices)}>
          {t('sync.apply')}
        </Button>
      </div>
    </Dialog>
  );
}
