// src/App.js
import { Routes, Route } from "react-router-dom";
import Login from "./Login";
import HomeScreen from "./HomeScreen";
import PrivateChat from "./PrivateChat";
import ProtectedRoute from "./ProtectedRoute";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { ref, set, onDisconnect } from "firebase/database";
import { useEffect, useState } from "react";

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setCurrentUser(u);
      setLoading(false);

      if (u) {
        const uid = u.uid;

        set(ref(db, "users/" + uid + "/online"), true);
        onDisconnect(ref(db, "users/" + uid + "/online")).set(false);
        onDisconnect(ref(db, "users/" + uid + "/lastSeen")).set(Date.now());
      }
    });

    return () => unsubscribe();
  }, []);

  if (loading) {
    return null; // or a loading spinner component could be rendered here
  }

  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route
        path="/"
        element={
          <ProtectedRoute currentUser={currentUser}>
            {selectedUser ? (
              <PrivateChat
                otherUser={selectedUser}
                chatId={
                  currentUser.uid < selectedUser.uid
                    ? currentUser.uid + "_" + selectedUser.uid
                    : selectedUser.uid + "_" + currentUser.uid
                }
              />
            ) : (
              <HomeScreen onSelectUser={setSelectedUser} />
            )}
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}
