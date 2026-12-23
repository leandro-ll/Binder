delete from public.users where is_seed = true;

insert into public.campuses (name) values
  ('Kemanggisan'),
  ('Alam Sutera'),
  ('Bekasi'),
  ('Bandung'),
  ('Malang'),
  ('Semarang'),
  ('Medan')
on conflict (name) do nothing;

insert into public.majors (name) values
  ('Computer Science'),
  ('Information Systems'),
  ('DKV'),
  ('Management'),
  ('Accounting'),
  ('Data Science'),
  ('Cyber Security'),
  ('International Relations')
on conflict (name) do nothing;

insert into public.skills (name, category) values
  ('Frontend', 'tech'),
  ('Backend', 'tech'),
  ('UI/UX', 'design'),
  ('Data Analysis', 'tech'),
  ('Machine Learning', 'tech'),
  ('Mobile Dev', 'tech'),
  ('Pitching', 'business'),
  ('Business Plan', 'business'),
  ('Video Editing', 'design'),
  ('Copywriting', 'business'),
  ('Illustration', 'design'),
  ('Project Management', 'other')
on conflict (name) do nothing;

insert into public.competitions
  (name, organizer, category, description, registration_deadline, event_date, max_team_size, link)
values
  ('Hackathon BINUS 2027', 'BINUS Student Council', 'tech', 'A 24-hour hackathon building tools for campus life.', '2027-03-01', '2027-03-20', 4, null),
  ('Startup Pitch Day 2027', 'BINUS Entrepreneur Club', 'business', 'Pitch your startup idea to a panel of mentors.', '2027-02-15', '2027-03-05', 4, null),
  ('Nusantara Design Sprint', 'Creative Hub Nusantara', 'design', 'Redesign a public service app in one weekend.', '2027-04-10', '2027-04-25', 3, null),
  ('Data Quest Challenge 2027', 'Analytics Society', 'tech', 'Find insight in open city data and present it.', '2027-05-05', '2027-05-22', 4, null),
  ('Business Case Arena', 'Management Forum', 'business', 'Solve a live business case in teams of five.', '2027-03-18', '2027-04-02', 5, null),
  ('Cyber Shield CTF 2027', 'Security Guild', 'tech', 'Capture-the-flag with web, crypto and forensics tracks.', '2027-06-01', '2027-06-14', 4, null),
  ('Short Film Fest Mahasiswa', 'Sinema Kampus', 'design', 'Make a five-minute film on the theme "Home".', '2027-07-01', '2027-07-30', 5, null),
  ('Green Innovation Expo', 'Eco Youth Network', 'other', 'Prototype a solution for urban waste.', '2027-08-12', '2027-09-03', 5, null),
  ('Mobile App Marathon', 'Devs Alliance', 'tech', 'Ship a working mobile app prototype in 48 hours.', '2027-09-10', '2027-09-26', 3, null),
  ('Global Youth Policy Forum', 'Diplomacy Circle', 'other', 'Draft and defend a policy brief with a team.', '2027-10-05', '2027-10-23', 4, null)
on conflict (name) do update set
  organizer = excluded.organizer,
  category = excluded.category,
  description = excluded.description,
  registration_deadline = excluded.registration_deadline,
  event_date = excluded.event_date,
  max_team_size = excluded.max_team_size,
  link = excluded.link;

insert into public.users (user_id, email, password_hash, is_seed)
select
  person.id::uuid,
  person.email,
  crypt('Binder2027!', gen_salt('bf', 10)),
  true
