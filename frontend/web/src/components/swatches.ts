const palette: Record<string, string> = {
  black:'#202124', white:'#fafafa', blue:'#477cc8', brown:'#85563e', aqua:'#57caca',
  azure:'#418dc7', pink:'#edafc4', bronze:'#bd8352', burgundy:'#84223f', camo:'#697452',
  charcoal:'#41464c', clear:'#edf5fb', cobalt:'#5048bd', copper:'#b66d45', cream:'#fff2ce',
  desert:'#d5b599', emerald:'#13765b', gold:'#ddbd75', gray:'#92969b', green:'#51966e',
  indigo:'#494190', ivory:'#fff8e7', lavender:'#c7b7e5', midnight:'#222c41', military:'#556343',
  mint:'#a3e1cd', moss:'#697e4c', navy:'#233963', olive:'#84874e', orange:'#ed782d',
  purple:'#8968b1', red:'#cf343d', sage:'#a1b59c', sandstone:'#cfbda7', silver:'#cbd0d6',
  starlight:'#efe8da', teal:'#167b80', titanium:'#afa99e', turquoise:'#45c5bc', yellow:'#efd351',
  'ice blue':'#c3e1f5', 'deep blue':'#234578', 'sky blue':'#87ceeb', 'oceanic blue':'#176da4',
  'ocean blue':'#167795', 'light blue':'#a6d5fa', 'dark gray':'#50555c', 'dark purple':'#502870',
  'light purple':'#c9b6ed', 'sunset peach':'#ffac82', 'rose beige':'#dfbfae','rose red':'#cd4060',
  'slate gray':'#677685', 'smoke blue':'#7691aa', 'army green':'#566b42', 'blue gray':'#7993ad',
};

function shade(value: string) {
  const name = value.toLowerCase().replace(/\b(case|strap|\d+mm)\b/g, '').trim();
  return palette[name] ?? name.split(/\s+/).map(word => palette[word]).find(Boolean);
}

export function swatches(variants: { specifications: string | null; quantity: number }[]) {
  const colors = new Map<string, string>();
  for (const variant of variants) {
    if (variant.quantity <= 0) continue;
    const color = variant.specifications?.match(/(?:^|;)\s*Color:\s*([^;]+)/i)?.[1].trim();
    if (!color) continue;
    const [first, second] = color.split('/').map(shade);
    if (first) colors.set(color, second ? `linear-gradient(135deg, ${first} 50%, ${second} 50%)` : first);
  }
  return [...colors];
}
