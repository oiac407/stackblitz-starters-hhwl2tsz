import { requireAuth, renameUsername } from "../auth.js";
import {
  bindLogoutButton,
  renderHeader,
  setButtonLoading,
  showToast
} from "../ui.js";

export async function init() {
  const session = await requireAuth();
  if (!session) return;
  renderHeader(session.profile, "profile");
  bindLogoutButton();

  const username = session.profile.username || "Cinemora User";
  document.querySelector("#profile-avatar").textContent =
    username.charAt(0).toUpperCase();
  document.querySelector("#profile-username").textContent = username;
  document.querySelector("#profile-email").textContent = session.profile.email;
  document.querySelector("#profile-role").textContent =
    session.profile.role === "admin" ? "Administrator" : "Nutzer";
  document.querySelector("#new-username").value = username;

  document.querySelector("#username-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const errorElement = document.querySelector("#username-error");
    const newUsername = document.querySelector("#new-username").value;
    errorElement.textContent = "";
    setButtonLoading(button, true);

    try {
      await renameUsername(session.user, newUsername);
      document.querySelector("#profile-username").textContent = newUsername.trim();
      document.querySelector("#profile-avatar").textContent =
        newUsername.trim().charAt(0).toUpperCase();
      showToast("Benutzername wurde geändert.");
    } catch (error) {
      errorElement.textContent = error.message;
    } finally {
      setButtonLoading(button, false);
    }
  });
}
