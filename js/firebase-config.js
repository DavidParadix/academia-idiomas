 // js/firebase-config.js
  // Import the functions you need from the SDKs you need
  import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
  import { getAnalytics } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-analytics.js";
  // TODO: Add SDKs for Firebase products that you want to use
  // https://firebase.google.com/docs/web/setup#available-libraries

  // Your web app's Firebase configuration
  // For Firebase JS SDK v7.20.0 and later, measurementId is optional
  const firebaseConfig = {
    apiKey: "AIzaSyCBAYgMZ78ZvJYL58nCUQZmOoQHzX2wfos",
    authDomain: "academia-ingles-63f5a.firebaseapp.com",
    projectId: "academia-ingles-63f5a",
    storageBucket: "academia-ingles-63f5a.firebasestorage.app",
    messagingSenderId: "518108758424",
    appId: "1:518108758424:web:b2800372b8cc189c246bed",
    measurementId: "G-1RJ3YZYCXK"
  };

  // Initialize Firebase
  const app = initializeApp(firebaseConfig);
  const analytics = getAnalytics(app);

  export const app = initializeApp(firebaseConfig);
  export const auth = getAuth(app);
  export const db = getFirestore(app);
