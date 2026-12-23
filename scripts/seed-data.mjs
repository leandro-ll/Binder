// Plain demo data for the in-browser mock backend. Also the planned source for the SQL seed file.
export const DEMO_EMAIL = 'raka.demo@binus.ac.id';
export const DEMO_PASSWORD = 'Binder2027!';

const CAMPUSES = ['Kemanggisan', 'Alam Sutera', 'Bekasi', 'Bandung', 'Malang', 'Semarang', 'Medan'];
const MAJORS = [
  'Computer Science', 'Information Systems', 'DKV', 'Management',
  'Accounting', 'Data Science', 'Cyber Security', 'International Relations',
];
const SKILLS = [
  ['Frontend', 'tech'], ['Backend', 'tech'], ['UI/UX', 'design'], ['Data Analysis', 'tech'],
  ['Machine Learning', 'tech'], ['Mobile Dev', 'tech'], ['Pitching', 'business'], ['Business Plan', 'business'],
  ['Video Editing', 'design'], ['Copywriting', 'business'], ['Illustration', 'design'], ['Project Management', 'other'],
];
// [name, organizer, category, description, registration_deadline, event_date, max_team_size]
const COMPETITIONS = [
  ['Hackathon BINUS 2027', 'BINUS Student Council', 'tech', 'A 24-hour hackathon building tools for campus life.', '2027-03-01', '2027-03-20', 4],
  ['Startup Pitch Day 2027', 'BINUS Entrepreneur Club', 'business', 'Pitch your startup idea to a panel of mentors.', '2027-02-15', '2027-03-05', 4],
  ['Nusantara Design Sprint', 'Creative Hub Nusantara', 'design', 'Redesign a public service app in one weekend.', '2027-04-10', '2027-04-25', 3],
  ['Data Quest Challenge 2027', 'Analytics Society', 'tech', 'Find insight in open city data and present it.', '2027-05-05', '2027-05-22', 4],
  ['Business Case Arena', 'Management Forum', 'business', 'Solve a live business case in teams of five.', '2027-03-18', '2027-04-02', 5],
  ['Cyber Shield CTF 2027', 'Security Guild', 'tech', 'Capture-the-flag with web, crypto and forensics tracks.', '2027-06-01', '2027-06-14', 4],
  ['Short Film Fest Mahasiswa', 'Sinema Kampus', 'design', 'Make a five-minute film on the theme "Home".', '2027-07-01', '2027-07-30', 5],
  ['Green Innovation Expo', 'Eco Youth Network', 'other', 'Prototype a solution for urban waste.', '2027-08-12', '2027-09-03', 5],
  ['Mobile App Marathon', 'Devs Alliance', 'tech', 'Ship a working mobile app prototype in 48 hours.', '2027-09-10', '2027-09-26', 3],
  ['Global Youth Policy Forum', 'Diplomacy Circle', 'other', 'Draft and defend a policy brief with a team.', '2027-10-05', '2027-10-23', 4],
];

