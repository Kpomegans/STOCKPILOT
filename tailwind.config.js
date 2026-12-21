/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        blue: "#1717F5",
        yellow: "#FFD400",
        white: "#FFFFFF",
        bg: "#EEF2FC",
        ink: "#17213D",
        mute: "#667085",
      },
    },
    fontFamily: {
      sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
    },
  },
  plugins: [],
}
