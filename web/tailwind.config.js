/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html"],
  darkMode: "media",
  // classes applied only from JS strings — kept so purge never drops them
  safelist: ["text-ok", "text-err", "text-primary-strong", "text-ink", "bg-primary", "bg-line"],
  theme: {
    extend: {
      colors: {
        bg: "oklch(var(--bg)/<alpha-value>)",
        surface: "oklch(var(--surface)/<alpha-value>)",
        "surface-2": "oklch(var(--surface-2)/<alpha-value>)",
        line: "oklch(var(--border)/<alpha-value>)",
        ink: "oklch(var(--ink)/<alpha-value>)",
        muted: "oklch(var(--muted)/<alpha-value>)",
        primary: "oklch(var(--primary)/<alpha-value>)",
        "primary-ink": "oklch(var(--primary-ink)/<alpha-value>)",
        "primary-strong": "oklch(var(--primary-strong)/<alpha-value>)",
        phosphor: "oklch(var(--phosphor)/<alpha-value>)",
        ok: "oklch(var(--ok)/<alpha-value>)",
        warn: "oklch(var(--warn)/<alpha-value>)",
        err: "oklch(var(--err)/<alpha-value>)",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "Menlo", "monospace"],
      },
    },
  },
};
