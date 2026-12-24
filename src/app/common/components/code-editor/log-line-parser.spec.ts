import { LogPartKind, parseLogLine } from './log-line-parser';

/** Recognized parts of a line as [kind, text]. */
function parts(text: string): [LogPartKind, string][] | undefined {
  return parseLogLine(text)?.parts.map(({ kind, from, to }) => [kind, text.slice(from, to)]);
}

describe('parseLogLine', () => {
  describe('formats of logging.yaml.default', () => {
    it('shng_simple', () => {
      const line = "2026-12-23  20:47:40 WARNING  modules.admin       Module 'admin': not found.";
      expect(parseLogLine(line)?.severity).toBe('warning');
      expect(parts(line)).toEqual([
        ['timestamp', '2026-12-23  20:47:40'],
        ['level', 'WARNING'],
        ['logger', 'modules.admin'],
        ['message', "Module 'admin': not found."],
      ]);
    });

    it.each(['Dec 23 20:47:40', 'Dez 23 20:47:40', 'Mär 03 20:47:40', 'Juni 03 20:47:40'])(
      'shng_local_month and shng_english_month: %s',
      (timestamp) => {
        expect(parts(`${timestamp} ERROR    lib.item          Item broken`)).toEqual([
          ['timestamp', timestamp],
          ['level', 'ERROR'],
          ['logger', 'lib.item'],
          ['message', 'Item broken'],
        ]);
      },
    );

    it.each([
      ['Main        ', 'Main'],
      ['CP Server Thread-9', 'CP Server Thread-9'],
      ['Thread-5 (run)', 'Thread-5 (run)'],
    ])('shng_detail1 with thread %s', (column, thread) => {
      const line =
        `2026-12-23 20:47:40 CET INFO     item              ${column} ` +
        'Item a = 1  --  (item.py:__update:812)';
      expect(parts(line)).toEqual([
        ['timestamp', '2026-12-23 20:47:40 CET'],
        ['level', 'INFO'],
        ['logger', 'item'],
        ['thread', thread],
        ['message', 'Item a = 1'],
        ['file', 'item.py'],
        ['function', '__update'],
        ['line', '812'],
      ]);
    });

    it('shng_detail2', () => {
      const line =
        '2026-12-23 20:47:40 CEST DEBUG    plugins.knx         __init__            ' +
        'parse_item   ln:42  knx  ----  item  ----  CP Server Thread-9 ';
      expect(parts(line)).toEqual([
        ['timestamp', '2026-12-23 20:47:40 CEST'],
        ['level', 'DEBUG'],
        ['logger', 'plugins.knx'],
        ['file', '__init__'],
        ['function', 'parse_item'],
        ['line', '42'],
        ['message', 'knx  ----  item'],
        ['thread', 'CP Server Thread-9'],
      ]);
    });

    it('shng_items', () => {
      expect(parts('2026-12-23 20:47:40 INFO     item         Item a = 1')).toEqual([
        ['timestamp', '2026-12-23 20:47:40'],
        ['level', 'INFO'],
        ['logger', 'item'],
        ['message', 'Item a = 1'],
      ]);
    });

    it('shng_busmonitor has a timestamp, but no severity', () => {
      const line = '2026-12-23;20:47:40;1.1.1;ERROR;';
      expect(parseLogLine(line)?.severity).toBeUndefined();
      expect(parts(line)).toEqual([['timestamp', '2026-12-23;20:47:40']]);
    });
  });

  it('recognizes the format of the debug mode', () => {
    const line =
      '2026-12-23 20:47:40 NOTICE   lib.smarthome       __init__                  ' +
      'ln:428  ----  Init  ----  Main';
    expect(parts(line)?.slice(2)).toEqual([
      ['logger', 'lib.smarthome'],
      ['function', '__init__'],
      ['line', '428'],
      ['message', '----  Init'],
      ['thread', 'Main'],
    ]);
  });

  it('recognizes a one-letter level ahead of a compact timestamp', () => {
    const line =
      'E 0712 154350 modules.mqtt        | _connect                  ln:282  timed out  ----  Main  ';
    expect(parseLogLine(line)?.severity).toBe('error');
    expect(parts(line)).toEqual([
      ['level', 'E'],
      ['timestamp', '0712 154350'],
      ['logger', 'modules.mqtt'],
      ['function', '_connect'],
      ['line', '282'],
      ['message', 'timed out'],
      ['thread', 'Main'],
    ]);
  });

  it('accepts the default time format of Python', () => {
    expect(parts('2026-12-23 20:47:40,123 INFO root text')?.[0]).toEqual([
      'timestamp',
      '2026-12-23 20:47:40,123',
    ]);
  });

  it.each([
    ['DEVELOP', 'debug'],
    ['DBGLOW', 'debug'],
    ['DBGMED', 'debug'],
    ['DBGHIGH', 'debug'],
    ['DEBUG', 'debug'],
    ['INFO', 'info'],
    ['NOTICE', 'notice'],
    ['WARNING', 'warning'],
    ['ERROR', 'error'],
    ['CRITICAL', 'critical'],
  ])('maps level %s to %s', (level, severity) => {
    const line = `2026-12-23 20:47:40 ${level.padEnd(8)} lib.item text`;
    expect(parseLogLine(line)?.severity).toBe(severity);
  });

  it('accepts an entry without message', () => {
    expect(parts('2026-12-23 20:47:40 INFO     lib.item            ')?.at(-1)).toEqual([
      'logger',
      'lib.item',
    ]);
    expect(parts('2026-12-23 20:47:40 INFO')?.at(-1)).toEqual(['level', 'INFO']);
  });

  it.each([
    '',
    'Traceback (most recent call last):',
    '> Traceback (most recent call last):',
    '>   File "/usr/local/shng/lib/item.py", line 1, in <module>',
    '> ValueError: ERROR in 2026-12-23 20:47:40',
    'ERROR: could not install package',
    'E is no level here',
    '[lib.item] INFO: text',
  ])('does not take "%s" for the start of an entry', (line) => {
    expect(parseLogLine(line)).toBeUndefined();
  });

  it('takes linear time for long lines', () => {
    const start = performance.now();
    for (const filler of ['  --  (', '  ----  ', 'a:b', ' ']) {
      parseLogLine('2026-12-23 20:47:40 INFO     lib.item ' + filler.repeat(50_000) + 'x');
    }
    expect(performance.now() - start).toBeLessThan(500);
  });
});
