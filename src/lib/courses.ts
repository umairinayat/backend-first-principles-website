import { getCollection, type CollectionEntry } from 'astro:content';

export type Course = CollectionEntry<'courses'>;
export type Lesson = CollectionEntry<'lessons'>;

export interface ModuleNode {
  slug: string;
  title: string;
  summary?: string;
  index: number;
  overview?: Lesson;
  lessons: Lesson[];
}

export interface CourseTree {
  course: Course;
  modules: ModuleNode[];
  /** Every page in reading order: module overview, then its lessons. */
  sequence: Lesson[];
  /** Only real lessons (no module overviews), in order. */
  lessons: Lesson[];
}

/** Lesson id is "<course>/<path>", e.g. "backend/http" or "system-design/cases/chat". */
export const courseOf = (l: Lesson) => l.id.split('/')[0];
export const pathOf = (l: Lesson) => l.id.split('/').slice(1).join('/');

export function withBase(path: string): string {
  if (/^(https?:)?\/\//.test(path) || path.startsWith('#')) return path;
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return base + (path.startsWith('/') ? path : '/' + path);
}

export const courseUrl = (courseId: string) => withBase(`/${courseId}/`);
export const lessonUrl = (l: Lesson) => withBase(`/${courseOf(l)}/${pathOf(l)}/`);

let cache: Promise<Map<string, CourseTree>> | null = null;

export function getTrees(): Promise<Map<string, CourseTree>> {
  if (cache) return cache;
  cache = (async () => {
    const courses = await getCollection('courses');
    const lessons = await getCollection('lessons', (l) => import.meta.env.DEV || !l.data.draft);
    const byId = new Map(lessons.map((l) => [l.id, l]));
    const trees = new Map<string, CourseTree>();
    for (const course of courses) {
      const modules: ModuleNode[] = course.data.modules.map((m, index) => {
        const ls = m.lessons.map((p) => {
          const l = byId.get(`${course.id}/${p}`);
          if (!l) throw new Error(`Course "${course.id}" lists lesson "${p}" but src/content/lessons/${course.id}/${p}.mdx does not exist.`);
          return l;
        });
        const overview = m.overview ? byId.get(`${course.id}/modules/${m.slug}`) : undefined;
        if (m.overview && !overview) throw new Error(`Module overview missing: lessons/${course.id}/modules/${m.slug}.mdx`);
        return { slug: m.slug, title: m.title, summary: m.summary, index, overview, lessons: ls };
      });
      const sequence = modules.flatMap((m) => [...(m.overview ? [m.overview] : []), ...m.lessons]);
      trees.set(course.id, { course, modules, sequence, lessons: modules.flatMap((m) => m.lessons) });
    }
    return trees;
  })();
  return cache;
}

export async function getCourses(): Promise<Course[]> {
  const trees = await getTrees();
  return [...trees.values()].map((t) => t.course).sort((a, b) => a.data.order - b.data.order);
}

export function moduleOf(tree: CourseTree, l: Lesson): ModuleNode | undefined {
  return tree.modules.find((m) => m.overview?.id === l.id || m.lessons.some((x) => x.id === l.id));
}

const WORDS_PER_MINUTE = 220;
export function readingMinutes(l: Lesson): number {
  const body = (l.body || '')
    .replace(/```[\s\S]*?```/g, (m) => ' '.repeat(Math.round(m.split(/\s+/).length / 3))) // code reads slower but is skimmed
    .replace(/spec=\{\{[\s\S]*?\}\}/g, '')
    .replace(/<[^>]+>/g, ' ');
  const words = body.split(/\s+/).filter(Boolean).length;
  return Math.max(2, Math.round(words / WORDS_PER_MINUTE));
}

const ORD = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty'];
export function numberWord(n: number): string {
  if (n <= 20) return ORD[n];
  const t = Math.floor(n / 10), o = n % 10;
  return TENS[t] + (o ? '-' + ORD[o] : '');
}

/** Short label shown above a lesson title, e.g. "Chapter Five" or "Case study 12 · Hard". */
export function eyebrowOf(l: Lesson, tree: CourseTree): string {
  const d = l.data;
  const mod = moduleOf(tree, l);
  switch (d.kind) {
    case 'chapter':
      return d.number ? `Chapter ${numberWord(d.number)}` : 'Epilogue';
    case 'module':
      return `Module ${(mod?.index ?? 0) + 1} of ${tree.modules.length}`;
    case 'concepts':
      return `Building blocks · Part ${d.number} of ${tree.modules.find((m) => m.slug === 'building-blocks')?.lessons.length ?? ''}`;
    case 'case':
      return `Case study ${d.number}`;
    case 'lab':
      return 'Hands-on lab';
    default:
      return mod?.title ?? tree.course.data.title;
  }
}

/** Number shown in the sidebar bullet. */
/**
 * The lesson's name on its own: sidebar, pager, cards, browser tab, search results.
 * Chapter headings split a name across title and subtitle ("Routing:" / "The Where of a Request"),
 * so use navTitle when set, otherwise the title without trailing punctuation.
 */
export function nameOf(l: Lesson): string {
  return l.data.navTitle ?? l.data.title.trim().replace(/[:,]$/, '');
}

export function bulletOf(l: Lesson): string {
  const d = l.data;
  if (d.kind === 'chapter') return d.number ? String(d.number) : 'E';
  if (d.kind === 'concepts') return String(d.number ?? '◇');
  if (d.kind === 'case') return String(d.number ?? '◆');
  if (d.kind === 'lab') return '⚑';
  return '★';
}

/** Stable key used for progress tracking in localStorage. */
export const progressKey = (l: Lesson) => l.id;
