# First Five Feet

![A flood at the example house. The bins floated off first, then the mulch, the firewood and the furniture.](docs/flood.jpg)

Photograph your home and see what goes first in a fire, a flood, high wind, an earthquake, snow or heavy rain. Then fix it before it happens.

A lot of what causes trouble in a disaster is ordinary stuff sitting within five feet of the walls. Bark mulch catches embers, and it also floats off and clogs drains. A trash bin tips over in one storm and floats into the door in the next. First Five Feet finds those things in your own photo, works out when each one gives way, and puts the fixes in one ranked list. You can watch each danger play out in 3D, tick off a fix, and watch it again.

**This ranks what to fix. It can't tell you whether a house would survive, and it is not an inspection.**

| | |
| --- | --- |
| ![Eight flags on the example house, with a pink line five feet out from the wall](docs/photo.jpg) | ![One list of fixes for every danger, longest line first](docs/list.jpg) |
| It flags what it finds and draws a line five feet from the wall | One list for all six dangers, and which ones each fix helps with |
| ![Firewood and pots knocked over in an earthquake](docs/earthquake.jpg) | ![The example house under snow, with a frozen gutter](docs/snow.jpg) |
| Earthquake | Snow |

## Run it

Needs Node 22.9 or newer, and a recent version of Chrome, Edge, Safari or Firefox.

```
npm install
npm run dev
```

Open http://localhost:5174 and choose **Use the example house**. That needs no key.

To have your own photos read for you, copy `.env.example` to `.env`, add a free [Groq key](https://console.groq.com/keys), and restart. Without a key you can still place flags by hand. The browser downloads its three models the first time you add a photo, so that one takes longer.

`npm test` runs the tests. `npm run build` then `npm start` serves everything from http://localhost:8788.

## How it works

```mermaid
flowchart TD
  P[Your photo] --> Q["Qwen 3.8 27B on Groq<br/>finds things, with boxes"]
  P --> D["Depth Anything V2<br/>relative depth"]
  Q --> C["CLIP<br/>names each box without seeing the first answer"]
  Q --> S["SlimSAM<br/>traces the real outline"]
  Q --> W["Four corners of one wall<br/>camera, horizon and scale"]
  W --> F["Scene in feet<br/>distance, size and five-foot line"]
  D --> F
  S --> F
  F --> E["Fire<br/>20,000 embers from five directions"]
  F --> B["Flood, wind, earthquake, snow, rain<br/>when does each thing give way?"]
  E --> R[One ranked list of fixes]
  B --> R
  E --> V[3D replay]
  B --> V
```

Qwen runs on Groq. CLIP, SlimSAM and Depth Anything run in your browser.

| Step | Where | What it does |
| --- | --- | --- |
| Find | `server/groq.ts` | A vision model lists things by the wall that could burn, float, blow away or fall over. Malformed answers are dropped |
| Second opinion | `src/vision.worker.ts` | CLIP names each box without being told the first answer. If it disagrees, the app says so |
| Outline | `src/vision.worker.ts` | SlimSAM traces the real shape |
| Measure | `shared/geometry.ts`, `shared/scene.ts` | Four wall corners give the horizon and scale. The flat ground turns relative depth into feet |
| Fire | `shared/embers.ts`, `shared/fire.ts` | Embers bounce or stick on whatever the photo shows there. Fire grows and spreads |
| Everything else | `shared/dangers.ts` | Works out the inches of water, miles an hour or strength of shaking at which each thing gives way, from its size and a typical weight |
| Movement | `shared/storm.ts` | Our own rigid-body physics. Things that give way float, slide, tip, roll, and bump into each other and the house |
| Rank | `src/rank.ts` | Adds up how badly and how soon each thing goes across all six dangers |
| Show | `src/model.ts`, `src/replay.ts`, `src/stormphoto.ts`, `src/stormview.ts` | Draws it in 3D, on the example house or on your photo |

The ranking comes from the simulation, never from a language model. The same photo and flags always give the same list.

**The example house** is a 3D model. `blender/house.py` builds it in Blender, in feet, and writes the picture, the distances, the outlines and `house.glb`. The commands to rebuild it are at the top of that script.

**Your own photos** become 3D from their measured depth. Drag to move around, or scroll to step closer. When a bin floats away, the photo never saw what was behind it, so `src/behind.ts` paints in the wall and ground from the colors around the gap. That part is a guess, and the ranking doesn't use it.

**The start page** plays recordings and live runs of the same simulations as you scroll. The orange sky is drawn in for the story. People who ask their device for less motion get a still picture.

## What's estimated

- The level at which each thing gives way in a flood, wind, earthquake, snow or rain (`shared/dangers.ts`), and what things weigh. Some levels are worked out from size and weight. Others, like the wind speed that lifts bark, are our own estimates.
- How easily each material holds an ember and catches (`shared/hazards.ts`), and how fast it burns (`shared/fire.ts`). They follow the usual order, dry fine material first and green plants last, but they are not measurements.
- Distances assume flat ground, an eight-foot wall, a phone's main camera, and a photo taken at eye level.
- The simulation looks at things near the house, not at the building itself. It leaves out foundations, framing, radiant heat, neighboring houses and what happens indoors.
- We haven't measured its accuracy on a set of real homes.

`npm test` checks that the physics behaves: bins float on the water and not under it, nothing sinks into the ground, a fixed hazard never gives way, and every run gives the same answer.

## Privacy

With a Groq key, a shrunken copy of each photo goes to Groq to be read. Our server keeps the answer in memory, not the photo. Everything else runs in your browser. "Use today's wind" sends the town name to Open-Meteo.

The server only accepts connections from this computer unless you set `HOST`. There is no sign-in, so anyone who can reach it can use up your Groq quota.

## Credits

By Abishek Mohan, Faiz Khan and Sarthak Bagal.

Example house: our own Blender model, with flags placed by hand. 3D display: three.js (MIT), with Google's Draco decoder (Apache 2.0). Models: Depth Anything V2 Small and SlimSAM (Apache 2.0), CLIP ViT-B/32 (MIT), and Qwen 3.8 27B through Groq. The physics follows the method in Müller et al., "Detailed Rigid Body Simulation with Extended Position Based Dynamics" (2020). Weather: Open-Meteo. Fonts: Archivo and Libre Caslon Text. The pictures on the start page come from the same house model. Built with AI coding tools.
