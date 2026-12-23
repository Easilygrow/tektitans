// Main cities and towns of each Indian state and union territory, for the City and State dropdowns.
// Not every town is listed: the dropdown also has "Other city" to type one in.
// The API reads the same file to add the state to a job's address for Google Jobs (server/src/utils/jobPosting.js).
import cities from '../../../content/india-cities.json';

export const INDIA_CITIES = cities;
// States and union territories, for State dropdowns.
export const INDIA_STATES = Object.keys(cities);
