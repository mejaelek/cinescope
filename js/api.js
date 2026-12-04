// ============================================================
// CineScope — js/api.js
// Centralized API service for TMDB and OMDb
// All effective fetch calls, error handling, and data construction live here
// ============================================================

import { CONFIG } from './config.js';

/**
 * Generic fetch wrapper with error handling.
 * @param {string} url - Full URL to fetch
 * @returns {Promise<Object>} Parsed JSON response
 */
async function fetchJSON(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`API error ${response.status}: ${response.statusText}`);
    }
    return response.json();
}

// ── Two-Layer TTL Cache (L1 Memory + L2 sessionStorage) ──────
const memoryCache = new Map();
const inFlightRequests = new Map();

/**
 * Read a non-expired cached value from L1 memory or L2 sessionStorage.
 * @param {string} cacheKey
 * @returns {*|null}
 */
function getCachedEntry(cacheKey) {
    const now = Date.now();

    const memEntry = memoryCache.get(cacheKey);
    if (memEntry) {
        if (memEntry.expiresAt > now) return memEntry.data;
        memoryCache.delete(cacheKey);
    }

    if (typeof sessionStorage === 'undefined') return null;

    try {
        const raw = sessionStorage.getItem(`${CONFIG.CACHE_PREFIX}${cacheKey}`);
        if (!raw) return null;

        const parsed = JSON.parse(raw);
        if (parsed && parsed.expiresAt > now) {
            memoryCache.set(cacheKey, parsed); // Promote L2 hit to L1
            return parsed.data;
        }
        sessionStorage.removeItem(`${CONFIG.CACHE_PREFIX}${cacheKey}`);
    } catch {
        // Ignore storage or JSON errors
    }

    return null;
}

/**
 * Store a non-null API response in L1 memory and L2 sessionStorage with a TTL.
 * @param {string} cacheKey
 * @param {*} data
 * @param {number} ttlMs
 */
function setCachedEntry(cacheKey, data, ttlMs) {
    if (data == null) return;

    const entry = { data, expiresAt: Date.now() + ttlMs };
    memoryCache.set(cacheKey, entry);

    if (typeof sessionStorage === 'undefined') return;

    const storageKey = `${CONFIG.CACHE_PREFIX}${cacheKey}`;
    try {
        sessionStorage.setItem(storageKey, JSON.stringify(entry));
    } catch {
        // Evict stale/old CineScope cache entries if quota is full, then retry once
        try {
            clearApiCache(false);
            sessionStorage.setItem(storageKey, JSON.stringify(entry));
        } catch {
            // Fall back silently to L1-only caching
        }
    }
}

/**
 * Fetch via cache with in-flight request deduplication.
 * @param {string} cacheKey
 * @param {number} ttlMs
 * @param {Function} fetcher
 */
async function fetchWithCache(cacheKey, ttlMs, fetcher) {
    const cached = getCachedEntry(cacheKey);
    if (cached !== null) return cached;

    if (inFlightRequests.has(cacheKey)) {
        return inFlightRequests.get(cacheKey);
    }

    const promise = (async () => {
        try {
            const data = await fetcher();
            setCachedEntry(cacheKey, data, ttlMs);
            return data;
        } finally {
            inFlightRequests.delete(cacheKey);
        }
    })();

    inFlightRequests.set(cacheKey, promise);
    return promise;
}

/**
 * Clear cached API responses from memory and/or sessionStorage.
 * @param {boolean} [clearMemory=true]
 */
export function clearApiCache(clearMemory = true) {
    if (clearMemory) memoryCache.clear();
    if (typeof sessionStorage === 'undefined') return;

    try {
        const keys = typeof sessionStorage.key === 'function'
            ? Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i))
            : Object.keys(sessionStorage);

        keys.forEach((k) => {
            if (k && k.startsWith(CONFIG.CACHE_PREFIX)) {
                sessionStorage.removeItem(k);
            }
        });
    } catch {
        // Ignore storage errors
    }
}

// ── TMDB Helper ──────────────────────────────────────────────
const tmdb = (path, params = {}) => {
    const url = new URL(`${CONFIG.TMDB_BASE}${path}`);
    url.searchParams.set('api_key', CONFIG.TMDB_KEY);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    return url.toString();
};

// ── Image URL Builders ───────────────────────────────────────
export const posterUrl = (path) => path
    ? `${CONFIG.TMDB_IMG_BASE}/${CONFIG.TMDB_POSTER_W}${path}`
    : 'https://via.placeholder.com/342x513/12121a/888888?text=No+Image';

