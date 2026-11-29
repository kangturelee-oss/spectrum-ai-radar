"""Fetch and verify the GSAP files used by Spectrum's frontend."""

from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen


VERSION = "3.15.1"
CDN = f"https://cdn.jsdelivr.net/npm/gsap@{VERSION}/dist"
VENDOR = Path(__file__).resolve().parents[1] / "vendor"
FILES = {
    "gsap": "3d1bea374ab1b703cc5c4105358eec63c4465efdc573931dc116e34a0a190c1b",
    "DrawSVGPlugin": "e950c5fb54281dcc8b17212b6e5d2b1dc225c1f7e214192a804ca83a8a8ef2e6",
    "MotionPathPlugin": "695284c76e8a558f37ffd45a98ea790ccc6769d636e53a86406e457b248108d4",
    "SplitText": "7b299a6b26b36fd5ce1c0712f31d6d25f98f9a9860778c2d3a78ce8f880f2edf",
}


def main():
    VENDOR.mkdir(exist_ok=True)
    for name, digest in FILES.items():
        target = VENDOR / f"{name}-{VERSION}.min.js"
        if target.is_file() and sha256(target.read_bytes()).hexdigest() == digest:
            continue
        with urlopen(f"{CDN}/{name}.min.js", timeout=20) as response:
            data = response.read(256 * 1024)
        if sha256(data).hexdigest() != digest:
            raise SystemExit(f"Checksum mismatch for {target.name}")
        with NamedTemporaryFile(dir=VENDOR, delete=False) as temporary:
            temporary_path = Path(temporary.name)
            try:
                temporary.write(data)
                temporary.close()
                temporary_path.chmod(0o644)
                temporary_path.replace(target)
            finally:
                temporary_path.unlink(missing_ok=True)
    print(f"GSAP {VERSION} assets verified in {VENDOR}")


if __name__ == "__main__":
    main()
