-- Trigger helper must not be callable through /rest/v1/rpc by anon or signed-in users.
revoke execute on function public.update_app_config_timestamp() from public, anon, authenticated;
