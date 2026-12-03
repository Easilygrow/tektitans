// Starter question bank: 8 MCQs each for Java, SQL, JavaScript, React and Aptitude.
// Format: [topic, difficulty, question, [options], correctIndex, explanation]
module.exports = {
  Java: [
    ['OOP', 'easy', 'Which keyword is used by a class to inherit another class in Java?', ['implements', 'extends', 'inherits', 'super'], 1, 'Classes extend classes; they implement interfaces.'],
    ['Basics', 'easy', 'What is the default value of an int instance variable in Java?', ['null', '0', 'undefined', '-1'], 1, 'Numeric fields default to 0.'],
    ['Strings', 'medium', 'Which of these is true about String in Java?', ['String is mutable', 'String objects are immutable', 'String is a primitive type', 'String cannot be used in switch'], 1, 'Every change creates a new String object.'],
    ['Collections', 'medium', 'Which collection does NOT allow duplicate elements?', ['ArrayList', 'LinkedList', 'HashSet', 'Vector'], 2, 'A Set stores unique elements.'],
    ['OOP', 'medium', 'Method overloading in Java is resolved at…', ['Run time', 'Compile time', 'Load time', 'Garbage collection'], 1, 'Overloading is static (compile-time) polymorphism.'],
    ['Exceptions', 'medium', 'Which block always runs whether or not an exception is thrown?', ['catch', 'throw', 'finally', 'throws'], 2, 'finally runs after try/catch in almost all cases.'],
    ['Collections', 'hard', 'What is the average time complexity of get() on a HashMap?', ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], 0, 'Hashing gives constant average-time lookup.'],
    ['Basics', 'easy', 'Which method is the entry point of a Java application?', ['start()', 'run()', 'main()', 'init()'], 2, 'public static void main(String[] args).']
  ],
  SQL: [
    ['Basics', 'easy', 'Which SQL clause filters rows before grouping?', ['HAVING', 'WHERE', 'ORDER BY', 'GROUP BY'], 1, 'WHERE filters rows; HAVING filters groups.'],
    ['Joins', 'medium', 'Which join returns all rows from the left table and matched rows from the right?', ['INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'CROSS JOIN'], 1, 'Unmatched right-side columns are NULL.'],
    ['Aggregates', 'easy', 'Which function counts the rows in a result?', ['SUM()', 'COUNT()', 'TOTAL()', 'NUM()'], 1, 'COUNT(*) counts rows.'],
    ['Keys', 'easy', 'A PRIMARY KEY column…', ['Can contain NULL values', 'Must be unique and not NULL', 'Can repeat values', 'Must be text'], 1, 'Primary keys identify each row uniquely.'],
    ['Aggregates', 'medium', 'Which clause filters groups created by GROUP BY?', ['WHERE', 'HAVING', 'LIMIT', 'DISTINCT'], 1, 'HAVING applies conditions on aggregated groups.'],
    ['Basics', 'easy', 'Which keyword removes duplicate rows from a SELECT result?', ['UNIQUE', 'DISTINCT', 'DIFFERENT', 'SINGLE'], 1, 'SELECT DISTINCT returns unique rows.'],
    ['Subqueries', 'hard', 'Which operator checks whether a subquery returns at least one row?', ['IN', 'EXISTS', 'ANY', 'LIKE'], 1, 'EXISTS is true if the subquery returns any row.'],
    ['DDL', 'medium', 'Which command removes all rows but keeps the table structure?', ['DROP', 'DELETE TABLE', 'TRUNCATE', 'REMOVE'], 2, 'TRUNCATE empties the table; DROP removes it.']
  ],
  JavaScript: [
    ['Basics', 'easy', 'What does typeof null return?', ['"null"', '"object"', '"undefined"', '"number"'], 1, 'A long-standing quirk of JavaScript.'],
    ['Basics', 'easy', 'Which keyword declares a block-scoped variable that cannot be reassigned?', ['var', 'let', 'const', 'static'], 2, 'const is block-scoped and not reassignable.'],
    ['Operators', 'easy', 'What is the result of 2 + "2"?', ['4', '"22"', 'NaN', 'Error'], 1, 'The number is coerced to a string.'],
    ['Arrays', 'medium', 'Which array method returns a new array with the results of calling a function on every element?', ['forEach', 'map', 'filter', 'reduce'], 1, 'map transforms each element into a new array.'],
    ['Async', 'medium', 'What does an async function always return?', ['A callback', 'A Promise', 'undefined', 'A generator'], 1, 'Its return value is wrapped in a Promise.'],
    ['Operators', 'medium', 'What is the difference between == and ===?', ['No difference', '=== also compares type', '== also compares type', '=== works only on strings'], 1, '=== is strict equality without coercion.'],
    ['Async', 'hard', 'In the event loop, which runs first after the current task?', ['setTimeout callbacks', 'Promise microtasks', 'UI rendering', 'setInterval callbacks'], 1, 'Microtasks run before the next macrotask.'],
    ['Functions', 'medium', 'Arrow functions differ from regular functions because they…', ['Cannot take parameters', 'Do not have their own this', 'Are always async', 'Must return a value'], 1, 'They capture this from the surrounding scope.']
  ],
  React: [
    ['Hooks', 'easy', 'Which hook adds local state to a function component?', ['useEffect', 'useState', 'useRef', 'useMemo'], 1, 'useState returns a value and a setter.'],
    ['Hooks', 'medium', 'When does useEffect with an empty dependency array run?', ['On every render', 'Only after the first render', 'Never', 'Before the first render'], 1, 'An empty array means run once after mount.'],
    ['Lists', 'easy', 'Why should list items have a key prop?', ['For styling', 'To help React identify changed items', 'It is required by HTML', 'To make them clickable'], 1, 'Keys let React reconcile list changes efficiently.'],
    ['Props', 'easy', 'Props in React are…', ['Mutable by the child', 'Read-only inputs passed from the parent', 'Global variables', 'Only strings'], 1, 'A component must not change its props.'],
    ['Hooks', 'medium', 'Which hook keeps a mutable value that does not cause a re-render when changed?', ['useState', 'useRef', 'useContext', 'useReducer'], 1, 'useRef returns a stable mutable container.'],
    ['Rendering', 'medium', 'What does React.memo do?', ['Caches API calls', 'Skips re-rendering a component when its props are unchanged', 'Stores state in localStorage', 'Creates a context'], 1, 'It memoizes the rendered output for equal props.'],
    ['State', 'hard', 'Why use the updater form setCount(c => c + 1)?', ['It is faster', 'It uses the latest state when updates are batched', 'It avoids re-rendering', 'It is required for numbers'], 1, 'Batched updates may otherwise read stale state.'],
    ['Context', 'medium', 'Which feature avoids passing props through many levels?', ['Portals', 'Context', 'Fragments', 'Refs'], 1, 'Context provides values to a subtree.']
  ],
  Aptitude: [
    ['Percentages', 'easy', 'What is 15% of 240?', ['32', '36', '38', '40'], 1, '0.15 × 240 = 36.'],
    ['Time & work', 'medium', 'A can finish a job in 10 days and B in 15 days. Together they finish it in…', ['5 days', '6 days', '8 days', '12.5 days'], 1, '1/10 + 1/15 = 1/6.'],
    ['Ratios', 'easy', 'Divide ₹600 in the ratio 2:3. The larger share is…', ['₹240', '₹300', '₹360', '₹400'], 2, '600 × 3/5 = 360.'],
    ['Speed', 'medium', 'A train covers 180 km in 3 hours. Its speed in m/s is…', ['50', '16.67', '60', '18'], 1, '60 km/h × 5/18 ≈ 16.67 m/s.'],
    ['Series', 'easy', 'Find the next number: 2, 6, 12, 20, 30, ?', ['40', '42', '44', '36'], 1, 'Differences increase by 2: +12 gives 42.'],
    ['Profit & loss', 'medium', 'An item bought for ₹800 is sold for ₹920. The profit percentage is…', ['12%', '15%', '18%', '20%'], 1, '120/800 = 15%.'],
    ['Averages', 'easy', 'The average of 4, 8, 12 and 16 is…', ['9', '10', '11', '12'], 1, '40 / 4 = 10.'],
    ['Probability', 'hard', 'Two fair coins are tossed. The probability of at least one head is…', ['1/4', '1/2', '3/4', '1'], 2, '1 − P(no heads) = 1 − 1/4.']
  ]
};
