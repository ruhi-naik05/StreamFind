// ===================== SETTINGS =====================
// If you open the site through Flask (127.0.0.1:5000) you can leave this empty.
// If you use Live Server, keep it as the Flask address.
const API = "http://127.0.0.1:5000";

// ===================== PLATFORMS & DEMO DATA =====================
// free: true     = no subscription is needed.
// extra: true    = not shown in the "My subscriptions" sidebar.
// quality        = the best picture quality the platform offers (depends on plan and device).
const PLATFORMS = {
  netflix:  { name: "Netflix",     price: 199, quality: "4K",      url: "https://www.netflix.com" },
  prime:    { name: "Prime Video", price: 149, quality: "4K",      url: "https://www.primevideo.com" },
  hotstar:  { name: "JioHotstar",  price: 149, quality: "4K",      url: "https://www.hotstar.com" },
  zee5:     { name: "ZEE5",        price: 99,  quality: "Full HD", url: "https://www.zee5.com" },
  sonyliv:  { name: "SonyLIV",     price: 99,  quality: "Full HD", url: "https://www.sonyliv.com" },
  mxplayer: { name: "MX Player",   price: 0,   quality: "HD",      url: "https://www.mxplayer.in", free: true, extra: true },
  youtube:  { name: "YouTube",     price: 0,   quality: "Full HD", url: "https://www.youtube.com/movies", free: true, extra: true }
};

// Best quality for platforms that TMDB reports (anything not listed shows "HD")
const QUALITY_BY_NAME = {
  "Netflix": "4K",
  "Netflix Standard with Ads": "Full HD",
  "Amazon Prime Video": "4K",
  "Amazon Prime Video with Ads": "Full HD",
  "Apple TV Plus": "4K",
  "Disney Plus": "4K",
  "JioHotstar": "4K",
  "Zee5": "Full HD",
  "Sony Liv": "Full HD",
  "Mubi": "Full HD",
  "Crunchyroll": "Full HD",
  "MX Player": "HD"
};

// Matches TMDB's platform names to the ones in the sidebar
const NAME_TO_KEY = {
  "Netflix": "netflix",
  "Netflix Standard with Ads": "netflix",
  "Amazon Prime Video": "prime",
  "Amazon Prime Video with Ads": "prime",
  "JioHotstar": "hotstar",
  "Zee5": "zee5",
  "Sony Liv": "sonyliv",
  "MX Player": "mxplayer"
};

const MOVIES = [
  { title: "Monsoon Express", genre: "Thriller",    meta: "2024 · Thriller · 2h 05m",
    overview: "A night train, a missing ledger and twelve passengers who all have a reason to lie.",
    on: ["netflix", "prime", "zee5"] },
  { title: "The Last Reel",   genre: "Drama",       meta: "2023 · Drama · 1h 52m",
    overview: "A small-town projectionist fights to keep the town cinema open for one more season.",
    on: ["prime", "sonyliv", "hotstar", "netflix"] },
  { title: "Coastal Road",    genre: "Adventure",   meta: "2025 · Adventure · 2h 18m",
    overview: "Two cousins drive the full length of the western coast in a borrowed jeep.",
    on: ["hotstar", "zee5", "mxplayer"] },
  { title: "Sunday Chai",     genre: "Comedy",      meta: "2024 · Comedy · 1h 38m",
    overview: "A family reunion goes sideways over one very long cup of tea.",
    on: ["zee5", "sonyliv", "mxplayer"] },
  { title: "Letters to Goa",  genre: "Romance",     meta: "2023 · Romance · 2h 02m",
    overview: "Two pen pals finally meet on a rainy beach town weekend.",
    on: ["netflix", "hotstar", "youtube"] },
  { title: "Northern Lights", genre: "Documentary", meta: "Upcoming · Documentary · 1h 40m",
    overview: "A year of aurora chasing across the Arctic.",
    on: [], estimate: "January 2027", estPlatform: "Netflix" },
  { title: "Midnight Ferry",  genre: "Thriller",    meta: "Upcoming · Thriller · 1h 58m",
    overview: "The last ferry of the night carries one passenger too many.",
    on: [], estimate: "March 2027", estPlatform: "Prime Video" }
];

const FLOATING_MOVIES = [
  "Monsoon Express",
  "The Last Reel",
  "Interstellar",
  "Northern Lights"
];

