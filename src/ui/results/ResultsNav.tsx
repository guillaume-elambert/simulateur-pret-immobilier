import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SECTION_IDS, scrollToSection, type SectionKey } from './scroll';

const KEYS: SectionKey[] = [
  'plan',
  'decisions',
  'deferrals',
  'durations',
  'detail',
  'aids',
  'costs',
  'inputs',
];

/**
 * Sticky strip of links to the sections of the page; the one being read is marked. Buttons, because hash links
 * belong to the router. The strip sticks under the top bar, whose height is measured (it wraps on narrow screens).
 */
export function ResultsNav() {
  const { t } = useTranslation();
  const [current, setCurrent] = useState<SectionKey>('plan');
  useEffect(() => {
    const topbar = document.querySelector<HTMLElement>('.topbar');
    let frame = 0;
    const update = () => {
      frame = 0;
      const bar = topbar?.getBoundingClientRect().height ?? 0;
      document.documentElement.style.setProperty('--topbar-h', `${bar}px`);
      // The section being read is the last one whose top has passed under the sticky bars.
      const line = bar + 96;
      let active: SectionKey = KEYS[0]!;
      for (const k of KEYS) {
        const el = document.getElementById(SECTION_IDS[k]);
        if (el && el.getBoundingClientRect().top <= line) active = k;
      }
      setCurrent(active);
    };
    const onScroll = () => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame !== 0) cancelAnimationFrame(frame);
      document.documentElement.style.removeProperty('--topbar-h');
    };
  }, []);
  return (
    <nav className="results-nav" aria-label={t('results.nav.label')}>
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          className="results-nav-link"
          aria-current={current === k ? 'true' : undefined}
          onClick={() => scrollToSection(k)}
        >
          {t(`results.nav.${k}`)}
        </button>
      ))}
    </nav>
  );
}
