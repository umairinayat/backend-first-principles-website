import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * A course is one YAML file in src/content/courses/<course-id>.yaml.
 * Its lessons live in src/content/lessons/<course-id>/**.mdx.
 * The module list below decides the order of lessons in the sidebar.
 */
const courses = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/courses' }),
  schema: z.object({
    title: z.string(),
    titleEm: z.string().optional(),
    order: z.number().default(99),
    status: z.enum(['published', 'draft', 'coming-soon']).default('published'),
    level: z.string().optional(),
    tagline: z.string(),
    description: z.string(),
    cover: z.string().optional(),
    accent: z.string().optional(),
    icon: z.string().optional(),
    /** Old site stored completed chapters as numbers; migrate them once. */
    legacyProgress: z.boolean().default(false),
    modules: z.array(
      z.object({
        slug: z.string(),
        title: z.string(),
        summary: z.string().optional(),
        /** true when lessons/<course>/modules/<slug>.mdx exists */
        overview: z.boolean().default(false),
        lessons: z.array(z.string()),
      })
    ),
  }),
});

const lessons = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/lessons' }),
  schema: z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    /** Short standalone name for the sidebar, pager and browser tab, when title + subtitle only read well together. */
    navTitle: z.string().optional(),
    kind: z.enum(['chapter', 'module', 'concepts', 'case', 'guide', 'lab']).default('chapter'),
    number: z.number().optional(),
    module: z.string().optional(),
    level: z.enum(['easy', 'medium', 'hard']).optional(),
    summary: z.string().default(''),
    epigraph: z.object({ quote: z.string(), cite: z.string().optional() }).optional(),
    concepts: z
      .array(z.object({ id: z.string(), title: z.string(), type: z.enum(['flow', 'interactive', 'reference']) }))
      .optional(),
    /** Chapter number on the old site, used to carry reading progress over. */
    legacyId: z.number().optional(),
    draft: z.boolean().default(false),
    updated: z.coerce.date().optional(),
  }),
});

export const collections = { courses, lessons };
