import { describe, expect, test } from 'vitest';
import { Phi, pBreak } from './atRisk.ts';

describe('pBreak', () => {
  test('a pick’em breaks a winning or losing streak about half the time; a big favorite almost never', () => {
    expect(pBreak('W', 0)).toBeCloseTo(0.515, 2);
    expect(pBreak('L', 0)).toBeCloseTo(0.515, 2);
    expect(pBreak('W', -38)!).toBeLessThan(0.01);
    expect(pBreak('L', 38)!).toBeLessThan(0.01);
    expect(pBreak('W', 7)!).toBeGreaterThan(0.6);
    expect(pBreak('L', -7)!).toBeGreaterThan(0.6);
  });
  test('a margin outcome breaks more easily than its plain one; the spread is a coin flip; no line, no answer', () => {
    expect(pBreak('W10', -7)!).toBeGreaterThan(pBreak('W', -7)!);
    expect(pBreak('L10', 7)!).toBeGreaterThan(pBreak('L', 7)!);
    expect(pBreak('W10', -38)!).toBeLessThan(0.05);
    expect(pBreak('C', -20)).toBe(0.5);
    expect(pBreak('N', 20)).toBe(0.5);
    // an undefeated run survives a tie, so it breaks a touch less often than a winning one
    expect(pBreak('U', 3)!).toBeLessThan(pBreak('W', 3)!);
    expect(pBreak('W', 3)! - pBreak('U', 3)!).toBeLessThan(0.05);
    expect(pBreak('W', null)).toBeNull();
  });
  test('Phi is a CDF', () => {
    expect(Phi(0)).toBeCloseTo(0.5, 6);
    expect(Phi(1.96)).toBeCloseTo(0.975, 3);
    expect(Phi(-1.96)).toBeCloseTo(0.025, 3);
  });
});