from (values
  ('00000000-0000-4000-8000-000000000001', 'raka.demo@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000002', 'sinta.wulandari@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000003', 'dimas.anggara@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000004', 'putri.maharani@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000005', 'bagas.saputra@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000006', 'nadia.kusuma@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000007', 'fajar.ramadhan@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000008', 'aulia.rahmawati@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000009', 'rizky.firmansyah@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000010', 'citra.lestari@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000011', 'hendra.wijaya@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000012', 'maya.safitri@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000013', 'yoga.prasetyo@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000014', 'kirana.dewi@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000015', 'arief.hidayat@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000016', 'salsa.permata@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000017', 'gilang.nugraha@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000018', 'rina.oktaviani@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000019', 'teguh.santoso@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000020', 'wulan.sari@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000021', 'eko.setiawan@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000022', 'dewi.anggraini@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000023', 'ilham.ramadan@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000024', 'larasati.putri@binus.ac.id'),
  ('00000000-0000-4000-8000-000000000025', 'zaki.alfarizi@binus.ac.id')
) as person (id, email);

insert into public.profiles (
  user_id, email, full_name, bio, photo_path,
  campus_id, major_id, batch_year, availability, commitment
)
select
  person.id::uuid,
  person.email,
  person.full_name,
  person.bio,
  person.photo_path,
  c.campus_id,
  m.major_id,
  person.batch_year,
  person.availability::public.availability_level,
  person.commitment::public.commitment_level
