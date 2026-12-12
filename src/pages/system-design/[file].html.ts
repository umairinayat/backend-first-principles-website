import type { APIRoute } from 'astro';
import { legacyPaths, redirectPage } from '../../lib/legacy';
export const getStaticPaths = () => legacyPaths('system-design');
export const GET: APIRoute = ({ props }) => redirectPage(props.to as string);
