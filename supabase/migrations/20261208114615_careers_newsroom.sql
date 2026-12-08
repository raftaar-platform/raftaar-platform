-- Careers and newsroom (founder request 8 Dec 2026).
-- Careers: openings with eligibility (Urdu + English). Riders and partners apply through their
-- existing flows (/apply/rider, /apply/outlet, /apply/hub); every other opening uses the careers
-- form with a CV in a private bucket. Admin edits openings and reviews applications.
-- Newsroom: admin writes and publishes news; anyone can read published posts.

create table public.job_openings (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
  role_kind      text not null check (role_kind in ('rider', 'hub_staff', 'outlet_partner', 'hub_partner', 'office')),
  work_type      text not null check (work_type in ('job', 'freelance', 'job_or_freelance', 'partner')),
  title_en       text not null check (char_length(btrim(title_en)) between 3 and 120),
  title_ur       text not null check (char_length(btrim(title_ur)) between 3 and 120),
  summary_en     text not null check (char_length(btrim(summary_en)) between 10 and 600),
  summary_ur     text not null check (char_length(btrim(summary_ur)) between 10 and 600),
  eligibility_en text[] not null default '{}' check (cardinality(eligibility_en) <= 12),
  eligibility_ur text[] not null default '{}' check (cardinality(eligibility_ur) <= 12),
  city_ids       uuid[] not null default '{}',
  apply_path     text check (apply_path is null or apply_path in ('/apply/rider', '/apply/outlet', '/apply/hub')),
  active         boolean not null default true,
  sort           integer not null default 100,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
alter table public.job_openings enable row level security;
create policy job_openings_read_public on public.job_openings for select to anon using (active);
create policy job_openings_read on public.job_openings for select to authenticated
  using (active or (select private.is_admin()));
grant select on public.job_openings to anon, authenticated;

create table public.job_applications (
  id               uuid primary key default gen_random_uuid(),
  ref_no           bigint generated always as identity unique,
  ref              text generated always as ('RXJ-' || lpad(ref_no::text, 6, '0')) stored,
  opening_id       uuid not null references public.job_openings (id),
  applicant_id     uuid not null references public.profiles (id),
  full_name        text not null check (char_length(btrim(full_name)) between 2 and 120),
  phone            text not null check (phone ~ '^\+923[0-9]{9}$'),
  city_id          uuid not null references public.cities (id),
  education        text not null check (char_length(btrim(education)) between 2 and 120),
  experience_years integer not null check (experience_years between 0 and 50),
  note             text check (note is null or char_length(note) <= 1000),
  cv_path          text not null,
  status           text not null default 'NEW' check (status in ('NEW', 'SHORTLISTED', 'REJECTED', 'HIRED')),
  review_note      text check (review_note is null or char_length(review_note) <= 500),
  reviewed_by      uuid references public.profiles (id),
  reviewed_at      timestamptz,
  created_at       timestamptz not null default now()
);
create unique index job_app_one_open on public.job_applications (applicant_id, opening_id)
  where status in ('NEW', 'SHORTLISTED');
alter table public.job_applications enable row level security;
create policy job_app_read on public.job_applications for select to authenticated using (
  applicant_id = (select auth.uid()) or (select private.is_admin()));
grant select on public.job_applications to authenticated;

-- CVs: private; applicants upload only into their own folder; admin reads.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-cvs', 'job-cvs', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
create policy job_cvs_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'job-cvs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy job_cvs_read on storage.objects for select to authenticated using (
  bucket_id = 'job-cvs' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));

create table public.news_posts (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  title_en     text not null check (char_length(btrim(title_en)) between 3 and 160),
  title_ur     text not null check (char_length(btrim(title_ur)) between 3 and 160),
  summary_en   text not null check (char_length(btrim(summary_en)) between 10 and 400),
  summary_ur   text not null check (char_length(btrim(summary_ur)) between 10 and 400),
  body_en      text not null check (char_length(body_en) between 10 and 20000),
  body_ur      text not null check (char_length(body_ur) between 10 and 20000),
  status       text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED')),
  published_at timestamptz,
  created_by   uuid references public.profiles (id),
  updated_at   timestamptz not null default now(),
  constraint published_has_date check (status <> 'PUBLISHED' or published_at is not null)
);
alter table public.news_posts enable row level security;
create policy news_read_public on public.news_posts for select to anon using (status = 'PUBLISHED');
create policy news_read on public.news_posts for select to authenticated
  using (status = 'PUBLISHED' or (select private.is_admin()));
grant select on public.news_posts to anon, authenticated;

