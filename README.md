<div align="center">

# Rage of Mages I & II · Web Edition

**Two classic campaigns. One browser launcher.**

Rage of Mages · Rage of Mages II: Necromancer

[**Play online**](https://rgc.zone/ports/allodsweb/) · [Build locally](#build-locally) · [Deploy](#deploy)

[![WebAssembly build](https://github.com/Carter54git/Rage-of-Mages-1-2-ported-to-web/actions/workflows/web.yml/badge.svg)](https://github.com/Carter54git/Rage-of-Mages-1-2-ported-to-web/actions/workflows/web.yml)

</div>

This port builds the open-source [AgainROM engine](https://github.com/againrom/againrom-engine) as WebAssembly. Both original campaigns share a launcher with classic 4:3 and widescreen display modes. The browser handles music, effects and cutscene audio through Web Audio. Click the game canvas to capture the mouse and press **Esc** to release it. Each edition keeps its settings and saves in its own IndexedDB database on the current browser origin.

## Build locally

**Requirements** — Git, Go 1.26.1 or later, Python 3.9 or later, and a local install of each game. The build downloads the pinned engine revision and its Go dependencies.

- [Rage of Mages on GOG](https://www.gog.com/ru/game/rage_of_mages)
- [Rage of Mages II: Necromancer on GOG](https://www.gog.com/ru/game/rage_of_mages_ii_necromancer)

Put the two installed games in an external directory using this layout:

```text
allods-data/
  al1/    Rage of Mages install
  al2/    Rage of Mages II: Necromancer install
```

Keep each install's original directory structure. For the first game, the optional music and video archives live in its `Allods/` subdirectory. For the second game, keep `allods2.exe` and `scenario.dll` next to its archives so the engine identifies the edition. The full file list is in [web/editions.json](web/editions.json).

```sh
git clone https://github.com/Carter54git/Rage-of-Mages-1-2-ported-to-web.git
cd Rage-of-Mages-1-2-ported-to-web
python build.py --assets /path/to/allods-data --out dist
python dist/serve.py
```

Use `python3` if that is the Python 3 command on your system. On Windows, `dist/Start.cmd` also starts the preview. The launcher opens at [http://127.0.0.1:8765/](http://127.0.0.1:8765/).

### Optional launcher artwork and font

Pass `--covers /path/to/covers` to use your own `al1cov.jpg` and `al2cov.jpg`. Pass `--fonts /path/to/fonts` to use the Press Start 2P font by supplying `PressStart2P-Regular.ttf` and the accompanying `OFL.txt`. The default launcher works with text and system fonts.

### Compile without game files

`python build.py --out dist` builds the engine and launcher without copying game data. GitHub Actions uses this route. A playable bundle requires `game-data/al1` and `game-data/al2`, which the `--assets` option builds from the local installs.

## Deploy

1. Build with `--assets`.
2. Copy the contents of `dist/` into the hosting directory. For the project site, put `index.html` at `/ports/allodsweb/index.html`, with `game-data/` beside it. Preserve filename case and directory structure.
3. Serve the directory over **HTTPS** and set the MIME type for `.wasm` to `application/wasm`. Configure the server to serve the game files as static downloads. No application server is required.
4. Open the directory URL with its trailing slash and launch both editions. The relative URLs allow the same bundle to run at other paths.

Keep game archives, commercial artwork, saves and builds containing game data out of source control and GitHub release assets.

## Source and credits

The repository contains the [browser launcher](web/) and an [engine patch](patches/againrom-web.patch). [The build script](build.py) checks out the exact AgainROM revision, applies the patch, and builds the engine with the matching Go browser runtime. The engine is licensed under the [GNU GPL](LICENSE). The build copies the upstream and Go license notices into the output.

Rage of Mages and Rage of Mages II were developed by Nival Interactive. The browser port builds on AgainROM and Ebitengine.
