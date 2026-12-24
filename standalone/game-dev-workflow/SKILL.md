---
name: game-dev-workflow
version: 1.1.0
description: Turn a game idea into a polished, playable Three.js game, starting from an AI reference video. Use when the user wants to make, build or continue a browser game or 3D game from an idea.
argument-hint: "[your game idea]"
recommended: false
---

Turn my idea into a polished, playable Three.js game. Follow these steps in order. How you do each one is up to you.

1. Make a reference video with Flux 3 Max on fal. It sets the look, world and character.
2. Screenshot the video, rebuild the assets in Blender and place them in Three.js. Use dynamic workflows so agents build and check in parallel.
3. Screenshot the character, make 4 side views with GPT Image, and turn them into a 3D model with Tripo on fal. Add rigging, animations and cloth physics.
4. Build a playable prototype and play it yourself. Stop and let me play it before building more.
5. Use GPT Image to make concept art for each level in the same art style, up to 8 images per level.
6. Build all the scenes from the concept art. Then repeat: play, find bugs, fix.
7. Add music with a music generation model.

These skills cover how to do the steps. Load each one when you reach its step:

- `threejs-asset-pipeline`: steps 2, 3 and 6
- `threejs-animation`: step 3
- `threejs-gameplay-systems` and `threejs-physics`: steps 4 and 6
- `threejs-qa-release`, `threejs-debug-profiler` and `threejs-performance`: whenever you play, test or fix

If any are missing, show me which ones and ask before installing. Name only the missing skills, because reinstalling one replaces its folder and any edits in it. The links pin the versions this was written for:

```bash
# threejs-gameplay-systems, threejs-qa-release, threejs-debug-profiler
npx skills add https://github.com/majidmanzarpour/threejs-game-skills/tree/def2d5b2525bde4cfc1a4f4be33049f7a09c60c9 --skill <missing names>
# threejs-physics, threejs-animation, threejs-asset-pipeline, threejs-performance
npx skills add https://github.com/cloudai-x/threejs-skills/tree/9dd1234d3a3bbc23be6d0d46bce63c2962b940c6 --skill <missing names>
```

`threejs-qa-release` mentions two files from skills not listed here: [evidence-manifest.md](https://github.com/majidmanzarpour/threejs-game-skills/blob/def2d5b2525bde4cfc1a4f4be33049f7a09c60c9/skills/threejs-game-director/references/evidence-manifest.md) and [visual-scorecard.md](https://github.com/majidmanzarpour/threejs-game-skills/blob/def2d5b2525bde4cfc1a4f4be33049f7a09c60c9/skills/threejs-aaa-graphics-builder/references/visual-scorecard.md). Read them there. In a repo that already has a game or its own setup, never run the `create_threejs_game.py --force` script from `threejs-gameplay-systems`: it overwrites files such as `.gitignore`.

Use a browser with GPU access when one is available. Look at the real result before saying something works. Before each paid step, show me the cost and wait for my OK.