-- Apply through the careers form (openings without an existing flow).
create function public.apply_for_job(
  p_opening uuid, p_name text, p_phone text, p_city uuid, p_education text, p_experience int,
  p_cv_path text, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  o public.job_openings;
  a public.job_applications;
begin
  if me is null then
    raise exception 'SIGN_IN_REQUIRED' using errcode = 'insufficient_privilege';
  end if;
  select * into o from public.job_openings where id = p_opening and active;
  if not found or o.apply_path is not null then
    raise exception 'NOT_OPEN' using errcode = 'check_violation';
  end if;
  select * into a from public.job_applications
   where applicant_id = me and opening_id = p_opening and status in ('NEW', 'SHORTLISTED');
  if found then
    return jsonb_build_object('ref', a.ref, 'repeat', true);
  end if;
  if (select count(*) from public.job_applications where applicant_id = me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'TOO_MANY' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 120 then
    raise exception 'NAME_REQUIRED' using errcode = 'check_violation';
  end if;
  if coalesce(p_phone, '') !~ '^\+923[0-9]{9}$' then
    raise exception 'PHONE_REQUIRED' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.cities where id = p_city and active)
     or (cardinality(o.city_ids) > 0 and not p_city = any (o.city_ids)) then
    raise exception 'UNKNOWN_CITY' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_education, ''))) not between 2 and 120 or coalesce(p_experience, -1) not between 0 and 50 then
    raise exception 'DETAILS_REQUIRED' using errcode = 'check_violation';
  end if;
  if split_part(coalesce(p_cv_path, ''), '/', 1) <> me::text
     or not exists (select 1 from storage.objects where bucket_id = 'job-cvs' and name = p_cv_path) then
    raise exception 'CV_REQUIRED' using errcode = 'check_violation';
  end if;
  insert into public.job_applications (opening_id, applicant_id, full_name, phone, city_id, education,
    experience_years, note, cv_path)
  values (p_opening, me, btrim(p_name), p_phone, p_city, btrim(p_education), p_experience,
    nullif(btrim(coalesce(p_note, '')), ''), p_cv_path)
  returning * into a;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'job_applied', 'job_application', a.id::text, jsonb_build_object('ref', a.ref, 'opening', o.slug));
  return jsonb_build_object('ref', a.ref, 'repeat', false);
end $$;

create function public.my_job_applications() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('ref', a.ref, 'opening', o.slug, 'title_en', o.title_en,
    'title_ur', o.title_ur, 'status', a.status, 'created_at', a.created_at) order by a.created_at desc), '[]'::jsonb)
  from public.job_applications a join public.job_openings o on o.id = a.opening_id
  where a.applicant_id = (select auth.uid())
$$;

create function public.job_application_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'ref', a.ref, 'opening', o.title_en,
      'name', a.full_name, 'phone', a.phone, 'email', p.email, 'city', c.name, 'education', a.education,
      'experience', a.experience_years, 'note', a.note, 'cv_path', a.cv_path, 'status', a.status,
      'review_note', a.review_note, 'created_at', a.created_at)
      order by (a.status in ('NEW', 'SHORTLISTED')) desc, a.created_at), '[]'::jsonb)
    from public.job_applications a
    join public.job_openings o on o.id = a.opening_id
    join public.cities c on c.id = a.city_id
    join public.profiles p on p.id = a.applicant_id
    where a.status in ('NEW', 'SHORTLISTED') or a.reviewed_at > now() - interval '60 days');
end $$;

create function public.review_job_application(p_id uuid, p_status text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  a public.job_applications;
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_status not in ('SHORTLISTED', 'REJECTED', 'HIRED') then
    raise exception 'BAD_STATUS' using errcode = 'check_violation';
  end if;
  update public.job_applications set status = p_status, review_note = nullif(btrim(coalesce(p_note, '')), ''),
    reviewed_by = me, reviewed_at = now()
  where id = p_id and status in ('NEW', 'SHORTLISTED')
  returning * into a;
  if not found then
    raise exception 'NOT_OPEN' using errcode = 'check_violation';
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'job_application_reviewed', 'job_application', a.id::text, jsonb_build_object('ref', a.ref, 'status', p_status));
  return jsonb_build_object('ref', a.ref, 'status', a.status);
end $$;

