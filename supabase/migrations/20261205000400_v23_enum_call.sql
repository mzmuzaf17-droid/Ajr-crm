-- D7: a phone call in the lead history (separate file: a new enum value cannot be used in the same transaction).
alter type public.event_kind add value if not exists 'call';
