import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Landing           from "./pages/Landing";
import Login             from "./pages/Login";
import Register          from "./pages/Register";
import Playground        from "./pages/Playground";
import Dashboard         from "./pages/Dashboard";
import GoogleAuthSuccess from "./pages/GoogleAuthSuccess";

/* ── Protected Route — fixed: checks token synchronously ── */
function ProtectedRoute({ children }) {
  const token = localStorage.getItem("inferx_token");
  return token ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Google OAuth callback landing */}
        <Route path="/auth/success" element={<GoogleAuthSuccess />} />

        {/* Public */}
        <Route path="/"         element={<Landing />} />
        <Route path="/login"    element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Protected */}
        <Route path="/app"       element={<ProtectedRoute><Playground /></ProtectedRoute>} />
        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}