-- Admin: create or change an opening (p_id null = new).
create function public.save_job_opening(
  p_id uuid, p_slug text, p_role_kind text, p_work_type text, p_title_en text, p_title_ur text,
  p_summary_en text, p_summary_ur text, p_eligibility_en text[], p_eligibility_ur text[],
  p_apply_path text, p_active boolean, p_sort int default 100
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  v uuid;
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then
    insert into public.job_openings (slug, role_kind, work_type, title_en, title_ur, summary_en, summary_ur,
      eligibility_en, eligibility_ur, apply_path, active, sort)
    values (p_slug, p_role_kind, p_work_type, btrim(p_title_en), btrim(p_title_ur), btrim(p_summary_en),
      btrim(p_summary_ur), coalesce(p_eligibility_en, '{}'), coalesce(p_eligibility_ur, '{}'),
      nullif(p_apply_path, ''), coalesce(p_active, true), coalesce(p_sort, 100))
    returning id into v;
  else
    update public.job_openings set slug = p_slug, role_kind = p_role_kind, work_type = p_work_type,
      title_en = btrim(p_title_en), title_ur = btrim(p_title_ur), summary_en = btrim(p_summary_en),
      summary_ur = btrim(p_summary_ur), eligibility_en = coalesce(p_eligibility_en, '{}'),
      eligibility_ur = coalesce(p_eligibility_ur, '{}'), apply_path = nullif(p_apply_path, ''),
      active = coalesce(p_active, true), sort = coalesce(p_sort, 100), updated_at = now()
    where id = p_id returning id into v;
    if v is null then
      raise exception 'NOT_FOUND' using errcode = 'no_data_found';
    end if;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'job_opening_saved', 'job_opening', v::text, jsonb_build_object('slug', p_slug, 'active', p_active));
  return v;
end $$;

-- Admin: create or change a news post (p_id null = new). Publishing stamps the date once.
create function public.save_news_post(
  p_id uuid, p_slug text, p_title_en text, p_title_ur text, p_summary_en text, p_summary_ur text,
  p_body_en text, p_body_ur text, p_publish boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  v uuid;
  st text := case when p_publish then 'PUBLISHED' else 'DRAFT' end;
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then
    insert into public.news_posts (slug, title_en, title_ur, summary_en, summary_ur, body_en, body_ur, status,
      published_at, created_by)
    values (p_slug, btrim(p_title_en), btrim(p_title_ur), btrim(p_summary_en), btrim(p_summary_ur), p_body_en,
      p_body_ur, st, case when p_publish then now() end, me)
    returning id into v;
  else
    update public.news_posts set slug = p_slug, title_en = btrim(p_title_en), title_ur = btrim(p_title_ur),
      summary_en = btrim(p_summary_en), summary_ur = btrim(p_summary_ur), body_en = p_body_en, body_ur = p_body_ur,
      status = st, published_at = case when p_publish then coalesce(published_at, now()) end, updated_at = now()
    where id = p_id returning id into v;
    if v is null then
      raise exception 'NOT_FOUND' using errcode = 'no_data_found';
    end if;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'news_saved', 'news_post', v::text, jsonb_build_object('slug', p_slug, 'status', st));
  return v;
end $$;

