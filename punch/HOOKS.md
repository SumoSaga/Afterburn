# Punch sound hooks in Machine-Fall FPS

The game makes sound through one helper near the top of `mf/game.js`: `snd(name, opts)`, which calls `PUNCH.play`.
If you rewrite a function below, keep its `snd(...)` call or the sound goes silent. `tools/wire.py` in the build notes re-applies all of them.

| Where in game.js | Sound | Notes |
| --- | --- | --- |
| `fireCarbine` | `ember_ar` (Assault Rifle, since Prototype 91; other guns use their own `w.snd`) | mech layer gets louder for the last six rounds |
| `fireCarbine`, world hit | `impact_dirt` / `impact_metal` / `impact_concrete` | picked by `surface(end)`: ground is dirt, walls alternate by position |
| `fireCarbine`, grunt hit | `impact_body`, `hitmarker` | hit marker pitched up on a headshot |
| `fireCarbine` / `fireCharge` / `fireCannon`, Titan hit | `hitmarker` | |
| `stepGun`, carbine reload | `reload` | Titan cannon reload uses the same sound at pitch 0.6 |
| weapon swap (keydown) | `swap` | |
| `stepGun`, charge rifle | `charge_up` | kept in `chargeSnd`; stopped on release, on swap and on firing |
| `fireCharge` | `charge_fire`, `charge_cool` | |
| `fireCannon`, Titan AI burst | `cannon` | the AI's shots are placed at its muzzle |
| `fireRockets` | `rocket` | stand-in built from existing samples |
| `blast` | `explosion` | volume follows the blast radius |
| Titan lands (`stepTitans`) | `titanfall` | stand-in built from existing samples |
| `hurtTitan` | `shield_hit` or `titan_hit` | |
| grunt `s.onShot` | `grunt_shot`, sometimes `flyby` | fly-by plays on a miss |
| `hurtPilot` | `pilot_hurt` | |
| `killGrunt` | `kill` | |
| `frame` | `PUNCH.listener(...)` | the camera's position and facing, in metres |
| `$("go").onclick` | `PUNCH.start()` | audio must start from a click |

Not in yet: footsteps, jumpkit, slide, wall run, landing, Titan steps and servos, Titan punch, embark and exit, doomed alarm, weather, ambience, music.

## Voices, machines and ambience need no hooks (Punch v0.4)

`punch/punch-director.js` is loaded by `punch.js` itself. Every frame it reads `window.__mf` (B, POINTS, P, TITANS, DROPS, ROCKETS, SQUADS, VEH, ALLIES, GRUNTS, CFG, U, started) and plays:
- the command voice (pack `mil` or `mac`, picked from `B.fac.you`): battle start, points taken and lost, contested, Titan ready, Titans inbound, squads and vehicles lost, reinforcements, the lead changing, near the end, win, loss, commander down;
- the Titan's voice while you are aboard: boot, shield down and restored, hull at half and critical, eject, hostile Titan detected and close, enemy Titanfall, missile lock, incoming rockets, heavy fire, cannon low, rocket pod ready, kills, armor and infantry near;
- Titan steps, servos, hatch, dash, fist, shield break and recharge, reactor alarm, cockpit boot and reactor hum; machine trooper steps and chatter; walker steps; drone and truck engine loops;
- ambience: refinery and wind beds, rain and thunder by `CFG.weather`, and bursts of fighting in the distance.

So keep `window.__mf` exposing those names. If one goes missing, that part goes quiet and nothing breaks. `PUNCH.director.on = false` turns it all off.

Since Punch v0.5: point lines exist for A to E (Alpha to Echo). The watcher reads the score goal from `__mf.GOAL` if the game exposes it and assumes 400 otherwise, so please add `GOAL` to `window.__mf`. The refinery hum only plays near a point whose `label` contains "Refinery". There are no voice lines yet for drop pods, air strikes, shield or medical crates.

## Punch v0.6 (Prototype 91): the Ember AR slice

