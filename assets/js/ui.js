import { logoutAccount } from "./auth.js";

const escapeMap = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#039;"
};

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => escapeMap[character]);
}

export function safeImageUrl(value) {
  const fallback = "/assets/images/hero-cosmos.png";
  if (!value) return fallback;
  if (value.startsWith("/")) return value;

  try {
    const parsed = new URL(value);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : fallback;
  } catch {
    return fallback;
  }
}

export function truncate(value = "", length = 150) {
  return value.length > length ? `${value.slice(0, length).trim()}...` : value;
}

export function formatRating(summary = {}) {
  const count = Number(summary.count || 0);
  if (!count) return "Noch keine Bewertungen";
  const average = Number(summary.average || 0).toFixed(1).replace(".", ",");
  return `${average} ★ · ${count} ${count === 1 ? "Bewertung" : "Bewertungen"}`;
}

export function ratingSummaryMarkup(summary = {}, className = "rating-summary") {
  const count = Number(summary.count || 0);
  const average = Number(summary.average || 0);
  const stars = count ? "★".repeat(Math.round(average)) : "☆";

  return `
    <div class="${escapeHtml(className)}" aria-label="${escapeHtml(formatRating(summary))}">
      <span class="rating-summary__stars" aria-hidden="true">${escapeHtml(stars)}</span>
      <span>${escapeHtml(formatRating(summary))}</span>
    </div>
  `;
}

export function showToast(message, type = "success") {
  const region = document.querySelector("#toast-region");
  if (!region) return;

  const toast = document.createElement("div");
  toast.className = `toast${type === "error" ? " toast--error" : ""}`;
  toast.textContent = message;
  region.append(toast);

  window.setTimeout(() => toast.remove(), 4200);
}

export function setButtonLoading(button, loading, label = "Wird gespeichert...") {
  if (!button) return;
  if (loading) {
    button.dataset.originalLabel = button.textContent;
    button.textContent = label;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalLabel || button.textContent;
    button.disabled = false;
  }
}

export function emptyState(title, description) {
  return `
    <div class="empty-state">
      <div>
        <span class="empty-state__icon">+</span>
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(description)}</p>
      </div>
    </div>
  `;
}

export async function confirmAction({
  title = "Bist du sicher?",
  message,
  confirmLabel = "Löschen",
  danger = true
}) {
  const root = document.querySelector("#modal-root");
  if (!root) return window.confirm(message);

  return new Promise((resolve) => {
    root.innerHTML = `
      <div class="modal-backdrop" role="presentation">
        <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <h2 id="modal-title">${escapeHtml(title)}</h2>
          <p>${escapeHtml(message)}</p>
          <div class="modal__actions">
            <button class="button button--ghost" data-modal-cancel type="button">Abbrechen</button>
            <button class="button ${danger ? "button--danger" : "button--primary"}" data-modal-confirm type="button">${escapeHtml(confirmLabel)}</button>
          </div>
        </section>
      </div>
    `;

    const close = (result) => {
      root.innerHTML = "";
      resolve(result);
    };

    root.querySelector("[data-modal-cancel]").addEventListener("click", () => close(false));
    root.querySelector("[data-modal-confirm]").addEventListener("click", () => close(true));
    root.querySelector(".modal-backdrop").addEventListener("click", (event) => {
      if (event.target.classList.contains("modal-backdrop")) close(false);
    });
  });
}

