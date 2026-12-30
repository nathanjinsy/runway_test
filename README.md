# Airport

A living 3D airport in the browser, built from a drawing by Nathan. Aircraft of real airlines land, taxi to their gates, are unloaded, and take off again, in either direction, by day and by night. You hear the engines and the voices on the radio, sit in the cockpit, follow the PAPI lights down to the runway, or call a bird strike and watch the fire trucks drive out.

![A Delta Boeing 767 takes off at sunset](review/step6/poster.jpg)

| The drawing | The airport |
|---|---|
| ![Nathan's coloured pencil drawing](reference/sketch.jpg) | ![The airport from the air](review/step6/map-4.jpg) |

**[Watch the film](review/step6/film.mp4)** (73 seconds, 48 MB, without sound): it begins with the drawing and follows four flights through one day. If GitHub does not play it, download it with the button at the top right of that page.

| | |
|---|---|
| ![A van with a ground crew sets out; below it the control bar with cameras, light, wind and scenarios](review/gallery/control-panel.jpg) | ![The runway at dusk from the cockpit, with four red PAPI lamps on each side](review/gallery/papi.jpg) |
| The control bar, and a ground crew on its way to a gate | Too low: all PAPI lamps are red, so the pilot pulls up with `↑` |
| ![Geese fly past a United 737 with flames behind its engine](review/scenarios/bird-strike.jpg) | ![Two yellow-green fire trucks beside the United 737, and two firefighters at its engine](review/scenarios/fire-crew.jpg) |
| Bird strike just after take-off | Back on the ground, the fire crew looks at the engine |
| ![A row of white vans in front of the ground crew station, with the tower behind it](review/crew/station.jpg) | ![A blue Southwest 737 touches down with smoke at its wheels](review/gallery/max-7.jpg) |
| The ground crew station below the tower | A Boeing 737 MAX 7 of Southwest touches down |
| ![A white and pale green Cathay Pacific 777 just above the runway, the rear wheels of its six-wheel legs lowest](review/gallery/cathay-landing.jpg) | ![The Cathay Pacific 777 at gate 3 with a jet bridge, a fuel truck and a container loader](review/gallery/cathay-gate.jpg) |
| Cathay Pacific's Boeing 777-300ER, the longest aircraft here, a moment before touchdown | At the gate, with fuel truck and container loader |

## Start it

You need:

- [Node.js](https://nodejs.org) 22.12 or newer, and Edge or Chrome. It was made and tested on Windows with both.
- A PC with about 4 GB of free memory. Open the airport in one window only; two of them can be too much. It was made on a laptop with 16 GB and simple built-in graphics (Intel UHD 620), and runs there with 35 to 60 pictures per second.

Get the project with [Git](https://git-scm.com), or with the green button "Code" and "Download ZIP" at the top of this page. It is large, more than 200 MB, because of its film, pictures and voices. Then start it in its folder:

```
git clone https://github.com/nathanjinsy/runway_test.git
cd runway_test
npm install
npm start
```

`git clone` and `npm install` are needed only the first time. The airport opens in the browser and is alive after five to ten seconds; the very first start takes a little longer. Keep the window with `npm start` open while you watch. It needs no internet connection.

If the graphics driver of the PC is reset while you watch, the airport starts again by itself. Sometimes the browser allows 3D again only after two minutes; the start screen then says so. If this happens often, a newer graphics driver may help.

## What you can do

The camera finds good views by itself. Move the mouse to see the control bar. Click once, and you hear the airport too.

| | Keys |
|---|---|
| Cameras: Auto, Map, Air, Tower, Runway, Gate, Follow, Pilot, Window, Crew | `1` to `9`, `0` |
| Previous or next aircraft | `←` `→`, or click on an aircraft |
| Follow the next aircraft, sit in the pilot's seat | `F`, `P` |
| Turn and zoom the camera | Drag, mouse wheel |
| Sit in the cockpit of the next landing | `L` |
| Fly a little higher or lower there, and watch the PAPI lights | `↑` `↓` |
| Call a landing, a take-off, a visit to the hangar | `A` `D` `H` |
| Call a widebody: Cathay Pacific's 777, American's 787, United's 777 and American's 777 in turn | `B` |
| Call a 737 MAX: the 7, the 8 and the 9 in turn | `X` |
| Scenario: a go-around, a bird strike, or the rush hour | `E` |
| Turn the wind, and with it the direction of all traffic | `W` |
| Day, sunset, dusk, night | `S` |
| Speed, pause | `T`, `Space` |
| Take a large photo, make a film (saved in Downloads) | `O`, `R` |
| Sound, radio | `M`, `V` |
| Names of the aircraft, hide the bar | `N`, `C` |
| Close a menu or a question | `Esc` |

## What is real

- **Aircraft**: Airbus A321neo and Boeing 737-800, 737 MAX 7, 8 and 9, 767, 777-300ER and 787-8 of American, United, Delta, Southwest, Cathay Pacific, FedEx and UPS, each with types it really has. Cathay Pacific, the flag carrier of Hong Kong, flies the 777-300ER to Los Angeles and San Francisco. The 737 MAX 7 is brand new: Southwest received the first one, N7203U, on 15 December 2026 and starts flying it in 2027.
- **Lights**: the PAPI lights beside the runways show white and red as in real life, and landing aircraft follow them. Stop bars, taxiway and approach lights work too.
- **Rules**: only one aircraft at a time on a runway, and aircraft wait at the hold lines. The wind decides which way everybody lands and takes off.
- **Radio**: tower, ground and pilots talk as in the United States, and everything they say is what the aircraft really do. The large 767, 777 and 787 are called "heavy". The words are shown on the screen.
- **Sound**: each engine type has its own whine, from its real fan speed and number of blades. In the cockpit you hear the heights called out before landing, and "V1" and "Rotate" before take-off.
- **On the ground**: tugs, fuel trucks, baggage belts, loaders and jet bridges come and go in the right order. The teams come from the ground crew station below the tower: a van takes them to the stand before the aircraft arrives, and back when it has left.
- **Emergencies**: after a bird strike only one engine pushes, so the nose swings towards the dead one until the pilots hold against it with the rudder. They call "Mayday", fly a circuit at 1,500 feet with one engine and land on the runway nearest the terminal. Three yellow-green fire trucks wait beside it, look at the engine, and check the runway on their way home. Whoever has to go around flies a circuit too and lands at the second try.

The airport itself, the flight numbers and the voices are made up.

## How it is made

[Three.js](https://threejs.org), TypeScript and [Vite](https://vite.dev). Aircraft, buildings and vehicles are built by code; there are no bought models. [PLAN.md](PLAN.md) tells the whole story, step by step.

| Folder | What is in it |
|---|---|
| `src/sim` | The layout of the drawing, routes, flights, traffic rules, ground crews, fire trucks, scenarios |
| `src/aircraft` | Shapes and paint of the aircraft |
| `src/world` | Ground, sky, light, buildings, vehicles, countryside |
| `src/view`, `src/ui` | Cameras, picture quality, control bar |
| `src/sound` | Engines, tyres, wind, radio |
| `src/film` | Photos and films; [PLAN.md](PLAN.md#making-the-films) says how the films are made |
| `tests`, `scripts` | Tests, checks, and the preparation of photos and film |

| Command | What it does |
|---|---|
| `npm test` | Runs all 111 tests, in three to four minutes |
| `npm run dev` | For changing the code: the page follows every change |
| `npm run check:live -- controls` | Presses every button in a real browser. Also: `studio`, `cameras`, `speed` |
| `npm run check:sound` | Writes what can be heard in several scenes to sound files, and draws them |

## Sources

Skies, ground materials and trees come from [Poly Haven](https://polyhaven.com) and are free for any use (CC0); [the list](public/assets/SOURCES.md) names them all. Birds and crickets were recorded by [BigSoundBank](https://bigsoundbank.com) (CC0). The voices were made with the free voice model [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). Engines, tyres and wind are worked out live. Videos are written with [Mediabunny](https://mediabunny.dev) (MPL-2.0).

The names and logos of the airlines belong to the airlines. This is a hobby project and has no connection with them.