const MOODS = {
  Happy:    "Light, feel-good picks.",
  Sad:      "For a good cry or a heart-to-heart.",
  Excited:  "Fast, edge-of-your-seat picks.",
  Relaxed:  "Calm and easy watching.",
  Romantic: "Sweet stories for a cosy night."
};

// ===================== STATE =====================
const state = {
  query: "Monsoon Express",
  mood: "Happy",
  subs: { prime: true },
  freeOnly: false,     // true = show only free platforms
  notified: {},        // movie title -> true when an alert is saved
  currentMovie: null,
  error: "",
  loading: false,
  searchToken: 0
};

const moodCache = {};  // remembers the picks for each mood so we don't ask twice

const $ = (id) => document.getElementById(id);

// Makes text safe to put inside HTML
function esc(text) {
  return String(text).replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// ===================== DATABASE: TRENDING =====================

// Show the most searched movies from the database
function loadTrending() {
  const box = $("trending");
  if (!box) return;

  fetch(API + "/trending")
    .then((r) => r.json())
    .then((d) => {
      box.innerHTML = "";
      if (!d.trending || d.trending.length === 0) {
        box.innerHTML = '<span class="trend-empty">Nothing yet. Search for some movies!</span>';
        return;
      }
      d.trending.forEach((m, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "trend-card";
        b.dataset.action = "pick";   // the click code below opens the movie
        b.dataset.value = m.title;
        b.innerHTML =
          '<span class="trend-rank">' + (i + 1) + '</span>' +
          '<span><span class="trend-title"></span><span class="trend-count"></span></span>';
        b.querySelector(".trend-title").textContent = m.title;
        b.querySelector(".trend-count").textContent =
          m.count + (m.count === 1 ? " search" : " searches");
        box.appendChild(b);
      });
    })
    .catch(() => {
      box.innerHTML = '<span class="trend-empty">Trending is unavailable right now.</span>';
    });
}

// Save a search in the database, then refresh Trending
function logSearch(title) {
  fetch(API + "/log", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: title })
  })
    .then(() => loadTrending())
    .catch(() => {});
}

// ===================== DATABASE: NOTIFY ME =====================

// Save an email for "notify me". Resolves to true if it was saved.
function notifyMe(title) {
  const email = prompt("Your email:");
  if (!email) return Promise.resolve(false);

  return fetch(API + "/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email, title: title })
  })
    .then((r) => r.json())
    .then((d) => {
      alert(d.message || d.error);
      return !!d.ok;
    })
    .catch(() => {
      alert("Couldn't reach the server. Is Flask running?");
      return false;
    });
}

// ===================== SEARCH =====================
// Only the demo movies are matched locally. Short searches go to TMDB.
function findLocalMovie(q) {
  const clean = q.trim().toLowerCase();
  if (!clean) return null;
  return (
    MOVIES.find((m) => m.title.toLowerCase() === clean) ||
    (clean.length >= 4 ? MOVIES.find((m) => m.title.toLowerCase().startsWith(clean)) : null) ||
    null
  );
}

// Ask the Flask backend (TMDB) for the real details and platforms
async function fetchExternalMovie(query) {
  const res = await fetch(API + "/search?title=" + encodeURIComponent(query));
  if (!res.ok) throw new Error("The server had a problem (error " + res.status + "). Check the Flask terminal.");

  const data = await res.json();
  if (data.error === "Not found") return null;   // movie not found
  if (data.error) throw new Error(data.error);   // real problem, show it

  // Turn TMDB's platform list into our platform keys
  const on = [];
  data.platforms.forEach((p) => {
    const baseKey = NAME_TO_KEY[p.name] || p.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    // the free version of a platform gets its own key, so it never changes the paid one
    const key = p.free ? baseKey + "-free" : baseKey;
    if (on.includes(key)) return;                // already added

    if (!PLATFORMS[key]) {
      // a platform that isn't in the sidebar, add it just for this result
      const base = PLATFORMS[baseKey];
      PLATFORMS[key] = { name: p.name, url: (base && base.url) || data.link || "#", extra: true };
    }
    PLATFORMS[key].price = p.price;
    PLATFORMS[key].quality = QUALITY_BY_NAME[p.name] || "HD";
    if (p.free) {
      PLATFORMS[key].free = true;                // no subscription needed
      PLATFORMS[key].withAds = p.with_ads;       // true = free with ads
    }
    on.push(key);
  });

  return {
    title: data.title,
    genre: "Movie",
    meta: data.year ? data.year + " · Movie" : "Movie",
    overview: data.overview || "No synopsis available yet.",
    poster: data.poster,                         // the poster picture address (or null)
    on,                                          // empty list = not streaming in India yet
    releaseDate: data.release_date
  };
}

