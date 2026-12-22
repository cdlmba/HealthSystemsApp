import { useState, useEffect } from 'react';

// Matches --bg in src/index.css so the browser chrome follows the theme.
const THEME_COLORS = { light: '#ffffff', dark: '#000000' } as const;

function applyTheme(isLight: boolean) {
  document.documentElement.classList.toggle('light', isLight);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', isLight ? THEME_COLORS.light : THEME_COLORS.dark);
}

export function useTheme() {
  const [isLightMode, setIsLightMode] = useState(false);

  useEffect(() => {
    // Theme setup - defaults to dark mode, like TSD CRM
    const isLight = localStorage.getItem('dean_tracker_theme') === 'light';
    setIsLightMode(isLight);
    applyTheme(isLight);
  }, []);

  const toggleTheme = () => {
    setIsLightMode((prev) => {
      const next = !prev;
      applyTheme(next);
      localStorage.setItem('dean_tracker_theme', next ? 'light' : 'dark');
      return next;
    });
  };

  return { isLightMode, toggleTheme };
}
