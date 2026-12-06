import { BuiltInSculptureId } from '../types/studio';

export type SculptureCategory = 'Animali' | 'Sci-Fi' | 'Natura' | 'Arte & Simboli';

export interface SculptureCatalogItem {
  id: BuiltInSculptureId;
  name: string;
  category: SculptureCategory;
  description: string;
  tag: string;
  accent: [string, string, string];
  asciiIcon: string[];
}

export type SvgIconCategory =
  | 'Animali'
  | 'Sci-Fi & Cyber'
  | 'Simboli'
  | 'Oggetti & Musica';

export interface Svg3DIconItem {
  id: string;
  name: string;
  category: SvgIconCategory;
  description: string;
  color: string;
  svgMarkup: string;
}

export type OnlineModelCategory = 'Animali' | 'Personaggi' | 'Sci-Fi' | 'Oggetti';

export interface Cc0OnlineModelItem {
  id: string;
  name: string;
  category: OnlineModelCategory;
  description: string;
  url: string;
  format: 'GLB' | 'GLTF';
  license: string;
  animated?: boolean;
  sizeLabel: string;
  accent: [string, string, string];
  asciiIcon: string[];
}

export interface Cc0ExternalSource {
  id: string;
  name: string;
  license: string;
  url: string;
  description: string;
  accent: string;
  formats: string;
}