// [first, last, campus, major, batch, availability, commitment, bio, skills, competition ids, achievements[[title, year, result]]]
const PEOPLE = [
  ['Raka', 'Pratama', 0, 0, 2027, 'high', 'to_win', 'Frontend dev who likes shipping fast. Looking for a team for Hackathon season.', ['Frontend', 'UI/UX', 'Backend'], [1, 3, 9], [['Winner, Campus Code Jam', 2026, '1st place']]],
  ['Sinta', 'Wulandari', 0, 2, 2027, 'high', 'to_win', 'Designer who prototypes in Figma and sketches on napkins.', ['UI/UX', 'Illustration'], [1, 3], [['Poster Design Contest', 2026, 'Finalist']]],
  ['Dimas', 'Anggara', 1, 0, 2026, 'medium', 'for_experience', 'Backend tinkerer. Coffee, APIs and late-night debugging.', ['Backend', 'Data Analysis'], [1, 4], []],
  ['Putri', 'Maharani', 0, 3, 2028, 'high', 'to_win', 'Pitch-deck wizard. I turn rough ideas into stories investors remember.', ['Pitching', 'Business Plan'], [2, 5], [['Business Plan Competition', 2025, '2nd place']]],
  ['Bagas', 'Saputra', 2, 5, 2027, 'medium', 'to_win', 'Data science student, happiest when a model finally converges.', ['Machine Learning', 'Data Analysis'], [1, 4], [['Kaggle Student League', 2026, 'Top 10%']]],
  ['Nadia', 'Kusuma', 0, 1, 2026, 'low', 'for_experience', 'Systems analyst in training. Great at making plans that people follow.', ['Project Management', 'Business Plan'], [2, 5], []],
  ['Fajar', 'Ramadhan', 3, 6, 2028, 'high', 'to_win', 'Security nerd. Break it first, then fix it properly.', ['Backend', 'Mobile Dev'], [6, 1], [['CTF Qualifier', 2026, '5th place']]],
  ['Aulia', 'Rahmawati', 1, 2, 2027, 'medium', 'for_experience', 'Video editor who loves short films and tight cuts.', ['Video Editing', 'Illustration'], [7, 3], []],
  ['Rizky', 'Firmansyah', 4, 0, 2029, 'high', 'for_experience', 'First-year coder exploring mobile apps. Eager to learn from seniors.', ['Mobile Dev', 'Frontend'], [9], []],
  ['Citra', 'Lestari', 0, 7, 2026, 'low', 'for_experience', 'International relations student drawn to policy and debate.', ['Copywriting', 'Pitching'], [10], [['Model UN Delegate', 2025, 'Best position paper']]],
  ['Hendra', 'Wijaya', 5, 3, 2027, 'medium', 'to_win', 'Management student who enjoys case competitions and spreadsheets.', ['Business Plan', 'Project Management'], [5, 2], [['Case Competition Regional', 2026, 'Finalist']]],
  ['Maya', 'Safitri', 2, 4, 2028, 'medium', 'for_experience', 'Accounting major who is secretly into data visualisation.', ['Data Analysis', 'Copywriting'], [4], []],
  ['Yoga', 'Prasetyo', 1, 0, 2025, 'low', 'to_win', 'Senior dev, happy to mentor. Mostly Frontend with a love of accessibility.', ['Frontend', 'Backend'], [1, 9], [['National Hackathon', 2025, '3rd place']]],
  ['Kirana', 'Dewi', 3, 2, 2027, 'high', 'to_win', 'DKV student, motion graphics and brand identity.', ['Illustration', 'Video Editing', 'UI/UX'], [3, 7], [['Brand Identity Awards', 2026, 'Silver']]],
  ['Arief', 'Hidayat', 0, 5, 2026, 'medium', 'to_win', 'Machine learning enthusiast. Please bring snacks to our meetings.', ['Machine Learning', 'Data Analysis'], [4, 1], []],
  ['Salsa', 'Permata', 4, 1, 2028, 'high', 'for_experience', 'Information systems student who loves organising teams and events.', ['Project Management', 'Copywriting'], [2, 8], []],
  ['Gilang', 'Nugraha', 5, 6, 2027, 'medium', 'to_win', 'Pentester in the making. Dad jokes included for free.', ['Backend', 'Data Analysis'], [6], [['Bug Bounty Campus', 2026, 'Hall of fame']]],
  ['Rina', 'Oktaviani', 0, 3, 2029, 'high', 'for_experience', 'Fresh in management and curious about startups.', ['Pitching', 'Business Plan'], [2], []],
  ['Teguh', 'Santoso', 2, 0, 2026, 'low', 'for_experience', 'Occasional hackathon-goer, strong on algorithms.', ['Backend', 'Machine Learning'], [1], []],
  ['Wulan', 'Sari', 1, 7, 2027, 'medium', 'to_win', 'Debater and writer. I make the final pitch sound inevitable.', ['Copywriting', 'Pitching'], [10, 2], [['National Debate Championship', 2026, 'Semifinalist']]],
  ['Eko', 'Setiawan', 3, 1, 2028, 'high', 'to_win', 'Mobile developer who sweats the small animations.', ['Mobile Dev', 'Frontend', 'UI/UX'], [9, 1], []],
  ['Dewi', 'Anggraini', 0, 2, 2023, 'low', 'for_experience', 'Illustrator and zine maker, graduating soon.', ['Illustration', 'Copywriting'], [3], []],
  ['Ilham', 'Ramadan', 4, 5, 2027, 'medium', 'to_win', 'Data science, football and strong opinions about dashboards.', ['Data Analysis', 'Machine Learning', 'Frontend'], [4], [['Data Viz Challenge', 2026, 'Honourable mention']]],
  ['Larasati', 'Putri', 5, 4, 2026, 'medium', 'for_experience', 'Accounting and finance, loves a good budget plan.', ['Business Plan', 'Project Management'], [5, 8], []],
  ['Zaki', 'Alfarizi', 2, 6, 2028, 'high', 'to_win', 'Cybersecurity student chasing CTF flags every weekend.', ['Backend', 'Mobile Dev'], [6, 9], []],
];

