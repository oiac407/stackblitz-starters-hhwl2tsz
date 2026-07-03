import { firebaseReady } from "./firebase.js";
import { showToast } from "./ui.js";

const pageName = document.body.dataset.page;

const pageLoaders = {
  login: () => import("./pages/login.js"),
  home: () => import("./pages/home.js"),
  series: () => import("./pages/series.js"),
  "series-detail": () => import("./pages/series-detail.js"),
  player: () => import("./pages/player.js"),
  profile: () => import("./pages/profile.js"),
  admin: () => import("./pages/admin.js")
};

function showConfigurationNotice() {
  const notice = document.createElement("div");
  notice.className = "toast toast--error";
  notice.innerHTML =
    "<div><strong>Firebase-Konfiguration fehlt.</strong><br><span>Trage deine Projektdaten in assets/js/firebase-config.js ein.</span></div>";

  const region = document.querySelector("#toast-region");
  if (region) {
    region.append(notice);
  }
}

async function bootstrap() {
  if (!firebaseReady) {
    showConfigurationNotice();
    return;
  }

  const loader = pageLoaders[pageName];
  if (!loader) return;

  try {
    const pageModule = await loader();
    await pageModule.init();
  } catch (error) {
    console.error(error);
    showToast(error.message || "Die Seite konnte nicht geladen werden.", "error");
  }
}

bootstrap();
