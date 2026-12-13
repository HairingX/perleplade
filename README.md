# perleplade

A phone app for fuse-bead designs: draw on any of 12 Hama Midi pegboards, or take a photo of a
finished design and get its pattern, colours and bead counts.

Use it at <https://hairingx.github.io/perleplade/>. To install, open it on the phone and choose
"Add to Home Screen". It works offline. Designs and photos stay on the device; nothing is uploaded.
Use "Hent fil til deling" and "Åbn fil" to move a pattern to another device.

## Development

```sh
npm ci
npm run dev        # local server with hot reload
npm run lint && npm run typecheck && npm test && npm run build
```

| Path                                 | Purpose                                                                        |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| `src/boards.ts`                      | Pegboards as exact peg coordinates, tested against Hama's published peg counts |
| `src/colours.ts`, `src/palette.json` | 88 Hama Midi colours and colour matching (CIEDE2000)                           |
| `src/design.ts`, `src/store.ts`      | Designs, pattern files and the collection (IndexedDB)                          |
| `src/patterns/`                      | Patterns that come with the app                                                |
| `src/vision/`                        | Photo to pattern; runs in a web worker                                         |
| `src/ui/`                            | Start page, board picker and editor                                            |

### How a photo is read

1. Edges vote for the point they curve around, which brings out the bead centres (`lattice.ts`).
2. The distance between centres gives pitch and tilt; the grid is then grown bead by bead, so it
   follows perspective and beads that moved when ironed.
3. A spot is a bead when it has texture in all directions and is not the colour of the background.
4. Neighbouring beads of nearly the same colour are grouped, which sees through shadows; the white
   beads correct for the light; each group gets the nearest Hama colour, preferring standard ones.

## Limits

- Photos: only designs made on square pegboards. Hexagonal, round, star and heart boards can be
  drawn on, but not read from a photo. Pictures that are not bead designs cannot be converted.
- The photo analysis has been tried on one real design so far.
- Without white beads the colours may shift with the light.
- Colours are read from Hama's printed colour chart and are approximate.
