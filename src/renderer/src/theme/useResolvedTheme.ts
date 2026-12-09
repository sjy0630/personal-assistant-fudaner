import { useEffect, useState } from 'react';

export type ResolvedTheme = 'light' | 'dark';

const read = (): ResolvedTheme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** 当前实际生效的深浅色（theme.ts 写在 <html data-theme> 上），切换或跟随系统变化时自动更新 */
export function useResolvedTheme(): ResolvedTheme {
  const [theme, setTheme] = useState(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    setTheme(read());
    return () => observer.disconnect();
  }, []);
  return theme;
}