- `PW.carbine.snd` is now `ember_ar`: crack, body, sub, mech and brass close up; one of four echoes picked by the space the shot is in (open, urban, room, hall); a mid and a far report crossfaded by distance.
- `SND.probe` (set right after `snd` in game.js) lets Punch cast rays with `rayWorld` to tell what kind of space a shot is in. Keep it.
- Other players' rifle shots (the `sh` message) play `ember_ar` at their muzzle, so you hear the distance versions; charge rifle shots play `charge_fire`.
- The pilot's own footsteps (dirt, concrete, metal by the same rule as bullet impacts), landings, slides, wall-run steps, the jump take-off and the jumpkit's double jump need no hooks: `punch-director.js` reads `__mf.P` (pos, vel, grounded, sliding, wall, canDouble, mantle, seq, titan, dead) and `__mf.groundH`.
- New mix bus `foley` ("Your footsteps and jumpkit" in Settings).
- Sound lab: distance now goes to 900 m with jump buttons (10, 100, 400, 900 m) and a Space row for sounds with space echoes.
- Every new file and the prompt that made it is in `Afterburn Audio/sounds.csv` on Drive.

## Punch v0.8 (Prototype 97): the paid-plan sound and music pass

Every borrowed `snd(...)` call now has its own event name, and every name has its own bank entry built from the
paid-plan (commercial) takes. The full list of events, prompts and files is `sounds_v2_plan.csv` in the Afterburn
vault (Audio - Sound and Music Pass). Nothing in the vault or that list is copied into this repo.

- **New names in game.js.** Pilot kits (`kit_*`), hit and kill feedback (`hit_*`, `kill_*`), menus (`ui_click`, `ui_tab`,
  `ui_deny`, `ui_order` and the rest), gear (`gear_*`), anti-Titan (`at_*`), Titan kits (`ti_*`), and per-gun reloads:
  `wpn_<gun>_reload` at the start, `wpn_<gun>_seat` at 65% of the clip, `wpn_<gun>_round` per round for tube guns.
  `<gun>` is the `PW` key (carbine, smg, lmg, shotgun, longrifle, grenadier, sniper, pistol, mpistol, revolver).
- **FALLBACK.** If a name has no loaded samples, `PUNCH.play` plays the old call it replaced (`PUNCH.FALLBACK`),
  so a missing file never goes silent.
- **The V2 bank block** in punch.js is generated by `wire.py` (kept with the raw takes in Afterburn Audio/_tools on the
  PC, with `process.py` and `cut.py`). Gains are matched to the loudness of the sample each layer replaced. Tune by ear
  in the Punch Lab; re-run the script when files change rather than hand-editing the block.
- **Files.** v2 samples ship as MP3 in `punch/samples/` (listed in `PUNCH.MP3`); older stand-ins stay WAV.
  Music cues are in `punch/music/`. Loops are cut with a 3 s crossfade so they repeat without a seam.
- **Director (punch-director.js).** Picks the weather bed (clear, overcast, fog, rain, storm, snow), uses `fs_wallrun`
  on walls, and drives the music state: menu, hangar, star map, drop, advance, contact, final, then victory or defeat.
- **Not hooked yet.** Bank entries exist for sounds the game has no call for: mortars, mines, drop pods, turrets,
  the v4 card effects, Titan eject, rodeo, doomed state, map ambience beds and more. They load and wait for a hook.

## Prototype 98: listening fixes
- Weather beds: the light-wind and fog takes were nearly all hiss above 6 kHz and read as static. Clear and fog now use the low overcast wind, quieter; rain gets it under the rain. The overcast, rain, storm and snow beds ship as WAV with a 1 s crossfade at the loop point (an MP3 adds padding there, which clicks every loop).
- Footsteps: every step take keeps only its first footfall (about 0.3 s, 40 ms fade); dirt and wet lose the crunch above 2.5 to 3 kHz; step gains are lower (director 0.22 to 0.75 by speed, bank 0.4).
- Slide: the director keeps the scrape's handle and fades it out in 0.18 s when the slide ends, the pilot leaves the ground, or a wall run starts.
- Menu music: Punch starts on the first click or key press when sound is on (browsers block audio before one), and the Loadouts tab plays the hangar cue.

