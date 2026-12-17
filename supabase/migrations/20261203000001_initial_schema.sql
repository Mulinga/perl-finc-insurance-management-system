
-- ============================================================
-- PERL FINC INSURANCE BROKERAGE MANAGEMENT SYSTEM
-- Migration: 001 - Initial database schema
-- Access model: Administrator + Staff
-- ============================================================

-- 1. USER ROLES
CREATE TYPE public.app_role AS ENUM ('admin', 'staff');

-- 2. STAFF PROFILES
CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    role public.app_role NOT NULL DEFAULT 'staff',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create a staff profile automatically when an Auth user is created.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name, email)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', 'Staff User'),
        NEW.email
    );
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Helper function for checking the signed-in user's role.
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS public.app_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT role
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND is_active = TRUE
    LIMIT 1;
$$;

-- 3. CLIENTS
CREATE TABLE public.clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_type TEXT NOT NULL CHECK (client_type IN ('individual', 'corporate')),
    first_name TEXT,
    last_name TEXT,
    company_name TEXT,
    email TEXT,
    phone TEXT NOT NULL,
    national_id TEXT,
    kra_pin TEXT,
    postal_address TEXT,
    physical_address TEXT,
    contact_person TEXT,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        (client_type = 'individual'
            AND first_name IS NOT NULL
            AND last_name IS NOT NULL)
        OR
        (client_type = 'corporate'
            AND company_name IS NOT NULL)
    )
);

CREATE INDEX idx_clients_phone ON public.clients(phone);
CREATE INDEX idx_clients_email ON public.clients(email);

-- 4. INSURERS
CREATE TABLE public.insurers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    contact_email TEXT,
    contact_phone TEXT,
    website TEXT,
    address TEXT,
    integration_status TEXT NOT NULL DEFAULT 'manual'
        CHECK (integration_status IN ('manual', 'available', 'testing', 'active', 'unavailable')),
    api_notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. INSURANCE CATEGORIES
CREATE TABLE public.insurance_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. INSURANCE PRODUCTS
CREATE TABLE public.insurance_products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    insurer_id UUID NOT NULL REFERENCES public.insurers(id),
    category_id UUID NOT NULL REFERENCES public.insurance_categories(id),
    name TEXT NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (insurer_id, name)
);

-- 7. QUOTATIONS
CREATE TABLE public.quotations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_number TEXT NOT NULL UNIQUE,
    client_id UUID NOT NULL REFERENCES public.clients(id),
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'pending', 'shared', 'accepted', 'rejected', 'expired', 'converted')),
    quotation_date DATE NOT NULL DEFAULT CURRENT_DATE,
    valid_until DATE,
    quoted_total NUMERIC(14,2) NOT NULL DEFAULT 0
        CHECK (quoted_total >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'KES',
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_quotations_client ON public.quotations(client_id);
CREATE INDEX idx_quotations_status ON public.quotations(status);

-- 8. QUOTATION OPTIONS
CREATE TABLE public.quotation_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_id UUID NOT NULL REFERENCES public.quotations(id) ON DELETE CASCADE,
    insurer_id UUID NOT NULL REFERENCES public.insurers(id),
    product_id UUID REFERENCES public.insurance_products(id),
    coverage_description TEXT,
    premium NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (premium >= 0),
    taxes NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (taxes >= 0),
    levies NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (levies >= 0),
    fees NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (fees >= 0),
    total_premium NUMERIC(14,2)
        GENERATED ALWAYS AS (premium + taxes + levies + fees) STORED,
    terms_and_conditions TEXT,
    insurer_reference TEXT,
    is_selected BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_quotation_items_quotation
    ON public.quotation_items(quotation_id);

-- 9. POLICIES
CREATE TABLE public.policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    policy_number TEXT NOT NULL,
    client_id UUID NOT NULL REFERENCES public.clients(id),
    insurer_id UUID NOT NULL REFERENCES public.insurers(id),
    product_id UUID REFERENCES public.insurance_products(id),
    quotation_id UUID REFERENCES public.quotations(id),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'expired', 'cancelled', 'lapsed')),
    start_date DATE,
    end_date DATE,
    premium_amount NUMERIC(14,2) NOT NULL DEFAULT 0
        CHECK (premium_amount >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'KES',
    notes TEXT,
    recorded_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (insurer_id, policy_number),
    CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE INDEX idx_policies_client ON public.policies(client_id);
CREATE INDEX idx_policies_end_date ON public.policies(end_date);
CREATE INDEX idx_policies_status ON public.policies(status);

-- 10. PAYMENTS
CREATE TABLE public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES public.clients(id),
    quotation_id UUID REFERENCES public.quotations(id),
    policy_id UUID REFERENCES public.policies(id),
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    currency CHAR(3) NOT NULL DEFAULT 'KES',
    payment_method TEXT NOT NULL
        CHECK (payment_method IN ('mpesa', 'bank_transfer', 'cash', 'card', 'other')),
    payment_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (payment_status IN ('pending', 'confirmed', 'failed', 'refunded')),
    transaction_reference TEXT,
    payment_date TIMESTAMPTZ,
    notes TEXT,
    recorded_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payments_client ON public.payments(client_id);
CREATE INDEX idx_payments_policy ON public.payments(policy_id);
CREATE INDEX idx_payments_reference ON public.payments(transaction_reference);

-- 11. DOCUMENTS
-- Files will be stored in a private Supabase Storage bucket.
-- This table stores their metadata and Storage paths.
CREATE TABLE public.documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES public.clients(id),
    quotation_id UUID REFERENCES public.quotations(id),
    policy_id UUID REFERENCES public.policies(id),
    payment_id UUID REFERENCES public.payments(id),
    document_type TEXT NOT NULL
        CHECK (document_type IN ('quotation', 'policy', 'receipt', 'invoice', 'identification', 'other')),
    file_name TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    mime_type TEXT,
    uploaded_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        num_nonnulls(quotation_id, policy_id, payment_id) <= 1
    )
);

