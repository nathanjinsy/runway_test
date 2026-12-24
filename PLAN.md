# 3D Airport Demo, Based on Nathan's Sketch

## Context

We want a **stunning, close-to-real** 3D airport where planes arrive (land, taxi, park) and depart (push back, taxi, take off). Nathan drew the airport by hand, and the demo follows that layout. Nathan also wants planes to **take off and land in either direction**.

Decisions so far:
- **Realism comes first.** Real-looking materials, light, sky and planes. The earlier pencil-stroke ground is dropped.
- **Sketch layout, sketch-inspired colours**: green grass, grey runways, warm pale-yellow concrete taxiways, orange taxi lines.
- **Runs on this PC only** (Intel UHD 620 graphics).
- **Watch + controls**: traffic runs by itself; the viewer triggers flights, switches cameras, and changes speed, wind and time of day.
- **Planes built in code**, now at much higher detail.
- **Pictures first**: nothing beyond the first pictures is built until they are approved.

Already in the folder: project config files, empty source folders, installed packages. No demo code yet.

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
| 8 groups of black and red dots | Landing-guidance lights (white and red), at both ends of every runway |
| Orange lines with dots | Taxi centrelines and hold points; planes follow exactly these |
| Yellow lines from the buildings | 5 passenger gates, 2 cargo stands |
| Light green shapes | Grass islands between apron and taxiway A |
| 2 boxes with orange circles | Turning circles, where a plane waits if its gate is not free |
| Tilted square and dark square, left | Two aircraft hangars with dark paving to taxiway A |
| (not drawn) | Control tower, beside the passenger terminal |

Adjustments: the drawing is straightened. Runways are 2,600 m long and narrower than drawn. Planes are slightly larger than life, so they read well from above without looking wrong up close.

## Traffic in both directions

As at a real airport, **the wind decides the direction**, and all three runways use the same one. A wind button switches it, and it also changes by itself from time to time. Planes already landing or taxiing finish first, then the flow reverses. The windsock turns, and the matching lights come on.

| | Left to right | Right to left |
|---|---|---|
| Runway 1, takeoffs | Enter at the far left | Enter from the far-right taxiway |
| Runway 2, landings | Leave at the far right | Leave at the middle curved exit, then taxi B and the centre crossing |
| Runway 3, landings | Angled exit, then the far-right taxiway | Roll to the left end, then taxi C and the centre crossing |
| Runway 3, some takeoffs | Centre crossing, taxi C, left end | Far-right taxiway, right end |
| Apron | In at the right, out at the left | In at the left, out at the right |

- Traffic is one-way in each mode, so planes never meet head-on.
- The loop at the left of runway 2 is used by some long landings from the right: the plane turns around there and rolls back to an exit.
- Each runway holds one plane at a time. Planes stop at hold points before crossing a runway.

**Arrival**: approach → flare → touchdown with tyre smoke → braking → exit → taxi, with runway crossings → park → jet bridge docks.
**Departure**: bridge retracts → tug pushback → taxi → hold → line up → takeoff roll → lift off → gear and flaps up → climb out.

## Planes, cameras and controls

- **Planes**: passenger narrowbody, passenger widebody, and a windowless cargo version, in fictional liveries. Moving gear, flaps, spoilers, rudder, elevators, fans and lights. My search found no free airliner model with a clear licence and moving gear and flaps. A bought model can replace mine later through the same interface.
- **Cameras**: sketch view (straight down), auto director, tower, chase, cockpit, wing window, runway side, gate, free orbit.
- **Controls**: trigger arrival/departure, wind direction, plane to follow, pause/1×/2×/4×, day/sunset/night, take a photo, record a film. A small panel shows flight, phase, speed and altitude.
- **Not included**: sound, flying the plane yourself, real airline branding.

## Technology and performance

**Three.js (WebGL2) + TypeScript + Vite**, opened in Edge. Film export uses Edge's built-in video encoder with the free `mediabunny` library.

- Live target: 1080p at 30 fps or better in every view, with about 200 draw calls and 600k triangles in view. Planes switch to simpler versions far away.
- If a view is too slow, reduce in this order: internal resolution (never below 0.75), glow, grass detail, reflections. Layout, materials and lighting stay.

## Files

| Path | Role |
|---|---|
| `src/sim/layout.ts` | The sketch as data: runways, taxiway network, gates, light positions |
| `src/sim/path.ts` | Routes through the network, smooth curves, speed profiles |
| `src/sim/flight.ts` | Arrival and departure phases, for either direction |
| `src/sim/traffic.ts` | Wind direction, runway locks, crossings, gates, reservations |
| `src/world/*.ts` | Materials, sky and light, ground, markings, buildings, vehicles |
| `src/aircraft/*.ts` | Plane geometry, liveries, moving parts |
| `src/film/*.ts` | High-quality frame rendering, photo and MP4 export |
| `src/view/*.ts`, `src/ui/*`, `src/main.ts`, `index.html` | Cameras, effects, controls, startup |
| `scripts/fetch-assets.mjs`, `scripts/bake-light.mjs` | One-time download; pre-calculated shading |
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

- **Clock**: fixed 1/60 s steps, seeded randomness, no rendering code. The same seed always gives the same flights, so tests and film shots are repeatable.
- **Network**: points and curved links, each link tagged with the wind direction it serves and the section it belongs to. Curves use a minimum turn radius per plane type.
- **Movement**: the nose wheel follows the line and the main wheels trail behind it, so turns look right. Taxi about 10 m/s straight and 5 m/s in turns, with smooth starts and stops.
- **Flight**: 3° descent, flare from about 15 m, nose lowered after touchdown; on takeoff, accelerate, rotate, climb, then retract gear and flaps.
- **No gridlock**: a plane reserves the whole section up to its next hold point before moving. A plane may land only if a gate or turning circle is reserved for it.
- **Wind change**: steady → no new pushbacks or landings → moving planes finish → direction flips → new arrivals, already flying in from the other side, continue. The panel shows "wind changing".

Data passed to the renderer for each plane: position, heading, pitch, roll, speed, phase, and 0–1 values for gear, flaps, spoilers, engine power, steering, wheel compression and lights.

## C. Picture quality, live

- **Light**: sky photo lights and reflects in everything; sun direction is read from the same photo so shadows match it.
- **Shadows**: one 2048 sun shadow map that follows the camera's subject. Shading under buildings and in corners is pre-calculated by `bake-light.mjs`, split across processor cores.
- **Ground**: layers drawn in order (grass, paving, stains, tyre marks, paint), which avoids flicker between them. Each material blends close, medium and far detail.
- **Planes**: three detail levels, about 60k, 12k and 2.5k triangles. Bodies and wings are shaped from cross-sections. Paint, panel lines and windows are drawn into 4096-pixel textures.
- **Terminal glass**: a shader fakes furnished rooms behind the windows without extra geometry.
- **Final pass**: glow at quarter resolution, then film-style colour and edge smoothing in one step.

## D. Picture quality, film

- Each frame is the average of 32 to 64 renders with tiny shifts in time, lens position, sun position and pixel position. This gives motion blur, depth of field, soft shadows and clean edges together.
- Contact shading and heat shimmer are added on top.
- `src/film/shots.ts` lists the shots: camera, seed, start time, length, time of day.
- Output is 1080p MP4 at 30 frames per second. If the video encoder fails, frames are saved as PNG files.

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
| 1 | Pictures ready for review in `review/step1/index.html`. **Waiting for approval.** |
| 2 to 7 | Not started |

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
