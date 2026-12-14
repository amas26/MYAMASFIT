# MYAMASFIT

Website responsive në shqip për plane stërvitore, klientë, trajnerë, nutricionistë, palestra dhe administrim.

## Funksionet

- Regjistrim, hyrje, dalje dhe rivendosje fjalëkalimi përmes Supabase Auth.
- Panel klienti për eksplorimin e planeve/ekspertëve/palestrave dhe dërgimin e kërkesave të rezervimit.
- Panel administratori për katalogun, publikimin, anëtarët dhe statuset e rezervimeve.
- Siguria e roleve dhe të dhënave zbatohet me Row Level Security në Supabase.

## Konfigurimi i Supabase (i nevojshëm për llogari reale)

1. Krijo një projekt në [supabase.com](https://supabase.com/).
2. Te **SQL Editor**, ekzekuto `supabase-schema.sql`.
3. Te **Project Settings → API**, kopjo **Project URL** dhe **anon/publishable key** te `supabase-config.js`.
   Mos vendos kurrë `service_role` key në website.
4. Te **Authentication → URL Configuration**, vendos `https://amas26.github.io/MYAMASFIT/` si Site URL dhe shto URL-në e faqes në Redirect URLs.
5. Publiko ndryshimet në GitHub; workflow-i GitHub Pages deploy-on automatikisht.
6. Krijo llogarinë tënde përmes `auth.html` dhe konfirmo email-in. Pastaj, te SQL Editor i Supabase, përdor:

   ```sql
   insert into public.admin_users (user_id)
   select id from auth.users where lower(email) = lower('EMAILI_YT')
   on conflict (user_id) do nothing;

   update public.profiles set role = 'admin'
   where id = (select id from auth.users where lower(email) = lower('EMAILI_YT'));
   ```

   Zëvendëso `EMAILI_YT` me email-in që përdore për regjistrim. Vetëm admin i autorizuar nga kjo tabelë mund të hyjë te `admin.html`.

## Testimi lokal

```bash
python3 -m http.server 4173
```

Hap `http://localhost:4173`. Pa projektin dhe çelësin publik të Supabase, faqet shfaqin udhëzimin e konfigurimit dhe nuk lejojnë hyrje.

## Shënim për pagesat

Pagesat me kartë nuk janë lidhur ende. Për to duhet projekt Stripe, çelësa sekretë të ruajtur në backend dhe endpoint i sigurt për pagesat; çelësi sekret nuk duhet vendosur në kodin e faqes.
