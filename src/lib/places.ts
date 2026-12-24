/**
 * Regions of Uzbekistan with their cities and districts, for the address picker on the client card (U31).
 * Kept as plain names: the database stores what was chosen ("Qarshi shahri", "Koson tumani").
 */
const GEO: Record<string, [cities: string, districts: string]> = {
  'Toshkent shahri': [
    '',
    'Bektemir,Chilonzor,Mirobod,Mirzo Ulug‘bek,Olmazor,Sergeli,Shayxontohur,Uchtepa,Yakkasaroy,Yangihayot,Yashnobod,Yunusobod',
  ],
  'Toshkent viloyati': [
    'Angren,Bekobod,Chirchiq,Nurafshon,Ohangaron,Olmaliq,Yangiyo‘l',
    'Bekobod,Bo‘ka,Bo‘stonliq,Chinoz,Ohangaron,Oqqo‘rg‘on,O‘rtachirchiq,Parkent,Piskent,Qibray,Quyichirchiq,Toshkent,Yangiyo‘l,Yuqorichirchiq,Zangiota',
  ],
  Andijon: [
    'Andijon,Xonobod',
    'Andijon,Asaka,Baliqchi,Bo‘ston,Buloqboshi,Izboskan,Jalaquduq,Marhamat,Oltinko‘l,Paxtaobod,Qo‘rg‘ontepa,Shahrixon,Ulug‘nor,Xo‘jaobod',
  ],
  Buxoro: ['Buxoro,Kogon', 'Buxoro,G‘ijduvon,Jondor,Kogon,Olot,Peshku,Qorako‘l,Qorovulbozor,Romitan,Shofirkon,Vobkent'],
  'Farg‘ona': [
    'Farg‘ona,Marg‘ilon,Qo‘qon,Quvasoy',
    'Bag‘dod,Beshariq,Buvayda,Dang‘ara,Farg‘ona,Furqat,Oltiariq,O‘zbekiston,Qo‘shtepa,Quva,Rishton,So‘x,Toshloq,Uchko‘prik,Yozyovon',
  ],
  Jizzax: [
    'Jizzax',
    'Arnasoy,Baxmal,Do‘stlik,Forish,G‘allaorol,Mirzacho‘l,Paxtakor,Sharof Rashidov,Yangiobod,Zafarobod,Zarbdor,Zomin',
  ],
  Namangan: [
    'Namangan',
    'Chortoq,Chust,Davlatobod,Kosonsoy,Mingbuloq,Namangan,Norin,Pop,To‘raqo‘rg‘on,Uchqo‘rg‘on,Uychi,Yangi Namangan,Yangiqo‘rg‘on',
  ],
  Navoiy: ['G‘ozg‘on,Navoiy,Zarafshon', 'Karmana,Konimex,Navbahor,Nurota,Qiziltepa,Tomdi,Uchquduq,Xatirchi'],
  Qashqadaryo: [
    'Qarshi,Shahrisabz',
    'Chiroqchi,Dehqonobod,G‘uzor,Kasbi,Kitob,Koson,Ko‘kdala,Mirishkor,Muborak,Nishon,Qamashi,Qarshi,Shahrisabz,Yakkabog‘',
  ],
  'Qoraqalpog‘iston': [
    'Nukus',
    'Amudaryo,Beruniy,Bo‘zatov,Chimboy,Ellikqal‘a,Kegeyli,Mo‘ynoq,Nukus,Qanliko‘l,Qorao‘zak,Qo‘ng‘irot,Shumanay,Taxiatosh,Taxtako‘pir,To‘rtko‘l,Xo‘jayli',
  ],
  Samarqand: [
    'Kattaqo‘rg‘on,Samarqand',
    'Bulung‘ur,Ishtixon,Jomboy,Kattaqo‘rg‘on,Narpay,Nurobod,Oqdaryo,Pastdarg‘om,Paxtachi,Payariq,Qo‘shrabot,Samarqand,Toyloq,Urgut',
  ],
  Sirdaryo: ['Guliston,Shirin,Yangiyer', 'Boyovut,Guliston,Mirzaobod,Oqoltin,Sardoba,Sayxunobod,Sirdaryo,Xovos'],
  Surxondaryo: [
    'Termiz',
    'Angor,Bandixon,Boysun,Denov,Jarqo‘rg‘on,Muzrabot,Oltinsoy,Qiziriq,Qumqo‘rg‘on,Sariosiyo,Sherobod,Sho‘rchi,Termiz,Uzun',
  ],
  Xorazm: [
    'Urganch,Xiva',
    'Bog‘ot,Gurlan,Hazorasp,Qo‘shko‘pir,Shovot,Tuproqqal‘a,Urganch,Xiva,Xonqa,Yangiariq,Yangibozor',
  ],
};

export interface Place {
  region: string;
  name: string;
}

export const PLACES: Place[] = Object.entries(GEO).flatMap(([region, [cities, districts]]) => [
  ...(cities ? cities.split(',') : []).map((n) => ({ region, name: `${n} shahri` })),
  ...districts.split(',').map((n) => ({ region, name: `${n} tumani` })),
]);
export const PLACE_REGIONS = Object.keys(GEO);
export const placesOf = (region: string) => PLACES.filter((p) => p.region === region);

/** Letters as people type them: no apostrophes, x = h ("Boxodir" finds "Bahodir"). */
export const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’'`ʻʼ]/g, '')
    .replace(/h/g, 'x')
    .trim();

export interface PlaceMatch extends Partial<Place> {
  region: string;
  /** number of places, for a region row */
  n?: number;
}

/** Search over regions and places; the very name first ("Koson" before "Kosonsoy"), then names that start with it. */
export function findPlaces(query: string): PlaceMatch[] {
  const q = plain(query);
  if (!q) return [];
  const regions = PLACE_REGIONS.filter((r) => plain(r).includes(q)).map((region) => ({
    region,
    n: placesOf(region).length,
  }));
  const rank = (p: Place) => {
    const n = plain(p.name);
    return n === q || n.startsWith(`${q} `) ? 0 : n.startsWith(q) ? 1 : 2;
  };
  return [...regions, ...PLACES.filter((p) => plain(p.name).includes(q)).sort((a, b) => rank(a) - rank(b))];
}
