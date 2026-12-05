import { expect, test, vi } from 'vitest';
import { renderSeriesCard } from './card.ts';

vi.mock('workers-og', () => ({ ImageResponse: Response }));

// Drew's iPhone preview pick: a bar showing the share of wins, over numbers between the teams or one row per team.
test('the series card labels both win counts and leaves ties out of the bar', async () => {
  const html = await renderSeriesCard({
    name: 'Wake Forest',
    opp: 'Miami (FL)',
    logo: null,
    oppLogo: null,
    rec: [3, 9, 4],
    summary: 'All-time series since 1928 · 16 games · Miami (FL) has won the last 2',
    last: [],
  }).text();

  expect(html).toMatch(/>Wake Forest<\/div>\s*<div[^>]*>\s*<span[^>]*>3<\/span>\s*<span[^>]*>wins<\/span>/);
  expect(html).toMatch(/>Miami \(FL\)<\/div>\s*<div[^>]*>\s*<span[^>]*>9<\/span>\s*<span[^>]*>wins<\/span>/);
  expect(html).toContain('width:25%; border-right:');
  expect(html).toContain('>4 ties</div>');
});
