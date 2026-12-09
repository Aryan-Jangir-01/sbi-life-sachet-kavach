/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        sbi: {
          navy: "#0F1E46",
          indigo: "#1E3A8A",
          royal: "#1D4ED8",
          slate: "#F8FAFC",
          emerald: "#059669",
          emeraldBright: "#10B981",
          amber: "#D97706",
          coral: "#EF4444",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      keyframes: {
        "cover-pulse": {
          "0%, 100%": {
            boxShadow: "0 0 0 0 rgba(16, 185, 129, 0.45), 0 10px 25px -5px rgba(5, 150, 105, 0.25)",
          },
          "50%": {
            boxShadow: "0 0 0 10px rgba(16, 185, 129, 0), 0 14px 32px -5px rgba(5, 150, 105, 0.4)",
          },
        },
        "surge-pulse": {
          "0%, 100%": {
            boxShadow: "0 0 0 0 rgba(217, 119, 6, 0.5), 0 10px 28px -5px rgba(239, 68, 68, 0.3)",
          },
          "50%": {
            boxShadow: "0 0 0 12px rgba(217, 119, 6, 0), 0 16px 36px -5px rgba(217, 119, 6, 0.45)",
          },
        },
        "fade-slide-up": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "cover-pulse": "cover-pulse 2.4s ease-in-out infinite",
        "surge-pulse": "surge-pulse 1.8s ease-in-out infinite",
        "fade-slide-up": "fade-slide-up 0.35s ease-out forwards",
      },
    },
  },
  plugins: [],
};
