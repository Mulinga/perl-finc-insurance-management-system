-- Create a private document storage bucket
INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES (
    'perl-finc-documents',
    'perl-finc-documents',
    FALSE,
    10485760,
    ARRAY[
        'application/pdf',
        'image/jpeg',
        'image/png'
    ]
)
ON CONFLICT (id) DO NOTHING;

-- Allow authenticated staff and administrators to view documents
CREATE POLICY "Staff and admins view documents"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'perl-finc-documents'
    AND (SELECT public.current_app_role()) IN ('admin', 'staff')
);

-- Allow authenticated staff and administrators to upload documents
CREATE POLICY "Staff and admins upload documents"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'perl-finc-documents'
    AND (SELECT public.current_app_role()) IN ('admin', 'staff')
);

-- Allow authenticated staff and administrators to update documents
CREATE POLICY "Staff and admins update documents"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
    bucket_id = 'perl-finc-documents'
    AND (SELECT public.current_app_role()) IN ('admin', 'staff')
)
WITH CHECK (
    bucket_id = 'perl-finc-documents'
    AND (SELECT public.current_app_role()) IN ('admin', 'staff')
);

-- Allow authenticated staff and administrators to delete documents
CREATE POLICY "Staff and admins delete documents"
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'perl-finc-documents'
    AND (SELECT public.current_app_role()) IN ('admin', 'staff')
);