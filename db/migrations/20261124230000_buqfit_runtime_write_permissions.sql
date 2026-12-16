-- The runtime may edit professional preferences and acquire row locks for allocation keys.
GRANT UPDATE ON buqfit.professional_preferences, buqfit.resource_day_locks TO buqfit_runtime;
