-- 0069: S1 — controlled Partner geography (LEG-001; Phase A of the S1 slice).
-- Adds the normalized geography reference model and retires the free-text fields:
--   * public.country  — ISO 3166-1 (250 rows) GENERATED from world-countries@5.1.0
--     (mledoze/countries), pre-normalized globally-unique aliases (see seed header);
--   * public.language — ISO 639-1 (183 rows) GENERATED from iso-639-1@3.1.6;
--   * public.city (tenant-scoped canonical, approved-only) + public.city_request
--     (pending/approved/rejected; Admin = tenant-global, Master = own F1 office tree,
--     Finance/Supervisor/Regular blocked; approval via transactional DEFINER RPC that
--     links-or-creates the canonical City under the request's Country);
--   * public.partner_language junction (PK dedupe; writes ONLY via set_partner_languages
--     RPC — transactional full replacement, exact-key audited);
--   * partner.country_code + partner.city_id with a tenant-bound composite FK
--     (tenant_id, city_id, country_code) -> city(tenant_id, id, country_code): a City of
--     another Country or another tenant is impossible AT THE DATABASE LEVEL, and a
--     Country change with a stale City violates the FK (no silent invalid City);
--   * public.partner_migration_review — insert-only migration evidence: original legacy
--     values (country / languages / source_markets) are preserved here BEFORE the old
--     free-text columns are dropped; ambiguous values are flagged for manual review
--     (never guessed, never forced, never silently valid).
-- Backfill is strictly deterministic: exact normalized name/alpha-2/alpha-3/approved-alias
-- matches only. SQL-side normalization = private.geo_normalize — the ONE shared
-- algorithm (explicit non-decomposable-Latin transliteration map + NFKD + strip
-- combining marks + uppercase + [A-Z0-9] only), literally identical to the TypeScript
-- normalizer and the seed generator, so diacritic spellings (Sao Paulo / São Paulo,
-- Munchen / München, İzmir / Izmir, Bakı / Baki) can never create duplicate canonical
-- rows or mismapped backfills; unmatched values still fall to manual review.
-- Source market is REMOVED from active behavior per LEG-001 (not renamed, no Region
-- replacement).
-- Country requirement for NEW/EDITED partners is enforced in the server actions +
-- shared validation (legacy rows may remain NULL until corrected; UI shows a warning).
--
-- ============================== ROLLBACK BLOCK ==============================
-- 1) restore partner free-text columns from partner_migration_review evidence:
--      alter table public.partner add column country text, add column languages text,
--        add column source_markets text;
--      update public.partner p set country = r.legacy_value
--        from public.partner_migration_review r
--        where r.partner_id = p.id and r.field = 'country';
--      -- (same pattern for 'languages' and 'source_markets' rows)
-- 2) drop trigger audit_partner_s1 on public.partner;
--    drop trigger partner_geography_guard on public.partner;
--    drop trigger audit_city_request on public.city_request;
--    drop trigger audit_city on public.city;
--    drop trigger city_request_guard on public.city_request;
--    restore the 0068 audit_partner trigger:
--      drop trigger if exists audit_partner on public.partner;
--      create trigger audit_partner after insert or update or delete on public.partner
--        for each row execute function private.partner_audit_capture();
-- 3) drop function private.partner_s1_audit_capture();
--    drop function private.partner_geography_guard();
--    drop function private.city_request_audit_capture();
--    drop function private.city_request_audit_redact(jsonb);
--    drop function private.city_audit_capture();
--    drop function private.city_request_guard();
--    drop function public.request_city(uuid, text, text);
--    drop function public.approve_city_request(uuid);
--    drop function public.reject_city_request(uuid, text);
--    drop function public.set_partner_languages(uuid, text[]);
-- 4) alter table public.partner drop constraint partner_city_country_fk;
--    alter table public.partner drop constraint partner_city_requires_country;
--    alter table public.partner drop column city_id, drop column country_code;
-- 5) drop table public.partner_migration_review, public.partner_language,
--      public.city_request, public.city, public.language, public.country;
--    drop function private.geo_normalize(text);
-- ============================================================================

begin;


-- ─────────────── 1. SQL-side normalizer (authority for stored normalized names) ───────────────
-- The ONE S1 geo normalization algorithm, implemented literally identically in THREE
-- places (this function; src/lib/geo/normalize.ts; the seed generator) and pinned by
-- normalize.test.ts vectors plus the s1_geo_matrix SQL cross-vector section:
--   1) explicit transliteration map for Latin letters that do NOT decompose under
--      Unicode normalization (Azerbaijani/Turkish + common European set);
--   2) Unicode NFKD decomposition (also folds compatibility ligatures);
--   3) strip combining marks U+0300-U+036F;  4) uppercase;  5) keep [A-Z0-9] only.
-- Honestly IMMUTABLE (drives the STORED generated columns + unique indexes below):
-- replace/translate/upper/regexp_replace are immutable and pg_catalog's normalize()
-- is marked immutable (provolatile 'i'; verified on PG17 local AND on staging).
-- unaccent was deliberately NOT used: it is STABLE (dictionary-dependent) and may not
-- be wrapped as IMMUTABLE for generated columns. Non-Latin scripts fold to '' by
-- design on BOTH sides (canonical names are Latin-script), so no false equality is
-- implied for unsupported Unicode.
create or replace function private.geo_normalize(t text)
returns text language sql immutable set search_path to 'public' as $$
  select regexp_replace(
           upper(
             regexp_replace(
               normalize(
                 translate(
                   replace(replace(replace(replace(
                   replace(replace(replace(replace(coalesce(t, ''),
                     'ß', 'ss'), 'ẞ', 'SS'), 'þ', 'th'), 'Þ', 'TH'),
                     'æ', 'ae'), 'Æ', 'AE'), 'œ', 'oe'), 'Œ', 'OE'),
                   'əƏıİøØđĐłŁðÐ',
                   'eEiIoOdDlLdD'),
                 NFKD),
               '[' || chr(768) || '-' || chr(879) || ']', '', 'g')),
           '[^A-Z0-9]', '', 'g');
$$;

-- ─────────────── 2. Global reference tables (read-only for clients) ───────────────
create table if not exists public.country (
  code    text primary key check (code ~ '^[A-Z]{2}$'),        -- ISO 3166-1 alpha-2
  code3   text not null unique check (code3 ~ '^[A-Z]{3}$'),   -- ISO 3166-1 alpha-3
  name    text not null unique,                                -- canonical display name
  aliases text[] not null default '{}',                        -- pre-normalized, globally unique
  active  boolean not null default true
);

create table if not exists public.language (
  code        text primary key check (code ~ '^[a-z]{2}$'),    -- ISO 639-1
  name        text not null unique,
  native_name text not null,
  aliases     text[] not null default '{}',
  active      boolean not null default true
);

alter table public.country  enable row level security;
alter table public.language enable row level security;
create policy country_select  on public.country  for select to authenticated using (true);
create policy language_select on public.language for select to authenticated using (true);
-- intentionally NO write policies: reference data changes only via migrations.

