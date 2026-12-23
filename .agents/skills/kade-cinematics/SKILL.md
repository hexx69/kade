---
name: kade-cinematics
description: Use when adding or changing KADE behavior triggers, witness calls, police pursuit, traffic, injury, death, character styling, idle and combat animation, crowds, street assets, cinematics, camera staging, and visual review of the browser game.
---

# KADE cinematic direction

Start with the shot a player will actually see. Pick a mood, a subject, and one story clue. Use original or licensed work. Use fashion editorial and street photographs as references for silhouette, posture, lens height, weathering and light. Record source and license for anything imported.

## Character and motion

Aim for candid fashion photography. Decide what the person was doing a second before the shot. Check the outline at thumbnail size. Separate dark fabric from the background with motivated rim light. Keep the eyes readable, the jaw distinct and the feet grounded. Give cloth different roughness at seams, worn elbows and folds. Avoid a showroom stance with matching hands, level shoulders and locked knees.

Review three layers independently and together.

1. Base motion owns travel, planted feet, balance and transitions. Shift weight over a supporting foot, let the other knee soften and counterbalance the shoulders.
2. Attention and gesture convey intention. Lead a glance with the eyes, let the head follow, hold, then release. Leave quiet time between gestures. Give speakers and listeners different rhythms. Suppress casual gestures during aim, contact, traversal and recovery.
3. Contact and physics respond to direction, force and support. Test a brush, a blow, a fall against a wall and a fatal impact. Let recoverable characters brace, settle and regain balance. Fatal states must not return to conversation. Distinguish procedural posing from simulated articulated ragdolls when reporting results.

Watch a continuous idle through two weight transfers, then interrupt mid-gesture. Inspect feet, wrists, gaze and cloth at normal speed and frame by frame. Check groups for synchronized loops and reactions to an interrupted speaker.

## What makes a behavior happen

Apply this check when adding an asset, action, animation, AI decision or mission state, and when reviewing a report that the city feels static. Trace each behavior from a player-reachable event to an observable consequence in the running game. Count and list the distinct live entry points. Count a key and its controller binding as one gameplay path. Exclude test hooks, unused clips and plans from the count.

For each path record the event, actor, distance or visibility gates, timing, what interrupts it, what a bystander sees or hears, and the resulting state. Include the cooldown and the way out. Check one allowed and one blocked case for every gate. Verify the cause in code and the timing in a remote capture. Mark missing paths explicitly.

- Conversation can start with a gathering or a player interaction if wired. Check turn taking, gaze, a departing speaker, a passing threat and whether survivors can resume.
- Trace punches, kicks, shots and car impacts separately from victim reaction through witness selection, line of sight, time on the phone, dispatch and search. Check an isolated victim, an interrupted caller and an officer who sees it directly.
- Distinguish stagger, temporary knockdown, fatal injury, arrest and respawn. Follow every damage source through the health check. A fallen caller cannot finish a call and a dead speaker cannot resume their line.
- Trace occupied, parked, stolen, disabled and abandoned cars. Check drivers, passengers and pursuit at red lights, blocked exits, opposing turns, pedestrian crossings and stops. Record how queues clear without visible teleportation.

## Streets

Use patterns with causes. Municipal planting has a rhythm disrupted by driveways, lost trees and younger replacements. Vary canopy, age, exposure and pruning within a block. Keep pits, roots, collision and shadows aligned. Check clear paths and sightlines. Vary road repair size and age, tire wear, faded markings, seams and drainage according to traffic and water flow. Preserve readable lanes. Compare two adjacent blocks to catch repeated spacing or tiled damage.

## Review

Follow AGENTS.md for remote-only tests. Compare player-height day, evening and night views with real streets, then check motion and distant detail transitions. Capture the same framing before and after. Check frame time, transfer size and memory on representative hardware when available. Reuse materials, rigs, motion data and seeded placement. Identify what was observed, what still looks wrong and which shots or hardware remain unverified.

## Current trigger inventory

Recount these when code changes. These are source paths, subject to remote play verification.

- Group conversation has one automatic turn timer in Crowd.converse. It selects available speakers every 2.4–6.5 seconds. A lone remaining speaker rests. Player dialogue is a separate interaction.
- Play.report takes six types of incidents through nine call sites. Assault comes from melee, injury from weapon hits and vehicle impacts, vandalism from street strikes, driving through objects and vehicle collisions. Theft, discharge and hitting an officer have one site each. Check both direct officer observation and delayed civilian calls. A civilian has to remain available through the delay.
- Police.step ends play in two ways. Zero health sends the player to hospital. Below pursuit level four, one officer on foot must keep sight within 1.23 m, win a .55 s grab against a slow, non-resisting player, and complete the takedown and both wrist closures before booking. Check interrupted grabs, officer stagger, loss of sight, continuing and reloading at the Harbor Police exit. Check Vera’s hem, hair tie and boot contacts from behind at both walking speeds. Losing contact triggers a search. The current mission camera fires when that search clears.
- Player.hurt records three fatal paths, a fall, a civilian strike or police fire. Police can use a pistol, a shotgun within ten metres, or a launcher against a vehicle at level five from at least twelve metres. Check lost sight and stagger during aim, the direction arc, projectile cover, and a lethal shot from behind. Check the camera on collapse, attacker cutaway and return, then check reduced motion leaves the cause readable. Police must remain visible until Continue. Repeat with Kade and Vera.
