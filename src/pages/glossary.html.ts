import type { APIRoute } from 'astro';
import { redirectPage } from '../lib/legacy';
export const GET: APIRoute = () => redirectPage('/glossary/');
