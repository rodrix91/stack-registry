import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
const listings = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/listings' }),
  schema: z.object({
    slug: z.string(), name: z.string(), repo: z.string(), path: z.string().default(''),
    category: z.string(), kind: z.enum(['mcp-server', 'skill-pack', 'framework']),
    auth: z.enum(['none', 'api-key', 'token', 'oauth', 'optional-key']),
    tags: z.array(z.string()), description: z.string(), stars: z.number(), pushed: z.string(),
    license: z.string(), owner: z.string(), homepage: z.string().default(''), readme: z.string().url(),
    configs: z.array(z.object({ client: z.string(), language: z.string(), code: z.string() })),
    verified: z.string(), verification: z.string(),
    archived: z.boolean().default(false),
  }),
});
export const collections = { listings };