export const SCULPTURE_CATALOG: SculptureCatalogItem[] = [
  // =========================================================
  // Animali (5)
  // =========================================================
  {
    id: 'wolf_lowpoly',
    name: 'Lupo Low-Poly',
    category: 'Animali',
    description:
      'Scultura geometrica sfaccettata di lupo alfa con muso affilato, orecchie tese e criniera poligonale.',
    tag: 'LOW-POLY',
    accent: ['#1e3a8a', '#38bdf8', '#e0f2fe'],
    asciiIcon: [
      '   /\\      /\\   ',
      '  /##\\____/##\\  ',
      '  |  @    @  |  ',
      '   \\__\\==/__/   ',
    ],
  },
  {
    id: 'butterfly_wings',
    name: 'Farfalla Alata',
    category: 'Animali',
    description:
      'Ali simmetriche animate in volo con nervature luminose e battito organico continuo a 360°.',
    tag: 'ANIMATA',
    accent: ['#4c1d95', '#e879f9', '#38bdf8'],
    asciiIcon: [
      '  .::\\  /::.    ',
      ' :*##@||@##*:   ',
      '  :+*@||@*+:    ',
      '    `/  \\`      ',
    ],
  },
  {
    id: 'jellyfish_bio',
    name: 'Medusa Bioluminescente',
    category: 'Animali',
    description:
      'Cupola traslucida pulsante con tentacoli sinusoidali fluttuanti e bagliore abissale.',
    tag: 'BIO-GLOW',
    accent: ['#0c4a6e', '#06b6d4', '#a855f7'],
    asciiIcon: [
      '    .-*@@*-.    ',
      '   /########\\   ',
      '   | | || | |   ',
      '   ~ ~ ~~ ~ ~   ',
    ],
  },
  {
    id: 'shark_mech',
    name: 'Squalo Meccanico',
    category: 'Animali',
    description:
      'Predatore cibernetico corazzato con pinna dorsale affilata, coda articolata e riflessi metallici.',
    tag: 'MECHA',
    accent: ['#0f296b', '#0284c7', '#7dd3fc'],
    asciiIcon: [
      '       /|       ',
      '  <===[##@===>  ',
      '    `--\\##/`    ',
      '        \\/      ',
    ],
  },
  {
    id: 'dragon_coil',
    name: 'Drago Orientale',
    category: 'Animali',
    description:
      'Serpente draconico avvolto a spirale con scaglie scolpite, corna e movimento ondulatorio.',
    tag: 'MITO 3D',
    accent: ['#7f1d1d', '#f97316', '#fde047'],
    asciiIcon: [
      '   _.-+*##*+-.  ',
      '  (@>  .:*#@##) ',
      '   `--=+*#@##/  ',
      '      .:+*#/`   ',
    ],
  },

  // =========================================================
  // Sci-Fi (5)
  // =========================================================
  {
    id: 'cyber_humanoid',
    name: 'Umanoide Cyber',
    category: 'Sci-Fi',
    description:
      'Figura umanoide futuristica scolpita con visiera neon, anelli orbitali e pose interattive.',
    tag: 'HERO 3D',
    accent: ['#1638b8', '#38bdf8', '#a855f7'],
    asciiIcon: [
      '     .(@@).     ',
      '   -=[####]=-   ',
      '     /|##|\\     ',
      '     /    \\     ',
    ],
  },
  {
    id: 'cyber_skull',
    name: 'Teschio Cyber',
    category: 'Sci-Fi',
    description:
      'Cranio biomeccanico con orbite emissive, placche neurali incise e mandibola articolata.',
    tag: 'CYBER',
    accent: ['#3b0764', '#ec4899', '#38bdf8'],
    asciiIcon: [
      '    .######.    ',
      '   |@  ()  @|   ',
      '    \\  /\\  /    ',
      '     |####|     ',
    ],
  },
  {
    id: 'space_rocket',
    name: 'Razzo Spaziale',
    category: 'Sci-Fi',
    description:
      'Vettore orbitale retro-futuristico con oblò, alette stabilizzatrici e propulsore acceso.',
    tag: 'ORBITAL',
    accent: ['#1e3a8a', '#f97316', '#fbbf24'],
    asciiIcon: [
      '       /\\       ',
      '      |@@|      ',
      '     /|##|\\     ',
      '      *++*      ',
    ],
  },
  {
    id: 'cyber_eye',
    name: 'Occhio Bionico',
    category: 'Sci-Fi',
    description:
      'Iride meccanica con diaframma rotante, anelli scanner ottici e messa a fuoco dinamica.',
    tag: 'SCANNER',
    accent: ['#064e3b', '#10b981', '#5eead4'],
    asciiIcon: [
      '   .-=*##*=-.   ',
      '  <  ( @@ )  >  ',
      '   `-=#**#=-`   ',
      '      ::::      ',
    ],
  },
  {
    id: 'mech_drone',
    name: 'Drone Meccanico',
    category: 'Sci-Fi',
    description:
      'Sonda autonoma con rotori coassiali, sensore centrale luminoso e assetto stabilizzato.',
    tag: 'DRONE',
    accent: ['#0f172a', '#06b6d4', '#a855f7'],
    asciiIcon: [
      '  ===\\    /===  ',
      '    .[(@@)].    ',
      '   /  |##|  \\   ',
      '      `--`      ',
    ],
  },

  // =========================================================
  // Natura (3)
  // =========================================================
  {
    id: 'bonsai_tree',
    name: 'Albero Bonsai',
    category: 'Natura',
    description:
      'Tronco contorto scultoreo in vaso zen con chiome stratificate ad alta leggibilità ASCII.',
    tag: 'ZEN 3D',
    accent: ['#064e3b', '#22c55e', '#bbf7d0'],
    asciiIcon: [
      '    .+*##*+.    ',
      '  .+*######*+.  ',
      '      \\||/      ',
      '    [======]    ',
    ],
  },
  {
    id: 'saturn_planet',
    name: 'Pianeta Saturno',
    category: 'Natura',
    description:
      'Gigante gassoso con bande atmosferiche e anelli inclinati in orbita continua con micro-lune.',
    tag: 'COSMOS',
    accent: ['#1e3a8a', '#ea580c', '#fbbf24'],
    asciiIcon: [
      '     .####.     ',
      '  ===(####)===  ',
      '  `---####---`  ',
      '      `--`      ',
    ],
  },
  {
    id: 'floating_crystal',
    name: 'Cristallo Fluttuante',
    category: 'Natura',
    description:
      'Monolite prismatico sfaccettato circondato da frammenti levitanti e riflessi sfaccettati.',
    tag: 'PRISM',
    accent: ['#2e1065', '#7c3aed', '#38bdf8'],
    asciiIcon: [
      '       /\\       ',
      '      /##\\      ',
      '      \\##/      ',
      '       \\/       ',
    ],
  },

  // =========================================================
  // Arte & Simboli (3)
  // =========================================================
  {
    id: 'ancient_bust',
    name: 'Busto Classico',
    category: 'Arte & Simboli',
    description:
      'Statua marmorea ispirata all’arte ellenistica su piedistallo, perfetta per ASCII vaporwave.',
    tag: 'MARMO',
    accent: ['#27272a', '#a1a1aa', '#ffffff'],
    asciiIcon: [
      '     .####.     ',
      '     |@  @|     ',
      '    /|####|\\    ',
      '   [========]   ',
    ],
  },
  {
    id: 'pulsing_heart',
    name: 'Cuore Pulsante',
    category: 'Arte & Simboli',
    description:
      'Cuore volumetrico con battito ritmico organico, ideale per visual audio-reattivi e motion.',
    tag: 'PULSE',
    accent: ['#4c0519', '#f43f5e', '#fda4af'],
    asciiIcon: [
      '   .##.  .##.   ',
      '  ############  ',
      '   \\########/   ',
      '     `\\##/`     ',
    ],
  },
  {
    id: 'dna_helix',
    name: 'Doppia Elica DNA',
    category: 'Arte & Simboli',
    description:
      'Struttura molecolare a doppia elica con legami trasversali rotanti e nucleotidi luminosi.',
    tag: 'HELIX',
    accent: ['#064e3b', '#10b981', '#38bdf8'],
    asciiIcon: [
      '   @========@   ',
      '     @====@     ',
      '       @@       ',
      '     @====@     ',
    ],
  },
];

