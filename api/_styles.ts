// Art styles. Ids must match tv/js/styles.js. Files starting with "_" are not
// exposed as routes by Vercel.
export const STYLES: Record<string, string> = {
  oil: 'an oil painting on canvas, rich impasto brushstrokes, museum quality',
  vangogh: 'a post-impressionist painting in the style of Vincent van Gogh, swirling expressive brushstrokes',
  monet: 'an impressionist painting in the style of Claude Monet, soft light, loose dappled brushstrokes',
  cezanne: 'a post-impressionist painting in the style of Paul Cézanne, structured brushwork, muted earthy palette',
  picasso: 'a painting in the style of Pablo Picasso, bold outlines, abstracted forms',
  cubism: 'a cubist painting, fragmented geometric planes, multiple viewpoints',
  frida: 'a painting in the style of Frida Kahlo, vivid folk colours, lush botanical details',
  basquiat: 'a neo-expressionist painting in the style of Jean-Michel Basquiat, raw crowns, scrawled marks, bold colour',
  banksy: 'a stencil street art piece in the style of Banksy, spray paint on a concrete wall',
  watercolor: 'a loose watercolour painting on textured paper, soft washes, gentle bleeding edges',
  ukiyoe: 'a Japanese ukiyo-e woodblock print in the style of Hokusai, flat colour, fine linework, washi paper texture',
  artdeco: 'an Art Deco poster illustration, bold geometric shapes, elegant symmetry, gold and jewel tones',
};

const FINISH = 'Fine art, gallery composition, no text, no signature, no watermark, no border.';

export function styleText(styleId: string): string | null {
  return STYLES[styleId] ?? null;
}

export function buildPrompt(subject: string, styleId: string): string | null {
  const style = styleText(styleId);
  if (!style) return null;
  return `${subject}, as ${style}. ${FINISH}`;
}

export function buildEditPrompt(instruction: string, styleId: string): string | null {
  const style = styleText(styleId);
  if (!style) return null;
  return `Touch up this artwork: ${instruction}. Keep everything else the same: the composition, subject and style (${style}). ${FINISH}`;
}
