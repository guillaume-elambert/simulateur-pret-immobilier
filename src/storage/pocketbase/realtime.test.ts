import { describe, expect, it } from 'vitest';
import { createFrameParser } from './realtime';

describe('SSE frame parser', () => {
  const collect = () => {
    const frames: unknown[] = [];
    return { frames, feed: createFrameParser((f) => frames.push(f)) };
  };

  it('reads frames split across chunks, CRLF included, ignoring the id line', () => {
    const { frames, feed } = collect();
    feed('id:abc\nevent:PB_CONNECT\nda');
    feed('ta:{"clientId":"x"}\n');
    expect(frames).toEqual([]);
    feed('\nevent: sp_docs/*?options=1\r\ndata: {"a":1}\r\n\r\n');
    expect(frames).toEqual([
      { event: 'PB_CONNECT', data: '{"clientId":"x"}' },
      { event: 'sp_docs/*?options=1', data: '{"a":1}' },
    ]);
  });

  it('skips comment-only blocks (keep-alives)', () => {
    const { frames, feed } = collect();
    feed(': ping\n\n');
    expect(frames).toEqual([]);
  });
});
