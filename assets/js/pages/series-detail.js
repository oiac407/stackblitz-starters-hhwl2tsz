import { collection, onSnapshot, query, where } from "firebase/firestore";
import { requireAuth } from "../auth.js";
import {
  addToMyList,
  getRatingSummary,
  getUserRating,
  removeFromMyList,
  saveRating,
  subscribeCollection,
  subscribeSeriesDetail
} from "../data.js";
import { db } from "../firebase.js";
import {
  emptyState,
  escapeHtml,
  formatRating,
  renderHeader,
  safeImageUrl,
  showToast,
  truncate
} from "../ui.js";

let currentUser;
let currentSeries = null;
let episodes = [];
let listItems = [];
let ratings = [];

function seriesInList() {
  return listItems.some(
    (entry) => entry.contentType === "series" && entry.contentId === currentSeries?.id
  );
}

function currentRatingSummary() {
  return currentSeries
    ? getRatingSummary(ratings, "series", currentSeries.id)
    : { average: 0, count: 0 };
}

function currentUserRating() {
  return currentSeries
    ? getUserRating(ratings, currentUser.uid, "series", currentSeries.id)
    : 0;
}

function renderHero() {
  const hero = document.querySelector("#series-hero");
  if (!currentSeries) {
    hero.innerHTML = `
      <div class="hero__content">
        <p class="eyebrow">Nicht gefunden</p>
        <h1 class="hero__title">Serie nicht verfügbar</h1>
        <a class="button button--primary" href="/series.html">Zu allen Serien</a>
      </div>
    `;
    return;
  }

  const firstEpisode = episodes[0];
  const watchHref = firstEpisode
    ? `/player.html?type=episode&id=${encodeURIComponent(firstEpisode.id)}`
    : "#episodes-row";
  hero.innerHTML = `
    <img class="hero__background" src="${escapeHtml(safeImageUrl(currentSeries.imageUrl))}" alt="">
    <div class="hero__content">
      <p class="eyebrow">Cinemora Serie</p>
      <h1 class="hero__title">${escapeHtml(currentSeries.title)}</h1>
      <div class="hero__meta"><span>Serie</span><span>HD</span><span>${episodes.length} Episoden</span><span>${escapeHtml(formatRating(currentRatingSummary()))}</span></div>
      <p class="hero__description">${escapeHtml(currentSeries.description || "")}</p>
      <div class="hero__actions">
        <a class="button button--primary ${firstEpisode ? "" : "is-disabled"}" href="${watchHref}">▶ Jetzt ansehen</a>
        <button id="detail-list-button" class="button button--secondary" type="button">
          ${seriesInList() ? "✓ In meiner Liste" : "+ Meine Liste"}
        </button>
      </div>
    </div>
  `;

  document.querySelector("#detail-list-button").addEventListener("click", toggleList);
}

function renderRatingPanel() {
  const summaryElement = document.querySelector("#series-rating-summary");
  const picker = document.querySelector("#series-rating-picker");
  if (!summaryElement || !picker) return;

  const userRating = currentUserRating();
  summaryElement.textContent = formatRating(currentRatingSummary());
  picker.innerHTML = currentSeries
    ? [1, 2, 3, 4, 5]
        .map(
          (value) => `
            <button class="rating-star-button ${value <= userRating ? "is-selected" : ""}" data-rating-value="${value}" type="button" role="radio" aria-checked="${value === userRating}">
              <span aria-hidden="true">★</span>
              <span class="sr-only">${value} von 5 Sternen</span>
            </button>
          `
        )
        .join("") +
      `<p class="rating-picker__hint">${userRating ? `Deine Bewertung: ${userRating} von 5` : "Wähle 1 bis 5 Sterne."}</p>`
    : '<p class="rating-picker__hint">Serie nicht gefunden.</p>';
}

