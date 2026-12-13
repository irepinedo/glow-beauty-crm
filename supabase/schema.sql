-- Glow Beauty CRM · schema
-- Run once in the Supabase SQL Editor (or: psql "$DATABASE_URL" -f supabase/schema.sql).
-- Safe to re-run: it drops and recreates everything, so re-load and re-resolve afterwards.
--
-- Shape (from the brief): one PERSON table (contact), the THINGS THAT HAPPEN
-- (interaction, consent_event), the RAW SOURCES untouched + the LINK table that
-- records which source row became which person and by which rule.

drop view if exists contact_profile cascade;
drop function if exists segment_members(jsonb) cascade;
drop function if exists crm_as_of() cascade;
drop table if exists segment, review_queue, contact_merge, consent_event, interaction,
  contact_source_link, contact_identifier, contact, product_catalog, crm_settings,
  source_online_orders, source_pos_tickets, source_loyalty_signups cascade;

-- ───────────────────────── settings ─────────────────────────
-- Every "days since" in the CRM is measured against this date, the day the three
-- extracts were taken. Using now() would make every number drift after hand-in,
-- so nothing would be reproducible. Change it when you load a newer extract.
create table crm_settings (
  key text primary key,
  value text not null
);
insert into crm_settings values ('as_of_date', '2026-12-10');

create function crm_as_of() returns date language sql stable as
$$ select value::date from crm_settings where key = 'as_of_date' $$;

-- ───────────────────────── raw sources (untouched) ─────────────────────────
-- Every column is text, exactly as it arrived. Nothing here is ever cleaned or
-- updated. (source_file, source_line) makes the loader idempotent and keeps
-- exact duplicate rows as separate rows, because they did arrive twice.

-- 1) Online shop export: one row per order
create table source_online_orders (
  raw_id          bigserial primary key,
  source_file     text not null,
  source_line     int  not null,
  order_id        text,
  customer_email  text,
  first_name      text,
  last_name       text,
  phone           text,
  city            text,
  ordered_at      text,   -- yyyy-mm-ddTHH:MM:SS
  sku             text,
  product         text,
  amount_eur      text,
  email_marketing text,   -- opt_in / opt_out / empty = not asked
  loaded_at       timestamptz default now(),
  unique (source_file, source_line)
);

-- 2) Till (POS) in the Madrid store: one row per ticket. No email, no name.
create table source_pos_tickets (
  raw_id          bigserial primary key,
  source_file     text not null,
  source_line     int  not null,
  ticket_id       text,
  sold_at         text,   -- dd/mm/yyyy HH:MM
  store           text,
  loyalty_card    text,   -- scanned card, often empty
  customer_phone  text,   -- asked at the till, often empty
  sku             text,
  product         text,
  amount_eur      text,   -- decimal comma
  loaded_at       timestamptz default now(),
  unique (source_file, source_line)
);

-- 3) Loyalty card paper/tablet form: one row per card issued
create table source_loyalty_signups (
  raw_id          bigserial primary key,
  source_file     text not null,
  source_line     int  not null,
  card_number     text,
  full_name       text,
  email           text,
  mobile          text,
  city            text,
  skin_type       text,
  signed_up_on    text,   -- dd/mm/yyyy
  consent_email   text,   -- S / N
  consent_sms     text,   -- S / N
  loaded_at       timestamptz default now(),
  unique (source_file, source_line)
);

-- ───────────────────────── the person ─────────────────────────
-- contact_id is minted here and belongs to no source. It never changes.
-- Email, phone and card are attributes used to FIND somebody, never the key.
create table contact (
  contact_id      bigserial primary key,
  email_norm      text,            -- primary email (normalised). Others live in contact_identifier
  phone_norm      text,
  first_name      text,            -- display value, as typed in the best source
  last_name       text,
  name_norm       text,            -- comparison value
  city            text,
  skin_type       text,            -- business layer: from the loyalty form
  created_by      text not null,   -- which pass minted this id
  merged_into     bigint references contact(contact_id) deferrable initially deferred,  -- dead id → survivor
  merged_at       timestamptz,
  created_at      timestamptz default now()
);
-- one live contact per email; a merged (dead) contact keeps its old values
create unique index contact_email_live on contact(email_norm) where merged_into is null and email_norm is not null;
create index on contact(merged_into);

