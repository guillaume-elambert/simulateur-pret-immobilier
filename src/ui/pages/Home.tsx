import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  adapter,
  createSimulation,
  duplicateSimulation,
  importSimulations,
  useOffline,
  useSimulations,
  useWaitingDrafts,
} from '../store';
import { buildExport, parseImport, serializeExport } from '../../exports/portable';
import { dayStamp, downloadText } from '../files';
import { LazyShareDialog } from '../ShareDialog.lazy';
import { href } from '../router';
import { formatEuros } from '../money';
import { useCommunes } from '../../geo/snapshot';
import { zoneLabel } from '../CommunePicker';
import { headlineRow } from '../summary';
import { useSummaries } from '../engineClient';
import {
  Badge,
  BadgeGroup,
  Button,
  Card,
  EmptyState,
  Icon,
  Loading,
  Menu,
  Note,
  Notice,
  PageHeader,
  Stat,
  toneOf,
} from '../kit';
import { DefaultsPanel } from '../DefaultsPanel';
import type { StoredSimulation } from '../../domain/simulation';
import type { Index } from '../../geo/search';
import type { TFunction } from 'i18next';
import type { SimulationInput } from '../../domain/simulation';

export function Home() {
  const { t, i18n } = useTranslation();
  const { items, reload, failed, issues } = useSimulations();
  const waitingDrafts = useWaitingDrafts();
  const offline = useOffline();
  const { data: communes } = useCommunes();
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const create = async () => {
    location.hash = href.editor(await createSimulation(t('home.defaultName')));
  };
  const trash = async (s: StoredSimulation) => {
    await adapter.softDelete(s.id, s.rev, new Date().toISOString());
    reload();
  };
  const rename = async (s: StoredSimulation) => {
    const name = window.prompt(t('home.renamePrompt'), s.data.name)?.trim();
    if (name) {
      await adapter.putIfRev(s.id, s.rev, { ...s.data, name }, new Date().toISOString());
      reload();
    }
  };
  const duplicate = async (s: StoredSimulation) => {
    await duplicateSimulation(s, t('home.copy'));
    reload();
  };
  const [sharing, setSharing] = useState<SimulationInput | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [importMsg, setImportMsg] = useState<{ tone: 'info' | 'warn'; lines: string[] } | null>(null);
  const exportJson = () => {
    const chosen = (items ?? []).filter((s) => selected.length === 0 || selected.includes(s.id));
    if (chosen.length === 0) return;
    const now = new Date().toISOString();
    const file = buildExport(
      chosen.map((s) => s.data),
      now,
    );
    downloadText(`${t('home.exportName')}-${dayStamp(now)}.json`, serializeExport(file));
  };
  const importFile = async (file: File) => {
    const parsed = parseImport(await file.text());
    if (!parsed.ok) {
      setImportMsg({ tone: 'warn', lines: [t(`home.importErr_${parsed.error}`)] });
      return;
    }
    const plan = await importSimulations(parsed.simulations, t('home.copy'));
    const lines = [];
    if (plan.create.length > 0) lines.push(t('home.importDone', { count: plan.create.length }));
    if (plan.skipped > 0) lines.push(t('home.importSkipped', { count: plan.skipped }));
    if (plan.copies > 0) lines.push(t('home.importCopies', { count: plan.copies }));
    if (parsed.issues.length > 0) {
      const details = parsed.issues
        .map((i) => `${i.name ?? `#${i.index + 1}`} (${i.paths.join(', ') || '?'})`)
        .join('; ');
      lines.push(t('home.importIssues', { count: parsed.issues.length, details }));
    }
    if (lines.length === 0) lines.push(t('home.importNothing'));
    setImportMsg({ tone: parsed.issues.length > 0 ? 'warn' : 'info', lines });
    reload();
  };
  const summaries = useSummaries(items?.map((s) => s.data) ?? [], communes?.index);
  const eur = (v: number) => formatEuros(v, i18n.language);
  const today = new Intl.DateTimeFormat(i18n.language).format(new Date());

  return (
    <section>
      <PageHeader
        title={t('home.title')}
        subtitle={t('home.subtitle')}
        actions={
          <>
            <Button icon="upload" disabled={offline} onClick={() => fileInput.current?.click()}>
              {t('home.import')}
            </Button>
            <Button
              icon="download"
              disabled={!items?.length}
              title={t('home.exportHint')}
              onClick={exportJson}
            >
              {t('home.export')}
            </Button>
            <Button
              icon="chart"
              disabled={selected.length < 2}
              onClick={() => (location.hash = href.compare(selected))}
            >
              {t('home.compare')}
            </Button>
            <Button variant="primary" icon="plus" disabled={failed || offline} onClick={() => void create()}>
              {t('home.new')}
            </Button>
          </>
        }
      />
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        aria-label={t('home.import')}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void importFile(f);
        }}
      />
      {importMsg && (
        <Notice tone={importMsg.tone}>
          {importMsg.lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
          <Button onClick={() => setImportMsg(null)}>{t('home.importDismiss')}</Button>
        </Notice>
      )}
      {offline && <Notice>{t('home.offline')}</Notice>}
      {waitingDrafts.length > 0 && (
        <Notice tone="warn">
          <div>{t('home.draftsWaiting', { count: waitingDrafts.length })}</div>
          <ul>
            {waitingDrafts.map((d) => (
              <li key={d.id}>
                <a href={href.editor(d.id)}>{d.name}</a> : {t(`home.draftsReason_${d.reason}`)}
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {(['too_recent', 'invalid'] as const).map((reason) => {
        const list = issues.filter((i) => i.reason === reason);
        return list.length === 0 ? null : (
          <Notice tone="warn" key={reason}>
            <div>
              {t(reason === 'too_recent' ? 'home.issuesTooRecent' : 'home.issuesInvalid', {
                count: list.length,
              })}
            </div>
            <details>
              <summary>{t('home.issuesIds')}</summary>
              <code>{list.map((i) => i.id).join(', ')}</code>
            </details>
          </Notice>
        );
      })}
      {failed && !offline && (
        <Notice tone="warn">
          {t('storage.unreachable')} <a href={href.storage()}>{t('storage.check')}</a>
        </Notice>
      )}
      {sharing && <LazyShareDialog sim={sharing} onClose={() => setSharing(null)} />}
      <DefaultsPanel />
      {items === null && <Note>{t('home.loading')}</Note>}
      {items?.length === 0 && !failed && (
        <EmptyState
          title={t('home.emptyTitle')}
          text={t('home.emptyText')}
          action={
            <Button variant="primary" icon="plus" onClick={() => void create()}>
              {t('home.start')}
            </Button>
          }
        />
      )}
      <ul className="grid cards">
        {items?.map((s, i) => {
          const c = summaries[i];
          const row = c ? headlineRow(c.rows) : undefined;
          return (
            <Card as="li" key={s.id} className="sim-card">
              <div className="row between">
                <div className="row">
                  <input
                    type="checkbox"
                    checked={selected.includes(s.id)}
                    onChange={() => toggle(s.id)}
                    aria-label={t('home.select')}
                  />
                  <span className={`dot seg-${toneOf(s.id)}`} aria-hidden="true" />
                  <h3>
                    <a href={href.editor(s.id)}>{s.data.name}</a>
                  </h3>
                </div>
                <Menu
                  label={t('home.menu')}
                  items={[
                    // Offline, only what does not write is offered.
                    ...(offline ? [] : [{ label: t('home.duplicate'), onClick: () => void duplicate(s) }]),
                    { label: t('share.menu'), onClick: () => setSharing(s.data) },
                    ...(offline
                      ? []
                      : [
                          { label: t('home.rename'), onClick: () => void rename(s) },
                          { label: t('home.trash'), onClick: () => void trash(s) },
                        ]),
                  ]}
                />
              </div>
              <BadgeGroup>{tags(s.data, communes?.index, t)}</BadgeGroup>
              <Loading active={!c}>
                <div className="sim-metrics">
                  <Stat
                    compact
                    label={t('home.projectCost')}
                    value={c ? eur(c.plan.projectCost) : '0 000 €'}
                  />
                  <Stat
                    compact
                    label={t('home.borrowed')}
                    value={c ? eur(c.plan.remainingToFinance) : '0 000 €'}
                  />
                  <Stat
                    compact
                    label={t('home.monthly')}
                    value={row ? eur(row.peakMonthlyWithInsurance) : c ? '—' : '0 000 €'}
                    sub={!c ? '0000' : row ? t('home.overYears', { n: row.years }) : t('home.noLoan')}
                  />
                </div>
              </Loading>
              <div className="row between">
                <Note as="span">{t('home.computedOn', { date: today })}</Note>
                <a href={href.results(s.id)}>
                  {t('results.title')} <Icon name="chevronRight" size={14} />
                </a>
              </div>
            </Card>
          );
        })}
      </ul>
    </section>
  );
}

/** Commune, usage and zone tags. The zone is recomputed at every render; a manual override is shown as such. */
function tags(sim: SimulationInput, index: Index | undefined, t: TFunction) {
  const c = sim.communeInsee ? index?.byCode.get(sim.communeInsee) : undefined;
  const zone = sim.zoneOverride ? (
    <Badge tone="sage">
      {t('editor.zone')} {zoneLabel(sim.zoneOverride)} · {t('editor.zoneManual')}
    </Badge>
  ) : c?.zone ? (
    <Badge tone="sage">
      {t('editor.zone')} {zoneLabel(c.zone)}
    </Badge>
  ) : (
    <Badge tone="amber" icon="alert">
      {t('home.zoneTbc')}
    </Badge>
  );
  return (
    <>
      <Badge icon="pin">
        {c?.name ?? (sim.communeInsee ? `INSEE ${sim.communeInsee}` : t('home.noCommune'))}
      </Badge>
      <Badge>{t(`usage.${sim.usage}`)}</Badge>
      {zone}
    </>
  );
}
