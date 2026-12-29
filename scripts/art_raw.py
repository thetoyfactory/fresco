"""Raw Art Mode channel check: does the TV answer on each port, with and without
a token? Logs every message. Usage: scripts/art-test.sh --raw"""
import base64
import json
import os
import ssl
import time
import uuid

import websocket  # websocket-client

IP = os.environ.get("TV_IP", "192.168.1.138")
HOME = os.path.expanduser("~/.cache/fresco")
NAME = base64.b64encode(b"Fresco").decode()
token = open(os.path.join(HOME, "frame-token.txt")).read().strip()


def short(msg):
    try:
        m = json.loads(msg)
        for c in m.get("data", {}).get("clients", []) if isinstance(m.get("data"), dict) else []:
            c.get("attributes", {}).pop("token", None)  # keep tokens out of the output
        return json.dumps(m)[:300]
    except Exception:
        return repr(msg)[:300]


def probe(port, with_token, listen=8):
    scheme = "wss" if port == 8002 else "ws"
    url = f"{scheme}://{IP}:{port}/api/v2/channels/com.samsung.art-app?name={NAME}"
    if with_token:
        url += f"&token={token}"
    label = f"port {port}, {'with' if with_token else 'no'} token"
    print(f"\n== {label}", flush=True)
    try:
        ws = websocket.create_connection(url, timeout=3, sslopt={"cert_reqs": ssl.CERT_NONE})
    except Exception as e:
        print(f"  connect failed: {type(e).__name__}: {e}")
        return
    rid = str(uuid.uuid4())
    sent = False
    end = time.time() + listen
    while time.time() < end:
        # Ask for the API version once the channel is up (after ready, or after 2s anyway).
        if not sent and time.time() > end - listen + 2:
            req = {"request": "get_api_version", "id": rid, "request_id": rid}
            ws.send(json.dumps({"method": "ms.channel.emit", "params": {"event": "art_app_request", "to": "host", "data": json.dumps(req)}}))
            print("  → get_api_version", flush=True)
            sent = True
        try:
            msg = ws.recv()
            print(f"  ← {short(msg)}", flush=True)
            if '"ms.channel.ready"' in msg and not sent:
                end = time.time() + listen - 2
                req = {"request": "get_api_version", "id": rid, "request_id": rid}
                ws.send(json.dumps({"method": "ms.channel.emit", "params": {"event": "art_app_request", "to": "host", "data": json.dumps(req)}}))
                print("  → get_api_version", flush=True)
                sent = True
        except websocket.WebSocketTimeoutException:
            pass
        except Exception as e:
            print(f"  closed: {type(e).__name__}: {e}")
            break
    ws.close()


for port, with_token in [(8002, False), (8002, True), (8001, False)]:
    probe(port, with_token)
