-- Reference migration for a normalized Supabase/PostgreSQL implementation.
-- The demo repository uses the separate piste_demo_snapshots table.
create extension if not exists btree_gist;

create table schools (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  time_zone text not null default 'Europe/Rome',
  settings jsonb not null default '{}'
);
create table school_users (
  school_id uuid not null references schools(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('owner','scheduler','finance','instructor')),
  primary key(school_id,user_id)
);
create table school_locations (
  school_id uuid not null references schools(id),
  id uuid not null default gen_random_uuid(),
  name text not null,
  meeting_point text not null,
  primary key(school_id,id)
);
create table school_instructors (
  school_id uuid not null references schools(id),
  id uuid not null default gen_random_uuid(),
  name text not null,
  active boolean not null default true,
  profile jsonb not null,
  primary key(school_id,id)
);
create table school_instructor_availability (
  school_id uuid not null,
  instructor_id uuid not null,
  weekday int not null check (weekday between 0 and 6),
  working_minutes int4range not null check (not isempty(working_minutes)),
  breaks int4multirange not null default '{}',
  primary key(school_id,instructor_id,weekday),
  foreign key(school_id,instructor_id) references school_instructors(school_id,id)
);
create table school_customers (
  school_id uuid not null references schools(id),
  id uuid not null default gen_random_uuid(),
  name text not null,
  email text not null,
  profile jsonb not null default '{}',
  primary key(school_id,id)
);
create unique index school_customer_email on school_customers(school_id,lower(email));
create table school_participants (
  school_id uuid not null,
  id uuid not null default gen_random_uuid(),
  customer_id uuid not null,
  profile jsonb not null,
  primary key(school_id,id),
  foreign key(school_id,customer_id) references school_customers(school_id,id)
);
create table school_products (
  school_id uuid not null references schools(id),
  id uuid not null default gen_random_uuid(),
  name text not null,
  discipline text not null check (discipline in ('ski','snowboard')),
  pricing jsonb not null,
  primary key(school_id,id)
);
create table school_courses (
  school_id uuid not null references schools(id),
  id uuid not null default gen_random_uuid(),
  location_id uuid not null,
  name text not null,
  capacity int not null check (capacity>0),
  occupied int not null default 0 check (occupied>=0 and occupied<=capacity),
  price_cents int not null check (price_cents>0),
  rules jsonb not null,
  published boolean not null,
  primary key(school_id,id),
  foreign key(school_id,location_id) references school_locations(school_id,id)
);
create table school_course_sessions (
  school_id uuid not null,
  id uuid not null default gen_random_uuid(),
  course_id uuid not null,
  during tstzrange not null check (not isempty(during)),
  primary key(school_id,id),
  foreign key(school_id,course_id) references school_courses(school_id,id)
);
create table school_reservations (
  school_id uuid not null,
  id uuid not null default gen_random_uuid(),
  customer_id uuid not null,
  product_id uuid,
  course_id uuid,
  location_id uuid not null,
  status text not null check (status in ('pending','confirmed','completed','cancelled','no-show')),
  source text not null,
  total_cents int not null check (total_cents>=0),
  created_at timestamptz default now() not null,
  checkout_key uuid,
  checked_in_at timestamptz,
  notes text not null default '',
  primary key(school_id,id),
  unique(school_id,checkout_key),
  check (num_nonnulls(product_id,course_id)=1),
  foreign key(school_id,customer_id) references school_customers(school_id,id),
  foreign key(school_id,product_id) references school_products(school_id,id),
  foreign key(school_id,course_id) references school_courses(school_id,id),
  foreign key(school_id,location_id) references school_locations(school_id,id)
);
create table school_enrollments (
  school_id uuid not null,
  reservation_id uuid not null,
  participant_id uuid not null,
  participant_snapshot jsonb not null,
  primary key(school_id,reservation_id,participant_id),
  foreign key(school_id,reservation_id) references school_reservations(school_id,id),
  foreign key(school_id,participant_id) references school_participants(school_id,id)
);
create table school_schedule (
  school_id uuid not null,
  id uuid not null default gen_random_uuid(),
  instructor_id uuid not null,
  reservation_id uuid,
  session_id uuid,
  during tstzrange not null check (not isempty(during) and lower_inc(during) and not upper_inc(during)),
  kind text not null check (kind in ('private','group','hold')),
  active boolean not null default true,
  primary key(school_id,id),
  check ((kind='private' and reservation_id is not null and session_id is null)
      or (kind='group' and session_id is not null and reservation_id is null)
      or (kind='hold' and session_id is null)),
  foreign key(school_id,instructor_id) references school_instructors(school_id,id),
  foreign key(school_id,reservation_id) references school_reservations(school_id,id),
  foreign key(school_id,session_id) references school_course_sessions(school_id,id),
  exclude using gist (school_id with =, instructor_id with =, during with &&) where (active)
);
create unique index live_reservation_allocation on school_schedule(school_id,reservation_id) where active and reservation_id is not null;
create unique index live_session_allocation on school_schedule(school_id,session_id) where active and session_id is not null;
create table school_absences (
  school_id uuid not null,
  id uuid not null default gen_random_uuid(),
  instructor_id uuid not null,
  during tstzrange not null check (not isempty(during)),
  reason text not null,
  primary key(school_id,id),
  foreign key(school_id,instructor_id) references school_instructors(school_id,id)
);
create table school_payments (
  school_id uuid not null,
  id uuid not null default gen_random_uuid(),
  reservation_id uuid not null,
  kind text not null check (kind in ('deposit','payment','refund')),
  cents int not null,
  method text not null,
  created_at timestamptz default now() not null,
  primary key(school_id,id),
  check ((kind='refund' and cents<0) or (kind<>'refund' and cents>0)),
  foreign key(school_id,reservation_id) references school_reservations(school_id,id)
);
create table school_vouchers (
  school_id uuid not null,
  reservation_id uuid not null,
  token_hash text not null unique,
  primary key(school_id,reservation_id),
  foreign key(school_id,reservation_id) references school_reservations(school_id,id)
);
create table school_activity (
  school_id uuid not null references schools(id),
  id uuid not null default gen_random_uuid(),
  reservation_id uuid,
  event text not null,
  details jsonb not null default '{}',
  created_at timestamptz default now() not null,
  primary key(school_id,id),
  foreign key(school_id,reservation_id) references school_reservations(school_id,id)
);
create index school_reservation_schedule on school_reservations(school_id,status,created_at desc);
create index school_reservation_customer on school_reservations(school_id,customer_id);
create index school_payment_reservation on school_payments(school_id,reservation_id);
create index school_activity_reservation on school_activity(school_id,reservation_id,created_at desc);

-- Default: deny direct client access. Add role-specific policies after integrating authentication.
do $$
declare name text;
begin
  foreach name in array array['schools','school_users','school_locations','school_instructors','school_instructor_availability','school_customers','school_participants','school_products','school_courses','school_course_sessions','school_reservations','school_enrollments','school_schedule','school_absences','school_payments','school_vouchers','school_activity']
  loop
    execute format('alter table %I enable row level security',name);
  end loop;
end $$;

-- Booking transaction outline:
-- Private: validate tenant, shift, absences, and qualifications. Insert a provisional
-- resource hold in school_schedule along with the reservation, roster, ledger, and voucher.
-- The GiST exclusion constraint arbitrates concurrent attempts for the same resource.
-- Group: UPDATE school_courses SET occupied=occupied+:party
-- WHERE school_id=:school AND id=:course AND published AND occupied+:party<=capacity
-- RETURNING id; require exactly one updated row before creating the enrolment.
-- Move: lock source and destination rows in ID order before changing counts and enrollments.
-- Absence and scheduling: take an instructor row lock while checking absence/availability and
-- adding allocations; absence registration records affected reservations for reassignment.
-- Refund/balance: lock the reservation row before validating the running ledger balance.
