import { requireAuth } from "../auth.js";
import {
  addToMyList,
  getRatingSummary,
  removeFromMyList,
  subscribeHomeData
} from "../data.js";
import {
  bindImageFallbacks,
  continueCard,
  emptyState,
  escapeHtml,
  formatRating,
  mediaCard,
  renderHeader,
  safeImageUrl,
  showToast
} from "../ui.js";

let currentUser;
let homeState = {
  movies: [],
  series: [],
  episodes: [],
  myList: [],
  continueWatching: [],
  ratings: []
};
let heroIndex = 0;
let heroTimer = null;
let renderedSeriesSignature = "";
let catalogQuery = "";
let catalogFilter = "all";

function normalizeSearchValue(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function isInList(type, id) {
  return homeState.myList.some(
    (entry) => entry.contentType === type && entry.contentId === id
  );
}

function ratingFor(type, id) {
  return getRatingSummary(homeState.ratings, type, id);
}

function firstEpisodeForSeries(seriesId) {
  return homeState.episodes
    .filter((episode) => episode.seriesId === seriesId)
    .sort(
      (a, b) =>
        Number(a.seasonNumber) - Number(b.seasonNumber) ||
        Number(a.episodeNumber) - Number(b.episodeNumber)
    )[0];
}

function renderHeroContent(series) {
  const hero = document.querySelector("#home-hero");
  const firstEpisode = firstEpisodeForSeries(series.id);
  const watchHref = firstEpisode
    ? `/player.html?type=episode&id=${encodeURIComponent(firstEpisode.id)}`
    : `/series-detail.html?id=${encodeURIComponent(series.id)}`;

  hero.innerHTML = `
    <img class="hero__background" src="${escapeHtml(safeImageUrl(series.imageUrl))}" alt="">
    <div class="hero__content">
      <p class="eyebrow">Cinemora Original</p>
      <h1 class="hero__title">${escapeHtml(series.title)}</h1>
      <div class="hero__meta"><span>Serie</span><span>HD</span><span>${firstEpisode ? "Neue Episoden" : "Demnächst"}</span><span>${escapeHtml(formatRating(ratingFor("series", series.id)))}</span></div>
      <p class="hero__description">${escapeHtml(series.description || "Entdecke diese Serie jetzt auf Cinemora.")}</p>
      <div class="hero__actions">
        <a class="button button--primary" href="${watchHref}">▶ Jetzt ansehen</a>
        <button class="button button--secondary" data-hero-list-action="${isInList("series", series.id) ? "remove" : "add"}" data-series-id="${escapeHtml(series.id)}" type="button">
          ${isInList("series", series.id) ? "✓ In meiner Liste" : "+ Meine Liste"}
        </button>
      </div>
    </div>
  `;
  bindImageFallbacks(hero);
}

function renderHero() {
  const hero = document.querySelector("#home-hero");
  if (!homeState.series.length) {
    hero.innerHTML = `
      <img class="hero__background" src="/assets/images/hero-cosmos.png" alt="">
      <div class="hero__content">
        <p class="eyebrow">Dein Streaming-Universum</p>
        <h1 class="hero__title">Bereit für die nächste Geschichte.</h1>
        <p class="hero__description">Noch sind keine Serien vorhanden. Ein Admin kann den Katalog im Adminbereich befüllen.</p>
      </div>
    `;
    return;
  }

  heroIndex %= homeState.series.length;
  renderHeroContent(homeState.series[heroIndex]);
}

function startHeroRotation() {
  window.clearInterval(heroTimer);
  if (homeState.series.length < 2) return;

  heroTimer = window.setInterval(() => {
    const hero = document.querySelector("#home-hero");
    hero.classList.add("is-exiting");
    window.setTimeout(() => {
      heroIndex = (heroIndex + 1) % homeState.series.length;
      renderHeroContent(homeState.series[heroIndex]);
      hero.classList.remove("is-exiting");
    }, 420);
  }, 10000);
}

function renderContinueWatching() {
  const row = document.querySelector("#continue-row");
  const visibleItems = homeState.continueWatching.filter(
    (entry) => !entry.completed && Number(entry.progress || 0) < 98
  );
  row.innerHTML = visibleItems.length
    ? visibleItems.map(continueCard).join("")
    : emptyState(
        "Noch nichts angefangen",
        "Sobald du einen Film oder eine Episode startest, erscheint der Fortschritt hier auf allen Geräten."
      );
  bindImageFallbacks(row);
}

function renderMyList() {
  const row = document.querySelector("#my-list-row");
  const contentByKey = new Map([
    ...homeState.movies.map((item) => [`movie_${item.id}`, item]),
    ...homeState.series.map((item) => [`series_${item.id}`, item])
  ]);

  const items = homeState.myList
    .map((entry) => {
      const content = contentByKey.get(`${entry.contentType}_${entry.contentId}`);
      return content ? { content, type: entry.contentType } : null;
    })
    .filter(Boolean);

  row.innerHTML = items.length
    ? items
        .map(({ content, type }) =>
          mediaCard(content, {
            type,
            inList: true,
            ratingSummary: ratingFor(type, content.id)
          })
        )
        .join("")
    : emptyState(
        "Deine Liste ist leer",
        "Speichere Filme und Serien mit „+ Meine Liste“. Deine Auswahl wird über Firebase synchronisiert."
      );
  bindImageFallbacks(row);
}

function renderMovies() {
  const row = document.querySelector("#movies-row");
  row.innerHTML = homeState.movies.length
    ? homeState.movies
        .map((movie) =>
          mediaCard(movie, {
            type: "movie",
            inList: isInList("movie", movie.id),
            ratingSummary: ratingFor("movie", movie.id)
          })
        )
        .join("")
    : emptyState(
        "Keine Filme vorhanden",
        "Filme, die im Adminbereich angelegt werden, erscheinen automatisch an dieser Stelle."
      );
  bindImageFallbacks(row);
}

function renderSearchResults() {
  const section = document.querySelector("#search-results-section");
  const grid = document.querySelector("#search-results-grid");
  const count = document.querySelector("#search-results-count");
  const normalizedQuery = normalizeSearchValue(catalogQuery);

  if (!normalizedQuery) {
    section.classList.add("is-hidden");
    grid.innerHTML = "";
    count.textContent = "";
    return;
  }

  const matchesQuery = (item) =>
    normalizeSearchValue(`${item.title} ${item.description || ""}`).includes(
      normalizedQuery
    );
  const results = [
    ...(catalogFilter !== "series"
      ? homeState.movies
          .filter(matchesQuery)
          .map((item) => ({ item, type: "movie" }))
      : []),
    ...(catalogFilter !== "movie"
      ? homeState.series
          .filter(matchesQuery)
          .map((item) => ({ item, type: "series" }))
      : [])
  ].sort((a, b) => a.item.title.localeCompare(b.item.title, "de"));

  section.classList.remove("is-hidden");
  count.textContent = `${results.length} ${results.length === 1 ? "Treffer" : "Treffer"}`;
  grid.innerHTML = results.length
    ? results
        .map(({ item, type }) =>
          mediaCard(item, {
            type,
            inList: isInList(type, item.id),
            ratingSummary: ratingFor(type, item.id)
          })
        )
        .join("")
    : emptyState(
        "Keine Treffer",
        "Versuche einen anderen Titel oder ändere den Inhaltstyp."
      );
  bindImageFallbacks(grid);
}

function renderAll() {
  const signature = homeState.series.map((series) => series.id).join("|");
  if (signature !== renderedSeriesSignature) {
    renderedSeriesSignature = signature;
    heroIndex = 0;
    renderHero();
    startHeroRotation();
  } else if (homeState.series.length) {
    renderHeroContent(homeState.series[heroIndex]);
  }

  renderContinueWatching();
  renderMyList();
  renderMovies();
  renderSearchResults();
}

async function handleListAction(button, type, id) {
  const collection = type === "series" ? homeState.series : homeState.movies;
  const item = collection.find((entry) => entry.id === id);
  if (!item) return;

  button.disabled = true;
  try {
    if (button.dataset.listAction === "remove" || button.dataset.heroListAction === "remove") {
      await removeFromMyList(currentUser.uid, type, id);
      showToast("Aus deiner Liste entfernt.");
    } else {
      await addToMyList(currentUser.uid, item, type);
      showToast("Zu deiner Liste hinzugefügt.");
    }
  } catch (error) {
    showToast(error.message, "error");
    button.disabled = false;
  }
}

export async function init() {
  const session = await requireAuth();
  if (!session) return;
  currentUser = session.user;
  renderHeader(session.profile, "home");

  document.querySelector("#catalog-search").addEventListener("input", (event) => {
    catalogQuery = event.target.value;
    renderSearchResults();
  });

  document.querySelectorAll("[data-catalog-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      catalogFilter = button.dataset.catalogFilter;
      document.querySelectorAll("[data-catalog-filter]").forEach((item) => {
        item.classList.toggle("is-active", item === button);
      });
      renderSearchResults();
    });
  });

  document.body.addEventListener("click", (event) => {
    const cardButton = event.target.closest("[data-list-action]");
    if (cardButton) {
      const card = cardButton.closest("[data-content-id]");
      handleListAction(
        cardButton,
        card.dataset.contentType,
        card.dataset.contentId
      );
      return;
    }

    const heroButton = event.target.closest("[data-hero-list-action]");
    if (heroButton) {
      handleListAction(heroButton, "series", heroButton.dataset.seriesId);
    }
  });

  subscribeHomeData(
    currentUser.uid,
    (state) => {
      homeState = state;
      renderAll();
    },
    (error) => showToast(error.message, "error")
  );
}