const hoursAgo = (now, h) => new Date(now.getTime() - h * 3_600_000).toISOString();
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const slug = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
const idOf = (list, name) => list.findIndex((x) => (x.name ?? x) === name) + 1;

// Chat between Raka and Sinta (person index 1), over two days.
const CHAT = [
  [1, 40, 'Hi Raka! Saw you are into the Hackathon BINUS 2027 too.'],
  [0, 39, 'Hey Sinta! Yes, I need a designer. Your poster work is great.'],
  [1, 38, 'Thanks! I can handle UI/UX and the pitch visuals.'],
  [0, 3, 'Want to sketch the flow together this weekend?'],
];

export function buildFixtures(now = new Date()) {
  const campuses = CAMPUSES.map((name, i) => ({ campus_id: i + 1, name }));
  const majors = MAJORS.map((name, i) => ({ major_id: i + 1, name }));
  const skills = SKILLS.map(([name, category], i) => ({ skill_id: i + 1, name, category }));
  const competitions = COMPETITIONS.map((c, i) => ({
    competition_id: i + 1, name: c[0], organizer: c[1], category: c[2], description: c[3],
    registration_deadline: c[4], event_date: c[5], max_team_size: c[6], link: null,
  }));
  const profiles = [];
  const user_skills = [];
  const user_competitions = [];
  const achievements = [];
  PEOPLE.forEach((p, i) => {
    const [first, last, campus, major, batch, availability, commitment, bio, skillNames, compIds, wins] = p;
    const user_id = uuid(i + 1);
    profiles.push({
      user_id, email: `${slug(first)}.${slug(last)}@binus.ac.id`, full_name: `${first} ${last}`, bio,
      photo_path: `seed:avatar-${String(i + 1).padStart(2, '0')}.svg`, campus_id: campus + 1, major_id: major + 1,
      batch_year: batch, availability, commitment, created_at: hoursAgo(now, 24 * 30 - i),
    });
    skillNames.forEach((n) => user_skills.push({ user_id, skill_id: idOf(skills, n) }));
    compIds.forEach((competition_id) => user_competitions.push({ user_id, competition_id, joined_at: hoursAgo(now, 24 * 10) }));
    wins.forEach(([title, year, result]) => achievements.push({ achievement_id: achievements.length + 1, user_id, title, year, result }));
  });
  profiles[0].email = 'raka.demo@binus.ac.id';
  const rakaId = profiles[0].user_id;
  // People 1..6 already liked Raka (Sinta, index 1, is the match partner).
  const swipes = [1, 2, 3, 4, 5, 6].map((i) => ({ swiper_id: profiles[i].user_id, swiped_id: rakaId, is_like: true, created_at: hoursAgo(now, 50 - i) }));
  swipes.push({ swiper_id: rakaId, swiped_id: profiles[1].user_id, is_like: true, created_at: hoursAgo(now, 45) });
  const [user1_id, user2_id] = [rakaId, profiles[1].user_id].sort();
  const matches = [{ match_id: 1, user1_id, user2_id, created_at: hoursAgo(now, 44) }];
  const messages = CHAT.map(([who, h, body], i) => ({
    message_id: i + 1, match_id: 1, sender_id: profiles[who].user_id, body, sent_at: hoursAgo(now, h),
  }));
  return { campuses, majors, skills, competitions, profiles, user_skills, user_competitions, achievements, swipes, matches, messages };
}

export const fixtures = buildFixtures(new Date());
