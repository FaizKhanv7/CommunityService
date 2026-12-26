# First Five Feet

![The example house in First Five Feet](first-five-feet/public/example/house.jpg)

Photograph your home and see what wildfire embers would light first. It marks what could burn within five feet of the walls, ranks what to fix, and shows the embers landing in 3D.

**The app is in [first-five-feet](first-five-feet).** To run it:

```
cd first-five-feet
npm install
npm run dev
```

Open http://localhost:5174 and choose **Use the example house**. No key needed. [Read how it works](first-five-feet/README.md).

By Abishek Mohan, Faiz Khan and Sarthak Bagal.

---

This repo also holds an earlier project, Threshold:

# Threshold · Forsyth County

A community emergency training simulator built for **Forsyth County / Cumming, Georgia**. You read or speak a 911 call, review real local emergency staging hubs on a **Forsyth County map**, inspect a **3D model of a fictional building**, and decide: go in, hold, contain, or pass it up. Then you compare your call with the verified plan.

**For training only.** The rules are simplified and no agency has reviewed them. Don't use it on a live call. All drill buildings and addresses are fictional — no real private residences are mapped or looked up.

## Run it

Needs Node 22.9 or newer.

```
npm install
npm run dev
```

Open http://localhost:5173. No keys or accounts needed.

For a demo machine, `npm run build` then `npm start` serves everything from http://localhost:8787. Set `API_PORT` to change the port.

`npm test` runs the tests.

## What to try

1. Open **House fire, child upstairs** in Practice mode. Make a decision and click a door on the model.
2. Compare with the plan, pick the front door route, and walk it. You lose sight of the room in the smoke.
3. Press **Caller has an update** and watch the plan change.
4. Pick **Your own call** and type one.

## How it works

`read the call → map the building → rank the ways in → weigh it up → write the briefing`

| Step | File | What it does |
| --- | --- | --- |
| Read | `shared/parse.ts` | Pulls hazards, people and door states out of the call, each with an exact quote |
| Route | `shared/route.ts` | Finds the cheapest path from every door and window, weighted by smoke, gas, fire and threat |
| Weigh | `shared/assess.ts` | Four viewpoints vote, then fixed rules decide. Disagreement is shown |
| Brief | `shared/assess.ts` | Writes the briefing. Every line cites the call or the floor plan |

The incidents are in `shared/scenarios.ts` and the buildings in `shared/buildings.ts`.

If the caller doesn't say where something is, the location stays blank and becomes a question to ask. If the call doesn't support a decision, the plan says "Commander to decide".

## Optional: AI

With either a **Groq** or **Anthropic** API key, an AI model reads the call and writes the radio briefing. With Groq, you can also speak a call directly into the microphone using `whisper-large-v3-turbo`. With Anthropic, you can load a photo of a floor plan. The decision and the routes always come from the fixed rules.

```
# Option A: Groq (fast, free-tier friendly — call parsing, briefings & voice transcription)
GROQ_API_KEY=your_key_here

# Option B: Anthropic Claude (call parsing, briefings & floor-plan image tracing)
ANTHROPIC_API_KEY=your_key_here
```

Put your key in a `.env` file (gitignored) and restart the server.

Any AI statement whose quote isn't in the call, or that names a room that isn't in the building, is thrown out and counted in the **Verified / Rejected** strip on screen. If the AI fails, the built-in rules take over automatically.

When AI is on, the call text (and optional microphone audio for Groq Whisper, or floor plan image for Claude) is sent to the configured provider.

## Libraries, APIs & Hackathon Disclosures

Built with open-source libraries and APIs:
- **Frontend:** React 19, Vite, TypeScript, Three.js, `@react-three/fiber`, `@react-three/drei`, Leaflet + OpenStreetMap tiles, `@fontsource/barlow`, Web Speech API (`speechSynthesis`), `MediaRecorder`
- **Local Public Civic Data:** Public addresses & non-emergency lines for Forsyth County Fire Dept HQ, Forsyth County Sheriff's Office HQ, Forsyth County CERT / North Precinct, Northside Hospital Forsyth, Cumming City Hall, Central Park Rec Center, and Fowler Park.
- **Backend:** Hono, `@hono/node-server`, Zod, `tsx`
- **Testing:** Vitest
- **AI Providers (optional):** Groq (`openai/gpt-oss-120b` for structured call parsing/briefings, `whisper-large-v3-turbo` for voice transcription) and Anthropic SDK (`@anthropic-ai/sdk`)

## Add a building

Pick **Your own call** and load a JSON file. Units are feet, x runs left to right, y runs back to front. Rooms are rectangles that share walls, and each opening sits on a wall.

```json
{
  "name": "Corner shop",
  "rooms": [
    { "id": "shop", "name": "Shop", "floor": 1, "x": 0, "y": 12, "w": 20, "d": 20 },
    { "id": "store", "name": "Storeroom", "floor": 1, "x": 0, "y": 0, "w": 20, "d": 12 }
  ],
  "openings": [
    { "id": "front", "name": "Shop door", "a": "shop", "b": "outside", "kind": "door", "at": [10, 32], "width": 3 },
    { "id": "inner", "name": "Storeroom door", "a": "shop", "b": "store", "kind": "door", "at": [10, 12], "width": 3 }
  ]
}
```

`kind` is `door`, `open`, `window` or `stairs`.

## Known limits

- The built-in reader matches keywords. It will miss unusual phrasing, so check the underlined parts of the call.
- Route weights and decision rules are estimates. Have a training officer review `shared/assess.ts` and the top of `shared/route.ts`.
- It can't look up a real address or listing. That's on purpose: anyone could use that to plan a break-in.
- There is no sign-in, so the server only accepts connections from the same computer.
