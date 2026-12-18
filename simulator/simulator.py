import json, os, random, time, urllib.request

API = os.getenv("API_URL", "http://backend:8000")
INTERVAL = int(os.getenv("INTERVAL", "5"))

devices = {
    "dev-001": [28.0, 60.0],
    "dev-002": [30.0, 45.0],
    "dev-003": [31.0, 70.0],
}

print(f"Simulator started -> {API} (har {INTERVAL} sec)", flush=True)

while True:
    for dev, state in devices.items():
        state[0] = round(min(40, max(20, state[0] + random.uniform(-0.8, 0.9))), 1)
        state[1] = round(min(90, max(30, state[1] + random.uniform(-2, 2))), 1)

        body = json.dumps({"device_id": dev, "temperature": state[0], "humidity": state[1]}).encode()
        req = urllib.request.Request(f"{API}/telemetry", data=body,
                                     headers={"Content-Type": "application/json"})
        try:
            urllib.request.urlopen(req, timeout=10)
            print(f"{dev}: {state[0]}C  {state[1]}%", flush=True)
        except Exception as e:
            print(f"{dev}: failed - {e}", flush=True)

    time.sleep(INTERVAL)