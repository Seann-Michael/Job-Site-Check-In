-- The customer review page can only read what this function returns. It left out
-- the heading, text, button, thank-you, logo and embed fields, so anything set
-- in the review page editor never reached a customer.
-- reviewGateThreshold is no longer returned: the page offers every customer the
-- same choices whatever they rate.
CREATE OR REPLACE FUNCTION public.review_request_public(p_id uuid)
RETURNS TABLE (id uuid, business_id uuid, customer_name text, project_name text,
               business_name text, settings jsonb, address jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT rr.id, rr.business_id, rr.customer_name, rr.project_name, b.name,
         jsonb_strip_nulls(jsonb_build_object(
           'reviewGateGoogleUrl', COALESCE(NULLIF(b.settings->'reviewGateGoogleUrl', '""'::jsonb), b.google_my_business->'review_url'),
           'reviewGateVideoUrl',        b.settings->'reviewGateVideoUrl',
           'reviewGateIframeCode',      b.settings->'reviewGateIframeCode',
           'reviewGateMessage',         b.settings->'reviewGateMessage',
           'reviewGateHeading',         b.settings->'reviewGateHeading',
           'reviewGateTitle',           b.settings->'reviewGateTitle',
           'reviewGateDescription',     b.settings->'reviewGateDescription',
           'reviewGateButtonText',      b.settings->'reviewGateButtonText',
           'reviewGateThankYouMessage', b.settings->'reviewGateThankYouMessage',
           'reviewGateLogoUrl',         b.settings->'reviewGateLogoUrl',
           'businessLogo',              b.settings->'businessLogo',
           'projectDescription',        b.settings->'projectDescription',
           'logoUrl',                   b.settings->'logoUrl',
           'primaryColor',              b.settings->'primaryColor',
           'address',                   b.settings->'address',
           'city',                      b.settings->'city',
           'state',                     b.settings->'state'
         )),
         jsonb_strip_nulls(jsonb_build_object('city', b.address->'city', 'state', b.address->'state'))
  FROM public.review_requests rr JOIN public.businesses b ON b.id = rr.business_id
  WHERE rr.id = p_id;
$$;

REVOKE ALL ON FUNCTION public.review_request_public(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_request_public(uuid) TO anon, authenticated;
