import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyBL4k7uIWQ5PwgPuy7QioW-3cu1eSiIPLA",
  authDomain: "chat-chat-22591.firebaseapp.com",
  projectId: "chat-chat-22591",
  storageBucket: "chat-chat-22591.firebasestorage.app",
  messagingSenderId: "766958277760",
  appId: "1:766958277760:web:6953bfa73787f99df48265",
  measurementId: "G-55M8KH2CPY",
  databaseURL: "https://chat-chat-22591-default-rtdb.asia-southeast1.firebasedatabase.app/"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);
