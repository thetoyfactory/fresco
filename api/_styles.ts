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

  // AI-native aesthetics (styles that grew up on generative models and Instagram)
  retrosurreal: 'a surreal still from a 1970s science-fiction film, Moroccan-inspired arches and domes, pastel desert light, glossy 1980s plastic-toy characters, tribal patterns, vintage Japanese comic-poster colours, dreamlike and playful',
  darkfantasy: 'a still from a 1980s dark fantasy film, practical effects and handmade puppets, misty castle ruins, warm candlelit gloom, analog film grain',
  anime: 'a hand-painted background from a 1990s Japanese animated film, lush cozy landscape, soft watercolour skies, gentle warm light',
  claymation: 'a stop-motion claymation diorama, handmade plasticine figures with visible fingerprints, miniature set, soft studio lighting, shallow depth of field',
  synthwave: 'a synthwave retro-futurist artwork, 1980s neon grid, chrome, palm silhouettes, magenta and cyan sunset glow',
  cinematic: 'a cinematic movie still, anamorphic widescreen lens, moody colour grade, dramatic lighting, 35mm film grain',

  // More art history
  klimt: 'a Gustav Klimt painting from his golden period, shimmering gold leaf, ornate Art Nouveau patterns, mosaic-like spirals',
  matisse: 'a Henri Matisse paper cut-out collage, bold flat shapes of painted paper, vivid blue, red and yellow, playful and simple',
  popart: 'a 1960s pop art print, bold outlines, Ben-Day halftone dots, flat saturated primary colours, comic-book punch',
  fresco: 'an Italian Renaissance fresco painted on plaster, soft earthy pigments, gentle cracks and age, graceful figures, warm light',
  stainedglass: 'a cathedral stained glass window, jewel-coloured glass panes, bold black lead lines, light glowing through',
  mosaic: 'an ancient Roman tile mosaic, small stone and glass tesserae, earthy colours with gold accents, visible grout lines',
  inkwash: 'a traditional Chinese ink wash painting, flowing black ink on rice paper, misty mountains, soft washes and empty space',
  pointillism: 'a pointillist painting in the style of Georges Seurat, tiny dots of pure colour, luminous and shimmering',
  surreal: 'a surrealist oil painting in the spirit of Salvador Dalí, dreamlike impossible scene, long shadows, melting forms, vast desert',
  persian: 'a Persian miniature painting, intricate detail, flat perspective, rich lapis blue and gold, ornamental borders',

  // Kid favourites and craft media
  crayon: 'a child\'s crayon drawing on paper, waxy colourful strokes, simple joyful shapes, a big smiling sun',
  storybook: 'a vintage children\'s storybook illustration, soft gouache, warm cosy colours, gentle whimsical details',
  pixelart: 'a 16-bit pixel art scene from a retro video game, crisp pixels, bright limited palette',
  papercut: 'a layered paper-cut diorama, stacked coloured paper layers with soft shadows between them, handmade depth',
  cartoon3d: 'a bright 3D animated film still, soft rounded shapes, expressive characters, warm cinematic lighting',
  comic: 'a comic book panel, bold ink lines, dynamic angles, flat vibrant colours, halftone shading',
  embroidery: 'a hand embroidery on linen, colourful thread stitches, French knots and satin stitch, visible fabric texture',
  pencil: 'a detailed graphite pencil sketch on cream paper, fine hatching and soft shading, artist\'s sketchbook',

  // More AI-native looks
  cyberpunk: 'a cyberpunk scene, rain-soaked neon streets, holographic signs, teal and magenta glow, high-tech future city',
  tinyworld: 'a tiny isometric miniature world on a floating cube, tilt-shift diorama, cute detailed scenery, soft lighting',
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
