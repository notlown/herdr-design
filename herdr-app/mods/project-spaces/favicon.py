"""Return the project's first favicon as a bounded, content-addressed image."""
import base64
import hashlib
import json
from pathlib import Path
import sys

def favicon(root):
    root = Path(root).resolve()
    for folder in ("app", "src/app", "public", "static", "", "public/assets/img",
                   "public/assets/images", "public/images", "public/img", "public/icons", "assets", "static/img"):
        directory = root / folder
        for stem in ("favicon", "icon", "apple-touch-icon", "favicon*"):
            for ext in ("svg", "png", "ico", "webp"):
                for path in sorted(directory.glob(f"{stem}.{ext}")):
                    try:
                        path.resolve().relative_to(root)
                        if not path.is_file() or not 0 < path.stat().st_size <= 192 * 1024:
                            continue
                        data = path.read_bytes()
                    except (OSError, ValueError, RuntimeError):
                        continue
                    return [hashlib.sha256(data).hexdigest() + "." + ext,
                            base64.b64encode(data).decode("ascii")]
    return None

if __name__ == "__main__":
    print(json.dumps(favicon(sys.argv[1])))
