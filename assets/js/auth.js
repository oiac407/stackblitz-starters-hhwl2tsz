import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile
} from "firebase/auth";
import {
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc
} from "firebase/firestore";
import { assertFirebaseConfigured, auth, db } from "./firebase.js";

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,24}$/;

export function normalizeUsername(username) {
  return username.trim().toLowerCase();
}

export function validateUsername(username) {
  if (!USERNAME_PATTERN.test(username.trim())) {
    throw new Error(
      "Der Benutzername muss 3-24 Zeichen lang sein und darf nur Buchstaben, Zahlen, Punkt, Unterstrich oder Bindestrich enthalten."
    );
  }
}

export function friendlyAuthError(error) {
  if (
    error?.code === "permission-denied" ||
    error?.code === "firestore/permission-denied"
  ) {
    return "Firestore hat die Profilanlage blockiert. Bitte veröffentliche die aktuellen Firestore-Regeln.";
  }

  const messages = {
    "auth/email-already-in-use": "Für diese E-Mail-Adresse existiert bereits ein Konto.",
    "auth/invalid-credential": "E-Mail-Adresse oder Passwort ist nicht korrekt.",
    "auth/invalid-email": "Bitte gib eine gültige E-Mail-Adresse ein.",
    "auth/missing-password": "Bitte gib dein Passwort ein.",
    "auth/weak-password": "Das Passwort muss mindestens 6 Zeichen lang sein.",
    "auth/too-many-requests": "Zu viele Versuche. Bitte warte einen Moment und versuche es erneut.",
    "auth/network-request-failed": "Keine Verbindung zu Firebase. Prüfe deine Internetverbindung."
  };

  return messages[error?.code] || error?.message || "Ein unerwarteter Fehler ist aufgetreten.";
}

export async function ensureUserProfile(
  user,
  requestedUsername,
  allowGeneratedSuffix = false
) {
  const existingProfile = await getUserProfile(user.uid);
  if (existingProfile) {
    return existingProfile;
  }

  await user.getIdToken(true);

  const baseUsername = String(
    requestedUsername || user.displayName || user.email?.split("@")[0] || "user"
  )
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .slice(0, 20);
  const safeBase = baseUsername.length >= 3 ? baseUsername : `user${user.uid.slice(0, 5)}`;

  const maximumAttempts = allowGeneratedSuffix ? 20 : 1;
  for (let attempt = 0; attempt < maximumAttempts; attempt += 1) {
    const candidate = attempt === 0 ? safeBase : `${safeBase}${attempt + 1}`;
    const usernameLower = normalizeUsername(candidate);
    const usernameRef = doc(db, "usernames", usernameLower);
    const userRef = doc(db, "users", user.uid);
    let usernameWasCreated = false;

    try {
      await runTransaction(db, async (transaction) => {
        const usernameSnapshot = await transaction.get(usernameRef);

        if (
          usernameSnapshot.exists() &&
          usernameSnapshot.data().uid !== user.uid
        ) {
          const error = new Error("Dieser Benutzername ist bereits vergeben.");
          error.code = "username-already-exists";
          throw error;
        }

        if (!usernameSnapshot.exists()) {
          usernameWasCreated = true;
          transaction.set(usernameRef, {
            uid: user.uid,
            createdAt: serverTimestamp()
          });
        }
      });

      await setDoc(userRef, {
        uid: user.uid,
        email: user.email || "",
        username: candidate,
        usernameLower,
        role: "user",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      if (user.displayName !== candidate) {
        await updateProfile(user, { displayName: candidate });
      }

      const createdProfile = await getUserProfile(user.uid);
      if (!createdProfile) {
        throw new Error("Das Firestore-Benutzerprofil wurde nicht gespeichert.");
      }
      return createdProfile;
    } catch (error) {
      if (usernameWasCreated) {
        await deleteDoc(usernameRef).catch(() => {});
      }
      if (error.code !== "username-already-exists") {
        throw error;
      }
    }
  }

  throw new Error(
    allowGeneratedSuffix
      ? "Es konnte kein freier Benutzername erzeugt werden."
      : "Dieser Benutzername ist bereits vergeben."
  );
}

export async function registerAccount({ email, password, username }) {
  assertFirebaseConfigured();
  validateUsername(username);

  const cleanUsername = username.trim();
  let credential;

  try {
    credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(credential.user, { displayName: cleanUsername });

    await ensureUserProfile(credential.user, cleanUsername);

    return credential.user;
  } catch (error) {
    if (credential?.user) {
      await deleteUser(credential.user).catch(() => {});
    }
    throw error;
  }
}

export async function loginAccount(email, password) {
  assertFirebaseConfigured();
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  const profile = await getUserProfile(credential.user.uid);
  if (!profile) {
    await ensureUserProfile(credential.user, null, true);
  }
  return credential.user;
}

export async function logoutAccount() {
  assertFirebaseConfigured();
  await signOut(auth);
  window.location.href = "/";
}

export function waitForAuthState() {
  assertFirebaseConfigured();
  return new Promise((resolve, reject) => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        unsubscribe();
        resolve(user);
      },
      reject
    );
  });
}

