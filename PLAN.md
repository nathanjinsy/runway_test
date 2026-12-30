# 3D Airport Demo, Based on Nathan's Sketch

## Context

We want a **stunning, close-to-real** 3D airport where planes arrive (land, taxi, park) and depart (push back, taxi, take off). Nathan drew the airport by hand, and the demo follows that layout. Nathan also wants planes to **take off and land in either direction**.

Decisions so far:
- **Realism comes first.** Real-looking materials, light, sky and planes. The earlier pencil-stroke ground is dropped.
- **Sketch layout, real-life colours** (chosen after the step 1 pictures). The orange taxi lines and the pale taxiways stay.
- **Runs on this PC only** (Intel UHD 620 graphics).
- **Watch + controls**: traffic runs by itself; the viewer triggers flights, switches cameras, and changes speed, wind and time of day.
- **Planes built in code**. The step 1 close-up was approved, so no model is bought.
- **Real airlines and real aircraft only** (decided after the first step 3 pictures): American, United, Delta, FedEx and UPS, each with types it flies today.
- **Planes use the hangars** (same feedback).
- **American flies few large planes** (user, after step 3), so its Boeing 787-8 is a rare guest.
- **More widebodies** (user, 2026-12-30): the Boeing 777, and Cathay Pacific, the flag carrier of Hong Kong.
- **The black and red dots are PAPI lights** (Nathan). They work like real ones, and landing planes follow them.
- **The airport is made up** (user, after step 4), so the runway names stay as they are, "09L" in the international way.
- **Pictures first**: nothing beyond the first pictures is built until they are approved.

## How we get stunning visuals on this PC

This graphics chip cannot run film-quality effects live. So the same airport is shown in two ways:

| | Live demo | Film and photo mode |
|---|---|---|
| Purpose | Interactive, 30 fps at 1080p | Best possible picture |
| How | Heavy lighting is calculated in advance | Each frame takes as long as it needs, then is saved |
| Result | Smooth and good-looking | MP4 film and still pictures that play smoothly anywhere |
| Extra effects | Light glow, haze, reflections from the sky | Soft shadows, contact shading, motion blur, depth of field, heat shimmer |

What makes it look real, in order of impact:
1. **Real skies** (HDR photographs) for day, sunset and dusk/night. They light the whole scene and reflect in glass and paint.
2. **Photographed materials** for asphalt, concrete, grass and metal, with tyre marks, stains, slab joints and repairs, blended so repeats do not show.
3. **Pre-calculated soft shading** under planes, buildings and bridges, plus one sharp live sun shadow.
4. **Film-style colour**, distance haze, sun glare, glowing runway lights, and damp-ground light streaks at sunset and night.
5. **Detailed planes**: smooth curved bodies, panel lines, windows, doors, glossy paint, engine interiors, landing gear with struts and tyres, wings that flex, and wheels that compress on touchdown.
6. **Life**: tyre smoke, contrails, swaying grass near the camera, vehicles, a lit terminal interior, a windsock, and natural camera movement.

