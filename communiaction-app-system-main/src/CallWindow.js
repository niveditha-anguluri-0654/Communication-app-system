// src/CallWindow.js
import { useState } from "react";
import "../src/styles/CallWindow.css";

export default function CallWindow({
  localVideoRef,
  remoteVideoRef,
  onHangup,
  onToggleMute,
  onToggleCamera,
  onShareScreen,
  onOpenWhiteboard,
  muted,
  cameraOn,
}) {
  return (
    <div className="call-overlay">
      <div className="call-window">

        {/* Remote video (full screen) */}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="remote-video"
        />

        {/* Local video (floating) */}
        <video
          ref={localVideoRef}
          autoPlay
          muted
          playsInline
          className="local-video-floating"
        />

        {/* Bottom controls */}
        <div className="call-controls">
          <button className="call-btn" onClick={onToggleMute}>
            {muted ? "Unmute" : "Mute"}
          </button>

          <button className="call-btn" onClick={onToggleCamera}>
            {cameraOn ? "Camera Off" : "Camera On"}
          </button>

          <button className="call-btn" onClick={onShareScreen}>
            Share Screen
          </button>

          <button className="call-btn" onClick={onOpenWhiteboard}>
            Whiteboard
          </button>

          <button className="end-call-btn" onClick={onHangup}>
            End Call
          </button>
        </div>
      </div>
    </div>
  );
}
