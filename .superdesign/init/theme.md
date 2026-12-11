# Theme

## Token summary

- Light: --bg #fff, --fg #1b1f24, --muted #57606a
- Dark: --bg #0f1318, --fg #e6e9ee, --muted #9aa4b2 (via data-theme=dark or auto + prefers-color-scheme)
- Font: system-ui, sans-serif, 16px/1.5. Layout max-width 60rem. No Tailwind, no radius/shadow/spacing scale yet.

## src/ui/styles.css

```css
:root {
  --bg: #fff;
  --fg: #1b1f24;
  --muted: #57606a;
  color-scheme: light dark;
}
@media (prefers-color-scheme: dark) {
  :root[data-theme='auto'] {
    --bg: #0f1318;
    --fg: #e6e9ee;
    --muted: #9aa4b2;
  }
}
:root[data-theme='dark'] {
  --bg: #0f1318;
  --fg: #e6e9ee;
  --muted: #9aa4b2;
  color-scheme: dark;
}
:root[data-theme='light'] {
  color-scheme: light;
}
body {
  margin: 0;
  background: var(--bg);
  color: var(--fg);
  font:
    16px/1.5 system-ui,
    sans-serif;
}
main {
  max-width: 60rem;
  margin: 0 auto;
  padding: 1rem;
}
header {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
}
footer {
  margin-top: 2rem;
  color: var(--muted);
  font-size: 0.875rem;
}
```
