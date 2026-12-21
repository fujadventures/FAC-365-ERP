/*
 * Projects design theme (owner's choice, 21 Dec 2026): the 06-Projects design
 * files use the newer brand colours and the FuturaCyrillic font. Only pages
 * rendered with <ProtoV2 theme="projects"> get them; every other department
 * keeps the shared stylesheet as it is.
 */

/** Old shared token value -> value in docs/design/06-Projects (same token names). */
export const PROJECTS_COLOURS: [string, string][] = [
  ['#005172', '#004D72'], ['#04344a', '#00344d'], ['#116b92', '#0b6a96'], ['#3a8ab3', '#2a8bb8'],
  ['#A85622', '#A75623'], ['#7a3a10', '#7a3a12'], ['#d17845', '#cf7a40'],
  ['#4B471A', '#4A4A33'], ['#5A5750', '#5E5555'], ['#DAD7CB', '#D3D1C5'], ['#27251F', '#252525'],
  ['#8E2A22', '#8E2A1F'], ['#E8E6DD', '#E9E6DD'], ['#5D5C56', '#6B6464'],
];
const RGBA: [string, string][] = [
  ['0,81,114', '0,77,114'], ['168,86,34', '167,86,35'], ['39,37,31', '37,37,37'], ['142,42,34', '142,42,31'], ['75,71,26', '74,74,51'],
];

export function applyProjectsTheme(css: string): string {
  let out = css;
  for (const [from, to] of PROJECTS_COLOURS) out = out.replace(new RegExp(from, 'gi'), to);
  for (const [from, to] of RGBA) out = out.split(`rgba(${from},`).join(`rgba(${to},`);
  /* Text set in Almarai switches to FuturaCyrillic; the @font-face rules themselves stay as they are. */
  out = out.replace(/(@font-face\{)?font-family:\s*"Almarai"/g, (m, face) => (face ? m : 'font-family:"FuturaCyrillic","Almarai"'));
  return out;
}

export const PROJECTS_FONT_STACK = '"FuturaCyrillic","Almarai","Segoe UI",system-ui,sans-serif';

/** @font-face rules must live in the document (a shadow root ignores them). */
export const PROJECTS_FONT_FACES = [400, 500, 600, 700].map((w, i) =>
  `@font-face{font-family:"FuturaCyrillic";font-weight:${w};font-display:swap;src:url(/fonts/projects/FuturaCyrillic${['Book', 'Medium', 'Demi', 'Bold'][i]}.ttf) format("truetype")}`).join('\n');
