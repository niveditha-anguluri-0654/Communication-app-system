// src/ScreenShare.js
//
// Utility to start / stop screen sharing and swap the outgoing video track
// into an existing RTCPeerConnection. Works with the pattern used earlier:
// - pcRef.current is the RTCPeerConnection
// - localStreamRef.current is the user's camera MediaStream
// - localVideoRef is a ref to a <video> element used to show the local stream
//
// Usage example (inside your component):
// const { stop } = await startScreenShare({ pcRef, localStreamRef, localVideoRef, onStarted });
// // later to stop:
// await stop();

export async function startScreenShare({ pcRef, localStreamRef, localVideoRef, onStarted } = {}) {
  if (!pcRef || !pcRef.current) throw new Error("pcRef.current is required");
  if (!localStreamRef) throw new Error("localStreamRef is required");

  // request screen stream
  const screenStream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: false, // keep audio handling separate (we use mic from localStream)
  });

  const screenTrack = screenStream.getVideoTracks()[0];
  if (!screenTrack) {
    // nothing to do
    return { stop: async () => {} };
  }

  // find the video sender in the peer connection
  const pc = pcRef.current;
  const senders = pc.getSenders ? pc.getSenders() : [];
  const videoSender = senders.find((s) => s.track && s.track.kind === "video");

  // Save original camera track (if any) so we can restore later
  const originalCameraTrack = localStreamRef.current
    ? localStreamRef.current.getVideoTracks()[0]
    : null;

  // replace the outgoing track with screen track
  if (videoSender && videoSender.replaceTrack) {
    await videoSender.replaceTrack(screenTrack);
  } else {
    // fallback: if no sender found, addTrack (less ideal)
    try {
      pc.addTrack(screenTrack, screenStream);
    } catch (e) {
      console.warn("fallback addTrack for screen share failed", e);
    }
  }

  // update local video element to show screen (optional UX)
  if (localVideoRef && localVideoRef.current) {
    localVideoRef.current.srcObject = screenStream;
  }

  // notify caller
  if (typeof onStarted === "function") onStarted(screenStream);

  // Provide stop() to restore camera
  const stop = async () => {
    try {
      // stop the screen track
      try {
        screenTrack.stop();
      } catch (e) {}

      // restore camera track to sender if possible
      if (videoSender && videoSender.replaceTrack) {
        if (originalCameraTrack) {
          await videoSender.replaceTrack(originalCameraTrack);
        } else {
          // nothing to replace - try to add local camera track back
          if (localStreamRef.current && localStreamRef.current.getVideoTracks().length) {
            await videoSender.replaceTrack(localStreamRef.current.getVideoTracks()[0]);
          }
        }
      } else {
        // fallback: try to remove added tracks and re-add camera
        try {
          // remove all senders with screenStream's id
          pc.getSenders().forEach((s) => {
            if (s.track && s.track.label === screenTrack.label) {
              try { pc.removeTrack(s); } catch (e) {}
            }
          });
          if (localStreamRef.current && localStreamRef.current.getVideoTracks().length) {
            pc.addTrack(localStreamRef.current.getVideoTracks()[0], localStreamRef.current);
          }
        } catch (err) {
          console.warn("fallback restore camera failed", err);
        }
      }

      // reset local video element to camera stream
      if (localVideoRef && localVideoRef.current) {
        if (localStreamRef.current) localVideoRef.current.srcObject = localStreamRef.current;
        else localVideoRef.current.srcObject = null;
      }
    } catch (e) {
      console.warn("Error stopping screen share:", e);
    }
  };

  // Also hook track.onended to auto-stop and restore camera
  screenTrack.onended = async () => {
    await stop();
  };

  return { stop, stream: screenStream };
}

/**
 * Helper: stop screen share by calling stop() returned from startScreenShare
 *
 * You can also call this with the object returned from startScreenShare:
 *
 * const session = await startScreenShare(...);
 * // later
 * await session.stop();
 */
export async function stopScreenShareSession(session) {
  if (!session) return;
  if (typeof session.stop === "function") {
    await session.stop();
  } else if (session.stream) {
    try {
      session.stream.getTracks().forEach((t) => t.stop());
    } catch (e) {}
  }
}
