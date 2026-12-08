# Small Magic: licence notes

The game's own code is under the Patch licence (`LICENSE`); versions up to 2.2.1 were published under MIT. What is by
others keeps its own licence, as the table says. The world is drawn by code in `src/`: there are no models or textures in the repo, and one
font, the wizard's hand in his book of spells (all other text uses the fonts already on the player's PC).

| What | Where | Source and licence |
| --- | --- | --- |
| The game | `src/`, `index.html`, `tools/` | Patch, the Patch licence |
| three.js 0.186.1 | npm | MIT; its notice is written into each build as `THIRD-PARTY-NOTICES.md` |
| three-avbd | `vendor/three-avbd` | Steven Bobyn, MIT, at the commit named in its `VENDOR.md`, one kernel changed; third parties in its `THIRD_PARTY_NOTICES.md` |
| How things are built to break | `src/physics/` | Patch's destruction block, MIT |
| Five footsteps on grass | `public/sfx/step1.ogg` to `step5.ogg` | Kenney's Impact Sounds, CC0 1.0 (`public/LICENSES/CC0-1.0.txt`) |
| Seven spell medallions | `public/ui/1.webp` to `4.webp`, `6.webp` to `8.webp` | Made for this game with an image model (Nano Banana 2.1), from Patch's direction and the game's cover; no other source |
| The fifth (painted again), ninth, tenth and eleventh medallions | `public/ui/5.webp`, `9.webp`, `10.webp`, `11.webp` | Made for this game with an image model (GPT Image 2.6), from three of the first eight and Patch's direction; no other source |
| The book of spells: the book, his drawing of each spell, his doodles | `public/book/book.webp`, `study-*.webp`, `doodle-*.webp` | Made for this game with an image model (Nano Banana 2.1), from Patch's direction in words alone; no other source |
| The wizard's hand in the book | `public/book/DrSugiyama-Regular.ttf` | "Dr Sugiyama" by Alejandro Paul (Sudtipos), SIL Open Font License 1.1 (`public/book/DrSugiyama-OFL.txt`); the file as Google Fonts publishes it, unchanged |
| Gather's music | `public/music/agnus-dei-x.ogg` | "Agnus Dei X" by Kevin MacLeod, CC BY 4.0 (credit in `public/CREDITS.md`) |
| Zenith's music | `public/music/fate-and-fortune.ogg` | 'Fate and Fortune' by Scott Buckley, CC BY 4.0, its closing passage (credit in `public/CREDITS.md`) |
| Sound made in code | `src/sound.js` | Patch, the Patch licence |
| Recordings laid over it in the published game | not in the repo | Sonniss GDC Game Audio Bundles, their own licence; see `MISSING_ASSETS.md` |

Nothing here has no stated source.