from (values
  ('00000000-0000-4000-8000-000000000001', 'raka.demo@binus.ac.id', 'Raka Pratama', 'Frontend dev who likes shipping fast. Looking for a team for Hackathon season.', 'Kemanggisan', 'Computer Science', 2027, 'high', 'to_win', 'seed:avatar-01.svg'),
  ('00000000-0000-4000-8000-000000000002', 'sinta.wulandari@binus.ac.id', 'Sinta Wulandari', 'Designer who prototypes in Figma and sketches on napkins.', 'Kemanggisan', 'DKV', 2027, 'high', 'to_win', 'seed:avatar-02.svg'),
  ('00000000-0000-4000-8000-000000000003', 'dimas.anggara@binus.ac.id', 'Dimas Anggara', 'Backend tinkerer. Coffee, APIs and late-night debugging.', 'Alam Sutera', 'Computer Science', 2026, 'medium', 'for_experience', 'seed:avatar-03.svg'),
  ('00000000-0000-4000-8000-000000000004', 'putri.maharani@binus.ac.id', 'Putri Maharani', 'Pitch-deck wizard. I turn rough ideas into stories investors remember.', 'Kemanggisan', 'Management', 2028, 'high', 'to_win', 'seed:avatar-04.svg'),
  ('00000000-0000-4000-8000-000000000005', 'bagas.saputra@binus.ac.id', 'Bagas Saputra', 'Data science student, happiest when a model finally converges.', 'Bekasi', 'Data Science', 2027, 'medium', 'to_win', 'seed:avatar-05.svg'),
  ('00000000-0000-4000-8000-000000000006', 'nadia.kusuma@binus.ac.id', 'Nadia Kusuma', 'Systems analyst in training. Great at making plans that people follow.', 'Kemanggisan', 'Information Systems', 2026, 'low', 'for_experience', 'seed:avatar-06.svg'),
  ('00000000-0000-4000-8000-000000000007', 'fajar.ramadhan@binus.ac.id', 'Fajar Ramadhan', 'Security nerd. Break it first, then fix it properly.', 'Bandung', 'Cyber Security', 2028, 'high', 'to_win', 'seed:avatar-07.svg'),
  ('00000000-0000-4000-8000-000000000008', 'aulia.rahmawati@binus.ac.id', 'Aulia Rahmawati', 'Video editor who loves short films and tight cuts.', 'Alam Sutera', 'DKV', 2027, 'medium', 'for_experience', 'seed:avatar-08.svg'),
  ('00000000-0000-4000-8000-000000000009', 'rizky.firmansyah@binus.ac.id', 'Rizky Firmansyah', 'First-year coder exploring mobile apps. Eager to learn from seniors.', 'Malang', 'Computer Science', 2029, 'high', 'for_experience', 'seed:avatar-09.svg'),
  ('00000000-0000-4000-8000-000000000010', 'citra.lestari@binus.ac.id', 'Citra Lestari', 'International relations student drawn to policy and debate.', 'Kemanggisan', 'International Relations', 2026, 'low', 'for_experience', 'seed:avatar-10.svg'),
  ('00000000-0000-4000-8000-000000000011', 'hendra.wijaya@binus.ac.id', 'Hendra Wijaya', 'Management student who enjoys case competitions and spreadsheets.', 'Semarang', 'Management', 2027, 'medium', 'to_win', 'seed:avatar-11.svg'),
  ('00000000-0000-4000-8000-000000000012', 'maya.safitri@binus.ac.id', 'Maya Safitri', 'Accounting major who is secretly into data visualisation.', 'Bekasi', 'Accounting', 2028, 'medium', 'for_experience', 'seed:avatar-12.svg'),
  ('00000000-0000-4000-8000-000000000013', 'yoga.prasetyo@binus.ac.id', 'Yoga Prasetyo', 'Senior dev, happy to mentor. Mostly Frontend with a love of accessibility.', 'Alam Sutera', 'Computer Science', 2025, 'low', 'to_win', 'seed:avatar-13.svg'),
  ('00000000-0000-4000-8000-000000000014', 'kirana.dewi@binus.ac.id', 'Kirana Dewi', 'DKV student, motion graphics and brand identity.', 'Bandung', 'DKV', 2027, 'high', 'to_win', 'seed:avatar-14.svg'),
  ('00000000-0000-4000-8000-000000000015', 'arief.hidayat@binus.ac.id', 'Arief Hidayat', 'Machine learning enthusiast. Please bring snacks to our meetings.', 'Kemanggisan', 'Data Science', 2026, 'medium', 'to_win', 'seed:avatar-15.svg'),
  ('00000000-0000-4000-8000-000000000016', 'salsa.permata@binus.ac.id', 'Salsa Permata', 'Information systems student who loves organising teams and events.', 'Malang', 'Information Systems', 2028, 'high', 'for_experience', 'seed:avatar-16.svg'),
  ('00000000-0000-4000-8000-000000000017', 'gilang.nugraha@binus.ac.id', 'Gilang Nugraha', 'Pentester in the making. Dad jokes included for free.', 'Semarang', 'Cyber Security', 2027, 'medium', 'to_win', 'seed:avatar-17.svg'),
  ('00000000-0000-4000-8000-000000000018', 'rina.oktaviani@binus.ac.id', 'Rina Oktaviani', 'Fresh in management and curious about startups.', 'Kemanggisan', 'Management', 2029, 'high', 'for_experience', 'seed:avatar-18.svg'),
  ('00000000-0000-4000-8000-000000000019', 'teguh.santoso@binus.ac.id', 'Teguh Santoso', 'Occasional hackathon-goer, strong on algorithms.', 'Bekasi', 'Computer Science', 2026, 'low', 'for_experience', 'seed:avatar-19.svg'),
  ('00000000-0000-4000-8000-000000000020', 'wulan.sari@binus.ac.id', 'Wulan Sari', 'Debater and writer. I make the final pitch sound inevitable.', 'Alam Sutera', 'International Relations', 2027, 'medium', 'to_win', 'seed:avatar-20.svg'),
  ('00000000-0000-4000-8000-000000000021', 'eko.setiawan@binus.ac.id', 'Eko Setiawan', 'Mobile developer who sweats the small animations.', 'Bandung', 'Information Systems', 2028, 'high', 'to_win', 'seed:avatar-21.svg'),
  ('00000000-0000-4000-8000-000000000022', 'dewi.anggraini@binus.ac.id', 'Dewi Anggraini', 'Illustrator and zine maker, graduating soon.', 'Kemanggisan', 'DKV', 2023, 'low', 'for_experience', 'seed:avatar-22.svg'),
  ('00000000-0000-4000-8000-000000000023', 'ilham.ramadan@binus.ac.id', 'Ilham Ramadan', 'Data science, football and strong opinions about dashboards.', 'Malang', 'Data Science', 2027, 'medium', 'to_win', 'seed:avatar-23.svg'),
  ('00000000-0000-4000-8000-000000000024', 'larasati.putri@binus.ac.id', 'Larasati Putri', 'Accounting and finance, loves a good budget plan.', 'Semarang', 'Accounting', 2026, 'medium', 'for_experience', 'seed:avatar-24.svg'),
  ('00000000-0000-4000-8000-000000000025', 'zaki.alfarizi@binus.ac.id', 'Zaki Alfarizi', 'Cybersecurity student chasing CTF flags every weekend.', 'Bekasi', 'Cyber Security', 2028, 'high', 'to_win', 'seed:avatar-25.svg')
) as person (id, email, full_name, bio, campus, major, batch_year, availability, commitment, photo_path)
join public.campuses c on c.name = person.campus
join public.majors m on m.name = person.major;

