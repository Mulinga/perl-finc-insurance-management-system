-- Perl Finc additive pricing, payments and policy-servicing schema.
create table if not exists public.pricing_rate_versions (
 id uuid primary key default gen_random_uuid(), line_of_business text not null check(line_of_business in ('motor','health')),
 source_file text not null, source_sheet text, source_name text, source_effective_date text,
 imported_at timestamptz not null default now(), status text not null default 'reference' check(status in ('reference','approved','superseded','inactive')),
 notes text, created_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create table if not exists public.motor_comprehensive_rates (
 id uuid primary key default gen_random_uuid(), rate_version_id uuid not null references public.pricing_rate_versions(id),
 insurer_id uuid references public.insurers(id), insurer_name text not null, vehicle_class text not null,
 single_or_fleet text not null default 'Any', sum_insured_from numeric(14,2) not null default 0,
 sum_insured_to numeric(14,2) not null default 999999999999, rate numeric(9,6) not null,
 minimum_premium numeric(14,2) not null default 0, notes text, created_at timestamptz not null default now()
);
create table if not exists public.motor_third_party_rates (
 id uuid primary key default gen_random_uuid(), rate_version_id uuid not null references public.pricing_rate_versions(id),
 insurer_id uuid references public.insurers(id), insurer_name text not null, vehicle_class text not null,
 single_or_fleet text not null default 'Any', policy_period text not null, size_basis text not null default 'Any',
 size_from numeric(14,3) not null default 0, size_to numeric(14,3) not null default 999999999,
 net_premium numeric(14,2) not null, per_tonne numeric(14,2) not null default 0, notes text,
 created_at timestamptz not null default now()
);
create table if not exists public.motor_addon_rates (
 id uuid primary key default gen_random_uuid(), rate_version_id uuid not null references public.pricing_rate_versions(id),
 insurer_id uuid references public.insurers(id), insurer_name text not null, vehicle_class text not null,
 benefit text not null, applies_to text not null, sum_insured_from numeric(14,2) not null default 0,
 sum_insured_to numeric(14,2) not null default 999999999999, rate numeric(9,6) not null default 0,
 minimum_amount numeric(14,2) not null default 0, flat_amount numeric(14,2) not null default 0,
 per_passenger numeric(14,2) not null default 0, notes text, created_at timestamptz not null default now()
);
create table if not exists public.health_rates (
 id uuid primary key default gen_random_uuid(), rate_version_id uuid not null references public.pricing_rate_versions(id),
 insurer_id uuid references public.insurers(id), insurer_name text not null, product_name text not null,
 plan_name text not null, benefit text not null, benefit_limit numeric(14,2) not null default 0,
 benefit_basis text, member_type text not null, age_from integer not null default 0, age_to integer not null default 120,
 family_size text, inpatient_dependency text, annual_premium numeric(14,2) not null, notes text, rate_card_date text,
 created_at timestamptz not null default now()
);
create table if not exists public.commission_rules (
 id uuid primary key default gen_random_uuid(), insurer_id uuid references public.insurers(id),
 product_id uuid references public.insurance_products(id), line_of_business text not null default 'motor',
 cover_type text not null default 'comprehensive', commission_percentage numeric(7,4) not null check(commission_percentage between 0 and 100),
 effective_from date not null default current_date, effective_to date, is_active boolean not null default true,
 notes text, created_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create table if not exists public.selling_price_rules (
 id uuid primary key default gen_random_uuid(), insurer_id uuid references public.insurers(id), vehicle_class text not null,
 policy_period text not null default 'Annual', fixed_selling_price numeric(14,2) not null check(fixed_selling_price>=0),
 effective_from date not null default current_date, effective_to date, is_active boolean not null default true,
 notes text, created_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create table if not exists public.statutory_charge_rules (
 id uuid primary key default gen_random_uuid(), line_of_business text not null, charge_name text not null,
 calculation_method text not null check(calculation_method in ('percentage','fixed')),
 rate_or_amount numeric(14,6) not null check(rate_or_amount>=0), applies_to text not null default 'premium',
 effective_from date not null default current_date, effective_to date, is_active boolean not null default true,
 source_note text, created_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
alter table public.quotations
 add column if not exists line_of_business text, add column if not exists cover_type text, add column if not exists pricing_method text,
 add column if not exists net_premium numeric(14,2) not null default 0, add column if not exists commission_rate numeric(7,4) not null default 0,
 add column if not exists commission_amount numeric(14,2) not null default 0, add column if not exists broker_margin numeric(14,2) not null default 0,
 add column if not exists client_selling_price numeric(14,2) not null default 0, add column if not exists statutory_charges numeric(14,2) not null default 0,
 add column if not exists rate_version_id uuid references public.pricing_rate_versions(id),
 add column if not exists calculation_snapshot jsonb not null default '{}'::jsonb, add column if not exists template_snapshot jsonb not null default '{}'::jsonb;
alter table public.quotation_items
 add column if not exists net_premium numeric(14,2) not null default 0, add column if not exists commission_rate numeric(7,4) not null default 0,
 add column if not exists commission_amount numeric(14,2) not null default 0, add column if not exists broker_margin numeric(14,2) not null default 0,
 add column if not exists pricing_method text, add column if not exists rate_version_id uuid references public.pricing_rate_versions(id),
 add column if not exists calculation_snapshot jsonb not null default '{}'::jsonb;
alter table public.payments
 add column if not exists verification_status text not null default 'pending' check(verification_status in ('pending','verified','rejected')),
 add column if not exists verified_by uuid references public.profiles(id), add column if not exists verified_at timestamptz,
 add column if not exists proof_storage_path text, add column if not exists installment_id uuid;
create table if not exists public.payment_plans (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id),
 quotation_id uuid references public.quotations(id), policy_id uuid references public.policies(id),
 total_amount numeric(14,2) not null check(total_amount>0), schedule_type text not null check(schedule_type in ('full','standard','custom')),
 schedule_name text, status text not null default 'draft' check(status in ('draft','active','completed','overdue','cancelled')),
 created_by uuid references public.profiles(id), approved_by uuid references public.profiles(id), approved_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(num_nonnulls(quotation_id,policy_id)>=1)
);
create table if not exists public.payment_installments (
 id uuid primary key default gen_random_uuid(), payment_plan_id uuid not null references public.payment_plans(id) on delete cascade,
 installment_number integer not null, due_date date not null, amount_due numeric(14,2) not null check(amount_due>0),
 amount_paid numeric(14,2) not null default 0 check(amount_paid>=0),
 status text not null default 'pending' check(status in ('pending','partially_paid','paid','overdue','waived')),
 created_at timestamptz not null default now(), unique(payment_plan_id,installment_number)
);
alter table public.payments add constraint payments_installment_fk foreign key(installment_id) references public.payment_installments(id);
create table if not exists public.insurer_remittances (
 id uuid primary key default gen_random_uuid(), policy_id uuid references public.policies(id), quotation_id uuid references public.quotations(id),
 insurer_id uuid not null references public.insurers(id), amount numeric(14,2) not null check(amount>0), remittance_reference text,
 remittance_date date, status text not null default 'pending' check(status in ('pending','submitted','confirmed','rejected')),
 proof_storage_path text, recorded_by uuid references public.profiles(id), confirmed_by uuid references public.profiles(id),
 confirmed_at timestamptz, notes text, created_at timestamptz not null default now()
);
create table if not exists public.policy_endorsements (
 id uuid primary key default gen_random_uuid(), policy_id uuid not null references public.policies(id),
 endorsement_number text, endorsement_type text not null, request_description text not null, requested_effective_date date,
 status text not null default 'draft' check(status in ('draft','pending_approval','submitted_to_insurer','awaiting_document','received','verified','rejected','completed')),
 insurer_reference text, insurer_response text, insurer_document_path text, submitted_at timestamptz, received_at timestamptz,
 verified_by uuid references public.profiles(id), verified_at timestamptz, created_by uuid references public.profiles(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.endorsement_items (
 id uuid primary key default gen_random_uuid(), endorsement_id uuid not null references public.policy_endorsements(id) on delete cascade,
 field_name text not null, previous_value text, proposed_value text not null, created_at timestamptz not null default now()
);
create table if not exists public.policy_cancellations (
 id uuid primary key default gen_random_uuid(), policy_id uuid not null references public.policies(id), reason text not null,
 requested_effective_date date, status text not null default 'requested' check(status in ('requested','under_review','submitted_to_insurer','confirmed','rejected','completed')),
 insurer_reference text, insurer_confirmed_at timestamptz, insurer_confirmed_effective_date date,
 premium_paid numeric(14,2) not null default 0, insurer_confirmed_refund numeric(14,2) not null default 0,
 deductions numeric(14,2) not null default 0, approved_by uuid references public.profiles(id), approved_at timestamptz,
 created_by uuid references public.profiles(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.refunds (
 id uuid primary key default gen_random_uuid(), cancellation_id uuid references public.policy_cancellations(id),
 payment_id uuid not null references public.payments(id), client_id uuid not null references public.clients(id),
 amount numeric(14,2) not null check(amount>0), refund_method text not null check(refund_method in ('mpesa','bank_transfer','cash','other')),
 status text not null default 'pending' check(status in ('pending','approved','processing','paid','rejected')),
 refund_reference text, approved_by uuid references public.profiles(id), approved_at timestamptz,
 processed_by uuid references public.profiles(id), processed_at timestamptz, notes text, created_at timestamptz not null default now()
);
create table if not exists public.approval_history (
 id uuid primary key default gen_random_uuid(), entity_type text not null, entity_id uuid not null, action text not null,
 previous_status text, new_status text, reason text, performed_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
alter table public.documents drop constraint if exists documents_document_type_check;
alter table public.documents add constraint documents_document_type_check
 check(document_type in ('quotation','policy','receipt','invoice','identification','endorsement_request','insurer_endorsement','cancellation_request','refund_proof','other'));
alter table public.documents
 add column if not exists endorsement_id uuid references public.policy_endorsements(id),
 add column if not exists cancellation_id uuid references public.policy_cancellations(id),
 add column if not exists issuer_type text not null default 'broker' check(issuer_type in ('broker','insurer','client','other')),
 add column if not exists verification_status text not null default 'not_required' check(verification_status in ('not_required','pending','verified','rejected'));
create or replace function public.enforce_policy_activation_payment()
returns trigger language plpgsql security definer set search_path=''
as $$
declare verified_total numeric(14,2);
begin
 if new.status='active' and (tg_op='INSERT' or old.status is distinct from 'active') then
  select coalesce(sum(p.amount),0) into verified_total from public.payments p
   where p.policy_id=new.id and p.payment_status='confirmed' and p.verification_status='verified';
  if verified_total < new.premium_amount then
   raise exception 'Policy cannot be activated: full premium must be received and admin-verified.';
  end if;
 end if;
 return new;
end; $$;
drop trigger if exists policy_activation_payment_guard on public.policies;
create trigger policy_activation_payment_guard before insert or update of status on public.policies
for each row execute function public.enforce_policy_activation_payment();

drop policy if exists "Staff and admins manage payments" on public.payments;
create policy "Staff and admins view payments" on public.payments for select to authenticated
 using((select public.current_app_role()) in ('admin','staff'));
create policy "Staff and admins record payments" on public.payments for insert to authenticated
 with check((select public.current_app_role()) in ('admin','staff'));
create policy "Admins verify and amend payments" on public.payments for update to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Admins delete payments" on public.payments for delete to authenticated
 using((select public.current_app_role())='admin');

-- RLS is enabled on every added table; staff/admin read access is explicit.
do $$
declare t text;
begin
 foreach t in array array['pricing_rate_versions','motor_comprehensive_rates','motor_third_party_rates','motor_addon_rates','health_rates',
 'commission_rules','selling_price_rules','statutory_charge_rules','payment_plans','payment_installments','insurer_remittances',
 'policy_endorsements','endorsement_items','policy_cancellations','refunds','approval_history'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy %I on public.%I for select to authenticated using ((select public.current_app_role()) in (''admin'',''staff''))',t||'_staff_admin_select',t);
 end loop;
end $$;
create policy "Admins manage pricing rate versions" on public.pricing_rate_versions for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Admins manage motor comprehensive rates" on public.motor_comprehensive_rates for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Admins manage motor third party rates" on public.motor_third_party_rates for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Admins manage motor add-on rates" on public.motor_addon_rates for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Admins manage health rates" on public.health_rates for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Admins manage commission rules" on public.commission_rules for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Admins manage selling price rules" on public.selling_price_rules for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Admins manage statutory charge rules" on public.statutory_charge_rules for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Staff create payment plans" on public.payment_plans for insert to authenticated
 with check((select public.current_app_role()) in ('admin','staff'));
create policy "Staff update draft payment plans" on public.payment_plans for update to authenticated
 using((select public.current_app_role())='admin' or (created_by=(select auth.uid()) and status='draft'))
 with check((select public.current_app_role()) in ('admin','staff'));
create policy "Admins manage payment plans" on public.payment_plans for delete to authenticated
 using((select public.current_app_role())='admin');
create policy "Staff create installments" on public.payment_installments for insert to authenticated
 with check((select public.current_app_role()) in ('admin','staff'));
create policy "Admins manage installments" on public.payment_installments for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Staff record remittances" on public.insurer_remittances for insert to authenticated
 with check((select public.current_app_role()) in ('admin','staff'));
create policy "Admins manage remittances" on public.insurer_remittances for update to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Staff create endorsements" on public.policy_endorsements for insert to authenticated
 with check((select public.current_app_role()) in ('admin','staff'));
create policy "Staff update endorsement workflow" on public.policy_endorsements for update to authenticated
 using((select public.current_app_role()) in ('admin','staff')) with check((select public.current_app_role()) in ('admin','staff'));
create policy "Staff add endorsement items" on public.endorsement_items for insert to authenticated
 with check((select public.current_app_role()) in ('admin','staff'));
create policy "Admins manage endorsement items" on public.endorsement_items for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Staff create cancellation requests" on public.policy_cancellations for insert to authenticated
 with check((select public.current_app_role()) in ('admin','staff'));
create policy "Admins manage cancellation approvals" on public.policy_cancellations for update to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Admins manage refunds" on public.refunds for all to authenticated
 using((select public.current_app_role())='admin') with check((select public.current_app_role())='admin');
create policy "Staff create audit history" on public.approval_history for insert to authenticated
 with check((select public.current_app_role()) in ('admin','staff'));
grant select,insert,update,delete on all tables in schema public to authenticated;
