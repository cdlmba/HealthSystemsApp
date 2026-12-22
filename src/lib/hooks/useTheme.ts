import { useState, useEffect } from 'react';

function applyTheme(isLight: boolean) {
  const root = document.documentElement;
  if (isLight) {
    root.setAttribute('data-theme', 'light');
    root.classList.add('light');
    root.classList.remove('dark');
  } else {
    root.setAttribute('data-theme', 'dark');
    root.classList.add('dark');
    root.classList.remove('light');
  }

  const themeColor = isLight ? '#ffffff' : '#000000';
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute('content', themeColor);
  });
}

export function useTheme() {
  const [isLightMode, setIsLightMode] = useState(false);

  useEffect(() => {
    const savedTheme = localStorage.getItem('dean_tracker_theme');
    const light = savedTheme === 'light';
    setIsLightMode(light);
    applyTheme(light);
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
