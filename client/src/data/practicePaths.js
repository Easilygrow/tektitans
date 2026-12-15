// Career paths shown on the home page and the Practice page.
// `tests` lists platform tests in order of preference; the first one that exists is used.
export const PRACTICE_PATHS = [
  { key: 'blue', icon: 'code', title: 'Frontend', text: 'Build modern web interfaces', chips: ['React', 'JavaScript', 'HTML'], tests: ['JavaScript', 'React', 'HTML'] },
  { key: 'green', icon: 'layers', title: 'Java Backend', text: 'Develop robust backend applications', chips: ['Java', 'Spring Boot', 'APIs'], tests: ['Java', 'SQL'] },
  { key: 'purple', icon: 'chart', title: 'Data Analyst', text: 'Analyse data and find insights', chips: ['Python', 'SQL', 'Data Viz'], tests: ['SQL', 'Python', 'Aptitude'] },
  { key: 'orange', icon: 'shield', title: 'QA', text: 'Test software for high quality', chips: ['Selenium', 'Test Cases', 'Bug Tracking'], tests: ['Selenium', 'Aptitude', 'SQL'] }
];

export const testLink = (s) => `/candidate/tests?skill=${encodeURIComponent(s)}`;

// The first test of a path that the platform offers (case-insensitive), else the path's first choice.
export const testFor = (path, available = []) =>
  path.tests.find((t) => available.some((x) => x.toLowerCase() === t.toLowerCase())) || path.tests[0];

// Practice page: paths across all fields, not only IT.
export const FIELD_PATHS = [
  { key: 'blue', icon: 'code', title: 'Software & IT', text: 'Developer, tester and IT support roles', chips: ['Java', 'JavaScript', 'SQL'], tests: ['Java', 'JavaScript', 'SQL'] },
  { key: 'teal', icon: 'building', title: 'Banking', text: 'Bank PO, clerk and branch roles', chips: ['Banking', 'Reasoning', 'English'], tests: ['Banking', 'Reasoning', 'Aptitude'] },
  { key: 'green', icon: 'rupee', title: 'Finance & Accounts', text: 'Accountant, finance and audit roles', chips: ['Accounting', 'GST', 'Tally'], tests: ['Accounting', 'Tally', 'Excel'] },
  { key: 'orange', icon: 'chart', title: 'Sales & Marketing', text: 'Sales, business development and marketing', chips: ['Sales', 'Digital Marketing', 'Communication'], tests: ['Sales', 'Digital Marketing', 'Communication'] },
  { key: 'purple', icon: 'grid', title: 'Data & Analytics', text: 'MIS, data analyst and reporting roles', chips: ['Excel', 'SQL', 'Power BI'], tests: ['Excel', 'SQL', 'Power BI'] },
  { key: 'pink', icon: 'users', title: 'HR & Admin', text: 'HR executive, recruiter and office admin', chips: ['HR', 'Recruitment', 'MS Office'], tests: ['HR', 'Recruitment', 'MS Office'] },
  { key: 'indigo', icon: 'message', title: 'Customer Support', text: 'BPO, call centre and customer care', chips: ['Communication', 'English', 'Typing'], tests: ['Communication', 'English', 'Aptitude'] },
  { key: 'red', icon: 'graduation', title: 'Aptitude & General', text: 'Common round for every field and level', chips: ['Aptitude', 'Reasoning', 'English'], tests: ['Aptitude', 'Reasoning', 'English'] }
];