export async function getUserProfile(uid) {
  const snapshot = await getDoc(doc(db, "users", uid));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function requireAuth({ admin = false } = {}) {
  const user = await waitForAuthState();

  if (!user) {
    window.location.replace("/");
    return null;
  }

  const profile = await getUserProfile(user.uid);
  if (!profile) {
    try {
      const repairedProfile = await ensureUserProfile(user, null, true);
      if (repairedProfile) {
        if (admin && repairedProfile.role !== "admin") {
          window.location.replace("/home.html");
          return null;
        }
        return { user, profile: repairedProfile };
      }
    } catch (error) {
      console.error("Firestore-Profil konnte nicht erstellt werden:", error);
      await signOut(auth);
      const code = encodeURIComponent(error.code || "unknown");
      window.location.replace(`/?error=profile-create&code=${code}`);
      return null;
    }

    await signOut(auth);
    window.location.replace("/?error=missing-profile");
    return null;
  }

  if (admin && profile.role !== "admin") {
    window.location.replace("/home.html");
    return null;
  }

  return { user, profile };
}

export async function renameUsername(user, newUsername) {
  assertFirebaseConfigured();
  validateUsername(newUsername);

  const cleanUsername = newUsername.trim();
  const newUsernameLower = normalizeUsername(cleanUsername);
  const userRef = doc(db, "users", user.uid);

  await runTransaction(db, async (transaction) => {
    const userSnapshot = await transaction.get(userRef);
    if (!userSnapshot.exists()) {
      throw new Error("Das Benutzerprofil wurde nicht gefunden.");
    }

    const currentData = userSnapshot.data();
    const oldUsernameLower = currentData.usernameLower;
    if (oldUsernameLower === newUsernameLower) {
      transaction.update(userRef, {
        username: cleanUsername,
        updatedAt: serverTimestamp()
      });
      return;
    }

    const newUsernameRef = doc(db, "usernames", newUsernameLower);
    const newUsernameSnapshot = await transaction.get(newUsernameRef);
    if (newUsernameSnapshot.exists() && newUsernameSnapshot.data().uid !== user.uid) {
      throw new Error("Dieser Benutzername ist bereits vergeben.");
    }

    transaction.set(newUsernameRef, {
      uid: user.uid,
      createdAt: serverTimestamp()
    });
    transaction.update(userRef, {
      username: cleanUsername,
      usernameLower: newUsernameLower,
      updatedAt: serverTimestamp()
    });

    if (oldUsernameLower) {
      transaction.delete(doc(db, "usernames", oldUsernameLower));
    }
  });

  await updateProfile(user, { displayName: cleanUsername });
}

export async function releaseUsername(usernameLower) {
  if (usernameLower) {
    await deleteDoc(doc(db, "usernames", usernameLower));
  }
}
