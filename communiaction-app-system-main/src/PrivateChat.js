// src/PrivateChat.js
import { useState, useEffect, useRef, useCallback } from "react";
import { db, auth } from "./firebase";
import {
  ref,
  push,
  onChildAdded,
  onChildChanged,
  onValue,
  update,
  set,
  remove,
} from "firebase/database";
import "../src/styles/PrivateChat.css";
import { startScreenShare } from "./ScreenShare";
import Whiteboard from "./Whiteboard";

const DEFAULT_AVATAR = "/mnt/data/6323bc49-b9b5-44ff-a1d993a245d0.png";

export default function PrivateChat({ otherUser, chatId, onBack }) {


  // Chat state
  const [messages, setMessages] = useState([]);
  const [msg, setMsg] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef(null);

  // Call state
  const [callActive, setCallActive] = useState(false);      // true when in active call UI (remote + local + controls)
  const [incomingCall, setIncomingCall] = useState(null);   // offer object for incoming
  const [showCallerPanel, setShowCallerPanel] = useState(false); // new caller panel UI
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [outgoingCall, setOutgoingCall] = useState(false);
  const [localReady, setLocalReady] = useState(false);

  // Who started the call (true if this client created the offer)
  const isCallerRef = useRef(false);


  // WebRTC refs
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const candidateQueueRef = useRef([]); // holds ICE candidates until remoteDescription present

  // Firebase listeners unsub refs
  const offerUnsubRef = useRef(null);
  const answerUnsubRef = useRef(null);
  const iceUnsubRef = useRef(null);
  const callRootUnsubRef = useRef(null);
  const messagesAddUnsubRef = useRef(null);
  const messagesChangeUnsubRef = useRef(null);
  const typingUnsubRef = useRef(null);

  // screen session holder
  const screenSessionRef = useRef(null);

  // ---------------- MESSAGES ----------------
  useEffect(() => {
    const messagesRef = ref(db, `messages/${chatId}`);

    // new messages
    const unsubAdd = onChildAdded(messagesRef, (snap) => {
      const m = snap.val();
      setMessages((prev) => [...prev, { id: snap.key, ...m }]);

      // mark delivered if to me and status is "sent"
      try {
        if (m.to === auth.currentUser.uid && m.status === "sent") {
          update(ref(db, `messages/${chatId}/${snap.key}`), { status: "delivered" });
        }
      } catch (e) {
        console.warn("mark delivered failed", e);
      }
    });
    messagesAddUnsubRef.current = unsubAdd;

    // updates to messages (e.g., status changes)
    const unsubChange = onChildChanged(messagesRef, (snap) => {
      const updated = snap.val();
      setMessages((prev) => prev.map((it) => (it.id === snap.key ? { ...it, ...updated } : it)));
    });
    messagesChangeUnsubRef.current = unsubChange;

    return () => {
      try { messagesAddUnsubRef.current && messagesAddUnsubRef.current(); } catch {}
      try { messagesChangeUnsubRef.current && messagesChangeUnsubRef.current(); } catch {}
    };
  }, [chatId]);

  // autoscroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // mark as read when opening chat
  useEffect(() => {
    const msgRef = ref(db, `messages/${chatId}`);
    const unsub = onValue(msgRef, (snap) => {
      snap.forEach((child) => {
        const m = child.val();
        if (m.to === auth.currentUser.uid && m.status !== "read") {
          update(ref(db, `messages/${chatId}/${child.key}`), { status: "read" }).catch((e) =>
            console.warn("Failed to mark read", e)
          );
        }
      });
    });
    return () => unsub();
  }, [chatId]);

  // ---------------- TYPING ----------------
  useEffect(() => {
    const tRef = ref(db, `typing/${chatId}/${otherUser.uid}`);
    const unsub = onValue(tRef, (snap) => setIsTyping(snap.val() === true));
    typingUnsubRef.current = unsub;
    return () => {
      try { typingUnsubRef.current && typingUnsubRef.current(); } catch {}
    };
  }, [chatId, otherUser.uid]);

  const handleTyping = (text) => {
    setMsg(text);
    const myRef = ref(db, `typing/${chatId}/${auth.currentUser.uid}`);
    set(myRef, true);
    clearTimeout(window._typingTimer);
    window._typingTimer = setTimeout(() => {
      set(myRef, false);
    }, 1000);
  };

  const sendMessage = () => {
    if (!msg.trim()) return;
    push(ref(db, `messages/${chatId}`), {
      from: auth.currentUser.uid,
      to: otherUser.uid,
      text: msg,
      timestamp: Date.now(),
      status: "sent",
    });
    setMsg("");
  };

  const getTickIcon = (s) => {
    if (s === "sent") return <span className="material-icons" style={{ fontSize: "16px" }}>done</span>;
    if (s === "delivered") return <span className="material-icons" style={{ fontSize: "16px" }}>done_all</span>;
    if (s === "read") return <span className="material-icons" style={{ color: "blue", fontSize: "16px" }}>done_all</span>;
    return "";
  };

  // ---------------- WEBRTC HELPERS (REPLACED) ----------------
  function createPeer() {
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun1.l.google.com:19302" },
        { urls: "stun:stun2.l.google.com:19302" },
      ],
    });

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        // push ICE under calls/{chatId}/ice/{myUid}
        push(ref(db, `calls/${chatId}/ice/${auth.currentUser.uid}`), {
          candidate: e.candidate.candidate,
          sdpMid: e.candidate.sdpMid,
          sdpMLineIndex: e.candidate.sdpMLineIndex,
        }).catch((err) => console.warn("push ICE err", err));
      }
    };

    pc.ontrack = (evt) => {
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = evt.streams[0];
    };

    // override setRemoteDescription to flush queued ICEs after it succeeds
    const origSetRemote = pc.setRemoteDescription.bind(pc);
    pc.setRemoteDescription = async (desc) => {
      const res = await origSetRemote(desc);
      // flush candidate queue
      const queue = candidateQueueRef.current || [];
      while (queue.length) {
        const c = queue.shift();
        try {
          await pc.addIceCandidate(new RTCIceCandidate(c));
        } catch (e) {
          console.warn("add queued candidate failed", e);
        }
      }
      return res;
    };

    return pc;
  }

  // safe add ICE: if remoteDescription not present, queue candidate
  const safeAddIce = async (c) => {
    const pc = pcRef.current;
    if (!pc) return;
    if (pc.signalingState === "closed") return;
    if (!pc.remoteDescription) {
      candidateQueueRef.current.push(c);
      return;
    }
    try {
      await pc.addIceCandidate(new RTCIceCandidate(c));
    } catch (e) {
      console.warn("addIceCandidate failed", e);
    }
  };

  // ---------------- CALLER: start call (REPLACED) ----------------
  const startCall = async (type = "audio") => {
    // Add this at the top:
    await remove(ref(db, `calls/${chatId}`)).catch(() => {});

    // Show caller UI immediately (they can hang up while ringing)
    setShowCallerPanel(true); // show caller calling screen immediately
    setCallActive(false);

    isCallerRef.current = true;

    // get media
    const stream = await navigator.mediaDevices.getUserMedia(
      type === "video" ? { video: true, audio: true } : { audio: true, video: false }
    );
    localStreamRef.current = stream;

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }

    setCallActive(true); // caller should see panel immediately

    // create peer and add tracks
    const pc = createPeer();
    pcRef.current = pc;
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));

    // create offer and publish with caller id
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    await set(ref(db, `calls/${chatId}/offer`), {
      sdp: offer.sdp,
      type: offer.type,
      callType: type,
      caller: auth.currentUser.uid,
    });


    // attach answer listener defensively (will set remote desc when available)
    if (answerUnsubRef.current) try { answerUnsubRef.current(); } catch {}
    answerUnsubRef.current = onValue(ref(db, `calls/${chatId}/answer`), async (snap) => {
      const val = snap.val();
      if (!val) return;
      const pcNow = pcRef.current;
      if (!pcNow) return;

      try {
        await pcNow.setRemoteDescription(new RTCSessionDescription(val));
        // remote accepted — caller should stop showing "ringing" and remain in active UI
        setCallActive(true); // ensure active stays true
        setShowCallerPanel(false); // hide calling screen after answer
      } catch (err) {
        console.warn("Failed set remote desc (caller):", err);
      }
    });

    // listen for remote ICE (callee)
    if (iceUnsubRef.current) try { iceUnsubRef.current(); } catch {}
    iceUnsubRef.current = onValue(ref(db, `calls/${chatId}/ice/${otherUser.uid}`), (snap) => {
      const data = snap.val();
      if (!data) return;
      Object.values(data).forEach((c) => safeAddIce(c));
    });

    // also listen for call root removal to cleanup
    if (callRootUnsubRef.current) try { callRootUnsubRef.current(); } catch {}
    callRootUnsubRef.current = onValue(ref(db, `calls/${chatId}`), (snap) => {
      if (!snap.exists()) {
        // remote hung up or signaling cleared -> cleanup
        cleanupCall(false);
        setOutgoingCall(false);
        setCallActive(false);
        setShowCallerPanel(false);
      }
    });
  };

  // The useEffect hook for incoming call is moved to the top of component immediately after other data useEffects
  // Fix the listener to have safer incoming call checks

  // ---------------- CALLEE: incoming offer listener (PATCHED) ----------------
  useEffect(() => {
    const offerRef = ref(db, `calls/${chatId}/offer`);
    offerUnsubRef.current = onValue(offerRef, (snap) => {
      const offer = snap.val();

      if (!offer) {
        setIncomingCall(null);
        return;
      }

      // Ignore my own offer
      if (offer.caller === auth.currentUser.uid) return;

      // PATCH #3 safer ignore logic
      if (callActive) return;
      if (incomingCall) return;

      // Set incoming call popup
      setIncomingCall(offer);
    });

    return () => {
      try { offerUnsubRef.current && offerUnsubRef.current(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId, callActive, incomingCall]);

  // ---------------- CALLEE: accept call (REPLACED) ----------------
  const acceptCall = useCallback(async () => {
    if (!incomingCall) return;
    isCallerRef.current = false;

    const type = incomingCall.callType || "audio";
    setIncomingCall(null);
    setCallActive(true);

    // get media
    const stream = await navigator.mediaDevices.getUserMedia(
      type === "video" ? { video: true, audio: true } : { audio: true, video: false }
    );
    localStreamRef.current = stream;
    if (localVideoRef.current) localVideoRef.current.srcObject = stream;

    // create peer and add tracks
    const pc = createPeer();
    pcRef.current = pc;
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));

    // set remote description using incoming offer (plain object)
    try {
      await pc.setRemoteDescription(new RTCSessionDescription({
        sdp: incomingCall.sdp,
        type: incomingCall.type,
      }));
    } catch (e) {
      console.warn("Failed to set remote description (offer) on callee", e);
      // abort if cannot set
      return;
    }

    // create answer and publish
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await set(ref(db, `calls/${chatId}/answer`), { sdp: answer.sdp, type: answer.type, callee: auth.currentUser.uid });

    // clear the acceptedBy flag after writing answer
    await remove(ref(db, `calls/${chatId}/acceptedBy`)).catch(() => {});

    // listen for caller ICE candidates
    if (iceUnsubRef.current) try { iceUnsubRef.current(); } catch {}
    iceUnsubRef.current = onValue(ref(db, `calls/${chatId}/ice/${otherUser.uid}`), (snap) => {
      const data = snap.val();
      if (!data) return;
      Object.values(data).forEach((c) => safeAddIce(c));
    });

    // call root watcher already set in useEffect above
  }, [incomingCall, otherUser.uid, chatId]);

  // ---------------- CALLEE: auto-accept listener ----------------
  useEffect(() => {
    const acceptedByRef = ref(db, `calls/${chatId}/acceptedBy`);
    const unsub = onValue(acceptedByRef, (snap) => {
      const acceptedBy = snap.val();
      if (acceptedBy === auth.currentUser.uid && incomingCall && !callActive) {
        acceptCall();
      }
    });
    return () => unsub();
  }, [chatId, incomingCall, callActive, acceptCall]);

  // ---------------- CLEANUP & HANGUP (REPLACED) ----------------
  const cleanupCall = async (removeSignaling = false) => {
    setCallActive(false);
    setOutgoingCall(false);
    setIncomingCall(null);
    candidateQueueRef.current = [];

    // stop local tracks
    try {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
    } catch (e) {}

    // close pc
    try {
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
    } catch (e) {}

    // clear video srcObject
    try {
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
      if (localVideoRef.current) localVideoRef.current.srcObject = null;
    } catch (e) {}

    // detach firebase listeners for this call
    try { answerUnsubRef.current && answerUnsubRef.current(); } catch {}
    try { iceUnsubRef.current && iceUnsubRef.current(); } catch {}
    try { offerUnsubRef.current && offerUnsubRef.current(); } catch {}
    try { callRootUnsubRef.current && callRootUnsubRef.current(); } catch {}

    answerUnsubRef.current = null;
    iceUnsubRef.current = null;
    offerUnsubRef.current = null;
    callRootUnsubRef.current = null;

    // optionally remove signaling node (caller or callee may call this)
    if (removeSignaling) {
      try { await remove(ref(db, `calls/${chatId}`)); } catch {}
    }
  };

  const hangUp = async () => {
    try {
      if (screenSessionRef.current) {
        await screenSessionRef.current.stop();
      }
    } catch {}

    screenSessionRef.current = null;
    setIsScreenSharing(false);

    // full UI reset
    setShowCallerPanel(false);
    setCallActive(false);
    setOutgoingCall(false);
    setIncomingCall(null);
    setLocalReady(false);

    await cleanupCall(true);
  };

  const rejectCall = async () => {
    try { await remove(ref(db, `calls/${chatId}`)); } catch {}
    setCallActive(false);
    setIncomingCall(null);
    // optionally notify user
    // alert("Call Rejected");
  };

  // mute / camera toggles
  const toggleMute = () => {
    if (!localStreamRef.current) return;
    localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !t.enabled));
    setMuted((m) => !m);
  };
  const toggleCamera = () => {
    if (!localStreamRef.current) return;
    localStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = !t.enabled));
    setCameraOn((c) => !c);
  };

  // ---------------- SCREEN SHARE HANDLERS ----------------
  const handleStartScreenShare = async () => {
    try {
      const res = await startScreenShare({
        pcRef,
        localStreamRef,
        localVideoRef,
        onStarted: (screenStream) => {
          setIsScreenSharing(true);
        },
      });
      screenSessionRef.current = res;
    } catch (e) {
      console.error("screen share failed:", e);
    }
  };

  const handleStopScreenShare = async () => {
    if (screenSessionRef.current) {
      try {
        await screenSessionRef.current.stop();
      } catch (e) {}
      screenSessionRef.current = null;
      setIsScreenSharing(false);
    }
  };

  // cleanup on unmount
  useEffect(() => {
    return () => {
      try { cleanupCall(true); } catch {}
      try { window._typingTimer && clearTimeout(window._typingTimer); } catch {}
      try { messagesAddUnsubRef.current && messagesAddUnsubRef.current(); } catch {}
      try { messagesChangeUnsubRef.current && messagesChangeUnsubRef.current(); } catch {}
      try { typingUnsubRef.current && typingUnsubRef.current(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------- UI ----------------
  return (
    <div className="chat" style={{ fontFamily: "'Open Sans', sans-serif" }}>
      {/* header */}
      <div className="chat-header" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button className="back-btn" onClick={() => (onBack ? onBack() : window.location.reload())}>
          <span className="material-icons">arrow_back</span>
        </button>

        <img src={otherUser.avatar || DEFAULT_AVATAR} alt="avatar" className="avatar" />

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontWeight: 700, color: 'white' }}>{otherUser.username}</div>
          <div style={{ fontSize: 12, color: "#666" }}>{otherUser.online ? "Online" : (otherUser.lastSeen ? `Last seen: ${new Date(otherUser.lastSeen).toLocaleString()}` : "Offline")}</div>
        </div>

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "8px" }}>
          <button className="call-btn" onClick={() => startCall("audio")} title="Voice call">
            <span className="material-icons">call</span>
          </button>
          <button className="call-btn" onClick={() => startCall("video")} title="Video call">
            <span className="material-icons">videocam</span>
          </button>
        </div>
      </div>



      {/* Caller UI: waiting for answer (shows immediately for caller) */}
      {showCallerPanel && (
        <div className="call-overlay">
          <div className="call-status-text" style={{color:"white", marginBottom:"20px"}}>
            Calling <span style={{ color: 'white' }}>{otherUser.username}</span>…
          </div>

          {/* Local video preview */}
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="local-video"
            style={{ width: "200px", borderRadius: "12px", border: "2px solid #FFC107" }}
          />

          <div className="call-controls" style={{ marginTop: "20px" }}>
            <button className="end" onClick={hangUp}>Cancel</button>
          </div>
        </div>
      )}

      {/* Note: we show call overlay BOTH when callActive true OR when outgoingCall true (caller sees local preview while ringing) */}
      {callActive && (
        <div className="call-overlay">
          <video ref={remoteVideoRef} autoPlay playsInline className="remote-video" />
          <video ref={localVideoRef} autoPlay muted playsInline className="local-video" />

          {showWhiteboard && (
            <Whiteboard chatId={chatId} onClose={() => setShowWhiteboard(false)} localVideoRef={localVideoRef} />
          )}

          <div className="call-controls">
            <button className="mute" onClick={toggleMute}>{muted ? 'Unmute' : 'Mute'}</button>
            <button className="camera" onClick={toggleCamera}>{cameraOn ? 'Camera Off' : 'Camera On'}</button>

            {!isScreenSharing ? (
              <button className="screen-share-start" onClick={handleStartScreenShare}>
                Share Screen
              </button>
            ) : (
              <button className="screen-share-stop" onClick={handleStopScreenShare}>
                Stop Sharing
              </button>
            )}

            <button
              className="whiteboard-btn"
              onClick={() => setShowWhiteboard(!showWhiteboard)}
            >
              <span className="material-icons">
                gesture
              </span>
            </button>

            <button className="end" onClick={hangUp}>{callActive ? 'End' : 'Cancel'}</button>
          </div>
        </div>
      )}

      {/* Incoming for callee only */}
      {incomingCall && !callActive && (
        <div className="incoming-call">
          <h3 style={{color: 'white'}}>{otherUser.username}</h3>
          <p>Incoming call</p>
          <div className="call-actions">
            <button className="accept" onClick={acceptCall}>Accept</button>
            <button className="reject" onClick={rejectCall}>Reject</button>
          </div>
        </div>
      )}

      {/* typing indicator */}
      {isTyping && <div className="typing" style={{color: 'white'}}>{otherUser.username} is typing…</div>}

      {/* messages */}
      <div className="messages">
        {messages.map((m) => (
          <div key={m.id} className={`message ${m.from === auth.currentUser.uid ? "me" : "other"}`}>
            {m.text}
            {m.from === auth.currentUser.uid && <span className="ticks">{getTickIcon(m.status)}</span>}
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* input */}
      <div className="chat-input-area">
        <input value={msg} onChange={(e) => handleTyping(e.target.value)} placeholder="Type a message…" />
        <button onClick={sendMessage}>Send</button>
      </div>
    </div>
  );
}
