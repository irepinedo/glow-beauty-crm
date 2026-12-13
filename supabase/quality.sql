-- The six numbers of the data quality panel (/quality). Each one is a figure and a share of a denominator.
-- Run any of these in the Supabase SQL Editor: the app runs exactly the same logic.

-- 1. Contacts with a usable email (caps every email audience)        denominator: live contacts
select count(*) filter (where email_norm is not null) as usable_email, count(*) as contacts from contact_profile;

-- 2. Contacts with consent (the legal ceiling)                        denominator: live contacts
select count(*) filter (where consent_email) as consent_email,
       count(*) filter (where consent_sms)   as consent_sms,
       count(*) filter (where consent_email or consent_sms) as any_consent,
       count(*) as contacts
from contact_profile;

-- 3. Duplicates found and merged (what the CRM bought on day one)     denominator: customer records as the systems see them
--    records = distinct emails/phones online + loyalty cards + distinct phones at the till (computed in lib/stats.ts)
select (select count(*) from contact where merged_into is null)     as people,
       (select count(*) from contact where merged_into is not null) as identities_merged_by_phone;

-- 4. Source rows left unresolved (what we still cannot reach)         denominator: all source rows
select ((select count(*) from source_online_orders) + (select count(*) from source_pos_tickets)
        + (select count(*) from source_loyalty_signups)) - (select count(*) from contact_source_link) as unresolved,
       (select count(*) from source_online_orders) + (select count(*) from source_pos_tickets)
        + (select count(*) from source_loyalty_signups) as source_rows;

-- 5. Contacts with no interaction in 24 months (stale base)           denominator: live contacts
select count(*) filter (where last_interaction_at is null or days_since_last_interaction > 730) as stale, count(*) as contacts
from contact_profile;

-- 6. Contacts reachable on no channel (stored but unusable)           denominator: live contacts
select count(*) filter (where not reachable_email and not reachable_sms) as unreachable, count(*) as contacts
from contact_profile;

-- Identity resolution, rows per pass
select match_pass, match_method, count(*) from contact_source_link group by 1, 2 order by 1, 2;
