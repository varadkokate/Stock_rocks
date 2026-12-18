-- Private bucket for strategy PDFs. Object path convention: <user_id>/<strategy_id>/<filename>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('strategy-pdfs', 'strategy-pdfs', false, 10485760, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = array['application/pdf'];

create policy "pdf_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'strategy-pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "pdf_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'strategy-pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "pdf_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'strategy-pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "pdf_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'strategy-pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
