/** Telephony (D7): the PBX → CRM call result, and the CRM → MicroSIP dial link. */

export interface CallPayload {
  call_id: string;
  ext?: string;
  phone?: string;
  direction: 'in' | 'out';
  status: 'answered' | 'no_answer' | 'busy' | 'failed';
  duration: number;
  recording_url?: string;
  started_at?: string;
}

const pick = (raw: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) {
    const v = raw[k] ?? raw[k.toLowerCase()];
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return undefined;
};

/** Accepts our names (call_id, ext, phone, status…) and Asterisk / FreePBX CDR names (uniqueid, src, dst, disposition, billsec). */
export function parseCall(raw: Record<string, string>): CallPayload {
  const direction: 'in' | 'out' = /^in/i.test(pick(raw, 'direction', 'dir', 'type') ?? '') ? 'in' : 'out';
  let ext = pick(raw, 'ext', 'extension', 'agent', 'operator');
  let phone = pick(raw, 'phone', 'number', 'client', 'callerid');
  // CDR: src → dst. Outgoing: src is the extension; incoming: dst is the extension.
  const src = pick(raw, 'src', 'from');
  const dst = pick(raw, 'dst', 'to');
  if (!ext) ext = direction === 'out' ? src : dst;
  if (!phone) phone = direction === 'out' ? dst : src;

  const disp = (pick(raw, 'status', 'disposition', 'result') ?? 'answered').toLowerCase().replace(/[\s-]+/g, '_');
  const status: CallPayload['status'] =
    disp === 'answered' || disp === 'answer' || disp === 'success'
      ? 'answered'
      : disp === 'busy'
        ? 'busy'
        : disp === 'no_answer' || disp === 'noanswer' || disp === 'missed' || disp === 'cancel' || disp === 'cancelled'
          ? 'no_answer'
          : 'failed';
  const out: CallPayload = {
    call_id: pick(raw, 'call_id', 'uniqueid', 'linkedid', 'id') ?? '',
    direction,
    status,
    duration: Math.max(0, Math.round(Number(pick(raw, 'duration', 'billsec', 'talk_time') ?? 0)) || 0),
  };
  if (ext) out.ext = ext;
  if (phone) out.phone = phone;
  const rec = pick(raw, 'recording_url', 'recording', 'record', 'recordingfile');
  if (rec && /^https?:\/\//i.test(rec)) out.recording_url = rec;
  const at = pick(raw, 'started_at', 'start', 'calldate');
  if (at && !Number.isNaN(Date.parse(at))) out.started_at = new Date(at).toISOString();
  return out;
}

export interface DialSettings {
  scheme: 'sip' | 'tel' | 'callto';
  format: 'plus' | '998' | 'local9' | 'local0';
}

export const DEFAULT_DIAL: DialSettings = { scheme: 'sip', format: 'plus' };

/** MicroSIP opens sip:, tel: and callto: links (set it as the handler in MicroSIP settings). */
export function dialHref(e164: string, s: DialSettings = DEFAULT_DIAL): string {
  const d = e164.replace(/\D/g, '');
  const local = d.startsWith('998') ? d.slice(3) : d;
  const num = s.format === 'plus' ? `+${d}` : s.format === '998' ? d : s.format === 'local9' ? local : `0${local}`;
  return `${s.scheme}:${num}`;
}