export const SVG_3D_ICONS: Svg3DIconItem[] = [
  {
    id: 'svg_wolf',
    name: 'Lupo',
    category: 'Animali',
    description: 'Testa geometrica di lupo con orecchie affilate, pronta per estrusione 3D.',
    color: '#38bdf8',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#38bdf8" d="M22 14 L38 30 L50 26 L62 30 L78 14 L75 44 L86 58 L70 72 L50 88 L30 72 L14 58 L25 44 Z"/><path fill="#0a0a0f" d="M34 48 L44 52 L36 56 Z M66 48 L56 52 L64 56 Z M44 68 L56 68 L50 76 Z"/></svg>',
  },
  {
    id: 'svg_eagle',
    name: 'Aquila',
    category: 'Animali',
    description: 'Emblema araldico di aquila ad ali spiegate con geometria netta.',
    color: '#fbbf24',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#fbbf24" d="M50 16 L58 28 L92 22 L80 42 L90 48 L72 56 L78 64 L58 64 L64 84 L50 76 L36 84 L42 64 L22 64 L28 56 L10 48 L20 42 L8 22 L42 28 Z"/></svg>',
  },
  {
    id: 'svg_dragon',
    name: 'Drago',
    category: 'Animali',
    description: 'Profilo stilizzato di drago alato ad alto contrasto per estrusioni epiche.',
    color: '#f97316',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#f97316" d="M20 76 C18 54 30 34 48 22 L42 12 L58 18 L66 10 L68 24 L86 28 L76 38 L88 44 L70 50 C62 56 64 68 76 74 L60 86 C48 82 40 72 42 58 C34 62 32 72 36 82 Z"/></svg>',
  },
  {
    id: 'svg_butterfly',
    name: 'Farfalla',
    category: 'Animali',
    description: 'Ali simmetriche sinuose con profilo bilanciato per rotazione 3D.',
    color: '#e879f9',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#e879f9" d="M50 38 C42 16 14 14 12 36 C10 52 26 58 38 56 C24 62 18 78 30 86 C42 92 48 76 50 64 C52 76 58 92 70 86 C82 78 76 62 62 56 C74 58 90 52 88 36 C86 14 58 16 50 38 Z"/><path fill="#ffffff" d="M47 26 L53 26 L52 74 L48 74 Z"/></svg>',
  },
  {
    id: 'svg_skull',
    name: 'Teschio',
    category: 'Sci-Fi & Cyber',
    description: 'Teschio cyber minimalista con orbite scolpite e mascella geometrica.',
    color: '#ec4899',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#ec4899" d="M50 12 C26 12 16 28 16 48 C16 62 24 70 30 74 L30 86 L40 86 L40 78 L46 78 L46 86 L54 86 L54 78 L60 78 L60 86 L70 86 L70 74 C76 70 84 62 84 48 C84 28 74 12 50 12 Z"/><path fill="#0a0a0f" d="M28 44 L44 44 L40 58 L28 56 Z M56 44 L72 44 L72 56 L60 58 Z M46 62 L54 62 L50 70 Z"/></svg>',
  },
  {
    id: 'svg_lightning',
    name: 'Fulmine',
    category: 'Simboli',
    description: 'Saetta ad alta tensione con spigoli vivi perfetti per Sobel edge.',
    color: '#fde047',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#fde047" d="M58 8 L22 54 L46 54 L36 92 L78 44 L54 44 Z"/></svg>',
  },
  {
    id: 'svg_star',
    name: 'Stella',
    category: 'Simboli',
    description: 'Stella a 5 punte perfettamente proporzionata per badge e hero 3D.',
    color: '#38bdf8',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#38bdf8" d="M50 8 L61 36 L91 38 L68 57 L75 87 L50 71 L25 87 L32 57 L9 38 L39 36 Z"/></svg>',
  },
  {
    id: 'svg_heart',
    name: 'Cuore',
    category: 'Simboli',
    description: 'Cuore pieno e simmetrico pronto per estrusione lucida e bloom.',
    color: '#f43f5e',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#f43f5e" d="M50 86 C46 82 14 58 14 34 C14 20 25 12 36 12 C44 12 48 18 50 23 C52 18 56 12 64 12 C75 12 86 20 86 34 C86 58 54 82 50 86 Z"/></svg>',
  },
  {
    id: 'svg_crown',
    name: 'Corona',
    category: 'Simboli',
    description: 'Corona reale a 3 punte con fascia basale scolpita.',
    color: '#fbbf24',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#fbbf24" d="M12 72 L16 28 L36 48 L50 20 L64 48 L84 28 L88 72 Z M14 78 L86 78 L86 86 L14 86 Z"/></svg>',
  },
  {
    id: 'svg_rocket',
    name: 'Razzo',
    category: 'Sci-Fi & Cyber',
    description: 'Navicella verticale con alette laterali e scia di lancio.',
    color: '#fb923c',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#fb923c" d="M50 8 C64 22 68 42 66 64 L80 76 L64 78 L58 72 L42 72 L36 78 L20 76 L34 64 C32 42 36 22 50 8 Z M42 78 L58 78 L50 94 Z"/><path fill="#0a0a0f" d="M50 32 C55 32 58 36 58 41 C58 46 55 50 50 50 C45 50 42 46 42 41 C42 36 45 32 50 32 Z"/></svg>',
  },
  {
    id: 'svg_cat',
    name: 'Gatto',
    category: 'Animali',
    description: 'Sagoma felina stilizzata con orecchie appuntite e occhi luminosi.',
    color: '#a855f7',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#a855f7" d="M22 18 L40 32 L60 32 L78 18 L82 54 C82 74 68 86 50 86 C32 86 18 74 18 54 Z"/><path fill="#0a0a0f" d="M32 50 L44 54 L34 58 Z M68 50 L56 54 L66 58 Z M46 64 L54 64 L50 70 Z"/></svg>',
  },
  {
    id: 'svg_owl',
    name: 'Civetta',
    category: 'Animali',
    description: 'Gufo geometrico con grandi occhi circolari e ali piegate.',
    color: '#2dd4bf',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#2dd4bf" d="M24 16 L38 26 L62 26 L76 16 L80 42 C82 66 70 84 50 88 C30 84 18 66 20 42 Z"/><path fill="#0a0a0f" d="M36 36 C42 36 46 40 46 46 C46 52 42 56 36 56 C30 56 26 52 26 46 C26 40 30 36 36 36 Z M64 36 C70 36 74 40 74 46 C74 52 70 56 64 56 C58 56 54 52 54 46 C54 40 58 36 64 36 Z M46 58 L54 58 L50 66 Z"/></svg>',
  },
  {
    id: 'svg_crystal',
    name: 'Cristallo',
    category: 'Sci-Fi & Cyber',
    description: 'Gemma esagonale sfaccettata con riflesso centrale incavato.',
    color: '#67e8f9',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#67e8f9" d="M50 8 L78 30 L72 72 L50 92 L28 72 L22 30 Z"/><path fill="#0a0a0f" d="M50 22 L64 36 L60 66 L50 78 L40 66 L36 36 Z"/></svg>',
  },
  {
    id: 'svg_guitar',
    name: 'Chitarra',
    category: 'Oggetti & Musica',
    description: 'Chitarra elettrica stilizzata obliqua per visual musicali e club.',
    color: '#f472b6',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#f472b6" d="M78 10 L90 22 L82 30 L76 26 L56 46 C64 56 62 72 50 82 C38 92 22 90 14 80 C6 70 10 54 22 46 C30 40 38 40 46 42 L68 20 L66 14 Z"/><path fill="#0a0a0f" d="M36 58 C40 58 44 62 44 66 C44 70 40 74 36 74 C32 74 28 70 28 66 C28 62 32 58 36 58 Z"/></svg>',
  },
  {
    id: 'svg_shield',
    name: 'Scudo',
    category: 'Simboli',
    description: 'Scudo cyber-tattico con chevron interno, ideale per loghi security.',
    color: '#10b981',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#10b981" d="M50 10 L84 22 L80 54 C76 74 64 84 50 92 C36 84 24 74 20 54 L16 22 Z"/><path fill="#0a0a0f" d="M50 26 L68 34 L65 54 C62 66 56 72 50 78 L50 26 Z"/></svg>',
  },
  {
    id: 'svg_atom',
    name: 'Atomo',
    category: 'Sci-Fi & Cyber',
    description: 'Nucleo centrale con tre orbitali ellittici incrociati ad alta precisione.',
    color: '#60a5fa',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#60a5fa" d="M50 40 C56 40 60 44 60 50 C60 56 56 60 50 60 C44 60 40 56 40 50 C40 44 44 40 50 40 Z M50 12 C62 12 70 28 70 50 C70 72 62 88 50 88 C38 88 30 72 30 50 C30 28 38 12 50 12 Z M50 20 C42 20 37 33 37 50 C37 67 42 80 50 80 C58 80 63 67 63 50 C63 33 58 20 50 20 Z M12 50 C12 38 28 30 50 30 C72 30 88 38 88 50 C88 62 72 70 50 70 C28 70 12 62 12 50 Z M20 50 C20 58 33 63 50 63 C67 63 80 58 80 50 C80 42 67 37 50 37 C33 37 20 42 20 50 Z"/></svg>',
  },
];

