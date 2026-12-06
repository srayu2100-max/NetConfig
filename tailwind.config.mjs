/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  corePlugins: { preflight: false },
  theme: { extend: { colors: { brand: { 50: "#f0f3ff", 100: "#e0e7ff", 500: "#6366f1", 600: "#4f46e5", 700: "#4338ca" } }, fontSize: { "2xs": ["0.625rem", { lineHeight: "0.875rem" }] } } },
  plugins: [],
};
