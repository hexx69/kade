# Sky candidate handoff
Based on playable-6 (30587c8). The whole candidate file is common.wgsl, for src/render/shaders/common.wgsl.
The high layer uses a wind-oriented angular projection to remove vertical streaks.
The low layer integrates four samples through a shallow slab and uses sunward density to shade the cloud.
The ground and low cloud use the same drifting density field. The candidate adds no GPU pass or texture.
The private production build and all 20 GPU shader and pipeline checks passed.
Matched 1920×1080 dry, wet and rainy-night views ran at 1056×594 internal resolution.
Sight check: the tall streaks are gone. Near the left roof the clouds still read as pale, stacked patches and need more depth.
Measured incremental GPU cost is unverified. The added density samples run only on daylight sky pixels.
The candidate is unmerged. Lighting balance and motion blur were not started.