const KHRONOS_BASE =
  'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models';

export const CC0_ONLINE_MODELS: Cc0OnlineModelItem[] = [
  {
    id: 'khronos_fox',
    name: 'Fox (Animated)',
    category: 'Animali',
    description:
      'Volpe low-poly riggata con animazioni scheletriche Survey, Walk e Run incluse nel GLB.',
    url: `${KHRONOS_BASE}/Fox/glTF-Binary/Fox.glb`,
    format: 'GLB',
    license: 'CC0 1.0',
    animated: true,
    sizeLabel: '260 KB',
    accent: ['#7c2d12', '#f97316', '#fde68a'],
    asciiIcon: [
      '  /\\   /\\     ',
      ' (##===##)    ',
      '  \\  v  /~~*  ',
      '   |   |      ',
    ],
  },
  {
    id: 'khronos_damaged_helmet',
    name: 'Damaged Helmet',
    category: 'Sci-Fi',
    description:
      'Iconico casco sci-fi PBR con graffi metallici, visiera lucida ed emissive sul bordo.',
    url: `${KHRONOS_BASE}/DamagedHelmet/glTF-Binary/DamagedHelmet.glb`,
    format: 'GLB',
    license: 'CC BY-NC / Khronos',
    sizeLabel: '3.7 MB',
    accent: ['#1e3a8a', '#38bdf8', '#fbbf24'],
    asciiIcon: [
      '   .######.   ',
      '  /#[====]#\\  ',
      '  |##\\__/##|  ',
      '   `######`   ',
    ],
  },
  {
    id: 'khronos_avocado',
    name: 'Avocado',
    category: 'Oggetti',
    description:
      'Modello organico fotorealistico con buccia ruvida PBR e nocciolo lucido ad alto contrasto.',
    url: `${KHRONOS_BASE}/Avocado/glTF-Binary/Avocado.glb`,
    format: 'GLB',
    license: 'CC0 1.0',
    sizeLabel: '8.1 MB',
    accent: ['#064e3b', '#22c55e', '#d9f99d'],
    asciiIcon: [
      '     .##.     ',
      '    /####\\    ',
      '   |##()##|   ',
      '    `####`    ',
    ],
  },
  {
    id: 'khronos_duck',
    name: 'Duck',
    category: 'Animali',
    description:
      'Storica paperella COLLADA/glTF leggera e istantanea, perfetta per testare shader ASCII.',
    url: `${KHRONOS_BASE}/Duck/glTF-Binary/Duck.glb`,
    format: 'GLB',
    license: 'SCEA / Open',
    sizeLabel: '120 KB',
    accent: ['#713f12', '#facc15', '#fef08a'],
    asciiIcon: [
      '    .@@>      ',
      '   /###\\__    ',
      '  (#######)   ',
      '   `-----`    ',
    ],
  },
  {
    id: 'khronos_lantern',
    name: 'Lantern',
    category: 'Oggetti',
    description:
      'Lanterna vintage in ferro battuto con vetro e luce interna ideale per bloom e glow.',
    url: `${KHRONOS_BASE}/Lantern/glTF-Binary/Lantern.glb`,
    format: 'GLB',
    license: 'CC0 1.0',
    sizeLabel: '9.4 MB',
    accent: ['#451a03', '#d97706', '#fef3c7'],
    asciiIcon: [
      '    __||__    ',
      '   |[****]|   ',
      '   |[****]|   ',
      '   `======`   ',
    ],
  },
  {
    id: 'khronos_brainstem',
    name: 'BrainStem (Animated)',
    category: 'Personaggi',
    description:
      'Automa umanoide meccanico con skinning multi-articolazione e ciclo di camminata.',
    url: `${KHRONOS_BASE}/BrainStem/glTF-Binary/BrainStem.glb`,
    format: 'GLB',
    license: 'Khronos Sample',
    animated: true,
    sizeLabel: '1.5 MB',
    accent: ['#1e1b4b', '#6366f1', '#38bdf8'],
    asciiIcon: [
      '     [@@]     ',
      '   --+##+--   ',
      '     /||\\     ',
      '    /    \\    ',
    ],
  },
  {
    id: 'khronos_cesium_man',
    name: 'CesiumMan (Animated)',
    category: 'Personaggi',
    description:
      'Personaggio 3D animato in camminata continua, compatto e reattivo a tutti gli stili.',
    url: `${KHRONOS_BASE}/CesiumMan/glTF-Binary/CesiumMan.glb`,
    format: 'GLB',
    license: 'Apache 2.0 / CC',
    animated: true,
    sizeLabel: '540 KB',
    accent: ['#0c4a6e', '#06b6d4', '#bae6fd'],
    asciiIcon: [
      '      ()      ',
      '     /##\\     ',
      '      ||      ',
      '     /  \\     ',
    ],
  },
  {
    id: 'khronos_barramundi_fish',
    name: 'Barramundi Fish',
    category: 'Animali',
    description:
      'Pesce tropicale PBR con squame dettagliate e riflessi metallici sulle pinne.',
    url: `${KHRONOS_BASE}/BarramundiFish/glTF-Binary/BarramundiFish.glb`,
    format: 'GLB',
    license: 'CC0 1.0',
    sizeLabel: '10.6 MB',
    accent: ['#0f296b', '#0ea5e9', '#67e8f9'],
    asciiIcon: [
      '   _.-+*-.    ',
      ' ><#######o>  ',
      '   `-+=*.-`   ',
      '              ',
    ],
  },
  {
    id: 'khronos_suzanne',
    name: 'Suzanne',
    category: 'Animali',
    description:
      'La celebre mascotte scimmia di Blender con mappe normali PBR per testare Sobel & Braille.',
    url: `${KHRONOS_BASE}/Suzanne/glTF/Suzanne.gltf`,
    format: 'GLTF',
    license: 'CC0 / Blender',
    sizeLabel: '1.8 MB',
    accent: ['#3b0764', '#a855f7', '#e9d5ff'],
    asciiIcon: [
      '  () .##. ()  ',
      '   \\|@  @|/   ',
      '    \\ == /    ',
      '     `--`     ',
    ],
  },
  {
    id: 'khronos_water_bottle',
    name: 'WaterBottle',
    category: 'Oggetti',
    description:
      'Borraccia minimalista PBR ad alto contrasto speculare per showcase prodotto e halftone.',
    url: `${KHRONOS_BASE}/WaterBottle/glTF-Binary/WaterBottle.glb`,
    format: 'GLB',
    license: 'CC0 1.0',
    sizeLabel: '8.6 MB',
    accent: ['#0c4a6e', '#38bdf8', '#f0f9ff'],
    asciiIcon: [
      '     [==]     ',
      '    |####|    ',
      '    |####|    ',
      '    `====`    ',
    ],
  },
  {
    id: 'khronos_boombox',
    name: 'BoomBox',
    category: 'Oggetti',
    description:
      'Stereo portatile retro anni ’80 con altoparlanti scolpiti e pannello emissivo.',
    url: `${KHRONOS_BASE}/BoomBox/glTF-Binary/BoomBox.glb`,
    format: 'GLB',
    license: 'CC0 1.0',
    sizeLabel: '10.5 MB',
    accent: ['#4c1d95', '#ec4899', '#fbbf24'],
    asciiIcon: [
      '   +------+   ',
      '  |(O)==(O)|  ',
      '  |########|  ',
      '   +------+   ',
    ],
  },
  {
    id: 'khronos_flight_helmet',
    name: 'FlightHelmet',
    category: 'Sci-Fi',
    description:
      'Casco da aviatore vintage su supporto con occhiali trasmissivi, cuoio e dettagli metallici.',
    url: `${KHRONOS_BASE}/FlightHelmet/glTF/FlightHelmet.gltf`,
    format: 'GLTF',
    license: 'CC0 1.0',
    sizeLabel: '15 MB',
    accent: ['#451a03', '#ea580c', '#fde047'],
    asciiIcon: [
      '   .######.   ',
      '  |(O)==(O)|  ',
      '   \\######/   ',
      '    _[||]_    ',
    ],
  },
];

