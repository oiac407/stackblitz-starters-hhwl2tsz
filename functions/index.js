import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

initializeApp();

const firestore = getFirestore();

async function deleteQueryInChunks(query) {
  while (true) {
    const snapshot = await query.limit(400).get();
    if (snapshot.empty) return;

    const batch = firestore.batch();
    snapshot.docs.forEach((document) => batch.delete(document.ref));
    await batch.commit();
  }
}

export const deleteUserAccount = onCall(
  { region: "europe-west1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Du musst angemeldet sein.");
    }

    const callerSnapshot = await firestore.doc(`users/${request.auth.uid}`).get();
    if (!callerSnapshot.exists || callerSnapshot.data().role !== "admin") {
      throw new HttpsError("permission-denied", "Nur Admins dürfen Benutzer löschen.");
    }

    const targetUid = String(request.data?.uid || "");
    if (!targetUid) {
      throw new HttpsError("invalid-argument", "Die UID fehlt.");
    }
    if (targetUid === request.auth.uid) {
      throw new HttpsError(
        "failed-precondition",
        "Der eigene Admin-Account kann nicht gelöscht werden."
      );
    }

    const targetUserRef = firestore.doc(`users/${targetUid}`);
    const targetSnapshot = await targetUserRef.get();
    const usernameLower = targetSnapshot.data()?.usernameLower;

    await Promise.all([
      deleteQueryInChunks(
        firestore.collection("myList").where("uid", "==", targetUid)
      ),
      deleteQueryInChunks(
        firestore.collection("continueWatching").where("uid", "==", targetUid)
      )
    ]);

    const cleanupBatch = firestore.batch();
    cleanupBatch.delete(targetUserRef);
    if (usernameLower) {
      cleanupBatch.delete(firestore.doc(`usernames/${usernameLower}`));
    }
    await cleanupBatch.commit();

    try {
      await getAuth().deleteUser(targetUid);
    } catch (error) {
      if (error.code !== "auth/user-not-found") {
        throw new HttpsError("internal", "Das Auth-Konto konnte nicht gelöscht werden.");
      }
    }

    return { success: true };
  }
);
