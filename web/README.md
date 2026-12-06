# AgainROM Web

Run `Start.cmd` with Python 3 installed on Windows, or run `python serve.py`.
The launcher opens in your browser. Select **Play** for either edition. Leave
the server running while you play. The game language follows the installed data.

Click inside either game to capture the mouse. Press Esc to release it.

**Classic 4:3** keeps the original aspect ratio. **Adaptive** lets the mission
view expand with the window. Save slots, character files and game options
use IndexedDB, separately for each edition and browser origin.

For static hosting, serve this directory over HTTPS. The launcher uses relative
paths and works under a subdirectory. Keep both editions' manifests and archives
under `game-data` beside `index.html`.

## Build from the browser port checkout

Run with Go and Python installed:

```powershell
python build.py --out path/to/AgainROM-Web --assets path/to/allodsweb
```

The asset root must contain `al1` and `al2`. The output contains
only the game files listed in `editions.json`. Keep that local build outside the
source checkout. The Go compiler can also be supplied with `--go`.
Use `--covers path/to/covers` to include local `al1cov.jpg` and `al2cov.jpg` files.
Use `--fonts path/to/fonts` to include `PressStart2P-Regular.ttf` and its `OFL.txt`.
