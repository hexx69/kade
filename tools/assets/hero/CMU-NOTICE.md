# Carnegie Mellon motion capture

“The data used in this project was obtained from mocap.cs.cmu.edu.” The database was created with funding from NSF EIA-0196217.

The [CMU terms](https://mocap.cs.cmu.edu/) permit including the data in commercially sold products and prohibit directly reselling the motion data, including conversions. The game package contains reduced, blended, in-game action poses derived from trials `02_05`, `127_24` and `125_06`.

The input skeleton-only glTF files were converted by [codepawl](https://huggingface.co/datasets/codepawl/cmu-mocap-glb) from CMU source. The hero conversion selects excerpts, removes root motion, expresses limb directions in character space, optionally mirrors the strike, and resamples. Full raw and converted recordings stay out of the game distribution.
