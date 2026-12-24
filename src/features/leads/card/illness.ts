/**
 * "Kasallik skriptlari" (U36): what an operator has to know about an illness during a call.
 * DRAFT texts from the pages named in `sources`: a doctor must check them before they are relied on.
 * The product is a food supplement: never "davolaydi", "100% kafolat" or "dori".
 */
import { plain } from '@/lib/places';

/** Places on the drawing of the body (illness-art.tsx). */
export type Spot =
  | 'brain'
  | 'head'
  | 'eye'
  | 'ear'
  | 'nose'
  | 'mouth'
  | 'heart'
  | 'lungs'
  | 'stomach'
  | 'belly'
  | 'kidney'
  | 'bladder'
  | 'muscle'
  | 'hand'
  | 'knee'
  | 'kneeL'
  | 'foot'
  | 'vessel'
  | 'body'
  | 'throat';
export type Picture = 'vessel' | 'sugar' | 'cells' | 'sleep' | 'joint' | 'gut';
export type Tone = 'ok' | 'mid' | 'hi';
export interface Zone {
  /** numbers under this one; null: all the rest */
  below: number | null;
  label: string;
  tone: Tone;
  say: string;
}
export interface Illness {
  id: 'bosim' | 'diabet' | 'temir' | 'uyqu' | 'bogim' | 'gastrit';
  tab: string;
  title: string;
  /** words of the client's problem that open this page */
  words: string;
  /** what happens in the body, in plain words */
  plain: string;
  /** `at` null: a remark, not a place on the body */
  symptoms: { text: string; at: Spot | null }[];
  consequences: { title: string; text: string; at: Spot }[];
  organs: Spot[];
  picture: { kind: Picture; healthy: string; ill: string };
  scale: { heading: string; question: string; sample: string; min: number; max: number; zones: Zone[] };
  nutrients: {
    name: string;
    symbol: string;
    /** 0 not proven, 1 weak evidence, 2 may help */
    proof: 0 | 1 | 2;
    /** helps only when the body lacks it */
    lacking: boolean;
    why: string;
    evidence: string;
    care: string;
  }[];
  treatment: { title: string; text: string }[];
  /** when to call 103 or a doctor at once */
  urgent: string;
  questions: string[];
  say: string;
  sources: { name: string; url: string }[];
}

export const PROOF = ['Foydasi isbotlanmagan', 'Dalil kuchsiz', 'Yordam berishi mumkin'] as const;

/** Haemoglobin: the limit depends on the gender, so the zones are made when it is known. */
export function zonesOf(x: Illness, gender: string | null): Zone[] {
  if (x.id !== 'temir') return x.scale.zones;
  const woman = gender !== 'erkak';
  const man = gender !== 'ayol';
  const limit = woman && !man ? 120 : 130;
  const who = !man
    ? 'ayolda 120, homiladorda 110 dan past'
    : !woman
      ? 'erkakda 130 dan past'
      : 'ayolda 120, homiladorda 110, erkakda 130 dan past';
  const low = `Gemoglobin kam (${who}). Sababini shifokor topadi.`;
  const fine: Zone = { below: null, label: `${limit} va yuqori`, tone: 'ok', say: 'Gemoglobin chegaradan past emas.' };
  if (woman && man)
    return [
      { below: 120, label: '120 dan past', tone: 'hi', say: low },
      {
        below: 130,
        label: '120 – 129',
        tone: 'mid',
        say: 'Erkakda past, ayolda chegaradan past emas. Jinsini so‘rang.',
      },
      fine,
    ];
  return [{ below: limit, label: `${limit} dan past`, tone: 'hi', say: low }, fine];
}

/** Where a typed number stands: its zone and the place of the mark, % from the left. Null: not a number yet. */
export function readScale(x: Illness, zones: Zone[], typed: string): { zone: Zone; left: number } | null {
  const v = Number(typed.trim().replace(',', '.'));
  if (!typed.trim() || !Number.isFinite(v) || v < 0) return null;
  const k = zones.findIndex((z) => z.below === null || v < z.below);
  const from = k ? zones[k - 1]!.below! : x.scale.min;
  const to = zones[k]!.below ?? x.scale.max;
  const part = Math.min(0.97, Math.max(0.03, (v - from) / (to - from)));
  return { zone: zones[k]!, left: ((k + part) / zones.length) * 100 };
}

