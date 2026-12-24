/**
 * "Qaysi mahsulot to‘g‘ri keladi?" (U37): what is in each product and how it fits an illness and a client.
 * Contents: the product pages of ajrsedana.site, read on 2026-12-25. What a substance may do: NCCIH, MedlinePlus and
 * the studies the site itself names. DRAFT until a doctor checks it. Food supplements: never "davolaydi" or "kafolat".
 */
import { illnessesIn, type Marked } from './illness';

type Key = 'men' | 'women' | 'kids' | 'omega' | 'sedana';

export interface ProductInfo {
  key: Key;
  about: string;
  /** what is in it; `amount` only when the site gives it */
  contents: { name: string; amount?: string }[];
  note: string;
  /** who must not take it, or only with a doctor */
  care: string;
  url: string;
}

const HERBAL =
  'Homilador va emizikli ayolga mumkin emas. Qalqonsimon bez, jigar, autoimmun kasallikda yoki doimiy dori ichsa, avval shifokor.';

const INFO: ProductInfo[] = [
  {
    key: 'men',
    about: 'Asal va o‘simliklar aralashmasi, katta yoshli erkaklar uchun',
    contents: [
      { name: 'Asal', amount: '100 g' },
      { name: 'Xurmo changi', amount: '2 g' },
      { name: 'Qora sedana', amount: '1 g' },
      { name: 'Ashvaganda', amount: '1 g' },
      { name: 'Hilba', amount: '1 g' },
      { name: 'Exinatseya', amount: '0.5 g' },
      { name: 'Dolchin', amount: '0.5 g' },
      { name: 'E vitamini', amount: '0.4 g' },
      { name: 'Rux (sink)', amount: '0.2 g' },
      { name: 'Rozmarin', amount: '0.2 g' },
      { name: 'Mingbarg o‘ti', amount: '0.2 g' },
      { name: 'Lyubistok', amount: '0.2 g' },
    ],
    note: 'Bu tarkib, bir martalik miqdor emas. Kuniga qancha ichish saytda yo‘q, qadoqdan ayting.',
    care: HERBAL,
    url: 'https://men.ajrsedana.site/',
  },
  {
    key: 'women',
    about: 'Asal va o‘simliklar aralashmasi, katta yoshli ayollar uchun',
    contents: [
      'Asal',
      'Qora sedana',
      'Hilba',
      'Kardamon',
      'E vitamini',
      'Ginkgo biloba',
      'Xurmo changi',
      'Ashvaganda',
      'Dolchin',
      'Rux (sink)',
      'Astragal',
      'Damiana bargi',
    ].map((name) => ({ name })),
    note: 'Saytda miqdorlari va kuniga qancha ichish yozilmagan, qadoqdan ayting.',
    care: `${HERBAL} Qon suyultiruvchi dori bilan ham ehtiyot bo‘lish kerak.`,
    url: 'https://women.ajrsedana.site/',
  },
  {
    key: 'kids',
    about: 'D3 va K2 vitaminlari, bolalar uchun',
    contents: [{ name: 'D3 vitamini' }, { name: 'K2 vitamini' }],
    note: 'Saytda miqdori va yosh chegarasi yozilmagan, qadoqdan ayting.',
    care: 'Boshqa D vitamini ichsa, ustiga qo‘shmasin. Buyrak kasalligi yoki kalsiy baland bo‘lsa, avval shifokor.',
    url: 'https://kids.ajrsedana.site/',
  },
  {
    key: 'omega',
    about: 'Norvegiya baliq yog‘i, 120 kapsula',
    contents: [
      { name: 'Omega-3', amount: '23.6%' },
      { name: 'shundan EPA', amount: '7.4%' },
      { name: 'shundan DHA', amount: '10.6%' },
      { name: 'A vitamini' },
      { name: 'D vitamini' },
      { name: 'E vitamini' },
    ],
    note: 'A, D, E miqdori va kuniga nechta kapsula saytda yozilmagan, qadoqdan ayting.',
    care: 'Baliqqa allergiyada mumkin emas. Qon suyultiruvchi dori ichsa, homilador bo‘lsa yoki operatsiya oldidan avval shifokor.',
    url: 'https://omega.ajrsedana.site/',
  },
  {
    key: 'sedana',
    about: 'Qora sedana yog‘i kapsulada',
    contents: [
      { name: 'Qora sedana yog‘i', amount: '65%' },
      { name: 'A, C, D, E vitaminlari' },
      { name: 'B1, B2, B3, B6, B9 vitaminlari' },
      { name: 'Kalsiy, kaliy, magniy, temir, fosfor' },
    ],
    note: 'Vitaminlar miqdori saytda yozilmagan. Temiri kamqonlikka yetadi deb aytmang.',
    care: 'Homilador va emizikli ayol avval shifokordan so‘rasin. Bosim, qand yoki qon suyultiruvchi dori ta’sirini kuchaytirishi mumkin.',
    url: 'https://ajr.ajrsedana.site/',
  },
];