// log = true means this search is saved in the database
async function resolveSearch(query, log = true) {
  const trimmed = query.trim();
  const token = ++state.searchToken;
  state.error = "";

  if (!trimmed) {
    state.currentMovie = null;
    state.loading = false;
    render();
    return;
  }

  const local = findLocalMovie(trimmed);
  if (local) {
    state.currentMovie = local;
    state.loading = false;
    render();
    if (log) logSearch(local.title);
    return;
  }

  state.loading = true;
  renderResult();

  try {
    const ext = await fetchExternalMovie(trimmed);
    if (token !== state.searchToken) return;
    if (ext) {
      state.currentMovie = ext;
      if (log) logSearch(ext.title);             // only real movies are saved
    } else {
      state.currentMovie = null;
      state.error = `No movie found for “${trimmed}”. Check the spelling and try again.`;
    }
  } catch (err) {
    if (token !== state.searchToken) return;
    state.currentMovie = null;
    if (err instanceof TypeError) {
      state.error = "Couldn't reach the server. Is Flask running (py app.py)?";
    } else if (err instanceof SyntaxError) {
      state.error = "The server sent something unexpected. Check the Flask terminal.";
    } else {
      state.error = err.message;
    }
  } finally {
    if (token === state.searchToken) {
      state.loading = false;
      render();
    }
  }
}

function chip(label, active, action, value) {
  return `<button type="button" class="chip ${active ? "active" : ""}"
            aria-pressed="${active}" data-action="${action}" data-value="${value}">${label}</button>`;
}

// ===================== RENDER =====================
function renderFloatingMovies() {
  const activeTitle = state.currentMovie ? state.currentMovie.title.toLowerCase() : "";
  $("floatingMovies").innerHTML = FLOATING_MOVIES.map((title) => {
    const isActive =
      activeTitle === title.toLowerCase() ||
      state.query.trim().toLowerCase() === title.toLowerCase();
    return `<button type="button" class="float-movie ${isActive ? "active" : ""}"
              aria-pressed="${!!isActive}" data-action="pick" data-value="${title}">${title}</button>`;
  }).join("");
}

// The "Free only" switch under the search pills
function renderFreeToggle() {
  const b = $("freeToggle");
  if (!b) return;
  b.classList.toggle("active", state.freeOnly);
  b.setAttribute("aria-pressed", String(state.freeOnly));
  b.textContent = "Free only";
}

function renderSubs() {
  // only the main paid platforms are shown in the sidebar
  $("subs").innerHTML = Object.keys(PLATFORMS).filter((id) => !PLATFORMS[id].extra).map((id) => {
    const on = !!state.subs[id];
    return `<button type="button" class="sub ${on ? "active" : ""}" aria-pressed="${on}"
              data-action="sub" data-value="${id}">
              <span>${PLATFORMS[id].name}</span>
              <span>${on ? "Subscribed" : "Not subscribed"}</span>
            </button>`;
  }).join("");
}

function platformRows(movie) {
  return movie.on
    .map((id) => {
      const p = PLATFORMS[id];
      const free = !!p.free;
      const subscribed = !free && !!state.subs[id];
      return { p, free, subscribed, extra: free || subscribed ? 0 : p.price };
    })
    // free first, then platforms you already pay for, then cheapest
    .sort((a, b) => (b.free - a.free) || a.extra - b.extra || a.p.price - b.p.price);
}

