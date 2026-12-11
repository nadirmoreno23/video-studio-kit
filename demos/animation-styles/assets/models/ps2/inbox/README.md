# PS2 inbox

Drop any `.glb` or `.fbx` here and run, from `demos/animation-styles/`:

```
node ps2-ingest.mjs            # file everything in here
node ps2-ingest.mjs --dry      # just look
node ps2-ingest.mjs --as sailor --kind character --share-anims
```

- `.fbx` is converted to `.glb` with Blender in headless mode (`BLENDER=/path/to/blender` if it is not on the PATH; the macOS app is found automatically). The original goes to `_done/`.
- A skinned humanoid goes to `../characters/` and becomes an archetype `actor_<name>` in `../ps2Characters.json`.
- A skeleton with clips but no mesh goes to `../animations/` and joins `sharedAnimations` (clips are retargeted to any rig by bone role).
- Plain meshes go to `../props/` and are registered under `props`.

Then `node ps2-check.mjs scenes/<your scene>.json` tells you whether the scene has everything it needs.
