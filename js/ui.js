// ============================================================
// CineScope — js/ui.js
// Shared & worked UI helpers or builders: toast, modal, card builder, genre tags
// ============================================================

import { CONFIG, GENRE_MAP } from './config.js';
import { posterUrl, backdropUrl, profileUrl, providerLogoUrl, getMovieDetails, getOmdbRatings, getWatchProviders } from './api.js';
import { toggleWatchlist, isInWatchlist, updateBadge, getUserRegion, setUserRegion } from './storage.js';

// ── Toast Notification ───────────────────────────────────────
let toastTimer = null;

/**
 * Show a brief toast message at the bottom of the screen.
 * @param {string} message
 * @param {string} type - 'success' | 'info' | 'error'
 */
export function showToast(message, type = 'info') {
  const el = document.getElementById('toast');
  if (!el) return;
  clearTimeout(toastTimer);

  el.textContent = message;
  el.style.borderColor =
    type === 'success' ? 'var(--clr-accent)' :
      type === 'error' ? '#ff4757' :
        'var(--clr-border)';
  el.classList.add('show');

  toastTimer = setTimeout(() => el.classList.remove('show'), CONFIG.TOAST_DURATION);
}

// ── Modal ────────────────────────────────────────────────────
let lastFocusedElement = null;
const modalOverlay = () => document.getElementById('modal-overlay');
const modalContent = () => document.getElementById('modal-content');

export function openModal(html) {
  const overlay = modalOverlay();
  const content = modalContent();
  if (!overlay || !content) return;
    content.innerHTML = html;
  // Remember what had focus so we can return to it when the modal closes
  if (overlay.hasAttribute('hidden')) lastFocusedElement = document.activeElement;
  overlay.removeAttribute('hidden');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'modal-title');
  document.getElementById('modal-close')?.focus();
  document.body.style.overflow = 'hidden';

  // Close on overlay click
  overlay.addEventListener('click', handleOverlayClick);
  document.getElementById('modal-close')
    ?.addEventListener('click', closeModal);
}

export function closeModal() {
  const overlay = modalOverlay();
  if (!overlay) return;

  // Stop any active embedded YouTube trailer to prevent background audio leaks
  const content = modalContent();
  if (content) {
    const iframe = content.querySelector('.trailer-iframe-container iframe');
    if (iframe) iframe.src = '';
  }

  overlay.setAttribute('hidden', '');
  document.body.style.overflow = '';
  overlay.removeEventListener('click', handleOverlayClick);
    lastFocusedElement?.focus();
  lastFocusedElement = null;

  // Clean ?movie= parameter from URL if present
  if (window.location.search.includes('movie=')) {
    const cleanUrl = new URL(window.location);
    cleanUrl.searchParams.delete('movie');
    window.history.replaceState({}, '', cleanUrl.pathname + (cleanUrl.search ? cleanUrl.search : ''));
  }
}

function handleOverlayClick(e) {
  if (e.target === modalOverlay()) closeModal();
}

// Close modal on Escape key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

// ── Genre Helper ─────────────────────────────────────────────

/**
 * Convert an array of genre IDs to a display string.
 * @param {number[]} ids
 * @param {number} max - Max genres to show
 */
export function genreNames(ids = [], max = 2) {
  return ids
    .slice(0, max)
    .map((id) => GENRE_MAP[id] || '')
    .filter(Boolean)
    .join(' · ');
}

/**
 * Return a single genre name (first match).
 */
export function firstGenre(ids = []) {
  return GENRE_MAP[ids[0]] || 'Film';
}

// ── Rating Star ──────────────────────────────────────────────
export function starRating(score) {
  const pct = Math.round((score / 10) * 100);
  return `⭐ ${score.toFixed(1)}`;
}

// ── Movie Card Builder ───────────────────────────────────────

/**
 * Build a movie card HTML string from a TMDB movie object.
 * @param {Object} movie - TMDB movie object
 * @returns {string} HTML string
 */
