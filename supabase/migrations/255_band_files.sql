-- ============================================================================
-- 255: the band's shared files (audit 12-15 D-20, owner decision 12-15)
-- ----------------------------------------------------------------------------
-- A place for the band's files that belong to no song: the venue's load-in
-- PDF, a stage plot, the band's W-9, press photos, a horn arrangement.
--
--   band_files   one row per file: name, type, size, who uploaded it, and
--                ref = sb://band-files/<band id>/<file>, in the private
--                bucket band-files.
--
-- Who: the band's active members see and download them; its admins upload,
-- rename and delete. Subs are not band members (band_deputies), so they see
-- none (privacy rule: a sub sees only their gig). Fees and contracts stay
-- where they are (Contracts is admin-only and unchanged).
--
-- Additive: a new table, a new bucket and its policies. No existing table,
-- policy or grant changes. Grants: authenticated SELECT, INSERT, UPDATE,
-- DELETE (RLS decides); anon nothing (101). Safe to run more than once.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.band_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  mime text CHECK (mime IS NULL OR char_length(mime) <= 120),
  size bigint CHECK (size IS NULL OR size >= 0),
  ref text NOT NULL CHECK (ref LIKE 'sb://band-files/%'),
  uploaded_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- The file must sit in its own band's folder.
  CONSTRAINT band_files_own_folder CHECK (split_part(substr(ref, 17), '/', 1) = band_id::text)
);

CREATE INDEX IF NOT EXISTS band_files_band_idx ON public.band_files (band_id, created_at DESC);

ALTER TABLE public.band_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.band_files FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.band_files TO authenticated;

DROP POLICY IF EXISTS band_files_member_select ON public.band_files;
DROP POLICY IF EXISTS band_files_admin_insert ON public.band_files;
DROP POLICY IF EXISTS band_files_admin_update ON public.band_files;
DROP POLICY IF EXISTS band_files_admin_delete ON public.band_files;
CREATE POLICY band_files_member_select ON public.band_files
  FOR SELECT TO authenticated USING (band_id::text = ANY (public.bw_my_band_ids()));
CREATE POLICY band_files_admin_insert ON public.band_files
  FOR INSERT TO authenticated WITH CHECK (public.bw_is_band_admin(band_id) AND uploaded_by = auth.uid());
CREATE POLICY band_files_admin_update ON public.band_files
  FOR UPDATE TO authenticated USING (public.bw_is_band_admin(band_id)) WITH CHECK (public.bw_is_band_admin(band_id));
CREATE POLICY band_files_admin_delete ON public.band_files
  FOR DELETE TO authenticated USING (public.bw_is_band_admin(band_id));

-- A rename keeps the file where it is: band, ref and uploader never change.
CREATE OR REPLACE FUNCTION public.bw_trg_touch_band_file()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.band_id := OLD.band_id;
  NEW.ref := OLD.ref;
  NEW.uploaded_by := OLD.uploaded_by;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS band_files_touch ON public.band_files;
CREATE TRIGGER band_files_touch BEFORE UPDATE ON public.band_files
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_touch_band_file();

-- --------------------------------------------------------------- storage --

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'band-files', 'band-files', false, 52428800,
  ARRAY[
    'application/pdf', 'image/png', 'image/jpeg', 'image/heic', 'image/webp',
    'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/wav', 'audio/x-wav',
    'text/plain', 'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/msword', 'application/vnd.ms-excel'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- <band id>/<file>: the band's members read, its admins write.
DROP POLICY IF EXISTS bw_band_files_member_select ON storage.objects;
DROP POLICY IF EXISTS bw_band_files_admin_insert ON storage.objects;
DROP POLICY IF EXISTS bw_band_files_admin_delete ON storage.objects;
CREATE POLICY bw_band_files_member_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'band-files' AND (storage.foldername(name))[1] = ANY (public.bw_my_band_ids()));
CREATE POLICY bw_band_files_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'band-files'
    AND (storage.foldername(name))[1] = ANY (public.bw_my_band_ids())
    AND public.bw_is_band_admin(((storage.foldername(name))[1])::uuid)
  );
CREATE POLICY bw_band_files_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'band-files'
    AND (storage.foldername(name))[1] = ANY (public.bw_my_band_ids())
    AND public.bw_is_band_admin(((storage.foldername(name))[1])::uuid)
  );

COMMIT;
