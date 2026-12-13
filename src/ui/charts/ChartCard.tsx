import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { reportFileName } from '../../exports/report';
import { dayStamp, downloadBlob, downloadText } from '../files';
import { Card, Dialog, Icon, Menu } from '../kit';

/** The page section that holds the charts: tells them which simulation they belong to and the calculation line. */
export function ChartScope({
  name,
  caption,
  children,
}: {
  name: string;
  caption: string;
  children: ReactNode;
}) {
  return (
    <ChartExportContext.Provider value={{ name, caption }}>
      <section>{children}</section>
    </ChartExportContext.Provider>
  );
}

/** What an exported chart picture says about itself: which simulation, and the calculation line for its footer. */
export const ChartExportContext = createContext<{ name: string; caption: string }>({ name: '', caption: '' });

/** The card every chart sits in: a title, optional actions, and a button that opens the chart full screen. */
export function ChartCard({
  title,
  note,
  actions,
  children,
}: {
  title: string;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const { name, caption } = useContext(ChartExportContext);
  // The picture is built on demand (and its code loaded then): nothing of it is part of the first load.
  const exportImage = async (kind: 'svg' | 'png') => {
    try {
      const { captureChart, svgToPng } = await import('./capture');
      const figure = body.current?.querySelector<HTMLElement>('figure');
      const footer = [caption, t('disclaimer')].filter(Boolean).join(' · ');
      const picture = figure ? captureChart(figure, title, footer) : null;
      if (!picture) throw new Error('no_chart');
      const file = reportFileName(`${name} ${title}`, dayStamp(new Date().toISOString()), kind);
      if (kind === 'svg') downloadText(file, picture.svg, 'image/svg+xml');
      else downloadBlob(file, await svgToPng(picture));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  return (
    <Card>
      <div className="chart-head">
        <h3>{title}</h3>
        <div className="chart-actions">
          {actions}
          <Menu
            icon="download"
            label={`${t('chart.exportImage')} : ${title}`}
            items={[
              { label: t('chart.exportPng'), onClick: () => void exportImage('png') },
              { label: t('chart.exportSvg'), onClick: () => void exportImage('svg') },
            ]}
          />
          <button
            type="button"
            className="chart-expand"
            aria-label={`${t('chart.fullscreen')} : ${title}`}
            title={t('chart.fullscreen')}
            onClick={() => setOpen(true)}
          >
            <Icon name="expand" />
          </button>
        </div>
      </div>
      {note && <p className="note">{note}</p>}
      {failed && (
        <p className="note" role="alert">
          {t('chart.exportFailed')}
        </p>
      )}
      <div ref={body} style={{ display: 'contents' }}>
        {children}
      </div>
      {open && (
        <Dialog title={title} onClose={() => setOpen(false)}>
          {note && <p className="note">{note}</p>}
          {children}
        </Dialog>
      )}
    </Card>
  );
}
