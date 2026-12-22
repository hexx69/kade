# Smooth pacing on the M4 Mac

All five fresh pages rendered review shot 1 at 1920 × 1080. The opening starts wet at 17.5 h and dries naturally. Each page warmed for two minutes before a 60-second sample. Internal scale was fixed and GPU timestamp readback was off. Device utilization is the whole Mac's IOAccelerator reading. Completion time measures submission to Chrome's completion callback.

| Fresh page | Internal scale | Swaps/s | Missed slots | Device p50 / p95 | Completion p50 / p95 |
|---|---:|---:|---:|---:|---:|
| 1 | 55% | 60.00 | 0.00% | 83% / 87% | 16.69 / 20.57 ms |
| 2 | 58% | 59.52 | 0.80% | 83% / 98% | 16.77 / 26.10 ms |
| 3 | 55% | 57.05 | 4.92% | 87% / 99% | 19.14 / 32.98 ms |
| 4 | 58% | 56.88 | 5.20% | 92% / 99% | 19.74 / 35.62 ms |
| 5 | 55% | 58.99 | 1.68% | 86% / 98% | 18.28 / 23.58 ms |

**Proven.** The same 55% workload produced both a clean minute and a 4.92% shortfall. The worst 58% comparison logged 3,583 worker animation callbacks and 329 skips with both GPU slots occupied. The 3,254 frames submitted matched the compositor's swap count. Desktop-only device load was 18% median, 39% p95 and 56% maximum with no Chrome process open. The clear-only worker sustained 60 callbacks/s with zero misses at 25% median and 27% p95 utilization. The game shares finite GPU headroom with the desktop. All three 55% pages exceeded the new 80% p95 utilization limit.

**Ruled out in the captured windows.** No scale or viewport changes, texture resizes, pack uploads, chunk replacements, roster changes, voxel resets or audio loader tasks occurred during the bad same-page baseline. The review simulation was paused. Its published step value stayed constant. Worker rAF-to-submit p95 stayed between 2.56 and 2.68 ms across the four same-page windows. The previous every-other-frame telemetry caused additional misses, but the bursts here occurred with readback disabled.

**Open.** In the first bad 58% minute the fitted burst interval was 7.435 s. Baseline, 27 jitter phases, far refresh at 61 frames, and constant prevailing wind yielded 53.93, 57.16, 55.21 and 56.37 swaps/s on one page. Every setting still showed bursts. This test does not identify a sole periodic trigger, assign utilization to individual desktop processes, or distinguish actual GPU finish time from Chrome callback delay. The next performance criterion is three independent 55% pages below 0.5% missed and at or below 80% device utilization at p95.
