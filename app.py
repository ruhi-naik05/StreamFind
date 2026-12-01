import os
import sqlite3
import requests
from dotenv import load_dotenv
from flask import Flask, request
from flask_cors import CORS

load_dotenv()
API_KEY = os.getenv("TMDB_API_KEY")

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

# ---------- ROUTES ----------
@app.route("/")
def home():
    return "StreamFind backend is running!"

@app.route("/search")
def search():
    title = request.args.get("title")
    response = requests.get(
        "https://api.themoviedb.org/3/search/movie",
        params={"api_key": API_KEY, "query": title},
        timeout=10,
    )
    results = response.json().get("results", [])

    if not results:
        return {"title": title, "platforms": [], "error": "Not found"}

    movie = results[0]

    # save this search in the database
    conn = get_db()
    conn.execute("INSERT INTO searches (title) VALUES (?)", (movie["title"],))
    conn.commit()
    conn.close()

    providers_response = requests.get(
        f"https://api.themoviedb.org/3/movie/{movie['id']}/watch/providers",
        params={"api_key": API_KEY},
        timeout=10,
    )
    providers = providers_response.json().get("results", {}).get("IN", {})

    platforms = []
    for p in providers.get("flatrate", []):
        name = p["provider_name"]
        platforms.append({"name": name, "price": PRICES.get(name)})

    platforms.sort(key=lambda x: (x["price"] is None, x["price"] or 0))
    return {"title": movie["title"], "platforms": platforms}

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