export const backdropUrl = (path) => path
    ? `${CONFIG.TMDB_IMG_BASE}/${CONFIG.TMDB_BACKDROP}${path}`
    : '';

export const profileUrl = (path) => path
    ? `${CONFIG.TMDB_IMG_BASE}/${CONFIG.TMDB_PROFILE}${path}`
    : 'https://via.placeholder.com/185x278/1c1c28/888888?text=?';

export const providerLogoUrl = (path, size = 'w92') => path
    ? `${CONFIG.TMDB_IMG_BASE}/${size}${path}`
    : '';

// ── TMDB API Methods ─────────────────────────────────────────

/**
 * Fetch trending movies (week).
 * Returns rich JSON array with 20+ attributes per movie.
 */
export async function getTrending(page = 1) {
    return fetchJSON(tmdb('/trending/movie/week', { page }));
}

/**
 * Fetch top-rated movies.
 */
export async function getTopRated(page = 1) {
    return fetchJSON(tmdb('/movie/top_rated', { page }));
}

/**
 * Fetch movies currently in theatres.
 */
export async function getNowPlaying(page = 1) {
    return fetchJSON(tmdb('/movie/now_playing', { page }));
}

/**
 * Fetch detailed info for a single movie.
 * Appends credits, videos, and keywords as sub-requests.
 */
export async function getMovieDetails(movieId) {
    return fetchWithCache(`movie_${movieId}`, CONFIG.DETAILS_CACHE_TTL, () =>
        fetchJSON(
            tmdb(`/movie/${movieId}`, {
                append_to_response: 'credits,videos,keywords,similar',
                include_video_language: 'en,es-MX,es-ES,es,pt-BR,pt,fr,de,it,ja,ko,hi,zh,null',
            })
        )
    );
}

/**
 * Search for movies by title.
 * @param {string} query - User-entered search term
 * @param {number} page  - Pagination
 */
export async function searchMovies(query, page = 1) {
    return fetchJSON(tmdb('/search/movie', { query, page, include_adult: false }));
}

/**
 * Fetch the list of official TMDB genres.
 */
export async function getGenres() {
    return fetchJSON(tmdb('/genre/movie/list'));
}

/**
 * Fetch movies filtered by genre ID.
 * Uses the /discover endpoint — a unique TMDB endpoint for filtered browsing.
 */
export async function discoverByGenre(genreId, page = 1) {
    return fetchJSON(
        tmdb('/discover/movie', {
            with_genres: genreId,
            sort_by: 'popularity.desc',
            page,
        })
    );
}

/**
 * Fetch TMDB recommended movies based on a specific movie ID.
 * @param {number} movieId - TMDB Movie ID
 * @param {number} page    - Pagination page
 */
export async function getMovieRecommendations(movieId, page = 1) {
    return fetchJSON(tmdb(`/movie/${movieId}/recommendations`, { page }));
}

/**
 * Fetch streaming, rental, and buy provider availability per country (TMDB Watch Providers).
 * @param {number} movieId - TMDB Movie ID
 */
export async function getWatchProviders(movieId) {
    return fetchWithCache(`providers_${movieId}`, CONFIG.PROVIDERS_CACHE_TTL, () =>
        fetchJSON(tmdb(`/movie/${movieId}/watch/providers`))
    );
}

// ── OMDb API Methods ─────────────────────────────────────────
/**
 * Fetch extended ratings data from OMDb by IMDB ID.
 * Returns Rotten Tomatoes, Metacritic, and IMDB scores.
 * This is our SECOND unique API — different endpoint & data source from TMDB.
 * @param {string} imdbId - e.g. "tt0114709"
 */
export async function getOmdbRatings(imdbId) {
    return fetchWithCache(`omdb_${imdbId}`, CONFIG.PROVIDERS_CACHE_TTL, async () => {
        const url = `${CONFIG.OMDB_BASE}/?i=${imdbId}&apikey=${CONFIG.OMDB_KEY}`;
        try {
            const data = await fetchJSON(url);
            if (data.Response === 'False') return null;
            return data;
        } catch {
            // OMDb is supplemental; silently fail if unavailable (returning null skips caching)
            return null;
        }
    });
}

/**
 * Search OMDb by title (fallback enrichment).
 * Returns a different set of JSON attributes compared to TMDB,
 * demonstrating use of multiple unique API endpoints.
 */
export async function searchOmdb(title, year = '') {
    const url = `${CONFIG.OMDB_BASE}/?t=${encodeURIComponent(title)}&y=${year}&apikey=${CONFIG.OMDB_KEY}`;
    try {
        const data = await fetchJSON(url);
        return data.Response === 'True' ? data : null;
    } catch {
        return null;
    }
} 
