import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { search, type Commune } from '../geo/search';
import { useCommunes } from '../geo/snapshot';
import { Note } from './kit';

export function zoneLabel(z: Commune['zone']): string {
  return z ? z.replace('_', ' ') : '—';
}

/** Combobox over the local snapshot. Only the INSEE code is reported upwards (ADR-016). */
export function CommunePicker({
  code,
  onChange,
}: {
  code: string | undefined;
  onChange: (code: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const { data, error } = useCommunes();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const current = code ? data?.index.byCode.get(code) : undefined;
  const results = data && q ? search(data.index, q) : [];

  return (
    <div className="field plain">
      <label htmlFor="commune-q" className="field-label">
        {t('editor.communeSearch')}
      </label>
      <input
        id="commune-q"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="commune-list"
        aria-autocomplete="list"
        value={q}
        placeholder={t('editor.communePlaceholder')}
        disabled={error}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {error && <p className="error">{t('editor.communeOffline')}</p>}
      {open && results.length > 0 && (
        <ul id="commune-list" role="listbox" className="listbox">
          {results.map((c) => (
            <li key={c.code} role="option" aria-selected={c.code === code}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(c.code);
                  setQ('');
                  setOpen(false);
                }}
              >
                {c.name} ({c.postalCodes[0]}) — {c.department}{' '}
                <Note as="span">
                  · {t('editor.zone')} {zoneLabel(c.zone)}
                </Note>
              </button>
            </li>
          ))}
        </ul>
      )}
      {code && (
        <p role="status" className="selected">
          {current ? (
            <>
              <strong>{current.name}</strong> ({current.postalCodes[0]}) — {current.department} ·{' '}
              {t('editor.zone')} <span className="badge sage">{zoneLabel(current.zone)}</span>
              {!current.zone && (
                <>
                  {' '}
                  <span className="badge amber">{t('editor.zoneUnsupported')}</span>
                </>
              )}
              {data && <Note as="span"> · {data.meta.zoningColumn}</Note>}
            </>
          ) : (
            <>
              INSEE {code} <span className="badge amber">{t('tbc')}</span>
            </>
          )}{' '}
          <button type="button" className="btn" onClick={() => onChange(undefined)}>
            {t('editor.communeClear')}
          </button>
        </p>
      )}
    </div>
  );
}
