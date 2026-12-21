-- Perl Finc demo seed data
-- All people and transactions below are fictional demonstration records.
-- Safe to re-run: master data uses ON CONFLICT; transactional records are checked before insert.

INSERT INTO public.insurance_categories (name, description)
VALUES
  ('Motor', 'Private and commercial motor insurance'),
  ('Medical', 'Individual and group medical cover'),
  ('Property', 'Domestic and commercial property protection'),
  ('Travel', 'Local and international travel cover')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.insurers (name, contact_email, contact_phone, website, integration_status, api_notes)
VALUES
  ('Jubilee Insurance', 'demo@jubilee.example', '+254700000101', 'https://jubileeinsurance.com/ke/', 'manual', 'Demo record. Quotations captured manually pending approved integration access.'),
  ('APA Insurance', 'demo@apa.example', '+254700000102', 'https://www.apainsurance.org/', 'manual', 'Demo record. Quotations captured manually pending approved integration access.'),
  ('Britam', 'demo@britam.example', '+254700000103', 'https://ke.britam.com/', 'manual', 'Demo record. Quotations captured manually pending approved integration access.')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.insurance_products (insurer_id, category_id, name, description)
SELECT i.id, c.id, v.product_name, v.description
FROM (VALUES
  ('Jubilee Insurance', 'Motor', 'Private Motor Comprehensive', 'Illustrative comprehensive cover for private vehicles.'),
  ('APA Insurance', 'Motor', 'Motor Private Third Party', 'Illustrative third-party motor cover.'),
  ('Britam', 'Medical', 'Afya Tele Family', 'Illustrative family medical cover.'),
  ('Jubilee Insurance', 'Property', 'Domestic Package', 'Illustrative household and contents cover.'),
  ('APA Insurance', 'Travel', 'Worldwide Travel Cover', 'Illustrative travel protection.')
) AS v(insurer_name, category_name, product_name, description)
JOIN public.insurers i ON i.name = v.insurer_name
JOIN public.insurance_categories c ON c.name = v.category_name
ON CONFLICT (insurer_id, name) DO NOTHING;

DO $$
DECLARE
  v_admin UUID;
  v_motor UUID;
  v_medical UUID;
  v_property UUID;
  v_jubilee UUID;
  v_apa UUID;
  v_britam UUID;
  v_motor_product UUID;
  v_medical_product UUID;
  v_property_product UUID;
  v_client_a UUID;
  v_client_b UUID;
  v_client_c UUID;
  v_client_d UUID;
  v_quote_a UUID;
  v_quote_b UUID;
  v_quote_c UUID;
  v_policy_a UUID;
  v_policy_b UUID;