export function buildCard(movie) {
  const saved = isInWatchlist(movie.id);
  const year = movie.release_date?.slice(0, 4) || '—';
  const genre = firstGenre(movie.genre_ids || []);
  const score = movie.vote_average?.toFixed(1) || '—';

  return `
    <article
      class="movie-card"
      data-id="${movie.id}"
      data-genres="${(movie.genre_ids || []).join(',')}"
      data-title="${movie.title?.replace(/"/g, '&quot;')}"
      tabindex="0"
      role="button"
      aria-label="View details for ${movie.title}"
    >
      <div class="card-poster">
        <img
          src="${posterUrl(movie.poster_path)}"
          alt="Poster for ${movie.title}"
          loading="lazy"
          width="342"
          height="513"
        />
        <span class="card-rating">${score}</span>
        <button
          class="card-watchlist-btn ${saved ? 'saved' : ''}"
          data-id="${movie.id}"
          aria-label="${saved ? 'Remove from watchlist' : 'Add to watchlist'}"
          aria-pressed="${saved}"
        >${saved ? '♥' : '♡'}</button>
      </div>
      <div class="card-body">
        <h3 class="card-title">${movie.title}</h3>
        <div class="card-meta">
          <span>${year}</span>
          <span class="card-genre-tag">${genre}</span>
        </div>
      </div>
    </article>
  `;
}

/**
 * Render a list of movie cards into a container.
 * Attaches click and watchlist toggle events.
 * @param {HTMLElement} container
 * @param {Object[]} movies
 * @param {boolean} append - if true, appends; otherwise replaces
 */
export function renderCards(container, movies, append = false) {
  if (!append) {
    container.querySelectorAll('.movie-card[data-motion-observed]').forEach((card) => {
      movieCardObserver?.unobserve(card);
    });
    container.innerHTML = '';
  }
  movies.forEach((movie) => {
    container.insertAdjacentHTML('beforeend', buildCard(movie));
  });
  observeMovieCards(container);
  attachCardEvents(container);
}

let movieCardObserver = null;

function observeMovieCards(container) {
  if (typeof IntersectionObserver === 'undefined') return;

  if (!movieCardObserver) {
    movieCardObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        entry.target.classList.toggle('is-in-view', entry.isIntersecting);
        if (entry.isIntersecting) entry.target.classList.remove('reveal-pending');
      });
    }, { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
  }

  container.querySelectorAll('.movie-card:not([data-motion-observed])').forEach((card) => {
    card.dataset.motionObserved = 'true';
    card.classList.add('reveal-pending');
    movieCardObserver.observe(card);
  });
}

/**
 * Attach click events to cards in a container.
 * Uses event delegation for efficiency.
 */
export function attachCardEvents(container) {
  container.addEventListener('click', (e) => {
    // Watchlist button
    const wlBtn = e.target.closest('.card-watchlist-btn');
    if (wlBtn) {
      e.stopPropagation();
      const card = wlBtn.closest('.movie-card');
      const id = Number(wlBtn.dataset.id);
      // Minimal object needed for watchlist storage
      const rawGenres = card.dataset.genres;
      const movie = {
        id,
        title: card.querySelector('.card-title').textContent,
        poster_path: card.querySelector('img').src.includes('placeholder')
          ? null
          : card.querySelector('img').src.split('/w342')[1],
        vote_average: parseFloat(card.querySelector('.card-rating').textContent),
        genre_ids: rawGenres ? rawGenres.split(',').filter(Boolean).map(Number) : [],
        release_date: card.querySelector('.card-meta span').textContent + '-01-01',
      };
      const added = toggleWatchlist(movie);
      wlBtn.textContent = added ? '♥' : '♡';
      wlBtn.classList.toggle('saved', added);
      wlBtn.setAttribute('aria-pressed', added);
            wlBtn.setAttribute('aria-label', added ? 'Remove from watchlist' : 'Add to watchlist');
      showToast(added ? `"${movie.title}" added to watchlist ♥` : `Removed from watchlist`, added ? 'success' : 'info');
      return;
    }

    // Card click → open modal
    const card = e.target.closest('.movie-card');
    if (card) {
      const id = Number(card.dataset.id);
      openMovieModal(id);
    }
  });

  // Keyboard accessibility
  container.querySelectorAll('.movie-card').forEach((card) => {
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMovieModal(Number(card.dataset.id));
      }
    });
  });
}

// ── Movie Detail Modal ───────────────────────────────────────