insert into public.user_skills (user_id, skill_id)
select has.id::uuid, s.skill_id
from (values
  ('00000000-0000-4000-8000-000000000001', 'Frontend'),
  ('00000000-0000-4000-8000-000000000001', 'UI/UX'),
  ('00000000-0000-4000-8000-000000000001', 'Backend'),
  ('00000000-0000-4000-8000-000000000002', 'UI/UX'),
  ('00000000-0000-4000-8000-000000000002', 'Illustration'),
  ('00000000-0000-4000-8000-000000000003', 'Backend'),
  ('00000000-0000-4000-8000-000000000003', 'Data Analysis'),
  ('00000000-0000-4000-8000-000000000004', 'Pitching'),
  ('00000000-0000-4000-8000-000000000004', 'Business Plan'),
  ('00000000-0000-4000-8000-000000000005', 'Machine Learning'),
  ('00000000-0000-4000-8000-000000000005', 'Data Analysis'),
  ('00000000-0000-4000-8000-000000000006', 'Project Management'),
  ('00000000-0000-4000-8000-000000000006', 'Business Plan'),
  ('00000000-0000-4000-8000-000000000007', 'Backend'),
  ('00000000-0000-4000-8000-000000000007', 'Mobile Dev'),
  ('00000000-0000-4000-8000-000000000008', 'Video Editing'),
  ('00000000-0000-4000-8000-000000000008', 'Illustration'),
  ('00000000-0000-4000-8000-000000000009', 'Mobile Dev'),
  ('00000000-0000-4000-8000-000000000009', 'Frontend'),
  ('00000000-0000-4000-8000-000000000010', 'Copywriting'),
  ('00000000-0000-4000-8000-000000000010', 'Pitching'),
  ('00000000-0000-4000-8000-000000000011', 'Business Plan'),
  ('00000000-0000-4000-8000-000000000011', 'Project Management'),
  ('00000000-0000-4000-8000-000000000012', 'Data Analysis'),
  ('00000000-0000-4000-8000-000000000012', 'Copywriting'),
  ('00000000-0000-4000-8000-000000000013', 'Frontend'),
  ('00000000-0000-4000-8000-000000000013', 'Backend'),
  ('00000000-0000-4000-8000-000000000014', 'Illustration'),
  ('00000000-0000-4000-8000-000000000014', 'Video Editing'),
  ('00000000-0000-4000-8000-000000000014', 'UI/UX'),
  ('00000000-0000-4000-8000-000000000015', 'Machine Learning'),
  ('00000000-0000-4000-8000-000000000015', 'Data Analysis'),
  ('00000000-0000-4000-8000-000000000016', 'Project Management'),
  ('00000000-0000-4000-8000-000000000016', 'Copywriting'),
  ('00000000-0000-4000-8000-000000000017', 'Backend'),
  ('00000000-0000-4000-8000-000000000017', 'Data Analysis'),
  ('00000000-0000-4000-8000-000000000018', 'Pitching'),
  ('00000000-0000-4000-8000-000000000018', 'Business Plan'),
  ('00000000-0000-4000-8000-000000000019', 'Backend'),
  ('00000000-0000-4000-8000-000000000019', 'Machine Learning'),
  ('00000000-0000-4000-8000-000000000020', 'Copywriting'),
  ('00000000-0000-4000-8000-000000000020', 'Pitching'),
  ('00000000-0000-4000-8000-000000000021', 'Mobile Dev'),
  ('00000000-0000-4000-8000-000000000021', 'Frontend'),
  ('00000000-0000-4000-8000-000000000021', 'UI/UX'),
  ('00000000-0000-4000-8000-000000000022', 'Illustration'),
  ('00000000-0000-4000-8000-000000000022', 'Copywriting'),
  ('00000000-0000-4000-8000-000000000023', 'Data Analysis'),
  ('00000000-0000-4000-8000-000000000023', 'Machine Learning'),
  ('00000000-0000-4000-8000-000000000023', 'Frontend'),
  ('00000000-0000-4000-8000-000000000024', 'Business Plan'),
  ('00000000-0000-4000-8000-000000000024', 'Project Management'),
  ('00000000-0000-4000-8000-000000000025', 'Backend'),
  ('00000000-0000-4000-8000-000000000025', 'Mobile Dev')
) as has (id, skill)
join public.skills s on s.name = has.skill;