async function handleRatingClick(event) {
  const button = event.target.closest("[data-rating-value]");
  if (!button || !currentSeries) return;
  const buttons = document.querySelectorAll("#series-rating-picker [data-rating-value]");
  buttons.forEach((item) => {
    item.disabled = true;
  });

  try {
    await saveRating(currentUser.uid, "series", currentSeries.id, button.dataset.ratingValue);
    showToast("Danke, deine Bewertung wurde gespeichert.");
  } catch (error) {
    showToast(error.message, "error");
    buttons.forEach((item) => {
      item.disabled = false;
    });
  }
}

function renderSeasonOptions() {
  const select = document.querySelector("#season-select");
  const previousValue = select.value;
  const seasons = [...new Set(episodes.map((episode) => Number(episode.seasonNumber)))].sort(
    (a, b) => a - b
  );
  select.innerHTML = seasons.length
    ? seasons.map((season) => `<option value="${season}">Staffel ${season}</option>`).join("")
    : '<option value="">Keine Staffeln</option>';

  if (seasons.includes(Number(previousValue))) {
    select.value = previousValue;
  }
}

function renderEpisodes() {
  const row = document.querySelector("#episodes-row");
  const selectedSeason = Number(document.querySelector("#season-select").value);
  const filteredEpisodes = episodes.filter(
    (episode) => Number(episode.seasonNumber) === selectedSeason
  );

  row.innerHTML = filteredEpisodes.length
    ? filteredEpisodes
        .map(
          (episode) => `
            <article class="media-card episode-card">
              <div class="media-card__image-wrap">
                <img class="media-card__image" src="${escapeHtml(safeImageUrl(currentSeries?.imageUrl))}" alt="">
                <span class="media-card__badge">S${Number(episode.seasonNumber)} · F${Number(episode.episodeNumber)}</span>
              </div>
              <div class="media-card__body">
                <span class="episode-card__number">Staffel ${Number(episode.seasonNumber)} · Episode ${Number(episode.episodeNumber)}</span>
                <h3>${escapeHtml(episode.title)}</h3>
                <p>${escapeHtml(truncate(episode.description || "Keine Beschreibung vorhanden.", 145))}</p>
                <div class="media-card__actions">
                  <a class="button button--primary" href="/player.html?type=episode&id=${encodeURIComponent(episode.id)}">Ansehen</a>
                </div>
              </div>
            </article>
          `
        )
        .join("")
    : emptyState(
        "Keine Episoden vorhanden",
        "Für diese Staffel wurden noch keine Episoden angelegt."
      );
}

async function toggleList() {
  const button = document.querySelector("#detail-list-button");
  if (!currentSeries || !button) return;
  button.disabled = true;

  try {
    if (seriesInList()) {
      await removeFromMyList(currentUser.uid, "series", currentSeries.id);
      showToast("Aus deiner Liste entfernt.");
    } else {
      await addToMyList(currentUser.uid, currentSeries, "series");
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
  renderHeader(session.profile, "series-detail");

  const seriesId = new URLSearchParams(window.location.search).get("id");
  if (!seriesId) {
    window.location.replace("/series.html");
    return;
  }

  subscribeSeriesDetail(
    seriesId,
    (state) => {
      currentSeries = state.series;
      episodes = state.episodes;
      if (currentSeries) document.title = `${currentSeries.title} | Cinemora`;
      renderSeasonOptions();
      renderHero();
      renderRatingPanel();
      renderEpisodes();
    },
    (error) => showToast(error.message, "error")
  );

  subscribeCollection(
    "ratings",
    (items) => {
      ratings = items;
      renderHero();
      renderRatingPanel();
    },
    null,
    (error) => showToast(error.message, "error")
  );

  onSnapshot(
    query(collection(db, "myList"), where("uid", "==", currentUser.uid)),
    (snapshot) => {
      listItems = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      renderHero();
    }
  );

  document.querySelector("#season-select").addEventListener("change", renderEpisodes);
  document.querySelector("#series-rating-picker").addEventListener("click", handleRatingClick);
}
