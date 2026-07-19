// What the agent is TOLD after a proposal is filed. These lines are not cosmetic: they are the agent's
// behavioural contract (spec §5.3 step 2). PENDING must end the turn — an agent that waits, polls or
// re-proposes burns a run waiting on a human who may answer tomorrow. Kept in its own module (rather than
// inline in the CLI) so it is unit-testable: importing the CLI would execute it.
//
// The status vocabulary mirrors the API's propose response: PENDING | APPROVED | FAILED.
export function describeProposalOutcome(result: Record<string, unknown>): string[] {
  const status = String(result.status ?? 'UNKNOWN');
  switch (status) {
    case 'PENDING':
      return [
        "── The proposal is PENDING the owner's approval. NOTHING has been written yet. ──",
        'Tell the owner what you proposed and END YOUR TURN. Do not wait, do not poll, do not retry.',
        'Silence means approval: if they approve, you will simply not hear about it. If they decline',
        'or it expires, your NEXT turn begins with a [system] line telling you so.',
      ];
    case 'APPROVED':
      return [
        '── Applied immediately: this session has Dangerously Skip Permissions ON. ──',
        'The change is already live. You MUST report exactly what changed in your end-of-turn change report.',
      ];
    case 'FAILED':
      return [
        `── The proposal could not be applied (${String(result.failureCode ?? 'UNKNOWN')}). NOTHING was written. ──`,
        `Reason: ${String(result.failureReason ?? 'not reported')}`,
        'Report this to the owner. You may propose again with a corrected operation set.',
      ];
    default:
      return [`── The server returned status ${status}. Report it to the owner and end your turn. ──`];
  }
}
