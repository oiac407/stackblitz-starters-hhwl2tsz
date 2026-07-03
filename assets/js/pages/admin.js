import { requireAuth } from "../auth.js";
import {
  changeUserRole,
  createEpisode,
  createMovie,
  createSeries,
  deleteAllMovies,
  deleteEpisode,
  deleteMovie,
  deleteSeries,
  deleteUserAccount,
  initializeDemoDataOnce,
  subscribeCollection
} from "../data.js";
import {
  bindImageFallbacks,
  confirmAction,
  emptyState,
  escapeHtml,
  renderHeader,
  safeImageUrl,
  setButtonLoading,
  showToast
} from "../ui.js";

let currentUser;
let movies = [];
let seriesItems = [];
let episodes = [];
let users = [];

function formDataToObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function renderMovies() {
  const list = document.querySelector("#admin-movies-list");
  list.innerHTML = movies.length
    ? movies
        .map(
          (movie) => `
            <article class="admin-item">
              <img class="admin-item__thumb" src="${escapeHtml(safeImageUrl(movie.imageUrl))}" alt="">
              <div class="admin-item__content">
                <h3>${escapeHtml(movie.title)}</h3>
                <p>${escapeHtml(movie.videoUrl)}</p>
              </div>
              <div class="admin-item__actions">
                <button class="button button--danger button--small" data-delete-movie="${escapeHtml(movie.id)}" type="button">Löschen</button>
              </div>
            </article>
          `
        )
        .join("")
    : emptyState("Keine Filme vorhanden", "Der Filmkatalog ist aktuell leer.");
  bindImageFallbacks(list);
}

function renderSeries() {
  const list = document.querySelector("#admin-series-list");
  list.innerHTML = seriesItems.length
    ? seriesItems
        .map(
          (series) => `
            <article class="admin-item">
              <img class="admin-item__thumb" src="${escapeHtml(safeImageUrl(series.imageUrl))}" alt="">
              <div class="admin-item__content">
                <h3>${escapeHtml(series.title)}</h3>
                <p>${escapeHtml(series.description || "Keine Beschreibung")}</p>
              </div>
              <div class="admin-item__actions">
                <button class="button button--danger button--small" data-delete-series="${escapeHtml(series.id)}" type="button">Löschen</button>
              </div>
            </article>
          `
        )
        .join("")
    : emptyState("Keine Serien vorhanden", "Lege links eine neue Serie an.");
  bindImageFallbacks(list);
  renderSeriesOptions();
}

function renderSeriesOptions() {
  const select = document.querySelector("#episode-series-select");
  const currentValue = select.value;
  select.innerHTML = seriesItems.length
    ? seriesItems
        .map(
          (series) =>
            `<option value="${escapeHtml(series.id)}">${escapeHtml(series.title)}</option>`
        )
        .join("")
    : '<option value="">Zuerst eine Serie anlegen</option>';
  select.disabled = !seriesItems.length;
  if (seriesItems.some((item) => item.id === currentValue)) {
    select.value = currentValue;
  }
}

function renderEpisodes() {
  const list = document.querySelector("#admin-episodes-list");
  const seriesById = new Map(seriesItems.map((item) => [item.id, item.title]));
  const sorted = [...episodes].sort(
    (a, b) =>
      (seriesById.get(a.seriesId) || "").localeCompare(seriesById.get(b.seriesId) || "") ||
      Number(a.seasonNumber) - Number(b.seasonNumber) ||
      Number(a.episodeNumber) - Number(b.episodeNumber)
  );

  list.innerHTML = sorted.length
    ? sorted
        .map(
          (episode) => `
            <article class="admin-item">
              <div class="admin-item__icon">S${Number(episode.seasonNumber)}F${Number(episode.episodeNumber)}</div>
              <div class="admin-item__content">
                <h3>${escapeHtml(episode.title)}</h3>
                <p>${escapeHtml(seriesById.get(episode.seriesId) || "Gelöschte Serie")} · ${escapeHtml(episode.videoUrl)}</p>
              </div>
              <div class="admin-item__actions">
                <button class="button button--danger button--small" data-delete-episode="${escapeHtml(episode.id)}" type="button">Löschen</button>
              </div>
            </article>
          `
        )
        .join("")
    : emptyState("Keine Episoden vorhanden", "Füge einer Serie ihre erste Episode hinzu.");
}

function renderUsers() {
  const list = document.querySelector("#admin-users-list");
  list.innerHTML = users.length
    ? users
        .map((user) => {
          const isSelf = user.uid === currentUser.uid;
          return `
            <article class="admin-item">
              <div class="admin-item__icon">${escapeHtml(user.username?.charAt(0)?.toUpperCase() || "U")}</div>
              <div class="admin-item__content">
                <h3>${escapeHtml(user.username || "Ohne Benutzername")}${isSelf ? " (Du)" : ""}</h3>
                <p>${escapeHtml(user.email || "")} · ${escapeHtml(user.role || "user")}</p>
              </div>
              <div class="admin-item__actions">
                <select class="role-select" data-role-user="${escapeHtml(user.uid)}" ${isSelf ? "disabled" : ""} aria-label="Rolle für ${escapeHtml(user.username || "Benutzer")}">
                  <option value="user" ${user.role === "user" ? "selected" : ""}>user</option>
                  <option value="admin" ${user.role === "admin" ? "selected" : ""}>admin</option>
                </select>
                <button class="button button--danger button--small" data-delete-user="${escapeHtml(user.uid)}" ${isSelf ? "disabled" : ""} type="button">Löschen</button>
              </div>
            </article>
          `;
        })
        .join("")
    : emptyState("Keine Benutzer vorhanden", "Registrierte Nutzer erscheinen hier.");
}