-- Country seed GENERATED from world-countries@5.1.0 (mledoze/countries; ISO 3166-1) on 2026-07-16 by C:\DMC SOFT\s1-refgen\gen.js.
-- Aliases are pre-normalized (NFD, strip diacritics, uppercase, [A-Z0-9] only) and globally
-- unique across countries (ambiguous altSpellings dropped at generation) so backfill joins
-- are deterministic. Do not hand-edit rows.
insert into public.country (code, code3, name, aliases) values
  ('AF', 'AFG', 'Afghanistan', array['AF','AFG','AFGANISTAN','AFGHANISTAN','ISLAMICREPUBLICOFAFGHANISTAN']),
  ('AX', 'ALA', 'Åland Islands', array['AALAND','AHVENANMAA','ALA','ALAND','ALANDISLANDS','AX']),
  ('AL', 'ALB', 'Albania', array['AL','ALB','ALBANIA','REPUBLICOFALBANIA','SHQIPERI','SHQIPERIA','SHQIPNIA']),
  ('DZ', 'DZA', 'Algeria', array['ALGERIA','ALGERIE','DZ','DZA','DZAYER','PEOPLESDEMOCRATICREPUBLICOFALGERIA']),
  ('AS', 'ASM', 'American Samoa', array['AMELIKASAMOA','AMERICANSAMOA','AMERIKASAMOA','AS','ASM','SAMOAAMELIKA']),
  ('AD', 'AND', 'Andorra', array['AD','AND','ANDORRA','PRINCIPALITYOFANDORRA','PRINCIPATDANDORRA']),
  ('AO', 'AGO', 'Angola', array['AGO','ANGOLA','AO','PUBLIKADEANLA','REPUBLICADEANGOLA','REPUBLICOFANGOLA']),
  ('AI', 'AIA', 'Anguilla', array['AI','AIA','ANGUILLA']),
  ('AQ', 'ATA', 'Antarctica', array['ANTARCTICA','AQ','ATA']),
  ('AG', 'ATG', 'Antigua and Barbuda', array['AG','ANTIGUAANDBARBUDA','ATG']),
  ('AR', 'ARG', 'Argentina', array['AR','ARG','ARGENTINA','ARGENTINEREPUBLIC','REPUBLICAARGENTINA']),
  ('AM', 'ARM', 'Armenia', array['AM','ARM','ARMENIA','HAYASTAN','REPUBLICOFARMENIA']),
  ('AW', 'ABW', 'Aruba', array['ABW','ARUBA','AW']),
  ('AU', 'AUS', 'Australia', array['AU','AUS','AUSTRALIA','COMMONWEALTHOFAUSTRALIA']),
  ('AT', 'AUT', 'Austria', array['AT','AUSTRIA','AUT','OESTERREICH','OSTERREICH','REPUBLICOFAUSTRIA']),
  ('AZ', 'AZE', 'Azerbaijan', array['AZ','AZE','AZERBAIJAN','AZERBAYCANRESPUBLIKASI','REPUBLICOFAZERBAIJAN']),
  ('BS', 'BHS', 'Bahamas', array['BAHAMAS','BHS','BS','COMMONWEALTHOFTHEBAHAMAS']),
  ('BH', 'BHR', 'Bahrain', array['BAHRAIN','BH','BHR','KINGDOMOFBAHRAIN','MAMLAKATALBAHRAYN']),
  ('BD', 'BGD', 'Bangladesh', array['BANGLADESH','BD','BGD','GONOPROJATONTRIBANGLADESH','PEOPLESREPUBLICOFBANGLADESH']),
  ('BB', 'BRB', 'Barbados', array['BARBADOS','BB','BRB']),
  ('BY', 'BLR', 'Belarus', array['BELARUS','BIELARUS','BLR','BY','REPUBLICOFBELARUS']),
  ('BE', 'BEL', 'Belgium', array['BE','BEL','BELGIE','BELGIEN','BELGIQUE','BELGIUM','KINGDOMOFBELGIUM','KONIGREICHBELGIEN','KONINKRIJKBELGIE','ROYAUMEDEBELGIQUE']),
  ('BZ', 'BLZ', 'Belize', array['BELIZE','BLZ','BZ']),
  ('BJ', 'BEN', 'Benin', array['BEN','BENIN','BJ','REPUBLICOFBENIN','REPUBLIQUEDUBENIN']),
  ('BM', 'BMU', 'Bermuda', array['BERMUDA','BM','BMU','SOMERSISLES','THEBERMUDAS','THEISLANDSOFBERMUDA']),
  ('BT', 'BTN', 'Bhutan', array['BHUTAN','BT','BTN','KINGDOMOFBHUTAN']),
  ('BO', 'BOL', 'Bolivia', array['BO','BOL','BOLIVIA','BOLIVIAPLURINATIONALSTATEOF','BULIWYA','BULIWYAMAMALLAQTA','ESTADOPLURINACIONALDEBOLIVIA','PLURINATIONALSTATEOFBOLIVIA','TETAVOLIVIA','WULIWYA','WULIWYASUYU']),
  ('BA', 'BIH', 'Bosnia and Herzegovina', array['BA','BIH','BOSNIAANDHERZEGOVINA','BOSNIAHERZEGOVINA']),
  ('BW', 'BWA', 'Botswana', array['BOTSWANA','BW','BWA','LEFATSHELABOTSWANA','REPUBLICOFBOTSWANA']),
  ('BV', 'BVT', 'Bouvet Island', array['BOUVETISLAND','BOUVETOYA','BV','BVT']),
  ('BR', 'BRA', 'Brazil', array['BR','BRA','BRASIL','BRAZIL','FEDERATIVEREPUBLICOFBRAZIL','REPUBLICAFEDERATIVADOBRASIL']),
  ('IO', 'IOT', 'British Indian Ocean Territory', array['BRITISHINDIANOCEANTERRITORY','IO','IOT']),
  ('VG', 'VGB', 'British Virgin Islands', array['BRITISHVIRGINISLANDS','VG','VGB','VIRGINISLANDS','VIRGINISLANDSBRITISH']),
  ('BN', 'BRN', 'Brunei', array['BN','BRN','BRUNEI','BRUNEIDARUSSALAM','NATIONOFBRUNEI','NATIONOFBRUNEIABODEOFPEACE','THEABODEOFPEACE']),
  ('BG', 'BGR', 'Bulgaria', array['BG','BGR','BULGARIA','REPUBLICOFBULGARIA']),
  ('BF', 'BFA', 'Burkina Faso', array['BF','BFA','BURKINAFASO']),
  ('BI', 'BDI', 'Burundi', array['BDI','BI','BURUNDI','REPUBLICOFBURUNDI','REPUBLIKAYUBURUNDI','REPUBLIQUEDUBURUNDI']),
  ('KH', 'KHM', 'Cambodia', array['CAMBODIA','KH','KHM','KINGDOMOFCAMBODIA']),
  ('CM', 'CMR', 'Cameroon', array['CAMEROON','CM','CMR','REPUBLICOFCAMEROON','REPUBLIQUEDUCAMEROUN']),
  ('CA', 'CAN', 'Canada', array['CA','CAN','CANADA']),
  ('CV', 'CPV', 'Cape Verde', array['CAPEVERDE','CPV','CV','REPUBLICADECABOVERDE','REPUBLICOFCABOVERDE']),
  ('BQ', 'BES', 'Caribbean Netherlands', array['BES','BESISLANDS','BONAIRESINTEUSTATIUSANDSABA','BQ','CARIBBEANNETHERLANDS']),
  ('KY', 'CYM', 'Cayman Islands', array['CAYMANISLANDS','CYM','KY']),
  ('CF', 'CAF', 'Central African Republic', array['CAF','CENTRALAFRICANREPUBLIC','CF','REPUBLIQUECENTRAFRICAINE']),
  ('TD', 'TCD', 'Chad', array['CHAD','REPUBLICOFCHAD','REPUBLIQUEDUTCHAD','TCD','TCHAD','TD']),
  ('CL', 'CHL', 'Chile', array['CHILE','CHL','CL','REPUBLICADECHILE','REPUBLICOFCHILE']),
  ('CN', 'CHN', 'China', array['CHINA','CHN','CN','PEOPLESREPUBLICOFCHINA','ZHONGGUO','ZHONGHUA','ZHONGHUARENMINGONGHEGUO']),
  ('CX', 'CXR', 'Christmas Island', array['CHRISTMASISLAND','CX','CXR','TERRITORYOFCHRISTMASISLAND']),
  ('CC', 'CCK', 'Cocos (Keeling) Islands', array['CC','CCK','COCOSISLANDS','COCOSKEELINGISLANDS','KEELINGISLANDS','TERRITORYOFTHECOCOSKEELINGISLANDS']),
  ('CO', 'COL', 'Colombia', array['CO','COL','COLOMBIA','REPUBLICADECOLOMBIA','REPUBLICOFCOLOMBIA']),
  ('KM', 'COM', 'Comoros', array['ALITTIHADALQUMURI','COM','COMOROS','KM','UDZIMAWAKOMORI','UNIONDESCOMORES','UNIONOFTHECOMOROS']),
  ('CK', 'COK', 'Cook Islands', array['CK','COK','COOKISLANDS','KUKIAIRANI']),
  ('CR', 'CRI', 'Costa Rica', array['COSTARICA','CR','CRI','REPUBLICADECOSTARICA','REPUBLICOFCOSTARICA']),
  ('HR', 'HRV', 'Croatia', array['CROATIA','HR','HRV','HRVATSKA','REPUBLICOFCROATIA','REPUBLIKAHRVATSKA']),
  ('CU', 'CUB', 'Cuba', array['CU','CUB','CUBA','REPUBLICADECUBA','REPUBLICOFCUBA']),
  ('CW', 'CUW', 'Curaçao', array['COUNTRYOFCURACAO','CURACAO','CUW','CW','KORSOU','LANDCURACAO','PAISKORSOU']),
  ('CY', 'CYP', 'Cyprus', array['CY','CYP','CYPRUS','KIBRIS','KIBRISCUMHURIYETI','KYPROS','REPUBLICOFCYPRUS']),
  ('CZ', 'CZE', 'Czechia', array['CESKAREPUBLIKA','CESKO','CZ','CZE','CZECHIA','CZECHREPUBLIC']),
  ('DK', 'DNK', 'Denmark', array['DANMARK','DENMARK','DK','DNK','KINGDOMOFDENMARK','KONGERIGETDANMARK']),
  ('DJ', 'DJI', 'Djibouti', array['DJ','DJI','DJIBOUTI','GABUUTI','GABUUTIHUMMUUNO','JABUUTI','JAMHUURIYADDAJABUUTI','REPUBLICOFDJIBOUTI','REPUBLIQUEDEDJIBOUTI']),
  ('DM', 'DMA', 'Dominica', array['COMMONWEALTHOFDOMINICA','DM','DMA','DOMINICA','DOMINIQUE','WAITUKUBULI']),
  ('DO', 'DOM', 'Dominican Republic', array['DO','DOM','DOMINICANREPUBLIC']),
  ('CD', 'COD', 'DR Congo', array['CD','COD','CONGOKINSHASA','CONGOTHEDEMOCRATICREPUBLICOFTHE','DEMOCRATICREPUBLICOFCONGO','DEMOCRATICREPUBLICOFTHECONGO','DRC','DRCONGO']),
  ('EC', 'ECU', 'Ecuador', array['EC','ECU','ECUADOR','REPUBLICADELECUADOR','REPUBLICOFECUADOR']),
  ('EG', 'EGY', 'Egypt', array['ARABREPUBLICOFEGYPT','EG','EGY','EGYPT']),
  ('SV', 'SLV', 'El Salvador', array['ELSALVADOR','REPUBLICADEELSALVADOR','REPUBLICOFELSALVADOR','SLV','SV']),
  ('GQ', 'GNQ', 'Equatorial Guinea', array['EQUATORIALGUINEA','GNQ','GQ','REPUBLICADAGUINEEQUATORIAL','REPUBLICADEGUINEAECUATORIAL','REPUBLICOFEQUATORIALGUINEA','REPUBLIQUEDEGUINEEEQUATORIALE']),
  ('ER', 'ERI', 'Eritrea', array['DAWLATIRITRIYA','ER','ERI','ERITREA','ERTRA','IRITRIYA','STATEOFERITREA']),
  ('EE', 'EST', 'Estonia', array['EE','EESTI','EESTIVABARIIK','EST','ESTONIA','REPUBLICOFESTONIA']),
  ('SZ', 'SWZ', 'Eswatini', array['ESWATINI','KINGDOMOFESWATINI','NGWANE','SWATINI','SWAZILAND','SWZ','SZ','UMBUSOWESWATINI','WESWATINI']),
  ('ET', 'ETH', 'Ethiopia', array['ET','ETH','ETHIOPIA','FEDERALDEMOCRATICREPUBLICOFETHIOPIA','ITYOPPYA']),
  ('FK', 'FLK', 'Falkland Islands', array['FALKLANDISLANDS','FALKLANDISLANDSMALVINAS','FK','FLK','ISLASMALVINAS']),
  ('FO', 'FRO', 'Faroe Islands', array['FAEROEISLANDS','FAEROERNE','FAROEISLANDS','FO','FOROYAR','FRO']),
  ('FJ', 'FJI', 'Fiji', array['FIJI','FIJIGANARAJYA','FJ','FJI','MATANITUKOVITI','REPUBLICOFFIJI','VITI']),
  ('FI', 'FIN', 'Finland', array['FI','FIN','FINLAND','REPUBLICOFFINLAND','REPUBLIKENFINLAND','SUOMENTASAVALTA','SUOMI']),
  ('FR', 'FRA', 'France', array['FR','FRA','FRANCE','FRENCHREPUBLIC','REPUBLIQUEFRANCAISE']),
  ('GF', 'GUF', 'French Guiana', array['FRENCHGUIANA','GF','GUF','GUIANA','GUYANE']),
  ('PF', 'PYF', 'French Polynesia', array['FRENCHPOLYNESIA','PF','POLYNESIEFRANCAISE','PORINETIAFARANI','PYF']),
  ('TF', 'ATF', 'French Southern and Antarctic Lands', array['ATF','FRENCHSOUTHERNANDANTARCTICLANDS','FRENCHSOUTHERNTERRITORIES','TERRITORYOFTHEFRENCHSOUTHERNANDANTARCTICLANDS','TF']),
  ('GA', 'GAB', 'Gabon', array['GA','GAB','GABON','GABONESEREPUBLIC','REPUBLIQUEGABONAISE']),
  ('GM', 'GMB', 'Gambia', array['GAMBIA','GM','GMB','REPUBLICOFTHEGAMBIA']),
  ('GE', 'GEO', 'Georgia', array['GE','GEO','GEORGIA','SAKARTVELO']),
  ('DE', 'DEU', 'Germany', array['BUNDESREPUBLIKDEUTSCHLAND','DE','DEU','FEDERALREPUBLICOFGERMANY','GERMANY']),
  ('GH', 'GHA', 'Ghana', array['GH','GHA','GHANA','REPUBLICOFGHANA']),
  ('GI', 'GIB', 'Gibraltar', array['GI','GIB','GIBRALTAR']),
  ('GR', 'GRC', 'Greece', array['ELLADA','GR','GRC','GREECE','HELLENICREPUBLIC']),
  ('GL', 'GRL', 'Greenland', array['GL','GREENLAND','GRL','GRONLAND']),
  ('GD', 'GRD', 'Grenada', array['GD','GRD','GRENADA']),
  ('GP', 'GLP', 'Guadeloupe', array['GLP','GP','GUADELOUPE','GWADLOUP']),
  ('GU', 'GUM', 'Guam', array['GU','GUAHAN','GUAM','GUM']),
  ('GT', 'GTM', 'Guatemala', array['GT','GTM','GUATEMALA','REPUBLICOFGUATEMALA']),
  ('GG', 'GGY', 'Guernsey', array['BAILIWICKOFGUERNSEY','BAILLIAGEDEGUERNESEY','GG','GGY','GUERNSEY']),
  ('GN', 'GIN', 'Guinea', array['GIN','GN','GUINEA','REPUBLICOFGUINEA','REPUBLIQUEDEGUINEE']),
  ('GW', 'GNB', 'Guinea-Bissau', array['GNB','GUINEABISSAU','GW','REPUBLICADAGUINEBISSAU','REPUBLICOFGUINEABISSAU']),
  ('GY', 'GUY', 'Guyana', array['COOPERATIVEREPUBLICOFGUYANA','GUY','GUYANA','GY']),
  ('HT', 'HTI', 'Haiti', array['HAITI','HT','HTI','REPIBLIKAYITI','REPUBLICOFHAITI','REPUBLIQUEDHAITI']),
  ('HM', 'HMD', 'Heard Island and McDonald Islands', array['HEARDISLANDANDMCDONALDISLANDS','HM','HMD']),
  ('HN', 'HND', 'Honduras', array['HN','HND','HONDURAS','REPUBLICADEHONDURAS','REPUBLICOFHONDURAS']),
  ('HK', 'HKG', 'Hong Kong', array['HK','HKG','HONGKONG','HONGKONGSPECIALADMINISTRATIVEREGIONOFTHEPEOPLESREPUBLICOFCHINA']),
  ('HU', 'HUN', 'Hungary', array['HU','HUN','HUNGARY']),
  ('IS', 'ISL', 'Iceland', array['ICELAND','IS','ISL','ISLAND','LYDVELDIDISLAND','REPUBLICOFICELAND']),
  ('IN', 'IND', 'India', array['BHARAT','BHARATGANRAJYA','IN','IND','INDIA','REPUBLICOFINDIA']),
  ('ID', 'IDN', 'Indonesia', array['ID','IDN','INDONESIA','REPUBLICOFINDONESIA','REPUBLIKINDONESIA']),
  ('IR', 'IRN', 'Iran', array['IR','IRAN','IRANISLAMICREPUBLICOF','IRN','ISLAMICREPUBLICOFIRAN','JOMHURIYEESLAMIYEIRAN']),
  ('IQ', 'IRQ', 'Iraq', array['IQ','IRAQ','IRQ','JUMHURIYYATALIRAQ','REPUBLICOFIRAQ']),
  ('IE', 'IRL', 'Ireland', array['EIRE','IE','IRELAND','IRL','POBLACHTNAHEIREANN','REPUBLICOFIRELAND']),
  ('IM', 'IMN', 'Isle of Man', array['ELLANVANNIN','IM','IMN','ISLEOFMAN','MANN','MANNIN']),
  ('IL', 'ISR', 'Israel', array['IL','ISR','ISRAEL','MEDINATYISRAEL','STATEOFISRAEL']),
  ('IT', 'ITA', 'Italy', array['IT','ITA','ITALIANREPUBLIC','ITALY','REPUBBLICAITALIANA']),
  ('CI', 'CIV', 'Ivory Coast', array['CI','CIV','COTEDIVOIRE','IVORYCOAST','REPUBLICOFCOTEDIVOIRE','REPUBLIQUEDECOTEDIVOIRE']),
  ('JM', 'JAM', 'Jamaica', array['JAM','JAMAICA','JM']),
  ('JP', 'JPN', 'Japan', array['JAPAN','JP','JPN','NIHON','NIPPON']),
  ('JE', 'JEY', 'Jersey', array['BAILIWICKOFJERSEY','BAILLIAGEDEJERRI','BAILLIAGEDEJERSEY','JE','JERSEY','JEY']),
  ('JO', 'JOR', 'Jordan', array['ALMAMLAKAHALURDUNIYAHALHASHIMIYAH','HASHEMITEKINGDOMOFJORDAN','JO','JOR','JORDAN']),
  ('KZ', 'KAZ', 'Kazakhstan', array['KAZ','KAZAKHSTAN','KZ','QAZAQSTAN','QAZAQSTANRESPUBLIKASI','REPUBLICOFKAZAKHSTAN','RESPUBLIKAKAZAKHSTAN']),
  ('KE', 'KEN', 'Kenya', array['JAMHURIYAKENYA','KE','KEN','KENYA','REPUBLICOFKENYA']),
  ('KI', 'KIR', 'Kiribati', array['INDEPENDENTANDSOVEREIGNREPUBLICOFKIRIBATI','KI','KIR','KIRIBATI','REPUBLICOFKIRIBATI','RIBABERIKIKIRIBATI']),
  ('XK', 'UNK', 'Kosovo', array['KOSOVO','REPUBLICOFKOSOVO','UNK','XK']),
  ('KW', 'KWT', 'Kuwait', array['DAWLATALKUWAIT','KUWAIT','KW','KWT','STATEOFKUWAIT']),
  ('KG', 'KGZ', 'Kyrgyzstan', array['KG','KGZ','KYRGYZREPUBLIC','KYRGYZRESPUBLIKASY','KYRGYZSTAN']),
  ('LA', 'LAO', 'Laos', array['LA','LAO','LAOPEOPLESDEMOCRATICREPUBLIC','LAOS','SATHALANALATPAXATHIPATAIPAXAXONLAO']),
  ('LV', 'LVA', 'Latvia', array['LATVIA','LATVIJASREPUBLIKA','LV','LVA','REPUBLICOFLATVIA']),
  ('LB', 'LBN', 'Lebanon', array['ALJUMHURIYAHALLIBNANIYAH','LB','LBN','LEBANESEREPUBLIC','LEBANON']),
  ('LS', 'LSO', 'Lesotho', array['KINGDOMOFLESOTHO','LESOTHO','LS','LSO','MUSOOALESOTHO']),
  ('LR', 'LBR', 'Liberia', array['LBR','LIBERIA','LR','REPUBLICOFLIBERIA']),
  ('LY', 'LBY', 'Libya', array['DAWLATLIBYA','LBY','LIBYA','LY','STATEOFLIBYA']),
  ('LI', 'LIE', 'Liechtenstein', array['FURSTENTUMLIECHTENSTEIN','LI','LIE','LIECHTENSTEIN','PRINCIPALITYOFLIECHTENSTEIN']),
  ('LT', 'LTU', 'Lithuania', array['LIETUVOSRESPUBLIKA','LITHUANIA','LT','LTU','REPUBLICOFLITHUANIA']),
  ('LU', 'LUX', 'Luxembourg', array['GRANDDUCHEDELUXEMBOURG','GRANDDUCHYOFLUXEMBOURG','GROSSHERZOGTUMLUXEMBURG','GROUSSHERZOGTUMLETZEBUERG','LU','LUX','LUXEMBOURG']),
  ('MO', 'MAC', 'Macau', array['MAC','MACAO','MACAOSPECIALADMINISTRATIVEREGIONOFTHEPEOPLESREPUBLICOFCHINA','MACAU','MO','REGIAOADMINISTRATIVAESPECIALDEMACAUDAREPUBLICAPOPULARDACHINA']),
  ('MG', 'MDG', 'Madagascar', array['MADAGASCAR','MDG','MG','REPOBLIKANIMADAGASIKARA','REPUBLICOFMADAGASCAR','REPUBLIQUEDEMADAGASCAR']),
  ('MW', 'MWI', 'Malawi', array['MALAWI','MW','MWI','REPUBLICOFMALAWI']),
  ('MY', 'MYS', 'Malaysia', array['MALAYSIA','MY','MYS']),
  ('MV', 'MDV', 'Maldives', array['DHIVEHIRAAJJEYGEJUMHOORIYYA','MALDIVEISLANDS','MALDIVES','MDV','MV','REPUBLICOFTHEMALDIVES']),
  ('ML', 'MLI', 'Mali', array['MALI','ML','MLI','REPUBLICOFMALI','REPUBLIQUEDUMALI']),
  ('MT', 'MLT', 'Malta', array['MALTA','MLT','MT','REPUBBLIKATAMALTA','REPUBLICOFMALTA']),
  ('MH', 'MHL', 'Marshall Islands', array['AOLEPANAOROKINMAJEL','MARSHALLISLANDS','MH','MHL','REPUBLICOFTHEMARSHALLISLANDS']),
  ('MQ', 'MTQ', 'Martinique', array['MARTINIQUE','MQ','MTQ']),
  ('MR', 'MRT', 'Mauritania', array['ALJUMHURIYYAHALISLAMIYYAHALMURITANIYYAH','ISLAMICREPUBLICOFMAURITANIA','MAURITANIA','MR','MRT']),
  ('MU', 'MUS', 'Mauritius', array['MAURITIUS','MU','MUS','REPUBLICOFMAURITIUS','REPUBLIQUEDEMAURICE']),
  ('YT', 'MYT', 'Mayotte', array['DEPARTEMENTDEMAYOTTE','DEPARTMENTOFMAYOTTE','MAYOTTE','MYT','YT']),
  ('MX', 'MEX', 'Mexico', array['ESTADOSUNIDOSMEXICANOS','MEX','MEXICANOS','MEXICO','MX','UNITEDMEXICANSTATES']),
  ('FM', 'FSM', 'Micronesia', array['FEDERATEDSTATESOFMICRONESIA','FM','FSM','MICRONESIA','MICRONESIAFEDERATEDSTATESOF']),
  ('MD', 'MDA', 'Moldova', array['MD','MDA','MOLDOVA','MOLDOVAREPUBLICOF','REPUBLICAMOLDOVA','REPUBLICOFMOLDOVA']),
  ('MC', 'MCO', 'Monaco', array['MC','MCO','MONACO','PRINCIPALITYOFMONACO','PRINCIPAUTEDEMONACO']),
  ('MN', 'MNG', 'Mongolia', array['MN','MNG','MONGOLIA']),
  ('ME', 'MNE', 'Montenegro', array['CRNAGORA','ME','MNE','MONTENEGRO']),
  ('MS', 'MSR', 'Montserrat', array['MONTSERRAT','MS','MSR']),
  ('MA', 'MAR', 'Morocco', array['ALMAMLAKAHALMAGRIBIYAH','KINGDOMOFMOROCCO','MA','MAR','MOROCCO']),
  ('MZ', 'MOZ', 'Mozambique', array['MOZ','MOZAMBIQUE','MZ','REPUBLICADEMOCAMBIQUE','REPUBLICOFMOZAMBIQUE']),
  ('MM', 'MMR', 'Myanmar', array['BURMA','MM','MMR','MYANMAR','PYIDAUNZUTHANMADAMYAMANAINNGANDAW','REPUBLICOFTHEUNIONOFMYANMAR']),
  ('NA', 'NAM', 'Namibia', array['NA','NAM','NAMIBIA','NAMIBIE','REPUBLICOFNAMIBIA']),
  ('NR', 'NRU', 'Nauru', array['NAOERO','NAURU','NR','NRU','PLEASANTISLAND','REPUBLICOFNAURU','RIPUBLIKNAOERO']),
  ('NP', 'NPL', 'Nepal', array['FEDERALDEMOCRATICREPUBLICOFNEPAL','LOKTANTRIKGANATANTRANEPAL','NEPAL','NP','NPL']),
  ('NL', 'NLD', 'Netherlands', array['HOLLAND','KINGDOMOFTHENETHERLANDS','NEDERLAND','NETHERLANDS','NL','NLD','THENETHERLANDS']),
  ('NC', 'NCL', 'New Caledonia', array['NC','NCL','NEWCALEDONIA']),
  ('NZ', 'NZL', 'New Zealand', array['AOTEAROA','NEWZEALAND','NZ','NZL']),
  ('NI', 'NIC', 'Nicaragua', array['NI','NIC','NICARAGUA','REPUBLICADENICARAGUA','REPUBLICOFNICARAGUA']),
  ('NE', 'NER', 'Niger', array['NE','NER','NIGER','NIJAR','REPUBLICOFNIGER']),
  ('NG', 'NGA', 'Nigeria', array['FEDERALREPUBLICOFNIGERIA','NAIJIRIA','NG','NGA','NIGERIA','NIJERIYA']),
  ('NU', 'NIU', 'Niue', array['NIU','NIUE','NU']),
  ('NF', 'NFK', 'Norfolk Island', array['NF','NFK','NORFOLKISLAND','TERATRIOFNORFKAILEN','TERRITORYOFNORFOLKISLAND']),
  ('KP', 'PRK', 'North Korea', array['CHOSONMINJUJUUIINMINKONGHWAGUK','DEMOCRATICPEOPLESREPUBLICOFKOREA','DPRK','KOREADEMOCRATICPEOPLESREPUBLICOF','KP','NORTHKOREA','PRK']),
  ('MK', 'MKD', 'North Macedonia', array['MACEDONIA','MACEDONIATHEFORMERYUGOSLAVREPUBLICOF','MK','MKD','NORTHMACEDONIA','REPUBLICOFNORTHMACEDONIA','THEFORMERYUGOSLAVREPUBLICOFMACEDONIA']),
  ('MP', 'MNP', 'Northern Mariana Islands', array['COMMONWEALTHOFTHENORTHERNMARIANAISLANDS','MNP','MP','NORTHERNMARIANAISLANDS','SANKATTANSIHANAISLASMARIANAS']),
  ('NO', 'NOR', 'Norway', array['KINGDOMOFNORWAY','KONGERIKETNOREG','KONGERIKETNORGE','NO','NOR','NOREG','NORGE','NORWAY']),
  ('OM', 'OMN', 'Oman', array['OM','OMAN','OMN','SALTANATUMAN','SULTANATEOFOMAN']),
  ('PK', 'PAK', 'Pakistan', array['ISLAMICREPUBLICOFPAKISTAN','ISLAMIJUMHURIYAEHPAKISTAN','PAK','PAKISTAN','PK']),
  ('PW', 'PLW', 'Palau', array['BELUUERABELAU','PALAU','PLW','PW','REPUBLICOFPALAU']),
  ('PS', 'PSE', 'Palestine', array['DAWLATFILASTIN','PALESTINE','PALESTINESTATEOF','PS','PSE','STATEOFPALESTINE']),
  ('PA', 'PAN', 'Panama', array['PA','PAN','PANAMA','REPUBLICADEPANAMA','REPUBLICOFPANAMA']),
  ('PG', 'PNG', 'Papua New Guinea', array['INDEPENDENSTETBILONGPAPUANIUGINI','INDEPENDENTSTATEOFPAPUANEWGUINEA','PAPUANEWGUINEA','PG','PNG']),
  ('PY', 'PRY', 'Paraguay', array['PARAGUAY','PRY','PY','REPUBLICADELPARAGUAY','REPUBLICOFPARAGUAY','TETAPARAGUAI']),
  ('PE', 'PER', 'Peru', array['PE','PER','PERU','REPUBLICADELPERU','REPUBLICOFPERU']),
  ('PH', 'PHL', 'Philippines', array['PH','PHILIPPINES','PHL','REPUBLICOFTHEPHILIPPINES','REPUBLIKANGPILIPINAS']),
  ('PN', 'PCN', 'Pitcairn Islands', array['PCN','PITCAIRN','PITCAIRNGROUPOFISLANDS','PITCAIRNHENDERSONDUCIEANDOENOISLANDS','PITCAIRNISLANDS','PN']),
  ('PL', 'POL', 'Poland', array['PL','POL','POLAND','REPUBLICOFPOLAND','RZECZPOSPOLITAPOLSKA']),
  ('PT', 'PRT', 'Portugal', array['PORTUGAL','PORTUGUESA','PORTUGUESEREPUBLIC','PRT','PT','REPUBLICAPORTUGUESA']),
  ('PR', 'PRI', 'Puerto Rico', array['COMMONWEALTHOFPUERTORICO','ESTADOLIBREASOCIADODEPUERTORICO','PR','PRI','PUERTORICO']),
  ('QA', 'QAT', 'Qatar', array['DAWLATQATAR','QA','QAT','QATAR','STATEOFQATAR']),
  ('CG', 'COG', 'Republic of the Congo', array['CG','COG','CONGO','CONGOBRAZZAVILLE','REPUBLICOFTHECONGO']),
  ('RE', 'REU', 'Réunion', array['RE','REU','REUNION','REUNIONISLAND']),
  ('RO', 'ROU', 'Romania', array['RO','ROMANIA','ROU','ROUMANIA','RUMANIA']),
  ('RU', 'RUS', 'Russia', array['RU','RUS','RUSSIA','RUSSIANFEDERATION']),
  ('RW', 'RWA', 'Rwanda', array['REPUBLICOFRWANDA','REPUBLIQUEDURWANDA','REPUBULIKAYURWANDA','RW','RWA','RWANDA']),
  ('BL', 'BLM', 'Saint Barthélemy', array['BL','BLM','COLLECTIVITEDESAINTBARTHELEMY','COLLECTIVITYOFSAINTBARTHELEMY','SAINTBARTHELEMY','STBARTHELEMY']),
  ('SH', 'SHN', 'Saint Helena, Ascension and Tristan da Cunha', array['SAINTHELENA','SAINTHELENAASCENSIONANDTRISTANDACUNHA','SH','SHN','STHELENAASCENSIONANDTRISTANDACUNHA']),
  ('KN', 'KNA', 'Saint Kitts and Nevis', array['FEDERATIONOFSAINTCHRISTOPHERANDNEVIS','KN','KNA','SAINTKITTSANDNEVIS']),
  ('LC', 'LCA', 'Saint Lucia', array['LC','LCA','SAINTLUCIA']),
  ('MF', 'MAF', 'Saint Martin', array['COLLECTIVITEDESAINTMARTIN','COLLECTIVITYOFSAINTMARTIN','MAF','MF','SAINTMARTIN','SAINTMARTINFRENCHPART']),
  ('PM', 'SPM', 'Saint Pierre and Miquelon', array['COLLECTIVITETERRITORIALEDESAINTPIERREETMIQUELON','PM','SAINTPIERREANDMIQUELON','SPM']),
  ('VC', 'VCT', 'Saint Vincent and the Grenadines', array['SAINTVINCENTANDTHEGRENADINES','VC','VCT']),
  ('WS', 'WSM', 'Samoa', array['INDEPENDENTSTATEOFSAMOA','MALOSAOLOTOTUTOATASIOSAMOA','SAMOA','WS','WSM']),
  ('SM', 'SMR', 'San Marino', array['MOSTSERENEREPUBLICOFSANMARINO','REPUBBLICADISANMARINO','REPUBLICOFSANMARINO','SANMARINO','SM','SMR']),
  ('ST', 'STP', 'São Tomé and Príncipe', array['DEMOCRATICREPUBLICOFSAOTOMEANDPRINCIPE','REPUBLICADEMOCRATICADESAOTOMEEPRINCIPE','SAOTOMEANDPRINCIPE','ST','STP']),
  ('SA', 'SAU', 'Saudi Arabia', array['ALMAMLAKAHALARABIYYAHASSUUDIYYAH','KINGDOMOFSAUDIARABIA','SA','SAU','SAUDI','SAUDIARABIA']),
  ('SN', 'SEN', 'Senegal', array['REPUBLICOFSENEGAL','REPUBLIQUEDUSENEGAL','SEN','SENEGAL','SN']),
  ('RS', 'SRB', 'Serbia', array['REPUBLICOFSERBIA','REPUBLIKASRBIJA','RS','SERBIA','SRB','SRBIJA']),
  ('SC', 'SYC', 'Seychelles', array['REPIBLIKSESEL','REPUBLICOFSEYCHELLES','REPUBLIQUEDESSEYCHELLES','SC','SEYCHELLES','SYC']),
  ('SL', 'SLE', 'Sierra Leone', array['REPUBLICOFSIERRALEONE','SIERRALEONE','SL','SLE']),
  ('SG', 'SGP', 'Singapore', array['REPUBLICOFSINGAPORE','REPUBLIKSINGAPURA','SG','SGP','SINGAPORE','SINGAPURA']),
  ('SX', 'SXM', 'Sint Maarten', array['SINTMAARTEN','SINTMAARTENDUTCHPART','SX','SXM']),
  ('SK', 'SVK', 'Slovakia', array['SK','SLOVAKIA','SLOVAKREPUBLIC','SLOVENSKAREPUBLIKA','SVK']),
  ('SI', 'SVN', 'Slovenia', array['REPUBLICOFSLOVENIA','REPUBLIKASLOVENIJA','SI','SLOVENIA','SVN']),
  ('SB', 'SLB', 'Solomon Islands', array['SB','SLB','SOLOMONISLANDS']),
  ('SO', 'SOM', 'Somalia', array['ASSUMAL','FEDERALREPUBLICOFSOMALIA','JAMHUURIYADDAFEDERAALKASOOMAALIYA','JUMHURIYYATASSUMALALFIDERALIYYA','SO','SOM','SOMALIA']),
  ('ZA', 'ZAF', 'South Africa', array['REPUBLICOFSOUTHAFRICA','RSA','SOUTHAFRICA','SUIDAFRIKA','ZA','ZAF']),
  ('GS', 'SGS', 'South Georgia', array['GS','SGS','SOUTHGEORGIA','SOUTHGEORGIAANDTHESOUTHSANDWICHISLANDS']),
  ('KR', 'KOR', 'South Korea', array['KOR','KOREAREPUBLICOF','KR','REPUBLICOFKOREA','SOUTHKOREA']),
  ('SS', 'SSD', 'South Sudan', array['REPUBLICOFSOUTHSUDAN','SOUTHSUDAN','SS','SSD']),
  ('ES', 'ESP', 'Spain', array['ES','ESP','KINGDOMOFSPAIN','REINODEESPANA','SPAIN']),
  ('LK', 'LKA', 'Sri Lanka', array['DEMOCRATICSOCIALISTREPUBLICOFSRILANKA','ILANKAI','LK','LKA','SRILANKA']),
  ('SD', 'SDN', 'Sudan', array['JUMHURIYATASSUDAN','REPUBLICOFTHESUDAN','SD','SDN','SUDAN']),
  ('SR', 'SUR', 'Suriname', array['REPUBLICOFSURINAME','REPUBLIEKSURINAME','SARNAM','SR','SRANANGRON','SUR','SURINAME']),
  ('SJ', 'SJM', 'Svalbard and Jan Mayen', array['SJ','SJM','SVALBARDANDJANMAYEN','SVALBARDANDJANMAYENISLANDS','SVALBARDOGJANMAYEN']),
  ('SE', 'SWE', 'Sweden', array['KINGDOMOFSWEDEN','KONUNGARIKETSVERIGE','SE','SWE','SWEDEN']),
  ('CH', 'CHE', 'Switzerland', array['CH','CHE','SCHWEIZ','SUISSE','SVIZRA','SVIZZERA','SWISSCONFEDERATION','SWITZERLAND']),
  ('SY', 'SYR', 'Syria', array['ALJUMHURIYAHALARABIYAHASSURIYAH','SY','SYR','SYRIA','SYRIANARABREPUBLIC']),
  ('TW', 'TWN', 'Taiwan', array['CHINESETAIPEI','REPUBLICOFCHINA','REPUBLICOFCHINATAIWAN','TAIWAN','TW','TWN','ZHONGHUAMINGUO']),
  ('TJ', 'TJK', 'Tajikistan', array['CUMHURIYITOCIKISTON','REPUBLICOFTAJIKISTAN','TAJIKISTAN','TJ','TJK','TOCIKISTON']),
  ('TZ', 'TZA', 'Tanzania', array['JAMHURIYAMUUNGANOWATANZANIA','TANZANIA','TANZANIAUNITEDREPUBLICOF','TZ','TZA','UNITEDREPUBLICOFTANZANIA']),
  ('TH', 'THA', 'Thailand', array['KINGDOMOFTHAILAND','PRATHET','RATCHAANACHAKTHAI','TH','THA','THAI','THAILAND']),
  ('TL', 'TLS', 'Timor-Leste', array['DEMOCRATICREPUBLICOFTIMORLESTE','EASTTIMOR','REPUBLICADEMOCRATICADETIMORLESTE','REPUBLIKADEMOKRATIKATIMORLESTE','TIMOR','TIMORLESTE','TIMORLOROSAE','TL','TLS']),
  ('TG', 'TGO', 'Togo', array['REPUBLIQUETOGOLAISE','TG','TGO','TOGO','TOGOLESE','TOGOLESEREPUBLIC']),
  ('TK', 'TKL', 'Tokelau', array['TK','TKL','TOKELAU']),
  ('TO', 'TON', 'Tonga', array['KINGDOMOFTONGA','TO','TON','TONGA']),
  ('TT', 'TTO', 'Trinidad and Tobago', array['REPUBLICOFTRINIDADANDTOBAGO','TRINIDADANDTOBAGO','TT','TTO']),
  ('TN', 'TUN', 'Tunisia', array['ALJUMHURIYYAHATTUNISIYYAH','REPUBLICOFTUNISIA','TN','TUN','TUNISIA','TUNISIANREPUBLIC']),
  ('TR', 'TUR', 'Türkiye', array['REPUBLICOFTURKEY','REPUBLICOFTURKIYE','TR','TUR','TURKIYE','TURKIYECUMHURIYETI']),
  ('TM', 'TKM', 'Turkmenistan', array['TKM','TM','TURKMENISTAN']),
  ('TC', 'TCA', 'Turks and Caicos Islands', array['TC','TCA','TURKSANDCAICOSISLANDS']),
  ('TV', 'TUV', 'Tuvalu', array['TUV','TUVALU','TV']),
  ('UG', 'UGA', 'Uganda', array['JAMHURIYAUGANDA','REPUBLICOFUGANDA','UG','UGA','UGANDA']),
  ('UA', 'UKR', 'Ukraine', array['UA','UKR','UKRAINE','UKRAYINA']),
  ('AE', 'ARE', 'United Arab Emirates', array['AE','ARE','EMIRATES','UAE','UNITEDARABEMIRATES']),
  ('GB', 'GBR', 'United Kingdom', array['GB','GBR','GREATBRITAIN','UK','UNITEDKINGDOM','UNITEDKINGDOMOFGREATBRITAINANDNORTHERNIRELAND']),
  ('US', 'USA', 'United States', array['UNITEDSTATES','UNITEDSTATESOFAMERICA','US','USA']),
  ('UM', 'UMI', 'United States Minor Outlying Islands', array['UM','UMI','UNITEDSTATESMINOROUTLYINGISLANDS']),
  ('VI', 'VIR', 'United States Virgin Islands', array['UNITEDSTATESVIRGINISLANDS','VI','VIR','VIRGINISLANDSOFTHEUNITEDSTATES','VIRGINISLANDSUS']),
  ('UY', 'URY', 'Uruguay', array['ORIENTALREPUBLICOFURUGUAY','REPUBLICAORIENTALDELURUGUAY','URUGUAY','URY','UY']),
  ('UZ', 'UZB', 'Uzbekistan', array['OZBEKISTONRESPUBLIKASI','REPUBLICOFUZBEKISTAN','UZ','UZB','UZBEKISTAN']),
  ('VU', 'VUT', 'Vanuatu', array['REPUBLICOFVANUATU','REPUBLIQUEDEVANUATU','RIPABLIKBLONGVANUATU','VANUATU','VU','VUT']),
  ('VA', 'VAT', 'Vatican City', array['HOLYSEEVATICANCITYSTATE','STATODELLACITTADELVATICANO','VA','VAT','VATICAN','VATICANCITY','VATICANCITYSTATE']),
  ('VE', 'VEN', 'Venezuela', array['BOLIVARIANREPUBLICOFVENEZUELA','REPUBLICABOLIVARIANADEVENEZUELA','VE','VEN','VENEZUELA','VENEZUELABOLIVARIANREPUBLICOF']),
  ('VN', 'VNM', 'Vietnam', array['CONGHOAXAHOICHUNGHIAVIETNAM','SOCIALISTREPUBLICOFVIETNAM','VIETNAM','VN','VNM']),
  ('WF', 'WLF', 'Wallis and Futuna', array['TERRITOIREDESILESWALLISETFUTUNA','TERRITORYOFTHEWALLISANDFUTUNAISLANDS','WALLISANDFUTUNA','WF','WLF']),
  ('EH', 'ESH', 'Western Sahara', array['EH','ESH','SAHRAWIARABDEMOCRATICREPUBLIC','TANEZROFTTUTRIMT','WESTERNSAHARA']),
  ('YE', 'YEM', 'Yemen', array['ALJUMHURIYYAHALYAMANIYYAH','REPUBLICOFYEMEN','YE','YEM','YEMEN','YEMENIREPUBLIC']),
  ('ZM', 'ZMB', 'Zambia', array['REPUBLICOFZAMBIA','ZAMBIA','ZM','ZMB']),
  ('ZW', 'ZWE', 'Zimbabwe', array['REPUBLICOFZIMBABWE','ZIMBABWE','ZW','ZWE']);