BEGIN
  SELECT id INTO v_admin FROM public.profiles WHERE email = 'admin@perlfincsolutions.co.ke' LIMIT 1;
  IF v_admin IS NULL THEN
    RAISE EXCEPTION 'admin@perlfincsolutions.co.ke profile not found: create that Auth user first';
  END IF;
  SELECT id INTO v_motor FROM public.insurance_categories WHERE name = 'Motor';
  SELECT id INTO v_medical FROM public.insurance_categories WHERE name = 'Medical';
  SELECT id INTO v_property FROM public.insurance_categories WHERE name = 'Property';
  SELECT id INTO v_jubilee FROM public.insurers WHERE name = 'Jubilee Insurance';
  SELECT id INTO v_apa FROM public.insurers WHERE name = 'APA Insurance';
  SELECT id INTO v_britam FROM public.insurers WHERE name = 'Britam';
  SELECT id INTO v_motor_product FROM public.insurance_products WHERE insurer_id = v_jubilee AND name = 'Private Motor Comprehensive';
  SELECT id INTO v_medical_product FROM public.insurance_products WHERE insurer_id = v_britam AND name = 'Afya Tele Family';
  SELECT id INTO v_property_product FROM public.insurance_products WHERE insurer_id = v_jubilee AND name = 'Domestic Package';

  SELECT id INTO v_client_a FROM public.clients WHERE phone = '+254711000101' LIMIT 1;
  IF v_client_a IS NULL THEN
    INSERT INTO public.clients (client_type, first_name, last_name, email, phone, national_id, kra_pin, postal_address, physical_address, notes, created_by)
    VALUES ('individual','Amina','Njoroge','amina.njoroge@example.test','+254711000101','DEMO-ID-001','DEMO-PIN-001','P.O. Box 10001-00100, Nairobi','Kilimani, Nairobi','DEMO DATA — fictional client for workflow demonstration.',v_admin)
    RETURNING id INTO v_client_a;
  END IF;

  SELECT id INTO v_client_b FROM public.clients WHERE phone = '+254711000102' LIMIT 1;
  IF v_client_b IS NULL THEN
    INSERT INTO public.clients (client_type, first_name, last_name, email, phone, national_id, kra_pin, postal_address, physical_address, notes, created_by)
    VALUES ('individual','David','Mwangi','david.mwangi@example.test','+254711000102','DEMO-ID-002','DEMO-PIN-002','P.O. Box 20002-00100, Nairobi','South B, Nairobi','DEMO DATA — fictional client for workflow demonstration.',v_admin)
    RETURNING id INTO v_client_b;
  END IF;

  SELECT id INTO v_client_c FROM public.clients WHERE phone = '+254711000103' LIMIT 1;
  IF v_client_c IS NULL THEN
    INSERT INTO public.clients (client_type, company_name, email, phone, kra_pin, postal_address, physical_address, contact_person, notes, created_by)
    VALUES ('corporate','Acacia Supplies Ltd','accounts@acaciasupplies.example.test','+254711000103','DEMO-PIN-003','P.O. Box 30003-00100, Nairobi','Industrial Area, Nairobi','Grace Wanjiku','DEMO DATA — fictional corporate client for workflow demonstration.',v_admin)
    RETURNING id INTO v_client_c;
  END IF;

  SELECT id INTO v_client_d FROM public.clients WHERE phone = '+254711000104' LIMIT 1;
  IF v_client_d IS NULL THEN
    INSERT INTO public.clients (client_type, first_name, last_name, email, phone, national_id, kra_pin, postal_address, physical_address, notes, created_by)
    VALUES ('individual','Mercy','Atieno','mercy.atieno@example.test','+254711000104','DEMO-ID-004','DEMO-PIN-004','P.O. Box 40004-00100, Nairobi','Rongai, Kajiado','DEMO DATA — fictional client for workflow demonstration.',v_admin)
    RETURNING id INTO v_client_d;
  END IF;

  SELECT id INTO v_quote_a FROM public.quotations WHERE quotation_number = 'DEMO-Q-2026-001';
  IF v_quote_a IS NULL THEN
    INSERT INTO public.quotations (quotation_number, client_id, status, quotation_date, valid_until, quoted_total, currency, notes, created_by)
    VALUES ('DEMO-Q-2026-001',v_client_a,'shared',CURRENT_DATE-3,CURRENT_DATE+11,48500,'KES','DEMO DATA — illustrative motor insurance comparison. Not an insurer-issued offer.',v_admin)
    RETURNING id INTO v_quote_a;
    INSERT INTO public.quotation_items (quotation_id, insurer_id, product_id, coverage_description, premium, taxes, levies, fees, terms_and_conditions, insurer_reference)
    VALUES
      (v_quote_a,v_jubilee,v_motor_product,'Comprehensive motor cover; illustrative limits and excesses.',42000,3360,2520,620,'Illustrative terms only. Confirm actual benefits, exclusions and excess with insurer.','DEMO-JUB-MOT-001'),
      (v_quote_a,v_apa,NULL,'Third-party alternative; illustrative option.',18000,1440,1080,500,'Illustrative terms only. Confirm actual benefits and limits with insurer.','DEMO-APA-MOT-001');
  END IF;

  SELECT id INTO v_quote_b FROM public.quotations WHERE quotation_number = 'DEMO-Q-2026-002';
  IF v_quote_b IS NULL THEN
    INSERT INTO public.quotations (quotation_number, client_id, status, quotation_date, valid_until, quoted_total, currency, notes, created_by)
    VALUES ('DEMO-Q-2026-002',v_client_c,'pending',CURRENT_DATE-1,CURRENT_DATE+13,126000,'KES','DEMO DATA — sample group medical quotation awaiting client review.',v_admin)
    RETURNING id INTO v_quote_b;
    INSERT INTO public.quotation_items (quotation_id, insurer_id, product_id, coverage_description, premium, taxes, levies, fees, terms_and_conditions, insurer_reference)
    VALUES
      (v_quote_b,v_britam,v_medical_product,'Illustrative group medical package.',110000,8800,6600,600,'Illustrative benefits only. Subject to underwriting and insurer confirmation.','DEMO-BRI-MED-002');
  END IF;

  SELECT id INTO v_quote_c FROM public.quotations WHERE quotation_number = 'DEMO-Q-2026-003';
  IF v_quote_c IS NULL THEN
    INSERT INTO public.quotations (quotation_number, client_id, status, quotation_date, valid_until, quoted_total, currency, notes, created_by)
    VALUES ('DEMO-Q-2026-003',v_client_b,'accepted',CURRENT_DATE-8,CURRENT_DATE+6,18750,'KES','DEMO DATA — accepted illustrative domestic package quote.',v_admin)
    RETURNING id INTO v_quote_c;
    INSERT INTO public.quotation_items (quotation_id, insurer_id, product_id, coverage_description, premium, taxes, levies, fees, terms_and_conditions, insurer_reference)
    VALUES (v_quote_c,v_jubilee,v_property_product,'Illustrative domestic package cover.',16000,1280,960,510,'Illustrative terms only. Subject to insurer confirmation.','DEMO-JUB-PROP-003');
  END IF;

  -- Starts 'pending'; the verified payment below issues it (full premium must be received and admin-verified).
  SELECT id INTO v_policy_a FROM public.policies WHERE policy_number = 'DEMO-POL-2026-001' AND insurer_id = v_jubilee;
  IF v_policy_a IS NULL THEN
    INSERT INTO public.policies (policy_number, client_id, insurer_id, product_id, quotation_id, status, start_date, end_date, premium_amount, notes, recorded_by)
    VALUES ('DEMO-POL-2026-001',v_client_b,v_jubilee,v_property_product,v_quote_c,'pending',CURRENT_DATE-5,CURRENT_DATE+360,18750,'DEMO DATA — sample policy record. Not an issued insurance contract.',v_admin)
    RETURNING id INTO v_policy_a;
  END IF;

  SELECT id INTO v_policy_b FROM public.policies WHERE policy_number = 'DEMO-POL-2026-002' AND insurer_id = v_britam;
  IF v_policy_b IS NULL THEN
    INSERT INTO public.policies (policy_number, client_id, insurer_id, product_id, status, start_date, end_date, premium_amount, notes, recorded_by)
    VALUES ('DEMO-POL-2026-002',v_client_c,v_britam,v_medical_product,'pending',CURRENT_DATE+2,CURRENT_DATE+367,126000,'DEMO DATA — sample pending policy record. Not an issued insurance contract.',v_admin)
    RETURNING id INTO v_policy_b;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE transaction_reference = 'DEMO-MPESA-001') THEN
    INSERT INTO public.payments (client_id, quotation_id, policy_id, amount, payment_method, payment_status, verification_status, needs_review, verified_by, verified_at, transaction_reference, payment_date, notes, recorded_by)
    VALUES (v_client_b,v_quote_c,v_policy_a,18750,'mpesa','confirmed','verified',false,v_admin,NOW()-INTERVAL '4 days','DEMO-MPESA-001',NOW()-INTERVAL '4 days','DEMO DATA — illustrative payment; no real funds were transferred.',v_admin);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE transaction_reference = 'DEMO-BANK-002') THEN
    INSERT INTO public.payments (client_id, quotation_id, policy_id, amount, payment_method, payment_status, transaction_reference, payment_date, notes, recorded_by)
    VALUES (v_client_c,v_quote_b,v_policy_b,50000,'bank_transfer','pending','DEMO-BANK-002',NOW()-INTERVAL '1 day','DEMO DATA — illustrative pending payment; no real funds were transferred.',v_admin);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.renewals WHERE policy_id = v_policy_a AND due_date = CURRENT_DATE+30) THEN
    INSERT INTO public.renewals (policy_id, due_date, status, notes, created_by)
    VALUES (v_policy_a,CURRENT_DATE+30,'upcoming','DEMO DATA — sample renewal reminder.',v_admin);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.renewals WHERE policy_id = v_policy_b AND due_date = CURRENT_DATE+45) THEN
    INSERT INTO public.renewals (policy_id, due_date, status, notes, created_by)
    VALUES (v_policy_b,CURRENT_DATE+45,'upcoming','DEMO DATA — sample renewal reminder.',v_admin);
  END IF;
END $$;
