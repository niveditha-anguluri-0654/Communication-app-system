import { useEffect, useState } from "react";
import { db, auth } from "./firebase";
import { ref, onValue, remove, set } from "firebase/database";
import NavBar from "./NavBar";
import { signOut } from "firebase/auth";

export default function HomeScreen({ onSelectUser }) {
  const [users, setUsers] = useState({});
  const [searchText, setSearchText] = useState("");
  const [incomingGlobalCall, setIncomingGlobalCall] = useState(null);

  useEffect(() => {
    const usersRef = ref(db, "users");
    const onlineRef = ref(db, "online");

    onValue(usersRef, (snapshot) => {
      const data = snapshot.val() || {};
      setUsers((prev) => ({ ...prev, ...data }));
    });

    onValue(onlineRef, (snapshot) => {
      const onlineData = snapshot.val() || {};

      setUsers((prev) => {
        const updated = { ...prev };
        for (let uid in updated) {
          updated[uid].online = onlineData[uid] === true;
        }
        return updated;
      });
    });
  }, []);

  // Global incoming call listener
  useEffect(() => {
    const uid = auth.currentUser.uid;
    const callsRef = ref(db, "calls");

    const unsub = onValue(callsRef, (snap) => {
      let foundCall = null;
      snap.forEach((child) => {
        const chatId = child.key;
        const offer = child.val()?.offer;
        if (!offer) return;

        // Check if this call is meant for me
        if (chatId.includes(uid) && offer.caller !== uid) {
          foundCall = { chatId, offer };
        }
      });
      setIncomingGlobalCall(foundCall);
    });

    return () => unsub();
  }, []);

  const filteredUserIds = Object.keys(users)
    .filter((uid) => uid !== auth.currentUser.uid)
    .filter((uid) =>
      users[uid].username.toLowerCase().includes(searchText.toLowerCase())
    );

  // Logout handler
  const onLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: "100vh",
        backgroundColor: "#0F0F0F",
        fontFamily: "'Open Sans', sans-serif",
      }}
    >
      <NavBar
        title="Chat-Chat"
        currentUsername={
          auth.currentUser ? auth.currentUser.displayName || "" : ""
        }
        onLogout={onLogout}
      />
      <div
        style={{
          flex: 1,
          padding: "20px",
          overflowY: "auto",
        }}
      >
        <h2 style={{ color: "#FFC107" }}>Chats</h2>
        <p style={{ color: "#9E9E9E" }}>Select a user to chat</p>

        <input
          type="text"
          placeholder="Search users..."
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          style={{
            width: "100%",
            maxWidth: "400px",
            padding: "0.85rem 1.1rem",
            marginBottom: "1.5rem",
            background: "#1E1E1E",
            border: "none",
            borderRadius: "12px",
            color: "white",
            fontSize: "1rem",
            boxShadow: "0 2px 6px rgba(0,0,0,0.2)",
          }}
        />

        {filteredUserIds.map((uid) => (
          <div
            key={uid}
            onClick={() => onSelectUser(users[uid])}
            style={{
              padding: "1rem",
              marginBottom: "0.5rem",
              background: "#121212",
              borderRadius: "12px",
              cursor: "pointer",
              transition: "all 0.2s ease",
              boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
            }}
          >
            <div>
              <b style={{ color: "white", fontWeight: "bold" }}>
                {users[uid].username}
              </b>
              <br />
              <small style={{ color: "#9E9E9E" }}>{users[uid].email}</small>
            </div>

            <div>
              {users[uid].online ? (
                <span
                  className="material-icons"
                  style={{ color: "#4CAF50", fontSize: "18px" }}
                >
                  circle
                </span>
              ) : (
                <span
                  className="material-icons"
                  style={{ color: "#666666", fontSize: "18px" }}
                >
                  circle
                </span>
              )}
            </div>
          </div>
        ))}

        {incomingGlobalCall && (
          <div
            style={{
              position: "fixed",
              bottom: 20,
              right: 20,
              backgroundColor: "#333",
              color: "white",
              padding: "20px",
              borderRadius: "12px",
              boxShadow: "0 2px 10px rgba(0,0,0,0.4)",
              zIndex: 1000,
              maxWidth: "300px",
              fontFamily: "'Open Sans', sans-serif",
            }}
          >
            <p>
              Incoming call from <b>{users[incomingGlobalCall.offer.caller]?.username || incomingGlobalCall.offer.caller}</b>
            </p>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: "10px",
              }}
            >
              <button
                onClick={async () => {
                  if (!incomingGlobalCall) return;

                  const { chatId, offer } = incomingGlobalCall;
                  const callerUID = offer.caller;
                  const callerUser = users[callerUID];

                  try {
                    // Mark that callee accepted — PrivateChat will see this and run acceptCall()
                    await set(ref(db, `calls/${chatId}/acceptedBy`), auth.currentUser.uid);

                    // close the popup locally
                    setIncomingGlobalCall(null);

                    // now open the chat UI (PrivateChat mounts)
                    if (callerUser) {
                      onSelectUser(callerUser);
                    } else {
                      // fallback: try to open using the raw offer.caller UID
                      onSelectUser({ uid: callerUID, username: callerUID, email: "" });
                    }
                  } catch (e) {
                    console.error("Accept failed:", e);
                  }
                }}
                style={{
                  backgroundColor: "#4CAF50",
                  color: "white",
                  border: "none",
                  padding: "8px 12px",
                  borderRadius: "6px",
                  cursor: "pointer",
                }}
              >
                Accept
              </button>
              <button
                onClick={async () => {
                  try {
                    await remove(ref(db, `calls/${incomingGlobalCall.chatId}`));
                  } catch (e) {
                    console.error("Failed to remove call:", e);
                  }
                  setIncomingGlobalCall(null);
                }}
                style={{
                  backgroundColor: "#f44336",
                  color: "white",
                  border: "none",
                  padding: "8px 12px",
                  borderRadius: "6px",
                  cursor: "pointer",
                }}
              >
                Reject
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
