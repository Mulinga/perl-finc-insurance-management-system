-- Vehicle registration for motor policies and quotations, used by Cover Check.
alter table public.policies add column if not exists vehicle_registration text;
alter table public.quotations add column if not exists vehicle_registration text;

-- Searches ignore case and spaces, so "KDA 123A" and "kda123a" match.
create index if not exists policies_vehicle_registration_idx
  on public.policies (upper(replace(vehicle_registration, ' ', '')));
