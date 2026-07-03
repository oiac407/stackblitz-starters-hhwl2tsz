import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../firebase.js";
import {
  friendlyAuthError,
  getUserProfile,
  loginAccount,
  registerAccount
} from "../auth.js";
import { setButtonLoading, showToast } from "../ui.js";

let authSubmissionInProgress = false;

function switchPanel(panelName) {
  document.querySelectorAll("[data-auth-tab]").forEach((tab) => {
    const active = tab.dataset.authTab === panelName;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
  });

  document.querySelectorAll("[data-auth-panel]").forEach((panel) => {
    panel.classList.toggle("is-hidden", panel.dataset.authPanel !== panelName);
  });

  const title = document.querySelector("#auth-title");
  title.textContent = panelName === "login" ? "Willkommen zurück" : "Dein Konto erstellen";
}

export async function init() {
  onAuthStateChanged(auth, async (user) => {
    if (user && !authSubmissionInProgress) {
      const profile = await getUserProfile(user.uid).catch(() => null);
      if (profile) {
        window.location.replace("/home.html");
      }
    }
  });

  const params = new URLSearchParams(window.location.search);
  if (params.get("error") === "missing-profile") {
    showToast("Zu diesem Login fehlt ein Firestore-Benutzerprofil.", "error");
  }
  if (params.get("error") === "profile-create") {
    const code = params.get("code") || "unknown";
    showToast(
      `Das Firestore-Profil konnte nicht erstellt werden (${code}). Bitte veröffentliche die aktuellen Firestore-Regeln.`,
      "error"
    );
  }

  document.querySelectorAll("[data-auth-tab]").forEach((tab) => {
    tab.addEventListener("click", () => switchPanel(tab.dataset.authTab));
  });

  document.querySelector("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const errorElement = document.querySelector("#login-error");
    const submitButton = form.querySelector('button[type="submit"]');
    errorElement.textContent = "";
    authSubmissionInProgress = true;
    setButtonLoading(submitButton, true, "Anmeldung läuft...");

    try {
      await loginAccount(
        document.querySelector("#login-email").value,
        document.querySelector("#login-password").value
      );
      window.location.replace("/home.html");
    } catch (error) {
      authSubmissionInProgress = false;
      console.error("Login oder Profilanlage fehlgeschlagen:", error);
      errorElement.textContent = friendlyAuthError(error);
      setButtonLoading(submitButton, false);
    }
  });

  document.querySelector("#register-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const errorElement = document.querySelector("#register-error");
    const submitButton = form.querySelector('button[type="submit"]');
    errorElement.textContent = "";
    authSubmissionInProgress = true;
    setButtonLoading(submitButton, true, "Konto wird erstellt...");

    try {
      await registerAccount({
        username: document.querySelector("#register-username").value,
        email: document.querySelector("#register-email").value,
        password: document.querySelector("#register-password").value
      });
      window.location.replace("/home.html");
    } catch (error) {
      authSubmissionInProgress = false;
      console.error("Registrierung oder Profilanlage fehlgeschlagen:", error);
      errorElement.textContent = friendlyAuthError(error);
      setButtonLoading(submitButton, false);
    }
  });
}
