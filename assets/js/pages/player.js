import { requireAuth } from "../auth.js";
import {
  getAll,
  getItem,
  getRatingSummary,
  getUserRating,
  saveContinueWatching,
  saveRating,
  subscribeCollection
} from "../data.js";
import { escapeHtml, formatRating, showToast } from "../ui.js";

function isDirectVideoUrl(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    const pathname = decodeURIComponent(url.pathname).toLowerCase();
    const fullUrl = url.href.toLowerCase();

    if (
      hostname.includes("youtube.com") ||
      hostname.includes("youtu.be") ||
      hostname.includes("drive.google.com")
    ) {
      return false;
    }

    const directMp4 = pathname.endsWith(".mp4");
    const cloudinaryVideo =
      hostname.endsWith("cloudinary.com") &&
      (pathname.includes("/video/upload/") || fullUrl.includes("f_mp4"));

    return ["http:", "https:"].includes(url.protocol) && (directMp4 || cloudinaryVideo);
  } catch {
    return false;
  }
}

function sortEpisodes(items) {
  return items.sort(
    (a, b) =>
      Number(a.seasonNumber) - Number(b.seasonNumber) ||
      Number(a.episodeNumber) - Number(b.episodeNumber)
  );
}

export async function init() {
  const session = await requireAuth();
  if (!session) return;

  const video = document.querySelector("#video-player");
  const errorPanel = document.querySelector("#player-error");
  const nextButton = document.querySelector("#next-episode-button");
  const ratingRoot = document.querySelector("#player-rating");
  const params = new URLSearchParams(window.location.search);
  const type = params.get("type");
  const id = params.get("id");
  let ratings = [];

  const navigateBack = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.href = "/home.html";
  };
  document.querySelector("#player-back").addEventListener("click", navigateBack);
  document.querySelector("#player-error-back").addEventListener("click", navigateBack);

  if (!["movie", "episode"].includes(type) || !id) {
    errorPanel.classList.remove("is-hidden");
    return;
  }

  let content;
  let series = null;
  let nextEpisode = null;
  let progressTitle;
  let progressSubtitle;
  let imageUrl;

  const renderMovieRating = () => {
    if (type !== "movie" || !content || !ratingRoot) return;
    const summary = getRatingSummary(ratings, "movie", id);
    const userRating = getUserRating(ratings, session.user.uid, "movie", id);
    ratingRoot.classList.remove("is-hidden");
    ratingRoot.innerHTML = `
      <span class="player-rating__summary">${escapeHtml(formatRating(summary))}</span>
      <span class="player-rating__stars" role="radiogroup" aria-label="Film bewerten">
        ${[1, 2, 3, 4, 5]
          .map(
            (value) => `
              <button class="rating-star-button rating-star-button--small ${value <= userRating ? "is-selected" : ""}" data-player-rating="${value}" type="button" role="radio" aria-checked="${value === userRating}">
                <span aria-hidden="true">★</span>
                <span class="sr-only">${value} von 5 Sternen</span>
              </button>
            `
          )
          .join("")}
      </span>
    `;
  };

  if (type === "movie") {
    content = await getItem("movies", id);
    progressTitle = content?.title;
    progressSubtitle = "Film";
    imageUrl = content?.imageUrl;
    document.querySelector("#player-kicker").textContent = "Film";
  } else {
    content = await getItem("episodes", id);
    if (content) {
      series = await getItem("series", content.seriesId);
      const allEpisodes = sortEpisodes(
        (await getAll("episodes")).filter(
          (episode) => episode.seriesId === content.seriesId
        )
      );
      const currentIndex = allEpisodes.findIndex((episode) => episode.id === id);
      nextEpisode = currentIndex >= 0 ? allEpisodes[currentIndex + 1] || null : null;
    }
    progressTitle = series?.title || content?.title;
    progressSubtitle = content
      ? `S${Number(content.seasonNumber)} · F${Number(content.episodeNumber)} · ${content.title}`
      : "Episode";
    imageUrl = series?.imageUrl;
    document.querySelector("#player-kicker").textContent = progressSubtitle;
  }

  if (!content) {
    errorPanel.querySelector("p").textContent = "Dieser Inhalt wurde nicht gefunden.";
    errorPanel.classList.remove("is-hidden");
    return;
  }

  if (type === "movie") {
    subscribeCollection("ratings", (items) => {
      ratings = items;
      renderMovieRating();
    }, null, (error) => showToast(error.message, "error"));

    ratingRoot?.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-player-rating]");
      if (!button) return;
      const buttons = ratingRoot.querySelectorAll("[data-player-rating]");
      buttons.forEach((item) => {
        item.disabled = true;
      });

      try {
        await saveRating(session.user.uid, "movie", id, button.dataset.playerRating);
        showToast("Danke, deine Bewertung wurde gespeichert.");
      } catch (error) {
        showToast(error.message, "error");
        buttons.forEach((item) => {
          item.disabled = false;
        });
      }
    });
  }

  document.querySelector("#player-title").textContent =
    type === "episode" ? series?.title || content.title : content.title;
  document.title = `${content.title} | Cinemora`;

  if (!isDirectVideoUrl(content.videoUrl)) {
    video.classList.add("is-hidden");
    errorPanel.classList.remove("is-hidden");
    return;
  }

  if (nextEpisode) {
    document.querySelector("#next-episode-title").textContent =
      `S${Number(nextEpisode.seasonNumber)} F${Number(nextEpisode.episodeNumber)} · ${nextEpisode.title}`;
    nextButton.addEventListener("click", () => {
      window.location.href = `/player.html?type=episode&id=${encodeURIComponent(nextEpisode.id)}`;
    });
  }

  const progressId = `${session.user.uid}_${type}_${id}`;
  const savedProgress = await getItem("continueWatching", progressId).catch(() => null);
  let lastSavedSecond = -10;

  const persistProgress = async (completed = false) => {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    const position = completed ? video.duration : video.currentTime;
    const progress = (position / video.duration) * 100;

    await saveContinueWatching(session.user.uid, {
      contentType: type,
      contentId: id,
      seriesId: series?.id || null,
      title: progressTitle,
      subtitle: progressSubtitle,
      imageUrl: imageUrl || "",
      position,
      duration: video.duration,
      progress,
      completed
    });
  };

  video.addEventListener("loadedmetadata", () => {
    const savedPosition = Number(savedProgress?.position || 0);
    if (savedPosition > 0 && savedPosition < video.duration - 5) {
      video.currentTime = savedPosition;
    }
  });

  video.addEventListener("timeupdate", () => {
    const remaining = video.duration - video.currentTime;
    if (type === "episode" && nextEpisode) {
      nextButton.classList.toggle(
        "is-hidden",
        !Number.isFinite(remaining) || remaining > 10
      );
    }

    if (video.currentTime - lastSavedSecond >= 5) {
      lastSavedSecond = video.currentTime;
      persistProgress(false).catch((error) => showToast(error.message, "error"));
    }
  });

  video.addEventListener("play", () => {
    persistProgress(false).catch((error) => showToast(error.message, "error"));
  });

  video.addEventListener("ended", () => {
    if (type === "episode" && nextEpisode) {
      nextButton.classList.remove("is-hidden");
    }
    persistProgress(true).catch((error) => showToast(error.message, "error"));
  });

  video.addEventListener("error", () => {
    video.classList.add("is-hidden");
    errorPanel.querySelector("p").textContent =
      "Der MP4-Link ist erreichbar, konnte aber vom Browser nicht abgespielt werden.";
    errorPanel.classList.remove("is-hidden");
  });

  window.addEventListener("pagehide", () => {
    persistProgress(video.ended).catch(() => {});
  });

  video.src = content.videoUrl;
  video.load();
}