const COMMON_REGIONS = [
  { code: 'UY', label: '🇺🇾 Uruguay' },
  { code: 'US', label: '🇺🇸 United States' },
  { code: 'AR', label: '🇦🇷 Argentina' },
  { code: 'ES', label: '🇪🇸 Spain' },
  { code: 'MX', label: '🇲🇽 Mexico' },
  { code: 'BR', label: '🇧🇷 Brazil' },
  { code: 'CL', label: '🇨🇱 Chile' },
  { code: 'CO', label: '🇨🇴 Colombia' },
  { code: 'ZA', label: '🇿🇦 South Africa' },
  { code: 'GB', label: '🇬🇧 United Kingdom' },
  { code: 'CA', label: '🇨🇦 Canada' },
  { code: 'DE', label: '🇩🇪 Germany' },
  { code: 'FR', label: '🇫🇷 France' },
  { code: 'IT', label: '🇮🇹 Italy' },
  { code: 'AU', label: '🇦🇺 Australia' },
];

/**
 * Render the inner content (Stream, Rent/Buy logos) for a given region.
 */
function renderProvidersContent(providersData, activeRegion) {
  const allResults = providersData?.results || {};
  const regionData = allResults[activeRegion];
  const tmdbWatchLink = regionData?.link || `https://www.themoviedb.org/movie/${providersData?.id || ''}/watch`;

  const stream = regionData?.flatrate || [];
  const rent = regionData?.rent || [];
  const buy = regionData?.buy || [];
  const free = regionData?.free || [];
  const ads = regionData?.ads || [];

  // Combine subscription stream, free, and ad-supported streams deduplicated
  const streamMap = new Map();
  [...stream, ...free, ...ads].forEach((p) => {
    if (p && p.provider_id && !streamMap.has(p.provider_id)) {
      streamMap.set(p.provider_id, p);
    }
  });
  const streamProviders = Array.from(streamMap.values());

  // Combine rent & buy deduplicated
  const rentBuyMap = new Map();
  [...rent, ...buy].forEach((p) => {
    if (p && p.provider_id && !rentBuyMap.has(p.provider_id)) {
      rentBuyMap.set(p.provider_id, p);
    }
  });
  const rentBuyProviders = Array.from(rentBuyMap.values());

  const hasAny = streamProviders.length > 0 || rentBuyProviders.length > 0;

  if (!hasAny) {
    return `
      <div class="providers-empty-wrap">
        <p class="providers-empty">Not currently available to stream, rent, or buy in this region.</p>
        <div class="providers-attribution">
          <a href="${tmdbWatchLink}" target="_blank" rel="noopener">Check other regions & options on JustWatch ↗</a>
        </div>
      </div>
    `;
  }

  return `
    <div class="providers-groups">
      ${streamProviders.length ? `
        <div class="provider-type-group">
          <span class="provider-type-label">Stream</span>
          <div class="provider-logos-row">
            ${streamProviders.map((p) => `
              <a href="${tmdbWatchLink}" target="_blank" rel="noopener" class="provider-logo-card" title="Stream on ${p.provider_name}">
                <img src="${providerLogoUrl(p.logo_path)}" alt="${p.provider_name}" width="38" height="38" loading="lazy" />
              </a>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${rentBuyProviders.length ? `
        <div class="provider-type-group">
          <span class="provider-type-label">Rent / Buy</span>
          <div class="provider-logos-row">
            ${rentBuyProviders.slice(0, 8).map((p) => `
              <a href="${tmdbWatchLink}" target="_blank" rel="noopener" class="provider-logo-card" title="Rent/Buy on ${p.provider_name}">
                <img src="${providerLogoUrl(p.logo_path)}" alt="${p.provider_name}" width="38" height="38" loading="lazy" />
              </a>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>

    <div class="providers-attribution">
      <span>Streaming data via JustWatch</span>
      <a href="${tmdbWatchLink}" target="_blank" rel="noopener">View all on TMDB ↗</a>
    </div>
  `;
}

/**
 * Build the full Where to Watch HTML block including the region selector.
 */
function buildWatchProvidersHtml(providersData, activeRegion) {
  const availableRegions = [...COMMON_REGIONS];
  if (activeRegion && !availableRegions.some((r) => r.code === activeRegion)) {
    availableRegions.unshift({ code: activeRegion, label: `🌐 ${activeRegion}` });
  }

  return `
    <div class="watch-providers-container" id="watch-providers-block">
      <div class="providers-header">
        <div class="providers-title-wrap">
          <span class="providers-icon">📺</span>
          <span class="providers-heading">Where to Watch</span>
        </div>
        <select class="region-select" id="provider-region-select" aria-label="Select streaming country">
          ${availableRegions.map((r) => `
            <option value="${r.code}" ${r.code === activeRegion ? 'selected' : ''}>${r.label}</option>
          `).join('')}
        </select>
      </div>
      <div id="providers-content">
        ${renderProvidersContent(providersData, activeRegion)}
      </div>
    </div>
  `;
}

const TRAILER_LANG_LABELS = {
  en: '🇺🇸 English',
  'es-latam': '🌎 Español (Latino)',
  'es-es': '🇪🇸 Español (España)',
  pt: '🇵🇹 Português',
  fr: '🇫🇷 Français',
  de: '🇩🇪 Deutsch',
  it: '🇮🇹 Italiano',
  ja: '🇯🇵 日本語',
  ko: '🇰🇷 한국어',
  hi: '🇮🇳 हिन्दी',
  zh: '🇨🇳 中文',
};

const LATAM_COUNTRIES = new Set(['MX', 'AR', 'CO', 'CL', 'PE', 'UY', 'VE', 'EC', '419', 'US']);

/**
 * Score a TMDB video entry so official, dubbed Trailers win over Teasers or subtitled-only clips.
 */
function scoreTrailerCandidate(v) {
  let score = 0;
  if (v.type === 'Trailer') score += 100;
  else if (v.type === 'Teaser') score += 30;
  else if (v.type === 'Clip') score += 10;

  if (v.official) score += 40;

  const name = v.name || '';
  if (/\b(official|final|oficial)\b/i.test(name)) score += 15;
  if (/\b(vose|vost|subtitulad[oa]?|legendado|subbed)\b/i.test(name)) score -= 30;
  if (/\b(español|castellano|latino|doblado|vf|deutsch|português|dubbed)\b/i.test(name)) score += 25;

  return score;
}

/**
 * Resolve a TMDB video's grouping key and YouTube player hl code,
 * distinguishing Latin American Spanish (es-MX / LatAm) from Spain Spanish (es-ES).
 */
function resolveTrailerLang(v) {
  const iso639 = (v.iso_639_1 || 'en').toLowerCase();
  if (iso639 === 'es') {
    const country = (v.iso_3166_1 || '').toUpperCase();
    const isLatam = LATAM_COUNTRIES.has(country)
      || /\b(latam|latino|latinoam[eé]rica|doblaje latino|m[eé]xico)\b/i.test(v.name || '');
    return {
      lang: isLatam ? 'es-latam' : 'es-es',
      hl: isLatam ? 'es-419' : 'es',
    };
  }
  return { lang: iso639, hl: iso639 };
}

/**
 * Group TMDB YouTube videos by language/region, picking the highest-scoring video per variant.
 * @param {Object[]} videos - TMDB movie.videos.results array
 * @returns {Object[]} Ordered array of { lang, hl, label, key, name, type }
 */
export function getTrailersByLanguage(videos = []) {
  const bestByLang = new Map();

  for (const v of videos) {
    if (!v || v.site !== 'YouTube' || !v.key) continue;
    if (!['Trailer', 'Teaser', 'Clip'].includes(v.type)) continue;

    const { lang, hl } = resolveTrailerLang(v);
    const score = scoreTrailerCandidate(v);
    const existing = bestByLang.get(lang);

    if (!existing || score > existing.score) {
      bestByLang.set(lang, {
        lang,
        hl,
        label: TRAILER_LANG_LABELS[lang] || `🌐 ${lang.toUpperCase()}`,
        key: v.key,
        name: v.name || 'Trailer',
        type: v.type,
        score,
      });
    }
  }

  const priorityOrder = ['en', 'es-latam', 'es-es', 'pt', 'fr', 'de', 'it', 'ja', 'ko', 'hi', 'zh'];
  return Array.from(bestByLang.values()).sort((a, b) => {
    const idxA = priorityOrder.indexOf(a.lang);
    const idxB = priorityOrder.indexOf(b.lang);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.lang.localeCompare(b.lang);
  });
}

/**
 * Fetch full details and render the movie modal.
 * Combines TMDB detailed data + OMDb supplemental ratings + TMDB watch providers.
 */
export async function openMovieModal(movieId) {
  // Defer loading indicator briefly so cached opens feel instant with zero flicker
  let resolved = false;
  const loaderTimer = setTimeout(() => {
    if (!resolved) {
      openModal(`<div style="padding:80px;text-align:center;color:var(--clr-muted)">Loading…</div>`);
    }
  }, 80);

  try {
    // Parallel fetch: TMDB details + Watch Providers (cached via TTL)
    const [movie, providersData] = await Promise.all([
      getMovieDetails(movieId),
      getWatchProviders(movieId).catch(() => null),
    ]);

    // OMDb supplemental ratings (using imdb_id from TMDB details, cached via TTL)
    const omdb = movie.imdb_id ? await getOmdbRatings(movie.imdb_id).catch(() => null) : null;
    resolved = true;
    clearTimeout(loaderTimer);

    let activeRegion = getUserRegion();
    const watchProvidersHtml = buildWatchProvidersHtml(providersData, activeRegion);

    const year = movie.release_date?.slice(0, 4) || '';
    const cast = (movie.credits?.cast || []).slice(0, 10);
    const trailerOptions = getTrailersByLanguage(movie.videos?.results || []);
    let activeTrailer = trailerOptions.find((t) => t.lang === 'en') || trailerOptions[0] || null;
    const genres = (movie.genres || []).map((g) => g.name).join(', ');
    const runtime = movie.runtime
      ? `${Math.floor(movie.runtime / 60)}h ${movie.runtime % 60}m`
      : '—';

    // Build ratings from both APIs
    const tmdbRating = movie.vote_average?.toFixed(1);
    const omdbRatings = omdb?.Ratings || [];

    const ratingsHtml = `
      <div class="ratings-row">
        <div class="rating-badge">
          <span class="rating-source">TMDB</span>
          <span class="rating-value">⭐ ${tmdbRating}</span>
        </div>
        ${omdbRatings.map((r) => `
          <div class="rating-badge">
            <span class="rating-source">${r.Source.replace('Internet Movie Database', 'IMDb').replace('Rotten Tomatoes', 'RT').replace('Metacritic', 'MC')}</span>
            <span class="rating-value">${r.Value}</span>
          </div>
        `).join('')}
      </div>
    `;

    const castHtml = cast.length ? `
      <p class="modal-section-title">Cast</p>
      <div class="cast-row">
        ${cast.map((c) => `
          <div class="cast-card">
            <img class="cast-photo" src="${profileUrl(c.profile_path)}" alt="${c.name}" loading="lazy" />
            <div class="cast-name">${c.name}</div>
            <div class="cast-role">${c.character || ''}</div>
          </div>
        `).join('')}
      </div>
    ` : '';

    const saved = isInWatchlist(movie.id);

    const html = `
      ${movie.backdrop_path
        ? `<img class="modal-backdrop" src="${backdropUrl(movie.backdrop_path)}" alt="Backdrop for ${movie.title}" /><div class="modal-backdrop-overlay"></div>`
        : ''
      }
      <div class="modal-content">
        ${activeTrailer ? `
          <div class="modal-trailer-wrapper" id="modal-trailer-wrapper" hidden>
            <div class="trailer-header">
              <span class="trailer-heading" id="trailer-heading">🎬 ${movie.title} — ${activeTrailer.name}</span>
              <div class="trailer-header-controls">
                ${trailerOptions.length > 1 ? `
                  <select id="trailer-lang-select" class="trailer-lang-select" aria-label="Select trailer audio language">
                    ${trailerOptions.map((t) => `
                      <option value="${t.lang}" ${t.lang === activeTrailer.lang ? 'selected' : ''}>${t.label}</option>
                    `).join('')}
                  </select>
                ` : ''}
                <button type="button" class="btn btn-sm btn-ghost" id="trailer-close-top-btn" aria-label="Close trailer and return to details">
                  ✕ Close Trailer
                </button>
              </div>
            </div>
            <div class="trailer-iframe-container" id="trailer-iframe-container"></div>
          </div>
        ` : ''}

        <div class="modal-poster-row">
          <img class="modal-poster" src="${posterUrl(movie.poster_path)}" alt="${movie.title} poster" width="120" />
          <div class="modal-titles">
            <h2 class="modal-title" id="modal-title">${movie.title}</h2>
            ${movie.tagline ? `<p class="modal-tagline">${movie.tagline}</p>` : ''}
            <div class="modal-meta-row">
              ${year ? `<span class="meta-tag">${year}</span>` : ''}
              <span class="meta-tag">${runtime}</span>
              ${movie.original_language ? `<span class="meta-tag">${movie.original_language.toUpperCase()}</span>` : ''}
            </div>
          </div>
        </div>

        ${ratingsHtml}

        ${watchProvidersHtml}

        <p class="modal-overview">${movie.overview || 'No synopsis available.'}</p>

        <div class="modal-info-grid">
          <div class="info-cell"><div class="info-label">Genres</div><div class="info-value">${genres || '—'}</div></div>
          <div class="info-cell"><div class="info-label">Director</div><div class="info-value">${(movie.credits?.crew || []).find((c) => c.job === 'Director')?.name || '—'}</div></div>
          <div class="info-cell"><div class="info-label">Budget</div><div class="info-value">${movie.budget ? '$' + (movie.budget / 1e6).toFixed(1) + 'M' : '—'}</div></div>
          <div class="info-cell"><div class="info-label">Revenue</div><div class="info-value">${movie.revenue ? '$' + (movie.revenue / 1e6).toFixed(1) + 'M' : '—'}</div></div>
          ${omdb ? `<div class="info-cell"><div class="info-label">Awards</div><div class="info-value">${omdb.Awards || '—'}</div></div>` : ''}
          ${omdb ? `<div class="info-cell"><div class="info-label">Box Office</div><div class="info-value">${omdb.BoxOffice || '—'}</div></div>` : ''}
        </div>

        ${castHtml}

        <div class="modal-actions" style="margin-top:24px;">
          <button
            class="btn btn-primary"
            id="modal-wl-btn"
            data-id="${movie.id}"
          >${saved ? '♥ In Watchlist' : '+ Add to Watchlist'}</button>

          <button
            type="button"
            class="btn btn-whatsapp"
            id="modal-share-wa-btn"
          >💬 Share</button>

          ${activeTrailer ? `
            <button
              type="button"
              class="btn btn-outline"
              id="modal-play-trailer-btn"
              data-key="${activeTrailer.key}"
            >▶ Play Trailer</button>

            <a
              href="https://www.youtube.com/watch?v=${activeTrailer.key}"
              target="_blank"
              rel="noopener"
              class="btn btn-ghost"
              id="modal-yt-fallback-link"
              title="Watch directly on YouTube in a new tab"
            >↗ YouTube</a>
          ` : ''}
        </div>
      </div>
    `;

    openModal(html);

    // In-modal YouTube trailer toggle, language switcher, & cleanup handlers
    if (activeTrailer) {
      const playBtn = document.getElementById('modal-play-trailer-btn');
      const ytFallbackLink = document.getElementById('modal-yt-fallback-link');
      const closeTopBtn = document.getElementById('trailer-close-top-btn');
      const trailerWrapper = document.getElementById('modal-trailer-wrapper');
      const iframeContainer = document.getElementById('trailer-iframe-container');
      const langSelect = document.getElementById('trailer-lang-select');
      const trailerHeading = document.getElementById('trailer-heading');

      const loadTrailerIframe = (trailerObj) => {
        if (!iframeContainer || !trailerObj) return;
        const safeTitle = `${movie.title} (${trailerObj.label}) Trailer`.replace(/"/g, '&quot;');
        const hl = encodeURIComponent(trailerObj.hl || trailerObj.lang);
        iframeContainer.innerHTML = `
          <iframe
            src="https://www.youtube.com/embed/${trailerObj.key}?autoplay=1&rel=0&playsinline=1&hl=${hl}"
            title="${safeTitle}"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerpolicy="strict-origin-when-cross-origin"
            allowfullscreen
          ></iframe>
        `;
      };

      const stopTrailer = () => {
        if (!trailerWrapper) return;
        trailerWrapper.setAttribute('hidden', '');
        if (iframeContainer) iframeContainer.innerHTML = '';
        if (playBtn) playBtn.textContent = '▶ Play Trailer';
      };

      const startTrailer = () => {
        if (!trailerWrapper || !iframeContainer || !activeTrailer) return;
        const isOpen = !trailerWrapper.hasAttribute('hidden');

        if (isOpen) {
          stopTrailer();
        } else {
          trailerWrapper.removeAttribute('hidden');
          loadTrailerIframe(activeTrailer);
          if (playBtn) playBtn.textContent = '✕ Close Trailer';
          trailerWrapper.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      };

      playBtn?.addEventListener('click', startTrailer);
      closeTopBtn?.addEventListener('click', stopTrailer);

      langSelect?.addEventListener('change', (e) => {
        const chosen = trailerOptions.find((t) => t.lang === e.target.value);
        if (!chosen) return;
        activeTrailer = chosen;

        if (playBtn) playBtn.dataset.key = chosen.key;
        if (ytFallbackLink) ytFallbackLink.href = `https://www.youtube.com/watch?v=${chosen.key}`;
        if (trailerHeading) trailerHeading.textContent = `🎬 ${movie.title} — ${chosen.name}`;

        // Reload iframe immediately with the new language's trailer
        if (trailerWrapper && !trailerWrapper.hasAttribute('hidden')) {
          loadTrailerIframe(chosen);
        }
      });
    }

    // Watch providers region changer
    document.getElementById('provider-region-select')?.addEventListener('change', (e) => {
      activeRegion = e.target.value;
      setUserRegion(activeRegion);
      const contentEl = document.getElementById('providers-content');
      if (contentEl) {
        contentEl.innerHTML = renderProvidersContent(providersData, activeRegion);
      }
    });

    // Re-attach watchlist button in modal
    document.getElementById('modal-wl-btn')?.addEventListener('click', (e) => {
      const added = toggleWatchlist(movie);
      e.currentTarget.textContent = added ? '♥ In Watchlist' : '+ Add to Watchlist';
      updateBadge();
      showToast(
        added ? `"${movie.title}" added to watchlist ♥` : 'Removed from watchlist',
        added ? 'success' : 'info'
      );
    });

    // WhatsApp Share listener (Hybrid Approach: Web Share API with image file + wa.me URL fallback)
    document.getElementById('modal-share-wa-btn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const originalText = btn.innerHTML;

      const movieYear = movie.release_date?.slice(0, 4) || '';
      const rating = movie.vote_average ? movie.vote_average.toFixed(1) : 'N/A';
      const overview = movie.overview ? movie.overview.slice(0, 140) + '...' : '';

      // Build deep-link URL pointing to index.html with the movie ID
      const movieLink = new URL(window.location.href);
      movieLink.search = `?movie=${movie.id}`;
      movieLink.pathname = movieLink.pathname.replace(/(watchlist|search)\.html$/, 'index.html');

      const caption =
        `🍿 *Check out this movie recommendation on CineScope!*

🎬 *${movie.title}* ${movieYear ? `(${movieYear})` : ''}
⭐ *Rating:* ${rating}/10
${overview ? `\n📝 ${overview}\n` : ''}
🔗 *View in CineScope:* ${movieLink.toString()}`;

      const imageShareUrl = movie.poster_path
        ? `${CONFIG.TMDB_IMG_BASE}/w500${movie.poster_path}`
        : null;

      // Check synchronous capability: can this browser share image files?
      const canShareFile = typeof navigator !== 'undefined'
        && typeof navigator.canShare === 'function'
        && typeof navigator.share === 'function'
        && (() => {
          try {
            return navigator.canShare({ files: [new File([], 't.jpg', { type: 'image/jpeg' })] });
          } catch {
            return false;
          }
        })();

      // Method 1: If file sharing is supported (Mobile/compatible browsers), attach the real poster image
      if (canShareFile && imageShareUrl) {
        try {
          btn.disabled = true;
          btn.textContent = '⏳ Preparing…';

          const res = await fetch(imageShareUrl);
          const blob = await res.blob();
          const cleanTitle = (movie.title || 'movie').replace(/[^a-z0-9]/gi, '_').toLowerCase();
          const file = new File([blob], `${cleanTitle}_poster.jpg`, { type: 'image/jpeg' });

          if (navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: movie.title,
              text: caption,
            });
            return; // Successfully shared with image attached!
          }
        } catch (err) {
          // If the user cancelled/closed the native share sheet, do not open fallback
          if (err.name === 'AbortError') return;
          console.warn('Native file share failed, falling back to WhatsApp URL:', err);
        } finally {
          btn.disabled = false;
          btn.innerHTML = originalText;
        }
      }

      // Method 2: Fallback for desktop & browsers without file share support
      let fallbackText = caption;
      if (imageShareUrl) {
        fallbackText += `\n\n🖼️ *Poster:* ${imageShareUrl}`;
      }
      const waUrl = `https://wa.me/?text=${encodeURIComponent(fallbackText)}`;
      window.open(waUrl, '_blank');
    });

  } catch (err) {
    resolved = true;
    clearTimeout(loaderTimer);
    openModal(`<div style="padding:80px;text-align:center;color:#ff4757">
      Failed to load film details.<br/><small>${err.message}</small>
    </div>`);
  }
}

// ── Scroll Reveal ────────────────────────────────────────────
export function initScrollReveal() {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );
  document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
} 