-- Every matching key a person has ever used: "one person has three emails"
create table contact_identifier (
  contact_id   bigint not null references contact(contact_id),
  kind         text   not null check (kind in ('email','phone','loyalty_card')),
  value_norm   text   not null,
  source_name  text   not null,
  primary key (kind, value_norm, contact_id)
);
create index on contact_identifier(contact_id);

-- ───────────────────────── the link table ─────────────────────────
-- Which source row became which person, and by which rule. Source tables never
-- point at a contact directly: the join is a decision, so it is recorded.
create table contact_source_link (
  link_id             bigserial primary key,
  contact_id          bigint not null references contact(contact_id),
  source_name         text   not null check (source_name in ('online_orders','pos_tickets','loyalty_signups')),
  source_row_id       bigint not null,          -- raw_id in that source table
  match_method        text   not null,          -- email | phone_merge | phone | loyalty_card | name_city_review | shared_email_review | new_contact | exact_duplicate
  match_pass          int    not null,
  match_score         numeric(3,2) not null,
  flagged             boolean not null default false,
  original_contact_id bigint references contact(contact_id), -- before a merge: makes it reversible
  resolved_at         timestamptz default now(),
  unique (source_name, source_row_id)            -- a source row resolves to at most one contact
);
create index on contact_source_link(contact_id);

-- Merge trail: one row per dead identifier
create table contact_merge (
  merge_id     bigserial primary key,
  loser_id     bigint not null references contact(contact_id),
  survivor_id  bigint not null references contact(contact_id),
  rule         text   not null,
  evidence     text,
  merged_at    timestamptz default now()
);

-- Pairs the rules refused to merge automatically
create table review_queue (
  review_id            bigserial primary key,
  contact_id           bigint not null references contact(contact_id),
  candidate_contact_id bigint not null references contact(contact_id),
  reason               text   not null,
  evidence             text,
  status               text   not null default 'open',
  created_at           timestamptz default now()
);

-- ───────────────────────── things that happen ─────────────────────────
create table interaction (
  interaction_id   bigserial primary key,
  contact_id       bigint not null references contact(contact_id),
  occurred_at      timestamptz not null,
  type             text   not null check (type in ('online_order','store_purchase','loyalty_signup')),
  sku              text,
  amount_eur       numeric(10,2),
  channel          text   not null check (channel in ('online','store')),
  source_name      text   not null,
  source_record_id text   not null,              -- order_id / ticket_id / card_number
  unique (source_name, source_record_id)          -- an order exported twice is still one order
);
create index on interaction(contact_id, occurred_at desc);

-- Consent is history, not a checkbox: the latest statement per channel wins.
create table consent_event (
  consent_event_id bigserial primary key,
  contact_id       bigint not null references contact(contact_id),
  channel          text   not null check (channel in ('email','sms')),
  granted          boolean not null,
  stated_at        timestamptz not null,           -- undated statements are not stored: we could not prove them
  source_name      text   not null,
  source_row_id    bigint not null,
  unique (source_name, source_row_id, channel)
);
create index on consent_event(contact_id, channel, stated_at desc);

-- ───────────────────────── business layer ─────────────────────────
-- What a cosmetics shop knows that a generic CRM does not: how long a product lasts.
create table product_catalog (
  sku            text primary key,
  product        text not null,
  category       text not null,     -- skincare / makeup / fragrance / haircare / bodycare
  price_eur      numeric(10,2) not null,
  replenish_days int                -- null = not a replenishable product
);

