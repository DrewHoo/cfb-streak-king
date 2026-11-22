import { expect, test } from 'vitest';
import { everText } from './broken.ts';

test('the all-time label: only a run as long as the longest ever, tied when another team’s matches it', () => {
  expect(everText({ len: 9, everLen: 12, everN: 1 })).toBeNull();
  expect(everText({ len: 12, everLen: 12, everN: 1 })).toBe('now the all-time longest streak');
  expect(everText({ len: 12, everLen: 12, everN: 2 })).toBe('now tied for the all-time longest');
});
