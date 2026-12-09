import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
// 随应用打包的思源字体（Noto，SIL OFL 1.1，可变字重、按字符分片，只加载用到的部分）
import '@fontsource-variable/noto-sans-sc';
import '@fontsource-variable/noto-serif-sc';
import './styles.css';
import './theme/warm-songti.css';
// 校园漫步主题（决赛 UI 第二版）：把配色变量接到可调的 --dawn-* 上
import './theme/dawn-walk.css';
// 启动时就按用户选择（或系统）写入 data-theme，暖色主题的深浅色依赖它
import './theme';
// 配色：先用本机缓存立即上色，再以设置里保存的为准（设置 → 外观）
import { syncPaletteFromSettings } from './theme/palette';

void syncPaletteFromSettings();

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary scope="app"><App /></ErrorBoundary></StrictMode>);