function releasedHTML(movie) {
  const rows = platformRows(movie);
  const freeRows = rows.filter((r) => r.free);
  const paidRows = rows.filter((r) => !r.free);
  const covered = paidRows.filter((r) => r.subscribed).length;

  // build the summary sentence(s)
  const parts = [];
  if (freeRows.length) {
    parts.push(`Free to watch on ${freeRows.map((r) => r.p.name).join(" and ")}, no subscription needed.`);
  }
  if (state.freeOnly) {
    if (!freeRows.length) parts.push("This title has no free option in India right now.");
  } else if (covered > 0) {
    parts.push(`You also already subscribe to ${covered} of ${paidRows.length} paid platforms carrying this title, so there's no extra spending.`);
  } else if (paidRows.length) {
    const cheapest = paidRows.slice().sort((a, b) => a.p.price - b.p.price)[0].p;
    parts.push(freeRows.length
      ? `If you want a paid option, the cheapest is ${cheapest.name} at ₹${cheapest.price} per month.`
      : `Nothing you subscribe to carries this title. The cheapest way in is ${cheapest.name} at ₹${cheapest.price} per month.`);
  }
  const summary = parts.join(" ");

  // with "Free only" ON, hide the paid platforms
  const shown = state.freeOnly ? freeRows : rows;

  const rowsHTML = shown.length
    ? shown.map((r, i) => `
    <div class="row ${r.free ? "is-free" : ""}">
      <div class="rank">${i + 1}</div>
      <div class="row-info">
        <span class="row-name">${esc(r.p.name)}</span>
        ${r.free ? '<span class="tag tag-free">FREE</span>' : (i === 0 ? '<span class="tag tag-best">Best pick</span>' : "")}
        <span class="tag tag-quality" title="Best quality this platform offers">${esc(r.p.quality || "HD")}</span>
        ${r.subscribed ? '<span class="tag tag-covered">Already covered</span>' : ""}
        <div class="muted small">${r.free ? "No subscription needed" : (r.subscribed ? "Included in your current plan" : "Subscription needed")}</div>
      </div>
      <div class="row-price">
        <span class="price ${r.free ? "is-free" : ""}">${r.free ? "Free" : (r.subscribed ? "₹0 extra" : "₹" + r.p.price)}</span>
        <span class="muted small">${r.free ? (r.p.withAds === false ? "free, no ads" : "free with ads") : (r.subscribed ? "you already pay" : "per month")}</span>
      </div>
      <a class="btn-link" href="${esc(r.p.url)}" target="_blank" rel="noopener">${r.free ? "Watch free on " : "Watch on "}${esc(r.p.name)}</a>
    </div>`).join("")
    : `<div class="no-free">No free platform carries this title in India right now. Switch Free only off to see the paid options.</div>`;

  return {
    inCard: `<div><span class="badge-ok">Available in India</span></div>
             <div class="summary">${summary}</div>`,
    after: `<div class="list-head">
              <h3>${state.freeOnly ? "Free ways to watch" : "Available on, free and cheapest first"}</h3>
              <span class="muted small">${state.freeOnly ? "Paid platforms are hidden" : "Quality is the best the platform offers and depends on your plan"}</span>
            </div>${rowsHTML}`
  };
}

function upcomingHTML(movie) {
  const on = !!state.notified[movie.title];
  const action = on
    ? `<div class="notified">
         <div class="ok">You're on the list. We'll alert you the second it becomes available in India.</div>
       </div>`
    : `<button type="button" class="btn-notify" data-action="notify">Notify me when it's available</button>`;

  // Demo movies have a best-guess date. Real movies show the TMDB release date.
  let label, when, extra, note;
  if (movie.estimate) {
    label = "Our best guess";
    when = movie.estimate;
    extra = `<span>Most likely on <b>${movie.estPlatform}</b></span>`;
    note = `It's already on streaming abroad, and ${movie.estPlatform} usually brings these over within a couple of months. This is an estimate, not a confirmed date.`;
  } else {
    label = "Release date";
    when = movie.releaseDate
      ? new Date(movie.releaseDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })
      : "No date announced yet";
    extra = "";
    note = "It isn't on any subscription or free platform in India right now. Tap notify and we'll remember you.";
  }

  return `<div class="upcoming">
            <span class="pill">NOT STREAMING IN INDIA YET</span>
            <span class="muted small">${label}</span>
            <span class="big-date">${when}</span>
            ${extra}
            <p>${note}</p>
            ${action}
          </div>`;
}

