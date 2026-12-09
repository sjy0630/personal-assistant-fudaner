import { createRoot } from 'react-dom/client';
import type { CompanionApi, CompanionTask } from './Companion';
import { Companion } from './Companion';
import '../styles.css';
import '../theme/warm-songti.css';
import '../theme/finals.css';
import './mobile.css';

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
const updateTheme = () => { document.documentElement.dataset.theme = systemTheme.matches ? 'dark' : 'light'; };
updateTheme();
systemTheme.addEventListener('change', updateTheme);

const date = new Date();
const due = new Date(date.getTime() + 18 * 3_600_000);
const localDue = new Date(due.getTime() - due.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const tasks: CompanionTask[] = [{ id: 'demo-lab', title: '提交 Lab 5 实验报告', course: '计算机系统', dueAt: localDue, submission: '上传到 eLearning' }];

const previewClient: CompanionApi = {
  async load() {
    return { today: {
      date: date.toLocaleDateString('zh-CN'), phase: 'regular', courses: [], freeSlots: [],
      deadlines: tasks.filter((task) => task.dueAt).map((task) => ({ itemId: task.id, title: task.title, dueAt: task.dueAt, done: false })),
      mailToReply: 2, weekProgress: { done: 2, total: 3 },
    }, tasks: [...tasks] };
  },
  async parse({ text }) {
    if (!text.trim()) throw new Error('演示预览需要通知文字。截图识别将在连接桌面端后使用。');
    const field = (label: string) => text.match(new RegExp(`(?:^|[\\n；;])\\s*${label}\\s*[:：]\\s*([^\\n；;]+)`))?.[1]?.trim() ?? '';
    const firstLine = text.trim().split(/[\n；;]/)[0] ?? '';
    const dueAt = field('截止时间').replace(' ', 'T');
    return {
      title: field('任务') || (/^(课程|截止时间|提交方式)\s*[:：]/.test(firstLine) ? '' : firstLine),
      course: field('课程'),
      dueAt: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(dueAt) && Number.isFinite(Date.parse(dueAt)) ? dueAt : '',
      submission: field('提交方式'),
    };
  },
  async confirm(draft) {
    tasks.push({ ...draft, id: String(Date.now()) });
  },
  async act(id, action) {
    const index = tasks.findIndex((task) => task.id === id);
    if (index < 0) throw new Error('这项任务已处理。');
    if (action === 'later' || action === 'done') tasks.splice(index, 1);
  },
};

createRoot(document.getElementById('root')!).render(<Companion client={previewClient} preview />);
