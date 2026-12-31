/** @type {import('tailwindcss').Config} */
module.exports = {
  // NOTE: Update this to include the paths to all of your component files.
  content: ["./app/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        // Echox 换皮主色板（对应 docs/echox-style-tokens.md）
        echox: {
          accent: "#2563EB",
          accentSoft: "#EEF4FF",
          bg: "#F6F6F8",
          card: "#FFFFFF",
          sunken: "#F0F1F3",
          line: "#E5E7EB",
          text: "#111827",
          body: "#374151",
          muted: "#6B7280",
          faint: "#9CA3AF",
          danger: "#EF4444",
        },
      },
    },
  },
  plugins: [],
};
