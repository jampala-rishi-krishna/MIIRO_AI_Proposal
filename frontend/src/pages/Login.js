import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaEye, FaEyeSlash } from "react-icons/fa";

// MIIRO Logo + Login Image
import LOGO_PATH from "../assets/MIIRO_logo.png";
import LOGIN_IMAGE from "../assets/login.png";

const VALID_CREDENTIALS = [
  { email: "Admin@gmail.com", password: "Admin@123", role: "admin" },
  { email: "Manager@gmail.com", password: "Manager@123", role: "manager" },
];

function Login({ onAuth }) {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  const togglePasswordVisibility = () =>
    setShowPassword((prev) => !prev);

  const handleSubmit = (e) => {
    e.preventDefault();

    const match = VALID_CREDENTIALS.find(
      (u) => u.email === email && u.password === password
    );

    if (match) {
      sessionStorage.setItem("aionos_auth", "1");
      sessionStorage.setItem("aionos_user_email", match.email);
      sessionStorage.setItem("aionos_user_role", match.role);

      if (typeof onAuth === "function") onAuth();

      // If the login page included a 'next' query param, navigate there. Otherwise go to /proposal
      try {
        const params = new URLSearchParams(window.location.search);
        const next = params.get('next');
        if (next) {
          navigate(next);
        } else {
          navigate('/proposal');
        }
      } catch (e) {
        navigate('/proposal');
      }
    } else {
      setError("Invalid email or password.");
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "row",
        fontFamily: "Georgia, 'Times New Roman', serif",
        backgroundColor: "#fff",
      }}
    >
      {/* LEFT SIDE — LOGIN IMAGE */}
      <div
        style={{
          flex: 1,
          backgroundImage: `url(${LOGIN_IMAGE})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
      ></div>

      {/* RIGHT SIDE — LOGIN FORM */}
      <div
        style={{
          flex: 1,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          padding: "60px",
          backgroundColor: "#fff",
        }}
      >
        <div style={{ width: "100%", maxWidth: "400px" }}>
          {/* Logo */}
          <div style={{ textAlign: "center", marginBottom: "30px" }}>
            <img
              src={LOGO_PATH}
              alt="MIIRO Hotels"
              style={{ width: "130px", objectFit: "contain" }}
            />
          </div>

          {/* Heading */}
          <h1
            style={{
              fontSize: "2.2rem",
              fontWeight: "600",
              textAlign: "center",
              marginBottom: "8px",
              color: "#111",
            }}
          >
            Welcome Back
          </h1>
          <p
            style={{
              textAlign: "center",
              color: "#555",
              marginBottom: "35px",
            }}
          >
            Sign in to generate MIIRO Hotel Proposals
          </p>

          {/* Form */}
          <form onSubmit={handleSubmit}>
            <label style={{ fontWeight: "600", marginBottom: "6px" }}>
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              style={{
                width: "100%",
                padding: "12px",
                borderRadius: "6px",
                border: "1px solid #ccc",
                marginBottom: "18px",
                fontSize: "1rem",
              }}
              required
            />

            <label style={{ fontWeight: "600", marginBottom: "6px" }}>
              Password
            </label>

            <div style={{ position: "relative", marginBottom: "20px" }}>
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                style={{
                  width: "100%",
                  padding: "12px",
                  borderRadius: "6px",
                  border: "1px solid #ccc",
                  fontSize: "1rem",
                }}
                required
              />
              <span
                onClick={togglePasswordVisibility}
                style={{
                  position: "absolute",
                  right: "12px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  cursor: "pointer",
                }}
              >
                {showPassword ? <FaEyeSlash size={20} /> : <FaEye size={20} />}
              </span>
            </div>

            {/* ERROR MESSAGE */}
            {error && (
              <p
                style={{
                  color: "red",
                  textAlign: "center",
                  marginBottom: "15px",
                }}
              >
                {error}
              </p>
            )}

            {/* Button */}
            <button
              type="submit"
              style={{
                width: "100%",
                padding: "14px",
                backgroundColor: "#000",
                color: "#fff",
                fontSize: "1.1rem",
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                fontWeight: "600",
              }}
            >
              Sign In
            </button>
          </form>

          {/* Footer */}
          <p
            style={{
              textAlign: "center",
              marginTop: "40px",
              color: "#777",
              fontSize: "0.85rem",
            }}
          >
            © 2025 MIIRO Hotels. All Rights Reserved.
          </p>
        </div>
      </div>
    </div>
  );
}

export default Login;
