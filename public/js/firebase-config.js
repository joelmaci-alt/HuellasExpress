import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBulCMgxiCndRF7YQDbDY8LmU11-KNOC2g",
  authDomain: "huellas-express.firebaseapp.com",
  projectId: "huellas-express",
  storageBucket: "huellas-express.firebasestorage.app",
  messagingSenderId: "618445035044",
  appId: "1:618445035044:web:82f2bf2c4b16ae6a13eab1"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const CLOUDINARY_CONFIG = {
  cloudName: "gxfh58o1",
  uploadPreset: "huellas_unsigned",
  uploadUrl: "https://api.cloudinary.com/v1_1/gxfh58o1/image/upload"
};