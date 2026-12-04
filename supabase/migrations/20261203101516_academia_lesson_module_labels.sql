alter table public.academia_lessons
  add column module_title text
  check (module_title is null or char_length(trim(module_title)) between 1 and 160);
