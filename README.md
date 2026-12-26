# Airport

A living 3D airport in the browser, built from a drawing by Nathan. Aircraft land, taxi to their gates, are unloaded, and take off again, in either direction, by day and by night.

![A Delta Boeing 767 takes off at sunset](review/step6/poster.jpg)

| The drawing | The airport |
|---|---|
| ![Nathan's coloured pencil drawing](reference/sketch.jpg) | ![The airport from the air](review/step6/map-4.jpg) |

**[Watch the film](review/step6/film.mp4)** (73 seconds, 48 MB): it begins with the drawing and follows four flights through one day.

## Start it

You need [Node.js](https://nodejs.org) 22.12 or newer and Edge or Chrome. It was made and tested on Windows with both.

```
npm install
npm start
```

`npm install` is needed only the first time. The airport opens in the browser and is alive after about five seconds; the very first start takes a little longer. Keep the window with `npm start` open while you watch. It needs no internet connection.

If the graphics driver of the PC is reset while you watch, the airport starts again by itself. Sometimes the browser allows 3D again only after two minutes; the start screen then says so. If this happens often, a newer graphics driver may help.

## What you can do

The camera finds good views by itself. Move the mouse to see the control bar. Click once, and you hear the airport too.

| | Keys |
|---|---|
| Cameras: Auto, Map, Air, Tower, Runway, Gate, Follow, Pilot, Window | `1` to `9` |
| Previous or next aircraft | `←` `→`, or click on an aircraft |
| Turn and zoom the camera | Drag, mouse wheel |
| Sit in the cockpit of the next landing | `L` |
| Fly a little higher or lower there, and watch the PAPI lights | `↑` `↓` |
| Call a landing, a take-off, a visit to the hangar, the Boeing 787 | `A` `D` `H` `B` |
| Turn the wind, and with it the direction of all traffic | `W` |
| Day, sunset, dusk, night | `S` |
| Speed, pause | `T`, `Space` |
| Take a large photo, make a film (saved in Downloads) | `O`, `R` |
| Sound, radio | `M`, `V` |
| Names of the aircraft, hide the bar | `N`, `C` |

## What is real

- **Aircraft**: Airbus A321neo and Boeing 737-800, 767 and 787-8 of American, United, Delta, FedEx and UPS, each with types it really flies.
- **Lights**: the PAPI lights beside the runways show white and red as in real life, and landing aircraft follow them. Stop bars, taxiway and approach lights work too.
- **Rules**: only one aircraft at a time on a runway, and aircraft wait at the hold lines. The wind decides which way everybody lands and takes off.
- **Radio**: tower, ground and pilots talk as in the United States, and everything they say is what the aircraft really do. The large 767 and 787 are called "heavy". The words are shown on the screen.
- **Sound**: each engine type has its own whine, from its real fan speed and number of blades. In the cockpit you hear the heights called out before landing, and "V1" and "Rotate" before take-off.
- **On the ground**: tugs, fuel trucks, baggage belts, loaders and jet bridges come and go in the right order.

The airport itself, the flight numbers and the voices are made up.

## How it is made

[Three.js](https://threejs.org), TypeScript and [Vite](https://vite.dev). Aircraft, buildings and vehicles are built by code; there are no bought models. [PLAN.md](PLAN.md) tells the whole story, step by step.

| Folder | What is in it |
|---|---|
| `src/sim` | The layout of the drawing, routes, flights, traffic rules, ground crews |
| `src/aircraft` | Shapes and paint of the aircraft |
| `src/world` | Ground, sky, light, buildings, vehicles, countryside |
| `src/view`, `src/ui` | Cameras, picture quality, control bar |
| `src/sound` | Engines, tyres, wind, radio |
| `src/film` | Photos and films |
| `tests`, `scripts` | Tests, checks, and the preparation of photos and film |

| Command | What it does |
|---|---|
| `npm test` | Runs all tests, in one to two minutes |
| `npm run dev` | For changing the code: the page follows every change |
| `npm run check:live -- controls` | Presses every button in a real browser. Also: `studio`, `cameras`, `speed` |
| `npm run check:sound` | Writes what can be heard in several scenes to sound files, and draws them |
| `npm run film -- frames` | Draws every picture of the film, in about 45 minutes; `npm run film -- cut` joins them |

## Sources

Skies, ground materials and trees come from [Poly Haven](https://polyhaven.com) and are free for any use (CC0); [the list](public/assets/SOURCES.md) names them all. Birds and crickets were recorded by [BigSoundBank](https://bigsoundbank.com) (CC0). The voices were made with the free voice model [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). Engines, tyres and wind are worked out live. Videos are written with [Mediabunny](https://mediabunny.dev) (MPL-2.0).

The names and logos of the airlines belong to the airlines. This is a hobby project and has no connection with them.
