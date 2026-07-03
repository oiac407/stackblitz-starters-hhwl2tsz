import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { assertFirebaseConfigured, db, functions } from "./firebase.js";

const byCreatedDesc = (a, b) => {
  const aTime = a.createdAt?.toMillis?.() || 0;
  const bTime = b.createdAt?.toMillis?.() || 0;
  return bTime - aTime;
};

const byUpdatedDesc = (a, b) => {
  const aTime = a.updatedAt?.toMillis?.() || 0;
  const bTime = b.updatedAt?.toMillis?.() || 0;
  return bTime - aTime;
};

const mapSnapshot = (snapshot) =>
  snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));

export function subscribeCollection(name, callback, queryConstraint = null, onError = null) {
  assertFirebaseConfigured();
  const source = queryConstraint
    ? query(collection(db, name), queryConstraint)
    : collection(db, name);

  return onSnapshot(source, (snapshot) => callback(mapSnapshot(snapshot)), onError || undefined);
}

export function subscribeHomeData(uid, callback, onError) {
  assertFirebaseConfigured();
  const state = {
    movies: [],
    series: [],
    episodes: [],
    myList: [],
    continueWatching: [],
    ratings: []
  };

  const emit = () => callback({ ...state });
  const watch = (key, source, sorter = byCreatedDesc) =>
    onSnapshot(
      source,
      (snapshot) => {
        state[key] = mapSnapshot(snapshot).sort(sorter);
        emit();
      },
      onError
    );

  const unsubscribers = [
    watch("movies", collection(db, "movies")),
    watch("series", collection(db, "series")),
    watch("episodes", collection(db, "episodes")),
    watch("ratings", collection(db, "ratings")),
    watch("myList", query(collection(db, "myList"), where("uid", "==", uid)), byUpdatedDesc),
    watch(
      "continueWatching",
      query(collection(db, "continueWatching"), where("uid", "==", uid)),
      byUpdatedDesc
    )
  ];

  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

export async function getItem(collectionName, id) {
  assertFirebaseConfigured();
  const snapshot = await getDoc(doc(db, collectionName, id));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function getAll(collectionName) {
  assertFirebaseConfigured();
  const snapshot = await getDocs(collection(db, collectionName));
  return mapSnapshot(snapshot).sort(byCreatedDesc);
}

export function subscribeSeriesDetail(seriesId, callback, onError) {
  assertFirebaseConfigured();
  const state = { series: null, episodes: [] };
  const emit = () => callback({ ...state });

  const unsubscribeSeries = onSnapshot(
    doc(db, "series", seriesId),
    (snapshot) => {
      state.series = snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
      emit();
    },
    onError
  );

  const unsubscribeEpisodes = onSnapshot(
    query(collection(db, "episodes"), where("seriesId", "==", seriesId)),
    (snapshot) => {
      state.episodes = mapSnapshot(snapshot).sort(
        (a, b) =>
          Number(a.seasonNumber) - Number(b.seasonNumber) ||
          Number(a.episodeNumber) - Number(b.episodeNumber)
      );
      emit();
    },
    onError
  );

  return () => {
    unsubscribeSeries();
    unsubscribeEpisodes();
  };
}

export async function addToMyList(uid, item, contentType) {
  assertFirebaseConfigured();
  const reference = doc(db, "myList", `${uid}_${contentType}_${item.id}`);
  await setDoc(reference, {
    uid,
    contentId: item.id,
    contentType,
    title: item.title,
    description: item.description || "",
    imageUrl: item.imageUrl || "",
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp()
  });
}

export async function removeFromMyList(uid, contentType, contentId) {
  assertFirebaseConfigured();
  await deleteDoc(doc(db, "myList", `${uid}_${contentType}_${contentId}`));
}

export async function saveContinueWatching(uid, progressData) {
  assertFirebaseConfigured();
  const reference = doc(
    db,
    "continueWatching",
    `${uid}_${progressData.contentType}_${progressData.contentId}`
  );

  await setDoc(
    reference,
    {
      uid,
      ...progressData,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

function ratingDocId(uid, contentType, contentId) {
  return `${uid}_${contentType}_${contentId}`;
}

function normalizeRatingValue(value) {
  const rating = Number(value);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error("Bewertungen müssen zwischen 1 und 5 Sternen liegen.");
  }
  return rating;
}

export function getRatingSummary(ratings = [], contentType, contentId) {
  const values = ratings
    .filter((rating) => rating.contentType === contentType && rating.contentId === contentId)
    .map((rating) => Number(rating.value))
    .filter((value) => Number.isFinite(value) && value >= 1 && value <= 5);
  const count = values.length;
  const average = count
    ? values.reduce((sum, value) => sum + value, 0) / count
    : 0;

  return { average, count };
}

export function getUserRating(ratings = [], uid, contentType, contentId) {
  const rating = ratings.find(
    (entry) =>
      entry.uid === uid &&
      entry.contentType === contentType &&
      entry.contentId === contentId
  );
  return rating ? Number(rating.value) : 0;
}

export async function saveRating(uid, contentType, contentId, value) {
  assertFirebaseConfigured();
  if (!["movie", "series"].includes(contentType)) {
    throw new Error("Dieser Inhalt kann nicht bewertet werden.");
  }

  const rating = normalizeRatingValue(value);
  const reference = doc(db, "ratings", ratingDocId(uid, contentType, contentId));
  const snapshot = await getDoc(reference);
  const payload = {
    uid,
    contentType,
    contentId,
    value: rating,
    updatedAt: serverTimestamp()
  };

  if (!snapshot.exists()) {
    payload.createdAt = serverTimestamp();
  }

  await setDoc(reference, payload, { merge: true });
}

export async function createMovie(data) {
  return addDoc(collection(db, "movies"), {
    title: data.title.trim(),
    description: data.description?.trim() || "",
    imageUrl: data.imageUrl.trim(),
    videoUrl: data.videoUrl.trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export async function createSeries(data) {
  return addDoc(collection(db, "series"), {
    title: data.title.trim(),
    description: data.description.trim(),
    imageUrl: data.imageUrl.trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export async function createEpisode(data) {
  return addDoc(collection(db, "episodes"), {
    seriesId: data.seriesId,
    seasonNumber: Number(data.seasonNumber),
    episodeNumber: Number(data.episodeNumber),
    title: data.title.trim(),
    description: data.description?.trim() || "",
    videoUrl: data.videoUrl.trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export async function updateMovie(id, data) {
  await updateDoc(doc(db, "movies", id), {
    title: data.title.trim(),
    description: data.description?.trim() || "",
    imageUrl: data.imageUrl.trim(),
    videoUrl: data.videoUrl.trim(),
    updatedAt: serverTimestamp()
  });
}

export async function updateSeries(id, data) {
  await updateDoc(doc(db, "series", id), {
    title: data.title.trim(),
    description: data.description.trim(),
    imageUrl: data.imageUrl.trim(),
    updatedAt: serverTimestamp()
  });
}

export async function updateEpisode(id, data) {
  await updateDoc(doc(db, "episodes", id), {
    seriesId: data.seriesId,
    seasonNumber: Number(data.seasonNumber),
    episodeNumber: Number(data.episodeNumber),
    title: data.title.trim(),
    description: data.description?.trim() || "",
    videoUrl: data.videoUrl.trim(),
    updatedAt: serverTimestamp()
  });
}

export async function deleteMovie(id) {
  await deleteDoc(doc(db, "movies", id));
}

export async function deleteEpisode(id) {
  await deleteDoc(doc(db, "episodes", id));
}

export async function deleteSeries(id) {
  const episodesSnapshot = await getDocs(
    query(collection(db, "episodes"), where("seriesId", "==", id))
  );
  const references = episodesSnapshot.docs.map((episode) => episode.ref);
  references.push(doc(db, "series", id));
  await deleteReferencesInChunks(references);
}

export async function deleteAllMovies() {
  const snapshot = await getDocs(collection(db, "movies"));
  await deleteReferencesInChunks(snapshot.docs.map((movie) => movie.ref));
}

async function deleteReferencesInChunks(references) {
  for (let index = 0; index < references.length; index += 450) {
    const batch = writeBatch(db);
    references.slice(index, index + 450).forEach((reference) => batch.delete(reference));
    await batch.commit();
  }
}

export async function changeUserRole(uid, role) {
  if (!["admin", "user"].includes(role)) {
    throw new Error("Ungültige Rolle.");
  }
  await updateDoc(doc(db, "users", uid), {
    role,
    updatedAt: serverTimestamp()
  });
}

export async function deleteUserAccount(uid) {
  const callable = httpsCallable(functions, "deleteUserAccount");
  await callable({ uid });
}

export async function initializeDemoDataOnce() {
  assertFirebaseConfigured();
  const markerRef = doc(db, "metadata", "initialization");
  const markerSnapshot = await getDoc(markerRef);
  if (markerSnapshot.exists()) {
    return false;
  }

  const existingSeries = await getDocs(query(collection(db, "series"), limit(1)));
  const existingMovies = await getDocs(query(collection(db, "movies"), limit(1)));
  const batch = writeBatch(db);

  if (existingSeries.empty && existingMovies.empty) {
    const seriesRef = doc(collection(db, "series"));
    const sharedVideo = "https://res.cloudinary.com/demo/video/upload/dog.mp4";

    batch.set(seriesRef, {
      title: "Eclipse Protocol",
      description:
        "Als eine fremde Sonne über der letzten Küstenmetropole aufgeht, entdeckt eine Archivarin eine Nachricht, die nicht für ihre Zeit bestimmt war.",
      imageUrl: "/assets/images/hero-cosmos.png",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    [
      {
        seasonNumber: 1,
        episodeNumber: 1,
        title: "Das rote Signal",
        description: "Mara empfängt eine Übertragung aus einer Zukunft, die niemals existieren dürfte."
      },
      {
        seasonNumber: 1,
        episodeNumber: 2,
        title: "Unter der Stadt",
        description: "Ein versiegeltes Archiv verändert alles, was die Bewohner über ihre Welt wissen."
      },
      {
        seasonNumber: 1,
        episodeNumber: 3,
        title: "Nullpunkt",
        description: "Die Crew muss entscheiden, welche Version ihrer Geschichte überleben soll."
      }
    ].forEach((episode) => {
      const episodeRef = doc(collection(db, "episodes"));
      batch.set(episodeRef, {
        seriesId: seriesRef.id,
        ...episode,
        videoUrl: sharedVideo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    });
  }

  batch.set(markerRef, {
    seeded: true,
    seededAt: serverTimestamp(),
    version: 1
  });
  await batch.commit();
  return true;
}