Skies and materials come from [Poly Haven](https://polyhaven.com/license), which is CC0 (free for any use, no credit required). They are downloaded once into `public/assets`, under about 100 MB, with a source list. After that the demo works offline.

## Sketch layout

Page turned so "cargo" and "passengers" read normally. Simplified map:

```
      [hangars]     [  CARGO  ]     [      PASSENGERS      ]
        ◇ ▓           |    |         |    |    |    |    |
                    ╔═══════════ apron taxi lane ══════════════╗
                   ╱       ║        (○)      (○)               ║
  ╔═══════════════╩ taxi A ╩═══════════════════════════════════╩════╗
  ║       ║        ║                 ║       ║  ╱       ║           ║
  ╚═►►━━━━━━━━━━━━━━━━━━━━━━ RUNWAY 1 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╫━━◄
                                     ║       ║          ║           ║
                        ╔═══ taxi B ═╬═══════╩══════════╝           ║
  ╔═ loop ═╗           ╱     ╱       ║                              ║
  ╚═►━━━━━━╝━━━━━━━━━━━━━━━━ RUNWAY 2 ╫━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╫━◄◄
                                     ║                              ║
    ╔═══════════ taxi C ═════════════╣                           ╱══╣
    ║                              ╱   ╲                       ╱    ║
  »►━━━━━━━━━━━━━━━━━━━━━━━━ RUNWAY 3 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╝━━◄
```

| In the sketch | In the demo |
|---|---|
| 3 grey runways, arrows at both ends | 3 parallel runways, usable from both ends |
| Yellow boxes, left of runway 1 and right of runway 2 | Pale run-up areas in the same places |
| Yellow chevron, left of runway 3 | Chevron safety area |
| Yellow lines beyond the runway ends | Approach lights at both ends |
| 8 groups of black and red dots | PAPI lights (Precision Approach Path Indicator) at both ends of every runway. Each lamp turns from red to white at its own angle: 4 red = too low, 2 and 2 = right, 4 white = too high |
| Orange lines with dots | Taxi centrelines and hold points; planes follow exactly these |
| Yellow lines from the buildings | 5 passenger gates, 2 cargo stands |
| Light green shapes | Grass islands between apron and taxiway A |
| 2 boxes with orange circles | Turning circles, where a plane waits if its gate is not free |
| Tilted square and dark square, left | Two aircraft hangars with dark paving to taxiway A. Planes are towed in for maintenance and come out again |
| (not drawn) | Control tower, beside the passenger terminal; radar tower behind the hangars; roads, check-in hall and car parks behind the terminal |

Adjustments: the drawing is straightened. Runways are 2,600 m long and narrower than drawn. Planes are slightly larger than life, so they read well from above without looking wrong up close. The PAPI rows follow the international standard where it differs from the drawing (see "PAPI lights" below). The two turning circles are a little smaller than drawn, so that planes on both sides can pass.

## Traffic in both directions

As at a real airport, **the wind decides the direction**, and all three runways use the same one. A wind button switches it, and it also changes by itself from time to time. Planes already landing or taxiing finish first, then the flow reverses. The windsock turns, and the matching lights come on.

| | Left to right | Right to left |
|---|---|---|
| Runway 1, takeoffs | Enter at the far left, or at one of the next two links | Enter from the far-right taxiway, or the link before it |
| Runway 2, landings | Leave at the far right | Leave at the left curved exit, then taxi B and the second crossing |
| Runway 2, some takeoffs | Centre crossing, taxi B, back along the runway, round the loop, left end | None |
| Runway 3, landings | Angled exit, then the far-right taxiway | Roll to the left end, then taxi C and the centre crossing |
| Runway 3, some takeoffs | Centre crossing, taxi C, left end | Far-right taxiway, right end |
| Apron | In at the right, out at the left | In at the left, out at the right |

- Traffic is one-way in each mode, so planes never meet head-on.
- The loop at the left of runway 2 is the way onto 09C, as the arrow in the drawing shows: planes roll back along the runway, wait on the loop while others land, and take off from the very end. With traffic moving left, long landings turn around there and roll back to an exit, large planes more often than small ones. Four to six planes an hour use it.
- Each runway holds one plane at a time. Planes stop at hold points before crossing a runway.

**Arrival**: approach → flare → touchdown with tyre smoke → braking → exit → taxi, with runway crossings → park → jet bridge docks.
**Departure**: bridge retracts → tug pushback → taxi → hold → line up → takeoff roll → lift off → gear and flaps up → climb out.

## Planes, cameras and controls

- **Planes**: Airbus A321neo, Boeing 737-800, 737 MAX 7, 8 and 9, Boeing 777-300ER, Boeing 787-8, Boeing 767-300ER and 767-300F freighter, in the paint of real airlines. Moving gear, flaps, spoilers, rudder, elevators, fans and lights. My search found no free airliner model with a clear licence and moving gear and flaps. A bought model can replace mine later through the same interface.
- **Cameras** (built in step 5): Auto (a director), Map (straight down), Air (free), Tower, Runway, Gate, Follow, Pilot, Window.
- **Controls** (built in step 5): landing, take-off, hangar, widebody, direction of traffic, aircraft to follow, pause/1×/2×/4×, day/sunset/dusk/night, names. A small card shows flight, phase, speed in knots and height in feet. Photo and film (built in step 6): saved in the Downloads folder.
- **Not included**: flying the plane yourself. Sound was left out at first and added as step 8.

## Technology and performance

**Three.js (WebGL2) + TypeScript + Vite**, opened in Edge. Film export uses Edge's built-in video encoder with the free `mediabunny` library.

- Live target: 1080p at 30 fps or better in every view, with about 200 draw calls and 600k triangles in view. Planes switch to simpler versions far away.
- If a view is too slow, reduce in this order: internal resolution (never below 0.75), glow, grass detail, reflections. Layout, materials and lighting stay.

## Files

| Path | Role |
|---|---|
| `src/sim/layout.ts` | The sketch as data: runways, taxiway network, gates, light positions |
| `src/sim/path.ts` | Smooth curves and speed profiles |
| `src/sim/routes.ts` | Every route in both directions, and the blocks that keep planes apart |
| `src/sim/plane.ts`, `specs.ts`, `papi.ts` | How one plane moves; sizes and speeds; the PAPI lights |
| `src/sim/traffic.ts` | Wind direction, runway locks, crossings, gates, reservations |
| `src/sim/crew.ts`, `tug.ts` | Ground crews, jet bridges and tugs |
| `src/world/*.ts` | Materials, sky and light, ground, markings, buildings, vehicles, signs, countryside, road traffic |
| `src/aircraft/*.ts` | Measurements of each type, plane geometry, liveries, moving parts |
| `src/aircraft/build.worker.ts`, `src/world/photos.worker.ts` | Helpers beside the page: they build and paint the aircraft, and unpack the ground photos |
| `src/view/graphics.ts` | Starts the 3D graphics, and starts them again after a reset of the graphics driver |
| `src/sim/radio.ts`, `phrases.ts`, `callsigns.ts` | Who says what on the radio, and when |
| `src/sound/*.ts` | Engines, tyres, wind, nature, and the player for the radio |
| `scripts/bake-sounds.mjs`, `check-sound.mjs` | Makes the recordings once; writes scenes to sound files to check them |
| `src/aircraft/paint.ts` | Brings the paint to the graphics chip: at once when an aircraft appears, otherwise in thin strips |
| `src/film/recorder.ts`, `studio.ts` | One film frame or photo in full quality; MP4 export; the Photo and Film buttons |
| `src/film/scenes.ts`, `player.ts` | The scenes of the finished film, and playing them frame by frame |
| `src/film/long.ts`, `hand.ts` | The film with sound: its added scenes, what is said on the radio, and the hand that presses the buttons |
| `scripts/film-sound.mjs` | Sound, control panel, mixing, cutting and checking of that film |
| `src/world/heat.ts` | Hot air behind the engines |
| `src/world/flood.ts`, `night.ts`, `smoke.ts`, `trails.ts` | Light of the lamps, lights of towns and cars, tyre smoke and spray, contrails |
| `src/view/director.ts`, `spots.ts`, `cameras.ts` | What the automatic camera shows, where cameras stand, how they move |
| `src/view/*.ts`, `src/ui/*`, `src/main.ts`, `index.html` | Picture, effects, control bar, labels, startup |
| `scripts/fetch-assets.mjs`, `bake-*.mjs` | One-time download, and preparing the photos. Shading is calculated at start-up instead, which takes under a second |
| `scripts/start.mjs` | `npm start`: builds the page if something has changed, and opens it |
| `README.md` | What this is, how to start it, all keys |
| `tests/*.test.ts`, `scripts/check-*.mjs` | Simulation tests; screenshot and frame-rate checks |

Pavement, markings and routes all come from `layout.ts`, so they always match. Existing config files are kept; `package.json` gains `mediabunny`.

## Build order

0. **Save this plan in the workspace** as `PLAN.md` in the project root, **then stop**. Approving this plan starts only this step. Building begins when the user says so. Update `PLAN.md` whenever the plan changes.
1. **Pictures for approval.** Build the layout, real skies and materials, simple buildings, and one detailed plane. Show:
   - the straight-down view beside Nathan's drawing;
   - a low sunset view along a runway;
   - a close-up of the plane;
   - one of these views in two colour versions: closer to the sketch, and closer to real life.

   Views are shown in both live and film quality, with the measured live frame rate and time per film frame. **Stop here until approved.**
2. Simulation with tests, in both directions, using simple planes.
3. All planes and moving parts.
4. Terminal, cargo building, hangars, jet bridges, tower, vehicles, scenery, pre-calculated shading.
5. Cameras, controls, wind, time of day, effects.
6. Film and photo mode, and a finished film showing a landing and a takeoff in each direction.
7. Tuning to the frame-rate target, plus a short `README.md`.

## Verification

- **Against the sketch**: compare the straight-down view with the photo item by item, using the table above.
- **Run together in one call**: type check, production build, and simulation tests split by file.
- **Simulation tests**, for each direction and across wind changes: every flight finishes; never two planes on one runway; no crossing of a runway in use; no overlapping planes; no head-on meetings or gridlock over several simulated hours; no jumps in position or speed; touchdown and lift-off happen on the runway. The simulation runs far faster than real time.
- **Screenshots**: the installed Edge is driven automatically to each key phase, camera and time of day. I look at every image, beside photos of real airports, and fix what looks fake.
- **Frame rate**: visible Edge window on the real graphics chip, about a minute in total. Runs alone, so other work does not distort the numbers.
- **Film**: export a short clip first, check that it plays and has no damaged frames, then render the full film.
- **Final check**: watch an arrival and a departure in each direction, try every control, and confirm no console errors.

I will not commit anything to git unless asked.

---

# Implementation Detail

## A. Positions measured from the sketch

Metres. X runs left to right with 0 at the middle; Z runs top to bottom with 0 on the runway 1 centreline. One sketch unit is about 1.35 m. These go into `layout.ts` and are adjusted once against the photo.

| Lines running left to right | Z | | Runway | Left end / landing threshold | Right landing threshold / end |
|---|---|---|---|---|---|
| Terminal front | −700 | | 1 | −1,273 / −680 | 1,091 / 1,300 |
| Apron taxi lane | −411 | | 2 | −1,327 / −990 | 1,051 / 1,300 |
| Turning circles | −323 | | 3 | −1,300 / −1,003 | 1,091 / 1,300 |
| Taxiway A | −249 | | | | |
| Runway 1, 2, 3 | 0, 431, 943 | | | | |
| Taxiway B, C | 195, 714 | | | | |

| Crossing lines and stands | X |
|---|---|
| Cargo stands | −532, −370 |
| Passenger gates | 61, 216, 350, 471, 613 |
| Turning circles | 74, 354 |
| Apron links: left, middle, right | −748, −330, 815 |
| Taxiway A to runway 1 | −1,259, −869, −519, 718 |
| Centre crossing (all runways), second crossing (runway 1) | 141, 333 |
| Far-right taxiway (all runways) | 1,051 |
| Runway 2 curved exits | −13, −168 |
| Runway 2 loop | −768 to −1,152 |
| Runway 3 angled exit | 620 to 977 |

Braking check: the shortest planned landing (runway 2, right to left, exit at −168) has about 920 m to slow from 70 to 10 m/s. That needs 2.6 m/s², which is firm but realistic. All other landings have more room.

## B. Simulation

Built in step 2. In the code, "right" (left to right) and "left" (right to left) are the two directions; route names start with E and W.

- **Clock**: fixed 1/60 s steps, seeded randomness, no rendering code. The same seed always gives the same flights, so tests and film shots are repeatable.
- **Network**: points and curved links, each link tagged with the wind direction it serves and the section it belongs to. Curves use a minimum turn radius per plane type.
- **Movement**: the nose wheel follows the line and the main wheels trail behind it, so turns look right. Taxi about 10 m/s straight and 5 m/s in turns, with smooth starts and stops.
- **Flight**: 3° descent, flare from about 15 m, nose lowered after touchdown; on takeoff, accelerate, rotate, climb, then retract gear and flaps.
- **No gridlock**: a plane reserves the whole section up to its next hold point before moving. A plane may land only if a gate or turning circle is reserved for it.
- **Wind change**: steady → no new pushbacks or landings → moving planes finish → direction flips → new arrivals, already flying in from the other side, continue. The panel shows "wind changing".

Data passed to the renderer for each plane: position, heading, pitch, roll, speed, phase, and 0–1 values for gear, flaps, spoilers, engine power, steering, wheel compression and lights.

## C. Picture quality, live

- **Light**: sky photo lights and reflects in everything; sun direction is read from the same photo so shadows match it.
- **Shadows**: one 2048 sun shadow map that follows the camera's subject. The sun shadows of all buildings, and the soft shading on the ground around them, are calculated once at start-up and whenever the time of day changes.
- **Ground**: layers drawn in order (grass, paving, stains, tyre marks, paint), which avoids flicker between them. Each material blends close, medium and far detail.
- **Planes**: three detail levels, about 125k, 19k and 3.4k triangles, chosen by size on the screen. Bodies and wings are shaped from cross-sections. Paint, panel lines and windows are drawn into textures 8192 pixels long.
- **Terminal glass**: a shader fakes furnished rooms behind the windows without extra geometry.
- **Final pass**: glow at quarter resolution, then film-style colour and edge smoothing in one step.

## D. Picture quality, film

- Each frame is the average of 32 to 64 renders with tiny shifts in time, lens position, sun position and pixel position. This gives motion blur, depth of field, soft shadows and clean edges together.
- The shutter is open for 1/60 s of every 1/30 s, as in a film camera. Aircraft, camera, fans, wheels and lamps all move during that time.
- Contact shading comes from averaging many directions of the sky. Heat shimmer bends each render before it is added.
- `src/film/scenes.ts` lists the scenes of the finished film: traffic seed, the moment, length, light, and what the camera does. `shots.ts` keeps the still views of step 1.
- Output is 1080p MP4 at 30 frames per second. The finished film is made from saved frames (`.cache/film/`), so it can be stopped, continued and cut again without drawing everything anew.

## E. Steps and when each is done

| Step | Work | Done when |
|---|---|---|
| 0 | Save `PLAN.md` | File is in the project folder. **Stop.** |
| 1 | Download skies and materials; `layout.ts`; ground and markings; one detailed plane; simple buildings; live and film rendering | Pictures, live frame rate and time per film frame are shown. **Stop for approval.** |
| 2 | Network, movement, flight, traffic, wind change | All simulation tests pass in both directions, including several simulated hours |
| 3 | Three plane types, liveries, moving parts, detail levels | Close-ups of each phase look right; frame rate holds with 8 planes |
| 4 | Buildings, jet bridges, tug, vehicles, scenery, shading | Every item in the sketch table is present; frame rate holds |
| 5 | Cameras, control bar, wind, time of day, smoke, contrails, lights | Every control works in every camera and time of day |
| 6 | Photo mode, MP4 export, finished film | Film plays from start to finish with no damaged frames |
| 7 | Tuning, `README.md` | 30 fps or better in every view; full verification passes |

**Status**

| Step | State |
|---|---|
| 0 | Done |
| 1 | Done. Approved with real-life colours |
| 2 | Done. All tests pass; see `review/step2/index.html` |
| 2b | Done. PAPI lights like real ones, at Nathan's request, before step 3; see `review/papi/index.html` |
| 3 | Done; see `review/step3/index.html` |
| 4 | Done and approved; see `review/step4/index.html` |
| 5 | Done; see `review/step5/index.html` |
| 6 | Done and approved; see `review/step6/index.html` |
| 7 | Done; see `review/step7/index.html` |
| 8 | Sound and radio, added later: done, waiting for the user's ears |

Measured in step 1 on this PC (Intel UHD 620, 1920 × 1080, 5 aircraft):

| View | Live | Film quality, per frame |
|---|---|---|
| Close-up | 36 fps | 1.3 s (64 renders) |
| Sunset | 35 fps | 1.3 s (64 renders) |
| Straight down | 33 fps | 0.7 s (32 renders, 1380 × 1080) |
| Aerial | 31 fps | 1.1 s (32 renders) |

- Earlier runs the same day, before the last optimisations, gave 22 to 34 fps. The PC itself also ran slower then, so expect some variation.
- At 1.3 s per frame, a 30-second film takes about 20 minutes to render.
- The aerial view has the least room to spare. Simpler far-away aircraft (step 3) should help it.
- Trees, farmland and hills were brought forward from step 4, because the horizon looked empty without them.
- The runway, taxiway and building positions in section A were adjusted slightly against the photo. `src/sim/layout.ts` holds the final values.

Results of step 2:

- 23 tests pass, including those of the PAPI lights (`npm test`, 30 to 60 seconds). They simulate 30 hours of traffic. A separate one-time run of 48 hours with other random seeds, 939 landings, broke no rule either (after step 2b).
- An independent checker watches every plane: never two planes on a runway, never closer than 8 m, no head-on meetings, no jumps, everybody finishes. All routes stay within 1.5 m of the painted lines.
- A wind change takes about 3 to 14 minutes of simulated time, because planes under way finish first. Planes still far out turn away.
- Live speed with 8 moving planes, 1920 x 1080: follow 33, pilot 38, aerial 31, straight down 32, sunset 36, apron 36 fps (after step 2b).
- `npm start` now shows live traffic, with simple keys (F, P, 1 to 4, A, D, W, T, Space) until the real controls come in step 5. A pilot's view was brought forward from step 5, because it shows the PAPI lights best.

**PAPI lights** (step 2b), built to ICAO Annex 14, Volume I, 5.3.5.24 to 5.3.5.41, 5.2.5.3 and Figure A2-23:

- Four units per row, changing from red to white at 2°25', 2°45', 3°15' and 3°35', within 3 minutes of arc. Beam brightest straight ahead, about a quarter as bright 9° to the side.
- First unit 15 m from the runway edge, then 9 m apart, lamps low on thin legs.
- Rows stand 331 to 505 m past the landing threshold, so that the wheels of the largest planes clear it. Nathan agreed to moving them. Only the row at the right end of runway 3 stands exactly as drawn.
- The standard puts the row on the pilot's left. Two left rows were added, at the left end of runway 2 and the right end of runway 1; the drawn right-hand rows stay. Runway 1 from the left has no room on that side.
- The white aiming stripes, touchdown marks and tyre rubber moved level with the lights.
- Pilots fly by the lamps only: they arrive up to 0.7° off the path, get pushed by gusts, and correct. All red or all white 11 seconds before the threshold means going round.
- Viewer: L sits in the cockpit of the next landing, ↑ and ↓ push the plane off the path, the mouse wheel zooms, and a small display names what the lamps say.
- Not found in the standard, so not claimed: whether the lights are switched off for the direction not in use.

Results of step 3:

- Four real types from one builder (`src/aircraft/airliner.ts`), each described by measurements in `src/aircraft/types.ts`: A321neo, 737-800, 767-300ER and 767-300F. Ten combinations: American, United and Delta fly the first two; United and Delta also the 767-300ER; FedEx and UPS the 767-300F. American retired its last 767 in 2020, so it has none here. Fleets were checked in December 2026.
- The paint schemes (`src/aircraft/livery.ts`) are drawn in code after photographs; no image files are used. Names and logos belong to the airlines, so this is for private use: get permission before publishing the demo.
- Moving parts: flaps, slats, spoilers, ailerons, elevators, rudder, thrust reversers, fans, folding legs with belly doors (none on the 737, as in real life), legs that press in, four-wheel legs on the 767, rolling and steering wheels, wings that bend, beacon and white flashes.
- Hangars: planes stop at the open door, a tug pulls them inside, and pushes them out after maintenance. About one plane in eight goes there; key H sends the next one. The small hangar takes the A321neo and 737 only. With traffic moving right, planes from a hangar leave on runway 1; with traffic moving left they go to a gate. The stretch of taxiway A beside the hangars is used by one plane at a time when it is two-way.
- Tugs also do the pushbacks at every gate and stand (brought forward from step 4).
- Large planes use only the full length of the runways for take-off. The turning circles have a radius of 25 m.
- Live speed with 8 planes: 35 to 55 fps. On a warm or busy PC the picture is drawn at down to 75% of the window size to keep motion smooth (brought forward from step 7); at a fixed 1920 x 1080 the warm PC gave 26 to 38 fps.
- Start-up took about 9 to 10 seconds then, mostly for painting ten aircraft and loading the skies.
- Tests: all 29 pass. Another 40 simulated hours, 762 landings and 90 hangar visits, broke no rule.

Results of step 4:

- **Boeing 787-8** in American's paint, from Boeing's planning document. About 1 aircraft in 30; key B calls it in. Its wings reach over the turning circles, so nobody used those while it was about (since 2026-12-30 only the places beside the circles are kept free). It does not go to the hangars.
- **Jet bridges** swing, stretch and lower themselves to the front door of each type, and draw back before the pushback.
- **Ground crews** (`src/sim/crew.ts`): every gate and cargo stand has its own vehicles and three people. They come once the aircraft has parked and leave before the tug pushes. Places follow Boeing's servicing drawings: 737 (D6-58325-7), 767 and 767 freighter (D6-58328), 787 (D6-58333), all from [Boeing's airport planning page](https://www.boeing.com/commercial/airports/plan-manuals). The A321neo is arranged like the 737; Airbus's own document was not consulted.
- Simplified: one baggage or container train per aircraft, no water, toilet or cleaning vehicles, and the 787 and 767 use no belt loader at the small rear door on the left.
- The same documents showed that the 767's small rear cargo door is on the left. It was painted on the right and has been corrected.
- FedEx loads at stand C1 and UPS at C2, each in front of its own half of the cargo hall.
- Aircraft that have been ready the longest now leave first. Before, one could wait up to 14 minutes. Turnarounds are longer (150 seconds on average instead of 110) so that the crew has time.
- **Buildings**: terminal with walkways, gate numbers and docking displays; check-in hall, raised road and car parks; cargo hall with lorry docks; workshops at the hangars; tower with offices.
- **Airfield**: runway and taxiway signs at every hold line, windsocks that follow the wind, light masts, landing aids, a turning radar, grass blades near a low camera.
- **Countryside** (`src/world/country.ts`): straight roads and fields in the American style, farms, a suburb, warehouses, a lake, a city on the horizon, moving cars, and shadows for trees and houses.
- Live speed with 8 aircraft: 39 to 54 fps with automatic resolution (75 to 100%), measured on the warm PC at 75%. At a fixed 1920 x 1080: 28 to 36 fps. Start-up about 6 seconds.
- Tests: all 40 pass (`npm test`). A crew test checks that no vehicle, trailer or person touches anything, for every type. Another 40 simulated hours with the demo's mix, 667 landings, 69 hangar visits and 70 waits on turning circles, broke no rule.

Results of step 5:

- **Four kinds of light**: day, sunset, dusk and night. The night sky (Poly Haven, CC0) has stars and a full moon; the moon itself is drawn, because the photo shows only a white blob. Sky photos are now fetched when needed, so the start loads one instead of three.
- **Lamps really light things** (`flood.ts`): the light of all masts, street lamps, hangar doors and terminal windows is calculated once at the start and stored in space, so every surface needs one look-up. Aircraft throw soft shadows away from the masts. Landing lights and headlamps light the ground.
- **The camera adapts to dark and bright**, like an eye. This happens entirely on the graphics chip; reading the brightness back made every eighth frame stall.
- **Lights like in real life**: flashers run along the approach lights twice a second ([FAA, AIM 2-1-1](https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap2_section_1.html)); approach lights are on only for the direction in use; red stop bars at every hold line go out when an aircraft is cleared and are seen only from the taxiway ([SKYbrary](https://skybrary.aero/articles/runway-holding-position-lighting-and-marking)). Also lit cabin windows, lamps on the tail logo, towns, moving cars, yards and the city.
- **Effects**: tyre smoke at touchdown, spray on wet runways, thin vapour from the flaps in damp air, and airliners with contrails about 11 km up.
- **Director** (`director.ts`): chooses pictures by what happens. Tests over three hours of traffic: more than 85% of the landings are on the screen when the wheels touch, no picture is shorter than 2.5 seconds or longer than 33.
- **Control bar** in the black and yellow of airport signs; it leaves when the mouse rests. Every button has a key: 1 to 9 cameras, S light, arrows aircraft, A D H B calls, W wind, L next landing, T and Space speed, N names, C bar.
- Checks: all 45 tests pass; every button, key and mouse action works; every camera was checked in every light, 52 combinations.
- Live speed with 8 aircraft and automatic resolution: 30 to 60 fps in the first measurement. In the last one the PC ran on battery with its processor held at about 40%: 27 to 42 fps, and the start took 13 to 27 seconds (the loading part took about 6 seconds earlier the same day). At a fixed 1920 x 1080 on battery at sunset: 19 to 30 fps. To be measured again with the charger connected.

Results of step 6:

- **The finished film** (`review/step6/film.mp4`, 73 seconds, 1080p): one day, four flights. American lands and goes to its gate by day, Delta leaves at sunset, the wind turns, UPS lands at dusk, United leaves at night. So there is a landing and a take-off in each direction.
- **It begins with Nathan's drawing.** The photo of the drawing lies on the ground of the 3D world. The matched points of step 2 bend its lines onto the taxiways; then it fades, and the camera flies down.
- **Moon**: the camera of the last flight stands at the one place from which the aircraft crosses the full moon. A test checks this.
- **Film button** (key R): films what any camera shows, for 5 to 30 seconds, also with the automatic director. It can be stopped early. **Photo button** (key O): 3840 x 2160 pixels. Both use the full film quality and save to the Downloads folder.
- **Heat shimmer** behind running engines, live and on film. The shift is an angle of up to 1.5 thousandths of a radian; nothing in front of the hot air is bent.
- The graphics chip gets its work in small portions. Before, a full-size photo could stop the page.
- Corrected on the way: puddles looked like blocks from the air; people behind the terminal glass looked like bottles; cockpit windows glowed at night, which pilots avoid; a faint sun stood in the dusk sky; lamps mirrored on wet ground were speckled.
- `npm run film` with `sheet`, `still`, `frames`, `cut` and `check` makes the film again (`scripts/render-film.mjs`).
- Rendering: 2,187 pictures of 32 renders each, 0.8 to 1.4 seconds per picture, 43 minutes in all on this PC with the charger connected.
- Checks: every picture of the film was decoded and compared with its frame. None is missing, damaged or in the wrong place; the average difference is 0.9 of 255. No brightness jumps within scenes. All 61 tests pass, 16 of them new. Every button and key works, and all cameras were checked again in all lights.
- Live speed with 8 aircraft, automatic resolution and the charger connected: 40 to 60 fps by day, 31 to 57 at sunset, 33 to 55 at night. The gate is the slowest view.

Results of step 7:

- **Start**: `npm start` opens a ready-built version. A picture from the film is there at once; the airport is live after 4 to 5 seconds instead of 6.5, and after about 7 instead of 12 the very first time (measured in turn on this PC, new browser each time). Helpers build the aircraft and unpack the photos beside the page, the shaders are compiled early and side by side, and aircraft that are not needed yet get their paint later.
- **Speed**, with 8 aircraft and automatic resolution: 41 to 60 fps by day, 39 to 60 at sunset, 42 to 60 at night, so every view is well above the 30 fps of the plan. The gate at sunset went from 31 to 39. The tower gained most: the graphics chip needs half the time.
- Where the time went: things hidden behind the terminal were worked out first and then covered; parked cars and ground crews outside the picture were drawn, twice with their shadows; every pixel of the ground looked through all aircraft; near aircraft were mirrored in full detail; the colour formula ran for every pixel and is now a table.
- **Sharper**: this screen has 125% scaling, and the demo did not use all its pixels. Views that run fast enough now do (runway, tower, window, sometimes the cockpit).
- Checked with pictures of the same moments before and after, in all lights: the average difference is about 0.5 of 255. A first set showed only parked aircraft, because the script had left out the traffic direction; it was repeated with moving traffic and landing lights.
- Corrected on the way, all old mistakes: on busy roads some cars were not drawn, only their lamps; the red lamps of cars were inside the car, and near cars had one lamp instead of two; the headlamps and the roof lamp of the tugs were slightly out of place.
- Three moments of the finished film were drawn again and match it, so the film did not have to be made anew.
- Watched from start to end: an arrival and a departure in each direction.
- Checks: all 61 tests pass; every button and key works; all cameras in all lights; photo and film buttons; no errors in the browser.

After step 7 (2026-12-25):

- **Stuck on "Starting"**, seen in Chrome after more than an hour: Windows had reset the graphics driver (LiveKernelEvent 141). The page started again, but Chrome refuses 3D for up to two minutes after such a loss, and the page did not notice. Now it says so, waits, and goes on by itself; after three resets in ten minutes it stops with a message (`src/view/graphics.ts`). Any other failure at the start is shown as well.
- Checked in Chrome by crashing the graphics part of a separate test browser: one crash, two crashes with the real two-minute wait, three resets, a missing file. All 61 tests, every button, photo and film, and all cameras in all lights also pass in Chrome (`BROWSER=chrome` before a check script). Speed at sunset in Chrome: 35 to 60 fps.
- Memory during four minutes at four times the speed: level at about 2.3 GB, so nothing piles up.

Step 8, sound and radio (2026-12-25), asked for by the user:

- **The radio tells the truth.** `src/sim/radio.ts` listens to the traffic simulation and works out each sentence at the moment it is spoken: check-in, landing and take-off clearances, exits, "hold short", crossings, pushback, taxi routes with the letters on the signs, go-arounds, runway changes. One conversation at a time; clearances first, and what has become too late is left out. Wording as in the United States (FAA order 7110.65), with "heavy" for the 767 and 787.
- **Voices**: tower, ground and eight pilots; every flight keeps its voice. 1,049 short recordings were made once on this PC with the free voice model Kokoro, so no internet is needed. They sound like a radio only while they are played.
- **Flight numbers** come from lists now, look like real ones, and leave out flights with a well-known accident.
- **Engines are worked out live** from power, speed, direction and distance: exhaust, fan whine (real speed and number of blades of each type), the buzz at full power, reverse thrust, the falling pitch when an aircraft passes, tyres, and the small engine that supplies power at the gate.
- **Also**: tyres touching down, landing gear, tugs and trucks with reversing beep, the bell of the jet bridge, wind, birds by day, crickets by night, the cabin and cockpit from inside, height calls ("fifty, forty, thirty"), "V1, rotate".
- Buttons Sound (`M`) and Radio (`V`), and the spoken words as subtitles. Browsers allow sound only after the first click, so the page asks for one.
- **Choppy sound**, noticed by the user and corrected: the browser had only 10 ms of sound in reserve, so there were up to 101 gaps in 30 seconds in views that are hard to draw. Now it has 60 ms, only the four loudest aircraft are worked out, and silent engines cost nothing. No gaps in any view since, even with three of the four processor cores busy. `npm run check:live -- speed` counts the gaps.

The loop beside runway 09C (2026-12-26), noticed by the user: nobody used it. With traffic moving right no route led there at all; with traffic moving left only 5 of 132 landings did, and never a large plane. The page starts with traffic moving right, so 7 of 10 simulated viewers saw nobody there within an hour.

- **New take-off route** `E2-off` for small and large passenger planes: taxiways A, M and B, back along the runway, round the loop, off from 09C. It has its own words on the radio ("back-taxi runway niner center, right at Lima").
- **New hold line**, with signs and red stop bar, where taxiway B meets the runway, because planes enter there now. The drawing has none at this place.
- The finished film keeps exactly the flights it was made with (`loopEvery: 0`).
- `tests/loop.test.ts` checks both directions as the viewer gets them, from the moment the page opens. In ten simulated visits the first plane came to the loop after 6 to 10 minutes. Another 30 simulated hours, 593 landings and 147 trips to the loop, broke no rule.
- **A called 787 comes sooner**: other landings used to take the places it was waiting for. With traffic moving left the typical wait went from 11 to 10 minutes; the longest of 60 tries, in both directions, was 14.
- All 70 tests pass, every button works in Chrome, 41 to 60 fps by day, no gaps in the sound.
- The same count showed three other drawn pieces that nobody uses: the angled exit from runway 1 (N), taxiway B to the right of the second crossing with its link to runway 1 (P), and the first curved exit from runway 2.

The end of the tail (2026-12-27), noticed by the user: the exhaust of the small engine in the tail (APU) is completely flush on a real 737-800. The models had a dark plug there that stuck out 12 cm.

- **737-800**: the tail now ends in a slanted face, as on the photographs. The oval exhaust is a real opening in a steel plate, flush with the skin; above it the smaller inlet for cooling air, and the white lamp on the very tip.
- **The other types** had the same plug. The A321neo now ends short and blunt with a metal collar, the 767 in a small metal tip, the 787 in a long metal cone with a round pipe. All of them are open.
- **The rear body** of the A321neo, 737 and 767 was too slim: the underside lay about half a metre too high, on the 767 up to 1 m. The curves now follow photographs, corrected for the angle of the camera; two different photos of the 737 agree within about 10 cm. The 787, built from Boeing's drawing, was right.
- Photographs used for measuring only, from Wikimedia Commons: "Boeing 737-800 Tail from Below", Delta N3756 (737-800), N507DZ (A321neo), N176DN (767-300ER), American N812AA (787-8), "787 - Flickr - Beige Alert (4)"; and a Sunwing 737-800 shown at thewindowflyer.
- `tests/tail.test.ts` checks that nothing sticks out. The 737 MAX has a different, longer tail cone; it is not in the demo.
- The finished film still shows the old tails.

The 737 MAX family (2026-12-27), asked for by Nathan:

- **MAX 7, MAX 8 and MAX 9**, measured from Boeing's airport planning document D6-38A004, revision K (July 2025): 35.56, 39.47 and 42.11 m long. `tests/max.test.ts` compares the models with Boeing's figures.
- What makes a MAX different from the 737-800: the longer tail cone with a metal end, larger engines further forward with a saw-tooth edge, and wing tips with one blade up and one down.
- **Who flies them**: MAX 8 American, United and Southwest; MAX 9 United; MAX 7 only Southwest. The FAA certified the MAX 7 on 3 August 2026, and Southwest received the first one, N7203U, on 15 December; passenger flights begin in 2027. Delta gets its first MAX (the 10) in 2027 and has none here.
- **Southwest is new at the airport**, in its paint of 2014, with coloured wing tips and "Southwest♥com" on the engines, 11 flight numbers of its own, and its name on the radio. Photographs of N7201S (MAX 7), N8989L and N8709Q (MAX 8), N343RY (American), N27366 and N27539 (United) were used for measuring only.
- All three stand at the gates or are on their way when the page opens. Key `X` calls the 7, the 8 and the 9 in turn.
- Corrected on the way: the low ridge in front of the fin of the 737-800 began 2.4 m too far forward; American's registration ran into the red stripe.
- The finished film keeps the fleet it was made with.
- Checks: all 81 tests, 18 more simulated hours without a broken rule, every button in Chrome, no gaps in the sound. Old and new version measured in turn on a busy PC on battery: same picture speed, the start takes about one second longer, and memory grows by 0.3 GB.
- `npm test` now runs at low priority with longer time limits, so it neither disturbs whoever watches the airport nor fails only because the PC is busy.

Scenarios (2026-12-28), asked for by the user, with the button "Scenario" (key `E`):

- **Go-around**: a landing follows the one ahead 42 seconds later, much too close. The runway is not free 12 seconds before the threshold, so the tower sends it around. It climbs to 1,500 feet, flies a circuit and lands at the second try. Until now an aircraft that went around flew away; now every one comes back, also when the viewer has pushed it off its path.
- **Bird strike**: 15 Canada geese cross the way of an aircraft 72 m above the ground. The take-off is worked out ahead, so that they are at the engine at the right moment. Bangs, flames, soot; the pilots call "Mayday" and come back with one engine: gentle climb, less flap, rudder against the pull. New landing routes `E1` and `W1` on runway 1, which is nearest to the terminal and otherwise for take-offs only.
- **Fire station and three fire trucks**, not in the sketch, but every airport with airliners has them. The colour is the yellow-green the FAA asks for. They cross taxiway A only when it is theirs, wait beside the runway, look at the engine, and drive back along the runway to look for parts.
- **Rush hour**: up to 12 aircraft instead of 8, landings closer together, in waves as at large airports: first the gates fill, then everybody leaves at nearly the same time.
- The stage is set by letting some minutes of the airport's time pass at once behind the old picture. "Skip ahead" in the same menu goes to the next important moment. The automatic camera knows which moments matter.
- 155 new recordings for the radio, 1,219 in all.
- `tests/scenario.test.ts` plays 14 of the two events and two rush hours with the independent referee of the other tests, in both directions, and checks that the trucks keep clear of everybody.

Ground crew station (2026-12-29), asked for by the user:

- **Between cargo hall and terminal**, in front of the tower: a hall for vehicles with four doors, rooms for the crews with a roof over the pavement, and the waiting equipment in marked places on the apron: baggage trains, belt and container loaders, stairs, power units.
- **It is used.** Eight vans wait there in a row. When an aircraft is about to land, a team of three gets into the first one, drives to the stand and walks to its places; when the aircraft has left, they drive back. Everybody on the road in front of the buildings gives way and keeps a distance; the few others there are part of the simulation now as well.
- Camera "Crew" (key `0`), and the automatic camera shows teams that set out.
- `tests/yard.test.ts`: in six simulated hours all 106 aircraft were met by their team on time; no van came closer than 1.8 m to another one, or near a moving aircraft.
- The first film shows neither of the two stations; the film with sound shows both.
- Checks of scenarios and station together: all 94 tests, every button and key in Chrome, no gaps in the sound. Picture speed with the charger connected: 39 to 60 fps in ordinary traffic, 35 to 50 fps in the rush hour.
- Two airports open at once need more memory than this PC can give when other programs are open; Windows then ends one of the pages. One is no problem.
- Pictures: `review/crew`, `review/scenarios`.

One engine pushes on one side only (2026-12-30), pointed out by the user:

- **Until now** an aircraft with a dead engine flew on as if on rails; only the rudder and a slight lean showed that something was wrong.
- **Now the nose swings towards the dead engine**, about 5 degrees within 2.5 seconds, the wing on that side tends to drop, and the aircraft drifts about 7 m to that side. After about a second the pilots react: rudder towards the good engine, a lean of 2 to 3 degrees to the same side, and back to the middle.
- Worked out in `src/sim/plane.ts` from about the figures of a 737: thrust, its distance from the middle, the fin, and how hard the aircraft is to turn. More thrust or less speed needs more rudder, so the rudder follows the engine on the whole way back. Nobody at the controls would mean 10 degrees aside, more than 45 degrees of lean, and a turn away from the runway.
- `tests/engine.test.ts` measures six or more bird strikes from outside, with the left and the right engine and in both directions: the swing, the drift, straight flight afterwards, and a landing on the middle of the runway.
- The film with sound still shows the bird strike as it was before; the first film has none.

More widebodies: the 777 and Cathay Pacific (2026-12-30), asked for by the user:

- **Boeing 777-300ER**, 73.86 m long with a span of 64.80 m, the largest aircraft here. Measured from Boeing's airport planning document D6-58329-2, revision G (December 2024); the outlines of body, wing and tail were traced on its drawing. Six wheels on each main leg, which hang with the front ones up, so the rear ones touch the runway first; engines 3.96 m wide with 22 blades; swept-back wing tips.
- **The tail** ends in an upright edge like a blade, and the exhaust of the small engine (APU) is a rounded notch in its left side only, as on the photographs. The right side is closed.
- **Who flies it**: Cathay Pacific, which flies it to Los Angeles and San Francisco; United; and now and then American. Delta retired its last 777 in 2020.
- **Cathay Pacific** in its paint of 2015: white above, a pale grey-green band, the brushwing on nose and tail, and the house flag of Swire. Six flight numbers, "Cathay ... heavy" on the radio, 24 new recordings, 1,243 in all. A Cathay 777 stands at a gate when the page opens.
- **More widebodies at once.** Until now only one 787 could be at the airport, and nobody used the turning circles meanwhile. Now a 777 or 787 keeps only the places beside a circle free while it passes, as a controller would do. In twelve simulated hours two or more were here for a third of the time, and the circles were used about as often as before.
- **Wider corners.** The wheels of a 777 cut corners so much that they ran up to 4.7 m over the grass in the tightest ones. The insides of ten corners are paved a little wider now, as at real airports. The sketch does not show this.
- The button "787" is called "Widebody" now (key `B`): Cathay Pacific's 777, American's 787, United's 777 and American's 777 in turn, first those that are not here.
- Corrected on the way: the topmost 40 cm of the 787's fin were missing.
- `tests/b777.test.ts` compares the model with Boeing's figures and checks the notch, the calls and, in five simulated hours, that the wheels stay on the pavement in every corner.
- Both films keep the aircraft they were made with.
- Photographs used for measuring only, from Wikimedia Commons: Cathay Pacific B-KQU, B-KQI, B-KQL, B-KPP, B-KPZ and B-KPW, United N2749U, American N736AT.
- **No tail strike**: the tail of a 777 reaches far back, so at take-off the nose goes on up only when the wheels are clear of the runway. The smallest gap is 44 cm; it was 23.
- **In numbers**, 24 simulated hours in each direction, before and after: widebodies were 10 to 20 % of all passenger landings, now about 31 % (traffic to the left). A Cathay 777 lands about once an hour; `B` calls one.
- Aircraft too large for the hangars no longer use up their turns there, so the hangars stay nearly as busy as before.
- Checks: all 111 tests, every button and key in Chrome, no gaps in the sound, 36 to 51 fps by day. The start takes about one second longer, because three more aircraft are painted.
- Pictures: `review/gallery/cathay-landing.jpg`, `review/gallery/cathay-gate.jpg`.

Film with sound (2026-12-29), asked for by the user:

- **`review/film/airport.mp4`**, 2 minutes 18 seconds, 1080p with stereo sound, 90 MB. It is on the PC of the airport only and not in the repository, because it would stay in its history for ever. The first film stays as it is; its scenes come in the same order, and nine new ones lie between them.
- **New scenes**: the cameras Air, Tower and Crew (a team sets out from its station); a called 737 MAX 7 lands; the scenario menu; bird strike, fire trucks, fire crew; the light changes from day to sunset; the wind turns on the map; the rush hour at four times the speed. The view from the cockpit was made anew: the card shows the PAPI lamps while the pilot flies too low and corrects it.
- **The control panel is the real one.** The page runs as it does for a viewer, only that every picture is asked for and time stands still in between. A hand presses the real buttons, and the airport reacts. The panel is kept as pictures without background and laid over the frames.
- **Sound**: worked out for the camera of every scene with the code of the live airport, in step with the pictures. The radio is what the simulation really says about these flights, some of it shortened; the words stand below the picture. The airport steps back while somebody speaks, so that each voice is 10 dB louder.
- The old scenes were drawn again because of the new tails and the two stations; `window` and `dusk-landing` show neither, so their frames were kept.
- `tests/long.test.ts` checks cameras, order, the PAPI lights and the places of all scenes.
- The line at the top right of the live airport has a soft dark background now, like the card on the left; over light concrete it was hard to read.
- Checks: every picture of the film was decoded and compared with what it was made from. None is missing, damaged or in the wrong place. The sound is the same as the mix, without a gap or a click, and in time to the thousandth of a second.

### Making the films

| Command | What it does |
|---|---|
| `npm run film -- frames` | Draws every picture of the first film, in about 45 minutes; `npm run film -- cut` joins them |
| `npm run film -- frames --long` | Draws the pictures of the film with sound, in about 80 minutes. A scene that is finished is not drawn again |
| `npm run film:sound -- radio`, `sound`, `panel`, `mix`, `cut`, `check` | After that, one after the other: the voices, the sound of each scene, the control panel, the mix, the finished film, and its check |

Ideas that were left out on purpose: flying the aircraft yourself. The Film button makes films without sound.

After each step I update `PLAN.md` and show pictures of the result.

## F. Risks

| Risk | What we do |
|---|---|
| Live view too slow on this chip | Measured in step 1, before most of the work; then the reduction order above |
| Planes built in code do not look real enough | Judged from the close-up in step 1; the alternative is buying a model |
| Film frames take too long | Measured in step 1; use fewer renders per frame or a shorter film |
| Planes block each other | Section reservations, plus long tests in both directions |
| Damaged video frames (reported by some three.js users) | Check a short clip first; PNG frames as the fallback |
| A downloaded material looks wrong | Several candidates are compared in step 1; all are CC0 |
