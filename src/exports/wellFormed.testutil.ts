import { expect } from 'vitest';

/** Throws unless the document has balanced tags, quoted attributes and only the five predefined entities. */
export function assertWellFormed(doc: string) {
  const body = doc.replace(/^<\?xml[^>]*\?>\s*/, '');
  expect(body.replace(/&(amp|lt|gt|quot|apos);/g, '')).not.toMatch(/&/);
  const stack: string[] = [];
  let roots = 0;
  for (const m of body.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>/g)) {
    const [, close, name, , selfClose] = m;
    if (close) expect(stack.pop()).toBe(name);
    else if (!selfClose) {
      if (stack.length === 0) roots += 1;
      stack.push(name!);
    } else if (stack.length === 0) roots += 1;
  }
  expect(stack).toEqual([]);
  expect(roots).toBe(1);
  // Nothing but tags and text: no stray "<" left once the tags are removed.
  expect(body.replace(/<[^>]*>/g, '')).not.toMatch(/[<>]/);
}
