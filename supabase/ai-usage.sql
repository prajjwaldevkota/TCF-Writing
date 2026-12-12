-- Apply once in the Supabase SQL editor. Only aggregate counters leave the server.
begin;
create table if not exists public.ai_usage_daily (
  day date not null,
  model text not null,
  stage text not null check (stage in ('grading','verification')),
  key_source text not null check (key_source in ('primary','backup')),
  calls bigint not null,
  failed bigint not null,
  throttled bigint not null,
  measured bigint not null,
  input_tokens bigint not null,
  output_tokens bigint not null,
  thinking_tokens bigint not null,
  total_tokens bigint not null,
  primary key (day, model, stage, key_source)
);
alter table public.ai_usage_daily enable row level security;
revoke all on public.ai_usage_daily from public, anon, authenticated;
grant select on public.ai_usage_daily to authenticated;
grant select, insert, update on public.ai_usage_daily to service_role;
drop policy if exists usage_admin_read on public.ai_usage_daily;
create policy usage_admin_read on public.ai_usage_daily for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create or replace function public.record_ai_usage(
  p_model text, p_stage text, p_key text, p_status integer,
  p_input bigint, p_output bigint, p_thinking bigint, p_total bigint
) returns void language sql security invoker set search_path = '' as $$
  insert into public.ai_usage_daily as u
    (day,model,stage,key_source,calls,failed,throttled,measured,input_tokens,output_tokens,thinking_tokens,total_tokens)
  values ((now() at time zone 'UTC')::date,p_model,p_stage,p_key,1,
    (p_status not between 200 and 299)::int,(p_status = 429)::int,(p_total is not null)::int,
    p_input,p_output,p_thinking,coalesce(p_total,0))
  on conflict (day,model,stage,key_source) do update set
    calls=u.calls+1, failed=u.failed+excluded.failed, throttled=u.throttled+excluded.throttled,
    measured=u.measured+excluded.measured, input_tokens=u.input_tokens+excluded.input_tokens,
    output_tokens=u.output_tokens+excluded.output_tokens, thinking_tokens=u.thinking_tokens+excluded.thinking_tokens,
    total_tokens=u.total_tokens+excluded.total_tokens;
$$;
revoke all on function public.record_ai_usage(text,text,text,integer,bigint,bigint,bigint,bigint) from public, anon, authenticated;
grant execute on function public.record_ai_usage(text,text,text,integer,bigint,bigint,bigint,bigint) to service_role;
commit;
