import { describe, expect, it } from 'vitest';
import { describeProposalOutcome } from './proposal-outcome.js';

const text = (r: Record<string, unknown>) => describeProposalOutcome(r).join('\n');

describe('describeProposalOutcome', () => {
  // The single most important instruction in the tool: a run must NEVER wait on a human.
  it('PENDING tells the agent nothing was written and to END ITS TURN', () => {
    const out = text({ status: 'PENDING', id: 'prop-1' });
    expect(out).toContain('PENDING');
    expect(out).toContain('NOTHING has been written');
    expect(out).toContain('END YOUR TURN');
    expect(out).toMatch(/do not wait, do not poll, do not retry/i);
    expect(out).toContain('Silence means approval');
  });

  it('APPROVED tells the agent the write is already live and demands the change report', () => {
    const out = text({ status: 'APPROVED', id: 'prop-1' });
    expect(out).toContain('Skip Permissions');
    expect(out).toContain('already live');
    expect(out).toContain('change report');
    // It must NOT tell the agent nothing was written — the opposite is true here.
    expect(out).not.toContain('NOTHING has been written');
  });

  it('FAILED surfaces the failure code and reason, and states nothing was written', () => {
    const out = text({ status: 'FAILED', failureCode: 'CONFLICT', failureReason: 'entry was deleted' });
    expect(out).toContain('CONFLICT');
    expect(out).toContain('entry was deleted');
    expect(out).toContain('NOTHING was written');
  });

  it('FAILED stays readable when the server reports no code or reason', () => {
    const out = text({ status: 'FAILED' });
    expect(out).toContain('UNKNOWN');
    expect(out).toContain('not reported');
  });

  // An unrecognized status must never be silently treated as success. The agent should report and stop.
  it('an unknown or absent status is reported, never assumed to be success', () => {
    expect(text({ status: 'WEIRD' })).toContain('WEIRD');
    expect(text({ status: 'WEIRD' })).toContain('end your turn');
    expect(text({})).toContain('UNKNOWN');
    expect(text({})).not.toContain('already live');
  });
});
