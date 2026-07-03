export const firebaseConfig = {
  apiKey: "AIzaSyD61pmq3fOUfhu28KfqLNTXZ2JtqSOKLkM",
  authDomain: "streaming-plattform.firebaseapp.com",
  projectId: "streaming-plattform",
  storageBucket: "streaming-plattform.firebasestorage.app",
  messagingSenderId: "1039091580896",
  appId: "1:1039091580896:web:3cde8308d2825cabca3585",
  measurementId: "G-QVJFE2MLXQ"
};

export const isFirebaseConfigured = !Object.values(firebaseConfig).some(
  (value) => !value || value.startsWith("YOUR_")
);