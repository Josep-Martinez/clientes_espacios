ALTER TABLE buqfit.professionals
  ADD COLUMN IF NOT EXISTS specialties text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS client_groups text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS intro_video_url text
    CHECK (intro_video_url IS NULL OR intro_video_url ~ '^https://(www[.])?(youtube[.]com|youtu[.]be|vimeo[.]com)(/|$)');

ALTER TABLE buqfit.services
  ADD COLUMN IF NOT EXISTS preparation_notes text NOT NULL DEFAULT ''
    CHECK (char_length(preparation_notes) <= 500),
  ADD COLUMN IF NOT EXISTS cancellation_notice_hours integer NOT NULL DEFAULT 24
    CHECK (cancellation_notice_hours BETWEEN 0 AND 720),
  ADD COLUMN IF NOT EXISTS reschedule_notice_hours integer NOT NULL DEFAULT 24
    CHECK (reschedule_notice_hours BETWEEN 0 AND 720);

CREATE TABLE IF NOT EXISTS buqfit.professional_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES buqfit.professionals(id) ON DELETE CASCADE,
  media_kind text NOT NULL CHECK (media_kind IN ('avatar', 'gallery')),
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 160),
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  content bytea NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 4194304),
  position smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 8),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS professional_media_single_avatar_idx
  ON buqfit.professional_media(professional_id)
  WHERE media_kind='avatar';
CREATE INDEX IF NOT EXISTS professional_media_gallery_idx
  ON buqfit.professional_media(professional_id,position,created_at)
  WHERE media_kind='gallery';

CREATE TABLE IF NOT EXISTS buqfit.professional_spaces (
  professional_id uuid NOT NULL REFERENCES buqfit.professionals(id) ON DELETE CASCADE,
  space_id uuid NOT NULL REFERENCES buqfit.spaces(id) ON DELETE CASCADE,
  declared_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (professional_id,space_id)
);
CREATE INDEX IF NOT EXISTS professional_spaces_space_idx
  ON buqfit.professional_spaces(space_id,professional_id);

CREATE TABLE IF NOT EXISTS buqfit.professional_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES buqfit.professionals(id) ON DELETE CASCADE,
  booking_occurrence_id uuid NOT NULL UNIQUE
    REFERENCES buqfit.booking_occurrences(id) ON DELETE CASCADE,
  client_actor_id uuid NOT NULL REFERENCES buqfit.actors(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL CHECK (char_length(body) BETWEEN 10 AND 1200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS professional_reviews_public_idx
  ON buqfit.professional_reviews(professional_id,created_at DESC);

GRANT SELECT, INSERT, DELETE ON buqfit.professional_media TO buqfit_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON buqfit.professional_spaces TO buqfit_runtime;
GRANT SELECT, INSERT ON buqfit.professional_reviews TO buqfit_runtime;
GRANT UPDATE (headline,bio,specialties,client_groups,intro_video_url,rating,review_count)
  ON buqfit.professionals TO buqfit_runtime;
GRANT UPDATE (years_experience,languages)
  ON buqfit.professionals TO buqfit_runtime;
GRANT INSERT (
  professional_id,slug,name,category,description,service_format,duration_minutes,
  price_cents,modalities,required_equipment,group_capacity,class_activity,
  qualification_scope_code,qualification_required,territory_code,serves_minors,
  preparation_notes,cancellation_notice_hours,reschedule_notice_hours
) ON buqfit.services TO buqfit_runtime;
GRANT UPDATE (
  name,category,description,service_format,duration_minutes,price_cents,modalities,
  required_equipment,group_capacity,class_activity,preparation_notes,
  qualification_scope_code,cancellation_notice_hours,reschedule_notice_hours
) ON buqfit.services TO buqfit_runtime;
