"use client";
import { useEffect, useState } from "react";

export default function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const attr = document.documentElement.getAttribute("data-theme");
    setDark(attr ? attr === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);
  function toggle() {
    const next = dark ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("cf-theme", next); } catch {}
    setDark(!dark);
  }
  return (
    <button type="button" className="btn" onClick={toggle} aria-label="Toggle light/dark theme">
      {dark ? "Light" : "Dark"}
    </button>
  );
}
