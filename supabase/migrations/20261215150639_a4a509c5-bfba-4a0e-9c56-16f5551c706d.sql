ALTER POLICY ann_files_read ON storage.objects TO authenticated
USING (
  bucket_id = 'announcements'
  AND (SELECT auth.uid()) IS NOT NULL
  AND public.is_active_approved_user()
  AND EXISTS (
    SELECT 1 FROM public.announcements a
    WHERE a.id::text = (storage.foldername(storage.objects.name))[1]
      AND (a.image_path = storage.objects.name OR a.attachment_path = storage.objects.name)
      AND (
        private.can_manage_announcement(a.target_filial_ids, a.target_divisionais, a.author_global)
        OR (
          a.active AND current_date BETWEEN a.starts_on AND a.ends_on
          AND private.announcement_targets_me(a.target_filial_ids, a.target_divisionais)
        )
      )
  )
);