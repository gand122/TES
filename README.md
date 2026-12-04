# The Frozen Kingdom

The bells beneath the Pale Barrow have started ringing again. Explore Frostmarch, meet the people of Hearthstead, and help Warden Eira discover what has returned.

## Run locally

Requires Node.js 24 and a desktop browser with WebGL 2.

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173/). Vite binds to all interfaces on port 5173 and exits if that port is in use. The Cloud workspace uses the authenticated HTTP preview configured for that port.

Choose **New Game**, then press **E** to speak with Warden Eira. Lanterns lead north to the Barrow. The journal and map are available from the HUD or their keyboard shortcuts. The game saves progress in browser storage, including quest stages, explored landmarks, loot, equipment, and player position. Open the pause menu for a manual save.

| Keys | Action |
| --- | --- |
| WASD, Shift, Ctrl, Space | Move, sprint, crouch, jump |
| Mouse or arrow keys | Look. Click the world to lock the mouse or drag to look. |
| E | Interact |
| Left click or F, R, right click or Q | Attack or cast, heavy sword attack, block |
| 1 through 5 | Sword, bow, fire, frost, healing |
| H, V | Drink a healing tonic, switch camera |
| J, M, I, Esc | Journal, map, inventory, pause |

The title menu offers English and Russian. On touch devices, onscreen controls support movement, drag to look, attacking, and interaction.

## Build and test

```sh
npm run build
npx playwright install chromium
npm test
```

The build produces `dist/` with relative asset paths for GitHub Pages. Chromium playtests use the running development server when it is available. Set `PLAYWRIGHT_CHROMIUM` to an installed Chromium binary to use it for the tests.

The GitHub workflow builds and tests pull requests. Pushes to `main` and manual runs on `main` also deploy to GitHub Pages. In **Settings → Pages**, select **GitHub Actions** as the source, then open the site URL shown there after a successful deployment.

## Game scope

The game includes a snowbound valley, a village, the Ironwatch fort, a raider camp, lakeside treasure, and a dungeon. It has one main quest, three side quests, a final boss, weapons and spells, trading, and progression. The environment and character models use stylized procedural geometry. Audio and assets are documented in [ASSETS.md](ASSETS.md).
