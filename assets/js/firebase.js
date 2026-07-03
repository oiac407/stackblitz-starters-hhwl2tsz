import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";
import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";

export const firebaseReady = isFirebaseConfigured;
export const firebaseApp = firebaseReady ? initializeApp(firebaseConfig) : null;
export const auth = firebaseReady ? getAuth(firebaseApp) : null;
export const db = firebaseReady ? getFirestore(firebaseApp) : null;
export const functions = firebaseReady ? getFunctions(firebaseApp, "europe-west1") : null;

export function assertFirebaseConfigured() {
  if (!firebaseReady) {
    throw new Error(
      "Firebase ist noch nicht konfiguriert. Trage deine Werte in assets/js/firebase-config.js ein."
    );
  }
}
