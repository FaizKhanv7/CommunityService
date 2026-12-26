# First Five Feet

![The example house in First Five Feet](public/example/house.jpg)

Photograph your home and see what wildfire embers would light first.

Wind carries embers far ahead of a wildfire, and what sits within five feet of the walls decides a lot. First Five Feet marks those things on your own photo, ranks what to fix first, and lets you watch the embers land before and after.

**This ranks what to fix. It can't tell you whether a house would survive.** It is not an inspection.

## Run it

Needs Node 22.9 or newer, and a recent version of Chrome, Edge, Safari or Firefox.

```
npm install
npm run dev
```

Open http://localhost:5174 and choose **Use the example house**. That needs no key and no AI.

To have your own photos read for you, copy `.env.example` to `.env`, add a free [Groq key](https://console.groq.com/keys), and restart. Without a key you can still place flags by hand.

`npm test` runs the tests. `npm run build` then `npm start` serves everything from http://localhost:8788.

## How it works

`photo → find hazards → second opinion → measure in feet → blow embers → rank the fixes`

| Step | Where | What it does |
| --- | --- | --- |
| Find | `server/groq.ts` | Qwen 3.8 27B on Groq lists things that could burn, with boxes. Malformed answers are dropped |
| Second opinion | `src/vision.worker.ts` | CLIP, in the browser, names each box without being told the first answer. If it disagrees, the app says so |
| Outline | `src/vision.worker.ts` | SlimSAM, in the browser, traces the real shape |
| Measure | `shared/geometry.ts`, `shared/scene.ts` | Four wall corners give the horizon and scale. Depth Anything V2, in the browser, gives relative depth, and the flat ground turns it into feet |
| Embers | `shared/embers.ts` | 20,000 embers from five wind directions, each bouncing or sticking on whatever the photo shows there |
| Fire | `shared/fire.ts`, `src/replay.ts` | Fire grows and spreads. The shader lights the photo from where the flames are |

The example house is a 3D model. `blender/house.py` builds it in Blender, in feet, and writes the picture, the distances, the hazard outlines and `house.glb`. `src/model.ts` shows it with three.js, and ticking a fix changes the model. To rebuild it, run the three commands at the top of that script.

Your own photos become 3D from their measured depth instead. In that replay, drag to move around the house, use the arrow keys, or scroll to step closer. `src/behind.ts` fills in the wall and ground that shrubs and logs were hiding. That part is a guess from the surrounding colors, and it isn't used in the ranking.

The ranking comes from the simulation, never from a language model.

The start page's scroll story (`src/Story.tsx`) plays a recording of the same simulation, which is why it can run backwards. The orange sky and the hills' glow are drawn in for the story and aren't simulated. People who ask their device for less motion get a still photo instead.

## What's estimated

- How easily each material holds an ember and catches (`shared/hazards.ts`) and how fast it burns (`shared/fire.ts`) are our estimates. They follow the usual order, dry fine material first and green plants last, but they are not measurements.
- Distances assume flat ground, an eight-foot wall, a phone's main camera, and a photo taken at eye level.
- The simulation leaves out radiant heat, neighbouring houses, and what happens indoors.
- The replay slows ignition down equally for everything so you can watch it.

## Privacy

With a Groq key, a shrunken copy of each photo goes to Groq to be read. The server keeps the answer in memory, not the photo. Everything else runs in your browser. "Use today's wind" sends the town name to Open-Meteo.

The server only accepts connections from this computer unless you set `HOST`. There is no sign-in, so anyone who can reach it can use up your Groq quota.

## Credits

By Abishek Mohan, Faiz Khan and Sarthak Bagal.

Example house: our own Blender model, with flags placed by hand. 3D display: three.js (MIT), with Google's Draco decoder (Apache 2.0). Models: Depth Anything V2 Small and SlimSAM (Apache 2.0), CLIP ViT-B/32 (MIT). Weather: Open-Meteo. Fonts: Archivo and Libre Caslon Text. The pictures on the start page are renders of the same house model. Built with AI coding tools.
