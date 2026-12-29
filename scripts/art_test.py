"""Probe the Frame's Art Mode service from a computer on the same network.

Runs each step on its own, so one failure doesn't hide the rest, and logs the
raw websocket traffic. Usage: scripts/art-test.sh (sets up Python for you).
"""
import logging
import os
import sys
import time

from samsungframetv import SamsungTVWS

IP = os.environ.get("TV_IP", "192.168.1.138")
HOME = os.path.expanduser("~/.cache/fresco")
LOG = os.path.join(HOME, "art-test.log")
IMAGE = os.path.join(HOME, "test.jpg")

logging.basicConfig(
    level=logging.DEBUG,
    format="%(asctime)s %(name)s %(levelname)s %(message)s",
    handlers=[logging.FileHandler(LOG, mode="w")],
)
log = logging.getLogger("art-test")


def say(line):
    print(line, flush=True)
    log.info(line)


def step(name, fn):
    started = time.time()
    try:
        result = fn()
        say(f"  ✓ {name}: {result!r:.300} ({time.time() - started:.1f}s)")
        return result
    except Exception as e:  # noqa: BLE001 - we want to see every failure
        say(f"  ✗ {name}: {type(e).__name__}: {e} ({time.time() - started:.1f}s)")
        log.exception(name)
        return None


say(f"Fresco Art Mode test — TV {IP}")
tv = SamsungTVWS(IP, port=8002, token_file=os.path.join(HOME, "frame-token.txt"), name="Fresco", timeout=15)
art = tv.art()

step("pair (accept on the TV if asked)", lambda: bool(art.pair(timeout=30)))
step("art service supported", art.supported)
step("api version", art.get_api_version)
step("art mode on?", art.get_artmode)
step("device info", art.get_device_info)
step("currently showing", art.get_current)
step("images on the TV", lambda: len(art.available() or []))

if "--no-upload" not in sys.argv:
    data = open(IMAGE, "rb").read()
    say(f"Uploading a test image ({len(data) // 1024} KB)…")
    cid = step("upload", lambda: art.upload(data, file_type="JPEG", matte="none"))
    if cid:
        step("show it", lambda: art.select_image(cid, show=True))
        step("currently showing", art.get_current)

say(f"Done. Full log: {LOG}")
