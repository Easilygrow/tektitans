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
