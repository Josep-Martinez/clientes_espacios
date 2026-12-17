CREATE TABLE buqfit.client_profiles (
  actor_id uuid PRIMARY KEY REFERENCES buqfit.actors(id) ON DELETE CASCADE,
  contact_method text NOT NULL CHECK (contact_method IN ('email', 'phone')),
  contact_value text NOT NULL CHECK (length(contact_value) BETWEEN 6 AND 254),
  preferred_location_id uuid NOT NULL REFERENCES buqfit.locations(id),
  service_interests text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (contact_method='email' AND contact_value=lower(btrim(contact_value))
      AND contact_value ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
    OR
    (contact_method='phone' AND contact_value ~ '^\+?[1-9][0-9]{7,14}$')
  ),
  CHECK (
    cardinality(service_interests) BETWEEN 1 AND 12
    AND array_position(service_interests, NULL) IS NULL
  )
);

COMMENT ON TABLE buqfit.client_profiles IS
  'Private customer preferences used to personalize discovery and require complete contact details before booking.';

GRANT SELECT, INSERT, UPDATE ON buqfit.client_profiles TO buqfit_runtime;
GRANT UPDATE (display_name) ON buqfit.actors TO buqfit_runtime;
