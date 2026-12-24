import type { Line, Scenario } from './types.ts'

const D = (text: string): Line => ({ speaker: 'dispatch', text })
const C = (text: string): Line => ({ speaker: 'caller', text })

export const SCENARIOS: Scenario[] = [
  {
    id: 'house-fire',
    title: 'House fire, child upstairs',
    buildingId: 'house',
    brief: 'You are first on scene. The nearest engine is still on its way.',
    updates: [
      [
        D('911, what is the address of your emergency?'),
        C("412 Alder Court. There's a fire in the kitchen and it's spreading fast."),
        D('Is everyone out of the house?'),
        C('No. My son is trapped in the back bedroom upstairs.'),
        D('Where are you right now?'),
        C("I'm out on the front lawn. There's black smoke in the front hall, I couldn't get to the stairs."),
      ],
      [
        C('The smoke is on the landing now, I can see it through the glass.'),
        C("And my mother is in the living room, she can't walk on her own."),
      ],
      [
        C('Something just collapsed, the ceiling came down in the dining room.'),
        C('The front door is locked behind me, I left my keys inside.'),
      ],
    ],
  },
  {
    id: 'barricade',
    title: 'Armed man barricaded, family outside',
    buildingId: 'bungalow',
    brief: 'Two units on scene. The crisis team can be paged.',
    updates: [
      [
        D('911, what is happening there?'),
        C("My ex-husband is in the front bedroom and he won't come out. 9 Quarry Lane."),
        D('Does he have any weapons?'),
        C('Yes, he has a gun with him. He said he wants to hurt himself.'),
        D('Is anyone else in the house?'),
        C("I'm outside with the kids. Nobody else is in there."),
      ],
      [
        C("He's moved to the kitchen, I can see him through the blinds."),
        C('He pushed the fridge over, the back door is blocked.'),
      ],
      [
        C('Oh no. My brother went in to talk to him. My brother is in the living room.'),
      ],
    ],
  },
  {
    id: 'gas-welfare',
    title: 'Welfare check with a gas smell',
    buildingId: 'bungalow',
    brief: 'One unit on scene for what came in as a routine welfare check.',
    updates: [
      [
        D('911, how can I help?'),
        C("I'm calling about my neighbor at 9 Quarry Lane. She's 81 and she isn't answering the door."),
        D('When did you last see her?'),
        C('Yesterday morning. I can smell gas by the kitchen window.'),
        D('Do not go inside. Can you see her at all?'),
        C("Yes, through the glass. She's on the floor in the living room and she's not moving."),
      ],
      [
        C("There's something sparking in the utility room, the lights keep flickering."),
      ],
      [
        C("I tried the handle, the front door is locked. But the back door is open."),
      ],
    ],
  },
  {
    id: 'active-threat',
    title: 'Shots fired at a community center',
    buildingId: 'center',
    brief: 'You are the first of three units arriving. An after-school program is running.',
    updates: [
      [
        D('911, what is your emergency?'),
        C('I heard gunshots in the gym. This is the community center on Riverside Drive.'),
        D('Are you somewhere safe?'),
        C("I'm hiding in classroom 2 with twelve kids. We turned the lights off."),
        D('Did you see who it was?'),
        C("There's a man with a rifle. He is still shooting."),
      ],
      [
        C("He's in the corridor now. I can hear him outside the door."),
        C('One of the staff is bleeding in the office, she texted me.'),
      ],
      [
        C("It's gone quiet. I think he's in the lobby."),
        C('The east exit is chained, it is blocked from the inside.'),
      ],
    ],
  },
]
