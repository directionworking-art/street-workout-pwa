import threading
from fastapi import FastAPI
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from db import init_db
from routers import auth_router, spots, workout

app = FastAPI(title="Street Workout API")


@app.on_event("startup")
def on_startup():
    threading.Thread(target=init_db, daemon=True).start()


app.mount("/static", StaticFiles(directory="static"), name="static")
app.include_router(auth_router.router)
app.include_router(workout.router)
app.include_router(spots.router)


@app.get("/", include_in_schema=False)
def root():
    return FileResponse("static/index.html")


@app.get("/sw.js", include_in_schema=False)
def service_worker():
    return FileResponse("static/sw.js", media_type="application/javascript")


@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return FileResponse("static/icon.svg", media_type="image/svg+xml")


@app.get("/.well-known/assetlinks.json", include_in_schema=False)
def assetlinks():
    return JSONResponse(
        content=[
            {
                "relation": ["delegate_permission/common.handle_all_urls"],
                "target": {
                    "namespace": "android_app",
                    "package_name": "com.onrender.street_workout_pwa.twa",
                    "sha256_cert_fingerprints": [
                        "B7:D6:D0:BA:F2:34:A4:F0:D9:BE:13:98:75:B0:C8:02:CC:C1:D4:9E:ED:3F:0F:B7:CD:04:1B:8C:B2:3B:E6:F6"
                    ],
                },
            }
        ]
    )


@app.get("/privacy", include_in_schema=False)
def privacy_policy():
    html = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Privacy Policy — Street Workout</title>
  <style>
    body { font-family: -apple-system, sans-serif; max-width: 680px; margin: 24px auto; padding: 0 16px; background: #0b0f17; color: #f1f5f9; line-height: 1.6; }
    h1, h2 { color: #60a5fa; }
    a { color: #34d399; }
  </style>
</head>
<body>
  <h1>Privacy Policy — Street Workout</h1>
  <p>Last updated: November 2026</p>
  <h2>1. Data We Collect</h2>
  <p>Street Workout collects only the information necessary to provide workout tracking and spot mapping features: your email address (for account authentication), workout plans, exercise logs, and optional workout spot coordinates that you choose to save.</p>
  <h2>2. Location Data</h2>
  <p>Location access is optional and used solely when you tap "My GPS location" to center the map or record coordinates of an outdoor workout park.</p>
  <h2>3. Data Sharing &amp; Deletion</h2>
  <p>We do not sell or share your personal data with third-party advertisers. You can delete your workout plans, logs, and added spots directly inside the app at any time.</p>
  <p><a href="/">← Back to Street Workout</a></p>
</body>
</html>"""
    return HTMLResponse(html)
