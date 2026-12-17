-- Programming protocols, Dec 17 (Javi): age counts from D0. The release day is D0 (not D1); the next calendar day (ET)
-- is D1. A shelf life of N days now covers D0 through DN, one calendar day more than before (same for the extended
-- shelf life). Each curve already holds one value per day of age starting on the release day, so every value keeps its
-- day; the curve only gains one day at the end: 60% of the last day's value (at least 5, or 0 after a 0), the rule the
-- app uses when a shelf life is lengthened.

update public.protocol_series
   set curve = curve || (case when curve[array_length(curve, 1)] = 0 then 0
                              else greatest(5, round(curve[array_length(curve, 1)] * 0.6)::int) end),
       updated_by = 'migration 2026-12-17 (age from D0)'
 where shelf_days is not null
   and coalesce(array_length(curve, 1), 0) > 0
   and array_length(curve, 1) = greatest(shelf_days, coalesce(ext_shelf_days, 0));