-- Segments are saved as RULES (criteria jsonb), never as lists of people.
create table segment (
  segment_id  bigserial primary key,
  name        text not null,
  description text,
  criteria    jsonb not null,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

-- ───────────────────────── derived attributes ─────────────────────────
-- Everything below is computed from interactions and consent_event; nothing is typed by hand.
create view contact_profile with (security_invoker = true) as
with purchases as (
  select i.contact_id, i.occurred_at, i.amount_eur, i.channel, p.category, p.replenish_days, i.sku
  from interaction i
  left join product_catalog p on p.sku = i.sku
  where i.type in ('online_order','store_purchase')
),
agg as (
  select contact_id,
         count(*)                                     as purchases,
         sum(amount_eur)                              as total_spend,
         min(occurred_at)                             as first_purchase_at,
         max(occurred_at)                             as last_purchase_at,
         count(*) filter (where channel = 'online')   as online_purchases,
         count(*) filter (where channel = 'store')    as store_purchases,
         array_agg(distinct category) filter (where category is not null) as categories
  from purchases group by contact_id
),
fav as (
  select distinct on (contact_id) contact_id, category as favourite_category
  from purchases where category is not null
  group by contact_id, category
  order by contact_id, count(*) desc, max(occurred_at) desc
),
-- replenishment: the last replenishable purchase, and when it runs out
repl as (
  select distinct on (contact_id) contact_id, sku as last_repl_sku, category as last_repl_category,
         (occurred_at + make_interval(days => replenish_days))::date as replenish_due
  from purchases where replenish_days is not null
  order by contact_id, occurred_at desc
),
last_any as (
  select contact_id, max(occurred_at) as last_interaction_at from interaction group by contact_id
),
consent_now as (
  select distinct on (contact_id, channel) contact_id, channel, granted, stated_at
  from consent_event order by contact_id, channel, stated_at desc
),
src as (
  select contact_id, array_agg(distinct source_name) as sources
  from contact_source_link group by contact_id
),
first_src as (
  select distinct on (l.contact_id) l.contact_id, l.source_name as acquisition_source
  from contact_source_link l
  join interaction i on i.contact_id = l.contact_id and i.source_name = l.source_name
  order by l.contact_id, i.occurred_at asc
),
base as (
  select c.contact_id, c.first_name, c.last_name, c.email_norm, c.phone_norm, c.city, c.skin_type,
         coalesce(a.purchases, 0)            as purchases,
         coalesce(a.total_spend, 0)::numeric(10,2) as total_spend,
         case when a.purchases > 0 then round(a.total_spend / a.purchases, 2) end as avg_ticket,
         a.first_purchase_at, a.last_purchase_at,
         (crm_as_of() - a.last_purchase_at::date) as days_since_last_purchase,
         coalesce(a.online_purchases, 0) as online_purchases,
         coalesce(a.store_purchases, 0)  as store_purchases,
         case when a.online_purchases > 0 and a.store_purchases > 0 then 'omnichannel'
              when a.online_purchases > 0 then 'online'
              when a.store_purchases  > 0 then 'store' end as channel_preference,
         coalesce(a.categories, '{}') as categories,
         f.favourite_category,
         r.last_repl_sku, r.last_repl_category, r.replenish_due,
         la.last_interaction_at,
         (crm_as_of() - la.last_interaction_at::date) as days_since_last_interaction,
         coalesce(ce.granted, false) as consent_email,
         ce.stated_at                as consent_email_at,
         coalesce(cs.granted, false) as consent_sms,
         cs.stated_at                as consent_sms_at,
         s.sources, fs.acquisition_source,
         -- lifecycle (derived): prospect → new → repeat; lapsed after 270 days without buying
         case when coalesce(a.purchases, 0) = 0 then 'prospect'
              when crm_as_of() - a.last_purchase_at::date > 270 then 'lapsed'
              when a.purchases = 1 then 'new_customer'
              else 'repeat' end as lifecycle_stage
  from contact c
  left join agg a        on a.contact_id = c.contact_id
  left join fav f        on f.contact_id = c.contact_id
  left join repl r       on r.contact_id = c.contact_id
  left join last_any la  on la.contact_id = c.contact_id
  left join consent_now ce on ce.contact_id = c.contact_id and ce.channel = 'email'
  left join consent_now cs on cs.contact_id = c.contact_id and cs.channel = 'sms'
  left join src s        on s.contact_id = c.contact_id
  left join first_src fs on fs.contact_id = c.contact_id
  where c.merged_into is null                       -- dead identifiers are never listed
)
select b.*,
       case when b.purchases > 0 then ntile(10) over (partition by (b.purchases > 0) order by b.total_spend) end as value_decile,
       (b.consent_email and b.email_norm is not null) as reachable_email,
       (b.consent_sms   and b.phone_norm is not null) as reachable_sms
from base b;

-- ───────────────────────── segments as rules ─────────────────────────
-- The ONLY way the app reads an audience. Consent is enforced here, at the
-- bottom of the query, and is not a parameter: there is no criterion that can
-- switch it off. channel picks WHICH consent is required, never whether.
create function segment_members(criteria jsonb)
returns setof contact_profile language sql stable as $$
  select p.* from contact_profile p
  where
    -- consent + reachability for the chosen channel (default email). Not optional.
    case coalesce(criteria->>'channel', 'email')
      when 'sms' then p.reachable_sms
      else p.reachable_email
    end
    and (criteria->'lifecycle' is null or jsonb_array_length(criteria->'lifecycle') = 0
         or p.lifecycle_stage in (select jsonb_array_elements_text(criteria->'lifecycle')))
    and (criteria->>'min_days_since_purchase' is null or p.days_since_last_purchase >= (criteria->>'min_days_since_purchase')::int)
    and (criteria->>'max_days_since_purchase' is null or p.days_since_last_purchase <= (criteria->>'max_days_since_purchase')::int)
    and (criteria->>'min_purchases' is null or p.purchases >= (criteria->>'min_purchases')::int)
    and (criteria->>'max_purchases' is null or p.purchases <= (criteria->>'max_purchases')::int)
    and (criteria->>'min_spend' is null or p.total_spend >= (criteria->>'min_spend')::numeric)
    and (criteria->>'min_value_decile' is null or p.value_decile >= (criteria->>'min_value_decile')::int)
    and (criteria->>'bought_category' is null or (criteria->>'bought_category') = any(p.categories))
    and (criteria->>'never_bought_category' is null or not ((criteria->>'never_bought_category') = any(p.categories)))
    and (criteria->>'channel_preference' is null or p.channel_preference = criteria->>'channel_preference')
    and (criteria->>'acquisition_source' is null or p.acquisition_source = criteria->>'acquisition_source')
    and (criteria->>'skin_type' is null or p.skin_type = criteria->>'skin_type')
    and (criteria->>'consent_older_than_days' is null or
         crm_as_of() - (case coalesce(criteria->>'channel','email') when 'sms' then p.consent_sms_at else p.consent_email_at end)::date
           > (criteria->>'consent_older_than_days')::int)
    -- replenishment window: from 7 days before the product runs out to 21 days after
    and (coalesce((criteria->>'replenishment_due')::boolean, false) = false or
         (p.replenish_due between crm_as_of() - 21 and crm_as_of() + 7))
$$;

-- ───────────────────────── security ─────────────────────────
-- The app talks to Postgres from server code only. RLS on with no policies means
-- Supabase's public REST API (anon key) can read nothing, even though the data is synthetic.
alter table source_online_orders   enable row level security;
alter table source_pos_tickets     enable row level security;
alter table source_loyalty_signups enable row level security;
alter table contact                enable row level security;
alter table contact_identifier     enable row level security;
alter table contact_source_link    enable row level security;
alter table contact_merge          enable row level security;
alter table review_queue           enable row level security;
alter table interaction            enable row level security;
alter table consent_event          enable row level security;
alter table product_catalog        enable row level security;
alter table segment                enable row level security;
alter table crm_settings           enable row level security;

-- Views and functions are reachable through Supabase's REST API too: close them to the public roles.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on contact_profile from anon, authenticated;
    revoke execute on function segment_members(jsonb) from public, anon, authenticated;
    revoke execute on function crm_as_of() from public, anon, authenticated;
  end if;
end $$;
