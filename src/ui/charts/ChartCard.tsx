import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, Dialog, Icon } from '../kit';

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
  return (
    <Card>
      <div className="chart-head">
        <h3>{title}</h3>
        <div className="chart-actions">
          {actions}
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
      {children}
      {open && (
        <Dialog title={title} onClose={() => setOpen(false)}>
          {note && <p className="note">{note}</p>}
          {children}
        </Dialog>
      )}
    </Card>
  );
}
