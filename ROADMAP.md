# Odyssey roadmap

_Updated 2026-12-26. Audit baseline: `main` at `d5b292f1`, Odyssey 0.5.0._

## Audit basis

- GitHub history contains four merged pull requests: Windows installer/updates (#1), the Firefox engine and uBlock Origin (#2), the homepage and icon (#3), and split screen/corner tabs (#4). There are no reported issues.
- GitHub's latest `build`, `test`, `install`, and `publish` checks succeeded. Locally, all 17 unit tests passed.
- Odyssey currently ships a Windows installer and updater. Linux can be built and tested from source, but has no installed-package update path.
- Pull requests #2–#4 explicitly leave real sign-in sites, copy-protected video, Windows homepage checks, and Windows split/corner visuals unchecked. These are validation gaps, not observed failures.
- The full browser and Windows suites were not rerun locally; they remain release gates in Phase 1.

## Audit findings

| ID | Priority | Finding and why it matters |
| --- | --- | --- |
| A1 | P0 | `installer/odyssey.nsi` can force-kill `Odyssey.exe`, and `Odyssey.sys.mjs` requests a forced quit after launching the updater. This can interrupt graceful session saving and makes interrupted updates risky. |
| A2 | P0 | Import/startup waits have no bounded failure path, and asynchronous startup errors are only logged. A failed import or restoration can leave startup waiting or the window without a usable recovery state. |
| A3 | P0 | Important Windows UI and real-world compatibility journeys are not covered, despite green Linux and installer checks. |
| A4 | P1 | Updates use HTTPS plus a SHA-512 value from the same metadata as the payload, but there is no independent signature; the installer and application are also unsigned. Corruption is detected, but signer authentication is not. |
| A5 | P1 | Firefox ESR and uBlock Origin security updates are manual checksum/version changes. Browser security depends on keeping this pinned engine current. |

Effort estimates below are maintainer person-days, not elapsed calendar time. External certificate or store lead time is called out separately.

## Phase 1 — Odyssey 0.5.1: stabilize before adding features

### A1 — Make updates graceful, transactional, and recoverable

- **Rationale/scope:** Replace forced process termination with a saved-session shutdown, explicit installer states, cleanup of stale temporary files, and restoration of the previous version when installation fails. Keep the existing per-user install location and update button.
- **Acceptance criteria:** An update never force-kills Odyssey; open tabs and downloads survive; a failed download, checksum mismatch, or installer failure leaves the previous version runnable; retry works; interrupted install/restart tests cover missing `.old` cleanup and duplicate-tab prevention.
- **Risks:** NSIS rollback and Firefox shutdown timing are complex. Use staged installation and explicit state, with Windows fault-injection tests.
- **Effort:** 5–8 person-days.

### A2 — Add bounded startup and migration recovery

- **Rationale/scope:** Add timeouts and error handling around blocker initialization, Places initialization, old-data import, and window restoration. Make import retries idempotent and show a usable error/recovery state instead of only logging.
- **Acceptance criteria:** Startup cannot wait indefinitely; failed migration leaves old data untouched and can be retried; retries do not duplicate tabs or bookmarks; the window either reaches its ready state or presents a clear recovery action.
- **Risks:** Firefox event timing differs between versions. Use the existing initialization notification plus a timeout and fault-injection tests.
- **Effort:** 3–5 person-days.

### A3 — Close the Windows and compatibility validation gaps

- **Rationale/scope:** Add Windows browser-UI coverage for the homepage, split screen, corner tabs, extensions, and updates; add a controlled real-site sign-in/media smoke lane. Keep local fixtures as the deterministic CI baseline.
- **Acceptance criteria:** The same critical journeys pass on Windows and Linux; PR #3/#4 UI gaps are closed; real-site results and any unsupported cases are recorded in the release checklist.
- **Risks:** External sites and media stack behavior can be flaky. Separate deterministic CI from manual/real-site validation.
- **Effort:** 4–6 person-days.

**Phase 1 exit:** A1–A3 complete, all existing checks green, and no new feature work before these release gates pass.

## Phase 2 — Odyssey 0.6.0: harden security, then improve portability

### A4 — Authenticate the update chain and sign Windows binaries

- **Rationale/scope:** Obtain an appropriate code-signing certificate, sign the installer/application, and add signed update metadata or signature verification before an update is allowed to run.
- **Acceptance criteria:** Invalid or missing signatures are rejected; valid updates verify end to end; signed-binary checks run in Windows CI. Documentation states precisely what signature and Windows reputation do—and do not—guarantee.
- **Risks:** Certificate procurement, key protection, and reputation lead time. Do not promise removal of every SmartScreen warning from signing alone.
- **Effort:** 4–7 person-days, plus certificate lead time.

### A5 — Automate pinned engine security refreshes

- **Rationale/scope:** Add scheduled CI checks for newer Firefox ESR and uBlock Origin packages, verify URLs/checksums, and open a tested pull request rather than silently merging.
- **Acceptance criteria:** A refresh produces a reviewed PR with new pinned versions/checksums and passing build/browser/install checks; rollback and bad-checksum cases are tested.
- **Risks:** Upstream package names and archives can change. Fail closed and require maintainer review.
- **Effort:** 3–5 person-days.

### F1 — Add local backup, export, and import *(brainstormed feature)*

- **Rationale/scope:** After A1/A2 stabilize session handling, add versioned local files for bookmarks, settings, history, and session layout. Let the user explicitly choose whether history is included; do not include passwords or cookies by default.
- **Acceptance criteria:** Export/import round-trips work; schema validation and duplicate merging are defined; private tabs are excluded; no network is used; data-loss and malformed-file tests pass.
- **Risks:** Sensitive exports and schema migrations. Require confirmation, keep files local, and provide a safe merge mode.
- **Effort:** 4–6 person-days. **Depends on:** A1, A2.

**Phase 2 exit:** The update chain and security refresh pipeline are hardened before F1 and later features begin.

## Phase 3 — Odyssey 0.7.0: organization and cross-platform delivery

### F2 — Add bookmark folders and named session snapshots *(brainstormed feature)*

- **Rationale/scope:** Build on F1 with bookmark folders/search and user-named session snapshots that can be restored or deleted.
- **Acceptance criteria:** Folders and snapshots persist across restarts; restoring never duplicates tabs; private tabs never enter snapshots; folder and snapshot operations are keyboard accessible; storage limits are enforced.
- **Risks:** Storage growth and accidental private-data retention. Cap snapshots and exclude private windows.
- **Effort:** 5–8 person-days. **Depends on:** F1.

### F3 — Add native Linux and macOS packages and updates *(brainstormed feature)*

- **Rationale/scope:** Reuse the proven transactional update design for native Linux packages first, then macOS; add install/update/uninstall checks on each platform and preserve the existing profile.
- **Acceptance criteria:** Each supported platform can install, update, and uninstall without force-killing or losing bookmarks/tabs/settings; updates verify signatures where the platform provides them; CI covers each target.
- **Risks:** Packaging, architecture, and signing differences. Stage Linux before macOS rather than treating them as one release.
- **Effort:** 12–20 person-days. **Depends on:** A1, A4.

## Phase 4 — Odyssey 0.8.0: accessibility and integration

### F4 — Add localization and accessibility hardening *(brainstormed feature)*

- **Rationale/scope:** Centralize Odyssey UI strings, add locale packs, and audit keyboard, screen-reader, high-contrast, zoom, and reduced-motion behavior, including remaining native Firefox UI.
- **Acceptance criteria:** All Odyssey-owned UI is localizable; keyboard and screen-reader tests pass; text remains usable at 200% zoom; reduced motion is respected.
- **Risks:** Strings are distributed across UI modules and some native UI remains. Refactor incrementally with screenshot and accessibility tests.
- **Effort:** 6–10 person-days. **Depends on:** A3.

### F5 — Add explicit default-browser integration *(brainstormed feature)*

- **Rationale/scope:** After native packages exist, add opt-in default-browser prompts and reversible Windows/Linux desktop integration.
- **Acceptance criteria:** No setting changes without consent; users can decline or reverse it; integration works on each supported platform; existing shortcuts and taskbar identity remain stable.
- **Risks:** OS-specific behavior and unexpected user changes. Keep the flow explicit and reversible.
- **Effort:** 5–8 person-days. **Depends on:** F3.

## Phase 5 — Odyssey 1.0.0: optional sync, compatibility, and performance

### F6 — Add optional end-to-end encrypted sync *(brainstormed feature, design review first)*

- **Rationale/scope:** Only after local portability and native packages exist, prototype explicit opt-in sync for bookmarks and settings initially. Use end-to-end encryption, no telemetry, and user-controlled storage.
- **Acceptance criteria:** Encryption and authentication are verified; key recovery and export work; private tabs/history are excluded unless separately approved; offline behavior and malformed server data are tested.
- **Risks:** Cryptography, key management, and backend cost are substantial. Require a separate design review before implementation.
- **Effort:** 15–25 person-days. **Depends on:** F1, F3, privacy review.

### F7 — Validate DRM and real-site compatibility *(brainstormed feature)*

- **Rationale/scope:** Add controlled Windows/Linux checks for copy-protected video, common media stacks, and sign-in journeys; document unsupported combinations rather than claiming universal compatibility.
- **Acceptance criteria:** A repeatable compatibility matrix records pass/fail results; no existing browser journey regresses; limitations appear in release notes and documentation.
- **Risks:** Third-party sites and platform DRM vary. Use a managed test lab/manual lane where CI cannot reliably cover them.
- **Effort:** 5–8 person-days. **Depends on:** A3, A5.

### F8 — Add tab-memory and startup performance controls *(brainstormed feature)*

- **Rationale/scope:** Profile startup and background tabs, then add safe discarding/memory controls using local, telemetry-free measurements.
- **Acceptance criteria:** Recorded startup/memory budgets are met on supported platforms; discarded tabs can be restored without losing session data; existing lazy-tab and split/corner tests still pass.
- **Risks:** Aggressive discarding can break media, extensions, or corner tabs. Make policies conservative and test those cases.
- **Effort:** 6–10 person-days. **Depends on:** A3, F3.

## Priority order

1. **A1** update safety → 2. **A2** startup/migration recovery → 3. **A3** Windows and compatibility validation.
4. **A4** signed/authenticated updates → 5. **A5** automated engine security refreshes.
6. **F1** local backup/export/import → 7. **F2** bookmark folders/session snapshots → 8. **F3** Linux/macOS packages and updates.
9. **F4** localization/accessibility → 10. **F5** default-browser integration.
11. **F6** optional E2EE sync → 12. **F7** DRM/real-site compatibility → 13. **F8** performance controls.

F6–F8 are later-release candidates, not commitments for 0.5.1. Each later phase should start only after the previous phase's acceptance criteria pass.