export function renderHeader(profile, currentPage) {
  const headerRoot = document.querySelector("#site-header");
  if (!headerRoot) return;

  const adminLink =
    profile.role === "admin"
      ? `<a class="${currentPage === "admin" ? "is-active" : ""}" href="/admin.html">Admin</a>`
      : "";
  const initial = escapeHtml(profile.username?.charAt(0)?.toUpperCase() || "C");

  headerRoot.className = "site-header";
  headerRoot.innerHTML = `
    <a class="brand" href="/home.html" aria-label="Cinemora Home">
      <span class="brand__mark">C</span><span>CINEMORA</span>
    </a>
    <nav id="site-nav" class="site-nav" aria-label="Hauptnavigation">
      <a class="${currentPage === "home" ? "is-active" : ""}" href="/home.html">Home</a>
      <a class="${currentPage === "series" || currentPage === "series-detail" ? "is-active" : ""}" href="/series.html">Serien</a>
      ${adminLink}
    </nav>
    <div class="header-actions">
      <a class="profile-link" href="/profile.html">
        <span class="header-avatar">${initial}</span>
        <span>${escapeHtml(profile.username)}</span>
      </a>
      <button class="icon-button mobile-nav-toggle" id="mobile-nav-toggle" type="button" aria-label="Navigation öffnen">☰</button>
    </div>
  `;

  const navigation = headerRoot.querySelector("#site-nav");
  headerRoot.querySelector("#mobile-nav-toggle")?.addEventListener("click", () => {
    navigation.classList.toggle("is-open");
  });

  const updateHeader = () => headerRoot.classList.toggle("is-scrolled", window.scrollY > 12);
  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });
}

export function mediaCard(item, options = {}) {
  const {
    type = "movie",
    inList = false,
    progress = null,
    description = item.description || "",
    badge = type === "series" ? "Serie" : "Film",
    ratingSummary = null
  } = options;
  const href =
    type === "series"
      ? `/series-detail.html?id=${encodeURIComponent(item.id)}`
      : `/player.html?type=movie&id=${encodeURIComponent(item.id)}`;
  const progressMarkup =
    progress !== null
      ? `<div class="progress-track" aria-label="${Math.round(progress)} Prozent angesehen"><span style="width:${Math.min(100, Math.max(0, progress))}%"></span></div>`
      : "";

  return `
    <article class="media-card" data-content-id="${escapeHtml(item.id)}" data-content-type="${escapeHtml(type)}">
      <a class="media-card__image-wrap" href="${href}">
        <img class="media-card__image" src="${escapeHtml(safeImageUrl(item.imageUrl))}" alt="" loading="lazy">
        <span class="media-card__badge">${escapeHtml(badge)}</span>
      </a>
      ${progressMarkup}
      <div class="media-card__body">
        <h3 title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</h3>
        ${ratingSummary ? ratingSummaryMarkup(ratingSummary, "media-card__rating") : ""}
        <p>${escapeHtml(truncate(description, 130))}</p>
        <div class="media-card__actions">
          <a class="button button--primary" href="${href}">${type === "series" ? "Öffnen" : "Ansehen"}</a>
          <button class="button button--ghost" data-list-action="${inList ? "remove" : "add"}" type="button">
            ${inList ? "Entfernen" : "+ Meine Liste"}
          </button>
        </div>
      </div>
    </article>
  `;
}

export function continueCard(item) {
  const href =
    item.contentType === "episode"
      ? `/player.html?type=episode&id=${encodeURIComponent(item.contentId)}`
      : `/player.html?type=movie&id=${encodeURIComponent(item.contentId)}`;
  const progress = Number(item.progress || 0);

  return `
    <article class="media-card">
      <a class="media-card__image-wrap" href="${href}">
        <img class="media-card__image" src="${escapeHtml(safeImageUrl(item.imageUrl))}" alt="" loading="lazy">
        <span class="media-card__badge">${item.contentType === "episode" ? "Episode" : "Film"}</span>
      </a>
      <div class="progress-track" aria-label="${Math.round(progress)} Prozent angesehen"><span style="width:${Math.min(100, Math.max(0, progress))}%"></span></div>
      <div class="media-card__body">
        <h3 title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(item.subtitle || "Weiterschauen")}</p>
        <div class="media-card__actions">
          <a class="button button--primary" href="${href}">Fortsetzen</a>
        </div>
      </div>
    </article>
  `;
}

export function bindImageFallbacks(root = document) {
  root.querySelectorAll("img").forEach((image) => {
    image.addEventListener(
      "error",
      () => {
        image.src = "/assets/images/hero-cosmos.png";
      },
      { once: true }
    );
  });
}

export function bindLogoutButton(selector = "#logout-button") {
  document.querySelector(selector)?.addEventListener("click", logoutAccount);
}
