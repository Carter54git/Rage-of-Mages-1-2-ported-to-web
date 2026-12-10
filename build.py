import argparse
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

UPSTREAM = "https://github.com/againrom/againrom-engine.git"
REVISION = "968bd7c142dbedef22380c3ace2bc494fa5b44bc"
ROOT = Path(__file__).resolve().parent


def run(*args, cwd):
    subprocess.run(args, cwd=cwd, check=True)


def main():
    parser = argparse.ArgumentParser(description="Build both Rage of Mages editions for the web.")
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    parser.add_argument("--assets", type=Path, help="Local install directory with al1 and al2 subdirectories")
    parser.add_argument("--covers", type=Path, help="Optional directory containing the two launcher covers")
    parser.add_argument("--fonts", type=Path, help="Optional directory containing the launcher font and its license")
    parser.add_argument("--go", default="go")
    args = parser.parse_args()
    command = [sys.executable, "web/build.py", "--out", str(args.out.resolve()), "--go", args.go]
    for name in ("assets", "covers", "fonts"):
        path = getattr(args, name)
        if path is not None:
            command.extend(["--" + name, str(path.resolve())])

    with tempfile.TemporaryDirectory(prefix="againrom-web-") as work:
        run("git", "init", "--quiet", cwd=work)
        run("git", "fetch", "--quiet", "--depth=1", UPSTREAM, REVISION, cwd=work)
        run("git", "-c", "core.autocrlf=false", "checkout", "--quiet", "--detach", "FETCH_HEAD", cwd=work)
        run("git", "apply", "--whitespace=nowarn", str(ROOT / "patches/againrom-web.patch"), cwd=work)
        shutil.copytree(ROOT / "web", Path(work) / "web")
        run(*command, cwd=work)
        for name in ("LICENSE", "THIRD_PARTY_NOTICES.md"):
            shutil.copyfile(Path(work) / name, args.out / name)
        shutil.copytree(Path(work) / "LICENSES", args.out / "LICENSES", dirs_exist_ok=True)


if __name__ == "__main__":
    main()
