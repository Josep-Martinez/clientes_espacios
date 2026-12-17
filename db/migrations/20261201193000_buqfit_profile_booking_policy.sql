ALTER TABLE buqfit.booking_occurrences
  ADD COLUMN IF NOT EXISTS cancellation_notice_hours integer NOT NULL DEFAULT 24
    CHECK (cancellation_notice_hours BETWEEN 0 AND 720);

UPDATE buqfit.booking_occurrences b
   SET cancellation_notice_hours=s.cancellation_notice_hours
  FROM buqfit.orders o
  JOIN buqfit.services s ON s.id=o.service_id
 WHERE b.order_id=o.id;

ALTER TABLE buqfit.professionals
  DROP CONSTRAINT IF EXISTS professionals_intro_video_url_check;
ALTER TABLE buqfit.professionals
  ADD CONSTRAINT professional_intro_video_https_url_check
  CHECK (
    intro_video_url IS NULL OR
    intro_video_url ~ '^https://(www[.])?(youtube[.]com|youtu[.]be|vimeo[.]com)(/|$)'
  );

GRANT UPDATE (public_zone) ON buqfit.professionals TO buqfit_runtime;
GRANT UPDATE (serves_minors) ON buqfit.services TO buqfit_runtime;
