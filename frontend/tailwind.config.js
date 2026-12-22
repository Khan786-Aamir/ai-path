/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        space: {
          950: "#020512",
          900: "#060c1f",
          850: "#0b142c",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      animation: {
        "pulse-slow": "pulse 4.5s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "float": "float 6s ease-in-out infinite",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-8px)" },
        },
      },
      boxShadow: {
        aerospace:
          "0 0 0 1px rgba(34, 211, 238, 0.3), 0 18px 44px -14px rgba(14, 165, 233, 0.38)",
        "danger-glow":
          "0 0 0 1px rgba(244, 63, 94, 0.35), 0 12px 30px -10px rgba(244, 63, 94, 0.4)",
      },
    },
  },
  plugins: [],
};
