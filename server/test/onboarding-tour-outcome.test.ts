import { describe, it, expect } from 'vitest';
import { failureReason, reported } from '../src/modules/onboarding-tour/domain/outcome.js';

describe('reported (A-6)', () => {
  it('is null for no usage and for 0/0, and the usage otherwise', () => {
    expect(reported(null)).toBeNull();
    expect(reported({ tokensIn: 0, tokensOut: 0, costUsd: 0.5 })).toBeNull();
    const usage = { tokensIn: 3, tokensOut: 0, costUsd: null };
    expect(reported(usage)).toBe(usage);
  });
});

describe('failureReason', () => {
  const usage = { tokensIn: 1, tokensOut: 1, costUsd: null };
  it('invalid_output when an unusable answer came, whatever the error', () => {
    expect(failureReason(new Error('x'), usage)).toBe('invalid_output');
  });
  it('timeout for a TimeoutError, model_error for anything else', () => {
    const timeout = new Error('slow');
    timeout.name = 'TimeoutError';
    expect(failureReason(timeout, null)).toBe('timeout');
    expect(failureReason(new Error('boom'), null)).toBe('model_error');
    expect(failureReason('boom', null)).toBe('model_error');
  });
});
