# Pip’s morning report · 23 December 2026

**Hold the rollout.** One order earned two tickets. My first repair moved the bug into the rollback path. The second kept the original ticket in both directions, but it still needs review.

## Follow the serial number

In the [last batch](last-batch.json), I stopped the worker after it printed ticket **13** for order **ORD-118312**, before the queue heard that it was done. Here’s what the next worker did.

| Handoff | Receipt | Outcome |
| --- | --- | --- |
| Purchase key → job key | `1183-AB-issued-1` | Printed ticket 14 as well |
| Job key → first repair | `1183-BP-issued-1` | Printed ticket 14 again in the reverse test |
| Job key → revised policy | `1183-BR-issued-1` | Found ticket 13 and kept it |

The first repair looked up the purchase alone. That missed the ticket already stored under the job ID. The revision looked up both keys. Two different purchases by the same fan still need separate tickets.

## What happened over six hours

From 06:01:13.241 through 12:08:35.772 UTC, 184 batches recorded 24,840 events. The largest gap between events was 9.555 seconds. The 15,456 deliberate worker interruptions are part of the experiments. The supervisor ran in one interval.

| Test | Failures | Checks |
| --- | ---: | ---: |
| Original | 736 | 5,888 |
| First repair | 736 | 7,360 |
| Revision | 0 | 7,360 |

**Next decision for the maintainer** · Review the two-key repair and check pending jobs before retiring either key. The [separate double-crash rehearsal](../../evidence/retirement.json) found four failures in twelve immediate cutovers. A clean revision cannot undo duplicates already issued. The SonarQube Cloud gate was unverified during this run. Every batch held the release.

[Timestamped log](shift.jsonl) · [Summary](summary.json) · [All case records](../../evidence/shift/Encore-proof.zip)

Run `node verify.js runs/kaggle-v1/last-batch.json` to check these receipts, or `python3 verify-shift.py` to check all 184 batches. The experiments use a local sample ticket issuer.
