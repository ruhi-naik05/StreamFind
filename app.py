import os
import sqlite3
import requests
from dotenv import load_dotenv
from flask import Flask, request
from flask_cors import CORS

load_dotenv()
API_KEY = os.getenv("TMDB_API_KEY")

DEFAULT_PRICE = 99   # price used for any platform that isn't in PRICES
IMAGE_BASE = "https://image.tmdb.org/t/p/w500"   # TMDB's poster server (500px wide)

# TMDB's main address, then a backup address
TMDB_HOSTS = [
    "https://api.themoviedb.org/3",
    "https://api.tmdb.org/3",
]

PRICES = {
    "Netflix": 199,
    "Netflix Standard with Ads": 149,
    "Amazon Prime Video": 299,
    "Amazon Prime Video with Ads": 299,
    "Apple TV Plus": 199,
    "Disney Plus": 149,
    "JioHotstar": 149,
    "Lionsgate Play": 99,
    "Zee5": 99,
    "Sony Liv": 149,
    "Discovery Plus": 99,
    "Mubi": 199,
    "MX Player": 129,
    "Tubi TV": 179,
    "Eros Now": 49,
    "Hungama Play": 99,
    "Crunchyroll": 79,
    "Hidive": 99,
    "Animax": 49,
    "Muse India": 0,
    "Netflix Kids": 149,
}

# Each mood is matched to real TMDB genres. "|" means "any of these".
# 35 Comedy, 10751 Family, 16 Animation, 18 Drama, 28 Action, 53 Thriller,
# 12 Adventure, 878 Sci-Fi, 27 Horror, 99 Documentary, 10402 Music, 10749 Romance
MOOD_GENRES = {
    "Happy": "35|10751|16",
    "Sad": "18",
    "Excited": "28|53|12|878|27",
    "Relaxed": "99|10402",
    "Romantic": "10749",
}

app = Flask(__name__)
CORS(app)

# ---------- DATABASE ----------
DB_FILE = "streamfind.db"

def get_db():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS notify (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL,
            title TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(email, title)
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS searches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    conn.close()

init_db()

# ---------- TMDB HELPER ----------
def tmdb_get(path, params=None):
    """Calls TMDB. Tries each address and prints the real error if it fails."""
    all_params = dict(params or {})
    all_params["api_key"] = API_KEY
    last_error = None
    for host in TMDB_HOSTS:
        try:
            response = requests.get(host + path, params=all_params, timeout=10)
            return response.json()
        except (requests.RequestException, ValueError) as e:
            print("TMDB request failed:", host, "->", repr(e))
            last_error = e
    raise last_error

# ---------- ROUTES ----------
@app.route("/")
def home():
    return "StreamFind backend is running!"

@app.route("/search")
def search():
    title = (request.args.get("title") or "").strip()
    if not title:
        return {"title": "", "platforms": [], "error": "Not found"}

    if not API_KEY:
        print("TMDB_API_KEY is missing. Check your .env file.")
        return {"title": title, "platforms": [], "error": "TMDB_API_KEY is missing in your .env file."}

    try:
        data = tmdb_get("/search/movie", {"query": title})

        # TMDB sends an error message when the API key is wrong
        if "results" not in data:
            print("TMDB error:", data)
            reason = data.get("status_message", "check your TMDB_API_KEY in .env")
            return {"title": title, "platforms": [], "error": "TMDB error: " + reason}

        results = data["results"]
        if not results:
            return {"title": title, "platforms": [], "error": "Not found"}

        movie = results[0]
        providers_data = tmdb_get(f"/movie/{movie['id']}/watch/providers")
        providers = providers_data.get("results", {}).get("IN", {})

    except Exception as e:
        print("Network error:", repr(e))
        return {
            "title": title,
            "platforms": [],
            "error": "Couldn't reach TMDB from this computer. Check the Flask terminal for the exact reason.",
        }

    platforms = []
    seen = set()

    # FREE platforms: "free" = no ads, "ads" = free with ads
    for kind in ("free", "ads"):
        for p in providers.get(kind, []):
            name = p["provider_name"]
            if (name, True) in seen:
                continue
            seen.add((name, True))
            platforms.append({"name": name, "price": 0, "free": True, "with_ads": kind == "ads"})

    # PAID platforms (subscription)
    for p in providers.get("flatrate", []):
        name = p["provider_name"]
        if (name, False) in seen:
            continue
        seen.add((name, False))
        platforms.append({"name": name, "price": PRICES.get(name, DEFAULT_PRICE), "free": False})

    # free first, then cheapest
    platforms.sort(key=lambda x: (not x["free"], x["price"]))

    release_date = movie.get("release_date") or ""
    poster_path = movie.get("poster_path")
    return {
        "title": movie["title"],
        "year": release_date[:4],
        "release_date": release_date,
        "overview": movie.get("overview") or "",
        "poster": IMAGE_BASE + poster_path if poster_path else None,
        "link": providers.get("link"),
        "platforms": platforms,
    }

@app.route("/recommend")
def recommend():
    mood = request.args.get("mood", "Happy")
    free_only = request.args.get("free") == "1"

    genres = MOOD_GENRES.get(mood)
    if not genres:
        return {"movies": [], "error": "Unknown mood."}

    if not API_KEY:
        return {"movies": [], "error": "TMDB_API_KEY is missing in your .env file."}

    # only movies that stream in India (free only = no subscription needed)
    monetization = "free|ads" if free_only else "flatrate|free|ads"

    try:
        data = tmdb_get("/discover/movie", {
            "with_genres": genres,
            "watch_region": "IN",
            "with_watch_monetization_types": monetization,
            "sort_by": "popularity.desc",
            "vote_count.gte": 300,
            "include_adult": "false",
        })
    except Exception as e:
        print("Recommend error:", repr(e))
        return {"movies": [], "error": "Couldn't reach TMDB from this computer."}

    if "results" not in data:
        print("TMDB error:", data)
        return {"movies": [], "error": "TMDB error: " + data.get("status_message", "unknown")}

    movies = []
    for m in data["results"][:6]:
        release_date = m.get("release_date") or ""
        movies.append({"title": m["title"], "year": release_date[:4]})

    return {"movies": movies}

@app.route("/notify", methods=["POST"])
def notify():
    data = request.get_json() or {}
    email = (data.get("email") or "").strip()
    title = (data.get("title") or "").strip()

    if "@" not in email or not title:
        return {"ok": False, "error": "Enter a valid email and movie."}, 400

    conn = get_db()
    try:
        conn.execute("INSERT INTO notify (email, title) VALUES (?, ?)", (email, title))
        conn.commit()
        message = "Done! We'll remember this one."
    except sqlite3.IntegrityError:
        message = "You're already on the list for this movie."
    finally:
        conn.close()

    return {"ok": True, "message": message}

@app.route("/trending")
def trending():
    conn = get_db()
    rows = conn.execute("""
        SELECT title, COUNT(*) AS count
        FROM searches
        GROUP BY title
        ORDER BY count DESC
        LIMIT 5
    """).fetchall()
    conn.close()
    return {"trending": [{"title": r["title"], "count": r["count"]} for r in rows]}

@app.route("/log", methods=["POST"])
def log_search():
    data = request.get_json() or {}
    title = (data.get("title") or "").strip()
    if title:
        conn = get_db()
        conn.execute("INSERT INTO searches (title) VALUES (?)", (title,))
        conn.commit()
        conn.close()
    return {"ok": True}

if __name__ == "__main__":
    app.run(debug=True)