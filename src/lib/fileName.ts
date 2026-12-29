/**
 * Ninth walk F7: the letters of a name as a file name can carry them: "Café
 * Łódź Straße" → "Cafe Lodz Strasse", never "Caf_". Every file we name passes
 * through here before its own rule for spaces and signs.
 */
const WHOLE: Record<string, string> = { ł: 'l', Ł: 'L', ø: 'o', Ø: 'O', ß: 'ss', ẞ: 'SS', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', đ: 'd', Đ: 'D', ð: 'd', Ð: 'D', þ: 'th', Þ: 'Th', ħ: 'h', Ħ: 'H', ı: 'i' };

export const readable = (name: string): string =>
  name
    .normalize('NFKD')
    // Latin accents only: the marks other scripts write with stay.
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[łŁøØßẞæÆœŒđĐðÐþÞħĦı]/g, (c) => WHOLE[c])
    .normalize('NFC');
