// Art styles. Ids must match tv/js/styles.js. Files starting with "_" are not
// exposed as routes by Vercel.
export const STYLES: Record<string, string> = {
  oil: 'an oil painting on canvas, rich impasto brushstrokes, museum quality',
  cubism: 'a cubist painting, fragmented geometric planes, multiple viewpoints',
  basquiat: 'a neo-expressionist painting in the style of Jean-Michel Basquiat, raw crowns, scrawled marks, bold colour',
  banksy: 'a stencil street art piece in the style of Banksy, spray paint on a concrete wall',
  frida: 'a painting in the style of Frida Kahlo, vivid folk colours, lush botanical details',
  vangogh: 'a post-impressionist painting in the style of Vincent van Gogh, swirling expressive brushstrokes',
  picasso: 'a painting in the style of Pablo Picasso, bold outlines, abstracted forms',
  cezanne: 'a post-impressionist painting in the style of Paul Cézanne, structured brushwork, muted earthy palette',
  monet: 'an impressionist painting in the style of Claude Monet, soft light, loose dappled brushstrokes',
};

export function buildPrompt(subject: string, styleId: string): string | null {
  const style = STYLES[styleId];
  if (!style) return null;
  return `${subject}, as ${style}. Fine art, gallery composition, no text, no signature, no watermark, no border.`;
}
