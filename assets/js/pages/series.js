import { requireAuth } from "../auth.js";
import {
  addToMyList,
  getRatingSummary,
  removeFromMyList,
  subscribeCollection
} from "../data.js";
import {
  bindImageFallbacks,
  emptyState,
  mediaCard,
  renderHeader,
  showToast
} from "../ui.js";

let currentUser;
let seriesItems = [];
let listItems = [];
let ratings = [];
let searchQuery = "";
let sortMode = "newest";

function normalizeSearchValue(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function inList(id) {
  return listItems.some(
    (entry) => entry.contentType === "series" && entry.contentId === id
  );
}

function render() {
  const grid = document.querySelector("#series-grid");
  const normalizedQuery = normalizeSearchValue(searchQuery);
  const visibleSeries = seriesItems
    .filter((series) =>
      normalizeSearchValue(`${series.title} ${series.description || ""}`).includes(
        normalizedQuery
      )
    )
    .sort((a, b) => {
      if (sortMode === "title-asc") {
        return a.title.localeCompare(b.title, "de");
      }
      if (sortMode === "title-desc") {
        return b.title.localeCompare(a.title, "de");
      }
      return (
        (b.createdAt?.toMillis?.() || 0) -
        (a.createdAt?.toMillis?.() || 0)
      );
    });

  document.querySelector("#series-result-count").textContent =
    `${visibleSeries.length} ${visibleSeries.length === 1 ? "Serie" : "Serien"}`;
  grid.innerHTML = visibleSeries.length
    ? visibleSeries
        .map((series) =>
          mediaCard(series, {
            type: "series",
            inList: inList(series.id),
            ratingSummary: getRatingSummary(ratings, "series", series.id)
          })
        )
        .join("")
    : emptyState(
        searchQuery ? "Keine Serien gefunden" : "Keine Serien vorhanden",
        searchQuery
          ? "Versuche einen anderen Suchbegriff."
          : "Ein Admin kann im Adminbereich die erste Serie anlegen."
      );
  bindImageFallbacks(grid);
}

export async function init() {
  const session = await requireAuth();
  if (!session) return;
  currentUser = session.user;
  renderHeader(session.profile, "series");

  document.querySelector("#series-search").addEventListener("input", (event) => {
    searchQuery = event.target.value;
    render();
  });
  document.querySelector("#series-sort").addEventListener("change", (event) => {
    sortMode = event.target.value;
    render();
  });

  subscribeCollection("series", (items) => {
    seriesItems = items;
    render();
  });

  subscribeCollection("ratings", (items) => {
    ratings = items;
    render();
  }, null, (error) => showToast(error.message, "error"));

  // A user-specific listener avoids exposing another user's list in the UI.
  const { collection, onSnapshot, query, where } = await import("firebase/firestore");
  const { db } = await import("../firebase.js");
  onSnapshot(
    query(collection(db, "myList"), where("uid", "==", currentUser.uid)),
    (snapshot) => {
      listItems = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      render();
    }
  );

  document.querySelector("#series-grid").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-list-action]");
    if (!button) return;
    const card = button.closest("[data-content-id]");
    const item = seriesItems.find((series) => series.id === card.dataset.contentId);
    if (!item) return;

    button.disabled = true;
    try {
      if (button.dataset.listAction === "remove") {
        await removeFromMyList(currentUser.uid, "series", item.id);
        showToast("Aus deiner Liste entfernt.");
      } else {
        await addToMyList(currentUser.uid, item, "series");
        showToast("Zu deiner Liste hinzugefügt.");
      }
    } catch (error) {
      showToast(error.message, "error");
      button.disabled = false;
    }
  });
}
