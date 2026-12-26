![2026-12-23-11-29-antigravity-2-42-recording-scenarios](2026-12-23-11-29-antigravity-2-42-recording-scenarios.drawio.svg)

# Scenario specification: Antigravity 2.42 recording

## Purpose
Define observable acceptance examples for isolated macOS recording, verified capture retention and provider profile synchronization, independent of implementation details.

### Selection trigger
Selected because this request introduces a new capability (macOS isolated recording) and a changed provider profile boundary.

## Feature narrative and rules
As the operator, record the installed Antigravity 2.42.0 only inside an isolated macOS profile, keep a verifiable sanitized capture, and update the provider only from measured facts.

| Rule | Observable promise | Source to bind |
|---|---|---|
| Isolated execution | The client sees a profile home and allowed app bundle only; host home and host credentials remain untouched | `AGENTS.md` section 4, security design |
| Verified capture | A capture becomes usable only after redaction scan 0 and sidecar `OK` | reference capture design |
| Measured-only sync | Provider profile values come only from the verified capture; absent fields stay unknown | implementation design, scenarios `SYNC-N2` |
| Preserved behavior | Linux `bwrap` path and existing provider behavior outside measured changes remain intact | architecture tree |

### Acceptance examples
```gherkin
Feature: Record and apply Antigravity 2.42.0
  Scenario: RECORD-1 macOS isolation probe passes
    Given a macOS host and the installed Antigravity 2.42.0
    When recon launches the macOS sandbox probe
    Then the host-home read is denied
    And the profile-home read is allowed
    And the host guard fingerprint is unchanged

  Scenario: RECORD-2 a model-list and one turn capture in the isolated profile
    Given RECORD-1 passed and an operator is present for interactive login
    When the operator records the Antigravity model-list and one turn
    Then the capture contains request and response evidence for both flows
    And no host Antigravity credential file is read or changed

  Scenario: RECORD-3 sanitized capture is retained with checksum
    Given a completed isolated capture
    When redaction and measurement serialization finish
    Then the redaction scan reports zero secret matches
    And the sidecar verification exits 0 with OK
    And claims used in design cite the capture path and date

  Scenario: SYNC-1 provider profile uses measured facts
    Given a verified 2.42.0 capture and approved delta report
    When the provider profile is applied
    Then the model-list request carries the measured client header
    And the turn request/response schema matches the capture
    And the existing Linux path remains green

  Scenario: RECORD-N1 host read is refused
    Given a sandboxed child attempts to read the host home sentinel
    When the probe runs
    Then the read is denied and the run aborts before login

  Scenario: RECORD-N2 login or capture is interrupted
    Given the isolated client cannot complete login or captures no turn
    When the run times out or exits
    Then no measurement artifact is committed and the profile remains isolated

  Scenario: RECORD-N3 capture integrity fails
    Given a capture copy is altered while its expected sidecar is unchanged
    When shasum verification runs
    Then verification exits nonzero and provider handoff is blocked

  Scenario: SYNC-N1 replay rejects wrong or malformed client shape
    Given a replayed request with an unmeasured User-Agent or malformed body
    When the provider replay runs
    Then the replay returns the documented error and no successful provider answer

  Scenario: SYNC-N2 measured field is absent
    Given the verified capture marks a field unknown
    When the profile update is attempted
    Then no speculative value is written and the dependent step is reported blocked
```

### Required data, fixtures and oracles
Use the installed `/Applications/Antigravity.app` version `2.42.0`, a unique profile-home sentinel, a host-home sentinel that is never printed, synthetic request bodies, a fixed clock where possible, and independently authored expected values. Oracles are the probe exit/output, absence of sentinel bytes, checksum exit code, redaction match count and replay response.

### Isolation and cleanup
Use run-owned profile and capture namespaces only; stop the sandboxed client and MITM before exit; delete run-owned profile temp files; prove zero host credential/home changes by the guard fingerprint and zero remaining run processes. Cleanup runs even after a failed assertion.

## Required diagrams
![2026-12-23-11-29-antigravity-2-42-recording-scenarios](2026-12-23-11-29-antigravity-2-42-recording-scenarios.drawio.svg)

![2026-12-23-11-29-antigravity-2-42-recording-scenarios-sequence-apply-profile](2026-12-23-11-29-antigravity-2-42-recording-scenarios-sequence-apply-profile.drawio.svg)

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-scenarios.drawio | sequence | Sequence: record Antigravity 2.42.0 | none | top |
| 2026-12-23-11-29-antigravity-2-42-recording-scenarios-sequence-apply-profile.drawio | sequence | Sequence: sync provider from capture | scenario specification | section Required diagrams |
