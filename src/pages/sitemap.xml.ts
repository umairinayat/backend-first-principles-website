import type { APIRoute } from 'astro';
import { getTrees, courseUrl, lessonUrl, withBase } from '../lib/courses';

/** Every public page: home, glossary, each course page and each lesson in reading order. */
export const GET: APIRoute = async ({ site }) => {
  const trees = await getTrees();
  const paths = [withBase('/'), withBase('/glossary/')];
  for (const [id, tree] of trees) {
    if (tree.course.data.status === 'draft') continue;
    paths.push(courseUrl(id), ...tree.sequence.map(lessonUrl));
  }
  const urls = [...new Set(paths)].map((p) => `  <url><loc>${new URL(p, site)}</loc></url>`);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } }
  );
};
