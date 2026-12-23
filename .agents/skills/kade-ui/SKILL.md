---
name: kade-ui
description: Design or review KADE's loading, menus, settings, HUD and overlays using the approved prototype's visual and interaction rules.
---

# KADE interface

For HUD and settings wiring, apply [Connected gameplay and persistent state](../kade-cinematics/SKILL.md#connected-gameplay-and-persistent-state). Trace the live producer through the frame or event to rendered feedback and test the off state, reload and fallback path.

Use [the standalone demo](../../../public/ui/index.html) as the visual reference, [the stylesheet](../../../public/ui/style.css) for tokens and [the wiring notes](../../../docs/UI-WIRING.md) for runtime contracts.

- Use near-black `#090a0c`, raised `#111419`, off-white `#f3f5f6` and secondary text `#a6aeb7`. Ice blue `#8ce7ff` identifies the active choice, primary action and navigation. Red `#ff777b` signals danger or destructive action. Pair color with text, a shape or an icon.
- Use self-hosted Geist Variable with tabular numerals. At 1280 × 720, start with 15 px body, 12–13 px detail, 18 px group titles, 27 px subheads and 42 px screen titles. Use weights 350–600 and compact heading tracking. Scale type and safe margins with the viewport.
- Use 8 px spacing steps at the base viewport with 4 px half steps. Place full screens on the same left grid and reserve safe margins for HUD. Use soft scene light, local shadows and translucent surfaces for depth. Use borders for focus, selection and necessary dividers.
- Draw navigation icons on a 24 × 24 SVG grid with 1.5 px rounded strokes. Draw weapon silhouettes as flat fills in the same box. Give icon-only controls accessible names.
- Animate input feedback at 140 ms and entrances at 200 ms. Respect system and game reduced motion. Keep essential status understandable when static.
- Attach health and armour to the minimap. Show magazine and reserve only with a weapon equipped, speed only in a vehicle, breath when relevant to swimming, and wanted level only during an active pursuit or search. Show cash on change, at a counter or while its key is held. Put interaction prompts at the object and use the current key binding.
- Write short labels in plain English. Use sentence case and action verbs. Include the location, cost or consequence when it helps someone act.

**Do** use real in-game captures, cached vector map geometry, measured loader values, keyboard focus, and explicit confirmation for overwrite and delete.

**Avoid** decorative labels above titles, slogans, em dashes, gratuitous cards and borders, constant HUD alerts, invented telemetry, and imagery from other games or photos standing in for gameplay.

**Check** the demo and game through scripts/remote.sh on the graphics host at 1280 × 720, 1728 × 1117 and 2560 × 1440, plus a 16:10 viewport. Review screenshots, keyboard-only navigation, remapping, saved-game confirmations, map zoom and waypoints, and HUD visibility across states. Check reduced motion and read text over both bright and dark captures.
