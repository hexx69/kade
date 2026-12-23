# Contributing to KADE

Start with [AGENTS.md](AGENTS.md). The same review standards apply to human and agent work. You can read each skill directly in GitHub without an AI subscription.

| Change | Read before editing | Include in review |
| --- | --- | --- |
| Gameplay, assets, physics, audio, animation or saves | [Cinematics and connected gameplay](.agents/skills/kade-cinematics/SKILL.md) | Trigger, blocked path, consequences and recovery |
| Controls, settings, menus or HUD | [Interface](.agents/skills/kade-ui/SKILL.md) and [wiring](docs/UI-WIRING.md) | Live input, off state, keyboard path and reload |
| Shared engine changes | [Engine audit](docs/ENGINE-AUDIT.md) | State owner, affected consumers and performance impact |

## Submit a change

1. Open an issue with a reproducible scenario. Discuss large downloads, new services, dependencies and save format changes first.
2. Fork the repository and create a branch from main. Keep one playable change per pull request. Use the [development setup](README.md#build-and-contribute).
3. Test the actual production modules under `tools/tests/`. Cover success, interruption and reload. Use a dedicated remote host with `KADE_BUILD_HOST` and `scripts/remote.sh check`. Contributors without a host can submit a draft and request remote verification. List unverified cases.
4. For visuals, include remote captures at player height in daylight, dusk and night. For a UI change exercise the live controls as well as the gallery. Include resolution, device and frame timing. Measure cold and repeat transfer separately when changing loading.
5. Fill in the PR template. The GitHub workflow runs the type check, tests and production build on a hosted runner. The maintainer reviews the diff, runs the remote checks and verifies the player path before merging.

## Rights and privacy

Submit only work you have permission to share for this project. Document sources, authors, terms and changes in [the asset register](docs/ASSETS.md). Keep raw source packs, credentials, unredacted network captures and personal saves out of Git. The repository has no project-wide license yet. Public visibility alone does not specify reuse terms.