insert into public.user_competitions (user_id, competition_id)
select aims.id::uuid, c.competition_id
from (values
  ('00000000-0000-4000-8000-000000000001', 'Hackathon BINUS 2027'),
  ('00000000-0000-4000-8000-000000000001', 'Nusantara Design Sprint'),
  ('00000000-0000-4000-8000-000000000001', 'Mobile App Marathon'),
  ('00000000-0000-4000-8000-000000000002', 'Hackathon BINUS 2027'),
  ('00000000-0000-4000-8000-000000000002', 'Nusantara Design Sprint'),
  ('00000000-0000-4000-8000-000000000003', 'Hackathon BINUS 2027'),
  ('00000000-0000-4000-8000-000000000003', 'Data Quest Challenge 2027'),
  ('00000000-0000-4000-8000-000000000004', 'Startup Pitch Day 2027'),
  ('00000000-0000-4000-8000-000000000004', 'Business Case Arena'),
  ('00000000-0000-4000-8000-000000000005', 'Hackathon BINUS 2027'),
  ('00000000-0000-4000-8000-000000000005', 'Data Quest Challenge 2027'),
  ('00000000-0000-4000-8000-000000000006', 'Startup Pitch Day 2027'),
  ('00000000-0000-4000-8000-000000000006', 'Business Case Arena'),
  ('00000000-0000-4000-8000-000000000007', 'Cyber Shield CTF 2027'),
  ('00000000-0000-4000-8000-000000000007', 'Hackathon BINUS 2027'),
  ('00000000-0000-4000-8000-000000000008', 'Short Film Fest Mahasiswa'),
  ('00000000-0000-4000-8000-000000000008', 'Nusantara Design Sprint'),
  ('00000000-0000-4000-8000-000000000009', 'Mobile App Marathon'),
  ('00000000-0000-4000-8000-000000000010', 'Global Youth Policy Forum'),
  ('00000000-0000-4000-8000-000000000011', 'Business Case Arena'),
  ('00000000-0000-4000-8000-000000000011', 'Startup Pitch Day 2027'),
  ('00000000-0000-4000-8000-000000000012', 'Data Quest Challenge 2027'),
  ('00000000-0000-4000-8000-000000000013', 'Hackathon BINUS 2027'),
  ('00000000-0000-4000-8000-000000000013', 'Mobile App Marathon'),
  ('00000000-0000-4000-8000-000000000014', 'Nusantara Design Sprint'),
  ('00000000-0000-4000-8000-000000000014', 'Short Film Fest Mahasiswa'),
  ('00000000-0000-4000-8000-000000000015', 'Data Quest Challenge 2027'),
  ('00000000-0000-4000-8000-000000000015', 'Hackathon BINUS 2027'),
  ('00000000-0000-4000-8000-000000000016', 'Startup Pitch Day 2027'),
  ('00000000-0000-4000-8000-000000000016', 'Green Innovation Expo'),
  ('00000000-0000-4000-8000-000000000017', 'Cyber Shield CTF 2027'),
  ('00000000-0000-4000-8000-000000000018', 'Startup Pitch Day 2027'),
  ('00000000-0000-4000-8000-000000000019', 'Hackathon BINUS 2027'),
  ('00000000-0000-4000-8000-000000000020', 'Global Youth Policy Forum'),
  ('00000000-0000-4000-8000-000000000020', 'Startup Pitch Day 2027'),
  ('00000000-0000-4000-8000-000000000021', 'Mobile App Marathon'),
  ('00000000-0000-4000-8000-000000000021', 'Hackathon BINUS 2027'),
  ('00000000-0000-4000-8000-000000000022', 'Nusantara Design Sprint'),
  ('00000000-0000-4000-8000-000000000023', 'Data Quest Challenge 2027'),
  ('00000000-0000-4000-8000-000000000024', 'Business Case Arena'),
  ('00000000-0000-4000-8000-000000000024', 'Green Innovation Expo'),
  ('00000000-0000-4000-8000-000000000025', 'Cyber Shield CTF 2027'),
  ('00000000-0000-4000-8000-000000000025', 'Mobile App Marathon')
) as aims (id, competition)
join public.competitions c on c.name = aims.competition;