/** The product of the price list, by the words of its name. Null: the site says nothing about it (Ocean Estet). */
export function productInfo(name: string): ProductInfo | null {
  const n = name.toLowerCase();
  const key: Key | null = /ocean|estet/.test(n)
    ? null
    : /wom[ae]n|ayol/.test(n)
      ? 'women'
      : /\bmen\b|\bman\b|erkak/.test(n)
        ? 'men'
        : /kids|bola/.test(n)
          ? 'kids'
          : /omega/.test(n)
            ? 'omega'
            : /sedana/.test(n)
              ? 'sedana'
              : null;
  return INFO.find((p) => p.key === key) ?? null;
}

interface Fit {
  /** 'fit': something in it was studied for this; 'no': do not offer it here */
  is: 'fit' | 'no';
  why: string;
}
const LIVER = 'Tarkibida ashvaganda bor, kam hollarda jigarga zarar yetkazgan.';
const THYROID = 'Tarkibida ashvaganda bor, bez kasalligida tavsiya etilmaydi.';
const CALM = 'Ashvagandaning ba’zi turlari stress va uyquda yordam berishi mumkin. Mahsulotning o‘zi sinalmagan.';
const both = (f: Fit) => ({ men: f, women: f });

/** By illness. A product that is not named here has nothing studied for it. */
const FITS: Record<string, Partial<Record<Key, Fit>>> = {
  bosim: {
    omega: { is: 'fit', why: 'Omega-3 yurak uchun foydali yog‘. Bosimga ta’siri kichik.' },
    sedana: { is: 'fit', why: 'Qora sedana bosimni ozgina tushirishi mumkin. Bosimi baland odamda dalil kam.' },
  },
  xolesterin: {
    omega: { is: 'fit', why: 'Omega-3 triglitseridni kamaytirishi mumkin. Xolesterinning o‘ziga ta’siri yo‘q.' },
    sedana: { is: 'fit', why: 'Qora sedana xolesterinni ozgina kamaytirishi mumkin, dalil cheklangan.' },
  },
  diabet: {
    ...both({ is: 'no', why: 'Asosi asal, ya’ni shakar. Qandi bor odamga taklif qilmang.' }),
    sedana: {
      is: 'fit',
      why: 'Qora sedana qand ko‘rsatkichini yaxshilashi mumkin. Qand dorisi bilan qand tushib ketmasin.',
    },
  },
  qalqon: both({ is: 'no', why: THYROID }),
  jigar: both({ is: 'no', why: LIVER }),
  dvit: {
    kids: { is: 'fit', why: 'Bolaga D3 va K2 bor. Tahlilda tanqis chiqsa, dozani shifokor belgilaydi.' },
    omega: { is: 'fit', why: 'Kattalarga D vitamini bor, lekin miqdori yozilmagan. Tanqislikka yetmasligi mumkin.' },
  },
  osteoporoz: {
    omega: { is: 'fit', why: 'Ichida D vitamini bor, miqdori yozilmagan. Kalsiy yo‘q.' },
  },
  uyqu: both({ is: 'fit', why: CALM }),
  stress: both({ is: 'fit', why: CALM }),
  bogim: {
    omega: { is: 'fit', why: 'Omega-3 revmatoid artritda og‘riqni kamaytirishi mumkin. Artrozda dalil kam.' },
  },
  gastrit: {
    sedana: { is: 'fit', why: 'Hazm noqulayligida kichik tadqiqot bor. Ba’zida oshqozonni bezovta qiladi.' },
  },
  rinit: {
    sedana: { is: 'fit', why: 'Qora sedana yog‘i allergik tumov belgilarini yengillashtirishi mumkin.' },
  },
  astma: {
    sedana: { is: 'fit', why: 'Ingalyatorga qo‘shimcha sifatida o‘rganilgan. Ingalyator o‘rnini bosmaydi.' },
  },
  erkak: {
    men: { is: 'fit', why: 'Xurmo changi kichik tadqiqotda jinsiy istakni yaxshilagan. Mahsulotning o‘zi sinalmagan.' },
  },
  hayz: {
    women: { is: 'fit', why: 'Ichida hilba bor. Hayz og‘rig‘ida o‘rganilgan, lekin dalil kuchsiz.' },
  },
  klimaks: {
    women: {
      is: 'fit',
      why: 'Ashvaganda uyqu va stressda yordam berishi mumkin. Issiq bosishiga ta’siri isbotlanmagan.',
    },
  },
};

