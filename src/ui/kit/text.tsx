import type { ElementType, ReactNode } from 'react';

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

/** Help text under a field or a group of fields. `wide` spans the whole form grid. */
export function Hint({
  wide,
  as: Tag = 'p',
  children,
}: {
  wide?: boolean;
  as?: ElementType;
  children: ReactNode;
}) {
  return <Tag className={cx('field-hint', wide && 'wide')}>{children}</Tag>;
}

/** Secondary explanatory text (muted, small) under a title, a table or a chart. */
export function Note({ as: Tag = 'p', children }: { as?: ElementType; children: ReactNode }) {
  return <Tag className="note">{children}</Tag>;
}

/** Small uppercase heading that splits a form or a card into groups. */
export function SubTitle({ children }: { children: ReactNode }) {
  return <h3 className="sub-title">{children}</h3>;
}
