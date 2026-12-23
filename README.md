# Encore · Sleep on it. Wake up to proof.

![Encore and Pip the night owl](brand/encore-cover.png)

**Would you trust an AI team to work while you sleep?**

Meet Pip, the night owl who hands you the evidence. Encore checks what happens when a job starts on one software release and finishes on the next. It can propose a repair, try to break that repair and give you the smallest example worth reviewing.

**Open [index.html](index.html) in a browser.** The packaged page works offline. Follow Pip’s four shift notes, inspect a real ticket ledger, and export the evidence behind the morning report. No installation is required to explore it.

> “I found a bug. Then I found one in my fix.” — Pip

[Watch the 2m 28s demo](https://raw.githubusercontent.com/OptimistOtaku/encore-nightshift/main/media/Encore-Demo.mp4) · [Demo captions](media/Encore-Demo.srt) · [One-minute launch film](media/Encore-Launch.mp4) · [Launch captions](media/Encore-Launch.srt)

Follow order `ORD-118312` through [the final Kaggle batch](runs/kaggle-v1/last-batch.json). The worker printed ticket 13 before it died. The next release printed 14 for the same purchase. The first repair made the same mistake on rollback. The revision found ticket 13.

## Six hours on Kaggle · 23 December 2026

**One uninterrupted interval.** The supervisor recorded 6h 07m 25.432s. The first and last worker events span 6h 07m 22.531s, from 06:01:13.241 to 12:08:35.772 UTC. The largest gap between consecutive events was 9.555 seconds. The archive contains 24,840 events, 184 batches, 20,608 unique cases and 15,456 deliberate worker interruptions. The supervisor stayed up throughout. Earlier rehearsals are excluded.

| Stage | Cases | Failures |
| --- | ---: | ---: |
| Original releases | 5,888 | 736 |
| First repair | 7,360 | 736 |
| Revised policy | 7,360 | 0 |

The first repair still duplicated tickets during a release transition. The revised policy preserved both identifiers in all modeled cases. **All 184 decisions were HOLD.** The original releases remain unsafe, the proposed change is unmerged and SonarQube Cloud was unverified during the run.

[Read Pip’s morning report](runs/kaggle-v1/) · [Summary](runs/kaggle-v1/summary.json) · [Timestamped log](runs/kaggle-v1/shift.jsonl) · [Original Kaggle archive](evidence/shift/Encore-proof.zip)

Run `python3 verify-shift.py` with Python 3.9+ and Node 24 from this folder. It compares the published log with the archive and recomputes the case outcomes, timing and totals. This checks internal consistency. The archive is unsigned.

Archive SHA-256 `8bc13f1e6c7cb31e2f31b8fc1ef98f64c5234faa6cd0a6afb4e74eeede2851bf`

## A case you can check

One purchase produced two tickets. The first repair protected old orders but failed rollback. The second kept both identifiers and passed 40 local checks. The report still says **HOLD**. The original release failed, and the latest suggestion needs its own quality analysis.

| Recorded result | Evidence |
|---|---|
| 112 experiments, 84 worker interruptions | [Experiment records](evidence/audit.json) |
| 7 completed results preserved on restart | [Coordinator recovery](evidence/restart-proof.json) |
| 4 of 32 original cases failed | `node replay.js 101-AB-issued-1` |
| 4 of 40 first repair cases failed | `node replay.js 101-BP-issued-1` |
| 40 of 40 revised cases passed | `node replay.js 101-BR-issued-1` |
| Two orders by the same fan were preserved | `node replay.js 101-RR-issued-2` |
| Proposed change, pending review | [Review the patch](evidence/review.patch) |

The four replay commands use Node.js 24, a fresh SQLite database and the recorded release policies. They work without installing a model. A reproduced failure prints FAIL for the worker behavior and exits successfully when it matches the archived record. Check the complete archive with `node verify.js evidence/audit.json`.

The included audit is a short, controlled sample from revision `2ab56ef`. It is separate from the overnight campaign.

## Inside the demo

| Time | What you can check |
| --- | --- |
| 0:06 | [Ticket 13 and the duplicate](runs/kaggle-v1/README.md) in batch 184 |
| 0:28 | [All 184 batches](runs/kaggle-v1/shift.jsonl) on one clock |
| 0:56 | [Replay lab](index.html) and a smaller local example you can reproduce |
| 1:08 | [Tirion CLI edits](evidence/tirion-edits.jsonl) and the [final Kaggle batch](runs/kaggle-v1/last-batch.json) at 12× speed |
| 1:28 | Separate crash test at real speed with [timestamped output](evidence/short-recovery/stdout.jsonl) and [32 completed cases](evidence/short-recovery/restart-proof.json) |
| 1:48 | Local SonarJS fixes followed by [Omega’s later SonarQube Cloud check on e3bd981](https://github.com/OptimistOtaku/encore-nightshift/actions/runs/51369907054) |
| 2:04 | [Verify the archive](verify-shift.py), inspect the morning report and [review the patch](evidence/review.patch) |

The separate crash test used no AI repair steps. The SonarQube Cloud check passed with zero open issues on the filmed GitHub commit. That check covers the repository. The proposed ticket policy still needs review.

## What if the fix crashes too?

Open [Crash lab](index.html#third) and compare both directions, all three interruption points and one or two orders. The original 40 checks test pairs of releases. This [separate Omega rehearsal](evidence/retirement.json) takes the recorded Tirion revision and adds a third worker. If the worker linking the two IDs dies before writing the link, switching immediately can duplicate the ticket. Immediate retirement failed 4 of 12 cases. Checking pending aliases and letting the two-ID worker drain affected queues passed 12 of 12.

Run `npm run retire` to repeat the 24 experiments in temporary databases. To check a consistent, offline copy of an Encore issuer database without modifying it, run `node retire.js --database snapshot.db --target B`. Choose A for the opposite direction. CONTINUE means no pending alias conflict was detected in the snapshot. DRAIN means keep both keys active until the queue is clear. STOP requires manual reconciliation. Both blocking states exit with code 2. This is a snapshot check for the included schema. Pause new writes and recheck before any change.

## The product kit

The editable [identity and voice guide](brand/VOICE.md) includes launch copy, artwork usage and the palette. Run `npm run package` to rebuild the interactive page from the archived audit. The four story links refer to this particular run. Use `npm run report -- <run-name>` for a standalone morning report from another completed audit. The same visual identity and copyable handoff appear in every new report.


## How the rehearsal works

Encore rehearses a release before you switch workers. It kills a ticketing process after a real SQLite commit and before job acknowledgement, resumes the queue under a different policy, and checks the actual serials. The same-release controls help isolate failures caused by the transition. A separate recovery test kills the Omega coordinator itself.

This is an owned, local sample application. A release is a versioned JSON configuration of the same worker. The included policies are controlled compatibility fixtures. No live customer data or production incident is involved.

## Local inputs

Use a fresh run name starting with a letter or digit. The published folder `kaggle-v1` is reserved. Run folders must be local directories without symbolic links. Keep audit JSON and offline database copies (`.db`, `.sqlite`, `.sqlite3`) within the checkout. To verify an external JSON receipt without copying it, use `node verify.js - < /path/to/evidence.json`. Campaign progress on stdout includes counts only. Full timestamps, handoffs and session references stay in the local evidence log until you choose to share it.

## Quick start

Use Linux, Node.js 24 and Git. From the root, install the locked dependencies and run the deterministic recovery challenge.

```sh
npm ci --ignore-scripts
npm test
npm run lint
npm run judge
```

The last command prints the run name and evidence location. It kills the coordinator after seven committed results by default. Set ENCORE_CUT to any integer from 1 to 31. Inspect runs/<name>/restart-proof.json, events.jsonl, report.html and evidence.json. The HTML is standalone. The deterministic path uses real Omega workflows and no model. It is a quick reproducibility check. Use the AI path below for the full agent team.

## Full local team

Install [Tirion CLI](https://www.tirioncode.com/docs/) and download the [Qwen3 0.6B Q8 model](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF) under its own license. The tested file was 639446688 bytes. Neither the CLI nor the weights are redistributed. Set ENCORE_TIRION if the CLI is outside your shell path. The helper creates an isolated Tirion home under runs and serves the local model on 127.0.0.1 port 4983. Use one launcher at a time. No hosted model account is required. Allow several GB for a long shift.

```sh
curl -fL https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q8_0.gguf -o /tmp/encore.gguf
echo "9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031  /tmp/encore.gguf" | sha256sum -c -
export ENCORE_MODEL=/tmp/encore.gguf
bash local.sh judge
bash local.sh run --run my-audit
node verify.js runs/my-audit/evidence.json
node encore.js --run my-audit --replay 101-AB-issued-1
```

The judge command proves a coordinator restart. To test manually, run the audit with a fresh name, interrupt the coordinator process during the case list, and rerun the identical command. Keep runs/ intact. A new revision or different inputs require a new name. Inspect with `node encore.js --run my-audit --status`. An interrupted Tirion request without a confirmed result is held for reconciliation. Do not resend blindly.

## How the team works

1. Omega starts the quality check and asks Scout to prioritize the risk boundary. Its choice controls the order. Required controls always run.
2. The examiner tool runs two separate processes per case. A real SIGKILL follows a selected boundary. Each case has a fresh database. Receipts, exit signals, job counts and serials drive the verdict. The shortest failing order count is selected as a witness.
3. Omega hands that result to Analyst. Its recommendation and available Sonar issue IDs go to a bounded Tirion CLI call in ask mode. The model proposes a complete declarative worker policy. No model-generated executable code runs.
4. A verifier tests both deployment directions. On failure, Omega asks Tirion to combine the two identity fields. The issuer supports atomic alias registration. The verifier runs all five additional pairs again, including two purchases by one fan. Conflicting historical serials require human reconciliation. There are at most two repair calls per batch.
5. A locally passing suggestion generates a review.patch for the bundled candidate. Inspect it with `git apply --check runs/my-audit/review.patch`. It does not modify main, open a PR or approve itself. The original release can still be on HOLD even when the replacement passes.

Omega checkpoints are saved to SQLite between supersteps. Per-process Omega tool journals record attempts. Cross-process result receipts are unique by case, with the event and result written in the same transaction. Only uncommitted cases can be rerun. An exclusive SQLite lock prevents two coordinators writing simultaneously. This is single-host recovery. It does not guarantee exactly-once effects in arbitrary external systems.

## Overnight campaign

```sh
bash local.sh night --name nightwatch --minutes 375
```

Each round uses a different backlog size or interruption position. The first queue has one or two orders. Later rounds test increasingly deep queues and every preceding position. The agent team runs anew each time. No waits are inserted to lengthen the run. See runs/nightwatch/summary.json and shift.jsonl and the individual runs/nightwatch-<seed>/ directories. The evidence verifier checks a single batch independently of the report renderer. It checks consistency, not authenticity. A restart of the campaign resets its continuous duration. Do not count two intervals as one. Keep the computer awake and check available storage. A rehearsal is not six-hour evidence.

## SonarQube Cloud and GitHub

[Live SonarQube project](https://sonarcloud.io/project/overview?id=OptimistOtaku_encore-nightshift) · [Quality workflow and Omega reports](https://github.com/OptimistOtaku/encore-nightshift/actions/workflows/quality.yml)

On main, the Quality workflow runs a separate Omega review against the live Cloud analysis. Open the run summary to compare the code quality gate with the rollout decision. The gate checks the repository. The rollout check asks whether the sample worker can safely resume an order. A green gate can still leave a duplicated ticket and a **HOLD**. The workflow archives the case receipts, event log and report as `encore-cloud-review`. This run is separate from the six-hour Kaggle experiment.

Import the public repository in SonarQube Cloud and keep the default quality gate. Choose one analysis mode.

- **Automatic analysis** · Enable the SonarQube Cloud GitHub app for this repository. Leave the two Actions variables below unset. Quality waits up to five minutes for the app’s successful analysis on the exact commit. A missing, skipped or failed check blocks the workflow. After the first import, rerun Quality if the original job timed out. The local LCOV report is separate in this mode.
- **CI analysis** · Disable automatic analysis. Configure the SONAR_ORG and SONAR_PROJECT repository variables and a protected SONAR_TOKEN secret. The scanner sends LCOV and waits for the Cloud gate on main and same-repository PRs. Never expose credentials to untrusted fork code.

For the runtime readback, export SONAR_PROJECT with the matching project key and optionally SONAR_TOKEN. The latest main analysis must match a clean local Git HEAD. The tool fetches the gate by analysis ID and up to 100 open issues and verifies analysis freshness again. Missing configuration or stale evidence blocks release review. A generated patch needs its own analysis. SonarJS lint uses Sonar's local JavaScript rules. It does not replace Cloud. The contract tests use controlled responses. The main workflow queries the public project.

## Tools

- Primary coding tool — Tirion CLI 0.6.0.998 (build mode, interactive model provider)
- Additional AI coding tool and interactive build model — OpenAI Codex
- Runtime — Omega 1.9.0, Tirion CLI, Qwen3-0.6B and node-llama-cpp

## Scope

The sample adapter assumes a stable queue job ID across redelivery, a shared namespace, SQLite transactions and one issuer. Host power failures, concurrent distributed issuers, historical ticket cleanup, and arbitrary third-party repositories are outside the current test contract. The checks are scoped evidence, not a production guarantee.

## Run without a chat session

Use an always-on Linux host with Node 24, npm, Git, curl, zip, tmux, Tirion CLI and the local model described above. Keep the host awake with several GB of free disk. From the extracted project folder set the model path and launch a detached session.

```sh
export ENCORE_MODEL=/absolute/path/to/qwen3-0.6b-q8_0.gguf
tmux new-session -d -s encore 'bash six-hours.sh > six-hours.log 2>&1'
```

Read `cat six-hours.log` for the status path and eventual archive. The launcher requires a single interval, checks six hours between agent events and verifies the individual batches. It archives selected evidence under runs. Keep private CLI state out of the submission. A system reboot or shutdown still ends the run.