function bindAdminTabs() {
  document.querySelectorAll("[data-admin-target]").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("[data-admin-target]").forEach((item) => {
        item.classList.toggle("is-active", item === tab);
      });
      document.querySelectorAll(".admin-panel").forEach((panel) => {
        panel.classList.toggle("is-hidden", panel.id !== tab.dataset.adminTarget);
      });
    });
  });
}

function bindCreateForm(selector, createFunction, successMessage) {
  document.querySelector(selector).addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    setButtonLoading(button, true);
    try {
      await createFunction(formDataToObject(form));
      form.reset();
      showToast(successMessage);
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      setButtonLoading(button, false);
    }
  });
}

async function handleDelete(button, type, id) {
  const definitions = {
    movie: {
      title: "Film löschen?",
      message: "Der Film verschwindet sofort auf allen Geräten.",
      action: () => deleteMovie(id)
    },
    series: {
      title: "Serie löschen?",
      message: "Die Serie und alle zugeordneten Episoden werden dauerhaft gelöscht.",
      action: () => deleteSeries(id)
    },
    episode: {
      title: "Episode löschen?",
      message: "Die Episode wird dauerhaft aus Firestore entfernt.",
      action: () => deleteEpisode(id)
    },
    user: {
      title: "Benutzer vollständig löschen?",
      message:
        "Das Firebase-Auth-Konto und die zugehörigen Firestore-Daten werden gelöscht. Dafür muss die mitgelieferte Firebase Function bereitgestellt sein.",
      action: () => deleteUserAccount(id)
    }
  };
  const definition = definitions[type];
  const confirmed = await confirmAction(definition);
  if (!confirmed) return;

  button.disabled = true;
  try {
    await definition.action();
    showToast("Eintrag wurde gelöscht.");
  } catch (error) {
    showToast(
      type === "user"
        ? "Nutzer konnte nicht vollständig gelöscht werden. Prüfe, ob die Firebase Function bereitgestellt wurde."
        : error.message,
      "error"
    );
    button.disabled = false;
  }
}

export async function init() {
  const session = await requireAuth({ admin: true });
  if (!session) return;
  currentUser = session.user;
  renderHeader(session.profile, "admin");
  bindAdminTabs();

  try {
    const seeded = await initializeDemoDataOnce();
    if (seeded) {
      showToast("Die einmaligen Beispieldaten wurden initialisiert.");
    }
  } catch (error) {
    showToast(`Initialisierung übersprungen: ${error.message}`, "error");
  }

  bindCreateForm("#movie-form", createMovie, "Film wurde hinzugefügt.");
  bindCreateForm("#series-form", createSeries, "Serie wurde hinzugefügt.");
  bindCreateForm("#episode-form", createEpisode, "Episode wurde hinzugefügt.");

  subscribeCollection("movies", (items) => {
    movies = items;
    renderMovies();
  });
  subscribeCollection("series", (items) => {
    seriesItems = items;
    renderSeries();
    renderEpisodes();
  });
  subscribeCollection("episodes", (items) => {
    episodes = items;
    renderEpisodes();
  });
  subscribeCollection("users", (items) => {
    users = items;
    renderUsers();
  });

  document.querySelector("#delete-all-movies").addEventListener("click", async (event) => {
    if (!movies.length) {
      showToast("Es sind keine Filme vorhanden.");
      return;
    }
    const confirmed = await confirmAction({
      title: "Alle Filme löschen?",
      message:
        "Alle Filme werden dauerhaft aus Firestore gelöscht. Sie werden nicht automatisch wiederhergestellt.",
      confirmLabel: "Alle löschen"
    });
    if (!confirmed) return;

    const button = event.currentTarget;
    setButtonLoading(button, true, "Wird gelöscht...");
    try {
      await deleteAllMovies();
      showToast("Alle Filme wurden dauerhaft gelöscht.");
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      setButtonLoading(button, false);
    }
  });

  document.body.addEventListener("click", (event) => {
    const movieButton = event.target.closest("[data-delete-movie]");
    if (movieButton) return handleDelete(movieButton, "movie", movieButton.dataset.deleteMovie);
    const seriesButton = event.target.closest("[data-delete-series]");
    if (seriesButton) return handleDelete(seriesButton, "series", seriesButton.dataset.deleteSeries);
    const episodeButton = event.target.closest("[data-delete-episode]");
    if (episodeButton) return handleDelete(episodeButton, "episode", episodeButton.dataset.deleteEpisode);
    const userButton = event.target.closest("[data-delete-user]");
    if (userButton) return handleDelete(userButton, "user", userButton.dataset.deleteUser);
  });

  document.querySelector("#admin-users-list").addEventListener("change", async (event) => {
    const select = event.target.closest("[data-role-user]");
    if (!select) return;
    select.disabled = true;
    try {
      await changeUserRole(select.dataset.roleUser, select.value);
      showToast("Benutzerrolle wurde aktualisiert.");
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      select.disabled = false;
    }
  });
}