insert into public.achievements (user_id, title, year, result) values
  ('00000000-0000-4000-8000-000000000001', 'Winner, Campus Code Jam', 2026, '1st place'),
  ('00000000-0000-4000-8000-000000000002', 'Poster Design Contest', 2026, 'Finalist'),
  ('00000000-0000-4000-8000-000000000004', 'Business Plan Competition', 2025, '2nd place'),
  ('00000000-0000-4000-8000-000000000005', 'Kaggle Student League', 2026, 'Top 10%'),
  ('00000000-0000-4000-8000-000000000007', 'CTF Qualifier', 2026, '5th place'),
  ('00000000-0000-4000-8000-000000000010', 'Model UN Delegate', 2025, 'Best position paper'),
  ('00000000-0000-4000-8000-000000000011', 'Case Competition Regional', 2026, 'Finalist'),
  ('00000000-0000-4000-8000-000000000013', 'National Hackathon', 2025, '3rd place'),
  ('00000000-0000-4000-8000-000000000014', 'Brand Identity Awards', 2026, 'Silver'),
  ('00000000-0000-4000-8000-000000000017', 'Bug Bounty Campus', 2026, 'Hall of fame'),
  ('00000000-0000-4000-8000-000000000020', 'National Debate Championship', 2026, 'Semifinalist'),
  ('00000000-0000-4000-8000-000000000023', 'Data Viz Challenge', 2026, 'Honourable mention');

insert into public.swipes (swiper_id, swiped_id, is_like, created_at)
select s.swiper::uuid, s.swiped::uuid, s.is_like, now() - s.ago::interval
from (values
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', true, '49 hours'),
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', true, '48 hours'),
  ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', true, '47 hours'),
  ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', true, '46 hours'),
  ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001', true, '45 hours'),
  ('00000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000001', true, '44 hours'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', true, '45 hours')
) as s (swiper, swiped, is_like, ago);

insert into public.matches (user1_id, user2_id, created_at)
select m.user1::uuid, m.user2::uuid, now() - m.ago::interval
from (values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '44 hours')
) as m (user1, user2, ago);

insert into public.messages (match_id, sender_id, body, sent_at)
select m.match_id, chat.sender::uuid, chat.body, now() - chat.ago::interval
from (values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Hi Raka! Saw you are into the Hackathon BINUS 2027 too.', '40 hours'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Hey Sinta! Yes, I need a designer. Your poster work is great.', '39 hours'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Thanks! I can handle UI/UX and the pitch visuals.', '38 hours'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Want to sketch the flow together this weekend?', '3 hours')
) as chat (user1, user2, sender, body, ago)
join public.matches m on m.user1_id = chat.user1::uuid and m.user2_id = chat.user2::uuid;
