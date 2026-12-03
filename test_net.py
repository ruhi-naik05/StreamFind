import os
import requests
from dotenv import load_dotenv

load_dotenv()
key = os.getenv("TMDB_API_KEY")

for url in [
    "https://www.google.com",
    "https://api.themoviedb.org/3/configuration",
    "https://api.tmdb.org/3/configuration",
]:
    try:
        r = requests.get(url, params={"api_key": key}, timeout=10)
        print("OK  ", r.status_code, url)
    except Exception as e:
        print("FAIL", url, repr(e))