/** Search by what the client complains of. */
export function findIllness(query: string): { illness: Illness; symptoms: string[] }[] {
  const q = plain(query);
  if (q.length < 3) return [];
  return ILLNESSES.flatMap((illness) => {
    const symptoms = illness.symptoms.filter((s) => s.at && plain(s.text).includes(q)).map((s) => s.text);
    return symptoms.length || plain(`${illness.tab} ${illness.title} ${illness.words}`).includes(q)
      ? [{ illness, symptoms }]
      : [];
  });
}

export const ILLNESSES: Illness[] = [
  {
    id: 'bosim',
    tab: 'Qon bosimi',
    title: 'Yuqori qon bosimi',
    words: 'qon bosimi gipertoniya',
    plain: 'Qon tomir devorini kuchli bosadi, yurak har kuni ortiqcha ishlaydi. Ko‘pchilik buni sezmaydi.',
    symptoms: [
      {
        text: 'Ko‘pchilikda belgi bo‘lmaydi',
        at: null,
      },
      {
        text: 'Qattiq bosh og‘rig‘i',
        at: 'head',
      },
      {
        text: 'Bosh aylanishi',
        at: 'brain',
      },
      {
        text: 'Ko‘rish xiralashishi',
        at: 'eye',
      },
      {
        text: 'Quloq shang‘illashi',
        at: 'ear',
      },
      {
        text: 'Burun qonashi',
        at: 'nose',
      },
    ],
    consequences: [
      {
        title: 'Yurak',
        text: 'infarkt, yurak yetishmovchiligi',
        at: 'heart',
      },
      {
        title: 'Miya',
        text: 'insult',
        at: 'brain',
      },
      {
        title: 'Buyrak',
        text: 'buyrak yetishmovchiligi',
        at: 'kidney',
      },
    ],
    organs: ['heart', 'brain', 'kidney'],
    picture: {
      kind: 'vessel',
      healthy: 'Bosim normal: qon erkin oqadi',
      ill: 'Bosim baland: qon tomirni kuchli bosadi',
    },
    scale: {
      heading: 'Raqami nimani bildiradi?',
      question: 'Bosimning yuqori raqami',
      sample: '150',
      min: 90,
      max: 220,
      zones: [
        {
          below: 140,
          label: '140 dan past',
          tone: 'ok',
          say: 'Gipertoniya chegarasidan past.',
        },
        {
          below: 180,
          label: '140 – 179',
          tone: 'mid',
          say: 'Baland bosim. Shifokor nazoratidami, so‘rang.',
        },
        {
          below: null,
          label: '180 va yuqori',
          tone: 'hi',
          say: 'Juda baland. Ko‘krak og‘risa, nafasi qissa yoki ko‘rishi buzilsa darhol 103, bo‘lmasa bugunoq shifokorga.',
        },
      ],
    },
    nutrients: [
      {
        name: 'Magniy',
        symbol: 'Mg',
        proof: 1,
        lacking: false,
        why: 'Mushak, asab va bosim boshqaruvida qatnashadi',
        evidence: 'Bosimga ta’siri kichik: o‘rtacha 2 birlik',
        care: 'Buyrak kasalligida faqat shifokor bilan',
      },
      {
        name: 'Omega-3',
        symbol: 'Ω3',
        proof: 1,
        lacking: false,
        why: 'Yurak va tomir uchun muhim yog‘ kislotasi',
        evidence: 'Bosimga ta’siri kichik, dalil cheklangan',
        care: 'Qon suyultiruvchi dori ichsa, shifokor bilan',
      },
      {
        name: 'Kaliy',
        symbol: 'K',
        proof: 2,
        lacking: false,
        why: 'Suyuqlik muvozanati va yurak mushagiga kerak',
        evidence: 'Bosimni biroz tushirishi mumkin',
        care: 'Enalapril, losartan ichsa yoki buyragi kasal bo‘lsa, taklif qilmang',
      },
    ],
    treatment: [
      {
        title: 'Turmush tarzi',
        text: 'kam tuz, vaznni kamaytirish, harakat, chekmaslik',
      },
      {
        title: 'Dori, shifokor yozadi',
        text: 'enalapril, losartan, amlodipin',
      },
      {
        title: 'Maqsad',
        text: 'ko‘pchilikda 140/90 dan past',
      },
    ],
    urgent: 'Bosim 180/120 dan yuqori, ko‘krak og‘rig‘i, nafas qisishi yoki ko‘rish buzilsa: darhol 103.',
    questions: [
      'Bosimingiz odatda nechchi chiqadi?',
      'Qachondan beri bezovta qiladi?',
      'Shifokor nima buyurgan, hozir nima ichyapsiz?',
      'Buyrak kasalligi yoki allergiya bormi?',
    ],
    say: 'Bu ovqatga qo‘shimcha. Shifokor bergan dorini to‘xtatmang. Birga ichishdan oldin shifokoringizdan so‘rab oling.',
    sources: [
      {
        name: 'WHO',
        url: 'https://www.who.int/news-room/fact-sheets/detail/hypertension',
      },
      {
        name: 'NIH · Kaliy',
        url: 'https://ods.od.nih.gov/factsheets/Potassium-Consumer/',
      },
    ],
  },
  {
    id: 'diabet',
    tab: '2-tur diabet',
    title: '2-tur qandli diabet',
    words: 'qandli diabet qand',
    plain:
      'Ovqatdagi qand qonda qolib ketadi va hujayraga yetib bormaydi. Yillar davomida tomir va asabni shikastlaydi.',
    symptoms: [
      {
        text: 'Kuchli chanqash',
        at: 'mouth',
      },
      {
        text: 'Tez-tez siyish',
        at: 'bladder',
      },
      {
        text: 'Ko‘rish xiralashishi',
        at: 'eye',
      },
      {
        text: 'Charchoq',
        at: 'muscle',
      },
      {
        text: 'Sababsiz ozish',
        at: 'belly',
      },
    ],
    consequences: [
      {
        title: 'Ko‘z',
        text: 'ko‘rish yo‘qolishi',
        at: 'eye',
      },
      {
        title: 'Yurak va miya',
        text: 'infarkt, insult',
        at: 'heart',
      },
      {
        title: 'Buyrak va oyoq',
        text: 'buyrak yetishmovchiligi, oyoqni yo‘qotish',
        at: 'kidney',
      },
    ],
    organs: ['eye', 'heart', 'brain', 'kidney', 'foot'],
    picture: {
      kind: 'sugar',
      healthy: 'Qand hujayraga o‘tadi, qonda oz qoladi',
      ill: 'Qand qonda to‘planib qoladi',
    },
    scale: {
      heading: 'Raqami nimani bildiradi?',
      question: 'Och qoringa qand, mmol/l',
      sample: '8.2',
      min: 2,
      max: 15,
      zones: [
        {
          below: 4,
          label: '4 dan past',
          tone: 'hi',
          say: 'Qand past. Shirin ichimlik ichsin, hushi buzilsa darhol 103.',
        },
        {
          below: 6.1,
          label: '4 – 6.0',
          tone: 'ok',
          say: 'Och qoringa normal chegarada.',
        },
        {
          below: 7,
          label: '6.1 – 6.9',
          tone: 'mid',
          say: 'Normadan yuqori, hali diabet chegarasi emas. Shifokor tekshirsin.',
        },
        {
          below: null,
          label: '7 va yuqori',
          tone: 'hi',
          say: 'Diabet chegarasida. Tashxisni shifokor qo‘yadi.',
        },
      ],
    },
    nutrients: [
      {
        name: 'B12 vitamini',
        symbol: 'B12',
        proof: 2,
        lacking: true,
        why: 'Asab va qon uchun kerak',
        evidence: 'Metformin B12 ni kamaytirishi mumkin',
        care: 'Avval tahlil, keyin shifokor bilan',
      },
      {
        name: 'Magniy',
        symbol: 'Mg',
        proof: 0,
        lacking: false,
        why: 'Qand almashinuvida qatnashadi',
        evidence: 'Diabetda aniq foydasi isbotlanmagan',
        care: 'Buyrak kasalligida faqat shifokor bilan',
      },
      {
        name: 'Xrom',
        symbol: 'Cr',
        proof: 1,
        lacking: false,
        why: 'Qand almashinuvi bilan bog‘liq element',
        evidence: 'Tadqiqotlar natijasi har xil',
        care: 'Katta miqdori buyrakka zarar qilishi mumkin',
      },
    ],
    treatment: [
      {
        title: 'Turmush tarzi',
        text: 'to‘g‘ri ovqat, harakat',
      },
      {
        title: '2-tur, shifokor yozadi',
        text: 'metformin va boshqa dorilar',
      },
      {
        title: '1-tur',
        text: 'insulin, usiz yashab bo‘lmaydi',
      },
    ],
    urgent: 'Hushi xiralashsa, ketma-ket qayt qilsa yoki nafasi tezlashsa: darhol 103.',
    questions: [
      'Oxirgi qand miqdori nechchi edi?',
      'Insulin yoki metformin ichasizmi?',
      'Shifokor nazoratidamisiz?',
      'Buyrak kasalligi yoki allergiya bormi?',
    ],
    say: 'Bu qandni tushiradigan dori emas, ovqatga qo‘shimcha. Insulin va dorini hech qachon to‘xtatmang.',
    sources: [
      {
        name: 'WHO',
        url: 'https://www.who.int/news-room/fact-sheets/detail/diabetes',
      },
      {
        name: 'MHRA · B12',
        url: 'https://www.gov.uk/drug-safety-update/metformin-and-reduced-vitamin-b12-levels-new-advice-for-monitoring-patients-at-risk',
      },
    ],
  },
  {
    id: 'temir',
    tab: 'Temir tanqisligi',
    title: 'Temir tanqisligi anemiyasi',
    words: 'temir tanqisligi kamqonlik anemiya',
    plain: 'Temir yetmasa, qonning qizil tanachalari kam bo‘ladi va a’zolarga kislorod yetishmaydi.',
    symptoms: [
      {
        text: 'Holsizlik, tez charchash',
        at: 'muscle',
      },
      {
        text: 'Rang oqarishi',
        at: 'mouth',
      },
      {
        text: 'Bosh aylanishi',
        at: 'brain',
      },
      {
        text: 'Zo‘riqqanda hansirash',
        at: 'lungs',
      },
      {
        text: 'Yurak tez urishi',
        at: 'heart',
      },
    ],
    consequences: [
      {
        title: 'Yurak',
        text: 'zo‘riqadi, og‘ir holatda yurak yetishmovchiligi',
        at: 'heart',
      },
      {
        title: 'Immunitet',
        text: 'infeksiyaga tez chalinish',
        at: 'throat',
      },
      {
        title: 'Homiladorlikda',
        text: 'asorat xavfi oshadi',
        at: 'belly',
      },
    ],
    organs: ['heart'],
    picture: {
      kind: 'cells',
      healthy: 'Qizil tanacha ko‘p, kislorod yetadi',
      ill: 'Qizil tanacha kam va rangi och',
    },
    scale: {
      heading: 'Raqami nimani bildiradi?',
      question: 'Gemoglobin, g/l',
      sample: '105',
      min: 60,
      max: 170,
      zones: [],
    },
    nutrients: [
      {
        name: 'Temir',
        symbol: 'Fe',
        proof: 2,
        lacking: true,
        why: 'Gemoglobin hosil bo‘lishi uchun kerak',
        evidence: 'Tahlilda kam chiqsa foydali',
        care: 'Miqdorini shifokor aytadi, ortiqchasi zararli',
      },
      {
        name: 'C vitamini',
        symbol: 'C',
        proof: 2,
        lacking: false,
        why: 'O‘simlikdagi temir so‘rilishiga yordam beradi',
        evidence: 'Temir so‘rilishini oshiradi',
        care: 'Temirning o‘rnini bosmaydi',
      },
      {
        name: 'B12 vitamini',
        symbol: 'B12',
        proof: 2,
        lacking: true,
        why: 'Qon hujayralari uchun kerak',
        evidence: 'Faqat B12 yetishmasa foydali, bu boshqa turdagi kamqonlik',
        care: 'Avval tahlil, keyin shifokor bilan',
      },
    ],
    treatment: [
      {
        title: 'Tahlil',
        text: 'qon tahlili bilan tasdiqlaydi, sababini topadi',
      },
      {
        title: 'Dori, shifokor yozadi',
        text: 'temir preparati, odatda bir necha oy',
      },
      {
        title: 'Ovqat',
        text: 'go‘sht, dukkaklilar, ko‘katlar',
      },
    ],
    urgent: 'Hushdan ketsa, ko‘krak og‘risa yoki kuchli hansirasa: darhol 103.',
    questions: [
      'Gemoglobin va ferritin tahlili qancha chiqdi?',
      'Shifokor sababini aniqlaganmi?',
      'Hozir qanday dori ichyapsiz?',
      'Homiladormisiz yoki emizasizmi?',
    ],
    say: 'Bu ovqatga qo‘shimcha. Shifokor bergan dorini to‘xtatmang. Temir miqdorini tahlilga qarab shifokor aytadi.',
    sources: [
      {
        name: 'NHS',
        url: 'https://www.nhs.uk/conditions/iron-deficiency-anaemia/',
      },
      {
        name: 'NIH · Temir',
        url: 'https://ods.od.nih.gov/factsheets/Iron-Consumer/',
      },
    ],
  },
  {
    id: 'uyqu',
    tab: 'Uyqusizlik',
    title: 'Uyqusizlik',
    words: 'uyqusizlik uyqu',
    plain: 'Uxlab qolish yoki uyquni ushlab turish qiyin. Tana dam olmaydi, kunduzi kuch yetmaydi.',
    symptoms: [
      {
        text: 'Uxlab qolish qiyin',
        at: 'head',
      },
      {
        text: 'Kechasi uyg‘onish',
        at: 'brain',
      },
      {
        text: 'Juda erta uyg‘onish',
        at: 'eye',
      },
      {
        text: 'Kunduzi charchoq',
        at: 'muscle',
      },
      {
        text: 'Jahldorlik',
        at: 'mouth',
      },
    ],
    consequences: [
      {
        title: 'Diqqat',
        text: 'e’tibor pasayadi, rulda xavfli',
        at: 'brain',
      },
      {
        title: 'Kayfiyat',
        text: 'tez jahl chiqadi',
        at: 'head',
      },
      {
        title: 'Kundalik hayot',
        text: 'ish va uyga kuch yetmaydi',
        at: 'body',
      },
    ],
    organs: ['brain'],
    picture: {
      kind: 'sleep',
      healthy: 'Uyqu uzluksiz',
      ill: 'Kech uxlaydi, tez-tez uyg‘onadi',
    },
    scale: {
      heading: 'Shifokorga borish kerakmi?',
      question: 'Necha oydan beri?',
      sample: '4',
      min: 0,
      max: 12,
      zones: [
        {
          below: 3,
          label: '3 oydan kam',
          tone: 'mid',
          say: 'Qisqa muddatli. Avval uyqu tartibini yo‘lga qo‘yish kerak.',
        },
        {
          below: null,
          label: '3 oy va ko‘p',
          tone: 'hi',
          say: 'Surunkali uyqusizlik. Shifokorga borishni ayting.',
        },
      ],
    },
    nutrients: [
      {
        name: 'Magniy',
        symbol: 'Mg',
        proof: 1,
        lacking: false,
        why: 'Asab va mushak ishida qatnashadi',
        evidence: 'Keksalarda biroz tezroq uxlashga yordam berishi mumkin, dalil kuchsiz',
        care: 'Buyrak kasalligida faqat shifokor bilan',
      },
    ],
    treatment: [
      {
        title: 'Uyqu tartibi',
        text: 'har kuni bir vaqtda turish, kunduzi uxlamaslik',
      },
      {
        title: 'Kechqurun',
        text: 'kofe, choy va ekransiz',
      },
      {
        title: 'Shifokor',
        text: 'sababini topadi, suhbat davosi (KBT). Uyqu dorisi faqat qisqa muddatga',
      },
    ],
    urgent: 'Uyquda nafasi to‘xtab qolsa yoki uch oydan beri uxlay olmasa: shifokorga.',
    questions: [
      'Uxlab qolish qiyinmi yoki tez uyg‘onasizmi?',
      'Kechqurun choy, kofe ichasizmi?',
      'Qachondan beri shunday?',
      'Hozir qanday dori ichyapsiz?',
    ],
    say: 'Bu uyqu dorisi emas, ovqatga qo‘shimcha. Avval uyqu tartibini yo‘lga qo‘yish kerak.',
    sources: [
      {
        name: 'NHS',
        url: 'https://www.nhs.uk/conditions/insomnia/',
      },
      {
        name: 'NCCIH · Magniy',
        url: 'https://www.nccih.nih.gov/health/sleep-disorders-and-complementary-health-approaches',
      },
    ],
  },
  {
    id: 'bogim',
    tab: 'Bo‘g‘im og‘rig‘i',
    title: 'Bo‘g‘im og‘rig‘i',
    words: 'bo‘g‘im tizza artroz',
    plain: 'Bo‘g‘imdagi tog‘ay yupqalashadi, harakatda og‘riq va qotish paydo bo‘ladi.',
    symptoms: [
      {
        text: 'Harakatda og‘riq',
        at: 'kneeL',
      },
      {
        text: 'Ertalab qisqa qotish',
        at: 'kneeL',
      },
      {
        text: 'Shish',
        at: 'kneeL',
      },
      {
        text: 'Qirsillash',
        at: 'kneeL',
      },
      {
        text: 'Bukish qiyin',
        at: 'kneeL',
      },
    ],
    consequences: [
      {
        title: 'Harakat',
        text: 'yurish va zinadan chiqish qiyinlashadi',
        at: 'knee',
      },
      {
        title: 'Kundalik ish',
        text: 'uy yumushlari og‘irlashadi',
        at: 'hand',
      },
      {
        title: 'Bo‘g‘im',
        text: 'suyak o‘simtalari paydo bo‘lishi mumkin',
        at: 'knee',
      },
    ],
    organs: ['knee'],
    picture: {
      kind: 'joint',
      healthy: 'Tog‘ay butun, suyaklar silliq sirpanadi',
      ill: 'Tog‘ay yupqa, suyaklar ishqalanadi',
    },
    scale: {
      heading: 'Shifokorga borish kerakmi?',
      question: 'Ertalab necha daqiqa qotadi?',
      sample: '20',
      min: 0,
      max: 90,
      zones: [
        {
          below: 31,
          label: '30 daqiqagacha',
          tone: 'mid',
          say: 'Osteoartrozda odatda shunday bo‘ladi.',
        },
        {
          below: null,
          label: '30 dan ko‘p',
          tone: 'hi',
          say: 'Boshqa yallig‘lanish bo‘lishi mumkin. Shifokorga borishni ayting.',
        },
      ],
    },
    nutrients: [
      {
        name: 'D vitamini',
        symbol: 'D',
        proof: 1,
        lacking: false,
        why: 'Suyak va mushakka kerak',
        evidence: 'Faqat D yetishmasa og‘riqni kamaytirishi mumkin',
        care: 'Kuniga 100 mkg dan oshmasin',
      },
      {
        name: 'Omega-3',
        symbol: 'Ω3',
        proof: 1,
        lacking: false,
        why: 'Yallig‘lanishda qatnashadigan yog‘ kislotasi',
        evidence: 'Revmatoid artritda foydasi bo‘lishi mumkin, dalil past',
        care: 'Qon suyultiruvchi dori ichsa, shifokor bilan',
      },
      {
        name: 'Glyukozamin',
        symbol: 'Gl',
        proof: 0,
        lacking: false,
        why: 'Tog‘ay tarkibidagi modda',
        evidence: 'Tadqiqotlarda og‘riqqa ta’siri isbotlanmagan',
        care: 'Dengiz mahsulotiga allergiyasi bo‘lsa, taklif qilmang',
      },
    ],
    treatment: [
      {
        title: 'Turmush tarzi',
        text: 'muntazam mashq, vaznni kamaytirish, qulay poyabzal',
      },
      {
        title: 'Dori, shifokor yozadi',
        text: 'og‘riq qoldiruvchi, fizioterapiya',
      },
      {
        title: 'Kam hollarda',
        text: 'jarrohlik',
      },
    ],
    urgent: 'Bo‘g‘im birdan shishib qizarsa va isitma chiqsa: shu kuniyoq shifokorga.',
    questions: [
      'Qaysi bo‘g‘im og‘riydi?',
      'Ertalab qotib qoladimi, qancha vaqt?',
      'Shifokor ko‘rganmi, nima buyurgan?',
      'Allergiya bormi, ayniqsa baliq va krevetkaga?',
    ],
    say: 'Bu ovqatga qo‘shimcha. Mashq va shifokor buyurgan davolash o‘rnini bosmaydi, uni davom ettiring.',
    sources: [
      {
        name: 'NHS',
        url: 'https://www.nhs.uk/conditions/joint-pain/',
      },
      {
        name: 'NIH · D vitamini',
        url: 'https://ods.od.nih.gov/factsheets/VitaminD-Consumer/',
      },
    ],
  },
  {
    id: 'gastrit',
    tab: 'Gastrit',
    title: 'Gastrit',
    words: 'gastrit oshqozon',
    plain: 'Oshqozonning himoya qavati yallig‘lanadi, kislota uni achishtiradi.',
    symptoms: [
      {
        text: 'Qorin og‘rig‘i',
        at: 'stomach',
      },
      {
        text: 'Hazm buzilishi',
        at: 'belly',
      },
      {
        text: 'Tez to‘yish, dam bo‘lish',
        at: 'stomach',
      },
      {
        text: 'Ko‘ngil aynishi',
        at: 'throat',
      },
      {
        text: 'Ishtaha pasayishi',
        at: 'mouth',
      },
    ],
    consequences: [
      {
        title: 'Oshqozon',
        text: 'davolanmasa, yara paydo bo‘lishi mumkin',
        at: 'stomach',
      },
      {
        title: 'Qon',
        text: 'B12 va temir yetishmasligi (atrofik turida)',
        at: 'vessel',
      },
    ],
    organs: ['stomach'],
    picture: {
      kind: 'gut',
      healthy: 'Himoya qavati butun',
      ill: 'Himoya qavati yallig‘langan',
    },
    scale: {
      heading: 'Shifokorga borish kerakmi?',
      question: 'Necha kundan beri og‘riydi?',
      sample: '10',
      min: 0,
      max: 30,
      zones: [
        {
          below: 8,
          label: '1 haftagacha',
          tone: 'mid',
          say: 'Kuchaysa yoki qaytalansa, shifokorga borsin.',
        },
        {
          below: null,
          label: '1 haftadan ko‘p',
          tone: 'hi',
          say: 'Shifokorga borishni ayting. Sababsiz ozgan yoki yutishi qiyin bo‘lsa, tezroq.',
        },
      ],
    },
    nutrients: [
      {
        name: 'B12 vitamini',
        symbol: 'B12',
        proof: 2,
        lacking: true,
        why: 'Qon va asab uchun kerak',
        evidence: 'Atrofik gastritda ko‘p yetishmaydi',
        care: 'Avval tahlil, keyin shifokor bilan',
      },
      {
        name: 'Temir',
        symbol: 'Fe',
        proof: 2,
        lacking: true,
        why: 'Qon hosil bo‘lishi uchun kerak',
        evidence: 'Faqat tahlilda kam chiqsa foydali',
        care: 'Oshqozonni bezovta qilishi mumkin',
      },
    ],
    treatment: [
      {
        title: 'Bakteriya topilsa',
        text: 'antibiotik, shifokor yozadi',
      },
      {
        title: 'Dori, shifokor yozadi',
        text: 'kislotani kamaytiruvchi',
      },
      {
        title: 'Turmush tarzi',
        text: 'spirtli ichimliksiz, og‘riq qoldiruvchini shifokor bilan almashtirish',
      },
    ],
    urgent: 'Qon yoki qahva rangida qussa, axlati qora bo‘lsa yoki birdan qattiq og‘risa: darhol 103.',
    questions: [
      'Og‘riq ovqatdan oldinmi, keyinmi?',
      'Tekshiruvdan o‘tganmisiz?',
      'Og‘riq qoldiruvchi dori ichasizmi?',
      'Qaysi ovqat yoqmaydi?',
    ],
    say: 'Bu oshqozon dorisi emas, ovqatga qo‘shimcha. Tekshiruv va shifokor davosini davom ettiring.',
    sources: [
      {
        name: 'NIDDK',
        url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/gastritis-gastropathy',
      },
      {
        name: 'NIDDK · Ovqatlanish',
        url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/gastritis-gastropathy/eating-diet-nutrition',
      },
    ],
  },
];
