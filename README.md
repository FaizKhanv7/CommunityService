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

# Threshold

A training simulator for planning emergency entries. You read a 911 call, look over a 3D model of the building, and decide: go in, hold, contain, or pass it up. Then you compare your call with the plan.

**For training only.** The rules are simplified and no agency has reviewed them. Don't use it on a live call. Use made-up buildings and calls.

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

With Claude API credentials, Claude reads the call and writes the briefing, and you can load a photo of a floor plan. It copes better with messy calls than the keyword rules. The decision and the routes always come from the fixed rules.

```
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

A key can also go in a `.env` file. Restart the server afterwards.

Any AI statement whose quote isn't in the call, or that names a room that isn't in the building, is thrown out and counted on screen. If the AI fails, the built-in rules take over.

When it's on, the call text and any floor plan image go to Anthropic. The model used, Claude Opus 5.6, requires 30-day data retention.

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
