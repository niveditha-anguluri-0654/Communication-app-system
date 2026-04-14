import React from "react";

export default function NavBar({ title, currentUsername, onLogout }) {
  return (
    <nav
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "12px 20px",
        backgroundColor: "#121212", // Dark, matches your theme
        borderBottom: "1px solid rgba(255, 255, 255, 0.05)", // Subtle, not white
        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.2)",
      }}
    >
      <div style={{ 
        fontWeight: "bold", 
        fontSize: "1.4rem", 
        color: "#FFC107", // Yellow title
        letterSpacing: "-0.5px"
      }}>
        {title}
      </div>
      
      <div style={{ 
        display: "flex", 
        alignItems: "center", 
        gap: "12px",
        color: "#EEEEEE",
        fontSize: "0.95rem"
      }}>
        <span>Hello, {currentUsername}</span>
        
        <button
          onClick={onLogout}
          style={{
            padding: "6px 16px",
            backgroundColor: "#FFC107",
            color: "#0F0F0F",
            border: "none",
            borderRadius: "8px",
            fontWeight: "600",
            fontSize: "0.9rem",
            cursor: "pointer",
            transition: "all 0.2s ease",
          }}
          onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "#FFA000"}
          onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "#FFC107"}
        >
          Logout
        </button>
      </div>
    </nav>
  );
}