-- Language seed GENERATED from iso-639-1@3.1.6 (ISO 639-1) on 2026-07-16 by C:\DMC SOFT\s1-refgen\gen.js.
-- Same normalization/uniqueness rules as the country seed. Do not hand-edit rows.
insert into public.language (code, name, native_name, aliases) values
  ('ab', 'Abkhaz', 'аҧсуа бызшәа', array['AB','ABKHAZ']),
  ('aa', 'Afar', 'Afaraf', array['AA','AFAR','AFARAF']),
  ('af', 'Afrikaans', 'Afrikaans', array['AF','AFRIKAANS']),
  ('ak', 'Akan', 'Akan', array['AK','AKAN']),
  ('sq', 'Albanian', 'Shqip', array['ALBANIAN','SHQIP','SQ']),
  ('am', 'Amharic', 'አማርኛ', array['AM','AMHARIC']),
  ('ar', 'Arabic', 'العربية', array['AR','ARABIC']),
  ('an', 'Aragonese', 'aragonés', array['AN','ARAGONES','ARAGONESE']),
  ('hy', 'Armenian', 'Հայերեն', array['ARMENIAN','HY']),
  ('as', 'Assamese', 'অসমীয়া', array['AS','ASSAMESE']),
  ('av', 'Avaric', 'авар мацӀ', array['AV','AVARIC']),
  ('ae', 'Avestan', 'avesta', array['AE','AVESTA','AVESTAN']),
  ('ay', 'Aymara', 'aymar aru', array['AY','AYMARA','AYMARARU']),
  ('az', 'Azerbaijani', 'azərbaycan dili', array['AZ','AZERBAIJANI','AZERBAYCANDILI']),
  ('bm', 'Bambara', 'bamanankan', array['BAMANANKAN','BAMBARA','BM']),
  ('ba', 'Bashkir', 'башҡорт теле', array['BA','BASHKIR']),
  ('eu', 'Basque', 'euskara', array['BASQUE','EU','EUSKARA']),
  ('be', 'Belarusian', 'беларуская мова', array['BE','BELARUSIAN']),
  ('bn', 'Bengali', 'বাংলা', array['BENGALI','BN']),
  ('bi', 'Bislama', 'Bislama', array['BI','BISLAMA']),
  ('bs', 'Bosnian', 'bosanski jezik', array['BOSANSKIJEZIK','BOSNIAN','BS']),
  ('br', 'Breton', 'brezhoneg', array['BR','BRETON','BREZHONEG']),
  ('bg', 'Bulgarian', 'български език', array['BG','BULGARIAN']),
  ('my', 'Burmese', 'ဗမာစာ', array['BURMESE','MY']),
  ('ca', 'Catalan', 'Català', array['CA','CATALA','CATALAN']),
  ('ch', 'Chamorro', 'Chamoru', array['CH','CHAMORRO','CHAMORU']),
  ('ce', 'Chechen', 'нохчийн мотт', array['CE','CHECHEN']),
  ('ny', 'Chichewa', 'chiCheŵa', array['CHICHEWA','NY']),
  ('zh', 'Chinese', '中文', array['CHINESE','ZH']),
  ('cv', 'Chuvash', 'чӑваш чӗлхи', array['CHUVASH','CV']),
  ('kw', 'Cornish', 'Kernewek', array['CORNISH','KERNEWEK','KW']),
  ('co', 'Corsican', 'corsu', array['CO','CORSICAN','CORSU']),
  ('cr', 'Cree', 'ᓀᐦᐃᔭᐍᐏᐣ', array['CR','CREE']),
  ('hr', 'Croatian', 'Hrvatski', array['CROATIAN','HR','HRVATSKI']),
  ('cs', 'Czech', 'čeština', array['CESTINA','CS','CZECH']),
  ('da', 'Danish', 'Dansk', array['DA','DANISH','DANSK']),
  ('dv', 'Divehi', 'ދިވެހި', array['DIVEHI','DV']),
  ('nl', 'Dutch', 'Nederlands', array['DUTCH','NEDERLANDS','NL']),
  ('dz', 'Dzongkha', 'རྫོང་ཁ', array['DZ','DZONGKHA']),
  ('en', 'English', 'English', array['EN','ENGLISH']),
  ('eo', 'Esperanto', 'Esperanto', array['EO','ESPERANTO']),
  ('et', 'Estonian', 'eesti', array['EESTI','ESTONIAN','ET']),
  ('ee', 'Ewe', 'Eʋegbe', array['EE','EEGBE','EWE']),
  ('fo', 'Faroese', 'Føroyskt', array['FAROESE','FO','FOROYSKT']),
  ('fj', 'Fijian', 'vosa Vakaviti', array['FIJIAN','FJ','VOSAVAKAVITI']),
  ('fi', 'Finnish', 'suomi', array['FI','FINNISH','SUOMI']),
  ('fr', 'French', 'Français', array['FR','FRANCAIS','FRENCH']),
  ('ff', 'Fula', 'Fulfulde', array['FF','FULA','FULFULDE']),
  ('gl', 'Galician', 'galego', array['GALEGO','GALICIAN','GL']),
  ('lg', 'Ganda', 'Luganda', array['GANDA','LG','LUGANDA']),
  ('ka', 'Georgian', 'ქართული', array['GEORGIAN','KA']),
  ('de', 'German', 'Deutsch', array['DE','DEUTSCH','GERMAN']),
  ('el', 'Greek', 'Ελληνικά', array['EL','GREEK']),
  ('gn', 'Guaraní', 'Avañe''ẽ', array['AVANEE','GN','GUARANI']),
  ('gu', 'Gujarati', 'ગુજરાતી', array['GU','GUJARATI']),
  ('ht', 'Haitian', 'Kreyòl ayisyen', array['HAITIAN','HT','KREYOLAYISYEN']),
  ('ha', 'Hausa', 'هَوُسَ', array['HA','HAUSA']),
  ('he', 'Hebrew', 'עברית', array['HE','HEBREW']),
  ('hz', 'Herero', 'Otjiherero', array['HERERO','HZ','OTJIHERERO']),
  ('hi', 'Hindi', 'हिन्दी', array['HI','HINDI']),
  ('ho', 'Hiri Motu', 'Hiri Motu', array['HIRIMOTU','HO']),
  ('hu', 'Hungarian', 'magyar', array['HU','HUNGARIAN','MAGYAR']),
  ('is', 'Icelandic', 'Íslenska', array['ICELANDIC','IS','ISLENSKA']),
  ('io', 'Ido', 'Ido', array['IDO','IO']),
  ('ig', 'Igbo', 'Asụsụ Igbo', array['ASUSUIGBO','IG','IGBO']),
  ('id', 'Indonesian', 'Bahasa Indonesia', array['BAHASAINDONESIA','ID','INDONESIAN']),
  ('ia', 'Interlingua', 'Interlingua', array['IA','INTERLINGUA']),
  ('ie', 'Interlingue', 'Interlingue', array['IE','INTERLINGUE']),
  ('iu', 'Inuktitut', 'ᐃᓄᒃᑎᑐᑦ', array['INUKTITUT','IU']),
  ('ik', 'Inupiaq', 'Iñupiaq', array['IK','INUPIAQ']),
  ('ga', 'Irish', 'Gaeilge', array['GA','GAEILGE','IRISH']),
  ('it', 'Italian', 'Italiano', array['IT','ITALIAN','ITALIANO']),
  ('ja', 'Japanese', '日本語', array['JA','JAPANESE']),
  ('jv', 'Javanese', 'basa Jawa', array['BASAJAWA','JAVANESE','JV']),
  ('kl', 'Kalaallisut', 'kalaallisut', array['KALAALLISUT','KL']),
  ('kn', 'Kannada', 'ಕನ್ನಡ', array['KANNADA','KN']),
  ('kr', 'Kanuri', 'Kanuri', array['KANURI','KR']),
  ('ks', 'Kashmiri', 'कश्मीरी', array['KASHMIRI','KS']),
  ('kk', 'Kazakh', 'қазақ тілі', array['KAZAKH','KK']),
  ('km', 'Khmer', 'ខេមរភាសា', array['KHMER','KM']),
  ('ki', 'Kikuyu', 'Gĩkũyũ', array['GIKUYU','KI','KIKUYU']),
  ('rw', 'Kinyarwanda', 'Ikinyarwanda', array['IKINYARWANDA','KINYARWANDA','RW']),
  ('rn', 'Kirundi', 'Ikirundi', array['IKIRUNDI','KIRUNDI','RN']),
  ('kv', 'Komi', 'коми кыв', array['KOMI','KV']),
  ('kg', 'Kongo', 'Kikongo', array['KG','KIKONGO','KONGO']),
  ('ko', 'Korean', '한국어', array['KO','KOREAN']),
  ('ku', 'Kurdish', 'Kurdî', array['KU','KURDI','KURDISH']),
  ('kj', 'Kwanyama', 'Kuanyama', array['KJ','KUANYAMA','KWANYAMA']),
  ('ky', 'Kyrgyz', 'Кыргызча', array['KY','KYRGYZ']),
  ('lo', 'Lao', 'ພາສາລາວ', array['LAO','LO']),
  ('la', 'Latin', 'latine', array['LA','LATIN','LATINE']),
  ('lv', 'Latvian', 'latviešu valoda', array['LATVIAN','LATVIESUVALODA','LV']),
  ('li', 'Limburgish', 'Limburgs', array['LI','LIMBURGISH','LIMBURGS']),
  ('ln', 'Lingala', 'Lingála', array['LINGALA','LN']),
  ('lt', 'Lithuanian', 'lietuvių kalba', array['LIETUVIUKALBA','LITHUANIAN','LT']),
  ('lu', 'Luba-Katanga', 'Kiluba', array['KILUBA','LU','LUBAKATANGA']),
  ('lb', 'Luxembourgish', 'Lëtzebuergesch', array['LB','LETZEBUERGESCH','LUXEMBOURGISH']),
  ('mk', 'Macedonian', 'македонски јазик', array['MACEDONIAN','MK']),
  ('mg', 'Malagasy', 'fiteny malagasy', array['FITENYMALAGASY','MALAGASY','MG']),
  ('ms', 'Malay', 'Bahasa Melayu', array['BAHASAMELAYU','MALAY','MS']),
  ('ml', 'Malayalam', 'മലയാളം', array['MALAYALAM','ML']),
  ('mt', 'Maltese', 'Malti', array['MALTESE','MALTI','MT']),
  ('gv', 'Manx', 'Gaelg', array['GAELG','GV','MANX']),
  ('mi', 'Māori', 'te reo Māori', array['MAORI','MI','TEREOMAORI']),
  ('mr', 'Marathi', 'मराठी', array['MARATHI','MR']),
  ('mh', 'Marshallese', 'Kajin M̧ajeļ', array['KAJINMAJEL','MARSHALLESE','MH']),
  ('mn', 'Mongolian', 'Монгол хэл', array['MN','MONGOLIAN']),
  ('na', 'Nauru', 'Dorerin Naoero', array['DORERINNAOERO','NA','NAURU']),
  ('nv', 'Navajo', 'Diné bizaad', array['DINEBIZAAD','NAVAJO','NV']),
  ('ng', 'Ndonga', 'Owambo', array['NDONGA','NG','OWAMBO']),
  ('ne', 'Nepali', 'नेपाली', array['NE','NEPALI']),
  ('nd', 'Northern Ndebele', 'isiNdebele', array['ND','NORTHERNNDEBELE']),
  ('se', 'Northern Sami', 'Davvisámegiella', array['DAVVISAMEGIELLA','NORTHERNSAMI','SE']),
  ('no', 'Norwegian', 'Norsk', array['NO','NORSK','NORWEGIAN']),
  ('nb', 'Norwegian Bokmål', 'Norsk bokmål', array['NB','NORSKBOKMAL','NORWEGIANBOKMAL']),
  ('nn', 'Norwegian Nynorsk', 'Norsk nynorsk', array['NN','NORSKNYNORSK','NORWEGIANNYNORSK']),
  ('ii', 'Nuosu', 'ꆈꌠ꒿ Nuosuhxop', array['II','NUOSU','NUOSUHXOP']),
  ('oc', 'Occitan', 'occitan', array['OC','OCCITAN']),
  ('oj', 'Ojibwe', 'ᐊᓂᔑᓈᐯᒧᐎᓐ', array['OJ','OJIBWE']),
  ('cu', 'Old Church Slavonic', 'ѩзыкъ словѣньскъ', array['CU','OLDCHURCHSLAVONIC']),
  ('or', 'Oriya', 'ଓଡ଼ିଆ', array['OR','ORIYA']),
  ('om', 'Oromo', 'Afaan Oromoo', array['AFAANOROMOO','OM','OROMO']),
  ('os', 'Ossetian', 'ирон æвзаг', array['OS','OSSETIAN']),
  ('pi', 'Pāli', 'पाऴि', array['PALI','PI']),
  ('pa', 'Panjabi', 'ਪੰਜਾਬੀ', array['PA','PANJABI']),
  ('ps', 'Pashto', 'پښتو', array['PASHTO','PS']),
  ('fa', 'Persian', 'فارسی', array['FA','PERSIAN']),
  ('pl', 'Polish', 'Polski', array['PL','POLISH','POLSKI']),
  ('pt', 'Portuguese', 'Português', array['PORTUGUES','PORTUGUESE','PT']),
  ('qu', 'Quechua', 'Runa Simi', array['QU','QUECHUA','RUNASIMI']),
  ('ro', 'Romanian', 'Română', array['RO','ROMANA','ROMANIAN']),
  ('rm', 'Romansh', 'rumantsch grischun', array['RM','ROMANSH','RUMANTSCHGRISCHUN']),
  ('ru', 'Russian', 'Русский', array['RU','RUSSIAN']),
  ('sm', 'Samoan', 'gagana fa''a Samoa', array['GAGANAFAASAMOA','SAMOAN','SM']),
  ('sg', 'Sango', 'yângâ tî sängö', array['SANGO','SG','YANGATISANGO']),
  ('sa', 'Sanskrit', 'संस्कृतम्', array['SA','SANSKRIT']),
  ('sc', 'Sardinian', 'sardu', array['SARDINIAN','SARDU','SC']),
  ('gd', 'Scottish Gaelic', 'Gàidhlig', array['GAIDHLIG','GD','SCOTTISHGAELIC']),
  ('sr', 'Serbian', 'српски језик', array['SERBIAN','SR']),
  ('sn', 'Shona', 'chiShona', array['CHISHONA','SHONA','SN']),
  ('sd', 'Sindhi', 'सिन्धी', array['SD','SINDHI']),
  ('si', 'Sinhala', 'සිංහල', array['SI','SINHALA']),
  ('sk', 'Slovak', 'slovenčtina', array['SK','SLOVAK','SLOVENCTINA']),
  ('sl', 'Slovenian', 'slovenščina', array['SL','SLOVENIAN','SLOVENSCINA']),
  ('so', 'Somali', 'Soomaaliga', array['SO','SOMALI','SOOMAALIGA']),
  ('nr', 'Southern Ndebele', 'isiNdebele', array['NR','SOUTHERNNDEBELE']),
  ('st', 'Southern Sotho', 'Sesotho', array['SESOTHO','SOUTHERNSOTHO','ST']),
  ('es', 'Spanish', 'Español', array['ES','ESPANOL','SPANISH']),
  ('su', 'Sundanese', 'Basa Sunda', array['BASASUNDA','SU','SUNDANESE']),
  ('sw', 'Swahili', 'Kiswahili', array['KISWAHILI','SW','SWAHILI']),
  ('ss', 'Swati', 'SiSwati', array['SISWATI','SS','SWATI']),
  ('sv', 'Swedish', 'Svenska', array['SV','SVENSKA','SWEDISH']),
  ('tl', 'Tagalog', 'Wikang Tagalog', array['TAGALOG','TL','WIKANGTAGALOG']),
  ('ty', 'Tahitian', 'Reo Tahiti', array['REOTAHITI','TAHITIAN','TY']),
  ('tg', 'Tajik', 'тоҷикӣ', array['TAJIK','TG']),
  ('ta', 'Tamil', 'தமிழ்', array['TA','TAMIL']),
  ('tt', 'Tatar', 'татар теле', array['TATAR','TT']),
  ('te', 'Telugu', 'తెలుగు', array['TE','TELUGU']),
  ('th', 'Thai', 'ไทย', array['TH','THAI']),
  ('bo', 'Tibetan', 'བོད་ཡིག', array['BO','TIBETAN']),
  ('ti', 'Tigrinya', 'ትግርኛ', array['TI','TIGRINYA']),
  ('to', 'Tonga', 'faka Tonga', array['FAKATONGA','TO','TONGA']),
  ('ts', 'Tsonga', 'Xitsonga', array['TS','TSONGA','XITSONGA']),
  ('tn', 'Tswana', 'Setswana', array['SETSWANA','TN','TSWANA']),
  ('tr', 'Turkish', 'Türkçe', array['TR','TURKCE','TURKISH']),
  ('tk', 'Turkmen', 'Türkmençe', array['TK','TURKMEN','TURKMENCE']),
  ('tw', 'Twi', 'Twi', array['TW','TWI']),
  ('uk', 'Ukrainian', 'Українська', array['UK','UKRAINIAN']),
  ('ur', 'Urdu', 'اردو', array['UR','URDU']),
  ('ug', 'Uyghur', 'ئۇيغۇرچە‎', array['UG','UYGHUR']),
  ('uz', 'Uzbek', 'Ўзбек', array['UZ','UZBEK']),
  ('ve', 'Venda', 'Tshivenḓa', array['TSHIVENDA','VE','VENDA']),
  ('vi', 'Vietnamese', 'Tiếng Việt', array['TIENGVIET','VI','VIETNAMESE']),
  ('vo', 'Volapük', 'Volapük', array['VO','VOLAPUK']),
  ('wa', 'Walloon', 'walon', array['WA','WALLOON','WALON']),
  ('cy', 'Welsh', 'Cymraeg', array['CY','CYMRAEG','WELSH']),
  ('fy', 'Western Frisian', 'Frysk', array['FRYSK','FY','WESTERNFRISIAN']),
  ('wo', 'Wolof', 'Wollof', array['WO','WOLLOF','WOLOF']),
  ('xh', 'Xhosa', 'isiXhosa', array['ISIXHOSA','XH','XHOSA']),
  ('yi', 'Yiddish', 'ייִדיש', array['YI','YIDDISH']),
  ('yo', 'Yoruba', 'Yorùbá', array['YO','YORUBA']),
  ('za', 'Zhuang', 'Saɯ cueŋƅ', array['SACUE','ZA','ZHUANG']),
  ('zu', 'Zulu', 'isiZulu', array['ISIZULU','ZU','ZULU']);


