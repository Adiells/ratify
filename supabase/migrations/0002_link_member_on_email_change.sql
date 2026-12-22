-- Auto-link public.members.user_id when an admin creates or updates a member's
-- email after that user has already signed in to auth.users.

CREATE OR REPLACE FUNCTION private.link_member_on_email_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  matched_user_id UUID;
BEGIN
  IF TG_OP = 'UPDATE' AND lower(NEW.email) = lower(OLD.email) THEN
    RETURN NEW;
  END IF;

  SELECT u.id
  INTO matched_user_id
  FROM auth.users AS u
  WHERE lower(u.email) = lower(NEW.email)
  LIMIT 1;

  NEW.user_id := matched_user_id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.link_member_on_email_change() FROM PUBLIC;

CREATE OR REPLACE TRIGGER link_member_on_email_change
BEFORE INSERT OR UPDATE OF email ON public.members
FOR EACH ROW
EXECUTE FUNCTION private.link_member_on_email_change();
