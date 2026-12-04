# The Frozen Kingdom

## Architecture

- `src/terrain.ts` defines the seeded terrain, roads, landmarks, and quest object coordinates.
- `src/world.ts` builds the Three.js scenery and Rapier colliders. `src/models.ts` supplies animated characters and first-person equipment.
- `src/game.ts` runs the fixed-step simulation, Yuka steering, combat, and quest rules. `src/state.ts` defines saved data and quest text.
- `src/main.ts` handles input, localization, and DOM overlays. `src/style.css` styles the title screen, HUD, and panels.
- `tests/play.spec.ts` exercises the game through the player interface.

Work from the GameDev Router in `.agents/skills/router/SKILL.md` and load only the skills relevant to the change. The installed collection is pinned in `skills-lock.json`. To restore it, run `npx skills install` from the repository after inspecting the installer. Three.js changes use the scene, glTF, and lighting skills. Read the corresponding discipline skill for input, AI, dialogue, saves, audio, or performance work.

Keep simulation data independent of Three.js object identity and preserve versioned saves. Update both English and Russian player-facing text. Keep public assets under `public/assets/` and resolve runtime paths relative to Vite's base. Verify with `npm run build` and `npm test`.
