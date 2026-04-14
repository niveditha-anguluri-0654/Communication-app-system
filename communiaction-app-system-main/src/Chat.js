import { useState, useEffect, useRef } from "react";
import { db, auth } from "./firebase";
import { ref, push, onChildAdded } from "firebase/database";

export default function Chat() {
  const [messages, setMessages] = useState([]);
  const [msg, setMsg] = useState("");
  const messagesEndRef = useRef(null);

  useEffect(() => {
    const messagesRef = ref(db, "messages");
    onChildAdded(messagesRef, (snapshot) => {
      setMessages((prev) => [...prev, snapshot.val()]);
    });
  }, []);

  // Auto scroll to newest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = () => {
    if (!msg.trim()) return;
    push(ref(db, "messages"), {
      user: auth.currentUser.email,
      text: msg,
      timestamp: Date.now(),
    });
    setMsg("");
  };

  return (
    <div className="chat">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2>Chat Room</h2>
        <button onClick={() => auth.signOut()}>Logout</button>
      </div>

      <div className="messages">
        {messages.map((m, i) => (
          <div
            key={i}
            className={`message ${m.user === auth.currentUser.email ? "me" : "other"}`}
          >
            {m.text}
          </div>
        ))}

        <div ref={messagesEndRef}></div>
      </div>

      <div className="chat-input-area">
        <input
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
          placeholder="Type a message..."
        />
        <button onClick={sendMessage}>Send</button>
      </div>
    </div>
  );
}