CREATE INDEX idx_documents_client ON public.documents(client_id);

-- 12. RENEWALS
CREATE TABLE public.renewals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    policy_id UUID NOT NULL REFERENCES public.policies(id),
    due_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'upcoming'
        CHECK (status IN ('upcoming', 'contacted', 'in_progress', 'renewed', 'not_renewing', 'expired')),
    reminder_sent_at TIMESTAMPTZ,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_renewals_due_date ON public.renewals(due_date);
CREATE INDEX idx_renewals_status ON public.renewals(status);

-- 13. UPDATED_AT TRIGGER FUNCTION
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER set_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_clients_updated_at
BEFORE UPDATE ON public.clients
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_insurers_updated_at
BEFORE UPDATE ON public.insurers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_products_updated_at
BEFORE UPDATE ON public.insurance_products
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_quotations_updated_at
BEFORE UPDATE ON public.quotations
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_policies_updated_at
BEFORE UPDATE ON public.policies
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 14. ENABLE ROW LEVEL SECURITY
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurance_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurance_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.renewals ENABLE ROW LEVEL SECURITY;

-- 15. PROFILE ACCESS
CREATE POLICY "Users can view their own profile"
ON public.profiles FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()));

CREATE POLICY "Admins can view all profiles"
ON public.profiles FOR SELECT TO authenticated
USING ((SELECT public.current_app_role()) = 'admin');

CREATE POLICY "Admins can update profiles"
ON public.profiles FOR UPDATE TO authenticated
USING ((SELECT public.current_app_role()) = 'admin')
WITH CHECK ((SELECT public.current_app_role()) = 'admin');

-- 16. BUSINESS RECORD ACCESS
-- Both administrators and staff can manage operational records.

CREATE POLICY "Staff and admins manage clients"
ON public.clients FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'))
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

CREATE POLICY "Staff and admins manage quotations"
ON public.quotations FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'))
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

CREATE POLICY "Staff and admins manage quotation items"
ON public.quotation_items FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'))
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

CREATE POLICY "Staff and admins manage policies"
ON public.policies FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'))
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

CREATE POLICY "Staff and admins manage payments"
ON public.payments FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'))
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

CREATE POLICY "Staff and admins manage documents"
ON public.documents FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'))
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

CREATE POLICY "Staff and admins manage renewals"
ON public.renewals FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'))
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

-- 17. MASTER DATA ACCESS
-- Staff can read master data. Only administrators can change it.

CREATE POLICY "Authenticated users can view insurers"
ON public.insurers FOR SELECT TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'));

CREATE POLICY "Admins manage insurers"
ON public.insurers FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) = 'admin')
WITH CHECK ((SELECT public.current_app_role()) = 'admin');

CREATE POLICY "Authenticated users can view categories"
ON public.insurance_categories FOR SELECT TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'));

CREATE POLICY "Admins manage categories"
ON public.insurance_categories FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) = 'admin')
WITH CHECK ((SELECT public.current_app_role()) = 'admin');

CREATE POLICY "Authenticated users can view products"
ON public.insurance_products FOR SELECT TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'));

CREATE POLICY "Admins manage products"
ON public.insurance_products FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) = 'admin')
WITH CHECK ((SELECT public.current_app_role()) = 'admin');

-- 18. DATABASE PRIVILEGES
GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON ALL TABLES IN SCHEMA public
TO authenticated;

-- ============================================================
-- END OF INITIAL SCHEMA
-- ============================================================
