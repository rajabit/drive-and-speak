# Design direction

**Idea: the interface is road signage.** British road signs were designed to be understood at
speed by someone doing something else. That is this app's situation: the learner looks at a car
or a road, and the interface gives one clear instruction on top of it.

## What the learner sees

- The car or the road fills the screen. Interface pieces sit on it like signs at the roadside.
  No page of cards, no dashboards.
- **One sign at a time.** The current word or instruction is on a `SignPlate`: flat colour, border
  line set just inside the edge. Everything else is plain text or a plain button.
- **The L-plate is the one memorable thing.** It marks Learning mode. In Test mode it is gone. Pass
  the test and the learner peels it off, as new drivers in Britain really do. Use it nowhere else.

## Colour (tokens in `apps/web/src/ui/tokens.css`)

| Token              | From                   | Means                             |
| ------------------ | ---------------------- | --------------------------------- |
| `route`            | primary-route signs    | main action, brand                |
| `number`           | route numbers          | progress and focus, on green only |
| `motorway`         | motorway signs         | information, highlighted car part |
| `stop`             | regulatory signs       | L-plate, recording, wrong answer  |
| `paint` / `tarmac` | road paint and surface | plates and text                   |
| `overcast`         | British sky            | page background                   |

Colour is never the only signal: pair it with a word or a shape.

## Type

Hanken Grotesk for English, close in spirit to the Transport lettering on real signs. Estedad for
Persian, with similar weight and openness. The word being learned is the largest thing on screen.
Phonetics sit beside it in regular weight, never monospace. No all-caps labels, no small headings
above headings.

## Layout

```
phone, exploring                 phone, driving
+------------------------+       +------------------------+
| back          L-plate  |       | scene 6 of 10  L-plate |
|                        |       |                        |
|        (the car)       |       |   (road and cabin)     |
|                        |       |                        |
| +--------------------+ |       | +--------------------+ |
| | Bonnet   ˈbɒn.ɪt   | |       | | At the roundabout, | |
| | کاپوت              | |       | | take the second... | |
| | Could you open...  | |       | +--------------------+ |
| +--------------------+ |       |  Exit 1 Exit 2 Exit 3  |
|  Listen       Speak    |       |                        |
+------------------------+       +------------------------+
```

Controls stay within thumb reach. On wide screens the plate moves to the side, away from the car.

## Words

Interface in Persian by default, English on request. Plain verbs, sentence case. Buttons say what
happens: "Speak", "Listen again", "Next scene". Errors say what to do next. A low score says which
sound to work on and offers another try.

## Motion

Only answers to what the learner did: the bonnet opens, the plate changes, the L-plate comes off.
Respect reduced motion.
