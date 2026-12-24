-- B3.2: the starting exception "davolan" also silenced promises ("davolanasiz", "davolanib ketasiz").
-- Only the forms that speak about the client's own treatment stay allowed. A row the admin edited is not touched.
update public.claim_rules set exceptions = 'davolanyapti, davolangan, davolanmoqda, davolamay'
where phrase = 'davola' and exceptions = 'davolan, davolamay' and updated_by is null;