export const CC0_EXTERNAL_SOURCES: Cc0ExternalSource[] = [
  {
    id: 'src_quaternius',
    name: 'Quaternius (CC0)',
    license: 'CC0 1.0 Public Domain',
    url: 'https://quaternius.com/',
    description:
      'Pack 3D Low-Poly animati gratuiti: animali, dinosauri, astronavi, mech e personaggi pronti in .GLB.',
    accent: '#38bdf8',
    formats: 'GLB / GLTF / FBX',
  },
  {
    id: 'src_kenney',
    name: 'Kenney Assets (CC0)',
    license: 'CC0 1.0 Public Domain',
    url: 'https://kenney.nl/assets/category:3D',
    description:
      'Migliaia di asset 3D low-poly pulitissimi (spazio, città, natura, retro) senza obbligo di attribuzione.',
    accent: '#10b981',
    formats: 'GLB / OBJ / FBX',
  },
  {
    id: 'src_polyhaven',
    name: 'Poly Haven (CC0)',
    license: 'CC0 1.0 Public Domain',
    url: 'https://polyhaven.com/models',
    description:
      'Modelli 3D PBR fotorealistici, sculture e oggetti di scena scaricabili direttamente in formato glTF.',
    accent: '#f97316',
    formats: 'GLTF / GLB / BLEND',
  },
  {
    id: 'src_threedscans',
    name: 'Three D Scans',
    license: 'Free Cultural Works',
    url: 'https://threedscans.com/',
    description:
      'Scansioni 3D museali di statue greco-romane, busti classici e sculture barocche per arte ASCII.',
    accent: '#a855f7',
    formats: 'STL / OBJ → GLB',
  },
];
