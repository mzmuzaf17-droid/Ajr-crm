-- v2.1 stages (docs/loyiha.md 11.2): Yangi lead · Ko'tarmadi · Maslahatlashadi · Qayta aloqa · Most zakaz · Zakaz · Atkaz · Spam.
-- Own file: a value added to an enum can be used only after this transaction commits.
alter type public.lead_stage rename value 'talked' to 'consulting';
alter type public.lead_stage rename value 'thinking' to 'callback';
alter type public.lead_stage add value if not exists 'almost' after 'callback';
