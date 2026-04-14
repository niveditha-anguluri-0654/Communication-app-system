// src/Whiteboard.js
import React, { useEffect, useRef, useState } from "react";
import { db, auth } from "./firebase";
import { ref, push, onChildAdded, remove } from "firebase/database";
import "../src/styles/Whiteboard.css"
/**
 * Whiteboard component (Realtime DB)
 *
 * Props:
 *  - chatId (string) : chat session id used to scope the whiteboard node
 *  - onClose()       : callback to close the whiteboard and return to call
 *  - localVideoRef   : ref to local video (optional) used for small preview
 */
export default function Whiteboard({ chatId, onClose, localVideoRef }) {
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const drawing = useRef(false);
  const currentPath = useRef([]); // current stroke points
  const [color, setColor] = useState("#000000");
  const [size, setSize] = useState(3);
  const [mode, setMode] = useState("pen"); // "pen" | "eraser"
  const strokesRef = useRef(null);
  const clearRef = useRef(null);

  // initialize canvas
  useEffect(() => {
    const resize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * devicePixelRatio;
      canvas.height = rect.height * devicePixelRatio;

      const ctx = canvas.getContext("2d");
      ctx.scale(devicePixelRatio, devicePixelRatio);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctxRef.current = ctx;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    };

    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  // setup Firebase listeners
  useEffect(() => {
    if (!chatId) return;
    strokesRef.current = ref(db, `whiteboards/${chatId}/strokes`);
    clearRef.current = ref(db, `whiteboards/${chatId}/clearedAt`);

    // listen for incoming strokes
    const unsubStroke = onChildAdded(strokesRef.current, (snap) => {
      const s = snap.val();
      if (!s) return;
      drawStrokeFromRemote(s);
    });

    // listen for clear events
    const unsubClear = onChildAdded(ref(db, `whiteboards/${chatId}/clearedAt`), (snap) => {
      // clearedAt child added -> clear canvas
      clearCanvasLocal();
    });

    return () => {
      try { unsubStroke(); } catch {}
      try { unsubClear(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  // helper: draw a stroke object received from remote
  const drawStrokeFromRemote = (stroke) => {
    if (!ctxRef.current) return;
    const ctx = ctxRef.current;
    const { path = [], color: c = "#000", size: s = 3, mode: m = "pen" } = stroke;

    if (!path.length) return;
    ctx.save();
    if (m === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0,0,0,1)";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = c;
    }
    ctx.lineWidth = s;
    ctx.beginPath();
    ctx.moveTo(path[0][0], path[0][1]);
    for (let i = 1; i < path.length; i++) {
      ctx.lineTo(path[i][0], path[i][1]);
    }
    ctx.stroke();
    ctx.closePath();
    ctx.restore();
  };

  // clear canvas locally and broadcast clear
  const clearCanvasLocal = () => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const broadcastClear = async () => {
    // push a timestamp to clearedAt to notify peers
    try {
      await push(ref(db, `whiteboards/${chatId}/clearedAt`), { by: auth.currentUser?.uid || "anon", ts: Date.now() });
      // Optionally, remove strokes node entirely to free DB (careful: history lost)
      await remove(ref(db, `whiteboards/${chatId}/strokes`));
    } catch (e) {
      console.warn("Failed to broadcast clear", e);
    }
  };

  // Mouse / touch handling
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const getPoint = (evt) => {
      const rect = canvas.getBoundingClientRect();
      if (evt.touches && evt.touches.length > 0) {
        return [evt.touches[0].clientX - rect.left, evt.touches[0].clientY - rect.top];
      } else {
        return [evt.clientX - rect.left, evt.clientY - rect.top];
      }
    };

    const pointerDown = (e) => {
      drawing.current = true;
      currentPath.current = [];
      const pt = getPoint(e);
      currentPath.current.push(pt);
      e.preventDefault();
    };

    const pointerMove = (e) => {
      if (!drawing.current) return;
      const pt = getPoint(e);
      currentPath.current.push(pt);
      // draw immediate to local canvas for responsiveness
      const ctx = ctxRef.current;
      if (!ctx) return;
      ctx.save();
      if (mode === "eraser") {
        ctx.globalCompositeOperation = "destination-out";
        ctx.strokeStyle = "rgba(0,0,0,1)";
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = color;
      }
      ctx.lineWidth = size;
      ctx.beginPath();
      const path = currentPath.current;
      const last = path[path.length - 2];
      const now = path[path.length - 1];
      if (last) ctx.moveTo(last[0], last[1]);
      ctx.lineTo(now[0], now[1]);
      ctx.stroke();
      ctx.closePath();
      ctx.restore();
      e.preventDefault();
    };

    const pointerUp = async (e) => {
      if (!drawing.current) return;
      drawing.current = false;
      // send stroke to Firebase
      const stroke = {
        uid: auth.currentUser?.uid || "anon",
        color,
        size,
        mode,
        path: currentPath.current,
        ts: Date.now(),
      };
      try {
        await push(ref(db, `whiteboards/${chatId}/strokes`), stroke);
      } catch (err) {
        console.warn("Failed to push stroke", err);
      }
      currentPath.current = [];
      e.preventDefault();
    };

    // event listeners
    canvas.addEventListener("mousedown", pointerDown);
    canvas.addEventListener("mousemove", pointerMove);
    window.addEventListener("mouseup", pointerUp);

    // touch
    canvas.addEventListener("touchstart", pointerDown, { passive: false });
    canvas.addEventListener("touchmove", pointerMove, { passive: false });
    window.addEventListener("touchend", pointerUp, { passive: false });

    return () => {
      canvas.removeEventListener("mousedown", pointerDown);
      canvas.removeEventListener("mousemove", pointerMove);
      window.removeEventListener("mouseup", pointerUp);

      canvas.removeEventListener("touchstart", pointerDown);
      canvas.removeEventListener("touchmove", pointerMove);
      window.removeEventListener("touchend", pointerUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId, color, size, mode]);

  // helper: export or snapshot (optional)
  const snapshotDataUrl = () => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return canvas.toDataURL("image/png");
  };

  return (
    <div className="whiteboard-overlay">
      <div className="whiteboard-panel">

        {/* Toolbar */}
        <div className="wb-toolbar">
          <div className="wb-toolbar-left">
            <button onClick={() => setMode("pen")} className={mode === "pen" ? "active" : ""}>Pen</button>
            <button onClick={() => setMode("eraser")} className={mode === "eraser" ? "active" : ""}>Eraser</button>
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} disabled={mode === "eraser"} />
            <input type="range" min="1" max="30" value={size} onChange={(e) => setSize(Number(e.target.value))} />
            <button onClick={async () => { clearCanvasLocal(); await broadcastClear(); }}>Clear</button>
          </div>

          <div className="wb-toolbar-right">
            <button onClick={() => {
              const url = snapshotDataUrl();
              if (url) {
                const a = document.createElement("a");
                a.href = url;
                a.download = `whiteboard-${Date.now()}.png`;
                a.click();
              }
            }}>Download</button>

            <button onClick={onClose}>Close</button>
          </div>
        </div>

        {/* Canvas */}
        <canvas ref={canvasRef} className="whiteboard-canvas" />

        {/* Local preview */}
        <div className="wb-local-preview">
          <video ref={localVideoRef} autoPlay muted playsInline className="wb-local-video" />
        </div>

      </div>
    </div>
  );
}