-- ─────────────── 3. Tenant city catalogue (approved-only) + requests ───────────────
create table if not exists public.city (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references public.tenant(id) on delete cascade,
  country_code      text not null references public.country(code),
  name              text not null check (length(btrim(name)) between 1 and 120),
  name_normalized   text generated always as (private.geo_normalize(name)) stored,
  source_request_id uuid,                                      -- request that created it (if any)
  created_at        timestamptz not null default now(),
  created_by        uuid references auth.users(id),
  unique (tenant_id, country_code, name_normalized),
  unique (tenant_id, id, country_code)                         -- target of the tenant-bound partner FK
);

create table if not exists public.city_request (
  id                        uuid primary key default gen_random_uuid(),
  tenant_id                 uuid not null references public.tenant(id) on delete cascade,
  office_id                 uuid not null references public.office(id),
  partner_id                uuid references public.partner(id) on delete set null,
  country_code              text not null references public.country(code),
  requested_name            text not null check (length(btrim(requested_name)) between 1 and 120),
  requested_name_normalized text generated always as (private.geo_normalize(requested_name)) stored,
  status                    text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by              uuid not null references auth.users(id),
  reviewed_by               uuid references auth.users(id),
  reviewed_at               timestamptz,
  -- a stored reason is ALWAYS trimmed, non-empty and 1..300 chars (owner contract);
  -- NULL is legal only while the row is not rejected (see the shape CHECK below)
  rejection_reason          text check (rejection_reason is null
                                        or (rejection_reason = btrim(rejection_reason)
                                            and length(rejection_reason) between 1 and 300)),
  approved_city_id          uuid references public.city(id),
  created_at                timestamptz not null default now(),
  -- durable row-shape contract (protects direct/internal writes even though the table
  -- is RPC-only): pending/approved carry NO rejection reason; a rejected row REQUIRES
  -- a meaningful reason (non-null; the column CHECK above already guarantees trimmed
  -- non-empty 1..300).
  constraint city_request_shape_chk check (
    case status
      when 'pending'  then reviewed_by is null     and reviewed_at is null     and approved_city_id is null     and rejection_reason is null
      when 'approved' then reviewed_by is not null and reviewed_at is not null and approved_city_id is not null and rejection_reason is null
      else                 reviewed_by is not null and reviewed_at is not null and approved_city_id is null     and rejection_reason is not null
    end)
);
-- one pending request per tenant+country+normalized name (duplicates surface as 23505)
create unique index if not exists city_request_pending_uniq
  on public.city_request (tenant_id, country_code, requested_name_normalized) where status = 'pending';
