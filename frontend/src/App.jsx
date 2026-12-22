
import { useState } from "react";
import "./App.css";

const API = "http://localhost:5000/api";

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

  async function register() {
    try {
      const response = await fetch(`${API}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password })
      });

      const data = await response.json();
      setMessage(data.message);

      if (response.ok) {
        setIsLogin(true);
        setPassword("");
      }
    } catch {
      setMessage("Unable to connect to server");
    }
  }

  async function login() {
    try {
      const response = await fetch(`${API}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });

      const data = await response.json();
      setMessage(data.message);

      if (response.ok) {
        localStorage.setItem("token", data.token);
        setToken(data.token);
        setUser(data.user);
      }
    } catch {
      setMessage("Unable to connect to server");
    }
  }

  async function loadDashboard() {
    try {
      const response = await fetch(`${API}/dashboard`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      const data = await response.json();

      if (response.ok) {
        setUser(data.user);
        setMessage("Dashboard loaded successfully");
      } else {
        logout();
        setMessage(data.message);
      }
    } catch {
      setMessage("Unable to load dashboard");
    }
  }

  function logout() {
    localStorage.removeItem("token");
    setToken("");
    setUser(null);
    setMessage("Logged out successfully");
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
              className={isLogin ? "active" : ""}
              onClick={() => {
                setIsLogin(true);
                setMessage("");
              }}
            >
              Login
            </button>

            <button
              className={!isLogin ? "active" : ""}
              onClick={() => {
                setIsLogin(false);
                setMessage("");
              }}
            >
              Sign Up
            </button>
          </div>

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
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <button
            className="main-btn"
            onClick={isLogin ? login : register}
          >
            {isLogin ? "Login to Account" : "Create Account"}
          </button>

          <p className="message">{message}</p>

          <p className="footer-text">
            Secure Authentication System
          </p>

        </div>
      ) : (
        <div className="dashboard-card">

          <div className="dashboard-header">
            <div>
              <span className="welcome-label">WELCOME BACK</span>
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
            className="dashboard-btn"
            onClick={loadDashboard}
          >
            Refresh Dashboard
          </button>

          <button className="logout-btn" onClick={logout}>
            Logout
          </button>

          <p className="message">{message}</p>

        </div>
      )}

    </div>
  );
}

export default App;
