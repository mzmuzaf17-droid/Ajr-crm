import { describe, expect, it } from 'vitest';
import { dialHref, parseCall } from './parse';

describe('telephony webhook payload', () => {
  it('reads our own field names', () => {
    expect(
      parseCall({
        call_id: 'a1',
        ext: '101',
        phone: '+998901234567',
        direction: 'out',
        status: 'no_answer',
        duration: '0',
        recording_url: 'https://x/r.mp3',
      }),
    ).toEqual({
      call_id: 'a1',
      ext: '101',
      phone: '+998901234567',
      direction: 'out',
      status: 'no_answer',
      duration: 0,
      recording_url: 'https://x/r.mp3',
    });
  });

  it('understands Asterisk / FreePBX CDR names and dispositions', () => {
    expect(
      parseCall({ uniqueid: '1700.5', src: '102', dst: '901234567', disposition: 'NO ANSWER', billsec: '0' }),
    ).toMatchObject({
      call_id: '1700.5',
      ext: '102',
      phone: '901234567',
      direction: 'out',
      status: 'no_answer',
    });
    expect(
      parseCall({
        uniqueid: '1700.6',
        src: '998901234567',
        dst: '102',
        disposition: 'ANSWERED',
        billsec: '75',
        direction: 'in',
      }),
    ).toMatchObject({
      ext: '102',
      phone: '998901234567',
      direction: 'in',
      status: 'answered',
      duration: 75,
    });
    expect(parseCall({ uniqueid: '1', src: '101', dst: '901', disposition: 'BUSY' }).status).toBe('busy');
    expect(parseCall({ uniqueid: '1', src: '101', dst: '901', disposition: 'CONGESTION' }).status).toBe('failed');
  });

  it('builds the click-to-call link in the admin’s format', () => {
    expect(dialHref('+998901234567', { scheme: 'sip', format: 'plus' })).toBe('sip:+998901234567');
    expect(dialHref('+998901234567', { scheme: 'sip', format: '998' })).toBe('sip:998901234567');
    expect(dialHref('+998901234567', { scheme: 'callto', format: 'local9' })).toBe('callto:901234567');
    expect(dialHref('+998901234567', { scheme: 'tel', format: 'local0' })).toBe('tel:0901234567');
  });
});
