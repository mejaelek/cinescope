// ============================================================
// CineScope — js/search.js
// Search page:current live search with debounce, recent searches,
// result rendering, OMDb enrichment & appealing.
// ============================================================
import {
  initGoogleAuth,
  loginWithGoogle,
  logoutGoogle,
  isGoogleSignedIn,
} from "./googleDrive.js?v=4";
import { syncFromDriveOnLogin } from "./storage.js";

import { searchMovies, getGenres } from "./api.js";
import { renderCards, showToast, openMovieModal } from "./ui.js";
import { addRecentSearch, getRecentSearches, updateBadge } from "./storage.js";

// ── DOM ──────────────────────────────────────────────────────
const searchInput = document.getElementById("search-input");
const searchBtn = document.getElementById("search-btn");
const searchGrid = document.getElementById("search-grid");
const resultsHeader = document.getElementById("results-header");
const resultsCount = document.getElementById("results-count");
const searchEmpty = document.getElementById("search-empty");
const noResults = document.getElementById("no-results");
const recentEl = document.getElementById("recent-searches");
const hamburger = document.getElementById("hamburger");
const mainNav = document.getElementById("main-nav");
const siteHeader = document.getElementById("site-header");
const googleBtn = document.getElementById("google-login-btn");
const googleText = document.getElementById("google-login-text");

// ── State ────────────────────────────────────────────────────
let debounceTimer = null;
let currentQuery = "";
let currentResults = [];

function updateGoogleButtonState() {
  if (isGoogleSignedIn()) {
    googleText.textContent = "Drive Connected";
    googleBtn.classList.add("connected");
  } else {
    googleText.textContent = "Sign In with Google";
    googleBtn.classList.remove("connected");
  }
}
googleBtn?.addEventListener("click", (e) => {
  e.preventDefault();
  if (isGoogleSignedIn()) {
    if (confirm("Disconnect Google Drive sync?")) {
      logoutGoogle();
    }
  } else {
    loginWithGoogle();
  }
});
// Initialize Google Auth immediately so tokenClient is ready before any user click
initGoogleAuth(
  async () => {
    showToast("Connected to Google Drive", "success");
    updateGoogleButtonState();
    await syncFromDriveOnLogin();
  },
  (err) => {
    if (err.type === "popup_closed") {
      showToast(
        "Sign-in cancelled or interrupted. Click again to complete.",
        "info",
      );
    } else if (err.type === "popup_failed_to_open") {
      showToast(
        "Pop-up was blocked by your browser. Please allow popups.",
        "error",
      );
    }
  },
);
updateGoogleButtonState();

window.addEventListener("load", async () => {
  if (isGoogleSignedIn()) {
    await syncFromDriveOnLogin();
  }
});

// ── Load Genres ─────────────────────────────────────────────

/**
 * Fetch a list of genres from TMDB and
 * populate the genre filter dropdown.
 * This is called on page load to ensure the genre list is available.
 * Uses the getGenres() function from api.js.
 */
async function loadGenres() {
  try {
    const data = await getGenres();

    const genreSelect = document.getElementById("genre-select");

    data.genres.forEach((genre) => {
      const option = document.createElement("option");

      option.value = genre.id;
      option.textContent = genre.name;
      genreSelect.appendChild(option);
    });
  } catch (err) {
    console.error("Failed to load genres:", err);
  }
}

// ── Search ───────────────────────────────────────────────────

// Filter results by genre.

function filterByGenre() {
  const genreSelect = document.getElementById("genre-select");
  const selectedGenre = genreSelect.value;

  if (!selectedGenre) {
    renderCards(searchGrid, currentResults, false);
    return;
  }

  const filteredResults = currentResults.filter((movie) =>
    movie.genre_ids?.includes(Number(selectedGenre)),
  );

  renderCards(searchGrid, filteredResults, false);
}

/**
 * Execute a search and display results.
 * Saves term to recent searches via localStorage.
 * @param {string} query
 */
