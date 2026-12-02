// js/firebase-config.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCBAYgMZ78ZvJYL58nCUQZmOoQHzX2wfos",
  authDomain: "academia-ingles-63f5a.firebaseapp.com",
  projectId: "academia-ingles-63f5a",
  storageBucket: "academia-ingles-63f5a.firebasestorage.app",
  messagingSenderId: "518108758424",
  appId: "1:518108758424:web:b2800372b8cc189c246bed",
  measurementId: "G-1RJ3YZYCXK"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
