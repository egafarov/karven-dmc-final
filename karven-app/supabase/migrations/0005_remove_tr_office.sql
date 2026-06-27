-- 0005: MICE&Travel has NO Türkiye office. The Turkish entity is an EXTERNAL PARTNER
-- (a separate tenant with its own books + its own child office in Italy), not our office.
-- Correct the seed: remove TR from MICE&Travel's offices. Offices = AZ, GE, AM only.
delete from public.office
where tenant_id = '00000000-0000-0000-0000-000000000001' and code = 'TR';