function renderResult() {
  const box = $("result");

  if (state.loading) {
    box.innerHTML = `<div class="empty">
        <h2>Searching for “${esc(state.query.trim())}”…</h2>
        <p class="muted">Fetching movie details and streaming options.</p>
      </div>`;
    return;
  }

  if (state.error) {
    box.innerHTML = `<div class="empty">
        <h2>Hmm, nothing here</h2>
        <p class="muted">${esc(state.error)}</p>
      </div>`;
    return;
  }

  const movie = state.currentMovie;
  if (!movie) {
    box.innerHTML = `<div class="empty">
        <h2>Type a movie or show name</h2>
        <p class="muted">Search any title above or tap one of the quick movie pills.</p>
      </div>`;
    return;
  }

  const released = movie.on.length > 0;
  const parts = released ? releasedHTML(movie) : { inCard: "", after: upcomingHTML(movie) };

  // The poster sits on the left. The title text behind it is the placeholder
  // for movies without a poster (or when the picture can't load).
  box.innerHTML = `
    <div class="card movie">
      <div class="poster">
        <span class="poster-title">${esc(movie.title)}</span>
        ${movie.poster ? `<img src="${esc(movie.poster)}" alt="Poster of ${esc(movie.title)}" onerror="this.remove()">` : ""}
      </div>
      <div class="movie-info">
        <h2>${esc(movie.title)}</h2>
        <p class="muted small">${esc(movie.meta)}</p>
        <p>${esc(movie.overview)}</p>
        ${parts.inCard}
      </div>
    </div>
    ${released ? `<div style="display:flex;flex-direction:column;gap:12px">${parts.after}</div>` : parts.after}`;
}

// ===================== MOOD PICKS =====================

// Ask the backend for real movies that match a mood (cached per mood)
function getRecs(mood, free) {
  const key = mood + (free ? "-free" : "");
  if (!moodCache[key]) {
    moodCache[key] = fetch(API + "/recommend?mood=" + encodeURIComponent(mood) + (free ? "&free=1" : ""))
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        return d.movies;
      })
      .catch((err) => {
        delete moodCache[key];                   // try again next time
        throw err;
      });
  }
  return moodCache[key];
}

function renderRecs() {
  const box = $("recs");
  const mood = state.mood;
  const free = state.freeOnly;
  box.innerHTML = `<div class="no-free">Finding picks…</div>`;

  getRecs(mood, free)
    .then((movies) => {
      if (mood !== state.mood || free !== state.freeOnly) return;   // the choice changed meanwhile

      if (movies.length === 0) {
        box.innerHTML = `<div class="no-free">No ${free ? "free " : ""}picks for this mood in India right now. Try another mood.</div>`;
        return;
      }

      box.innerHTML = movies.map((m) => `
        <div class="rec">
          <h3>${esc(m.title)}</h3>
          <span class="muted small">${m.year ? esc(m.year) + " · Movie" : "Movie"}</span>
          <span class="small rec-status">${free ? "Free to watch in India, no subscription needed" : "Streaming in India. Tap to see where and the price."}</span>
          <a class="btn-link" href="#result" data-action="rec" data-value="${esc(m.title)}">See details</a>
        </div>`).join("");
    })
    .catch(() => {
      if (mood !== state.mood || free !== state.freeOnly) return;
      box.innerHTML = `<div class="no-free">Couldn't load picks. Is Flask running (py app.py)?</div>`;
    });
}

function renderMood() {
  $("moodLine").textContent = MOODS[state.mood];
  $("moods").innerHTML = Object.keys(MOODS)
    .map((m) => chip(m, state.mood === m, "mood", m)).join("");
  renderRecs();
}

function render() {
  renderFloatingMovies();
  renderFreeToggle();
  renderSubs();
  renderResult();
  renderMood();
}

// ===================== EVENTS =====================
function search() {
  state.query = $("searchInput").value;
  resolveSearch(state.query);
}

$("searchBtn").addEventListener("click", search);
$("searchInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") search();
});

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const value = el.dataset.value;

  switch (el.dataset.action) {
    case "pick":
    case "rec":
      state.query = value;
      $("searchInput").value = value;
      resolveSearch(value);
      break;
    case "sub":
      state.subs[value] = !state.subs[value];
      render();
      break;
    case "mood":
      state.mood = value;
      renderMood();
      break;
    case "free-only":
      state.freeOnly = !state.freeOnly;
      render();
      break;
    case "notify": {
      const movie = state.currentMovie;
      if (!movie || state.notified[movie.title]) break;
      notifyMe(movie.title).then((saved) => {
        if (saved) {
          state.notified[movie.title] = true;
          renderResult();
        }
      });
      break;
    }
  }
});

// Initial load (false = don't count the default movie as a search)
resolveSearch(state.query, false);
loadTrending();