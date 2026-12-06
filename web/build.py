import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess


def build(output, assets, go, covers=None, fonts=None):
    source = Path(__file__).resolve().parent
    if assets is not None and output.is_relative_to(assets.resolve()):
        raise SystemExit("The output must be outside the game assets directory.")
    cover_names = {"al1": "al1cov.jpg", "al2": "al2cov.jpg"} if covers else {}
    for name in cover_names.values():
        if not (covers / name).is_file():
            raise SystemExit(f"Missing cover: {covers / name}")
    font_files = ("PressStart2P-Regular.ttf", "OFL.txt") if fonts else ()
    for name in font_files:
        if not (fonts / name).is_file():
            raise SystemExit(f"Missing font file: {fonts / name}")
    output.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, GOOS="js", GOARCH="wasm")
    goroot = Path(subprocess.check_output([go, "env", "GOROOT"], text=True, cwd=source.parent).strip())
    subprocess.run([go, "build", "-o", str(output / "againrom.wasm"), "./cmd/againrom"],
                   cwd=source.parent, env=env, check=True)
    for name in ("index.html", "launcher.css", "launcher.js", "audio.js", "pointer.js", "fs.js", "editions.json",
                 "serve.py", "Start.cmd", "README.md"):
        shutil.copyfile(source / name, output / name)
    if cover_names:
        index = output / "index.html"
        page = index.read_text(encoding="utf-8")
        for edition, name in cover_names.items():
            shutil.copyfile(covers / name, output / name)
            page = page.replace(f"<!-- cover:{edition} -->",
                                f'<img class="cover" src="{name}" alt="">')
        index.write_text(page, encoding="utf-8")
    if font_files:
        (output / "fonts").mkdir(exist_ok=True)
        for name in font_files:
            shutil.copyfile(fonts / name, output / "fonts" / name)
        css = output / "launcher.css"
        css.write_text(
            '@font-face { font-family: "Press Start 2P"; '
            'src: url("fonts/PressStart2P-Regular.ttf") format("truetype"); font-display: swap; }\n'
            + css.read_text(encoding="utf-8"),
            encoding="utf-8",
        )
    shutil.copyfile(goroot / "lib/wasm/wasm_exec.js", output / "wasm_exec.js")
    shutil.copyfile(goroot / "LICENSE", output / "LICENSE-Go.txt")
    if assets is None:
        return

    catalog = json.loads((source / "editions.json").read_text(encoding="utf-8-sig"))
    for edition, entry in catalog.items():
        install = assets / edition
        files = {path.relative_to(install).as_posix().lower(): path
                 for path in install.rglob("*") if path.is_file()}
        missing = set(entry["required"]) - files.keys()
        if missing:
            raise SystemExit(f"{install}: missing {', '.join(sorted(missing))}")
        root = output / "game-data" / edition
        manifest = []
        for name in entry["required"] + entry["optional"]:
            destination = root / name
            if name not in files:
                destination.unlink(missing_ok=True)
                continue
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(files[name], destination)
            manifest.append({"name": name, "size": destination.stat().st_size})
        (root / "manifest.json").write_text(json.dumps({"files": manifest}, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build AgainROM for a static web server.")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--assets", type=Path, help="Local directory containing al1 and al2 installs")
    parser.add_argument("--go", default="go")
    parser.add_argument("--covers", type=Path, help="Local directory containing al1cov.jpg and al2cov.jpg")
    parser.add_argument("--fonts", type=Path, help="Local directory containing Press Start 2P and OFL.txt")
    args = parser.parse_args()
    build(args.out.resolve(), args.assets, args.go, args.covers, args.fonts)