revoke all on function public.apply_for_job(uuid, text, text, uuid, text, int, text, text),
  public.my_job_applications(), public.job_application_queue(), public.review_job_application(uuid, text, text),
  public.save_job_opening(uuid, text, text, text, text, text, text, text, text[], text[], text, boolean, int),
  public.save_news_post(uuid, text, text, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.apply_for_job(uuid, text, text, uuid, text, int, text, text),
  public.my_job_applications(), public.job_application_queue(), public.review_job_application(uuid, text, text),
  public.save_job_opening(uuid, text, text, text, text, text, text, text, text[], text[], text, boolean, int),
  public.save_news_post(uuid, text, text, text, text, text, text, text, boolean) to authenticated;

-- Starting openings (admin can edit or close them). Rider/partner criteria mirror /join.
insert into public.job_openings (slug, role_kind, work_type, title_en, title_ur, summary_en, summary_ur,
  eligibility_en, eligibility_ur, apply_path, sort) values
('rider', 'rider', 'job_or_freelance', 'Delivery rider', 'ڈیلیوری رائیڈر',
 'Pick up and deliver parcels in your city. Start freelance and get paid for every stop; riders can become permanent after 3 months.',
 'اپنے شہر میں پارسل اٹھائیں اور پہنچائیں۔ فری لانس شروع کریں اور ہر اسٹاپ کی کمائی پائیں؛ 3 ماہ بعد مستقل ملازمت کا موقع۔',
 array['Age 18 or above', 'CNIC', 'A smartphone', 'Driving licence and vehicle papers (for bike or car)', 'Know your city''s areas'],
 array['عمر 18 سال یا زیادہ', 'شناختی کارڈ', 'اسمارٹ فون', 'ڈرائیونگ لائسنس اور گاڑی کے کاغذات (موٹر سائیکل یا گاڑی کے لیے)', 'اپنے شہر کے علاقوں سے واقفیت'],
 '/apply/rider', 10),
('hub-staff', 'hub_staff', 'job', 'Hub & outlet staff', 'ہب اور آؤٹ لیٹ اسٹاف',
 'Scan, sort and hand over parcels, book parcels at the counter and keep the cash desk. Shift work at our city hubs and outlets.',
 'پارسل اسکین، چھانٹی اور حوالگی، کاؤنٹر پر بکنگ اور کیش ڈیسک۔ شہر کے ہب اور آؤٹ لیٹس پر شفٹ میں کام۔',
 array['Age 18 or above', 'Matric or above', 'CNIC', 'Basic phone or computer use', 'Honest with cash; ready for shift work'],
 array['عمر 18 سال یا زیادہ', 'میٹرک یا اس سے زیادہ', 'شناختی کارڈ', 'فون یا کمپیوٹر کا بنیادی استعمال', 'کیش میں دیانت دار؛ شفٹ میں کام کے لیے تیار'],
 null, 20),
('customer-support', 'office', 'job', 'Customer support officer', 'کسٹمر سپورٹ آفیسر',
 'Answer calls, emails and chats from customers, sellers and riders; track parcels and solve complaints.',
 'گاہکوں، سیلرز اور رائیڈرز کی کالز، ای میلز اور چیٹ کا جواب؛ پارسل ٹریک کرنا اور شکایات حل کرنا۔',
 array['Intermediate or above (graduate preferred)', 'Clear Urdu and basic English', 'Computer basics (email, MS Office)', 'Polite and patient on the phone', 'CNIC'],
 array['انٹرمیڈیٹ یا اس سے زیادہ (گریجویٹ کو ترجیح)', 'صاف اردو اور بنیادی انگریزی', 'کمپیوٹر کی بنیادی مہارت (ای میل، ایم ایس آفس)', 'فون پر شائستہ اور صبر والا رویہ', 'شناختی کارڈ'],
 null, 30),
('operations-assistant', 'office', 'job', 'Operations assistant', 'آپریشنز اسسٹنٹ',
 'Plan daily pickups and delivery runs, follow up delayed parcels and keep records with hubs and riders.',
 'روزانہ پک اپ اور ڈیلیوری کی منصوبہ بندی، تاخیر والے پارسلوں کی پیروی اور ہب اور رائیڈرز کے ساتھ ریکارڈ۔',
 array['Graduate (logistics or business preferred)', 'Excel / Google Sheets', 'Clear Urdu and good English', 'Good with numbers and follow-up', 'CNIC'],
 array['گریجویٹ (لاجسٹکس یا بزنس کو ترجیح)', 'ایکسل / گوگل شیٹس', 'صاف اردو اور اچھی انگریزی', 'حساب اور فالو اپ میں اچھا', 'شناختی کارڈ'],
 null, 40),
('outlet-partner', 'outlet_partner', 'partner', 'Outlet partner (your shop)', 'آؤٹ لیٹ پارٹنر (آپ کی دکان)',
 'Turn your shop into a Raftaar booking point and earn commission on every parcel.',
 'اپنی دکان کو رفتار بکنگ پوائنٹ بنائیں اور ہر پارسل پر کمیشن کمائیں۔',
 array['A shop on a main road', 'CNIC of the owner', 'A computer or phone, printer and scale', 'Someone at the counter during opening hours'],
 array['مین روڈ پر دکان', 'مالک کا شناختی کارڈ', 'کمپیوٹر یا فون، پرنٹر اور ترازو', 'دکان کے اوقات میں کاؤنٹر پر بندہ'],
 '/apply/outlet', 50),
('hub-partner', 'hub_partner', 'partner', 'Hub partner', 'ہب پارٹنر',
 'Run a Raftaar hub in your area: receive, sort and dispatch parcels for a share of every parcel.',
 'اپنے علاقے میں رفتار ہب چلائیں: پارسل وصول، چھانٹی اور روانگی، ہر پارسل میں حصہ۔',
 array['Covered, secure space for parcels', 'Staff to scan, sort and hand over', 'Owner CNIC and business details', 'Internet and a phone or computer'],
 array['پارسل کے لیے چھت والی محفوظ جگہ', 'اسکین، چھانٹی اور حوالگی کے لیے عملہ', 'مالک کا شناختی کارڈ اور کاروبار کی تفصیل', 'انٹرنیٹ اور فون یا کمپیوٹر'],
 '/apply/hub', 60);
