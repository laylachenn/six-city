# six city 🏙️

a tiny open-world toronto you can get into trouble in.

steal cars, pull heists and run from the cops on real streets, from the harbourfront to north york. or keep it legit: drive rideshare and deliver food for cash, tips and five-star ratings. take a boat or the ferry out to the toronto islands ✿ steal a helicopter from billy bishop or an air ambulance off a hospital roof and fly over the towers (the police chopper will come up after you), then bail out and parachute down 🪂 or take the elevator up first canadian place, aura or six other towers, step out onto the cn tower's edgewalk and base jump for a bullseye on the square below. race rivals down the lake shore and the dvp, find the stunt jumps, and chase six city 100% on your phone. the seasons turn too: leaves go orange in the fall, then winter brings snow, slippery roads, skating at nathan phillips square and snowball fights ❄️

## play

no build step, just serve the folder:

```
npx serve .
```

then open the page and press play.

the game saves itself as you play. **saves** on the menu has three slots, and you can export a slot to a .json file to keep a backup or move it to another browser.

**settings** on the menu (also from the pause menu) has volume, radio and sound-effect sliders, mouse sensitivity and invert up/down, and lets you rebind any key in the table below: click it, press the new key, and a key that's already taken swaps over. the in-game hints follow your keys ("press E" becomes whatever you picked), and with a non-qwerty keyboard they show the letters printed on your keys. settings are kept in this browser and shared by all save slots.

casino rules are unit-tested:

```
npm test
```

performance is checked in chrome against `tests/perf-baseline.json`: load time to the play button, and draw calls, triangles, geometries, textures and update time at ten spots around the city:

```
npm run perf               # compare with the baseline (~45 s)
npm run perf -- --full     # also a leak check and real frame times (~2 min)
npm run perf -- --update   # record a new baseline after a change you mean
```

the smoke test plays through the whole game in chrome: it flies over the entire map (building every block and prop chunk), steps into every interior, starts every mission, favour, street event and race, rides each kind of vehicle and the ferry, base jumps from every tower, does winter and the rink, and plays every cutscene, failing on any page error, NaN position or frame over a second. it also plays all twenty missions to the end with an autopilot (teleporting to each objective, taking the cars, doors and boats a player would, pressing e at cases and counters) and reports any it can't finish:

```
npm run smoke                          # everything (~3.5 min)
npm run smoke -- --only=missions,races # some of it
npm run smoke -- --only=finish --trace=h3,s1  # every autopilot move for those missions
```

github actions runs `npm test` and the smoke test on every pull request (`.github/workflows/test.yml`). pushes straight to main aren't checked: run them yourself first, or start the workflow by hand from the actions tab. the runners have no gpu, so there it renders in software (`--software`, on whenever `CI` is set): small frames, no slow-frame check, and no sweep over the whole map, which takes too long without a gpu. run the full `npm run smoke` locally for those.

to check how a rendering change looks, `node tools/shots.mjs --out=<dir>` takes 16 screenshots (the perf spots plus shadows up close, distant towers, golden hour and night). add `--root=<checkout>` to shoot another checkout, such as a git worktree of an older commit, and compare the two folders

## code

no bundler: the browser loads `src/game/index.js`, which pulls in the game modules in numbered order (`01-core.js` … `35-chute.js`, each importing the one before). the rules that don't need a page (`src/casino.js`, `radio.js`, `harbour.js`, `property.js`, `gangs.js`, `gigs.js`, `afterstory.js`, `completion.js`, `races.js`, `winter.js`, `custody.js`, `heli.js`, `chute.js`, `saves.js`, `settings.js` for volumes, mouse and key bindings, `adaptres.js` for the automatic resolution, `mapcodec.js` for the map file, `mapfix.js` for the fixes to the building parts that `build-map.mjs` works out once and keeps in the map) are unit-tested. the settings panel itself is `src/settingsui.js`, which loads on its own so it works while the city is still loading. styles are in `src/style.css`. the map is `assets/toronto.bin` (~3 MB): `node tools/build-map.mjs` builds it from the openstreetmap extracts in `assets/osm/` and packs it with `src/mapcodec.js` (columns of delta-coded numbers and a string table, gzipped; unit-tested to give back exactly the same json). the build also writes the plain `assets/toronto.json` (~32 MB) next to it, which isn't in git. `assets/bake.bin` (~35 kB) holds the answers to the slowest yes/no tests the city makes while it's built (is this spot on the sidewalk, clear of buildings), worked out ahead of time by `node tools/bake.mjs`, which runs the game in chrome: run it after rebuilding the map or changing a baked step (`bakeStep` in `src/game/01-core.js`; bump the step's version too). without an up-to-date bake the game runs the tests itself, just slower; `node tools/bake.mjs --check` (run in ci) fails when the bake no longer matches. the building facade textures are drawn in background workers while the city loads (`src/texgen.js` draws them, `src/texworker.js` runs it, `src/facades.js` starts the workers and falls back to the main thread).

## controls

the defaults; all but the mouse, `1`–`6`, `esc` and the radio's `,` `.` can be changed in **settings**.

| | |
|---|---|
| move · drive | `w a s d` |
| shoot · punch | left click |
| aim | right click |
| weapons | `1`–`6` · scroll |
| weapon wheel | hold `q` |
| talk · buy · enter · board a ferry | `e` |
| get in / out of a car, bike, boat or helicopter · bail out (in the air) | `f` |
| jump · handbrake · climb (helicopter) · pull your parachute | `space` |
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