create index if not exists city_request_office_idx on public.city_request (tenant_id, office_id, status);
create index if not exists city_tenant_idx on public.city (tenant_id, country_code);


-- ─────────────── 4. Partner-language junction + migration-review evidence ───────────────
create table if not exists public.partner_language (
  tenant_id     uuid not null references public.tenant(id) on delete cascade,
  partner_id    uuid not null references public.partner(id) on delete cascade,
  language_code text not null references public.language(code),
  created_at    timestamptz not null default now(),
  primary key (partner_id, language_code)
);

create table if not exists public.partner_migration_review (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenant(id) on delete cascade,
  partner_id     uuid not null references public.partner(id) on delete cascade,
  field          text not null check (field in ('country','languages','source_markets','payment_terms')),
  legacy_value   text not null,
  classification text not null check (classification in ('mapped','preserved','ambiguous','unmapped')),
  created_at     timestamptz not null default now()
);
create index if not exists partner_migration_review_idx on public.partner_migration_review (partner_id, field);

alter table public.partner_language         enable row level security;
alter table public.partner_migration_review enable row level security;
alter table public.city                     enable row level security;
alter table public.city_request             enable row level security;

-- junction/evidence visibility mirrors partner_select (0010 posture, deliberately unchanged)
create policy partner_language_select on public.partner_language for select
  using (tenant_id = private.auth_tenant_id()
         and exists (select 1 from public.partner p where p.id = partner_id
                     and (p.office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance'))));
create policy partner_migration_review_select on public.partner_migration_review for select
  using (tenant_id = private.auth_tenant_id()
         and exists (select 1 from public.partner p where p.id = partner_id
                     and (p.office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance'))));
-- NO client write policies on either: junction writes go through set_partner_languages;
-- review rows are insert-only migration evidence.

-- canonical cities are tenant-shared reference rows; requests are visible to the requester
-- and to anyone who can see the request's office. The ENTIRE city_request lifecycle is
-- RPC-only (FINAL discovery, Blocker A): NO client INSERT/UPDATE/DELETE policies exist —
-- creation goes through public.request_city, state changes through approve/reject RPCs,
-- so tenant/office/requester/status/normalized-name can never be client-supplied.
create policy city_select on public.city for select
  using (tenant_id = private.auth_tenant_id());
create policy city_request_select on public.city_request for select
  using (tenant_id = private.auth_tenant_id()
         and (requested_by = auth.uid() or private.auth_can_see_office(office_id) is true));


-- ─────────────── 5. Tenant/office integrity guard for requests (defense vs raw PostgREST) ───────────────
create or replace function private.city_request_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if (select o.tenant_id from public.office o where o.id = new.office_id) is distinct from new.tenant_id then
    raise exception 'CITY_REQUEST_OFFICE_CROSS_TENANT' using errcode = 'check_violation';
  end if;
  if new.partner_id is not null
     and (select p.tenant_id from public.partner p where p.id = new.partner_id) is distinct from new.tenant_id then
    raise exception 'CITY_REQUEST_PARTNER_CROSS_TENANT' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists city_request_guard on public.city_request;
create trigger city_request_guard
  before insert or update of office_id, partner_id, tenant_id on public.city_request
  for each row execute function private.city_request_guard();

-- ─────────────── 6. Partner geography columns (tenant-bound composite FK) ───────────────
alter table public.partner
  add column if not exists country_code text references public.country(code),
  add column if not exists city_id uuid;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'partner_city_country_fk') then
    alter table public.partner add constraint partner_city_country_fk
      foreign key (tenant_id, city_id, country_code)
      references public.city (tenant_id, id, country_code);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'partner_city_requires_country') then
    alter table public.partner add constraint partner_city_requires_country
      check (city_id is null or country_code is not null);
  end if;
end $$;
create index if not exists partner_country_idx on public.partner (tenant_id, country_code);


-- ─────────────── 7. Deterministic legacy backfill + evidence, then drop old columns ───────────────
-- 7a. defensive: the seed guarantees globally-unique aliases; fail loudly if that ever broke.
do $$
declare v int;
begin
  select count(*) into v from (
    select a.alias from public.country c cross join lateral unnest(c.aliases) as a(alias)
    group by a.alias having count(distinct c.code) > 1) d;
  if v > 0 then raise exception 'S1 SEED INTEGRITY: % ambiguous country aliases', v; end if;
  select count(*) into v from (
    select a.alias from public.language l cross join lateral unnest(l.aliases) as a(alias)
    group by a.alias having count(distinct l.code) > 1) d;
  if v > 0 then raise exception 'S1 SEED INTEGRITY: % ambiguous language aliases', v; end if;
end $$;

-- 7b. Country: exact normalized alias/name/code match only; everything else -> manual review.
update public.partner p
set country_code = c.code
from public.country c
where p.country is not null and btrim(p.country) <> ''
  and private.geo_normalize(p.country) = any (c.aliases);

insert into public.partner_migration_review (tenant_id, partner_id, field, legacy_value, classification)
select p.tenant_id, p.id, 'country', p.country,
       case when p.country_code is not null then 'mapped' else 'ambiguous' end
from public.partner p
where p.country is not null and btrim(p.country) <> '';

-- 7c. Languages: split legacy free text on , ; / and exact-match each token; unmatched
-- tokens become individual review rows; the full original string is always preserved.
insert into public.partner_language (tenant_id, partner_id, language_code)
select distinct p.tenant_id, p.id, l.code
from public.partner p
cross join lateral regexp_split_to_table(p.languages, '[,;/]+') as t(token)
join public.language l on private.geo_normalize(t.token) = any (l.aliases)
where p.languages is not null and btrim(p.languages) <> '' and btrim(t.token) <> ''
on conflict do nothing;

insert into public.partner_migration_review (tenant_id, partner_id, field, legacy_value, classification)
select p.tenant_id, p.id, 'languages', p.languages, 'preserved'
from public.partner p
where p.languages is not null and btrim(p.languages) <> '';

insert into public.partner_migration_review (tenant_id, partner_id, field, legacy_value, classification)
select distinct p.tenant_id, p.id, 'languages', btrim(t.token), 'ambiguous'
from public.partner p
cross join lateral regexp_split_to_table(p.languages, '[,;/]+') as t(token)
where p.languages is not null and btrim(p.languages) <> '' and btrim(t.token) <> ''
  and not exists (select 1 from public.language l where private.geo_normalize(t.token) = any (l.aliases));

-- 7d. Source market: preserve values as evidence, then REMOVE the field (LEG-001).
insert into public.partner_migration_review (tenant_id, partner_id, field, legacy_value, classification)
select p.tenant_id, p.id, 'source_markets', p.source_markets, 'preserved'
from public.partner p
where p.source_markets is not null and btrim(p.source_markets) <> '';

-- 7e. Drop the retired free-text columns (originals live in partner_migration_review).
alter table public.partner drop column if exists country;
alter table public.partner drop column if exists languages;
alter table public.partner drop column if exists source_markets;


-- request_city — the ONLY way to create a city request (FINAL Blocker A). The client
-- supplies exactly (partner_id, country_code, requested_name); actor/tenant/office/
-- status/normalized-name/reviewer fields are derived internally and can never be spoofed.
-- Strict Country rules (FINAL §2): the Partner must already HAVE a saved Country and the
-- requested Country must equal it exactly — the RPC never establishes Country implicitly.
create or replace function public.request_city(p_partner_id uuid, p_country_code text, p_name text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  prt record; v_name text; v_norm text; v_cc text; v_city uuid; v_req uuid;
begin
  if auth.uid() is null then
    raise exception 'CITY_REQUEST_FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  select id, tenant_id, office_id, country_code into prt
    from public.partner where id = p_partner_id for share;
  if not found or prt.tenant_id is distinct from private.auth_tenant_id() then
    raise exception 'PARTNER_NOT_FOUND' using errcode = 'no_data_found';
  end if;
  -- partner visibility mirror of the 0010 partner_select posture
  if not (prt.office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')) then
    raise exception 'CITY_REQUEST_FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  if prt.country_code is null then
    raise exception 'PARTNER_COUNTRY_REQUIRED' using errcode = 'check_violation';
  end if;
  v_cc := upper(btrim(coalesce(p_country_code, '')));
  if v_cc is distinct from prt.country_code then
    raise exception 'CITY_REQUEST_COUNTRY_MISMATCH' using errcode = 'check_violation';
  end if;
  v_name := btrim(coalesce(p_name, ''));
  v_norm := private.geo_normalize(v_name);
  if v_name = '' or length(v_name) > 120 or v_norm = '' then
    raise exception 'CITY_REQUEST_NAME_INVALID' using errcode = 'check_violation';
  end if;
  select id into v_city from public.city
   where tenant_id = prt.tenant_id and country_code = v_cc and name_normalized = v_norm;
  if v_city is not null then
    return jsonb_build_object('kind', 'exists', 'city_id', v_city);
  end if;
  select id into v_req from public.city_request
   where tenant_id = prt.tenant_id and country_code = v_cc
     and requested_name_normalized = v_norm and status = 'pending';
  if v_req is not null then
    return jsonb_build_object('kind', 'already_pending', 'request_id', v_req);
  end if;
  insert into public.city_request (tenant_id, office_id, partner_id, country_code, requested_name, requested_by)
  values (prt.tenant_id, prt.office_id, prt.id, v_cc, v_name, auth.uid())
  returning id into v_req;
  return jsonb_build_object('kind', 'requested', 'request_id', v_req);
end $$;


-- ─────────────── 8. Approval / rejection / language-replacement RPCs ───────────────
-- SECURITY DEFINER + pinned search_path (0064/0065/0068 pattern). Role and tenant are
-- resolved via auth.uid() -> profile, NEVER from client arguments. Cross-tenant requests
-- read as NOT_FOUND (existence hidden). auth.uid() NULL (pure server/migration context)
-- is NOT allowed to approve/reject/replace: these are actor-attributed actions.

create or replace function public.approve_city_request(p_request_id uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare req record; v_city uuid; v_role text;
begin
  select * into req from public.city_request where id = p_request_id for update;
  if not found or req.tenant_id is distinct from private.auth_tenant_id() then
    raise exception 'CITY_REQUEST_NOT_FOUND' using errcode = 'no_data_found';
  end if;
  v_role := private.auth_role();
  if auth.uid() is null
     or not (v_role = 'admin' or (v_role = 'master' and private.auth_can_manage_office(req.office_id) is true)) then
    raise exception 'CITY_APPROVAL_FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  if req.status <> 'pending' then
    raise exception 'CITY_REQUEST_NOT_PENDING' using errcode = 'check_violation';
  end if;
  select id into v_city from public.city
   where tenant_id = req.tenant_id and country_code = req.country_code
     and name_normalized = req.requested_name_normalized;
  if v_city is null then
    insert into public.city (tenant_id, country_code, name, source_request_id, created_by)
    values (req.tenant_id, req.country_code, btrim(req.requested_name), req.id, auth.uid())
    returning id into v_city;
  end if;
  update public.city_request
     set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), approved_city_id = v_city
   where id = req.id;
  return v_city;
end $$;

create or replace function public.reject_city_request(p_request_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare req record; v_role text; v_reason text;
begin
  select * into req from public.city_request where id = p_request_id for update;
  if not found or req.tenant_id is distinct from private.auth_tenant_id() then
    raise exception 'CITY_REQUEST_NOT_FOUND' using errcode = 'no_data_found';
  end if;
  v_role := private.auth_role();
  if auth.uid() is null
     or not (v_role = 'admin' or (v_role = 'master' and private.auth_can_manage_office(req.office_id) is true)) then
    raise exception 'CITY_APPROVAL_FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  if req.status <> 'pending' then
    raise exception 'CITY_REQUEST_NOT_PENDING' using errcode = 'check_violation';
  end if;
  -- owner contract: a rejection ALWAYS carries a meaningful reason. Validate BEFORE the
  -- state transition; never truncate silently. The durable CHECKs on city_request
  -- (trimmed non-empty 1..300 + rejected-shape) back this up for any internal writer.
  v_reason := btrim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'CITY_REJECTION_REASON_REQUIRED' using errcode = 'check_violation';
  end if;
  if length(v_reason) > 300 then
    raise exception 'CITY_REJECTION_REASON_TOO_LONG' using errcode = 'check_violation';
  end if;
  update public.city_request
     set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(),
         rejection_reason = v_reason
   where id = req.id;
end $$;


create or replace function public.set_partner_languages(p_partner_id uuid, p_codes text[])
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  prt record; v_new text[]; v_old text[]; v_bad text[];
begin
  -- actor required FIRST (uniform with request_city): NULL uid can never probe row existence
  if auth.uid() is null then
    raise exception 'PARTNER_LANGUAGES_FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  select id, tenant_id, office_id into prt from public.partner where id = p_partner_id for update;
  if not found or prt.tenant_id is distinct from private.auth_tenant_id() then
    raise exception 'PARTNER_NOT_FOUND' using errcode = 'no_data_found';
  end if;
  -- mirror of the 0010 partner_write posture (own office OR admin/master)
  if not (prt.office_id = private.auth_office_id() or private.auth_role() in ('admin','master')) then
    raise exception 'PARTNER_LANGUAGES_FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  -- canonical ISO codes are lowercase: fold case/whitespace BEFORE dedupe so 'EN ' and 'en'
  -- can never produce duplicates; unknown codes are still rejected loudly below.
  select coalesce(array_agg(distinct lower(btrim(c)) order by lower(btrim(c))), '{}') into v_new
    from unnest(coalesce(p_codes, '{}')) as t(c) where btrim(c) <> '';
  if coalesce(array_length(v_new, 1), 0) > 50 then
    raise exception 'PARTNER_LANGUAGES_TOO_MANY' using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(c order by c), '{}') into v_bad
    from unnest(v_new) as t(c)
    where not exists (select 1 from public.language l where l.code = t.c and l.active);
  if coalesce(array_length(v_bad, 1), 0) > 0 then
    raise exception 'UNKNOWN_LANGUAGE_CODE: %', array_to_string(v_bad, ',') using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(language_code order by language_code), '{}') into v_old
    from public.partner_language where partner_id = prt.id;
  if v_old = v_new then return; end if;   -- no-op: no writes, no audit noise
  delete from public.partner_language where partner_id = prt.id;
  insert into public.partner_language (tenant_id, partner_id, language_code)
    select prt.tenant_id, prt.id, c from unnest(v_new) as t(c);
  -- exactly ONE allowlist event (FINAL §6): sorted old/new code arrays, audit_event key,
  -- everything else (actor/action/row/created_at) lives in audit_log's own columns.
  insert into public.audit_log (tenant_id, actor, table_name, row_id, action, before_json, after_json)
  values (prt.tenant_id, auth.uid(), 'partner_language', prt.id, 'UPDATE', null,
          jsonb_build_object('audit_event', 'partner_languages_changed',
                             'tenant_id', prt.tenant_id, 'office_id', prt.office_id,
                             'old_language_codes', to_jsonb(v_old), 'new_language_codes', to_jsonb(v_new)));
end $$;


-- ─────────────── 8. DB Country transition guard (FINAL §2 — created AFTER the backfill,
-- so only the 0069 backfill statements above ever bypass it; NO auth.uid() escape: this is
-- shape/transition integrity for every writer, trusted paths included) ───────────────
create or replace function private.partner_geography_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    if new.country_code is null then
      raise exception 'PARTNER_COUNTRY_REQUIRED' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  -- UPDATE: byte-equivalent geography tuple → grandfathered rows stay editable for
  -- unrelated fields (echoed unchanged SET-lists included). Any real geography change
  -- must land in a canonical state: Country present (pair/tenant validity is enforced
  -- declaratively by the composite FK + partner_city_requires_country CHECK). The DB
  -- never silently clears City — the UI submits new Country + city_id=NULL explicitly
  -- after the user confirms.
  if (new.country_code, new.city_id) is not distinct from (old.country_code, old.city_id) then
    return new;
  end if;
  if new.country_code is null then
    raise exception 'PARTNER_COUNTRY_REQUIRED' using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists partner_geography_guard on public.partner;
create trigger partner_geography_guard
  before insert or update of country_code, city_id on public.partner
  for each row execute function private.partner_geography_guard();

-- ─────────────── 9. Independently safe Partner audit architecture (FINAL §3) ───────────────
-- 9a. Narrow the S3 audit_partner trigger to REAL tier changes only. The 0068 file and the
-- private.partner_audit_capture() function are untouched — only the trigger definition is
-- replaced (this is the 0070-free, State-A-safe form: no pax_tiers_changed=false noise on
-- unrelated/geography updates, none even when an unchanged default_pax_tiers is echoed in
-- a SET list). S3 INSERT/DELETE rows are superseded by the S1 lifecycle events below,
-- which carry pax_tiers_origin/pax_tiers_rows so the 0068 security goal is preserved.
drop trigger if exists audit_partner on public.partner;
create trigger audit_partner
  after update of default_pax_tiers on public.partner
  for each row
  when (old.default_pax_tiers is distinct from new.default_pax_tiers)
  execute function private.partner_audit_capture();

-- 9b. S1 capture v1 — lifecycle + geography events with exact allowlist payloads.
-- Lifecycle payloads reuse private.partner_audit_redact (0068): exactly tenant_id,
-- office_id, pax_tiers_origin, pax_tiers_rows — plus the audit_event discriminator.
-- Geography payload: audit_event, tenant_id, office_id, old/new country + city keys.
-- 0070 will replace this function with a strict superset (payment/profile events);
-- the State-A behavior below stays valid on its own if 0070 is delayed.
create or replace function private.partner_s1_audit_capture()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_reason text;
begin
  v_reason := nullif(current_setting('audit.reason', true), '');
  if tg_op = 'INSERT' then
    insert into public.audit_log (tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
    values (new.tenant_id, auth.uid(), tg_table_name, new.id, tg_op, null,
            private.partner_audit_redact(to_jsonb(new)) || jsonb_build_object('audit_event', 'partner_created'),
            v_reason);
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.audit_log (tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
    values (old.tenant_id, auth.uid(), tg_table_name, old.id, tg_op,
            private.partner_audit_redact(to_jsonb(old)) || jsonb_build_object('audit_event', 'partner_deleted'),
            null, v_reason);
    return old;
  end if;
  -- UPDATE: fire only on a REAL geography change (UPDATE OF alone also fires on echoed
  -- unchanged SET entries — the diff check keeps the matrix deterministic).
  if (new.country_code, new.city_id) is not distinct from (old.country_code, old.city_id) then
    return new;
  end if;
  insert into public.audit_log (tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
  values (new.tenant_id, auth.uid(), tg_table_name, new.id, tg_op, null,
          jsonb_build_object('audit_event', 'partner_geography_changed',
                             'tenant_id', new.tenant_id, 'office_id', new.office_id,
                             'old_country_code', old.country_code, 'new_country_code', new.country_code,
                             'old_city_id', old.city_id, 'new_city_id', new.city_id),
          v_reason);
  return new;
end $$;

drop trigger if exists audit_partner_s1_geo on public.partner;
drop trigger if exists audit_partner_s1 on public.partner;
create trigger audit_partner_s1
  after insert or delete or update of country_code, city_id on public.partner
  for each row execute function private.partner_s1_audit_capture();


-- City-request lifecycle: exact keys + audit_event discriminator (FINAL §6). Request id /
-- actor / action / created_at live in audit_log columns and are not duplicated.
create or replace function private.city_request_audit_redact(v_row jsonb)
returns jsonb language sql immutable set search_path to 'public' as $$
  select jsonb_build_object(
    'tenant_id',                 v_row -> 'tenant_id',
    'office_id',                 v_row -> 'office_id',
    'country_code',              v_row -> 'country_code',
    'requested_name_normalized', v_row -> 'requested_name_normalized',
    'status',                    v_row -> 'status',
    'approved_city_id',          v_row -> 'approved_city_id',
    'rejection_reason',          v_row -> 'rejection_reason');
$$;

create or replace function private.city_request_audit_capture()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_before jsonb; v_after jsonb; v_event jsonb;
begin
  v_event := jsonb_build_object('audit_event',
    case when tg_op = 'INSERT' then 'city_request_created'
         when new.status = 'approved' then 'city_request_approved'
         when new.status = 'rejected' then 'city_request_rejected'
         else 'city_request_updated' end);   -- unreachable via RPCs; kept total for safety
  if tg_op = 'UPDATE' then
    v_before := private.city_request_audit_redact(to_jsonb(old));
    v_after  := private.city_request_audit_redact(to_jsonb(new));
    if v_before = v_after then return new; end if;
    v_before := v_before || v_event;
    v_after  := v_after  || v_event;
  else
    v_before := null;
    v_after  := private.city_request_audit_redact(to_jsonb(new)) || v_event;
  end if;
  insert into public.audit_log (tenant_id, actor, table_name, row_id, action, before_json, after_json)
  values (new.tenant_id, auth.uid(), tg_table_name, new.id, tg_op, v_before, v_after);
  return new;
end $$;

drop trigger if exists audit_city_request on public.city_request;
create trigger audit_city_request
  after insert or update on public.city_request
  for each row execute function private.city_request_audit_capture();

-- Canonical city creation (link events are visible via the request row's approved_city_id).
create or replace function private.city_audit_capture()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.audit_log (tenant_id, actor, table_name, row_id, action, before_json, after_json)
  values (new.tenant_id, auth.uid(), tg_table_name, new.id, 'INSERT', null,
          jsonb_build_object('audit_event', 'city_created',
                             'tenant_id', new.tenant_id, 'country_code', new.country_code,
                             'name_normalized', new.name_normalized, 'source_request_id', new.source_request_id));
  return new;
end $$;

drop trigger if exists audit_city on public.city;
create trigger audit_city
  after insert on public.city
  for each row execute function private.city_audit_capture();


-- ─────────────── 10. Least-privilege EXECUTE hardening (FINAL §9) ───────────────
-- geo_normalize is internal-only (FINAL Blocker E): every write that evaluates the
-- GENERATED normalized-name columns happens inside DEFINER RPCs (owner context) — no
-- client role ever needs EXECUTE on it. Guards and captures are trigger-/internal-only.
revoke all on function private.geo_normalize(text) from public, anon, authenticated;

revoke all on function private.partner_geography_guard() from public, anon, authenticated;
revoke all on function private.city_request_guard() from public, anon, authenticated;
revoke all on function private.partner_s1_audit_capture() from public, anon, authenticated;
revoke all on function private.city_request_audit_redact(jsonb) from public, anon, authenticated;
revoke all on function private.city_request_audit_capture() from public, anon, authenticated;
revoke all on function private.city_audit_capture() from public, anon, authenticated;

revoke all on function public.request_city(uuid, text, text) from public, anon;
revoke all on function public.approve_city_request(uuid) from public, anon;
revoke all on function public.reject_city_request(uuid, text) from public, anon;
revoke all on function public.set_partner_languages(uuid, text[]) from public, anon;
grant execute on function public.request_city(uuid, text, text) to authenticated;
grant execute on function public.approve_city_request(uuid) to authenticated;
grant execute on function public.reject_city_request(uuid, text) to authenticated;
grant execute on function public.set_partner_languages(uuid, text[]) to authenticated;

commit;