## Prototype 99: punch and direction
- `TRIM` (after the V2 merge) lifts the close layers of the player's guns about 4 dB (shotgun, sniper, revolver more) and blasts about 2.6 dB. wire.py's loudness matching had flattened them under the new music and beds.
- The master compressor attacks at 25 ms, not 12, so each crack gets through before it squeezes.
- Firing, or a shot or blast within 35 m, dips the music (to 0.5 for your own, 0.7 for others) and the ambience for about a second.
- Gunfire and blasts within 150 m go through an HRTF panner plus a level balance. Sounds behind you lose their top end and about 2 dB, so front and back read apart. `SET.hrtf = 0` turns the HRTF off.

## Prototype 101 (Punch v0.9): classic gunfire A/B
- `CLASSIC` holds the P95 bank for every gun, impact, blast, enemy shot, flyby and hit marker (40 entries), on their original samples. The 10 P91 files the pass overwrote are back as `ab91_*.wav`.
- `SET.guns` is "classic" by default and "new" for the P97 takes. `PUNCH.setGuns(m)` switches them, and Settings has a button to compare.
- In classic mode the new-only gun names play what they did in P95 (`CLASSIC_ALIAS`, and FALLBACK for weapon and impact events). The compressor, placement and stereo pan are P95's. HRTF and the P99 trim apply to "new" only. The music still dips under fire in both modes.
- Licence: the classic samples are free-plan ElevenLabs takes, so they are not cleared for sale. They are being regenerated on Creator.

## Prototype 102 (Punch v0.10): classic automatic fire
- Automatic classic guns (rate under .15 s: Ember AR, SMG, titan autocannon and their aliases) rotate through Creator-plan re-records of crack, body and mech (`cr_*.wav`), each EQ-matched to the original's spectrum and loudness so no shot jumps out. See the `RR` table next to `CLASSIC`.
- Their crack, body and sub pitch variation is 1.5x the P95 value, their room send is at least .3, and their room tails fade under the next shot over 0.1 s (`l.ring`) instead of being cut in 0.02 s.
- Classic mode no longer ducks the ambience bus on every shot (P99 added that; it pumped the background at the fire rate). "new" mode keeps it.

## Prototype 103 (Punch v0.11): licensed classic samples
- All 77 samples the classic bank uses (P95 names and the `ab91_*` files) were free-plan ElevenLabs takes. They are now Creator-plan re-records under the same names, so no bank entry changed.
- Each re-record is the best of 1-2 takes by spectrum and envelope, trimmed to the transient, cut to the old length, 35 Hz high-pass, EQ-matched to the original (1/3 octave, +-12 dB) and loudness-matched on the first 100 ms with a soft limiter. Raw takes: Afterburn Audio/Raw/2026-12-02 Classic regen/.

## Prototype 105 (Punch v0.12): adaptive score
- New cues in `punch/music/`: `ab_mus_opening` (60 s, once), loops `ab_mus_field` (-21 LUFS, the quiet bed), `ab_mus_pressure`, `ab_mus_last_stand`, and 8 s `ab_mus_rise` / `ab_mus_fall` bridges. All are D minor at about 140 BPM, with orchestral brass leads (horn calls, trumpet answers). Raw takes are in Afterburn Audio/Music/Adaptive (2026-12-02)/.
- The director's `score()` replaces the drop sting with the opening. It then picks a level: field 0, contact 1 (heat), pressure 2 (attacker tickets < 40 % or last sector), last stand 3 (tickets < 15 % or overtime).
- It climbs on the current cue's next bar, playing a rise into pressure and last stand. It drops only after 20 s of calm, playing a fall. Pressure and last stand latch until `OP.batt` changes. A switch is a 2-bar crossfade.
- `PUNCH.music.sting(id, duck)` can skip the duck, and `music.pos` / `music.ended(id)` are new. `PUNCH.director.score` exposes the state for debugging.
- The old `advance` and `final` cues stay in the bank (Punch Lab), but the director no longer picks them.