export interface Person {
  gender: string | null;
  age: number | null;
  /** her answer about pregnancy or breastfeeding is not "no" */
  pregnant: boolean;
  /** empty when the answer is "no" */
  allergy: string;
  chronic: string;
  marked: Marked;
}
export type Verdict = 'fit' | 'care' | 'none' | 'no';
export interface Advice {
  id: string;
  name: string;
  info: ProductInfo | null;
  verdict: Verdict;
  why: string;
  /** what to be careful about with this very client */
  risks: string[];
}

export interface ProductRow {
  id: string;
  name: string;
  /** what the admin's caution rules say about this client (B3.1) */
  rules?: string[];
}

const HONEY: Key[] = ['men', 'women'];
const ORDER: Verdict[] = ['fit', 'care', 'none', 'no'];

/**
 * Every product for one illness and one client, the best first. A reason that forbids it wins over a good fit;
 * a reason to be careful turns "to‘g‘ri kelishi mumkin" into "ehtiyot bo‘ling".
 */
export function adviseProducts(illness: string, p: Person, products: ProductRow[]): Advice[] {
  const ill = new Set([illness, ...Object.keys(p.marked), ...illnessesIn(p.chronic)]);
  const allergy = p.allergy.toLowerCase();
  return products
    .map(({ id, name, rules = [] }): Advice => {
      const info = productInfo(name);
      if (!info)
        return {
          id,
          name,
          info,
          verdict: 'none',
          why: 'Tarkibi saytda yo‘q, shuning uchun tavsiya berolmaymiz.',
          risks: [],
        };
      const { key } = info;
      const honey = HONEY.includes(key);
      const no: string[] = [];
      const risks: string[] = [...rules];
      const child = p.age !== null && p.age < 18;
      if (key === 'men' && p.gender === 'ayol') no.push('Erkaklar uchun.');
      if (key === 'women' && p.gender === 'erkak') no.push('Ayollar uchun.');
      if (honey && child) no.push('Kattalar uchun.');
      if (key === 'kids' && p.age !== null && !child) no.push('Bolalar uchun.');
      if (honey && p.pregnant) no.push('Homilador va emizikli ayolga mumkin emas.');
      if (honey && /asal/.test(allergy)) no.push('Mijozda asalga allergiya bor.');
      if (key === 'omega' && /baliq|dengiz|krevetka/.test(allergy)) no.push('Mijozda baliqqa allergiya bor.');
      if (/sedana/.test(allergy) && (honey || key === 'sedana')) no.push('Mijozda sedanaga allergiya bor.');
      for (const x of ill) {
        const f = FITS[x]?.[key];
        if (f?.is === 'no') no.push(f.why);
      }
      if (no.length) return { id, name, info, verdict: 'no', why: no[0]!, risks: [] };

      if (allergy) risks.push('Allergiyasi bor, tarkibini birga ko‘rib chiqing.');
      if (!honey && p.pregnant) risks.push('Homilador yoki emizikli: avval shifokor.');
      if (!honey && key !== 'kids' && child) risks.push('Yoshi 18 dan kichik: avval shifokor.');
      if (honey && ill.has('bosim')) risks.push('Bosim dorisi bilan ta’siri qo‘shilishi mumkin, avval shifokor.');
      if (key === 'sedana' && (ill.has('bosim') || ill.has('diabet')))
        risks.push('Bosim yoki qand dorisi ichsa, avval shifokor.');
      if (key === 'kids' && ill.has('tosh')) risks.push('Buyrak kasalligida avval shifokor.');
      const fit = FITS[illness]?.[key];
      return {
        id,
        name,
        info,
        verdict: !fit ? 'none' : risks.length ? 'care' : 'fit',
        why: fit?.why ?? 'Bu muammo bo‘yicha o‘rganilgan moddasi yo‘q.',
        risks,
      };
    })
    .sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict));
}
