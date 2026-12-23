[![KADE — New York Harbor at dusk](docs/harbor.svg)](https://kade-one.vercel.app/)

<div align="center">

**[Play in your browser](https://kade-one.vercel.app/)　·　[Release notes](https://kade-one.vercel.app/changelog.html)　·　[Contribute](CONTRIBUTING.md)　·　[Engine audit](docs/ENGINE-AUDIT.md)**

</div>

# KADE

**A $75 coffee run through New York Harbor.** Pick up the order, get a car and reach Waterfront Drive. If the police spot you, lose them before you make the drop.

KADE is an original third-person city game for the browser. The playable district is New York Harbor in 2026. Explore on foot, drive, visit shops, take a job and evade police. Vera is the default character. You can also choose Kade on the Story screen.

Use a desktop browser with WebGPU and a keyboard and mouse. Story saves locally in this browser under `kade.autosave.1`. Clearing site data removes your save. Reload when the game offers an update.

## First job

Follow the diamond to the marked diner or deli, buy coffee, then park on Waterfront Drive for three seconds without an active pursuit. Night Pickup pays $75.

<details>
<summary><strong>Keyboard and mouse controls</strong></summary>


| Action | Input |
| --- | --- |
| Move or drive | W A S D |
| Run | Shift |
| Enter or leave a car | F |
| Interact or sound the horn | E |
| Punch or fire | Left click |
| Kick | K |
| Aim or use an equipped scope | Hold right click |
| Holster or open the weapon wheel | Tap or hold Tab |
| Reload | R |
| Camera | V |
| District map | M |
| Pause | Escape |

</details>

A burning vehicle can explode after nine seconds. Get out, move at least nine metres from its centre or put solid cover between you and the wreck.

## Build and contribute

Start with the [contributor guide](CONTRIBUTING.md) for skill selection, test requirements and asset rights.

The client uses TypeScript, Three.js with WebGPU and TSL, and Rapier physics. Use Node.js 22.18+ and pnpm 10. Install with `pnpm install --frozen-lockfile`. On a dedicated development host, `pnpm dev` starts Vite and `pnpm build` writes the production client to `dist/`.

Follow [AGENTS.md](AGENTS.md). Run tests and visual checks on a dedicated build host. Set `KADE_BUILD_HOST` to its SSH alias before running these commands.

```sh
scripts/remote.sh check
scripts/remote.sh sync
scripts/remote.sh shot '?few&hour=17.5' /tmp/kade-street.png
```

The check runs TypeScript and the Node tests. Sync builds and transfers the client. Shot captures the game remotely. Vercel runs the headless checks before building production. See [deployment configuration](vercel.json).

The self-hosted Online prototype supports shared movement only. On a dedicated host, run `pnpm build && pnpm room` and open http://localhost:5200. The public deployment serves Story. The full campaign and shared online combat are unfinished.

## Where to work

| Area | Entry points |
| --- | --- |
| Startup, saves and camera | [world.ts](src/world/world.ts), [cinema.ts](src/world/cinema.ts) |
| Interactions and consequences | [play.ts](src/world/play.ts), [damage.ts](src/world/damage.ts), [people.ts](src/world/people.ts) |
| Streets and traffic | [city.ts](src/world/city.ts), [roads.ts](src/world/roads.ts), [traffic.ts](src/world/traffic.ts) |
| Asset pipeline | [tools/assets](tools/assets), [ship.mjs](tools/ship.mjs), [asset credits](docs/ASSETS.md) |
| Behavior checks | [tests](tools/tests), [cinematics skill](.agents/skills/kade-cinematics/SKILL.md) |

Use original or licensed assets and record their provenance in the credits. Source files in `raw/` stay on the asset machine. Run `pnpm ship` there after changing sources to collect the runtime files in `public/city/`.
