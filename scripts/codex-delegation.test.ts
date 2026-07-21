import { describe, it } from "vitest";

import { assertTypedDelegationContract } from "@retaxmaster/my-plants-species-schema/agent-kit/codex-parity/repo-checks";

import { REPO_ROOT } from "./generate-codex-agents";

// The fixture suite that used to live here (checkTypedDelegationContract behavior exercised against a
// scratch repo) now lives once in the shared package: src/agent-kit/codex-parity/codex-delegation.test.ts.
// This file keeps only the real-repo assertion, delegated to the shared, parameterized check (§8.2 Rule 2
// / Task 3.6d). The `describe` title carries this repo's identity — the shared assertion does not
// interpolate `label` into its own failure messages, so this title is the ONLY place a red run can be
// attributed to this repo.
describe("the real doctor repo delegation contract", () => {
  it("documents a valid typed spawn for every generated role", () => {
    assertTypedDelegationContract("the real doctor repo", REPO_ROOT);
  });
});
