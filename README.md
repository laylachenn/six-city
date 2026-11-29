# six city 🏙️

a tiny open-world toronto you can get into trouble in.

steal cars, pull heists and run from the cops on real streets, from the harbourfront to north york. or keep it legit: drive rideshare and deliver food for cash, tips and five-star ratings. take a boat or the ferry out to the toronto islands ✿ steal a helicopter from billy bishop or an air ambulance off a hospital roof and fly over the towers (the police chopper will come up after you) race rivals down the lake shore and the dvp, find the stunt jumps, and chase six city 100% on your phone. the seasons turn too: leaves go orange in the fall, then winter brings snow, slippery roads, skating at nathan phillips square and snowball fights ❄️

## play

no build step, just serve the folder:

```
npx serve .
```

then open the page and press play.

casino rules are unit-tested:

```
npm test
```

## code

no bundler: the browser loads `src/game/index.js`, which pulls in the game modules in numbered order (`01-core.js` … `34-heli.js`, each importing the one before). the rules that don't need a page (`src/casino.js`, `radio.js`, `harbour.js`, `property.js`, `gangs.js`, `gigs.js`, `afterstory.js`, `completion.js`, `races.js`, `winter.js`, `custody.js`, `heli.js`) are unit-tested. styles are in `src/style.css`.

## controls

| | |
|---|---|
| move · drive | `w a s d` |
| shoot · punch | left click |
| aim | right click |
| weapons | `1`–`6` · scroll |
| weapon wheel | hold `q` |
| talk · buy · enter · board a ferry | `e` |
| get in / out of a car, bike, boat or helicopter | `f` |
| jump · handbrake · climb (helicopter) | `space` |
| radio station (in a car) | scroll · `,` `.` |
| sprint · descend (helicopter) | `shift` |
| map · teleport | `tab` |
| missions & heists | `j` |
| phone · camera · gigs | `k` |
| go to an address | `/` |
| skip an hour · weather | `t y` |
| throw a snowball (winter) | `g` |
| menu | `esc` |

## thank you

map data © openstreetmap contributors (odbl) · building heights & roof colours from the city of toronto (open government licence – toronto)