async function doSearch(query) {
  query = query.trim();
  if (!query) return;
  currentQuery = query;

  // Show loading
  searchEmpty?.setAttribute("hidden", "");
  noResults?.setAttribute("hidden", "");
  searchGrid.innerHTML = `
    <div class="skeleton-card" aria-hidden="true"></div>
    <div class="skeleton-card" aria-hidden="true"></div>
    <div class="skeleton-card" aria-hidden="true"></div>
    <div class="skeleton-card" aria-hidden="true"></div>
  `;

  try {
    const data = await searchMovies(query);
    currentResults = (data.results || []).filter((m) => m.poster_path); // only with posters

    const results = currentResults;
    // Save to recent searches
    addRecentSearch(query);
    renderRecentSearches();

    if (results.length === 0) {
      searchGrid.innerHTML = "";
      noResults?.removeAttribute("hidden");
      resultsHeader?.setAttribute("hidden", "");
      return;
    }

    resultsHeader?.removeAttribute("hidden");
    if (resultsCount) {
      resultsCount.textContent = `${data.total_results?.toLocaleString() || results.length} results for "${query}"`;
    }

    //renderCards(searchGrid, results, false);
    filterByGenre();
  } catch (err) {
    searchGrid.innerHTML = `<p style="color:var(--clr-muted);grid-column:1/-1;padding:32px 0">
      Search failed. Please check your API keys.<br/><small>${err.message}</small>
    </p>`;
    console.error(err);
  }
}

// ── Event Listeners ──────────────────────────────────────────

// Search on button click
searchBtn?.addEventListener("click", () => doSearch(searchInput.value));

// Search on Enter key
searchInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") doSearch(searchInput.value);
});

// Debounced live search — triggers after 500ms of inactivity
searchInput?.addEventListener("input", () => {
  clearTimeout(debounceTimer);
  const q = searchInput.value.trim();
  if (q.length < 2) return;
  debounceTimer = setTimeout(() => doSearch(q), 500);
});

// Focus: expand input
searchInput?.addEventListener("focus", () => {
  searchInput.style.boxShadow = "0 0 0 3px rgba(230,57,70,0.15)";
});
searchInput?.addEventListener("blur", () => {
  searchInput.style.boxShadow = "";
});

document
  .getElementById("genre-select")
  ?.addEventListener("change", filterByGenre);

// ── Recent Searches ──────────────────────────────────────────

function renderRecentSearches() {
  if (!recentEl) return;
  const recent = getRecentSearches();
  if (recent.length === 0) {
    recentEl.innerHTML = "";
    return;
  }

  recentEl.innerHTML = recent
    .map(
      (term) =>
        `<button class="recent-chip" data-term="${term.replace(/"/g, "&quot;")}">${term}</button>`,
    )
    .join("");
}

recentEl?.addEventListener("click", (e) => {
  const chip = e.target.closest(".recent-chip");
  if (chip) {
    const term = chip.dataset.term;
    searchInput.value = term;
    doSearch(term);
  }
});

// Header scroll
window.addEventListener(
  "scroll",
  () => {
    siteHeader?.classList.toggle("scrolled", window.scrollY > 60);
  },
  { passive: true },
);

// Hamburger
hamburger?.addEventListener("click", () => {
  const open = hamburger.getAttribute("aria-expanded") === "true";
  hamburger.setAttribute("aria-expanded", String(!open));
  mainNav?.classList.toggle("open", !open);
});

// ── Boot ─────────────────────────────────────────────────────
updateBadge();
renderRecentSearches();

// Pre-fill from URL param: ?q=avengers
const urlParams = new URLSearchParams(window.location.search);
const urlQuery = urlParams.get("q");
if (urlQuery) {
  searchInput.value = urlQuery;
  doSearch(urlQuery);
}

// Pre-open shared film from URL if present: ?movie=123
const urlMovieId = urlParams.get("movie");
if (urlMovieId) {
  openMovieModal(Number(urlMovieId));
}

loadGenres();
