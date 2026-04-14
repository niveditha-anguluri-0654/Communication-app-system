// src/Login.jsx
import { useState, useEffect } from "react";
import { auth, db } from "./firebase";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
} from "firebase/auth";
import { ref, set } from "firebase/database";
import { useNavigate } from "react-router-dom";
import "../src/styles/Login.css";


export default function Login() {
  const [mode, setMode] = useState("login"); // login | signup
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState(""); // only for signup
  const [error, setError] = useState("");

  const navigate = useNavigate();

  // Auto-redirect if already logged in
  useEffect(() => {
    onAuthStateChanged(auth, (u) => {
      if (u) navigate("/");
    });
  }, []);

  const handleLogin = async () => {
    setError("");
    try {
      await signInWithEmailAndPassword(auth, email, password);
      navigate("/");
    } catch (e) {
      if (e.code === "auth/user-not-found") setError("No user found.");
      else if (e.code === "auth/wrong-password") setError("Wrong password.");
      else setError("Login failed.");
    }
  };

  const handleSignup = async () => {
    setError("");

    if (username.trim().length < 3)
      return setError("Username must be 3+ characters.");

    try {
      const res = await createUserWithEmailAndPassword(auth, email, password);
      const user = res.user;

      await set(ref(db, "users/" + user.uid), {
        uid: user.uid,
        username,
        email,
        online: true,
        lastSeen: Date.now(),
      });

      navigate("/");
    } catch (e) {
      if (e.code === "auth/email-already-in-use")
        setError("Email already used.");
      else if (e.code === "auth/weak-password")
        setError("Password must be 6+ characters.");
      else setError("Signup failed.");
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-box">

        <h2>{mode === "login" ? "Login" : "Create Account"}</h2>

        {error && <div className="error-box">{error}</div>}

        {mode === "signup" && (
          <input
            type="text"
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        )}

        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        {mode === "login" ? (
          <button onClick={handleLogin}>Login</button>
        ) : (
          <button onClick={handleSignup}>Sign Up</button>
        )}

        <p className="switch-auth">
          {mode === "login" ? (
            <>
              Don’t have an account?{" "}
              <span onClick={() => setMode("signup")}>Sign Up</span>
            </>
          ) : (
            <>
              Already registered?{" "}
              <span onClick={() => setMode("login")}>Login</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
