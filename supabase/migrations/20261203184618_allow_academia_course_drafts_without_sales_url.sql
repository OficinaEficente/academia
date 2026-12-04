alter table public.academia_courses
  add constraint academia_courses_published_sales_url_check
    check (not published or sales_url is not null),
  alter column sales_url drop not null;
