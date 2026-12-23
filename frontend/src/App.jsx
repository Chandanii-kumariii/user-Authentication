import { useState, useEffect } from "react";

function normalizeApiUrl(rawUrl) {
  const base = (
    rawUrl || "https://user-authentication-1-umet.onrender.com/api"
  )
    .trim()
    .replace(/\/+$/, "");

  return base.endsWith("/api") ? base : `${base}/api`;
}

const API = normalizeApiUrl(import.meta.env.VITE_API_URL);

async function parseJsonSafe(response) {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    if (/^\s*<!doctype html|^\s*<html/i.test(text)) {
      return {
        message:
          response.status === 404
            ? "API endpoint not found. Check VITE_API_URL configuration."
            : `Unexpected server error (${response.status}).`
      };
    }
    return { message: text };
  }
}

function App() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLogin, setIsLogin] = useState(true);

  const [token, setToken] = useState(
    localStorage.getItem("token") || ""
  );

  const [user, setUser] = useState(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  // Register
  async function register() {
    if (!name.trim() || !email.trim() || !password) {
      setMessage("Please fill all fields");
      return;
    }

    if (password.length < 8) {
      setMessage("Password must be at least 8 characters");
      return;
    }

    try {
      setLoading(true);
      setMessage("");

      const response = await fetch(`${API}/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password
        })
      });

      const data = await parseJsonSafe(response);
      setMessage(
        data.message ||
          (response.ok ? "Registration completed" : "Registration failed")
      );

      if (response.ok) {
        setIsLogin(true);
        setPassword("");
      }
    } catch {
      setMessage("Unable to connect to server");
    } finally {
      setLoading(false);
    }
  }

  // Login
  async function login() {
    if (!email.trim() || !password) {
      setMessage("Please enter email and password");
      return;
    }

    try {
      setLoading(true);
      setMessage("");

      const response = await fetch(`${API}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email: email.trim(),
          password
        })
      });

      const data = await parseJsonSafe(response);

      if (response.ok) {
        localStorage.setItem("token", data.token);
        setToken(data.token);
        setUser(data.user);
        setMessage("Login successful!");
      } else {
        setMessage(data.message || "Login failed");
      }
    } catch {
      setMessage("Unable to connect to server");
    } finally {
      setLoading(false);
    }
  }

  // Dashboard
  async function loadDashboard(currentToken = token) {
    if (!currentToken) return;

    try {
      setLoading(true);

      const response = await fetch(`${API}/dashboard`, {
        headers: {
          Authorization: `Bearer ${currentToken}`
        }
      });

      const data = await parseJsonSafe(response);

      if (response.ok) {
        setUser(data.user);
        setMessage("Dashboard loaded successfully");
      } else if (response.status === 401 || response.status === 404) {
        logout();
        setMessage(data.message || "Session expired. Login again.");
      } else {
        setMessage(data.message || "Unable to load dashboard");
      }
    } catch {
      setMessage("Unable to load dashboard");
    } finally {
      setLoading(false);
    }
  }

  // Load dashboard after login or page refresh
  useEffect(() => {
    if (token) {
      loadDashboard(token);
    }
  }, []);

  // Logout
  function logout() {
    localStorage.removeItem("token");
    setToken("");
    setUser(null);
    setPassword("");
    setMessage("Logged out successfully");
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (isLogin) {
      login();
    } else {
      register();
    }
  }

  return (
    <div className="app-container">

      {!token ? (
        <div className="auth-card">

          <div className="logo">A</div>

          <h1>User Authentication</h1>
          <p className="subtitle">
            Welcome! Secure your account
          </p>

          <div className="tabs">
            <button
              type="button"
              className={isLogin ? "active" : ""}
              onClick={() => {
                setIsLogin(true);
                setMessage("");
              }}
            >
              Login
            </button>

            <button
              type="button"
              className={!isLogin ? "active" : ""}
              onClick={() => {
                setIsLogin(false);
                setMessage("");
              }}
            >
              Sign Up
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            {!isLogin && (
              <input
                type="text"
                placeholder="Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}

            <input
              type="email"
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <input
              type="password"
              placeholder="Password (minimum 8 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <button
              type="submit"
              className="main-btn"
              disabled={loading}
            >
              {loading
                ? "Please wait..."
                : isLogin
                ? "Login to Account"
                : "Create Account"}
            </button>
          </form>

          <p className="message">{message}</p>

          <p className="footer-text">
            Secure Authentication System
          </p>

        </div>
      ) : (
        <div className="dashboard-card">

          <div className="dashboard-header">
            <div>
              <span className="welcome-label">
                WELCOME BACK
              </span>

              <h1>Dashboard</h1>

              <p>Manage your account information.</p>
            </div>

            <div className="avatar">
              {user?.name?.charAt(0).toUpperCase() || "U"}
            </div>
          </div>

          <div className="profile-section">
            <h2>Profile Information</h2>

            <div className="info-box">
              <span>Full Name</span>
              <strong>{user?.name || "Loading..."}</strong>
            </div>

            <div className="info-box">
              <span>Email Address</span>
              <strong>{user?.email || "Loading..."}</strong>
            </div>

            <div className="status">
              <span className="status-dot"></span>
              Account authenticated
            </div>
          </div>

          <button
            type="button"
            className="dashboard-btn"
            onClick={() => loadDashboard()}
            disabled={loading}
          >
            {loading ? "Loading..." : "Refresh Dashboard"}
          </button>

          <button
            type="button"
            className="logout-btn"
            onClick={logout}
          >
            Logout
          </button>

          <p className="message">{message}</p>

        </div>
      )}

    </div>
  );
}

export default App;
