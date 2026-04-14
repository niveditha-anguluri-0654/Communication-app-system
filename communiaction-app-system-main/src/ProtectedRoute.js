import { Navigate } from "react-router-dom";

export default function ProtectedRoute({ children, currentUser }) {
  return currentUser ? children : <Navigate to="/login" replace />;
}
